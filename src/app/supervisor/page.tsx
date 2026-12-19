"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import {
  ActiveAlert,
  ActiveOrderStatePayload,
  OverrideRequestPayload,
  SignoffRequestPayload,
  StationEvent,
  SupervisorNextStepAction,
  TrackedOrderRecord,
} from "@/types/workflow";
import { MOCK_ORDERS } from "@/data/mockOrders";
import { FACTORY_SOP_STEPS } from "@/data/sops";
import {
  BROADCAST_CHANNEL_NAME,
  FloorOsMessage,
  STATION_ID,
  appendStoredEvent,
  broadcastFloorMessage,
  clearAllStoredTelemetry,
  readActiveOrderState,
  readStoredAlerts,
  readStoredOverrideRequests,
  readStoredSignoffRequests,
  readTrackedOrders,
  removeStoredAlert,
  removeStoredOverrideRequest,
  removeStoredSignoffRequest,
  resetDemoTelemetry,
  saveActiveOrderState,
  seedDemoTelemetryIfNeeded,
  upsertTrackedOrder,
} from "@/lib/broadcast";
import { SopEditorDrawer } from "@/components/SopEditorDrawer";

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

function buildSeedTrackedOrders(): TrackedOrderRecord[] {
  const stepList = FACTORY_SOP_STEPS.map((s) => ({
    id: s.id,
    title: s.title,
    targetSec: s.targetSec,
  }));

  return [
    {
      order: MOCK_ORDERS[0],
      mode: "factory",
      stationId: STATION_ID,
      currentStepIndex: 4,
      onHold: false,
      overallStatus: "COMPLETED",
      updatedAt: new Date(Date.now() - 12 * 60_000).toISOString(),
      steps: stepList,
      stepStatuses: {
        fit_left_lens: { status: "DONE", completedOnTime: true, durationSec: 15 },
        fit_right_lens: { status: "DONE", completedOnTime: true, durationSec: 17 },
        tighten_hinges: { status: "DONE", completedOnTime: true, durationSec: 12 },
        vision_qc: { status: "DONE", completedOnTime: true, durationSec: 14 },
        dispatch_bin: { status: "DONE", completedOnTime: true, durationSec: 9 },
      },
    },
    {
      order: MOCK_ORDERS[1],
      mode: "factory",
      stationId: STATION_ID,
      currentStepIndex: 2,
      onHold: false,
      overallStatus: "NEEDS_REVIEW",
      updatedAt: new Date(Date.now() - 4 * 60_000).toISOString(),
      steps: stepList,
      stepStatuses: {
        fit_left_lens: { status: "DONE", completedOnTime: true, durationSec: 18 },
        fit_right_lens: { status: "DONE", completedOnTime: false, durationSec: 26 },
        tighten_hinges: {
          status: "NOT_DONE",
          durationSec: 14,
          note: "NEEDS SUPERVISOR",
        },
        vision_qc: { status: "PENDING" },
        dispatch_bin: { status: "PENDING" },
      },
    },
  ];
}

