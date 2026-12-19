"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Cpu,
  Download,
  Pause,
  Play,
  Sliders,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import {
  ActiveAlert,
  ActiveOrderStatePayload,
  OverrideRequestPayload,
  STATION_IDS,
  SignoffRequestPayload,
  StationEvent,
  StationHealthPayload,
  SupervisorNextStepAction,
  TrackedOrderRecord,
} from "@/types/workflow";
import {
  BROADCAST_CHANNEL_NAME,
  FloorOsMessage,
  STATION_ID,
  appendReadyForPickupOrder,
  appendStoredEvent,
  broadcastFloorMessage,
  clearAllStoredTelemetry,
  hydrateEventsFromDb,
  readActiveOrderState,
  readStationStates,
  readStoredAlerts,
  readStoredEvents,
  readStoredOverrideRequests,
  readStoredSignoffRequests,
  readTrackedOrders,
  removeStoredAlert,
  removeStoredOverrideRequest,
  removeStoredSignoffRequest,
  saveActiveOrderState,
  upsertTrackedOrder,
} from "@/lib/broadcast";
import { SopEditorDrawer } from "@/components/SopEditorDrawer";
import {
  UserBadgeControls,
  useCurrentUser,
} from "@/components/UserBadgeControls";
import {
  AiTraceRecord,
  appendStoredAiTrace,
  readStoredAiTraces,
} from "@/lib/aiTrace";
import type { EvalCaseResult } from "@/app/api/evals/route";

function makeEventId(prefix: string): string {
  return `${prefix}-${Date.now()}`;
}

function formatIsoTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString("en-GB", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function SupervisorPage() {
  const currentUser = useCurrentUser();
  const [events, setEvents] = useState<StationEvent[]>([]);
  const [alerts, setAlerts] = useState<ActiveAlert[]>([]);
  const [overrideRequests, setOverrideRequests] = useState<
    OverrideRequestPayload[]
  >([]);
  const [signoffRequests, setSignoffRequests] = useState<
    SignoffRequestPayload[]
  >([]);
  const [activeOrderState, setActiveOrderState] =
    useState<ActiveOrderStatePayload | null>(null);
  const [trackedOrders, setTrackedOrders] = useState<TrackedOrderRecord[]>([]);
  const [stationStates, setStationStates] = useState<
    Record<string, StationHealthPayload>
  >({});
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [sendBackStepId, setSendBackStepId] = useState<string>("");
  const [sopEditorOpen, setSopEditorOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"LIVE_OPS" | "INTEL_LOGS">(
    "LIVE_OPS"
  );
  const [prefsOpen, setPrefsOpen] = useState<boolean>(false);
  const [shiftInsightLoading, setShiftInsightLoading] = useState(false);
  const [shiftInsight, setShiftInsight] = useState<{
    primaryBottleneck: string;
    rootCauseSignal: string;
    recommendedAction: string;
  } | null>(null);
  const [aiTraces, setAiTraces] = useState<AiTraceRecord[]>([]);
  const [evalRunning, setEvalRunning] = useState(false);
  const [evalReport, setEvalReport] = useState<{
    passedCount: number;
    totalCases: number;
    passRatePct: number;
    totalLatencyMs: number;
    cases: EvalCaseResult[];
  } | null>(null);

  useEffect(() => {
    let active = true;
    let pollInterval: number | null = null;

    const hydrateTimer = window.setTimeout(() => {
      setEvents(readStoredEvents());
      setAlerts(readStoredAlerts());
      setOverrideRequests(readStoredOverrideRequests());
      setSignoffRequests(readStoredSignoffRequests());
      setActiveOrderState(readActiveOrderState());
      setStationStates(readStationStates());
      setTrackedOrders(readTrackedOrders());
      setAiTraces(readStoredAiTraces());

      void hydrateEventsFromDb().then((merged) => {
        if (active) setEvents(merged);
      });

      fetch("/api/health", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((health: { storage?: string } | null) => {
          if (!active || health?.storage !== "dynamodb") return;
          pollInterval = window.setInterval(() => {
            void hydrateEventsFromDb().then((merged) => {
              if (active) setEvents(merged);
            });
          }, 4000);
        })
        .catch(() => {});
    }, 0);

    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    channel.onmessage = (msg: MessageEvent<FloorOsMessage>) => {
      const data = msg.data;
      if (!data) return;

      if (data.type === "STATION_EVENT") {
        setEvents((prev) => {
          if (prev.some((e) => e.id === data.payload.id)) return prev;
          return [data.payload, ...prev].slice(0, 150);
        });
      } else if (data.type === "DEFECT_ALERT") {
        setAlerts((prev) => {
          if (prev.some((a) => a.id === data.payload.id)) return prev;
          return [data.payload, ...prev].slice(0, 20);
        });
      } else if (data.type === "CLEAR_ALERT") {
        setAlerts((prev) => prev.filter((a) => a.id !== data.payload.alertId));
      } else if (data.type === "OVERRIDE_REQUESTED") {
        setOverrideRequests((prev) => {
          if (prev.some((r) => r.id === data.payload.id)) return prev;
          return [data.payload, ...prev].slice(0, 15);
        });
      } else if (data.type === "OVERRIDE_GRANTED") {
        setOverrideRequests((prev) =>
          prev.filter((r) => r.id !== data.payload.requestId)
        );
      } else if (data.type === "STEP_SIGNOFF_REQUESTED") {
        setSignoffRequests((prev) => {
          if (prev.some((r) => r.id === data.payload.id)) return prev;
          return [data.payload, ...prev].slice(0, 15);
        });
      } else if (data.type === "STEP_SIGNOFF_GRANTED") {
        setSignoffRequests((prev) =>
          prev.filter((r) => r.id !== data.payload.requestId)
        );
      } else if (data.type === "ACTIVE_ORDER_SYNC") {
        setActiveOrderState(data.payload);
      } else if (data.type === "STATION_HEARTBEAT") {
        setStationStates((prev) => ({
          ...prev,
          [data.payload.stationId]: data.payload,
        }));
      } else if (data.type === "ORDER_TRACKING_SYNC") {
        setTrackedOrders((prev) => {
          const filtered = prev.filter(
            (r) => r.order.orderId !== data.payload.order.orderId
          );
          return [data.payload, ...filtered];
        });
      } else if (data.type === "AI_TRACE_LOGGED") {
        setAiTraces((prev) => {
          if (prev.some((t) => t.id === data.payload.id)) return prev;
          return [data.payload, ...prev].slice(0, 50);
        });
      } else if (data.type === "RESET_LOGS") {
        setEvents([]);
        setAlerts([]);
        setOverrideRequests([]);
        setSignoffRequests([]);
        setTrackedOrders([]);
        setStationStates({});
        setActiveOrderState(null);
      }
    };

    const onStorage = () => {
      setAlerts(readStoredAlerts());
      setOverrideRequests(readStoredOverrideRequests());
      setActiveOrderState(readActiveOrderState());
      setTrackedOrders(readTrackedOrders());
      setStationStates(readStationStates());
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

  const selectedOrderRecord = useMemo(
    () =>
      trackedOrders.find((r) => r.order.orderId === selectedOrderId) ?? null,
    [selectedOrderId, trackedOrders]
  );

  const effectiveSendBackStepId = useMemo(() => {
    if (!selectedOrderRecord || selectedOrderRecord.steps.length === 0) return "";
    if (
      sendBackStepId &&
      selectedOrderRecord.steps.some((s) => s.id === sendBackStepId)
    ) {
      return sendBackStepId;
    }
    const flaggedStep = selectedOrderRecord.steps.find(
      (s) => selectedOrderRecord.stepStatuses[s.id]?.status === "NOT_DONE"
    );
    if (flaggedStep) return flaggedStep.id;
    return (
      selectedOrderRecord.steps[selectedOrderRecord.currentStepIndex]?.id ??
      selectedOrderRecord.steps[0].id
    );
  }, [selectedOrderRecord, sendBackStepId]);

  const kpis = useMemo(() => {
    const completedOrders = events.filter(
      (e) => e.eventType === "ORDER_COMPLETED"
    );
    const stepEvents = events.filter(
      (e) =>
        (e.eventType === "STEP_COMPLETED" || e.eventType === "QC_PASS") &&
        typeof e.durationSec === "number"
    );
    const onTimeCount = stepEvents.filter((e) =>
      e.completedOnTime !== undefined
        ? e.completedOnTime
        : e.targetSec
        ? (e.durationSec ?? 0) <= e.targetSec
        : true
    ).length;
    const onTimePct =
      stepEvents.length > 0
        ? Math.round((onTimeCount / stepEvents.length) * 100)
        : null;

    const defectEvents = events.filter(
      (e) =>
        e.eventType === "DEFECT_FLAGGED" ||
        e.eventType === "QC_FAIL" ||
        e.eventType === "STEP_NOT_DONE"
    );
    const preventedErrors = events.filter(
      (e) => e.eventType === "ERROR_PREVENTED"
    );
    const loadedOrders = events.filter((e) => e.eventType === "ORDER_LOADED");

    const totalUnits = Math.max(loadedOrders.length, completedOrders.length);
    const defectRate =
      totalUnits > 0
        ? ((defectEvents.length / totalUnits) * 100).toFixed(1)
        : "0.0";

    return {
      ordersCompleted: completedOrders.length,
      onTimeCount,
      totalStepCount: stepEvents.length,
      onTimePct,
      activeStation: STATION_ID,
      defectRatePct: defectRate,
      errorsPrevented: preventedErrors.length,
    };
  }, [events]);

  const stepHeatmap = useMemo(() => {
    const map: Record<
      string,
      {
        stepTitle: string;
        totalDone: number;
        onTime: number;
        errors: number;
      }
    > = {};

    for (const ev of events) {
      if (ev.stepId === "intake" || ev.stepId === "supervisor_directive") continue;
      if (!map[ev.stepId]) {
        map[ev.stepId] = {
          stepTitle: ev.stepTitle,
          totalDone: 0,
          onTime: 0,
          errors: 0,
        };
      }
      if (ev.eventType === "STEP_COMPLETED" || ev.eventType === "QC_PASS") {
        map[ev.stepId].totalDone += 1;
        const ok =
          ev.completedOnTime !== undefined
            ? ev.completedOnTime
            : ev.targetSec
            ? (ev.durationSec ?? 0) <= ev.targetSec
            : true;
        if (ok) map[ev.stepId].onTime += 1;
      } else if (
        ev.eventType === "ERROR_PREVENTED" ||
        ev.eventType === "DEFECT_FLAGGED" ||
        ev.eventType === "QC_FAIL" ||
        ev.eventType === "STEP_NOT_DONE"
      ) {
        map[ev.stepId].errors += 1;
      }
    }

    const rows = Object.entries(map).map(([stepId, stats]) => ({
      stepId,
      stepTitle: stats.stepTitle,
      totalDone: stats.totalDone,
      onTimeRate:
        stats.totalDone > 0
          ? Math.round((stats.onTime / stats.totalDone) * 100)
          : 100,
      errors: stats.errors,
    }));

    const mostErrorProne =
      rows.length > 0
        ? [...rows].sort((a, b) => b.errors - a.errors)[0]
        : null;

    return { rows, mostErrorProne };
  }, [events]);

  const handleExportShiftCsv = () => {
    const headers = [
      "id",
      "timestamp",
      "stationId",
      "mode",
      "orderId",
      "eventType",
      "stepId",
      "stepTitle",
      "durationSec",
      "targetSec",
      "completedOnTime",
      "errorCategory",
      "expectedCode",
      "scannedCode",
      "defectReason",
    ];
    const escapeCell = (val: unknown) => {
      const str = val === undefined || val === null ? "" : String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };
    const lines = [
      headers.join(","),
      ...events.map((ev) =>
        [
          ev.id,
          ev.timestamp,
          ev.stationId,
          ev.mode,
          ev.orderId,
          ev.eventType,
          ev.stepId,
          ev.stepTitle,
          ev.durationSec,
          ev.targetSec,
          ev.completedOnTime,
          ev.errorCategory,
          ev.expectedCode,
          ev.scannedCode,
          ev.defectReason,
        ]
          .map(escapeCell)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `lenskart-flooros-shift-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunShiftAnalysis = async () => {
    if (shiftInsightLoading) return;
    setShiftInsightLoading(true);
    try {
      const recentErrors = events
        .filter(
          (e) =>
            e.eventType === "ERROR_PREVENTED" ||
            e.eventType === "DEFECT_FLAGGED" ||
            e.eventType === "STEP_NOT_DONE"
        )
        .slice(0, 15);
      const res = await fetch("/api/shift-insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kpis,
          stepHeatmap,
          recentErrors,
          activeAlerts: alerts,
        }),
      });
      const data = (await res.json()) as {
        primaryBottleneck?: string;
        rootCauseSignal?: string;
        recommendedAction?: string;
        error?: string;
        _trace?: AiTraceRecord;
      };
      if (data._trace) {
        setAiTraces(appendStoredAiTrace(data._trace));
      }
      if (!res.ok) throw new Error(data.error || "Analysis failed");
      setShiftInsight({
        primaryBottleneck: data.primaryBottleneck || "N/A",
        rootCauseSignal: data.rootCauseSignal || "N/A",
        recommendedAction: data.recommendedAction || "N/A",
      });
    } catch (err) {
      setShiftInsight({
        primaryBottleneck: "ANALYSIS ERROR",
        rootCauseSignal:
          err instanceof Error ? err.message : "Failed to run shift insights",
        recommendedAction: "Verify OPENAI_API_KEY in .env.local and retry.",
      });
    } finally {
      setShiftInsightLoading(false);
    }
  };

  const handleRunEvalSuite = async () => {
    if (evalRunning) return;
    setEvalRunning(true);
    try {
      const res = await fetch("/api/evals", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setEvalReport(data);
      }
    } finally {
      setEvalRunning(false);
    }
  };

  const handleExportQcPassport = (record: TrackedOrderRecord) => {
    const orderEvents = events.filter((e) => e.orderId === record.order.orderId);
    const passport = {
      orderId: record.order.orderId,
      brand: record.order.brand,
      model: record.order.model,
      frameType: record.order.frameType,
      stationId: record.stationId,
      overallStatus: record.overallStatus,
      rx: record.order.rx,
      expectedBarcodes: record.order.expectedBarcodes,
      stepStatuses: record.stepStatuses,
      auditEvents: orderEvents,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(passport, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `qc-passport-${record.order.orderId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSupervisorNextStep = (
    record: TrackedOrderRecord,
    action: SupervisorNextStepAction,
    targetStepId?: string
  ) => {
    broadcastFloorMessage({
      type: "SUPERVISOR_NEXT_STEP",
      payload: {
        orderId: record.order.orderId,
        action,
        targetStepId,
      },
    });

    let nextStepIndex = record.currentStepIndex;
    const nextStatuses = { ...record.stepStatuses };
    let completedByAdvance = false;

    if (action === "APPROVE_ADVANCE") {
      const curStep = record.steps[record.currentStepIndex];
      if (curStep) {
        nextStatuses[curStep.id] = {
          status: "DONE",
          completedOnTime: true,
          note: "APPROVED BY SUPERVISOR",
        };
      }
      if (record.currentStepIndex + 1 < record.steps.length) {
        nextStepIndex = record.currentStepIndex + 1;
      } else {
        completedByAdvance = true;
      }
      if (
        record.steps.length > 0 &&
        record.steps.every((s) => nextStatuses[s.id]?.status === "DONE")
      ) {
        completedByAdvance = true;
      }
    } else if (action === "SEND_BACK_TO_STEP" && targetStepId) {
      const idx = record.steps.findIndex((s) => s.id === targetStepId);
      if (idx !== -1) {
        nextStepIndex = idx;
        nextStatuses[targetStepId] = {
          status: "PENDING",
          note: "RETURNED FOR REWORK",
        };
      }
    }

    const isCompleted = action === "FORCE_DISPATCH" || completedByAdvance;

    if (isCompleted && record.mode === "factory") {
      appendReadyForPickupOrder(record.order);
      broadcastFloorMessage({
        type: "ORDER_DISPATCHED_TO_STORE",
        payload: record.order,
      });
    }

    const updatedRecord: TrackedOrderRecord = {
      ...record,
      currentStepIndex: nextStepIndex,
      stepStatuses: nextStatuses,
      updatedAt: new Date().toISOString(),
      onHold: action === "HOLD_ORDER",
      overallStatus: isCompleted
        ? "COMPLETED"
        : action === "HOLD_ORDER"
        ? "NEEDS_REVIEW"
        : "IN_PROGRESS",
    };
    upsertTrackedOrder(updatedRecord);
    setTrackedOrders((prev) => [
      updatedRecord,
      ...prev.filter((r) => r.order.orderId !== record.order.orderId),
    ]);

    const ev: StationEvent = {
      id: `sup-dir-${Date.now()}`,
      timestamp: new Date().toISOString(),
      stationId: record.stationId,
      mode: record.mode,
      orderId: record.order.orderId,
      stepId: targetStepId ?? "supervisor_decision",
      stepTitle: action.replace(/_/g, " "),
      eventType: isCompleted ? "ORDER_COMPLETED" : "SUPERVISOR_DIRECTIVE",
      defectReason: targetStepId
        ? `${action} -> ${targetStepId}`
        : `SUP-01: ${action}`,
    };
    setEvents(appendStoredEvent(ev));
    broadcastFloorMessage({ type: "STATION_EVENT", payload: ev });
  };

  const handleAcknowledgeAndRequeue = (alert: ActiveAlert) => {
    const next = removeStoredAlert(alert.id);
    setAlerts(next);

    const approvalEvent: StationEvent = {
      id: `rework-${Date.now()}`,
      timestamp: new Date().toISOString(),
      stationId: alert.stationId,
      mode: "factory",
      orderId: alert.orderId,
      stepId: alert.stepId,
      stepTitle: alert.stepTitle,
      eventType: "REWORK_APPROVED",
      defectReason: `RESOLVED: ${alert.defectReason}`,
    };
    setEvents(appendStoredEvent(approvalEvent));

    broadcastFloorMessage({ type: "CLEAR_ALERT", payload: { alertId: alert.id } });
    broadcastFloorMessage({ type: "STATION_EVENT", payload: approvalEvent });
    broadcastFloorMessage({
      type: "REWORK_APPROVED",
      payload: {
        alertId: alert.id,
        orderId: alert.orderId,
        stationId: alert.stationId,
        approvedAt: new Date().toISOString(),
      },
    });
  };

  const handleGrantOverride = (req: OverrideRequestPayload) => {
    const next = removeStoredOverrideRequest(req.id);
    setOverrideRequests(next);

    const ev: StationEvent = {
      id: makeEventId("ovr-grant"),
      timestamp: new Date().toISOString(),
      stationId: req.stationId,
      mode: "factory",
      orderId: req.orderId,
      stepId: req.stepId,
      stepTitle: req.stepTitle,
      eventType: "OVERRIDE_GRANTED",
      defectReason: "OVERRIDE BY SUP-01 (UNSCANNABLE BARCODE)",
    };
    setEvents(appendStoredEvent(ev));
    broadcastFloorMessage({ type: "STATION_EVENT", payload: ev });
    broadcastFloorMessage({
      type: "OVERRIDE_GRANTED",
      payload: {
        requestId: req.id,
        orderId: req.orderId,
        stepId: req.stepId,
        grantedBy: "SUP-01",
      },
    });
  };

  const handleApproveSignoff = (req: SignoffRequestPayload) => {
    const next = removeStoredSignoffRequest(req.id);
    setSignoffRequests(next);

    const ev: StationEvent = {
      id: makeEventId("sig-grant"),
      timestamp: new Date().toISOString(),
      stationId: req.stationId,
      mode: "factory",
      orderId: req.orderId,
      stepId: req.stepId,
      stepTitle: req.stepTitle,
      eventType: "SIGNOFF_GRANTED",
      defectReason: "STEP SIGNED OFF BY SUP-01",
    };
    setEvents(appendStoredEvent(ev));
    broadcastFloorMessage({ type: "STATION_EVENT", payload: ev });
    broadcastFloorMessage({
      type: "STEP_SIGNOFF_GRANTED",
      payload: {
        requestId: req.id,
        orderId: req.orderId,
        stepId: req.stepId,
        approvedBy: "SUP-01",
      },
    });
  };

  const handleEscalateToRush = () => {
    if (!activeOrderState) return;
    const nextState: ActiveOrderStatePayload = {
      ...activeOrderState,
      priority: "RUSH",
    };
    setActiveOrderState(nextState);
    saveActiveOrderState(nextState);

    const ev: StationEvent = {
      id: `esc-${Date.now()}`,
      timestamp: new Date().toISOString(),
      stationId: activeOrderState.stationId,
      mode: "factory",
      orderId: activeOrderState.orderId,
      stepId: "supervisor_directive",
      stepTitle: activeOrderState.stepTitle,
      eventType: "ORDER_ESCALATED",
      defectReason: "ESCALATED TO RUSH -> BIN A2 // BLUEDART EXPRESS",
    };
    setEvents(appendStoredEvent(ev));
    broadcastFloorMessage({ type: "STATION_EVENT", payload: ev });
    broadcastFloorMessage({
      type: "ORDER_ESCALATED",
      payload: { orderId: activeOrderState.orderId },
    });
  };

  const handleToggleHold = () => {
    if (!activeOrderState) return;
    const nextHold = !activeOrderState.onHold;
    const nextState: ActiveOrderStatePayload = {
      ...activeOrderState,
      onHold: nextHold,
    };
    setActiveOrderState(nextState);
    saveActiveOrderState(nextState);

    const ev: StationEvent = {
      id: `hold-${Date.now()}`,
      timestamp: new Date().toISOString(),
      stationId: activeOrderState.stationId,
      mode: "factory",
      orderId: activeOrderState.orderId,
      stepId: "supervisor_directive",
      stepTitle: activeOrderState.stepTitle,
      eventType: "ORDER_HOLD_TOGGLED",
      defectReason: nextHold
        ? "ORDER PLACED ON HOLD BY SUP-01"
        : "ORDER RESUMED BY SUP-01",
    };
    setEvents(appendStoredEvent(ev));
    broadcastFloorMessage({ type: "STATION_EVENT", payload: ev });
    broadcastFloorMessage({
      type: "ORDER_HOLD_TOGGLED",
      payload: { orderId: activeOrderState.orderId, onHold: nextHold },
    });
  };

  const handleClearLogs = () => {
    clearAllStoredTelemetry();
    setEvents([]);
    setAlerts([]);
    setOverrideRequests([]);
    setSignoffRequests([]);
    setTrackedOrders([]);
    setStationStates({});
    setActiveOrderState(null);
    setSelectedOrderId(null);
    broadcastFloorMessage({ type: "RESET_LOGS" });
  };

  const latestAlert = alerts[0] ?? null;

  return (
    <div className="min-h-screen w-full bg-[#0A0A0A] text-[#F5F5F5] flex flex-col">
      {/* TOP BAR (56px — 4 clean zones) */}
      <header className="h-[56px] shrink-0 border-b border-[#1F1F1F] bg-[#111111] px-6 flex items-center justify-between">
        {/* ZONE 1: Brand + Page Title */}
        <div className="flex items-center gap-3 pr-4 border-r border-[#1F1F1F] h-full min-w-0">
          <span className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-[#F5F5F5] whitespace-nowrap">
            FLOOR-OS {"//"} CONTROL TOWER
          </span>
        </div>

        {/* ZONE 2: Active Station / Sync Context Pill */}
        <div className="hidden lg:flex items-center gap-2 px-4 border-r border-[#1F1F1F] h-full">
          <div className="flex items-center gap-2 px-2.5 py-1 border border-[#1F1F1F] bg-[#0A0A0A] font-mono text-[10px] uppercase tracking-[0.14em]">
            <span className="text-[#00E676] font-bold">● SYNC LIVE</span>
            <span className="text-[#3F3F46]">{"//"}</span>
            <span className="text-[#A1A1AA]">{kpis.activeStation}</span>
            {activeOrderState && (
              <>
                <span className="text-[#3F3F46]">{"//"}</span>
                <span className="text-[#00E676] font-bold tabular-nums">
                  {activeOrderState.orderId}
                </span>
              </>
            )}
          </div>
        </div>

        {/* ZONE 3: Compact Utility Popover (PREFS) */}
        <div className="relative px-4 border-r border-[#1F1F1F] h-full flex items-center">
          <button
            type="button"
            onClick={() => setPrefsOpen((v) => !v)}
            className={`flex items-center gap-2 px-2.5 py-1 border font-mono text-[10px] uppercase tracking-[0.14em] cursor-pointer transition-colors ${
              prefsOpen
                ? "border-[#00E676] text-[#00E676] bg-[#0A0A0A]"
                : "border-[#1F1F1F] text-[#A1A1AA] bg-[#0A0A0A] hover:text-[#F5F5F5]"
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>PREFS</span>
          </button>

          {prefsOpen && (
            <div className="absolute right-4 top-[50px] z-50 w-[250px] border border-[#262626] bg-[#111111] p-3 space-y-2 shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#1F1F1F] pb-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
                <span>TOWER UTILITIES</span>
                <button
                  type="button"
                  onClick={() => setPrefsOpen(false)}
                  className="text-[#737373] hover:text-[#F5F5F5] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSopEditorOpen(true);
                  setPrefsOpen(false);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 border border-[#1F1F1F] bg-[#0A0A0A] font-mono text-[10px] uppercase tracking-[0.14em] text-[#FFB300] hover:border-[#FFB300] cursor-pointer text-left"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>QUICK OVERRIDES</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  handleExportShiftCsv();
                  setPrefsOpen(false);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 border border-[#1F1F1F] bg-[#0A0A0A] font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5] hover:border-[#00E676] hover:text-[#00E676] cursor-pointer text-left"
              >
                <Download className="w-3.5 h-3.5" />
                <span>EXPORT SHIFT CSV</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  handleClearLogs();
                  setPrefsOpen(false);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 border border-[#1F1F1F] bg-[#0A0A0A] font-mono text-[10px] uppercase tracking-[0.14em] text-[#737373] hover:text-[#FF3B30] hover:border-[#FF3B30] cursor-pointer text-left"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>CLEAR TELEMETRY LOGS</span>
              </button>
            </div>
          )}
        </div>

        {/* ZONE 4: Navigation + User Badge */}
        <div className="flex items-center gap-2 pl-4">
          {currentUser?.role === "ADMIN" && (
            <Link
              href="/supervisor/sop-builder"
              className="flex items-center gap-1.5 px-2.5 py-1 border border-[#00E676] bg-[#0A0A0A] font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A] transition-colors"
            >
              <Sliders className="w-3 h-3" />
              <span>SOP STUDIO</span>
            </Link>
          )}

          <Link
            href="/"
            className="flex items-center gap-1.5 px-2.5 py-1 border border-[#1F1F1F] bg-[#0A0A0A] font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5] hover:border-[#737373] transition-colors"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>FLOOR HUD</span>
          </Link>

          <UserBadgeControls user={currentUser} />
        </div>
      </header>

      {/* PINNED RED ALERT TICKER (Only visible when an alert exists) */}
      {latestAlert && (
        <div className="w-full bg-[#FF3B30] text-[#0A0A0A] px-5 py-2.5 border-b border-[#1F1F1F] flex items-center justify-between gap-4">
          <div className="font-mono text-xs font-bold uppercase tracking-[0.14em] flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>SUPERVISOR REVIEW // STEP FLAGGED</span>
            <span>ORDER: {latestAlert.orderId}</span>
            <span>STATION: {latestAlert.stationId}</span>
            <span>STEP: {latestAlert.stepTitle.toUpperCase()}</span>
            <span>REASON: {latestAlert.defectReason}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSelectedOrderId(latestAlert.orderId)}
              className="px-3 py-1 bg-[#0A0A0A] text-[#F5F5F5] font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer"
            >
              INSPECT ORDER
            </button>
            <button
              type="button"
              onClick={() => handleAcknowledgeAndRequeue(latestAlert)}
              className="px-3 py-1 bg-[#0A0A0A] text-[#00E676] font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer"
            >
              ACKNOWLEDGE
            </button>
          </div>
        </div>
      )}

      {/* PINNED KPI STRIP */}
      <section className="grid grid-cols-2 lg:grid-cols-5 border-b border-[#1F1F1F] bg-[#111111]">
        <div className="px-6 py-5 border-r border-b lg:border-b-0 border-[#1F1F1F]">
          <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
            ORDERS COMPLETED
          </div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#00E676]">
            {String(kpis.ordersCompleted).padStart(2, "0")}
          </div>
        </div>

        <div className="px-6 py-5 lg:border-r border-b lg:border-b-0 border-[#1F1F1F]">
          <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
            ERRORS PREVENTED
          </div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#00E676]">
            {String(kpis.errorsPrevented).padStart(2, "0")}
          </div>
        </div>

        <div className="px-6 py-5 border-r border-b lg:border-b-0 border-[#1F1F1F]">
          <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
            STEPS ON TIME
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#00E676]">
            {kpis.onTimeCount} / {kpis.totalStepCount} (
            {kpis.onTimePct !== null ? `${kpis.onTimePct}%` : "—"})
          </div>
        </div>

        <div className="px-6 py-5 lg:border-r border-b lg:border-b-0 border-[#1F1F1F]">
          <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
            ACTIVE STATION
          </div>
          <div className="mt-2 font-mono text-lg font-bold tracking-[0.05em] text-[#F5F5F5]">
            {kpis.activeStation}
          </div>
        </div>

        <div className="px-6 py-5">
          <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#737373]">
            DEFECT / NOT-DONE RATE
          </div>
          <div
            className={`mt-2 font-mono text-3xl font-bold tabular-nums ${
              Number(kpis.defectRatePct) > 0
                ? "text-[#FF3B30]"
                : "text-[#F5F5F5]"
            }`}
          >
            {kpis.defectRatePct}%
          </div>
        </div>
      </section>

      {/* 2 HORIZONTAL COMMAND TABS */}
      <nav className="border-b border-[#1F1F1F] bg-[#0A0A0A] px-6 flex items-center justify-between">
        <div className="flex items-center">
          {(
            [
              { id: "LIVE_OPS", label: "LIVE OPERATIONS" },
              { id: "INTEL_LOGS", label: "INTELLIGENCE & LOGS" },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-3 font-mono text-[11px] uppercase tracking-[0.15em] border-b-2 cursor-pointer transition-colors ${
                  isActive
                    ? "border-[#00E676] text-[#F5F5F5] font-bold"
                    : "border-transparent text-[#737373] hover:text-[#F5F5F5]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#737373]">
          {trackedOrders.length} ORDERS // {events.length} EVENTS
          {overrideRequests.length + signoffRequests.length > 0 && (
            <span className="ml-3 text-[#FFB300] font-bold">
              ● {overrideRequests.length + signoffRequests.length} PENDING REQUESTS
            </span>
          )}
        </div>
      </nav>

      {/* TAB 1: LIVE OPERATIONS (65% / 35% Split) */}
      {activeTab === "LIVE_OPS" && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[65%_35%] min-h-0">
          {/* LEFT (68%): Active Floor Directives + Active & Recent Orders Table */}
          <section className="border-r border-[#1F1F1F] flex flex-col min-h-0">
            {activeOrderState && (
              <div className="border-b border-[#1F1F1F] bg-[#111111] px-5 py-3 flex items-center justify-between gap-4">
                <div className="font-mono text-xs uppercase tracking-[0.12em] flex items-center gap-3 min-w-0">
                  <span className="text-[#737373]">ACTIVE UNIT:</span>
                  <span className="text-[#00E676] font-bold tabular-nums">
                    {activeOrderState.orderId}
                  </span>
                  <span className="text-[#F5F5F5] truncate">
                    {activeOrderState.stepTitle.toUpperCase()}
                  </span>
                  <span
                    className={`px-2 py-0.5 border text-[10px] font-bold ${
                      activeOrderState.priority === "RUSH"
                        ? "border-[#FFB300] text-[#FFB300]"
                        : "border-[#1F1F1F] text-[#737373]"
                    }`}
                  >
                    {activeOrderState.priority}
                  </span>
                  {activeOrderState.onHold && (
                    <span className="px-2 py-0.5 bg-[#FFB300] text-[#0A0A0A] text-[10px] font-bold">
                      ON HOLD
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={activeOrderState.priority === "RUSH"}
                    onClick={handleEscalateToRush}
                    className="flex items-center gap-1.5 px-2.5 py-1 border border-[#1F1F1F] bg-[#0A0A0A] text-[#FFB300] hover:border-[#FFB300] disabled:opacity-40 font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer"
                  >
                    <Zap className="w-3 h-3" />
                    <span>RUSH</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleHold}
                    className={`flex items-center gap-1.5 px-2.5 py-1 border font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer ${
                      activeOrderState.onHold
                        ? "border-[#00E676] bg-[#00E676] text-[#0A0A0A]"
                        : "border-[#1F1F1F] bg-[#0A0A0A] text-[#FF3B30] hover:border-[#FF3B30]"
                    }`}
                  >
                    {activeOrderState.onHold ? (
                      <Play className="w-3 h-3" />
                    ) : (
                      <Pause className="w-3 h-3" />
                    )}
                    <span>{activeOrderState.onHold ? "RESUME" : "HOLD"}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="px-6 py-3.5 border-b border-[#1F1F1F] bg-[#0A0A0A] flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#F5F5F5] font-bold">
                ACTIVE &amp; RECENT ORDERS
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#737373]">
                CLICK ROW FOR STEP CHECKLIST &amp; NEXT-STEP CONTROL
              </span>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full border-collapse font-mono text-xs">
                <thead>
                  <tr className="border-b border-[#1F1F1F] bg-[#111111] text-left text-[10px] uppercase tracking-[0.15em] text-[#737373]">
                    <th className="py-3 px-5">ORDER ID</th>
                    <th className="py-3 px-4">FRAME</th>
                    <th className="py-3 px-4">MODE</th>
                    <th className="py-3 px-4">ON-TIME</th>
                    <th className="py-3 px-4">STATUS</th>
                    <th className="py-3 px-5 text-right">DETAIL</th>
                  </tr>
                </thead>
                <tbody>
                  {trackedOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-12 px-5 text-center text-[#737373] text-[11px] uppercase tracking-[0.15em]"
                      >
                        AWAITING FLOOR TELEMETRY — PROCESS AN ORDER ON THE FLOOR HUD TO APPEAR HERE.
                      </td>
                    </tr>
                  ) : (
                    trackedOrders.map((rec) => {
                      const doneEntries = Object.values(rec.stepStatuses).filter(
                        (s) => s.status === "DONE"
                      );
                      const onTimeEntries = doneEntries.filter(
                        (s) => s.completedOnTime
                      );
                      const statusBadgeClass =
                        rec.overallStatus === "COMPLETED"
                          ? "border-[#00E676]/50 text-[#00E676]"
                          : rec.overallStatus === "NEEDS_REVIEW" ||
                            rec.overallStatus === "QUARANTINED"
                          ? "border-[#FF3B30]/60 text-[#FF3B30]"
                          : "border-[#FFB300]/60 text-[#FFB300]";

                      return (
                        <tr
                          key={rec.order.orderId}
                          onClick={() => setSelectedOrderId(rec.order.orderId)}
                          className="border-b border-[#1F1F1F] hover:bg-[#141414] cursor-pointer transition-colors"
                        >
                          <td className="py-3.5 px-5 font-bold tabular-nums text-[#F5F5F5]">
                            {rec.order.orderId}
                            {rec.order.priority === "RUSH" && (
                              <span className="ml-2 px-1.5 py-0.5 border border-[#FFB300] text-[#FFB300] text-[9px]">
                                RUSH
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-[#A1A1AA]">
                            {rec.order.brand} {"//"} {rec.order.frameType}
                          </td>
                          <td className="py-3.5 px-4 uppercase text-[#737373]">
                            {rec.mode}
                          </td>
                          <td className="py-3.5 px-4 tabular-nums text-[#A1A1AA]">
                            {onTimeEntries.length} / {rec.steps.length}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-block px-2 py-0.5 border text-[10px] font-bold uppercase ${statusBadgeClass}`}
                            >
                              {rec.onHold ? "ON HOLD" : rec.overallStatus}
                            </span>
                          </td>
                          <td className="py-3.5 px-5 text-right text-[#737373] hover:text-[#F5F5F5] text-[10px] uppercase tracking-[0.12em]">
                            INSPECT →
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* RIGHT (32%): Live Station Grid + Pending Override / Sign-Off Requests */}
          <aside className="bg-[#0A0A0A] flex flex-col min-h-0 overflow-y-auto">
            <div className="px-6 py-3.5 border-b border-[#1F1F1F] bg-[#111111] font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-[#F5F5F5]">
              LIVE STATION GRID
            </div>
            <div className="divide-y divide-[#1F1F1F] border-b border-[#1F1F1F]">
              {STATION_IDS.map((id) => {
                const st = stationStates[id];
                const status = st?.status ?? "IDLE";
                const badgeColor =
                  status === "ACTIVE"
                    ? "border-[#00E676] text-[#00E676]"
                    : status === "BLOCKED"
                    ? "border-[#FF3B30] text-[#FF3B30]"
                    : status === "AWAITING_SIGNOFF"
                    ? "border-[#FFB300] text-[#FFB300]"
                    : "border-[#1F1F1F] text-[#737373]";

                return (
                  <div
                    key={id}
                    className="px-5 py-3.5 flex items-center justify-between gap-2 hover:bg-[#141414] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-[#F5F5F5] truncate">
                        {id}
                      </div>
                      <div className="font-mono text-[10px] text-[#737373] truncate mt-0.5">
                        {st?.orderId
                          ? `${st.orderId} // ${st.stepTitle ?? ""}`
                          : "STANDBY"}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 border font-mono text-[10px] font-bold uppercase ${badgeColor}`}
                    >
                      {status.replace("_", " ")}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* PENDING OVERRIDE & SIGN-OFF REQUESTS */}
            <div className="px-5 py-3 border-b border-[#1F1F1F] bg-[#111111] flex items-center justify-between font-mono text-[11px] font-bold uppercase tracking-[0.15em]">
              <span className="text-[#F5F5F5]">PENDING REQUESTS</span>
              <span className="text-[#737373]">
                {overrideRequests.length + signoffRequests.length}
              </span>
            </div>

            <div className="p-5 space-y-3">
              {overrideRequests.length === 0 && signoffRequests.length === 0 ? (
                <div className="py-6 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-[#52525B]">
                  NO PENDING OVERRIDE OR SIGN-OFF REQUESTS
                </div>
              ) : (
                <>
                  {overrideRequests.map((req) => (
                    <div
                      key={req.id}
                      className="border border-[#FFB300]/60 bg-[#111111] p-3.5 space-y-2.5 font-mono"
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.14em] text-[#FFB300]">
                        <span>OVERRIDE // {req.reason}</span>
                        <span>{req.orderId}</span>
                      </div>
                      <div className="text-xs text-[#F5F5F5]">
                        STEP: {req.stepTitle.toUpperCase()}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleGrantOverride(req)}
                        className="w-full py-2 bg-[#FFB300] text-[#0A0A0A] hover:bg-[#E09E00] font-mono text-[10px] font-bold uppercase tracking-[0.14em] cursor-pointer"
                      >
                        GRANT 1-TIME UNLOCK
                      </button>
                    </div>
                  ))}

                  {signoffRequests.map((req) => (
                    <div
                      key={req.id}
                      className="border border-[#FFB300]/60 bg-[#111111] p-3.5 space-y-2.5 font-mono"
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.14em] text-[#FFB300]">
                        <span>SIGN-OFF // {req.stationId}</span>
                        <span>{req.orderId}</span>
                      </div>
                      <div className="text-xs text-[#F5F5F5]">
                        STEP: {req.stepTitle.toUpperCase()}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApproveSignoff(req)}
                        className="w-full py-2 bg-[#00E676] text-[#0A0A0A] hover:bg-[#00C864] font-mono text-[10px] font-bold uppercase tracking-[0.14em] cursor-pointer"
                      >
                        APPROVE STEP
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* TAB 2: INTELLIGENCE & LOGS */}
      {activeTab === "INTEL_LOGS" && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* AI SHIFT INTELLIGENCE BRIEF */}
          <section className="border-b border-[#1F1F1F] bg-[#0A0A0A] px-5 py-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-[#00E676] flex items-center gap-2">
                <Cpu className="w-3.5 h-3.5" />
                AI SHIFT BRIEF (GPT-4O-MINI)
              </span>
              <button
                type="button"
                disabled={shiftInsightLoading}
                onClick={handleRunShiftAnalysis}
                className="px-3.5 py-1.5 bg-[#00E676] text-[#0A0A0A] hover:bg-[#00C864] disabled:opacity-50 font-mono text-[10px] font-bold uppercase tracking-[0.15em] cursor-pointer"
              >
                {shiftInsightLoading ? "ANALYZING..." : "RUN ANALYSIS"}
              </button>
            </div>

            {shiftInsight && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 font-mono">
                <div className="border border-[#1F1F1F] bg-[#111111] p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#FFB300]">
                    PRIMARY BOTTLENECK
                  </div>
                  <div className="text-xs text-[#F5F5F5]">
                    {shiftInsight.primaryBottleneck}
                  </div>
                </div>

                <div className="border border-[#1F1F1F] bg-[#111111] p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#FF3B30]">
                    ROOT CAUSE SIGNAL
                  </div>
                  <div className="text-xs text-[#F5F5F5]">
                    {shiftInsight.rootCauseSignal}
                  </div>
                </div>

                <div className="border border-[#1F1F1F] bg-[#111111] p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#00E676]">
                    RECOMMENDED ACTION
                  </div>
                  <div className="text-xs text-[#F5F5F5]">
                    {shiftInsight.recommendedAction}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* LIVE AI TRACE, UNIT ECONOMICS & EVAL HARNESS */}
          <section className="border-b border-[#1F1F1F] bg-[#0A0A0A] px-6 py-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.15em]">
                <span className="text-[#F5F5F5] font-bold">
                  AI TRACE, UNIT ECONOMICS &amp; EVAL HARNESS
                </span>
                <span className="text-[#737373]">
                  POKA-YOKE FAST-PATH: 0ms / $0.00
                </span>
              </div>
              <button
                type="button"
                disabled={evalRunning}
                onClick={handleRunEvalSuite}
                className="px-3.5 py-1.5 border border-[#00E676] bg-[#111111] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A] disabled:opacity-50 font-mono text-[10px] font-bold uppercase tracking-[0.15em] cursor-pointer transition-colors"
              >
                {evalRunning ? "RUNNING EVALS..." : "RUN LIVE EVAL SUITE (5 CASES)"}
              </button>
            </div>

            {/* Unit Economics Strip */}
            {(() => {
              const totalCost = aiTraces.reduce(
                (acc, t) => acc + t.estimatedCostUsd,
                0
              );
              const avgLatency =
                aiTraces.length > 0
                  ? Math.round(
                      aiTraces.reduce((acc, t) => acc + t.latencyMs, 0) /
                        aiTraces.length
                    )
                  : 0;
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
                  <div className="border border-[#1F1F1F] bg-[#111111] p-3">
                    <div className="text-[9px] uppercase tracking-[0.14em] text-[#737373]">
                      AI CALLS TRACED
                    </div>
                    <div className="text-lg font-bold text-[#F5F5F5] tabular-nums mt-1">
                      {aiTraces.length}
                    </div>
                  </div>
                  <div className="border border-[#1F1F1F] bg-[#111111] p-3">
                    <div className="text-[9px] uppercase tracking-[0.14em] text-[#737373]">
                      AVG LLM LATENCY
                    </div>
                    <div className="text-lg font-bold text-[#00E676] tabular-nums mt-1">
                      {avgLatency}ms
                    </div>
                  </div>
                  <div className="border border-[#1F1F1F] bg-[#111111] p-3">
                    <div className="text-[9px] uppercase tracking-[0.14em] text-[#737373]">
                      TOTAL AI SPEND
                    </div>
                    <div className="text-lg font-bold text-[#00E676] tabular-nums mt-1">
                      ${totalCost.toFixed(5)}
                    </div>
                  </div>
                  <div className="border border-[#1F1F1F] bg-[#111111] p-3">
                    <div className="text-[9px] uppercase tracking-[0.14em] text-[#737373]">
                      DETERMINISTIC GUARD HITS
                    </div>
                    <div className="text-lg font-bold text-[#FFB300] tabular-nums mt-1">
                      {kpis.errorsPrevented} ($0.00)
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Eval Harness Output */}
            {evalReport && (
              <div className="border border-[#00E676]/60 bg-[#111111] p-4 space-y-2.5 font-mono">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.14em]">
                  <span className="text-[#00E676]">
                    EVAL HARNESS: {evalReport.passedCount} / {evalReport.totalCases} PASSED ({evalReport.passRatePct}%)
                  </span>
                  <span className="text-[#737373] tabular-nums">
                    {evalReport.totalLatencyMs}ms TOTAL
                  </span>
                </div>
                <div className="divide-y divide-[#1F1F1F] border-t border-[#1F1F1F]">
                  {evalReport.cases.map((c) => (
                    <div
                      key={c.id}
                      className="py-2 flex flex-wrap items-center justify-between gap-2 text-[10px]"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`px-1.5 py-0.5 border font-bold ${
                            c.passed
                              ? "border-[#00E676] text-[#00E676]"
                              : "border-[#FF3B30] text-[#FF3B30]"
                          }`}
                        >
                          {c.passed ? "PASS" : "FAIL"}
                        </span>
                        <span className="text-[#F5F5F5] font-bold">
                          {c.id} {"//"} {c.name}
                        </span>
                        <span className="text-[#737373]">[{c.rubricTarget}]</span>
                      </div>
                      <span className="text-[#A1A1AA]">
                        {c.detail} ({c.latencyMs}ms)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recent AI Traces */}
            {aiTraces.length > 0 && (
              <div className="border border-[#1F1F1F] bg-[#111111] divide-y divide-[#1F1F1F] font-mono text-[10px]">
                {aiTraces.slice(0, 5).map((tr) => (
                  <div
                    key={tr.id}
                    className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-[#737373] tabular-nums">
                        {formatIsoTime(tr.timestamp)}
                      </span>
                      <span className="text-[#F5F5F5] font-bold">{tr.route}</span>
                      <span className="text-[#737373]">{tr.model}</span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="text-[#A1A1AA]">
                        {tr.promptTokens}+{tr.completionTokens} tok
                      </span>
                      <span className="text-[#00E676]">
                        ${tr.estimatedCostUsd.toFixed(6)}
                      </span>
                      <span className="text-[#F5F5F5]">{tr.latencyMs}ms</span>
                      <span
                        className={`px-1.5 py-0.5 border font-bold ${
                          tr.guardStatus === "PASSED"
                            ? "border-[#00E676]/60 text-[#00E676]"
                            : "border-[#FFB300]/60 text-[#FFB300]"
                        }`}
                      >
                        {tr.guardStatus}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* STEP BOTTLENECK & ERROR HEATMAP */}
          {stepHeatmap.rows.length > 0 && (
            <section className="border-b border-[#1F1F1F] bg-[#111111] px-5 py-4 space-y-3">
              <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em]">
                <span className="text-[#F5F5F5] font-bold">
                  STEP BOTTLENECK &amp; ERROR HEATMAP
                </span>
                {stepHeatmap.mostErrorProne &&
                  stepHeatmap.mostErrorProne.errors > 0 && (
                    <span className="text-[#FF3B30] font-bold">
                      MOST ERROR-PRONE:{" "}
                      {stepHeatmap.mostErrorProne.stepTitle.toUpperCase()} (
                      {stepHeatmap.mostErrorProne.errors} BLOCKS/DEFECTS)
                    </span>
                  )}
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                {stepHeatmap.rows.slice(0, 5).map((row) => {
                  const isSlow = row.onTimeRate < 80;
                  return (
                    <div
                      key={row.stepId}
                      className="border border-[#1F1F1F] bg-[#0A0A0A] p-3 space-y-2 font-mono"
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-[#F5F5F5] font-bold truncate">
                          {row.stepTitle}
                        </span>
                        <span
                          className={
                            row.errors > 0 ? "text-[#FF3B30]" : "text-[#737373]"
                          }
                        >
                          {row.errors} ERR
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-[#1F1F1F]">
                        <div
                          className="h-full"
                          style={{
                            width: `${row.onTimeRate}%`,
                            backgroundColor: isSlow ? "#FFB300" : "#00E676",
                          }}
                        />
                      </div>
                      <div className="flex justify-between text-[9px] tabular-nums">
                        <span
                          className={
                            isSlow ? "text-[#FFB300]" : "text-[#00E676]"
                          }
                        >
                          {row.onTimeRate}% ON-TIME
                        </span>
                        <span className="text-[#737373]">
                          {row.totalDone} DONE
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* LIVE TELEMETRY & PREVENTED ERRORS LOG */}
          <section className="flex-1 flex flex-col min-h-0">
            <div className="px-6 py-3.5 border-b border-[#1F1F1F] bg-[#0A0A0A] flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#F5F5F5] font-bold">
                LIVE TELEMETRY &amp; PREVENTED ERRORS LOG ({events.length} EVENTS)
              </span>
              <button
                type="button"
                onClick={handleExportShiftCsv}
                className="flex items-center gap-1.5 px-3 py-1 border border-[#1F1F1F] bg-[#111111] font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5] hover:border-[#00E676] hover:text-[#00E676] cursor-pointer transition-colors"
              >
                <Download className="w-3 h-3" />
                <span>EXPORT CSV</span>
              </button>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full border-collapse font-mono text-xs">
                <thead>
                  <tr className="border-b border-[#1F1F1F] bg-[#111111] text-left text-[10px] uppercase tracking-[0.15em] text-[#737373]">
                    <th className="py-3 px-4">TIME</th>
                    <th className="py-3 px-4">STATION</th>
                    <th className="py-3 px-4">MODE</th>
                    <th className="py-3 px-4">ORDER</th>
                    <th className="py-3 px-4">EVENT</th>
                    <th className="py-3 px-4">STEP</th>
                    <th className="py-3 px-4">TIMING</th>
                    <th className="py-3 px-4">DETAILS / RCA</th>
                  </tr>
                </thead>
                <tbody>
                  {events.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-12 px-4 text-center text-[#737373] text-[11px] uppercase tracking-[0.15em]"
                      >
                        NO TELEMETRY EVENTS RECORDED YET.
                      </td>
                    </tr>
                  ) : (
                    events.map((ev) => {
                      const isDefect =
                        ev.eventType === "DEFECT_FLAGGED" ||
                        ev.eventType === "QC_FAIL" ||
                        ev.eventType === "STEP_NOT_DONE";
                      const isPrevented = ev.eventType === "ERROR_PREVENTED";
                      const isDirective =
                        ev.eventType === "OVERRIDE_GRANTED" ||
                        ev.eventType === "ORDER_ESCALATED" ||
                        ev.eventType === "ORDER_HOLD_TOGGLED" ||
                        ev.eventType === "SUPERVISOR_DIRECTIVE" ||
                        ev.eventType === "AI_EXCEPTION_RESOLVED";
                      const isPass =
                        ev.eventType === "QC_PASS" ||
                        ev.eventType === "ORDER_COMPLETED" ||
                        ev.eventType === "REWORK_APPROVED";

                      return (
                        <tr
                          key={ev.id}
                          className="border-b border-[#1F1F1F] hover:bg-[#141414] transition-colors"
                        >
                          <td className="py-3.5 px-4 tabular-nums text-[#737373]">
                            {formatIsoTime(ev.timestamp)}
                          </td>
                          <td className="py-3.5 px-4 text-[#A1A1AA]">
                            {ev.stationId}
                          </td>
                          <td className="py-3.5 px-4 uppercase text-[#737373]">
                            {ev.mode}
                          </td>
                          <td className="py-3.5 px-4 font-bold tabular-nums text-[#F5F5F5]">
                            {ev.orderId}
                          </td>
                          <td
                            className={`py-3.5 px-4 font-bold ${
                              isDefect
                                ? "text-[#FF3B30]"
                                : isPrevented || isDirective
                                ? "text-[#FFB300]"
                                : isPass
                                ? "text-[#00E676]"
                                : "text-[#A1A1AA]"
                            }`}
                          >
                            {isPrevented ? "[BLOCKED] ERROR_PREVENTED" : ev.eventType}
                          </td>
                          <td className="py-3.5 px-4 text-[#F5F5F5]">
                            {ev.stepTitle}
                          </td>
                          <td className="py-3.5 px-4 tabular-nums">
                            {typeof ev.durationSec === "number" ? (
                              <span
                                className={
                                  ev.completedOnTime === false
                                    ? "text-[#FFB300]"
                                    : "text-[#00E676]"
                                }
                              >
                                {ev.completedOnTime === false
                                  ? "OVER TARGET"
                                  : "ON TIME"}{" "}
                                ({ev.durationSec}s)
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-[#737373]">
                            {isPrevented ? (
                              <span className="text-[#00E676]">
                                <span className="px-1.5 py-0.5 border border-[#00E676] text-[#00E676] text-[10px] font-bold mr-2">
                                  BLOCKED
                                </span>
                                {ev.errorCategory} on {ev.orderId} — Expected{" "}
                                {ev.expectedCode}, Scanned {ev.scannedCode}
                              </span>
                            ) : ev.defectReason ? (
                              `RCA: ${ev.defectReason}`
                            ) : ev.qcConfidence !== undefined ? (
                              `CONF: ${Math.round(ev.qcConfidence * 100)}%${
                                ev.qcIssues && ev.qcIssues.length > 0
                                  ? ` // ${ev.qcIssues.join(", ")}`
                                  : ""
                              }`
                            ) : (
                              "NOMINAL"
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SLIDE-OVER ORDER DETAIL & NEXT-STEP DECISION PANEL */}
      {selectedOrderRecord && (
        <div className="fixed inset-0 z-50 bg-[#0A0A0A]/80 flex justify-end">
          <aside className="w-full max-w-[600px] h-full bg-[#0A0A0A] border-l border-[#262626] flex flex-col">
            {/* Header */}
            <div className="h-[48px] px-5 border-b border-[#262626] bg-[#111111] flex items-center justify-between shrink-0">
              <span className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-[#F5F5F5]">
                ORDER DETAIL // {selectedOrderRecord.order.orderId}
              </span>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                className="p-1 text-[#737373] hover:text-[#F5F5F5] cursor-pointer"
                aria-label="Close Order Detail"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* 1. Order Summary + Full Optical Rx */}
              <div className="border border-[#262626] bg-[#111111] p-4 space-y-3">
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="font-bold text-[#00E676]">
                    {selectedOrderRecord.order.brand} {"//"}{" "}
                    {selectedOrderRecord.order.model}
                  </span>
                  <span className="px-2 py-0.5 border border-[#262626] text-[10px]">
                    {selectedOrderRecord.order.priority ?? "STANDARD"}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-[#737373]">
                  <div>FRAME: {selectedOrderRecord.order.frameType}</div>
                  <div className="tabular-nums">
                    PD: {selectedOrderRecord.order.rx.pd}
                  </div>
                  <div className="tabular-nums text-[#F5F5F5]">
                    OS [L]: {selectedOrderRecord.order.rx.left.sph} /{" "}
                    {selectedOrderRecord.order.rx.left.cyl} ×{" "}
                    {selectedOrderRecord.order.rx.left.axis}
                  </div>
                  <div className="tabular-nums text-[#F5F5F5]">
                    OD [R]: {selectedOrderRecord.order.rx.right.sph} /{" "}
                    {selectedOrderRecord.order.rx.right.cyl} ×{" "}
                    {selectedOrderRecord.order.rx.right.axis}
                  </div>
                </div>
              </div>

              {/* 2. Step-by-Step Checklist */}
              <div className="space-y-2">
                <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
                  <span>STEP-BY-STEP CHECKLIST</span>
                  <span
                    className={
                      selectedOrderRecord.overallStatus === "COMPLETED"
                        ? "text-[#00E676] font-bold"
                        : selectedOrderRecord.overallStatus === "NEEDS_REVIEW" ||
                          selectedOrderRecord.overallStatus === "QUARANTINED"
                        ? "text-[#FF3B30] font-bold"
                        : "text-[#FFB300] font-bold"
                    }
                  >
                    {selectedOrderRecord.overallStatus}
                  </span>
                </div>
                <div className="border border-[#1F1F1F] bg-[#111111] divide-y divide-[#1F1F1F]">
                  {selectedOrderRecord.steps.map((step, idx) => {
                    const st = selectedOrderRecord.stepStatuses[step.id] ?? {
                      status: "PENDING",
                    };
                    const isActiveStep =
                      idx === selectedOrderRecord.currentStepIndex &&
                      selectedOrderRecord.overallStatus !== "COMPLETED";
                    const noteColorClass =
                      st.status === "NOT_DONE"
                        ? "text-[#FF3B30]"
                        : st.status === "DONE"
                        ? "text-[#00E676]/90"
                        : "text-[#FFB300]";

                    return (
                      <div
                        key={step.id}
                        className={`p-3.5 flex items-center justify-between gap-3 font-mono text-xs ${
                          isActiveStep
                            ? "border-l-2 border-l-[#00E676] bg-[#161616]"
                            : ""
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[#F5F5F5] font-bold">
                            <span>
                              {String(idx + 1).padStart(2, "0")}. {step.title}
                            </span>
                            {isActiveStep && (
                              <span className="px-1.5 py-0.5 border border-[#00E676] text-[#00E676] text-[9px] uppercase">
                                ACTIVE
                              </span>
                            )}
                          </div>
                          {st.note && (
                            <div
                              className={`text-[10px] uppercase mt-1 ${noteColorClass}`}
                            >
                              NOTE: {st.note}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {typeof st.durationSec === "number" && (
                            <span className="text-[10px] tabular-nums text-[#737373]">
                              {st.durationSec}s/{step.targetSec}s
                            </span>
                          )}
                          {st.status === "DONE" && (
                            <span
                              className={`px-2 py-0.5 border text-[10px] font-bold ${
                                st.completedOnTime
                                  ? "border-[#00E676]/60 text-[#00E676]"
                                  : "border-[#FFB300]/60 text-[#FFB300]"
                              }`}
                            >
                              {st.completedOnTime ? "ON TIME" : "OVER TARGET"}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 border text-[10px] font-bold ${
                              st.status === "DONE"
                                ? "border-[#00E676] bg-[#00E676] text-[#0A0A0A]"
                                : st.status === "NOT_DONE"
                                ? "border-[#FF3B30] bg-[#FF3B30] text-[#0A0A0A]"
                                : "border-[#262626] text-[#737373]"
                            }`}
                          >
                            {st.status === "NOT_DONE" ? "NOT DONE" : st.status}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3. Supervisor Next-Step Controls (Decision Deck) */}
              <div className="border border-[#1F1F1F] bg-[#111111] p-4 space-y-3">
                <div className="flex items-center justify-between font-mono text-[11px] font-bold uppercase tracking-[0.15em]">
                  <span className="text-[#FFB300]">
                    SUPERVISOR NEXT-STEP DECISION DECK
                  </span>
                  {selectedOrderRecord.overallStatus === "COMPLETED" && (
                    <span className="text-[#00E676] text-[10px]">
                      ORDER COMPLETED
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={selectedOrderRecord.overallStatus === "COMPLETED"}
                    onClick={() =>
                      handleSupervisorNextStep(
                        selectedOrderRecord,
                        "APPROVE_ADVANCE"
                      )
                    }
                    className="py-2.5 px-3 bg-[#00E676] text-[#0A0A0A] font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer hover:bg-[#00C864] disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    APPROVE &amp; ADVANCE
                  </button>

                  <button
                    type="button"
                    disabled={selectedOrderRecord.overallStatus === "COMPLETED"}
                    onClick={() =>
                      handleSupervisorNextStep(
                        selectedOrderRecord,
                        "FORCE_DISPATCH"
                      )
                    }
                    className="py-2.5 px-3 border border-[#00E676] bg-[#0A0A0A] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A] disabled:opacity-35 disabled:cursor-not-allowed font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer"
                  >
                    FORCE DISPATCH
                  </button>
                </div>

                <div className="flex border border-[#262626] bg-[#0A0A0A]">
                  <select
                    value={effectiveSendBackStepId}
                    onChange={(e) => setSendBackStepId(e.target.value)}
                    className="flex-1 bg-transparent px-3 py-2 font-mono text-xs text-[#F5F5F5] focus:outline-none"
                  >
                    {selectedOrderRecord.steps.map((s) => (
                      <option
                        key={s.id}
                        value={s.id}
                        className="bg-[#111111] text-[#F5F5F5]"
                      >
                        {s.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      handleSupervisorNextStep(
                        selectedOrderRecord,
                        "SEND_BACK_TO_STEP",
                        effectiveSendBackStepId
                      )
                    }
                    className="px-4 py-2 border-l border-[#262626] font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#FFB300] hover:bg-[#161616] cursor-pointer"
                  >
                    SEND BACK TO STEP
                  </button>
                </div>

                <button
                  type="button"
                  disabled={selectedOrderRecord.overallStatus === "COMPLETED"}
                  onClick={() =>
                    handleSupervisorNextStep(selectedOrderRecord, "HOLD_ORDER")
                  }
                  className="w-full py-2 border border-[#FF3B30] bg-[#0A0A0A] text-[#FF3B30] hover:bg-[#FF3B30] hover:text-[#0A0A0A] disabled:opacity-35 disabled:cursor-not-allowed font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer"
                >
                  HOLD ORDER ON FLOOR HUD
                </button>
              </div>

              {/* 4. Digital QC Passport & Inline Order Audit Trail */}
              {(() => {
                const orderEvents = events.filter(
                  (e) => e.orderId === selectedOrderRecord.order.orderId
                );
                return (
                  <div className="border border-[#00E676] bg-[#111111] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-[#00E676]">
                        DIGITAL QC PASSPORT // {selectedOrderRecord.order.orderId}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleExportQcPassport(selectedOrderRecord)}
                        className="flex items-center gap-1 px-2.5 py-1 bg-[#00E676] text-[#0A0A0A] font-mono text-[10px] font-bold uppercase cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>EXPORT PASSPORT</span>
                      </button>
                    </div>
                    <div className="font-mono text-[10px] text-[#737373] space-y-1">
                      <div>
                        BARCODES: L [{selectedOrderRecord.order.expectedBarcodes.leftLens}] • R [{selectedOrderRecord.order.expectedBarcodes.rightLens}] • AWB [{selectedOrderRecord.order.expectedBarcodes.awb}]
                      </div>
                      <div>
                        AUDIT EVENTS LOGGED: {orderEvents.length} {"//"} STATUS:{" "}
                        <span
                          className={
                            selectedOrderRecord.overallStatus === "COMPLETED"
                              ? "text-[#00E676] font-bold"
                              : "text-[#F5F5F5]"
                          }
                        >
                          {selectedOrderRecord.overallStatus}
                        </span>
                      </div>
                    </div>

                    {orderEvents.length > 0 && (
                      <div className="border-t border-[#1F1F1F] pt-2.5 max-h-[150px] overflow-y-auto space-y-1.5 font-mono text-[10px]">
                        {orderEvents.slice(0, 10).map((ev) => (
                          <div
                            key={ev.id}
                            className="flex items-center justify-between gap-2 text-[#A1A1AA]"
                          >
                            <span className="truncate">
                              <span className="text-[#737373] mr-2">
                                {formatIsoTime(ev.timestamp)}
                              </span>
                              <span
                                className={
                                  ev.eventType === "ERROR_PREVENTED" ||
                                  ev.eventType === "DEFECT_FLAGGED" ||
                                  ev.eventType === "STEP_NOT_DONE"
                                    ? "text-[#FF3B30] font-bold"
                                    : ev.eventType === "ORDER_COMPLETED"
                                    ? "text-[#00E676] font-bold"
                                    : "text-[#F5F5F5]"
                                }
                              >
                                {ev.eventType}
                              </span>{" "}
                              — {ev.stepTitle}
                            </span>
                            {typeof ev.durationSec === "number" && (
                              <span className="text-[#737373] tabular-nums shrink-0">
                                {ev.durationSec}s
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </aside>
        </div>
      )}

      {sopEditorOpen && (
        <SopEditorDrawer onClose={() => setSopEditorOpen(false)} />
      )}
    </div>
  );
}
