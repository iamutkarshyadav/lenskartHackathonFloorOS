"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Mic,
  MicOff,
  AlertTriangle,
  RotateCcw,
  ShieldCheck,
  Lock,
  ScanBarcode,
  CheckSquare,
  Square,
  Plus,
  Cpu,
  BookOpen,
  Gauge,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  ActiveAlert,
  CustomerToken,
  DynamicSopConfig,
  ErrorPreventedCategory,
  ErrorPreventedPayload,
  ExceptionResolution,
  OrderPayload,
  OverrideRequestPayload,
  QcResult,
  STATION_IDS,
  SignoffRequestPayload,
  SopDefinition,
  SopStepNode,
  StationEvent,
  StationEventType,
  StationHealthPayload,
  StationStatus,
  StepStatusEntry,
  StoreRole,
  TrackedOrderRecord,
  WorkflowMode,
} from "@/types/workflow";
import {
  QUARANTINE_STEP,
  getActiveSopForMode,
  getAllSops,
  getEffectiveSopNodes,
  hydrateSopsFromDb,
  interpolateOrderTemplate,
  saveSop,
} from "@/data/sops";
import {
  BROADCAST_CHANNEL_NAME,
  FloorOsMessage,
  appendReadyForPickupOrder,
  appendStoredAlert,
  appendStoredEvent,
  appendStoredOverrideRequest,
  appendStoredSignoffRequest,
  appendStoredToken,
  broadcastFloorMessage,
  hydrateEventsFromDb,
  readReadyForPickupOrders,
  readStoredSopConfig,
  readStoredTokens,
  readTrackedOrders,
  removeReadyForPickupOrder,
  saveActiveOrderState,
  upsertStationState,
  upsertTrackedOrder,
} from "@/lib/broadcast";
import { playSfx } from "@/lib/audio";
import { AiTraceRecord, appendStoredAiTrace } from "@/lib/aiTrace";
import { Locale, getHudCopy, getLocalizedStepText } from "@/data/i18n";
import { MOCK_WALKIN_TOKENS, StoreFrameItem } from "@/data/storeCatalog";
import { useVoiceCommands, VoiceAction } from "@/hooks/useVoiceCommands";
import { GlassesSchematic } from "@/components/GlassesSchematic";
import { QrIntake } from "@/components/QrIntake";
import { VisionQcPanel } from "@/components/VisionQcPanel";
import { OptometristRxPanel } from "@/components/OptometristRxPanel";
import {
  StylistMatchPanel,
  buildOrderFromStylistLock,
} from "@/components/StylistMatchPanel";
import {
  UserBadgeControls,
  useCurrentUser,
} from "@/components/UserBadgeControls";

const NOT_DONE_REASONS = [
  "MISSING PART",
  "DEFECT / DAMAGE",
  "NEEDS SUPERVISOR",
] as const;

type WalkInServiceType =
  | "EYE TEST"
  | "FRAME STYLING"
  | "REPAIR / ADJUSTMENT"
  | "WARRANTY CLAIM";