export default function SupervisorPage() {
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
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [sendBackStepId, setSendBackStepId] = useState<string>("");
  const [sopEditorOpen, setSopEditorOpen] = useState<boolean>(false);

  useEffect(() => {
    setEvents(seedDemoTelemetryIfNeeded());
    setAlerts(readStoredAlerts());
    setOverrideRequests(readStoredOverrideRequests());
    setSignoffRequests(readStoredSignoffRequests());
    setActiveOrderState(readActiveOrderState());

    const storedTracked = readTrackedOrders();
    if (storedTracked.length > 0) {
      setTrackedOrders(storedTracked);
    } else {
      const seededTracked = buildSeedTrackedOrders();
      seededTracked.forEach((rec) => upsertTrackedOrder(rec));
      setTrackedOrders(seededTracked);
    }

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
      } else if (data.type === "ORDER_TRACKING_SYNC") {
        setTrackedOrders((prev) => {
          const filtered = prev.filter(
            (r) => r.order.orderId !== data.payload.order.orderId
          );
          return [data.payload, ...filtered];
        });
      } else if (data.type === "RESET_LOGS") {
        setEvents([]);
        setAlerts([]);
        setOverrideRequests([]);
      } else if (data.type === "SEED_DEMO") {
        setEvents(data.payload);
        setAlerts([]);
        setOverrideRequests([]);
      }
    };

    const onStorage = () => {
      setAlerts(readStoredAlerts());
      setOverrideRequests(readStoredOverrideRequests());
      setActiveOrderState(readActiveOrderState());
      setTrackedOrders(readTrackedOrders());
    };
    window.addEventListener("storage", onStorage);

    return () => {
      channel.close();
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const selectedOrderRecord = useMemo(
    () =>
      trackedOrders.find((r) => r.order.orderId === selectedOrderId) ?? null,
    [selectedOrderId, trackedOrders]
  );

  useEffect(() => {
    if (selectedOrderRecord && selectedOrderRecord.steps.length > 0) {
      setSendBackStepId(selectedOrderRecord.steps[0].id);
    }
  }, [selectedOrderRecord?.order.orderId]);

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
        : 100;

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

    const updatedRecord: TrackedOrderRecord = {
      ...record,
      updatedAt: new Date().toISOString(),
      onHold: action === "HOLD_ORDER",
      overallStatus:
        action === "FORCE_DISPATCH"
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
      eventType: "SUPERVISOR_DIRECTIVE",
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
      id: `ovr-grant-${Date.now()}`,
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
      id: `sig-grant-${Date.now()}`,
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
    broadcastFloorMessage({ type: "RESET_LOGS" });
  };

  const handleResetDemoData = () => {
    const seeded = resetDemoTelemetry();
    setEvents(seeded);
    setAlerts([]);
    setOverrideRequests([]);
    broadcastFloorMessage({ type: "SEED_DEMO", payload: seeded });
  };

  const latestAlert = alerts[0] ?? null;
  const latestOverrideReq = overrideRequests[0] ?? null;
  const latestSignoffReq = signoffRequests[0] ?? null;

  return (
    <div className="min-h-screen w-full bg-[#0A0A0A] text-[#F5F5F5] flex flex-col">
      {/* TOP RED ALERT TICKER */}
      {latestAlert && (
        <div className="w-full bg-[#FF3B30] text-[#0A0A0A] px-5 py-3 border-b border-[#262626] flex items-center justify-between gap-4">
          <div className="font-mono text-xs font-bold uppercase tracking-[0.15em] flex flex-wrap items-center gap-x-4 gap-y-1">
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
              className="px-3 py-1.5 bg-[#0A0A0A] text-[#F5F5F5] font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer"
            >
              INSPECT ORDER
            </button>
            <button
              type="button"
              onClick={() => handleAcknowledgeAndRequeue(latestAlert)}
              className="px-3 py-1.5 bg-[#0A0A0A] text-[#00E676] font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer"
            >
              ACKNOWLEDGE
            </button>
          </div>
        </div>
      )}

      {/* REMOTE POKA-YOKE OVERRIDE REQUEST STRIP */}
      {latestOverrideReq && (
        <div className="w-full bg-[#FFB300] text-[#0A0A0A] px-5 py-2.5 border-b border-[#262626] flex items-center justify-between gap-4">
          <div className="font-mono text-xs font-bold uppercase tracking-[0.15em] flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>OVERRIDE REQUEST // {latestOverrideReq.reason}</span>
            <span>ORDER: {latestOverrideReq.orderId}</span>
            <span>STEP: {latestOverrideReq.stepTitle.toUpperCase()}</span>
          </div>
          <button
            type="button"
            onClick={() => handleGrantOverride(latestOverrideReq)}
            className="shrink-0 px-3 py-1.5 bg-[#0A0A0A] text-[#00E676] font-mono text-[11px] font-bold uppercase tracking-[0.15em] cursor-pointer hover:bg-[#161616]"
          >
            GRANT 1-TIME UNLOCK
          </button>
        </div>
      )}

      {/* SUPERVISOR SIGN-OFF REQUESTS STRIP */}
      {latestSignoffReq && (
        <div className="w-full bg-[#FFB300] text-[#0A0A0A] px-5 py-2.5 border-b border-[#262626] flex items-center justify-between gap-4">
          <div className="font-mono text-xs font-bold uppercase tracking-[0.15em] flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>SIGN-OFF REQUEST // STEP VALIDATION</span>
            <span>ORDER: {latestSignoffReq.orderId}</span>
            <span>STEP: {latestSignoffReq.stepTitle.toUpperCase()}</span>
            <span>STATION: {latestSignoffReq.stationId}</span>
          </div>
          <button
            type="button"
            onClick={() => handleApproveSignoff(latestSignoffReq)}
            className="shrink-0 px-3 py-1.5 bg-[#0A0A0A] text-[#00E676] font-mono text-[11px] font-bold uppercase tracking-[0.15em] cursor-pointer hover:bg-[#161616]"
          >
            APPROVE STEP
          </button>
        </div>
      )}

      {/* TOP BAR */}
      <header className="h-[48px] border-b border-[#262626] bg-[#111111] px-5 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <span className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-[#F5F5F5]">
            LENSKART FLOOR-OS // SUPERVISOR CONTROL TOWER
          </span>
          <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#00E676]">
            SYNC: BROADCAST_LIVE
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/supervisor/sop-builder"
            className="flex items-center gap-1.5 px-3 py-1 border border-[#00E676] bg-[#0A0A0A] font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A] transition-colors"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>SOP STUDIO</span>
          </Link>

          <button
            type="button"
            onClick={() => setSopEditorOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1 border border-[#FFB300] bg-[#0A0A0A] font-mono text-[11px] uppercase tracking-[0.15em] text-[#FFB300] hover:bg-[#FFB300] hover:text-[#0A0A0A] cursor-pointer transition-colors"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>QUICK OVERRIDES</span>
          </button>

          <button
            type="button"
            onClick={handleResetDemoData}
            className="flex items-center gap-1.5 px-3 py-1 border border-[#262626] bg-[#0A0A0A] font-mono text-[11px] uppercase tracking-[0.15em] text-[#00E676] hover:border-[#00E676] cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>RESET DEMO DATA</span>
          </button>

          <button
            type="button"
            onClick={handleClearLogs}
            className="flex items-center gap-1.5 px-3 py-1 border border-[#262626] bg-[#0A0A0A] font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373] hover:text-[#FF3B30] hover:border-[#FF3B30] cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>CLEAR LOGS</span>
          </button>

          <Link
            href="/"
            className="flex items-center gap-1.5 px-3 py-1 border border-[#262626] bg-[#0A0A0A] font-mono text-[11px] uppercase tracking-[0.15em] text-[#F5F5F5] hover:border-[#F5F5F5] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>FLOOR HUD</span>
          </Link>
        </div>
      </header>

      {/* ACTIVE ORDER LIVE DIRECTIVES STRIP */}
      {activeOrderState && (
        <div className="border-b border-[#262626] bg-[#161616] px-5 py-2.5 flex items-center justify-between gap-4">
          <div className="font-mono text-xs uppercase tracking-[0.12em] flex items-center gap-4">
            <span className="text-[#737373]">ACTIVE FLOOR UNIT:</span>
            <span className="text-[#00E676] font-bold tabular-nums">
              {activeOrderState.orderId}
            </span>
            <span className="text-[#F5F5F5]">
              STEP: {activeOrderState.stepTitle.toUpperCase()}
            </span>
            <span
              className={`px-2 py-0.5 border text-[10px] font-bold ${
                activeOrderState.priority === "RUSH"
                  ? "border-[#FFB300] text-[#FFB300]"
                  : "border-[#262626] text-[#737373]"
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

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={activeOrderState.priority === "RUSH"}
              onClick={handleEscalateToRush}
              className="flex items-center gap-1.5 px-3 py-1 border border-[#FFB300] bg-[#0A0A0A] text-[#FFB300] hover:bg-[#FFB300] hover:text-[#0A0A0A] disabled:opacity-40 font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>ESCALATE TO RUSH</span>
            </button>

            <button
              type="button"
              onClick={handleToggleHold}
              className={`flex items-center gap-1.5 px-3 py-1 border font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer ${
                activeOrderState.onHold
                  ? "border-[#00E676] bg-[#00E676] text-[#0A0A0A]"
                  : "border-[#FF3B30] bg-[#0A0A0A] text-[#FF3B30] hover:bg-[#FF3B30] hover:text-[#0A0A0A]"
              }`}
            >
              {activeOrderState.onHold ? (
                <Play className="w-3.5 h-3.5" />
              ) : (
                <Pause className="w-3.5 h-3.5" />
              )}
              <span>
                {activeOrderState.onHold ? "RESUME ORDER" : "HOLD ORDER"}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* KPI STRIP (5 bordered cells with STEPS ON TIME) */}
      <section className="grid grid-cols-2 lg:grid-cols-5 border-b border-[#262626] bg-[#111111]">
        <div className="p-5 border-r border-b lg:border-b-0 border-[#262626]">
          <div className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
            ORDERS COMPLETED
          </div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#00E676]">
            {String(kpis.ordersCompleted).padStart(2, "0")}
          </div>
        </div>

        <div className="p-5 lg:border-r border-b lg:border-b-0 border-[#262626]">
          <div className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
            ERRORS PREVENTED
          </div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#00E676]">
            {String(kpis.errorsPrevented).padStart(2, "0")}
          </div>
        </div>

        <div className="p-5 border-r border-b lg:border-b-0 border-[#262626]">
          <div className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
            STEPS ON TIME
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#00E676]">
            {kpis.onTimeCount} / {kpis.totalStepCount} ({kpis.onTimePct}%)
          </div>
        </div>

        <div className="p-5 lg:border-r border-b lg:border-b-0 border-[#262626]">
          <div className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
            ACTIVE STATION
          </div>
          <div className="mt-2 font-mono text-xl font-bold tracking-[0.05em] text-[#F5F5F5]">
            {kpis.activeStation}
          </div>
        </div>

        <div className="p-5">
          <div className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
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

      {/* ACTIVE & RECENT ORDERS TABLE (Click row to open Order Detail & Next-Step Panel) */}
      <section className="border-b border-[#262626] bg-[#0A0A0A]">
        <div className="px-5 py-2.5 border-b border-[#262626] bg-[#111111] flex items-center justify-between">
          <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#F5F5F5] font-bold">
            ACTIVE &amp; RECENT ORDERS (CLICK ANY ROW FOR STEP CHECKLIST &amp; NEXT-STEP CONTROL)
          </span>
          <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
            {trackedOrders.length} ORDERS TRACKED
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse font-mono text-xs">
            <thead>
              <tr className="border-b border-[#262626] bg-[#0A0A0A] text-left text-[10px] uppercase tracking-[0.15em] text-[#737373]">
                <th className="py-2.5 px-4 border-r border-[#262626]">ORDER ID</th>
                <th className="py-2.5 px-4 border-r border-[#262626]">FRAME</th>
                <th className="py-2.5 px-4 border-r border-[#262626]">MODE</th>
                <th className="py-2.5 px-4 border-r border-[#262626]">ON-TIME STEPS</th>
                <th className="py-2.5 px-4 border-r border-[#262626]">STATUS</th>
                <th className="py-2.5 px-4">ACTION</th>
              </tr>
            </thead>
            <tbody>
              {trackedOrders.map((rec) => {
                const doneEntries = Object.values(rec.stepStatuses).filter(
                  (s) => s.status === "DONE"
                );
                const onTimeEntries = doneEntries.filter(
                  (s) => s.completedOnTime
                );
                const statusColor =
                  rec.overallStatus === "COMPLETED"
                    ? "text-[#00E676]"
                    : rec.overallStatus === "NEEDS_REVIEW" ||
                      rec.overallStatus === "QUARANTINED"
                    ? "text-[#FF3B30]"
                    : "text-[#FFB300]";

                return (
                  <tr
                    key={rec.order.orderId}
                    onClick={() => setSelectedOrderId(rec.order.orderId)}
                    className="border-b border-[#262626] hover:bg-[#111111] cursor-pointer"
                  >
                    <td className="py-2.5 px-4 border-r border-[#262626] font-bold tabular-nums text-[#F5F5F5]">
                      {rec.order.orderId}
                      {rec.order.priority === "RUSH" && (
                        <span className="ml-2 px-1.5 py-0.5 border border-[#FFB300] text-[#FFB300] text-[9px]">
                          RUSH
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 border-r border-[#262626] text-[#737373]">
                      {rec.order.brand} // {rec.order.frameType}
                    </td>
                    <td className="py-2.5 px-4 border-r border-[#262626] uppercase text-[#737373]">
                      {rec.mode}
                    </td>
                    <td className="py-2.5 px-4 border-r border-[#262626] tabular-nums text-[#00E676]">
                      {onTimeEntries.length} / {rec.steps.length}
                    </td>
                    <td
                      className={`py-2.5 px-4 border-r border-[#262626] font-bold ${statusColor}`}
                    >
                      {rec.onHold ? "ON HOLD" : rec.overallStatus}
                    </td>
                    <td className="py-2.5 px-4 text-[#00E676] underline text-[11px]">
                      OPEN DETAIL
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* LIVE TELEMETRY LOG */}
      <section className="flex-1 flex flex-col min-h-0">
        <div className="px-5 py-3 border-b border-[#262626] bg-[#0A0A0A] flex items-center justify-between">
          <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
            LIVE TELEMETRY &amp; DEFECT RCA LOG ({events.length} EVENTS)
          </span>
          <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
            CHANNEL: LENSKART-FLOOR-OS
          </span>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse font-mono text-xs">
            <thead>
              <tr className="border-b border-[#262626] bg-[#111111] text-left text-[11px] uppercase tracking-[0.15em] text-[#737373]">
                <th className="py-3 px-4 border-r border-[#262626]">TIME</th>
                <th className="py-3 px-4 border-r border-[#262626]">STATION</th>
                <th className="py-3 px-4 border-r border-[#262626]">MODE</th>
                <th className="py-3 px-4 border-r border-[#262626]">ORDER</th>
                <th className="py-3 px-4 border-r border-[#262626]">EVENT</th>
                <th className="py-3 px-4 border-r border-[#262626]">STEP</th>
                <th className="py-3 px-4 border-r border-[#262626]">TIMING</th>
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
                      className="border-b border-[#262626] hover:bg-[#111111]"
                    >
                      <td className="py-2.5 px-4 border-r border-[#262626] tabular-nums text-[#737373]">
                        {formatIsoTime(ev.timestamp)}
                      </td>
                      <td className="py-2.5 px-4 border-r border-[#262626]">
                        {ev.stationId}
                      </td>
                      <td className="py-2.5 px-4 border-r border-[#262626] uppercase text-[#737373]">
                        {ev.mode}
                      </td>
                      <td className="py-2.5 px-4 border-r border-[#262626] font-bold tabular-nums">
                        {ev.orderId}
                      </td>
                      <td
                        className={`py-2.5 px-4 border-r border-[#262626] font-bold ${
                          isDefect
                            ? "text-[#FF3B30]"
                            : isPrevented || isDirective
                            ? "text-[#FFB300]"
                            : isPass
                            ? "text-[#00E676]"
                            : "text-[#F5F5F5]"
                        }`}
                      >
                        {isPrevented ? "[BLOCKED] ERROR_PREVENTED" : ev.eventType}
                      </td>
                      <td className="py-2.5 px-4 border-r border-[#262626]">
                        {ev.stepTitle}
                      </td>
                      <td className="py-2.5 px-4 border-r border-[#262626] tabular-nums">
                        {typeof ev.durationSec === "number" ? (
                          <span
                            className={
                              ev.completedOnTime === false
                                ? "text-[#FFB300]"
                                : "text-[#00E676]"
                            }
                          >
                            {ev.completedOnTime === false ? "OVER TARGET" : "ON TIME"} (
                            {ev.durationSec}s)
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-[#737373]">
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
                    {selectedOrderRecord.order.brand} //{" "}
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
                <div className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#737373]">
                  STEP-BY-STEP CHECKLIST
                </div>
                <div className="border border-[#262626] bg-[#111111] divide-y divide-[#262626]">
                  {selectedOrderRecord.steps.map((step, idx) => {
                    const st = selectedOrderRecord.stepStatuses[step.id] ?? {
                      status: "PENDING",
                    };
                    return (
                      <div
                        key={step.id}
                        className="p-3 flex items-center justify-between gap-3 font-mono text-xs"
                      >
                        <div className="min-w-0">
                          <div className="text-[#F5F5F5] font-bold">
                            {String(idx + 1).padStart(2, "0")}. {step.title}
                          </div>
                          {st.note && (
                            <div className="text-[10px] text-[#FF3B30] uppercase mt-0.5">
                              NOTE: {st.note}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {st.status === "DONE" && (
                            <span
                              className={`px-2 py-0.5 border text-[10px] font-bold ${
                                st.completedOnTime
                                  ? "border-[#00E676] text-[#00E676]"
                                  : "border-[#FFB300] text-[#FFB300]"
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
              <div className="border border-[#262626] bg-[#111111] p-4 space-y-3">
                <div className="font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-[#FFB300]">
                  SUPERVISOR NEXT-STEP DECISION DECK
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      handleSupervisorNextStep(
                        selectedOrderRecord,
                        "APPROVE_ADVANCE"
                      )
                    }
                    className="py-2.5 px-3 bg-[#00E676] text-[#0A0A0A] font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer hover:bg-[#00C864]"
                  >
                    APPROVE &amp; ADVANCE
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleSupervisorNextStep(
                        selectedOrderRecord,
                        "FORCE_DISPATCH"
                      )
                    }
                    className="py-2.5 px-3 border border-[#00E676] bg-[#0A0A0A] text-[#00E676] hover:bg-[#00E676] hover:text-[#0A0A0A] font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer"
                  >
                    FORCE DISPATCH
                  </button>
                </div>

                <div className="flex border border-[#262626] bg-[#0A0A0A]">
                  <select
                    value={sendBackStepId}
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
                        sendBackStepId
                      )
                    }
                    className="px-4 py-2 border-l border-[#262626] font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#FFB300] hover:bg-[#161616] cursor-pointer"
                  >
                    SEND BACK TO STEP
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    handleSupervisorNextStep(selectedOrderRecord, "HOLD_ORDER")
                  }
                  className="w-full py-2 border border-[#FF3B30] bg-[#0A0A0A] text-[#FF3B30] hover:bg-[#FF3B30] hover:text-[#0A0A0A] font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer"
                >
                  HOLD ORDER ON FLOOR HUD
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      <SopEditorDrawer
        open={sopEditorOpen}
        onClose={() => setSopEditorOpen(false)}
      />
    </div>
  );
}