export function FloorHud() {
  const currentUser = useCurrentUser();
  const [stationId, setStationId] = useState<string>("BHIWADI-STN-04");
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(true);
  const [locale, setLocale] = useState<Locale>("en");
  const [mode, setMode] = useState<WorkflowMode>("factory");
  const [storeRole, setStoreRole] = useState<StoreRole>("dispenser");
  const [activeOrder, setActiveOrder] = useState<OrderPayload | null>(null);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [isQuarantined, setIsQuarantined] = useState<boolean>(false);
  const [notDoneModalOpen, setNotDoneModalOpen] = useState<boolean>(false);
  const [docsModalOpen, setDocsModalOpen] = useState<boolean>(false);
  const [qcTriggerSignal, setQcTriggerSignal] = useState<number>(0);
  const [lastQcResult, setLastQcResult] = useState<QcResult | null>(null);

  // Universal SOP Definitions loaded from localStorage + BroadcastChannel
  const [allSops, setAllSops] = useState<SopDefinition[]>([]);

  // Silent per-step status & on-time tracking (no ticking clock UI)
  const [stepStatuses, setStepStatuses] = useState<
    Record<string, StepStatusEntry>
  >({});
  const stepStartTimeRef = useRef<number | null>(null);
  const orderStartTimeRef = useRef<number | null>(null);
  const hidBufferRef = useRef<string>("");
  const hidLastKeyTimeRef = useRef<number>(0);

  // Store Mode states
  const [stylistTokens, setStylistTokens] =
    useState<CustomerToken[]>(MOCK_WALKIN_TOKENS);
  const [activeToken, setActiveToken] = useState<CustomerToken | null>(null);
  const [warrantyStatus, setWarrantyStatus] = useState<string | null>(null);
  const [readyForPickupOrders, setReadyForPickupOrders] = useState<OrderPayload[]>(
    []
  );

  // Two-way Supervisor Sync states
  const [sopConfig, setSopConfig] = useState<DynamicSopConfig>({
    overrides: {},
    customSteps: [],
  });
  const [supervisorBanner, setSupervisorBanner] = useState<string | null>(null);
  const [orderOnHold, setOrderOnHold] = useState<boolean>(false);
  const [overridePending, setOverridePending] = useState<boolean>(false);
  const [overrideGrantedBy, setOverrideGrantedBy] = useState<string | null>(
    null
  );
  const [signoffPending, setSignoffPending] = useState<boolean>(false);
  const [signoffApprovedBy, setSignoffApprovedBy] = useState<string | null>(
    null
  );

  // Poka-Yoke Interlock States
  const [packetInput, setPacketInput] = useState("");
  const [packetVerified, setPacketVerified] = useState(false);
  const [awbInput, setAwbInput] = useState("");
  const [awbVerified, setAwbVerified] = useState(false);
  const [highPrecisionChecked, setHighPrecisionChecked] = useState(false);
  const [mismatchLock, setMismatchLock] = useState<{
    headline: string;
    expectedLabel: string;
    scannedLabel: string;
  } | null>(null);

  // Threshold & Tolerance Verification States
  const [thresholdInput, setThresholdInput] = useState("");
  const [thresholdVerified, setThresholdVerified] = useState(false);
  const [thresholdBreach, setThresholdBreach] = useState<string | null>(null);

  // Store Dispenser Customer Handover Gate States
  const [phoneInput, setPhoneInput] = useState("");
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [phoneMismatchError, setPhoneMismatchError] = useState<string | null>(
    null
  );
  const [handoverChecks, setHandoverChecks] = useState({
    fitAligned: false,
    casePacked: false,
    warrantyIncluded: false,
  });

  // Dynamic AI Exception Solver States
  const [aiIssueInput, setAiIssueInput] = useState("");
  const [aiSolving, setAiSolving] = useState(false);
  const [aiResolution, setAiResolution] = useState<ExceptionResolution | null>(
    null
  );

  // Context-Aware Floor Copilot Drawer States
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [rxExpanded, setRxExpanded] = useState(false);
  const [copilotQuestion, setCopilotQuestion] = useState("");
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotAnswer, setCopilotAnswer] = useState<{
    summary: string;
    bullets: string[];
  } | null>(null);

  // Pending Supervisor Acknowledgment state after NOT DONE
  const [pendingAckOrder, setPendingAckOrder] = useState<{
    orderId: string;
    stepTitle: string;
    reason: string;
    acknowledged: boolean;
    supervisorAction?: string;
  } | null>(null);

  // Ad-Hoc Walk-In Creator Modal States
  const [walkInModalOpen, setWalkInModalOpen] = useState(false);
  const [walkInName, setWalkInName] = useState("");
  const [walkInPhone4, setWalkInPhone4] = useState("");
  const [walkInService, setWalkInService] =
    useState<WalkInServiceType>("EYE TEST");
  const [walkInSph, setWalkInSph] = useState("-1.50");
  const [walkInCyl, setWalkInCyl] = useState("-0.50");

  const activeSopDef = useMemo(
    () => getActiveSopForMode(mode, storeRole, allSops),
    [allSops, mode, storeRole]
  );

  const stepNodes = useMemo(
    () =>
      getEffectiveSopNodes(
        mode,
        activeOrder,
        storeRole,
        sopConfig,
        activeSopDef
      ),
    [activeOrder, activeSopDef, mode, sopConfig, storeRole]
  );

  const currentNode: SopStepNode | null = useMemo(() => {
    if (
      mode === "store" &&
      (storeRole === "optometrist" || storeRole === "stylist")
    ) {
      return stepNodes[stepIndex] ?? stepNodes[0] ?? null;
    }
    if (!activeOrder) return null;
    if (isQuarantined) {
      return {
        stepId: QUARANTINE_STEP.id,
        title: QUARANTINE_STEP.title,
        instruction: QUARANTINE_STEP.instructionTemplate,
        subNote: QUARANTINE_STEP.subNote,
        targetPart: QUARANTINE_STEP.targetPart,
        targetSec: QUARANTINE_STEP.targetSec,
        references: { images: [], docs: [] },
        hardware: {
          cameraAccess: false,
          barcodeInterlock: false,
          voiceEnabled: false,
        },
        validatedBy: "WORKER_MANUAL",
        onPassNextStepId: "COMPLETE_ORDER",
        onFailAction: "ROUTE_RED_BIN",
      };
    }
    return stepNodes[stepIndex] ?? stepNodes[0] ?? null;
  }, [activeOrder, isQuarantined, mode, stepIndex, stepNodes, storeRole]);

  // Silent step start timestamp reset when step or order changes
  useEffect(() => {
    stepStartTimeRef.current = Date.now();
  }, [currentNode?.stepId, activeOrder?.orderId]);

  const getSilentElapsedSec = useCallback(() => {
    if (!stepStartTimeRef.current) return 1;
    return Math.max(1, Math.round((Date.now() - stepStartTimeRef.current) / 1000));
  }, []);

  const syncOrderTracking = useCallback(
    (
      order: OrderPayload,
      nextStatuses: Record<string, StepStatusEntry>,
      nextStepIdx: number,
      overallStatus: TrackedOrderRecord["overallStatus"],
      holdFlag: boolean
    ) => {
      const record: TrackedOrderRecord = {
        order,
        mode,
        stationId,
        currentStepIndex: nextStepIdx,
        onHold: holdFlag,
        overallStatus,
        updatedAt: new Date().toISOString(),
        steps: stepNodes.map((s) => ({
          id: s.stepId,
          title: s.title,
          targetSec: s.targetSec,
        })),
        stepStatuses: nextStatuses,
      };
      upsertTrackedOrder(record);
      broadcastFloorMessage({ type: "ORDER_TRACKING_SYNC", payload: record });
    },
    [mode, stationId, stepNodes]
  );

  const emitEvent = useCallback(
    (
      eventType: StationEventType,
      orderId: string,
      stepId: string,
      stepTitle: string,
      extra?: Partial<StationEvent>
    ) => {
      const event: StationEvent = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        stationId,
        mode,
        orderId,
        stepId,
        stepTitle,
        eventType,
        ...extra,
      };
      appendStoredEvent(event);
      broadcastFloorMessage({ type: "STATION_EVENT", payload: event });
    },
    [mode, stationId]
  );

  const emitErrorPrevented = useCallback(
    (
      orderId: string,
      stepId: string,
      stepTitle: string,
      expected: string,
      scanned: string,
      category: ErrorPreventedCategory
    ) => {
      const nowIso = new Date().toISOString();
      const payload: ErrorPreventedPayload = {
        orderId,
        stepId,
        expected,
        scanned,
        category,
        timestamp: nowIso,
      };

      const event: StationEvent = {
        id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowIso,
        stationId,
        mode,
        orderId,
        stepId,
        stepTitle,
        eventType: "ERROR_PREVENTED",
        errorCategory: category,
        expectedCode: expected,
        scannedCode: scanned,
      };
      appendStoredEvent(event);
      broadcastFloorMessage({ type: "STATION_EVENT", payload: event });
      broadcastFloorMessage({ type: "ERROR_PREVENTED", payload });
    },
    [mode, stationId]
  );

  // Refs for BroadcastChannel listener
  const activeOrderRef = useRef(activeOrder);
  const stepIndexRef = useRef(stepIndex);
  const stepNodesRef = useRef(stepNodes);
  const stepStatusesRef = useRef(stepStatuses);
  const syncOrderTrackingRef = useRef(syncOrderTracking);
  const sfxEnabledRef = useRef(sfxEnabled);
  const pendingAckOrderRef = useRef(pendingAckOrder);

  useEffect(() => {
    activeOrderRef.current = activeOrder;
    stepIndexRef.current = stepIndex;
    stepNodesRef.current = stepNodes;
    stepStatusesRef.current = stepStatuses;
    syncOrderTrackingRef.current = syncOrderTracking;
    sfxEnabledRef.current = sfxEnabled;
    pendingAckOrderRef.current = pendingAckOrder;
  }, [
    activeOrder,
    pendingAckOrder,
    sfxEnabled,
    stepIndex,
    stepNodes,
    stepStatuses,
    syncOrderTracking,
  ]);

  useEffect(() => {
    let active = true;
    let pollInterval: number | null = null;

    const hydrateTimer = window.setTimeout(() => {
      setAllSops(getAllSops());
      const storedTokens = readStoredTokens();
      if (storedTokens.length > 0) {
        setStylistTokens([...storedTokens, ...MOCK_WALKIN_TOKENS]);
      }
      setSopConfig(readStoredSopConfig());
      setReadyForPickupOrders(readReadyForPickupOrders());

      void hydrateSopsFromDb().then((merged) => {
        if (active) setAllSops(merged);
      });
      void hydrateEventsFromDb();

      fetch("/api/health", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((health: { storage?: string } | null) => {
          if (!active || health?.storage !== "dynamodb") return;
          pollInterval = window.setInterval(() => {
            void hydrateSopsFromDb().then((merged) => {
              if (active) setAllSops(merged);
            });
            void hydrateEventsFromDb();
          }, 4000);
        })
        .catch(() => {});
    }, 0);

    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    channel.onmessage = (msg: MessageEvent<FloorOsMessage>) => {
      const data = msg.data;
      if (!data) return;

      if (data.type === "RX_HANDOFF") {
        setStylistTokens((prev) => {
          const filtered = prev.filter((t) => t.tokenId !== data.payload.tokenId);
          return [data.payload, ...filtered];
        });
      } else if (data.type === "SOP_OVERRIDE") {
        setSopConfig(data.payload);
      } else if (data.type === "SOP_PUBLISHED") {
        const { sops: updated } = saveSop(data.payload);
        setAllSops(updated);
        setStepIndex((idx) =>
          Math.min(idx, Math.max(0, data.payload.steps.length - 1))
        );
        setSupervisorBanner(
          `NEW SOP ACTIVATED: ${data.payload.name.toUpperCase()} (${data.payload.standardCode})`
        );
      } else if (data.type === "REWORK_APPROVED") {
        if (pendingAckOrderRef.current?.orderId === data.payload.orderId) {
          setPendingAckOrder((prev) =>
            prev
              ? {
                  ...prev,
                  acknowledged: true,
                  supervisorAction: "REWORK APPROVED",
                }
              : null
          );
          playSfx("chime", sfxEnabledRef.current);
        }
        if (activeOrderRef.current?.orderId === data.payload.orderId) {
          setIsQuarantined(false);
          setSupervisorBanner(
            `REWORK APPROVED // ORDER ${data.payload.orderId} RE-QUEUED BY SUPERVISOR`
          );
        }
      } else if (data.type === "ORDER_DISPATCHED_TO_STORE") {
        setReadyForPickupOrders(readReadyForPickupOrders());
      } else if (data.type === "ORDER_ESCALATED") {
        setActiveOrder((prev) => {
          if (!prev || prev.orderId !== data.payload.orderId) return prev;
          return {
            ...prev,
            priority: "RUSH",
            slaTargetSec: 60,
            dispatchBin: {
              code: "BIN A2",
              carrier: "BLUEDART EXPRESS",
              cutoff: "9PM CUTOFF",
            },
          };
        });
      } else if (data.type === "ORDER_HOLD_TOGGLED") {
        setActiveOrder((prev) => {
          if (prev && prev.orderId === data.payload.orderId) {
            setOrderOnHold(data.payload.onHold);
          }
          return prev;
        });
      } else if (data.type === "OVERRIDE_GRANTED") {
        const curOrder = activeOrderRef.current;
        const curNode = stepNodesRef.current[stepIndexRef.current];
        if (
          curOrder?.orderId !== data.payload.orderId ||
          curNode?.stepId !== data.payload.stepId
        ) {
          return;
        }
        setOverridePending(false);
        setOverrideGrantedBy(data.payload.grantedBy);
        setMismatchLock(null);
        setPacketVerified(true);
        setAwbVerified(true);
        playSfx("chime", sfxEnabledRef.current);
      } else if (data.type === "STEP_SIGNOFF_GRANTED") {
        const curOrder = activeOrderRef.current;
        const curNode = stepNodesRef.current[stepIndexRef.current];
        if (
          curOrder?.orderId !== data.payload.orderId ||
          curNode?.stepId !== data.payload.stepId
        ) {
          return;
        }
        setSignoffPending(false);
        setSignoffApprovedBy(data.payload.approvedBy);
        playSfx("chime", sfxEnabledRef.current);
        setSupervisorBanner(
          `STEP SIGN-OFF APPROVED BY ${data.payload.approvedBy}`
        );
      } else if (data.type === "SUPERVISOR_NEXT_STEP") {
        if (pendingAckOrderRef.current?.orderId === data.payload.orderId) {
          setPendingAckOrder((prev) =>
            prev
              ? {
                  ...prev,
                  acknowledged: true,
                  supervisorAction: data.payload.action.replace(/_/g, " "),
                }
              : null
          );
          playSfx("chime", sfxEnabledRef.current);
        }

        const curOrder = activeOrderRef.current;
        if (!curOrder || curOrder.orderId !== data.payload.orderId) return;

        const { action, targetStepId, supervisorNote } = data.payload;
        if (action === "HOLD_ORDER") {
          setOrderOnHold(true);
          setSupervisorBanner(
            `ORDER ${curOrder.orderId} PLACED ON HOLD BY SUPERVISOR`
          );
        } else if (action === "APPROVE_ADVANCE") {
          setOrderOnHold(false);
          setIsQuarantined(false);
          const curStep = stepNodesRef.current[stepIndexRef.current];
          const updatedStatuses = { ...stepStatusesRef.current };
          if (curStep) {
            updatedStatuses[curStep.stepId] = {
              status: "DONE",
              completedOnTime: true,
              note: supervisorNote || "APPROVED BY SUPERVISOR",
            };
          }
          setStepStatuses(updatedStatuses);
          if (stepIndexRef.current + 1 < stepNodesRef.current.length) {
            const nextIdx = stepIndexRef.current + 1;
            setStepIndex(nextIdx);
            syncOrderTrackingRef.current(
              curOrder,
              updatedStatuses,
              nextIdx,
              "IN_PROGRESS",
              false
            );
            setSupervisorBanner(
              `SUPERVISOR APPROVED & ADVANCED ${curOrder.orderId}`
            );
          } else {
            const updatedPickup = appendReadyForPickupOrder(curOrder);
            setReadyForPickupOrders(updatedPickup);
            broadcastFloorMessage({
              type: "ORDER_DISPATCHED_TO_STORE",
              payload: curOrder,
            });
            syncOrderTrackingRef.current(
              curOrder,
              updatedStatuses,
              stepIndexRef.current,
              "COMPLETED",
              false
            );
            setActiveOrder(null);
            setStepIndex(0);
            setLastQcResult(null);
            setSupervisorBanner(
              `SUPERVISOR COMPLETED & DISPATCHED ${curOrder.orderId}`
            );
          }
        } else if (action === "SEND_BACK_TO_STEP" && targetStepId) {
          setOrderOnHold(false);
          setIsQuarantined(false);
          const targetIdx = stepNodesRef.current.findIndex(
            (s) => s.stepId === targetStepId
          );
          if (targetIdx !== -1) {
            const updatedStatuses = {
              ...stepStatusesRef.current,
              [targetStepId]: {
                status: "PENDING" as const,
                note: supervisorNote || "RETURNED FOR REWORK",
              },
            };
            setStepStatuses(updatedStatuses);
            setStepIndex(targetIdx);
            syncOrderTrackingRef.current(
              curOrder,
              updatedStatuses,
              targetIdx,
              "IN_PROGRESS",
              false
            );
            setSupervisorBanner(
              `SUPERVISOR RETURNED ${curOrder.orderId} TO ${stepNodesRef.current[
                targetIdx
              ].title.toUpperCase()}`
            );
          }
        } else if (action === "FORCE_DISPATCH") {
          const updatedPickup = appendReadyForPickupOrder(curOrder);
          setReadyForPickupOrders(updatedPickup);
          broadcastFloorMessage({
            type: "ORDER_DISPATCHED_TO_STORE",
            payload: curOrder,
          });
          syncOrderTrackingRef.current(
            curOrder,
            stepStatusesRef.current,
            stepIndexRef.current,
            "COMPLETED",
            false
          );
          setActiveOrder(null);
          setOrderOnHold(false);
          setIsQuarantined(false);
          setStepIndex(0);
          setSupervisorBanner(
            `SUPERVISOR FORCE-DISPATCHED ${curOrder.orderId}`
          );
        }
      }
    };

    const onStorage = () => {
      setAllSops(getAllSops());
      setSopConfig(readStoredSopConfig());
      setReadyForPickupOrders(readReadyForPickupOrders());
    };
    window.addEventListener("storage", onStorage);

    return () => {
      active = false;
      window.clearTimeout(hydrateTimer);
      if (pollInterval !== null) {
        window.clearInterval(pollInterval);
      }
      channel.close();
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Sync active order state + Station Heartbeat to Supervisor Control Tower
  useEffect(() => {
    const state = activeOrder
      ? {
          orderId: activeOrder.orderId,
          stationId,
          priority: activeOrder.priority ?? ("STANDARD" as const),
          onHold: orderOnHold,
          stepTitle: currentNode?.title ?? "Standby",
        }
      : null;
    saveActiveOrderState(state);
    broadcastFloorMessage({ type: "ACTIVE_ORDER_SYNC", payload: state });

    const status: StationStatus =
      isQuarantined || mismatchLock || thresholdBreach || orderOnHold
        ? "BLOCKED"
        : overridePending || signoffPending
        ? "AWAITING_SIGNOFF"
        : activeOrder
        ? "ACTIVE"
        : "IDLE";

    const heartbeat: StationHealthPayload = {
      stationId,
      status,
      orderId: activeOrder?.orderId,
      stepTitle: currentNode?.title,
      mode,
      updatedAt: new Date().toISOString(),
    };
    upsertStationState(heartbeat);
    broadcastFloorMessage({ type: "STATION_HEARTBEAT", payload: heartbeat });
  }, [
    activeOrder,
    currentNode?.title,
    isQuarantined,
    mismatchLock,
    mode,
    orderOnHold,
    overridePending,
    signoffPending,
    stationId,
    thresholdBreach,
  ]);

  const resetStepInterlocks = useCallback(() => {
    setPacketInput("");
    setPacketVerified(false);
    setAwbInput("");
    setAwbVerified(false);
    setHighPrecisionChecked(false);
    setMismatchLock(null);
    setOverridePending(false);
    setOverrideGrantedBy(null);
    setSignoffPending(false);
    setSignoffApprovedBy(null);
    setThresholdInput("");
    setThresholdVerified(false);
    setThresholdBreach(null);
    setDocsModalOpen(false);
    setPhoneInput("");
    setPhoneVerified(false);
    setPhoneMismatchError(null);
    setHandoverChecks({
      fitAligned: false,
      casePacked: false,
      warrantyIncluded: false,
    });
  }, []);

  const speakInstruction = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.05;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore speech synthesis errors
    }
  }, []);

  const handleOrderScanned = useCallback(
    (order: OrderPayload) => {
      const targetMode = order.preferredMode ?? mode;
      const targetRole = targetMode === "store" ? "dispenser" : storeRole;
      if (order.preferredMode) {
        setMode(order.preferredMode);
        if (order.preferredMode === "store") {
          setStoreRole("dispenser");
          setStationId("STORE-BLR-12");
        } else if (stationId === "STORE-BLR-12") {
          setStationId("BHIWADI-STN-04");
        }
      }
      const sopDef = getActiveSopForMode(targetMode, targetRole, allSops);
      const initialNodes = getEffectiveSopNodes(
        targetMode,
        order,
        targetRole,
        sopConfig,
        sopDef
      );
      const initialStatuses: Record<string, StepStatusEntry> = {};
      initialNodes.forEach((s) => {
        initialStatuses[s.stepId] = { status: "PENDING" };
      });

      // Guard: Resume at supervisor's chosen step if re-scanning an in-progress/reviewed order
      const existingRecord = readTrackedOrders().find(
        (r) => r.order.orderId === order.orderId && r.overallStatus !== "COMPLETED"
      );
      const resumeStepIdx = existingRecord
        ? Math.min(existingRecord.currentStepIndex, Math.max(0, initialNodes.length - 1))
        : 0;
      const mergedStatuses = existingRecord
        ? { ...initialStatuses, ...existingRecord.stepStatuses }
        : initialStatuses;

      setPendingAckOrder(null);
      setActiveOrder(order);
      setStepIndex(resumeStepIdx);
      setStepStatuses(mergedStatuses);
      resetStepInterlocks();
      setIsQuarantined(false);
      setOrderOnHold(false);
      setNotDoneModalOpen(false);
      setLastQcResult(null);
      setSupervisorBanner(
        existingRecord
          ? `RESUMED ${order.orderId} AT STEP ${resumeStepIdx + 1}`
          : null
      );
      setWarrantyStatus(null);
      orderStartTimeRef.current = Date.now();
      emitEvent("ORDER_LOADED", order.orderId, "intake", "Tray QR Intake");

      const record: TrackedOrderRecord = {
        order,
        mode: targetMode,
        stationId,
        currentStepIndex: resumeStepIdx,
        onHold: false,
        overallStatus: "IN_PROGRESS",
        updatedAt: new Date().toISOString(),
        steps: initialNodes.map((s) => ({
          id: s.stepId,
          title: s.title,
          targetSec: s.targetSec,
        })),
        stepStatuses: mergedStatuses,
      };
      upsertTrackedOrder(record);
      broadcastFloorMessage({ type: "ORDER_TRACKING_SYNC", payload: record });
    },
    [allSops, emitEvent, mode, resetStepInterlocks, sopConfig, stationId, storeRole]
  );

  const trayLocked = Boolean(activeOrder);

  const handleModeSwitch = useCallback(
    (nextMode: WorkflowMode) => {
      if (trayLocked) return;
      setMode(nextMode);
      setStationId((prev) =>
        nextMode === "store"
          ? "STORE-BLR-12"
          : prev === "STORE-BLR-12"
          ? "BHIWADI-STN-04"
          : prev
      );
      setActiveOrder(null);
      setStepIndex(0);
      setStepStatuses({});
      setIsQuarantined(false);
      setOrderOnHold(false);
      setNotDoneModalOpen(false);
      setLastQcResult(null);
      setSupervisorBanner(null);
      setWarrantyStatus(null);
    },
    [trayLocked]
  );

  const handleStoreRoleSwitch = useCallback(
    (nextRole: StoreRole) => {
      if (trayLocked) return;
      setStoreRole(nextRole);
      setStepIndex(0);
      setStepStatuses({});
      setIsQuarantined(false);
      setOrderOnHold(false);
      setNotDoneModalOpen(false);
      setWarrantyStatus(null);
      if (nextRole !== "dispenser") {
        setActiveOrder(null);
      }
    },
    [trayLocked]
  );

  const handlePublishRx = useCallback(
    (token: CustomerToken) => {
      appendStoredToken(token);
      setStylistTokens((prev) => {
        const filtered = prev.filter((t) => t.tokenId !== token.tokenId);
        return [token, ...filtered];
      });
      broadcastFloorMessage({ type: "RX_HANDOFF", payload: token });
      emitEvent(
        "RX_HANDOFF",
        token.tokenId,
        "opto_publish_rx",
        `Rx Handoff (${token.lensType})`
      );
      setStepIndex(0);
    },
    [emitEvent]
  );

  const handleLockFrameToOrder = useCallback(
    (token: CustomerToken, frame: StoreFrameItem) => {
      const generatedOrder = buildOrderFromStylistLock(token, frame);
      handleOrderScanned(generatedOrder);
    },
    [handleOrderScanned]
  );

  // Determine if current SopStepNode gates are satisfied
  const isStepGateSatisfied = useMemo(() => {
    if (!currentNode || orderOnHold) return false;
    if (isQuarantined) return true;
    if (mismatchLock) return false;
    if (thresholdBreach && currentNode.thresholdRule?.strictCap) return false;

    if (currentNode.riskFlag === "HIGH-PRECISION" && !highPrecisionChecked) {
      return false;
    }

    if (
      currentNode.thresholdRule?.enabled &&
      !thresholdVerified &&
      (currentNode.thresholdRule.strictCap || !thresholdBreach)
    ) {
      return false;
    }

    if (currentNode.hardware.barcodeInterlock) {
      if (currentNode.hardware.expectedBarcodeField === "awb") {
        if (!awbVerified) return false;
      } else if (!packetVerified) {
        return false;
      }
    }

    if (currentNode.hardware.cameraAccess && !lastQcResult?.passed) {
      return false;
    }

    if (
      currentNode.validatedBy === "SUPERVISOR_SIGNOFF" &&
      !signoffApprovedBy
    ) {
      return false;
    }

    if (
      mode === "store" &&
      storeRole === "dispenser" &&
      currentNode.stepId === "customer_handover"
    ) {
      return (
        phoneVerified &&
        handoverChecks.fitAligned &&
        handoverChecks.casePacked &&
        handoverChecks.warrantyIncluded
      );
    }

    return true;
  }, [
    awbVerified,
    currentNode,
    handoverChecks.casePacked,
    handoverChecks.fitAligned,
    handoverChecks.warrantyIncluded,
    highPrecisionChecked,
    isQuarantined,
    lastQcResult?.passed,
    mismatchLock,
    mode,
    orderOnHold,
    packetVerified,
    phoneVerified,
    signoffApprovedBy,
    storeRole,
    thresholdBreach,
    thresholdVerified,
  ]);

  const handleVerifyThreshold = useCallback(
    (rawVal: string) => {
      if (!activeOrder || !currentNode?.thresholdRule?.enabled) return;
      const num = parseFloat(rawVal);
      if (Number.isNaN(num)) return;

      const { minValid, maxValid, metricName, unit } = currentNode.thresholdRule;
      const belowMin = minValid !== undefined && num < minValid;
      const aboveMax = maxValid !== undefined && num > maxValid;

      setThresholdInput(String(num));

      if (belowMin || aboveMax) {
        setThresholdVerified(false);
        playSfx("buzz", sfxEnabled);
        const limitText = belowMin
          ? `BELOW MIN ${minValid} ${unit}`
          : `EXCEEDED MAX ${maxValid} ${unit}`;
        setThresholdBreach(
          `THRESHOLD BREACH // OUT OF SPEC: ${metricName.toUpperCase()} ${num} ${unit} (${limitText})`
        );
        emitErrorPrevented(
          activeOrder.orderId,
          currentNode.stepId,
          currentNode.title,
          `${minValid ?? "-∞"}–${maxValid ?? "∞"} ${unit}`,
          `${num} ${unit}`,
          "THRESHOLD_BREACH"
        );
      } else {
        setThresholdBreach(null);
        setThresholdVerified(true);
        playSfx("chirp", sfxEnabled);
      }
    },
    [activeOrder, currentNode, emitErrorPrevented, sfxEnabled]
  );

  const handleRequestBarcodeOverride = useCallback(() => {
    if (!activeOrder || !currentNode) return;
    const req: OverrideRequestPayload = {
      id: `ovr-${Date.now()}`,
      orderId: activeOrder.orderId,
      stepId: currentNode.stepId,
      stepTitle: currentNode.title,
      stationId,
      reason: "UNSCANNABLE_BARCODE",
      timestamp: new Date().toISOString(),
    };
    appendStoredOverrideRequest(req);
    broadcastFloorMessage({ type: "OVERRIDE_REQUESTED", payload: req });
    setOverridePending(true);
    playSfx("alert", sfxEnabled);
  }, [activeOrder, currentNode, sfxEnabled, stationId]);

  const handleRequestStepSignoff = useCallback(() => {
    if (!activeOrder || !currentNode) return;
    const req: SignoffRequestPayload = {
      id: `sig-${Date.now()}`,
      orderId: activeOrder.orderId,
      stepId: currentNode.stepId,
      stepTitle: currentNode.title,
      stationId,
      timestamp: new Date().toISOString(),
    };
    appendStoredSignoffRequest(req);
    broadcastFloorMessage({ type: "STEP_SIGNOFF_REQUESTED", payload: req });
    setSignoffPending(true);
    playSfx("alert", sfxEnabled);
  }, [activeOrder, currentNode, sfxEnabled, stationId]);

  const getExpectedBarcode = useCallback(
    (node: SopStepNode, order: OrderPayload): string => {
      const field = node.hardware.expectedBarcodeField;
      if (field === "leftLens") return order.expectedBarcodes.leftLens;
      if (field === "rightLens") return order.expectedBarcodes.rightLens;
      if (field === "awb") return order.expectedBarcodes.awb;
      return node.hardware.customBarcodeValue || order.orderId;
    },
    []
  );

  const handleVerifyLensPacket = useCallback(
    (rawScan: string) => {
      if (!activeOrder || !currentNode) return;
      const scanned = rawScan.trim().toUpperCase();
      if (!scanned) return;

      const expectedCode = getExpectedBarcode(currentNode, activeOrder);
      if (scanned === expectedCode.toUpperCase()) {
        setMismatchLock(null);
        setPacketVerified(true);
        setPacketInput(scanned);
        playSfx("chirp", sfxEnabled);
      } else {
        setPacketVerified(false);
        playSfx("buzz", sfxEnabled);
        setMismatchLock({
          headline: "STOP // MISMATCH DETECTED",
          expectedLabel: `EXPECTED [${expectedCode}]`,
          scannedLabel: `SCANNED [${scanned}]`,
        });
        emitErrorPrevented(
          activeOrder.orderId,
          currentNode.stepId,
          currentNode.title,
          expectedCode,
          scanned,
          "WRONG_LENS"
        );
      }
    },
    [activeOrder, currentNode, emitErrorPrevented, getExpectedBarcode, sfxEnabled]
  );

  const handleVerifyAwb = useCallback(
    (rawScan: string) => {
      if (!activeOrder || !currentNode) return;
      const scanned = rawScan.trim().toUpperCase();
      if (!scanned) return;

      const expectedAwb = activeOrder.expectedBarcodes.awb.toUpperCase();
      if (scanned === expectedAwb) {
        setMismatchLock(null);
        setAwbVerified(true);
        setAwbInput(scanned);
        playSfx("chirp", sfxEnabled);
      } else {
        playSfx("buzz", sfxEnabled);
        setMismatchLock({
          headline: "WRONG SHIPPING LABEL — DO NOT PACK",
          expectedLabel: `ORDER ${activeOrder.orderId} [${expectedAwb}]`,
          scannedLabel: `MISMATCHED AWB [${scanned}]`,
        });
        setAwbVerified(false);
        emitErrorPrevented(
          activeOrder.orderId,
          currentNode.stepId,
          currentNode.title,
          expectedAwb,
          scanned,
          "WRONG_AWB"
        );
      }
    },
    [activeOrder, currentNode, emitErrorPrevented, sfxEnabled]
  );

  const handleVerifyCustomerPhone = useCallback(
    (digits: string) => {
      if (!activeOrder || !currentNode) return;
      const cleaned = digits.trim();
      if (!cleaned) return;

      if (cleaned === activeOrder.customerPhoneLast4) {
        setPhoneVerified(true);
        setPhoneMismatchError(null);
        setPhoneInput(cleaned);
      } else {
        setPhoneVerified(false);
        setPhoneMismatchError(
          `WRONG CUSTOMER DIGITS: ENTERED "${cleaned}" — VERIFY ORDER ${activeOrder.orderId}`
        );
        emitErrorPrevented(
          activeOrder.orderId,
          currentNode.stepId,
          currentNode.title,
          activeOrder.customerPhoneLast4,
          cleaned,
          "WRONG_CUSTOMER"
        );
      }
    },
    [activeOrder, currentNode, emitErrorPrevented]
  );

  const handleMarkDone = useCallback(() => {
    if (notDoneModalOpen || !currentNode || !isStepGateSatisfied) return;

    const isRoleWorkflow =
      mode === "store" &&
      (storeRole === "optometrist" || storeRole === "stylist");
    if (!activeOrder && !isRoleWorkflow) return;

    const durationSec = getSilentElapsedSec();
    const completedOnTime = durationSec <= currentNode.targetSec;
    playSfx("chirp", sfxEnabled);
    const trackingId =
      activeOrder?.orderId ??
      activeToken?.tokenId ??
      `STORE-${storeRole.toUpperCase()}`;

    if (isQuarantined && activeOrder) {
      emitEvent(
        "STEP_COMPLETED",
        activeOrder.orderId,
        QUARANTINE_STEP.id,
        QUARANTINE_STEP.title,
        {
          durationSec,
          targetSec: QUARANTINE_STEP.targetSec,
          completedOnTime,
        }
      );
      syncOrderTracking(
        activeOrder,
        stepStatuses,
        stepIndex,
        "QUARANTINED",
        false
      );
      setActiveOrder(null);
      setIsQuarantined(false);
      setOrderOnHold(false);
      setStepIndex(0);
      setLastQcResult(null);
      return;
    }

    const updatedStatuses: Record<string, StepStatusEntry> = {
      ...stepStatuses,
      [currentNode.stepId]: {
        status: "DONE",
        completedOnTime,
        durationSec,
      },
    };
    setStepStatuses(updatedStatuses);

    emitEvent(
      "STEP_COMPLETED",
      trackingId,
      currentNode.stepId,
      currentNode.title,
      {
        durationSec,
        targetSec: currentNode.targetSec,
        completedOnTime,
      }
    );

    // Dynamic Branching on Pass
    let nextIdx = -1;
    if (currentNode.onPassNextStepId !== "COMPLETE_ORDER") {
      const explicitIdx = stepNodes.findIndex(
        (n) => n.stepId === currentNode.onPassNextStepId
      );
      if (explicitIdx !== -1) {
        nextIdx = explicitIdx;
      } else if (stepIndex + 1 < stepNodes.length) {
        nextIdx = stepIndex + 1;
      }
    }

    if (nextIdx !== -1) {
      setStepIndex(nextIdx);
      setLastQcResult(null);
      resetStepInterlocks();
      if (activeOrder) {
        syncOrderTracking(
          activeOrder,
          updatedStatuses,
          nextIdx,
          "IN_PROGRESS",
          false
        );
      }
    } else if (activeOrder) {
      const totalDuration = orderStartTimeRef.current
        ? Math.max(1, Math.round((Date.now() - orderStartTimeRef.current) / 1000))
        : durationSec;

      emitEvent(
        "ORDER_COMPLETED",
        activeOrder.orderId,
        currentNode.stepId,
        "Order Completed",
        {
          durationSec: totalDuration,
          targetSec: activeOrder.slaTargetSec,
          completedOnTime: totalDuration <= activeOrder.slaTargetSec,
        }
      );

      syncOrderTracking(
        activeOrder,
        updatedStatuses,
        stepIndex,
        "COMPLETED",
        false
      );

      if (mode === "factory") {
        const updatedPickup = appendReadyForPickupOrder(activeOrder);
        setReadyForPickupOrders(updatedPickup);
        broadcastFloorMessage({
          type: "ORDER_DISPATCHED_TO_STORE",
          payload: activeOrder,
        });
      } else if (mode === "store" && storeRole === "dispenser") {
        const updatedPickup = removeReadyForPickupOrder(activeOrder.orderId);
        setReadyForPickupOrders(updatedPickup);
      }

      setActiveOrder(null);
      setOrderOnHold(false);
      setStepIndex(0);
      setLastQcResult(null);
      resetStepInterlocks();
      orderStartTimeRef.current = null;
    } else {
      setStepIndex(0);
      resetStepInterlocks();
    }
  }, [
    activeOrder,
    activeToken?.tokenId,
    currentNode,
    emitEvent,
    getSilentElapsedSec,
    isQuarantined,
    isStepGateSatisfied,
    mode,
    notDoneModalOpen,
    resetStepInterlocks,
    sfxEnabled,
    stepIndex,
    stepNodes,
    stepStatuses,
    storeRole,
    syncOrderTracking,
  ]);

  const handleStepRollback = useCallback(() => {
    if (notDoneModalOpen || isQuarantined || orderOnHold || stepIndex <= 0)
      return;
    const prevNode = stepNodes[stepIndex - 1];
    const trackingId =
      activeOrder?.orderId ??
      activeToken?.tokenId ??
      `STORE-${storeRole.toUpperCase()}`;

    if (prevNode) {
      emitEvent(
        "STEP_ROLLBACK",
        trackingId,
        prevNode.stepId,
        `Rollback to ${prevNode.title}`
      );
    }
    const nextIdx = Math.max(0, stepIndex - 1);
    setStepIndex(nextIdx);
    setLastQcResult(null);
    resetStepInterlocks();
    if (activeOrder) {
      syncOrderTracking(activeOrder, stepStatuses, nextIdx, "IN_PROGRESS", false);
    }
  }, [
    activeOrder,
    activeToken?.tokenId,
    emitEvent,
    isQuarantined,
    notDoneModalOpen,
    orderOnHold,
    resetStepInterlocks,
    stepIndex,
    stepNodes,
    stepStatuses,
    storeRole,
    syncOrderTracking,
  ]);

  const handleExecuteOnFailAction = useCallback(
    (reason: string) => {
      if (!activeOrder || !currentNode) return;
      setNotDoneModalOpen(false);
      setAiResolution(null);

      const durationSec = getSilentElapsedSec();
      const updatedStatuses: Record<string, StepStatusEntry> = {
        ...stepStatuses,
        [currentNode.stepId]: {
          status: "NOT_DONE",
          durationSec,
          note: reason,
        },
      };
      setStepStatuses(updatedStatuses);

      const isRouteRedBin =
        currentNode.onFailAction === "ROUTE_RED_BIN" ||
        reason === "DEFECT / DAMAGE" ||
        reason.startsWith("AI STOP_LINE");

      emitEvent(
        isRouteRedBin ? "DEFECT_FLAGGED" : "STEP_NOT_DONE",
        activeOrder.orderId,
        currentNode.stepId,
        currentNode.title,
        {
          durationSec,
          targetSec: currentNode.targetSec,
          defectReason: reason,
        }
      );

      if (
        currentNode.onFailAction === "JUMP_TO_STEP" &&
        currentNode.onFailJumpStepId
      ) {
        const jumpIdx = stepNodes.findIndex(
          (s) => s.stepId === currentNode.onFailJumpStepId
        );
        if (jumpIdx !== -1) {
          setStepIndex(jumpIdx);
          setLastQcResult(null);
          resetStepInterlocks();
          syncOrderTracking(
            activeOrder,
            updatedStatuses,
            jumpIdx,
            "IN_PROGRESS",
            false
          );
          setSupervisorBanner(
            `ROUTED TO ${stepNodes[jumpIdx].title.toUpperCase()} (${reason})`
          );
          return;
        }
      }

      const alert: ActiveAlert = {
        id: `alert-${Date.now()}`,
        timestamp: new Date().toISOString(),
        orderId: activeOrder.orderId,
        stationId,
        stepId: currentNode.stepId,
        stepTitle: currentNode.title,
        defectReason: reason,
      };
      appendStoredAlert(alert);
      broadcastFloorMessage({ type: "DEFECT_ALERT", payload: alert });
      playSfx("alert", sfxEnabled);

      syncOrderTracking(
        activeOrder,
        updatedStatuses,
        stepIndex,
        isRouteRedBin ? "QUARANTINED" : "NEEDS_REVIEW",
        !isRouteRedBin
      );

      // Stop workflow for this order and show Supervisor Acknowledgment Pending screen with Move Further option
      setPendingAckOrder({
        orderId: activeOrder.orderId,
        stepTitle: currentNode.title,
        reason,
        acknowledged: false,
      });
      setActiveOrder(null);
      setIsQuarantined(false);
      setOrderOnHold(false);
      setStepIndex(0);
      setLastQcResult(null);
      resetStepInterlocks();
    },
    [
      activeOrder,
      currentNode,
      emitEvent,
      getSilentElapsedSec,
      resetStepInterlocks,
      stepIndex,
      stepNodes,
      stepStatuses,
      sfxEnabled,
      stationId,
      syncOrderTracking,
    ]
  );

  const handleAskCopilot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!copilotQuestion.trim() || copilotLoading) return;
    setCopilotLoading(true);
    try {
      const res = await fetch("/api/floor-copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: copilotQuestion.trim(),
          mode,
          role: storeRole,
          order: activeOrder,
          currentStep: currentNode,
          activeLock: mismatchLock?.headline ?? thresholdBreach ?? null,
        }),
      });
      const data = (await res.json()) as {
        summary?: string;
        bullets?: string[];
        error?: string;
        _trace?: AiTraceRecord;
      };
      if (data._trace) {
        appendStoredAiTrace(data._trace);
        broadcastFloorMessage({ type: "AI_TRACE_LOGGED", payload: data._trace });
      }
      if (!res.ok) {
        throw new Error(data.error || "Copilot request failed");
      }
      setCopilotAnswer({
        summary: data.summary || "TECHNICAL GUIDANCE",
        bullets: Array.isArray(data.bullets) ? data.bullets : [],
      });
    } catch (err) {
      setCopilotAnswer({
        summary: "COPILOT ERROR",
        bullets: [
          err instanceof Error ? err.message : "Unable to reach Floor Copilot.",
        ],
      });
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleAskFloorOsException = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiIssueInput.trim() || aiSolving) return;
    setAiSolving(true);
    setAiResolution(null);
    try {
      const res = await fetch("/api/resolve-exception", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: activeOrder?.orderId ?? "N/A",
          mode,
          role: storeRole,
          frameModel: activeOrder
            ? `${activeOrder.brand} ${activeOrder.model} (${activeOrder.frameType})`
            : "Eyewear Frame",
          rx: activeOrder?.rx,
          currentStepTitle: currentNode?.title ?? "Workstation Step",
          issueDescription: aiIssueInput.trim(),
        }),
      });
      const data = (await res.json()) as ExceptionResolution & {
        _trace?: AiTraceRecord;
      };
      if (data._trace) {
        appendStoredAiTrace(data._trace);
        broadcastFloorMessage({ type: "AI_TRACE_LOGGED", payload: data._trace });
      }
      setAiResolution(data);
    } catch {
      setAiResolution({
        severity: "HIGH",
        actionTitle: "MANUAL BENCH INSPECTION",
        steps: [
          "Pause assembly and inspect frame under bench light.",
          "If structural damage is found, route to Quarantine Red Bin.",
        ],
        routeToRedBin: false,
        supervisorNote: "Network error — applied local fallback.",
        offlineFallback: true,
      });
    } finally {
      setAiSolving(false);
    }
  };

  const handleResolveAiException = (routeToRedBin: boolean) => {
    if (!activeOrder || !currentNode || !aiResolution) return;
    emitEvent(
      "AI_EXCEPTION_RESOLVED",
      activeOrder.orderId,
      currentNode.stepId,
      currentNode.title,
      {
        defectReason: `AI_${aiResolution.severity}: ${aiResolution.actionTitle}`,
      }
    );

    if (routeToRedBin) {
      handleExecuteOnFailAction(`AI STOP_LINE: ${aiResolution.actionTitle}`);
    } else {
      setNotDoneModalOpen(false);
      setAiResolution(null);
      setAiIssueInput("");
    }
  };

  const handleCreateWalkIn = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = walkInName.trim().toUpperCase() || "WALK-IN GUEST";
    const cleanPhone4 =
      walkInPhone4.replace(/\D/g, "").slice(-4).padStart(4, "0") || "0000";
    const numId = Math.floor(300 + Math.random() * 699);
    const tokenId = `TKN-${numId}`;

    const newToken: CustomerToken = {
      tokenId,
      customerName: cleanName,
      timestamp: new Date().toISOString(),
      lensType: "SINGLE VISION",
      source: "walk-in",
      status: "WAITING",
      rx: {
        left: {
          sph: walkInSph.trim() || "-1.50",
          cyl: walkInCyl.trim() || "-0.50",
          axis: "090°",
          coating: "HYDRO-AR + UV400",
        },
        right: {
          sph: walkInSph.trim() || "-1.50",
          cyl: walkInCyl.trim() || "-0.50",
          axis: "090°",
          coating: "HYDRO-AR + UV400",
        },
        pd: "63.0 mm",
      },
    };

    setMode("store");
    setWalkInModalOpen(false);
    setWalkInName("");
    setWalkInPhone4("");

    if (walkInService === "EYE TEST") {
      setStoreRole("optometrist");
      emitEvent("WALKIN_CREATED", tokenId, "walkin_opto", `Walk-In: ${cleanName}`);
    } else if (walkInService === "FRAME STYLING") {
      appendStoredToken(newToken);
      setStylistTokens((prev) => [newToken, ...prev]);
      setActiveToken(newToken);
      setStoreRole("stylist");
      emitEvent(
        "WALKIN_CREATED",
        tokenId,
        "walkin_stylist",
        `Walk-In Styling: ${cleanName}`
      );
    } else {
      const repairOrder: OrderPayload = {
        orderId: `LK-${numId}`,
        brand: "Lenskart Walk-In",
        model: walkInService === "WARRANTY CLAIM" ? "WARRANTY-SVC" : "REPAIR-SVC",
        frameType: "Full-Rim Acetate",
        material: "Acetate / Metal",
        color: "Customer Frame",
        trayBin: "STORE-BENCH",
        slaTargetSec: 90,
        priority: "STANDARD",
        preferredMode: "store",
        rxType: walkInService,
        expectedBarcodes: {
          leftLens: `LNS-L-${numId}`,
          rightLens: `LNS-R-${numId}`,
          awb: `AWB-BD-${numId}`,
        },
        dispatchBin: {
          code: "COUNTER 01",
          carrier: "IN-STORE HANDOVER",
        },
        customerPhoneLast4: cleanPhone4,
        rx: newToken.rx,
      };
      setStoreRole("dispenser");
      handleOrderScanned(repairOrder);
      emitEvent(
        "WALKIN_CREATED",
        repairOrder.orderId,
        "walkin_dispenser",
        `${walkInService}: ${cleanName}`
      );
    }
  };

  const handleQcComplete = useCallback(
    (result: QcResult) => {
      if (!activeOrder || !currentNode) return;
      setLastQcResult(result);
      const durationSec = getSilentElapsedSec();

      emitEvent(
        result.passed ? "QC_PASS" : "QC_FAIL",
        activeOrder.orderId,
        currentNode.stepId,
        currentNode.title,
        {
          durationSec,
          targetSec: currentNode.targetSec,
          completedOnTime: durationSec <= currentNode.targetSec,
          qcConfidence: result.confidence,
          qcIssues: result.detectedIssues,
        }
      );

      if (result.passed) {
        playSfx("chime", sfxEnabled);
      } else {
        playSfx("buzz", sfxEnabled);
        const reason = result.detectedIssues[0] || "AI VISION QC FAIL";
        const alert: ActiveAlert = {
          id: `alert-${Date.now()}`,
          timestamp: new Date().toISOString(),
          orderId: activeOrder.orderId,
          stationId,
          stepId: currentNode.stepId,
          stepTitle: currentNode.title,
          defectReason: reason.toUpperCase(),
        };
        appendStoredAlert(alert);
        broadcastFloorMessage({ type: "DEFECT_ALERT", payload: alert });
        setIsQuarantined(true);
      }
    },
    [activeOrder, currentNode, emitEvent, getSilentElapsedSec, sfxEnabled, stationId]
  );

  const handleVoiceCommand = useCallback(
    (action: VoiceAction) => {
      if (!currentNode) return;
      if (action === "next") {
        if (isStepGateSatisfied) {
          handleMarkDone();
        }
      } else if (action === "back") {
        handleStepRollback();
      } else if (action === "verify") {
        if (currentNode.hardware.cameraAccess) {
          setQcTriggerSignal((n) => n + 1);
        }
      } else if (action === "defect" || action === "help") {
        if (activeOrder && !isQuarantined) {
          setNotDoneModalOpen(true);
        }
      } else if (action === "repeat") {
        const text = activeOrder
          ? interpolateOrderTemplate(currentNode.instruction, activeOrder)
          : currentNode.instruction;
        speakInstruction(text);
      }
    },
    [
      activeOrder,
      currentNode,
      handleMarkDone,
      handleStepRollback,
      isQuarantined,
      isStepGateSatisfied,
      speakInstruction,
    ]
  );

  const { isListening, lastTranscript, isSupported, toggleListening } =
    useVoiceCommands({
      onCommand: handleVoiceCommand,
      autoStart: false,
    });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }

      // Plug-and-play USB HID barcode scanner listener (< 50ms inter-keystroke burst + Enter)
      if (
        activeOrder &&
        currentNode?.hardware.barcodeInterlock &&
        !isQuarantined &&
        !notDoneModalOpen &&
        !walkInModalOpen &&
        !docsModalOpen
      ) {
        const now = Date.now();
        if (e.key === "Enter") {
          const scanned = hidBufferRef.current.trim();
          hidBufferRef.current = "";
          if (scanned.length >= 4 && now - hidLastKeyTimeRef.current < 120) {
            e.preventDefault();
            if (currentNode.hardware.expectedBarcodeField === "awb") {
              handleVerifyAwb(scanned);
            } else {
              handleVerifyLensPacket(scanned);
            }
            return;
          }
        } else if (e.key.length === 1) {
          if (now - hidLastKeyTimeRef.current > 50) {
            hidBufferRef.current = e.key;
          } else {
            hidBufferRef.current += e.key;
          }
          hidLastKeyTimeRef.current = now;
        }
      }

      if (e.shiftKey) return;

      if (e.code === "Space") {
        if (pendingAckOrder && !notDoneModalOpen && !walkInModalOpen && !docsModalOpen) {
          e.preventDefault();
          setPendingAckOrder(null);
          return;
        }
        if (
          currentNode &&
          !notDoneModalOpen &&
          !walkInModalOpen &&
          !docsModalOpen &&
          isStepGateSatisfied
        ) {
          e.preventDefault();
          handleMarkDone();
        }
      } else if (e.key === "Backspace") {
        if (
          stepIndex > 0 &&
          !notDoneModalOpen &&
          !walkInModalOpen &&
          !docsModalOpen &&
          !isQuarantined
        ) {
          e.preventDefault();
          handleStepRollback();
        }
      } else if (e.key.toLowerCase() === "n" || e.key.toLowerCase() === "d") {
        if (
          activeOrder &&
          !isQuarantined &&
          !notDoneModalOpen &&
          !walkInModalOpen &&
          !docsModalOpen
        ) {
          e.preventDefault();
          setNotDoneModalOpen(true);
        }
      } else if (e.key === "Escape") {
        if (notDoneModalOpen) {
          e.preventDefault();
          setNotDoneModalOpen(false);
        } else if (walkInModalOpen) {
          e.preventDefault();
          setWalkInModalOpen(false);
        } else if (docsModalOpen) {
          e.preventDefault();
          setDocsModalOpen(false);
    setRxExpanded(false);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeOrder,
    currentNode,
    docsModalOpen,
    handleMarkDone,
    handleStepRollback,
    handleVerifyAwb,
    handleVerifyLensPacket,
    isQuarantined,
    isStepGateSatisfied,
    notDoneModalOpen,
    pendingAckOrder,
    resetStepInterlocks,
    sfxEnabled,
    stepIndex,
    walkInModalOpen,
  ]);

  const copy = getHudCopy(locale);
  const localizedStep = currentNode
    ? getLocalizedStepText(
        locale,
        currentNode.stepId,
        currentNode.instruction,
        currentNode.subNote
      )
    : null;

  const instructionText =
    activeOrder && localizedStep
      ? interpolateOrderTemplate(localizedStep.instruction, activeOrder)
      : localizedStep
      ? localizedStep.instruction
      : copy.standbyHeadline;

  const subNoteText =
    activeOrder && localizedStep?.subNote
      ? interpolateOrderTemplate(localizedStep.subNote, activeOrder)
      : localizedStep?.subNote ?? copy.standbySubNote;

  const telemetryText = currentNode?.thresholdRule?.enabled
    ? `${currentNode.thresholdRule.metricName.toUpperCase()}: ${
        currentNode.thresholdRule.minValid ?? "-∞"
      }–${currentNode.thresholdRule.maxValid ?? "∞"} ${currentNode.thresholdRule.unit}`
    : `PART: ${(currentNode?.targetPart ?? "standby").toUpperCase()} // ${
        activeSopDef?.standardCode ?? "TOL: ±0.1MM"
      }`;

  const isRoleActive =
    mode === "store" && (storeRole === "optometrist" || storeRole === "stylist");
  const canAdvance = Boolean((activeOrder || isRoleActive) && isStepGateSatisfied);

  const onTimeStepsCount = useMemo(() => {
    return Object.values(stepStatuses).filter(
      (s) => s.status === "DONE" && s.completedOnTime
    ).length;
  }, [stepStatuses]);

  const totalRefsCount =
    (currentNode?.references.images.length ?? 0) +
    (currentNode?.references.docs.length ?? 0);

  const isAwbInterlock =
    !isQuarantined &&
    Boolean(activeOrder) &&
    Boolean(currentNode?.hardware.barcodeInterlock) &&
    currentNode?.hardware.expectedBarcodeField === "awb";

  const isPacketInterlock =
    !isQuarantined &&
    Boolean(activeOrder) &&
    Boolean(currentNode?.hardware.barcodeInterlock) &&
    currentNode?.hardware.expectedBarcodeField !== "awb";

  const isCustomerHandoverStep =
    mode === "store" &&
    storeRole === "dispenser" &&
    !isQuarantined &&
    Boolean(activeOrder) &&
    currentNode?.stepId === "customer_handover";

  const isSignoffStep =
    !isQuarantined &&
    Boolean(activeOrder) &&
    currentNode?.validatedBy === "SUPERVISOR_SIGNOFF";

  const primaryActionLabel = isQuarantined
    ? copy.confirmQuarantineBtn
    : isAwbInterlock
    ? copy.confirmDispatchBtn
    : isCustomerHandoverStep
    ? copy.completeHandoverBtn
    : copy.markDoneBtn;

  const dockLockReason = useMemo(() => {
    if (!activeOrder || isQuarantined || isStepGateSatisfied) return null;
    if (orderOnHold) return "LOCKED: ORDER ON HOLD";
    if (mismatchLock) return "LOCKED: BARCODE MISMATCH";
    if (thresholdBreach) return "LOCKED: OUT OF SPEC";
    if (currentNode?.riskFlag === "HIGH-PRECISION" && !highPrecisionChecked) {
      return "LOCKED: CONFIRM HIGH-PRECISION GATE";
    }
    if (currentNode?.thresholdRule?.enabled && !thresholdVerified) {
      return `LOCKED: MEASURE ${currentNode.thresholdRule.metricName.toUpperCase()}`;
    }
    if (isAwbInterlock && !awbVerified) {
      return `LOCKED: SCAN AWB (${activeOrder.expectedBarcodes.awb})`;
    }
    if (isPacketInterlock && !packetVerified && currentNode) {
      return `LOCKED: SCAN ${getExpectedBarcode(currentNode, activeOrder)}`;
    }
    if (currentNode?.hardware.cameraAccess && !lastQcResult?.passed) {
      return "LOCKED: RUN AI VISION QC";
    }
    if (isCustomerHandoverStep) {
      return "LOCKED: VERIFY PHONE LAST 4 & PACK-OUT";
    }
    return "LOCKED: COMPLETE GATE";
  }, [
    activeOrder,
    awbVerified,
    currentNode,
    getExpectedBarcode,
    highPrecisionChecked,
    isAwbInterlock,
    isCustomerHandoverStep,
    isPacketInterlock,
    isQuarantined,
    isStepGateSatisfied,
    lastQcResult?.passed,
    mismatchLock,
    orderOnHold,
    packetVerified,
    thresholdBreach,
    thresholdVerified,
  ]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0A0A0A] text-[#F5F5F5]">
      {/* SUPERVISOR DIRECTIVE / SOP PUBLISHED BANNER */}
      {supervisorBanner && (
        <div className="h-8 shrink-0 bg-[#00E676] text-[#0A0A0A] px-4 flex items-center justify-between font-mono text-[11px] font-bold uppercase tracking-[0.15em]">
          <span>{supervisorBanner}</span>
          <button
            type="button"
            onClick={() => setSupervisorBanner(null)}
            className="px-2 py-0.5 bg-[#0A0A0A] text-[#F5F5F5] text-[10px] cursor-pointer"
          >
            DISMISS
          </button>
        </div>
      )}

      {/* TOP BAR (56px iPad-first — 4 clean zones) */}
      <header className="h-[56px] shrink-0 border-b border-[#1F1F1F] bg-[#111111] px-4 flex items-center justify-between">
        {/* ZONE 1: Brand + Mode/Role */}
        <div className="flex items-center gap-3 pr-4 border-r border-[#1F1F1F] min-w-0 h-full">
          <span className="font-mono text-xs font-bold tracking-[0.15em] uppercase text-[#F5F5F5] whitespace-nowrap">
            FLOOR-OS
          </span>

          <div className="flex border border-[#1F1F1F] bg-[#0A0A0A]">
            <button
              type="button"
              disabled={trayLocked}
              onClick={() => handleModeSwitch("factory")}
              className={`px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.15em] transition-colors ${
                trayLocked ? "cursor-not-allowed opacity-70" : "cursor-pointer"
              } ${
                mode === "factory"
                  ? "bg-[#F5F5F5] text-[#0A0A0A] font-bold"
                  : "text-[#737373] hover:text-[#F5F5F5]"
              }`}
            >
              FACTORY
            </button>
            <button
              type="button"
              disabled={trayLocked}
              onClick={() => handleModeSwitch("store")}
              className={`px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-l border-[#1F1F1F] transition-colors ${
                trayLocked ? "cursor-not-allowed opacity-70" : "cursor-pointer"
              } ${
                mode === "store"
                  ? "bg-[#F5F5F5] text-[#0A0A0A] font-bold"
                  : "text-[#737373] hover:text-[#F5F5F5]"
              }`}
            >
              STORE
            </button>
          </div>

          {mode === "store" && (
            <div className="flex border border-[#1F1F1F] bg-[#0A0A0A]">
              {(["optometrist", "stylist", "dispenser"] as const).map(
                (role, idx) => (
                  <button
                    key={role}
                    type="button"
                    disabled={trayLocked}
                    onClick={() => handleStoreRoleSwitch(role)}
                    className={`px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors ${
                      trayLocked ? "cursor-not-allowed opacity-70" : "cursor-pointer"
                    } ${idx > 0 ? "border-l border-[#1F1F1F]" : ""} ${
                      storeRole === role
                        ? "bg-[#00E676] text-[#0A0A0A] font-bold"
                        : "text-[#737373] hover:text-[#F5F5F5]"
                    }`}
                  >
                    {role}
                  </button>
                )
              )}
            </div>
          )}

          {mode === "store" && !trayLocked && (
            <button
              type="button"
              onClick={() => setWalkInModalOpen(true)}
              className="flex items-center gap-1 px-2.5 py-1 border border-[#00E676] bg-[#0A0A0A] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A] font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>WALK-IN</span>
            </button>
          )}
        </div>

        {/* ZONE 2: Active Station / Order Context Pill */}
        <div className="hidden lg:flex items-center gap-2 px-4 border-r border-[#1F1F1F] h-full">
          <div className="flex items-center gap-2 px-2.5 py-1 border border-[#1F1F1F] bg-[#0A0A0A] font-mono text-[10px] uppercase tracking-[0.14em]">
            <span className="text-[#737373]">{stationId}</span>
            <span className="text-[#3F3F46]">{"//"}</span>
            <span
              className={
                activeOrder
                  ? "text-[#00E676] font-bold tabular-nums"
                  : "text-[#737373]"
              }
            >
              {activeOrder ? activeOrder.orderId : "IDLE"}
            </span>
            {trayLocked && <Lock className="w-2.5 h-2.5 text-[#FFB300]" />}
            {activeOrder?.priority === "RUSH" && (
              <span className="text-[#FFB300] font-bold">RUSH</span>
            )}
          </div>
        </div>

        {/* ZONE 3: Utility Popover (PREFS) */}
        <div className="relative px-4 border-r border-[#1F1F1F] h-full flex items-center">
          <button
            type="button"
            onClick={() => setPrefsOpen((v) => !v)}
            className={`flex items-center gap-2 px-2.5 py-1 border font-mono text-[10px] uppercase tracking-[0.14em] cursor-pointer transition-colors ${
              prefsOpen || isListening
                ? "border-[#00E676] text-[#00E676] bg-[#0A0A0A]"
                : "border-[#1F1F1F] text-[#A1A1AA] bg-[#0A0A0A] hover:text-[#F5F5F5]"
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>PREFS</span>
            <span className="text-[#737373]">
              [{locale.toUpperCase()}
              {isListening ? " • MIC" : ""}]
            </span>
          </button>

          {prefsOpen && (
            <div className="absolute right-4 top-[50px] z-50 w-[260px] border border-[#262626] bg-[#111111] p-3.5 space-y-3 shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#1F1F1F] pb-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
                <span>WORKSTATION PREFS</span>
                <button
                  type="button"
                  onClick={() => setPrefsOpen(false)}
                  className="text-[#737373] hover:text-[#F5F5F5] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-1">
                <label className="block font-mono text-[9px] uppercase tracking-[0.15em] text-[#737373]">
                  STATION ID
                </label>
                <select
                  value={stationId}
                  disabled={trayLocked}
                  onChange={(e) => setStationId(e.target.value)}
                  className="w-full bg-[#0A0A0A] border border-[#1F1F1F] px-2.5 py-1.5 font-mono text-[11px] font-bold uppercase text-[#00E676] focus:outline-none disabled:opacity-60"
                >
                  {STATION_IDS.map((id) => (
                    <option key={id} value={id} className="bg-[#111111] text-[#F5F5F5]">
                      {id}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#A1A1AA]">
                  LANGUAGE
                </span>
                <div className="flex border border-[#1F1F1F] bg-[#0A0A0A]">
                  {(["en", "hi"] as const).map((lang, idx) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setLocale(lang)}
                      className={`px-2.5 py-1 font-mono text-[10px] uppercase cursor-pointer ${
                        idx > 0 ? "border-l border-[#1F1F1F]" : ""
                      } ${
                        locale === lang
                          ? "bg-[#F5F5F5] text-[#0A0A0A] font-bold"
                          : "text-[#737373] hover:text-[#F5F5F5]"
                      }`}
                    >
                      {lang.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#A1A1AA]">
                  AUDIO SFX
                </span>
                <button
                  type="button"
                  onClick={() => setSfxEnabled((v) => !v)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 border font-mono text-[10px] uppercase cursor-pointer ${
                    sfxEnabled
                      ? "border-[#00E676] text-[#00E676] bg-[#0A0A0A]"
                      : "border-[#1F1F1F] text-[#737373] bg-[#0A0A0A]"
                  }`}
                >
                  {sfxEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                  <span>{sfxEnabled ? "ON" : "OFF"}</span>
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#A1A1AA]">
                  VOICE MIC
                </span>
                <button
                  type="button"
                  onClick={toggleListening}
                  disabled={!isSupported}
                  className={`flex items-center gap-1.5 px-2.5 py-1 border font-mono text-[10px] uppercase cursor-pointer disabled:opacity-40 ${
                    isListening
                      ? "border-[#FFB300] text-[#FFB300] bg-[#0A0A0A]"
                      : "border-[#1F1F1F] text-[#737373] bg-[#0A0A0A]"
                  }`}
                >
                  {isListening ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                  <span>{isListening ? "ARMED" : "OFF"}</span>
                </button>
              </div>

              {isListening && lastTranscript && (
                <div className="border-t border-[#1F1F1F] pt-2 font-mono text-[10px] text-[#737373] truncate">
                  LAST: <span className="text-[#F5F5F5]">{lastTranscript}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ZONE 4: AI Copilot + Supervisor + User Badge */}
        <div className="flex items-center gap-2 pl-4">
          <button
            type="button"
            onClick={() => setCopilotOpen((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1 border font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer ${
              copilotOpen
                ? "border-[#00E676] bg-[#00E676] text-[#0A0A0A]"
                : "border-[#00E676] text-[#00E676] bg-[#0A0A0A] hover:bg-[#00E676] hover:text-[#0A0A0A]"
            }`}
          >
            <Cpu className="w-3 h-3" />
            <span>AI COPILOT</span>
          </button>

          {currentUser && currentUser.role !== "FLOOR_STAFF" && (
            <Link
              href="/supervisor"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 px-2.5 py-1 border border-[#1F1F1F] bg-[#0A0A0A] font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5] hover:border-[#737373] transition-colors"
            >
              <span>SUPERVISOR</span>
              <ArrowUpRight className="w-3 h-3" />
            </Link>
          )}

          <UserBadgeControls user={currentUser} />
        </div>
      </header>

      {/* MAIN SPLIT WORKSPACE (iPad Portrait stacked / Landscape & Desktop split) */}
      <main className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* LEFT PANE */}
        <section className="w-full lg:w-[52%] h-[42vh] lg:h-full border-b lg:border-b-0 lg:border-r border-[#1F1F1F] min-w-0 shrink-0">
          {mode === "store" && storeRole === "optometrist" ? (
            <OptometristRxPanel onPublishRx={handlePublishRx} />
          ) : mode === "store" && storeRole === "stylist" ? (
            <StylistMatchPanel
              tokens={stylistTokens}
              activeToken={activeToken}
              onSelectToken={setActiveToken}
              onLockFrameToOrder={handleLockFrameToOrder}
            />
          ) : !activeOrder ? (
            <QrIntake
              onOrderScanned={handleOrderScanned}
              readyForPickupOrders={readyForPickupOrders}
              showPickupQueue={mode === "store" && storeRole === "dispenser"}
            />
          ) : currentNode?.hardware.cameraAccess && !isQuarantined ? (
            <VisionQcPanel
              order={activeOrder}
              triggerSignal={qcTriggerSignal}
              customPrompt={
                currentNode.hardware.cameraPrompt
                  ? interpolateOrderTemplate(
                      currentNode.hardware.cameraPrompt,
                      activeOrder
                    )
                  : undefined
              }
              onQcComplete={handleQcComplete}
            />
          ) : (
            <GlassesSchematic
              activePart={currentNode?.targetPart ?? "none"}
              status={
                isQuarantined || mismatchLock || thresholdBreach
                  ? "defect"
                  : lastQcResult?.passed ||
                    packetVerified ||
                    awbVerified ||
                    thresholdVerified
                  ? "pass"
                  : "active"
              }
              telemetryLabel={telemetryText}
              orderId={activeOrder.orderId}
            />
          )}
        </section>

        {/* RIGHT PANE */}
        <section className="w-full lg:w-[48%] flex-1 lg:h-full flex flex-col justify-between min-w-0 bg-[#0A0A0A] relative min-h-0">
          {/* PENDING SUPERVISOR ACKNOWLEDGMENT SCREEN (After NOT DONE) */}
          {pendingAckOrder && !activeOrder && (
            <div className="absolute inset-0 z-30 bg-[#0A0A0A] flex flex-col justify-between">
              <div className="h-12 border-b border-[#262626] bg-[#111111] px-5 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em]">
                <span className="text-[#FFB300] font-bold">
                  WORKFLOW STOPPED {"//"} {pendingAckOrder.orderId}
                </span>
                <span
                  className={
                    pendingAckOrder.acknowledged
                      ? "text-[#00E676] font-bold"
                      : "text-[#FFB300] font-bold"
                  }
                >
                  {pendingAckOrder.acknowledged
                    ? "ACKNOWLEDGED"
                    : "PENDING SUPERVISOR"}
                </span>
              </div>

              <div className="flex-1 p-6 lg:p-8 flex flex-col justify-center">
                <div
                  className={`border-2 bg-[#111111] p-6 space-y-4 ${
                    pendingAckOrder.acknowledged
                      ? "border-[#00E676]"
                      : "border-[#FFB300]"
                  }`}
                >
                  <div
                    className={`font-mono text-xs font-bold uppercase tracking-[0.15em] ${
                      pendingAckOrder.acknowledged
                        ? "text-[#00E676]"
                        : "text-[#FFB300]"
                    }`}
                  >
                    {pendingAckOrder.acknowledged
                      ? `ACKNOWLEDGED BY SUPERVISOR (${pendingAckOrder.supervisorAction ?? "APPROVED"})`
                      : "YET TO BE ACKNOWLEDGED BY SUPERVISOR"}
                  </div>

                  <div className="font-sans text-3xl font-bold leading-tight text-[#F5F5F5]">
                    Order {pendingAckOrder.orderId} paused at{" "}
                    {pendingAckOrder.stepTitle}
                  </div>

                  <div className="border border-[#262626] bg-[#0A0A0A] p-3 font-mono text-xs space-y-1">
                    <div className="text-[#737373]">
                      FLAGGED REASON:{" "}
                      <span className="text-[#FF3B30] font-bold">
                        {pendingAckOrder.reason}
                      </span>
                    </div>
                    <div className="text-[#737373]">
                      STATUS:{" "}
                      <span className="text-[#F5F5F5]">
                        {pendingAckOrder.acknowledged
                          ? "Supervisor reviewed. Re-scan order later to resume, or move further now."
                          : "Supervisor Control Tower notified. You can move further to the next order."}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="h-[88px] shrink-0 border-t border-[#262626]">
                <button
                  type="button"
                  onClick={() => setPendingAckOrder(null)}
                  className="w-full h-full bg-[#00E676] text-[#0A0A0A] hover:bg-[#00C864] font-mono text-sm font-bold uppercase tracking-[0.15em] flex items-center justify-center cursor-pointer transition-colors"
                >
                  MOVE FURTHER — NEXT ORDER [SPACE]
                </button>
              </div>
            </div>
          )}

          {/* ORDER ON HOLD SUPERVISOR DIRECTIVE LOCK */}
          {orderOnHold && activeOrder && (
            <div className="absolute inset-0 z-30 bg-[#0A0A0A]/95 flex flex-col items-center justify-center p-8 text-center">
              <div className="w-full max-w-[460px] border-2 border-[#FFB300] bg-[#111111] p-6 space-y-3">
                <div className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-[#FFB300]">
                  SUPERVISOR REVIEW // ORDER {activeOrder.orderId}
                </div>
                <div className="font-sans text-2xl font-bold text-[#FFB300]">
                  {copy.holdTitle}
                </div>
                <p className="font-mono text-xs text-[#737373]">
                  {copy.holdSub}
                </p>
              </div>
            </div>
          )}

          {/* Step Header Strip (NO LIVE TIMER, ON-TIME STEPS: X / Y + STANDARDS & DOCS) */}
          <div className="shrink-0 h-12 border-b border-[#262626] bg-[#111111] px-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`font-mono text-[11px] uppercase tracking-[0.15em] font-bold truncate ${
                  isQuarantined || mismatchLock || thresholdBreach
                    ? "text-[#FF3B30]"
                    : "text-[#F5F5F5]"
                }`}
              >
                {!activeOrder && !isRoleActive
                  ? "STEP 00 / 00 // STANDBY"
                  : isQuarantined
                  ? "EXCEPTION // QUARANTINE_RED_BIN"
                  : `STEP ${String(stepIndex + 1).padStart(2, "0")} / ${String(
                      stepNodes.length
                    ).padStart(2, "0")} // ${currentNode?.title.toUpperCase()}`}
              </span>

              {currentNode?.riskFlag && (
                <span className="shrink-0 px-1.5 py-0.5 border border-[#FFB300] text-[#FFB300] font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                  {currentNode.riskFlag}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {totalRefsCount > 0 && (
                <button
                  type="button"
                  onClick={() => setDocsModalOpen(true)}
                  className="flex items-center gap-1 px-2 py-0.5 border border-[#00E676] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A] font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer"
                >
                  <BookOpen className="w-3 h-3" />
                  <span>STANDARDS &amp; DOCS ({totalRefsCount})</span>
                </button>
              )}

              {stepIndex > 0 && !isQuarantined && (
                <button
                  type="button"
                  onClick={handleStepRollback}
                  className="flex items-center gap-1 px-2 py-0.5 border border-[#262626] text-[#737373] hover:text-[#F5F5F5] font-mono text-[10px] uppercase cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>BACK</span>
                </button>
              )}

              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.1em] tabular-nums text-[#00E676]">
                {activeOrder
                  ? `ON-TIME: ${onTimeStepsCount}/${stepNodes.length}`
                  : "ON-TIME: 0/0"}
              </span>
            </div>
          </div>

          {/* Segmented Step Progress Strip */}
          {activeOrder && stepNodes.length > 0 && !isQuarantined && (
            <div className="shrink-0 h-[4px] w-full bg-[#111111] flex gap-[2px]">
              {stepNodes.map((node, idx) => {
                const st = stepStatuses[node.stepId]?.status;
                const isCurrent = idx === stepIndex;
                const segColor =
                  st === "DONE"
                    ? "bg-[#00E676]"
                    : st === "NOT_DONE"
                    ? "bg-[#FF3B30]"
                    : isCurrent
                    ? "bg-[#F5F5F5]"
                    : "bg-[#1F1F1F]";
                return (
                  <div
                    key={node.stepId}
                    title={`${idx + 1}. ${node.title}`}
                    className={`flex-1 h-full transition-colors ${segColor}`}
                  />
                );
              })}
            </div>
          )}

          {/* Command Area (Zero-scroll breathing room on 1280x800) */}
          <div className="flex-1 flex flex-col justify-between min-h-0 overflow-y-auto">
            {/* HEADLINE ZONE */}
            <div className="px-7 py-5 space-y-2.5">
              <div className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
                {activeOrder
                  ? `${activeOrder.brand.toUpperCase()} // ${activeOrder.model.toUpperCase()} // ${
                      activeSopDef?.standardCode ?? activeOrder.frameType.toUpperCase()
                    }`
                  : mode === "store"
                  ? `STORE MODE // ROLE: ${storeRole.toUpperCase()}`
                  : "AWAITING TRAY ASSIGNMENT"}
              </div>

              {/* Compact Inline Optical Rx Bar */}
              {activeOrder && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-y border-[#1F1F1F] font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                    <span className="truncate">
                      <span className="text-[#737373]">OS</span> {activeOrder.rx.left.sph} / {activeOrder.rx.left.cyl} × {activeOrder.rx.left.axis}
                      <span className="text-[#3F3F46] mx-2">|</span>
                      <span className="text-[#737373]">OD</span> {activeOrder.rx.right.sph} / {activeOrder.rx.right.cyl} × {activeOrder.rx.right.axis}
                      <span className="text-[#3F3F46] mx-2">|</span>
                      <span className="text-[#737373]">PD</span> {activeOrder.rx.pd}
                      {activeOrder.rx.left.add ? ` • ADD ${activeOrder.rx.left.add}` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRxExpanded((v) => !v)}
                      className="text-[10px] uppercase tracking-[0.14em] text-[#737373] hover:text-[#F5F5F5] cursor-pointer shrink-0"
                    >
                      {rxExpanded ? "HIDE RX" : "EXPAND RX"}
                    </button>
                  </div>

                  {rxExpanded && (
                    <div className="border border-[#1F1F1F] bg-[#111111]">
                      <div className="grid grid-cols-5 border-b border-[#1F1F1F] font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
                        <div className="p-2 border-r border-[#1F1F1F]">EYE</div>
                        <div className="p-2 border-r border-[#1F1F1F]">SPH</div>
                        <div className="p-2 border-r border-[#1F1F1F]">CYL</div>
                        <div className="p-2 border-r border-[#1F1F1F]">AXIS</div>
                        <div className="p-2">COATING</div>
                      </div>
                      <div className="grid grid-cols-5 border-b border-[#1F1F1F] font-mono text-xs tabular-nums">
                        <div className="p-2 border-r border-[#1F1F1F] text-[#737373] font-bold">OS [L]</div>
                        <div className="p-2 border-r border-[#1F1F1F] text-[#F5F5F5]">{activeOrder.rx.left.sph}</div>
                        <div className="p-2 border-r border-[#1F1F1F] text-[#F5F5F5]">{activeOrder.rx.left.cyl}</div>
                        <div className="p-2 border-r border-[#1F1F1F] text-[#F5F5F5]">{activeOrder.rx.left.axis}</div>
                        <div className="p-2 text-[#F5F5F5] text-[10px] truncate">{activeOrder.rx.left.coating}</div>
                      </div>
                      <div className="grid grid-cols-5 font-mono text-xs tabular-nums">
                        <div className="p-2 border-r border-[#1F1F1F] text-[#737373] font-bold">OD [R]</div>
                        <div className="p-2 border-r border-[#1F1F1F] text-[#F5F5F5]">{activeOrder.rx.right.sph}</div>
                        <div className="p-2 border-r border-[#1F1F1F] text-[#F5F5F5]">{activeOrder.rx.right.cyl}</div>
                        <div className="p-2 border-r border-[#1F1F1F] text-[#F5F5F5]">{activeOrder.rx.right.axis}</div>
                        <div className="p-2 text-[#F5F5F5] text-[10px] truncate">{activeOrder.rx.right.coating}</div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <h1
                className={`font-sans font-bold text-[30px] xl:text-[38px] leading-[1.04] tracking-[-0.03em] pt-1 ${
                  isQuarantined || mismatchLock || thresholdBreach
                    ? "text-[#FF3B30]"
                    : "text-[#F5F5F5]"
                }`}
              >
                {instructionText}
              </h1>

              <p className="font-mono text-xs text-[#737373] leading-relaxed max-w-[540px]">
                {subNoteText}
              </p>

              {/* Store Mode 3-Stage Retail Journey Breadcrumb + Live Token Context */}
              {mode === "store" && (storeRole === "optometrist" || storeRole === "stylist") && (
                <div className="pt-2 space-y-3">
                  <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em]">
                    <span
                      className={
                        storeRole === "optometrist"
                          ? "px-2 py-1 border border-[#00E676] text-[#00E676] font-bold"
                          : "px-2 py-1 border border-[#1F1F1F] text-[#737373]"
                      }
                    >
                      1. OPTOMETRIST
                    </span>
                    <span className="text-[#3F3F46]">→</span>
                    <span
                      className={
                        storeRole === "stylist"
                          ? "px-2 py-1 border border-[#00E676] text-[#00E676] font-bold"
                          : "px-2 py-1 border border-[#1F1F1F] text-[#737373]"
                      }
                    >
                      2. STYLIST
                    </span>
                    <span className="text-[#3F3F46]">→</span>
                    <span className="px-2 py-1 border border-[#1F1F1F] text-[#737373]">
                      3. DISPENSER
                    </span>
                  </div>

                  {storeRole === "stylist" && activeToken && (
                    <div className="border border-[#1F1F1F] bg-[#111111] p-3.5 space-y-1.5 font-mono text-xs">
                      <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.14em]">
                        <span className="text-[#00E676] font-bold">
                          ACTIVE TOKEN: {activeToken.tokenId} ({activeToken.customerName})
                        </span>
                        <span className="text-[#737373]">{activeToken.lensType}</span>
                      </div>
                      <div className="text-[11px] tabular-nums text-[#F5F5F5]">
                        OS {activeToken.rx.left.sph} / {activeToken.rx.left.cyl} × {activeToken.rx.left.axis}
                        <span className="text-[#3F3F46] mx-2">|</span>
                        OD {activeToken.rx.right.sph} / {activeToken.rx.right.cyl} × {activeToken.rx.right.axis}
                        <span className="text-[#3F3F46] mx-2">|</span>
                        PD {activeToken.rx.pd}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ACTIVE INTERLOCK ZONE (Flat hairline separation, zero box-in-box nesting) */}
            <div className="flex-1 flex flex-col justify-end">
              {/* RED MISMATCH LOCK PANEL */}
              {mismatchLock && (
                <div className="border-t-2 border-[#FF3B30] bg-[#111111] px-7 py-4 space-y-1.5 font-mono">
                  <div className="text-xs font-bold uppercase tracking-[0.15em] text-[#FF3B30]">
                    {mismatchLock.headline}
                  </div>
                  <div className="text-xs text-[#00E676] tabular-nums">
                    EXPECTED: {mismatchLock.expectedLabel}
                  </div>
                  <div className="text-xs text-[#FF3B30] tabular-nums">
                    SCANNED: {mismatchLock.scannedLabel}
                  </div>
                  <div className="text-[11px] uppercase tracking-[0.1em] text-[#F5F5F5] pt-1">
                    System locked. Swap packet and re-scan to continue.
                  </div>
                </div>
              )}

              {/* DYNAMIC THRESHOLD & TOLERANCE VERIFICATION */}
              {!isQuarantined &&
                activeOrder &&
                currentNode?.thresholdRule?.enabled && (
                  <div className="border-t border-[#1F1F1F] px-7 py-5 space-y-3">
                    <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.14em]">
                      <span className="flex items-center gap-2 text-[#F5F5F5]">
                        <Gauge className="w-3.5 h-3.5 text-[#00E676]" />
                        STANDARD &amp; THRESHOLD CHECK
                      </span>
                      <span
                        className={
                          thresholdVerified
                            ? "text-[#00E676] font-bold"
                            : thresholdBreach
                            ? "text-[#FF3B30] font-bold"
                            : "text-[#FFB300]"
                        }
                      >
                        {thresholdVerified
                          ? "WITHIN SPEC"
                          : thresholdBreach
                          ? "OUT OF SPEC"
                          : "MEASURE REQUIRED"}
                      </span>
                    </div>

                    <div className="font-mono text-xs text-[#00E676] tabular-nums">
                      ALLOWED RANGE: {currentNode.thresholdRule.minValid ?? "-∞"}{" "}
                      – {currentNode.thresholdRule.maxValid ?? "∞"}{" "}
                      {currentNode.thresholdRule.unit} (
                      {currentNode.thresholdRule.metricName})
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleVerifyThreshold(thresholdInput);
                      }}
                      className="flex border border-[#262626] bg-[#111111]"
                    >
                      <input
                        type="number"
                        step="any"
                        value={thresholdInput}
                        onChange={(e) => setThresholdInput(e.target.value)}
                        placeholder={`ENTER ${currentNode.thresholdRule.metricName.toUpperCase()} (${currentNode.thresholdRule.unit})`}
                        className="flex-1 min-h-[46px] bg-transparent px-4 py-2.5 font-mono text-sm tabular-nums text-[#F5F5F5] placeholder:text-[#525252] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="min-h-[46px] px-5 py-2.5 border-l border-[#262626] font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-[#00E676] hover:bg-[#1A1A1A] cursor-pointer"
                      >
                        VERIFY VALUE
                      </button>
                    </form>

                    <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                      <span>DEMO TRIGGERS:</span>
                      <button
                        type="button"
                        onClick={() => {
                          const min = currentNode.thresholdRule?.minValid ?? 0;
                          const max = currentNode.thresholdRule?.maxValid ?? min + 1;
                          const mid = Number(((min + max) / 2).toFixed(2));
                          handleVerifyThreshold(String(mid));
                        }}
                        className="hover:text-zinc-200 underline cursor-pointer"
                      >
                        [ SIMULATE IN-RANGE ]
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const max = currentNode.thresholdRule?.maxValid ?? 1;
                          const breach = Number((max + 0.35).toFixed(2));
                          handleVerifyThreshold(String(breach));
                        }}
                        className="hover:text-[#FF3B30] underline cursor-pointer"
                      >
                        [ SIMULATE BREACH ]
                      </button>
                    </div>

                    {thresholdBreach && (
                      <div className="border border-[#FF3B30] bg-[#111111] p-3 space-y-2">
                        <div className="font-mono text-xs font-bold text-[#FF3B30]">
                          {thresholdBreach}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleExecuteOnFailAction(thresholdBreach)
                          }
                          className="px-3 py-1.5 bg-[#FF3B30] text-[#0A0A0A] font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer"
                        >
                          EXECUTE ON-FAIL: {currentNode.onFailAction.replace(/_/g, " ")}
                        </button>
                      </div>
                    )}
                  </div>
                )}

              {/* POKA-YOKE: PACKET VERIFICATION */}
              {isPacketInterlock && activeOrder && currentNode && (
                <div className="border-t border-[#1F1F1F] px-7 py-5 space-y-3">
                  <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em]">
                    <span className="flex items-center gap-2 text-[#F5F5F5]">
                      <ScanBarcode className="w-3.5 h-3.5 text-[#00E676]" />
                      PACKET VERIFICATION INTERLOCK
                    </span>
                    <span
                      className={
                        packetVerified ? "text-[#00E676] font-bold" : "text-[#FFB300]"
                      }
                    >
                      {overrideGrantedBy
                        ? `OVERRIDE BY ${overrideGrantedBy}`
                        : packetVerified
                        ? "VERIFIED"
                        : "SCAN REQUIRED"}
                    </span>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleVerifyLensPacket(packetInput);
                    }}
                    className="flex border border-[#262626] bg-[#111111]"
                  >
                    <input
                      type="text"
                      value={packetInput}
                      onChange={(e) => setPacketInput(e.target.value)}
                      placeholder={`SCAN ${getExpectedBarcode(currentNode, activeOrder)}`}
                      className="flex-1 min-h-[46px] bg-transparent px-4 py-2.5 font-mono text-sm uppercase text-[#F5F5F5] placeholder:text-[#525252] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="min-h-[46px] px-5 py-2.5 border-l border-[#262626] font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-[#00E676] hover:bg-[#1A1A1A] cursor-pointer"
                    >
                      VERIFY
                    </button>
                  </form>

                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                    <div className="flex items-center gap-3">
                      <span>DEMO TRIGGERS:</span>
                      <button
                        type="button"
                        onClick={() =>
                          handleVerifyLensPacket(
                            getExpectedBarcode(currentNode, activeOrder)
                          )
                        }
                        className="hover:text-zinc-200 underline cursor-pointer"
                      >
                        [ SIMULATE VALID ]
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyLensPacket("WRONG-PKT-999")}
                        className="hover:text-[#FF3B30] underline cursor-pointer"
                      >
                        [ SIMULATE WRONG ]
                      </button>
                    </div>
                    <span className="text-[#00E676]/80">● HID SCANNER READY</span>
                  </div>

                  {!packetVerified && (
                    <div>
                      {overridePending ? (
                        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#FFB300]">
                          AWAITING SUPERVISOR UNLOCK...
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleRequestBarcodeOverride}
                          className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#737373] hover:text-[#FFB300] underline cursor-pointer"
                        >
                          BARCODE DAMAGED? REQUEST OVERRIDE
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* HIGH-PRECISION MANDATORY CHECKBOX */}
              {currentNode?.riskFlag === "HIGH-PRECISION" && !isQuarantined && (
                <div className="border-t border-[#1F1F1F] px-7 py-3">
                  <button
                    type="button"
                    onClick={() => setHighPrecisionChecked((v) => !v)}
                    className={`w-full border px-3.5 py-2.5 flex items-center gap-3 font-mono text-xs uppercase tracking-[0.12em] cursor-pointer text-left ${
                      highPrecisionChecked
                        ? "border-[#00E676] bg-[#111111] text-[#00E676]"
                        : "border-[#FFB300] bg-[#111111] text-[#FFB300]"
                    }`}
                  >
                    {highPrecisionChecked ? (
                      <CheckSquare className="w-4 h-4 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 shrink-0" />
                    )}
                    <span>AXIS &amp; TOOLING VERIFIED (HIGH-PRECISION GATE)</span>
                  </button>
                </div>
              )}

              {/* UNBYPASSABLE VISION QC GATE NOTICE */}
              {currentNode?.hardware.cameraAccess &&
                !isQuarantined &&
                !lastQcResult?.passed && (
                  <div className="border-t border-[#1F1F1F] px-7 py-4 font-mono text-[11px] uppercase tracking-[0.12em] text-[#FFB300]">
                    QC INTERLOCK: [SPACE] &amp; &quot;DONE&quot; LOCKED UNTIL VISION QC PASSES
                  </div>
                )}

              {/* 3-WAY DISPATCH MATCH (AWB) */}
              {isAwbInterlock && activeOrder && (
                <div className="border-t border-[#1F1F1F] px-7 py-5">
                  {!awbVerified ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em]">
                        <span className="text-[#F5F5F5]">
                          3-WAY DISPATCH MATCH // TRAY: {activeOrder.orderId}
                        </span>
                        <span className="text-[#00E676]">TRAY OK</span>
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleVerifyAwb(awbInput);
                        }}
                        className="flex border border-[#262626] bg-[#111111]"
                      >
                        <input
                          type="text"
                          value={awbInput}
                          onChange={(e) => setAwbInput(e.target.value)}
                          placeholder={`SCAN AWB (${activeOrder.expectedBarcodes.awb})`}
                          className="flex-1 min-h-[46px] bg-transparent px-4 py-2.5 font-mono text-sm uppercase text-[#F5F5F5] placeholder:text-[#525252] focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="min-h-[46px] px-5 py-2.5 border-l border-[#262626] font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-[#00E676] hover:bg-[#1A1A1A] cursor-pointer"
                        >
                          MATCH AWB
                        </button>
                      </form>

                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                        <div className="flex items-center gap-3">
                          <span>DEMO TRIGGERS:</span>
                          <button
                            type="button"
                            onClick={() =>
                              handleVerifyAwb(activeOrder.expectedBarcodes.awb)
                            }
                            className="hover:text-zinc-200 underline cursor-pointer"
                          >
                            [ SIMULATE VALID AWB ]
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVerifyAwb("AWB-WRONG-9999")}
                            className="hover:text-[#FF3B30] underline cursor-pointer"
                          >
                            [ SIMULATE WRONG AWB ]
                          </button>
                        </div>
                        <span className="text-[#00E676]/80">● HID SCANNER READY</span>
                      </div>

                      <div>
                        {overridePending ? (
                          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#FFB300]">
                            AWAITING SUPERVISOR UNLOCK...
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={handleRequestBarcodeOverride}
                            className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#737373] hover:text-[#FFB300] underline cursor-pointer"
                          >
                            BARCODE DAMAGED? REQUEST OVERRIDE
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-[#00E676] text-[#0A0A0A] p-4 border border-[#00E676]">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.15em]">
                        {overrideGrantedBy
                          ? `OVERRIDE BY ${overrideGrantedBy} // DISPATCH ROUTING`
                          : "3-WAY MATCH VERIFIED // DISPATCH ROUTING"}
                      </div>
                      <div className="font-sans text-3xl font-bold tracking-[-0.02em] mt-1">
                        DROP IN {activeOrder.dispatchBin.code}
                      </div>
                      <div className="font-mono text-xs font-bold uppercase tracking-[0.12em] mt-1">
                        {activeOrder.dispatchBin.carrier}
                        {activeOrder.dispatchBin.cutoff
                          ? ` // ${activeOrder.dispatchBin.cutoff}`
                          : ""}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* SUPERVISOR SIGN-OFF GATE */}
              {isSignoffStep && (
                <div className="border-t border-[#1F1F1F] px-7 py-4 flex items-center justify-between gap-3">
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#FFB300]">
                    {signoffApprovedBy
                      ? `SIGNED OFF BY ${signoffApprovedBy}`
                      : signoffPending
                      ? "AWAITING SUPERVISOR SIGN-OFF..."
                      : "SUPERVISOR SIGN-OFF REQUIRED TO PASS STEP"}
                  </div>
                  {!signoffApprovedBy && !signoffPending && (
                    <button
                      type="button"
                      onClick={handleRequestStepSignoff}
                      className="px-3 py-1.5 bg-[#FFB300] text-[#0A0A0A] font-mono text-[10px] font-bold uppercase cursor-pointer"
                    >
                      REQUEST SIGN-OFF
                    </button>
                  )}
                </div>
              )}

              {/* STORE DISPENSER CUSTOMER HANDOVER GATE */}
              {isCustomerHandoverStep && activeOrder && (
                <div className="border-t border-[#1F1F1F] px-7 py-5 space-y-3">
                  <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em]">
                    <span className="text-[#F5F5F5]">
                      HANDOVER GATE // PHONE LAST 4 DIGITS
                    </span>
                    <span
                      className={
                        phoneVerified ? "text-[#00E676] font-bold" : "text-[#FFB300]"
                      }
                    >
                      {phoneVerified ? "CUSTOMER VERIFIED" : "VERIFY REQUIRED"}
                    </span>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleVerifyCustomerPhone(phoneInput);
                    }}
                    className="flex border border-[#262626] bg-[#111111]"
                  >
                    <input
                      type="text"
                      maxLength={4}
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder={`LAST 4 DIGITS (${activeOrder.customerPhoneLast4})`}
                      className="flex-1 min-h-[46px] bg-transparent px-4 py-2.5 font-mono text-sm tabular-nums text-[#F5F5F5] placeholder:text-[#525252] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="min-h-[46px] px-5 py-2.5 border-l border-[#262626] font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-[#00E676] cursor-pointer"
                    >
                      VERIFY
                    </button>
                  </form>

                  <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                    <span>DEMO TRIGGERS:</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleVerifyCustomerPhone(activeOrder.customerPhoneLast4)
                      }
                      className="hover:text-zinc-200 underline cursor-pointer"
                    >
                      [ SIMULATE VALID PHONE ]
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVerifyCustomerPhone("0000")}
                      className="hover:text-[#FF3B30] underline cursor-pointer"
                    >
                      [ SIMULATE WRONG PHONE ]
                    </button>
                  </div>

                  {phoneMismatchError && (
                    <div className="border border-[#FF3B30] bg-[#111111] px-2.5 py-1.5 font-mono text-[10px] uppercase text-[#FF3B30]">
                      {phoneMismatchError}
                    </div>
                  )}

                  <div className="space-y-1.5 pt-1">
                    {(
                      [
                        {
                          key: "fitAligned",
                          label: "FRAME FIT & ALIGNMENT VERIFIED",
                        },
                        {
                          key: "casePacked",
                          label: "HARD CASE & MICROFIBER CLOTH PACKED",
                        },
                        {
                          key: "warrantyIncluded",
                          label: "1-YEAR WARRANTY CARD INCLUDED",
                        },
                      ] as const
                    ).map((item) => {
                      const checked = handoverChecks[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() =>
                            setHandoverChecks((prev) => ({
                              ...prev,
                              [item.key]: !prev[item.key],
                            }))
                          }
                          className={`w-full border px-2.5 py-1.5 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-left cursor-pointer ${
                            checked
                              ? "border-[#00E676] text-[#00E676] bg-[#111111]"
                              : "border-[#1F1F1F] text-[#737373] bg-[#0A0A0A]"
                          }`}
                        >
                          {checked ? (
                            <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Square className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Dispenser 1-Tap Warranty & Return Check */}
              {mode === "store" &&
                storeRole === "dispenser" &&
                activeOrder &&
                !isCustomerHandoverStep && (
                  <div className="border-t border-[#1F1F1F] px-7 py-3 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setWarrantyStatus(
                          `ELIGIBLE: ${activeOrder.orderId} COVERED UNDER 14-DAY RETURN & 1-YR ALIGNMENT WARRANTY`
                        )
                      }
                      className="flex items-center gap-2 px-3 py-1.5 border border-[#1F1F1F] bg-[#111111] hover:border-[#00E676] font-mono text-[11px] uppercase tracking-[0.12em] text-[#F5F5F5] cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-[#00E676]" />
                      <span>CHECK 14-DAY RETURN / 1-YR WARRANTY</span>
                    </button>
                    {warrantyStatus && (
                      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#00E676]">
                        {warrantyStatus}
                      </span>
                    )}
                  </div>
                )}

              {!activeOrder && (
                <div className="border-t border-[#1F1F1F] px-7 py-4 font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
                  {copy.voiceHint}
                </div>
              )}
            </div>
          </div>

          {/* HARDWARE ACTION DOCK (iPad-first 92px touch targets) */}
          <div className="h-[92px] shrink-0 border-t border-[#1F1F1F] grid grid-cols-2">
            <button
              type="button"
              disabled={!activeOrder || isQuarantined}
              onClick={() => setNotDoneModalOpen(true)}
              className="h-full border-r border-[#262626] bg-[#0A0A0A] text-[#FF3B30] hover:bg-[#161616] disabled:opacity-30 font-mono text-sm font-bold uppercase tracking-[0.15em] flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>{copy.notDoneBtn}</span>
            </button>

            {isSignoffStep && !signoffApprovedBy ? (
              <button
                type="button"
                disabled={signoffPending}
                onClick={handleRequestStepSignoff}
                className="h-full bg-[#FFB300] text-[#0A0A0A] hover:bg-[#E09E00] disabled:opacity-50 font-mono text-sm font-bold uppercase tracking-[0.15em] flex items-center justify-center cursor-pointer transition-colors"
              >
                {signoffPending
                  ? copy.awaitingSignoffBtn
                  : copy.requestSignoffBtn}
              </button>
            ) : (
              <button
                type="button"
                disabled={!canAdvance}
                onClick={handleMarkDone}
                className="h-full bg-[#00E676] text-[#0A0A0A] hover:bg-[#00C864] disabled:bg-[#161616] disabled:text-[#737373] disabled:cursor-not-allowed font-mono text-sm font-bold uppercase tracking-[0.15em] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors"
              >
                <span>{primaryActionLabel}</span>
                {!canAdvance && dockLockReason && (
                  <span className="text-[9px] font-normal tracking-[0.12em] text-[#FFB300]">
                    {dockLockReason}
                  </span>
                )}
              </button>
            )}
          </div>
        </section>
      </main>

      {/* CONTEXT-AWARE FLOOR COPILOT DRAWER */}
      {copilotOpen && (
        <div className="fixed inset-0 z-50 bg-[#0A0A0A]/80 flex justify-end">
          <aside className="w-full max-w-[460px] h-full bg-[#111111] border-l border-[#262626] flex flex-col">
            <div className="h-[48px] px-5 border-b border-[#262626] flex items-center justify-between">
              <span className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-[#00E676] flex items-center gap-2">
                <Cpu className="w-3.5 h-3.5" />
                FLOOR-OS AI COPILOT
              </span>
              <button
                type="button"
                onClick={() => setCopilotOpen(false)}
                className="p-1 text-[#737373] hover:text-[#F5F5F5] cursor-pointer"
                aria-label="Close AI Copilot"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-[#262626] bg-[#0A0A0A] font-mono text-[10px] uppercase tracking-[0.12em] text-[#737373] space-y-1">
              <div>
                CONTEXT: {activeOrder ? `${activeOrder.orderId} (${activeOrder.frameType})` : "STANDBY"}
              </div>
              <div>
                STEP: {currentNode?.title ?? "NONE"} {"//"} MODE: {mode.toUpperCase()}
              </div>
            </div>

            <div className="flex-1 p-5 overflow-y-auto space-y-4">
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
                  QUICK CONTEXT PROMPTS:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Safe heater temp for this frame?",
                    "Why is this lens index/coating needed?",
                    "Key tolerance risks on this step?",
                  ].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setCopilotQuestion(q)}
                      className="px-2 py-1 border border-[#262626] bg-[#0A0A0A] hover:border-[#00E676] font-mono text-[10px] text-[#F5F5F5] cursor-pointer text-left"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              {copilotAnswer && (
                <div className="border border-[#00E676] bg-[#0A0A0A] p-4 space-y-2.5">
                  <div className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-[#00E676]">
                    {copilotAnswer.summary}
                  </div>
                  <ul className="space-y-1.5 font-mono text-xs text-[#F5F5F5] list-disc list-inside">
                    {copilotAnswer.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <form
              onSubmit={handleAskCopilot}
              className="p-4 border-t border-[#262626] bg-[#0A0A0A] flex gap-2"
            >
              <input
                type="text"
                value={copilotQuestion}
                onChange={(e) => setCopilotQuestion(e.target.value)}
                placeholder="ASK ABOUT RX, FRAME, OR TOLERANCE..."
                className="flex-1 bg-[#111111] border border-[#262626] px-3 py-2 font-mono text-xs text-[#F5F5F5] placeholder:text-[#525252] focus:outline-none focus:border-[#00E676]"
              />
              <button
                type="submit"
                disabled={copilotLoading || !copilotQuestion.trim()}
                className="px-4 py-2 bg-[#00E676] text-[#0A0A0A] font-mono text-[11px] font-bold uppercase tracking-[0.12em] disabled:opacity-40 cursor-pointer"
              >
                {copilotLoading ? "..." : "ASK"}
              </button>
            </form>
          </aside>
        </div>
      )}

      {/* STANDARDS & REFERENCE DOCS OVERLAY */}
      {docsModalOpen && currentNode && (
        <div className="fixed inset-0 z-50 bg-[#0A0A0A]/90 flex items-center justify-center p-6">
          <div className="w-full max-w-[680px] border border-[#00E676] bg-[#111111] max-h-[85vh] overflow-y-auto">
            <div className="px-5 py-3 border-b border-[#262626] flex items-center justify-between">
              <span className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-[#00E676]">
                STANDARDS &amp; DOCS // {currentNode.title.toUpperCase()}
              </span>
              <button
                type="button"
                onClick={() => setDocsModalOpen(false)}
                className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373] hover:text-[#F5F5F5] cursor-pointer"
              >
                CLOSE [ESC]
              </button>
            </div>

            <div className="p-5 space-y-5">
              {currentNode.references.images.length > 0 && (
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373] mb-2">
                    VISUAL STANDARDS
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {currentNode.references.images.map((img) => (
                      <div
                        key={img.id}
                        className={`border p-2 bg-[#0A0A0A] ${
                          img.type === "FAIL_EXAMPLE"
                            ? "border-[#FF3B30]"
                            : "border-[#00E676]"
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={img.dataUrl}
                          alt={img.label}
                          className="w-full h-40 object-contain border border-[#262626]"
                        />
                        <div className="mt-2 flex justify-between font-mono text-[10px]">
                          <span
                            className={
                              img.type === "FAIL_EXAMPLE"
                                ? "text-[#FF3B30] font-bold"
                                : "text-[#00E676] font-bold"
                            }
                          >
                            {img.type}
                          </span>
                          <span className="text-[#737373] truncate">
                            {img.label}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {currentNode.references.docs.length > 0 && (
                <div className="space-y-2">
                  <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
                    REFERENCE DOCUMENTS &amp; ISO NOTES
                  </div>
                  {currentNode.references.docs.map((doc) => (
                    <div
                      key={doc.id}
                      className="border border-[#262626] bg-[#0A0A0A] p-3 space-y-1 font-mono"
                    >
                      <div className="text-xs font-bold text-[#F5F5F5]">
                        {doc.title}
                      </div>
                      <div className="text-xs text-[#737373]">
                        {doc.contentOrUrl}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* NOT DONE REASON & DYNAMIC AI EXCEPTION SOLVER OVERLAY */}
      {notDoneModalOpen && activeOrder && (
        <div className="fixed inset-0 z-50 bg-[#0A0A0A]/90 flex items-center justify-center p-6">
          <div className="w-full max-w-[600px] border border-[#FF3B30] bg-[#111111] max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-3 border-b border-[#262626] flex items-center justify-between">
              <span className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-[#FF3B30]">
                STEP NOT DONE // {activeOrder.orderId} ({currentNode?.title.toUpperCase()})
              </span>
              <button
                type="button"
                onClick={() => {
                  setNotDoneModalOpen(false);
                  setAiResolution(null);
                }}
                className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373] hover:text-[#F5F5F5] cursor-pointer"
              >
                CANCEL [ESC]
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373] mb-3">
                  SELECT REASON TO FLAG ORDER FOR SUPERVISOR REVIEW:
                </p>
                <div className="grid grid-cols-3 gap-2.5">
                  {NOT_DONE_REASONS.map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => handleExecuteOnFailAction(reason)}
                      className="border border-[#FF3B30] bg-[#0A0A0A] hover:bg-[#FF3B30] hover:text-[#0A0A0A] text-[#FF3B30] py-4 px-3 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-center transition-colors cursor-pointer"
                    >
                      {reason}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-[#262626] pt-4 space-y-3">
                <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em] text-[#FFB300]">
                  <span className="flex items-center gap-2">
                    <Cpu className="w-3.5 h-3.5" />
                    OTHER / ASK FLOOR-OS (AI EXCEPTION SOLVER)
                  </span>
                  {lastTranscript && (
                    <button
                      type="button"
                      onClick={() => setAiIssueInput(lastTranscript)}
                      className="text-[10px] underline text-[#737373] hover:text-[#F5F5F5] cursor-pointer"
                    >
                      USE VOICE TRANSCRIPT
                    </button>
                  )}
                </div>

                <form
                  onSubmit={handleAskFloorOsException}
                  className="flex border border-[#262626] bg-[#0A0A0A]"
                >
                  <input
                    type="text"
                    value={aiIssueInput}
                    onChange={(e) => setAiIssueInput(e.target.value)}
                    placeholder="DESCRIBE UNLISTED ISSUE (E.G. TITANIUM HINGE THREAD STUCK)"
                    className="flex-1 bg-transparent px-3 py-2 font-mono text-xs text-[#F5F5F5] placeholder:text-[#525252] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={aiSolving}
                    className="px-4 py-2 border-l border-[#262626] bg-[#FFB300] text-[#0A0A0A] font-mono text-[11px] font-bold uppercase tracking-[0.15em] disabled:opacity-50 cursor-pointer"
                  >
                    {aiSolving ? "SOLVING..." : "ASK FLOOR-OS"}
                  </button>
                </form>

                {aiResolution && (
                  <div
                    className={`border-2 p-4 space-y-3 bg-[#0A0A0A] ${
                      aiResolution.severity === "STOP_LINE"
                        ? "border-[#FF3B30]"
                        : "border-[#FFB300]"
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-xs font-bold uppercase tracking-[0.15em]">
                      <span
                        className={
                          aiResolution.severity === "STOP_LINE"
                            ? "text-[#FF3B30]"
                            : "text-[#FFB300]"
                        }
                      >
                        [{aiResolution.severity}] // {aiResolution.actionTitle}
                      </span>
                      {aiResolution.offlineFallback && (
                        <span className="text-[10px] text-[#737373]">
                          OFFLINE SOP
                        </span>
                      )}
                    </div>

                    <ol className="space-y-1.5 font-mono text-xs text-[#F5F5F5] list-decimal list-inside">
                      {aiResolution.steps.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ol>

                    <div className="font-mono text-[10px] text-[#737373]">
                      SUPERVISOR NOTE: {aiResolution.supervisorNote}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleResolveAiException(false)}
                        className="px-3 py-2 border border-[#00E676] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A] font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer"
                      >
                        MARK RESOLVED &amp; CONTINUE
                      </button>
                      {aiResolution.routeToRedBin && (
                        <button
                          type="button"
                          onClick={() => handleResolveAiException(true)}
                          className="px-3 py-2 bg-[#FF3B30] text-[#0A0A0A] font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer"
                        >
                          ROUTE TO RED BIN
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AD-HOC WALK-IN TICKET CREATOR MODAL */}
      {walkInModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0A0A0A]/90 flex items-center justify-center p-6">
          <form
            onSubmit={handleCreateWalkIn}
            className="w-full max-w-[500px] border border-[#00E676] bg-[#111111]"
          >
            <div className="px-5 py-3 border-b border-[#262626] flex items-center justify-between">
              <span className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-[#00E676]">
                + NEW WALK-IN TICKET // AD-HOC STORE ROUTING
              </span>
              <button
                type="button"
                onClick={() => setWalkInModalOpen(false)}
                className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373] hover:text-[#F5F5F5] cursor-pointer"
              >
                CANCEL [ESC]
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373] mb-1">
                    CUSTOMER NAME
                  </label>
                  <input
                    type="text"
                    required
                    value={walkInName}
                    onChange={(e) => setWalkInName(e.target.value)}
                    placeholder="ANANYA VERMA"
                    className="w-full bg-[#0A0A0A] border border-[#262626] px-3 py-2 font-mono text-xs uppercase text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373] mb-1">
                    PHONE LAST 4 DIGITS
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    required
                    value={walkInPhone4}
                    onChange={(e) => setWalkInPhone4(e.target.value)}
                    placeholder="8412"
                    className="w-full bg-[#0A0A0A] border border-[#262626] px-3 py-2 font-mono text-xs tabular-nums text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373] mb-1.5">
                  SERVICE TYPE (AUTO-ROUTES TO ROLE)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      "EYE TEST",
                      "FRAME STYLING",
                      "REPAIR / ADJUSTMENT",
                      "WARRANTY CLAIM",
                    ] as const
                  ).map((svc) => (
                    <button
                      key={svc}
                      type="button"
                      onClick={() => setWalkInService(svc)}
                      className={`border px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-left cursor-pointer ${
                        walkInService === svc
                          ? "border-[#00E676] bg-[#00E676] text-[#0A0A0A]"
                          : "border-[#262626] bg-[#0A0A0A] text-[#737373] hover:text-[#F5F5F5]"
                      }`}
                    >
                      {svc}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373] mb-1">
                    OPTIONAL RX SPH
                  </label>
                  <input
                    type="text"
                    value={walkInSph}
                    onChange={(e) => setWalkInSph(e.target.value)}
                    className="w-full bg-[#0A0A0A] border border-[#262626] px-3 py-1.5 font-mono text-xs tabular-nums text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373] mb-1">
                    OPTIONAL RX CYL
                  </label>
                  <input
                    type="text"
                    value={walkInCyl}
                    onChange={(e) => setWalkInCyl(e.target.value)}
                    className="w-full bg-[#0A0A0A] border border-[#262626] px-3 py-1.5 font-mono text-xs tabular-nums text-[#F5F5F5] focus:outline-none focus:border-[#00E676]"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-[#00E676] text-[#0A0A0A] font-mono text-xs font-bold uppercase tracking-[0.15em] cursor-pointer hover:bg-[#00C864]"
              >
                CREATE &amp; ROUTE TICKET
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
