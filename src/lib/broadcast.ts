import {
  ActiveAlert,
  ActiveOrderStatePayload,
  CustomerToken,
  DynamicSopConfig,
  ErrorPreventedPayload,
  OrderPayload,
  OverrideRequestPayload,
  ReworkApprovalEvent,
  RxHandoffEvent,
  SignoffRequestPayload,
  SopDefinition,
  SopOverrideEvent,
  StationEvent,
  StationHealthPayload,
  SupervisorNextStepPayload,
  TrackedOrderRecord,
} from "@/types/workflow";
import { createInitialDemoEvents } from "@/data/mockTelemetry";
import { AiTraceRecord } from "@/lib/aiTrace";

export const BROADCAST_CHANNEL_NAME = "lenskart-floor-os";
export const EVENTS_STORAGE_KEY = "lenskart-floor-os:events";
export const ALERTS_STORAGE_KEY = "lenskart-floor-os:alerts";
export const SEEDED_STORAGE_KEY = "lenskart-floor-os:seeded";
export const TOKENS_STORAGE_KEY = "lenskart-floor-os:tokens";
export const SOP_OVERRIDES_STORAGE_KEY = "lenskart-floor-os:sop-config";
export const READY_PICKUP_STORAGE_KEY = "lenskart-floor-os:ready-pickup";
export const OVERRIDE_REQUESTS_STORAGE_KEY = "lenskart-floor-os:override-requests";
export const ACTIVE_ORDER_STATE_KEY = "lenskart-floor-os:active-order-state";
export const TRACKED_ORDERS_STORAGE_KEY = "lenskart-floor-os:tracked-orders";
export const SIGNOFF_REQUESTS_STORAGE_KEY = "lenskart-floor-os:signoff-requests";
export const STATIONS_STORAGE_KEY = "lenskart-floor-os:stations";
export const STATION_ID = "BHIWADI-STN-04";

export type FloorOsMessage =
  | { type: "STATION_EVENT"; payload: StationEvent }
  | { type: "DEFECT_ALERT"; payload: ActiveAlert }
  | { type: "CLEAR_ALERT"; payload: { alertId: string } }
  | { type: "RESET_LOGS" }
  | { type: "SEED_DEMO"; payload: StationEvent[] }
  | { type: "ERROR_PREVENTED"; payload: ErrorPreventedPayload }
  | { type: "OVERRIDE_REQUESTED"; payload: OverrideRequestPayload }
  | {
      type: "OVERRIDE_GRANTED";
      payload: { requestId: string; orderId: string; stepId: string; grantedBy: string };
    }
  | { type: "ORDER_ESCALATED"; payload: { orderId: string } }
  | { type: "ORDER_HOLD_TOGGLED"; payload: { orderId: string; onHold: boolean } }
  | { type: "ORDER_DISPATCHED_TO_STORE"; payload: OrderPayload }
  | { type: "ACTIVE_ORDER_SYNC"; payload: ActiveOrderStatePayload | null }
  | { type: "ORDER_TRACKING_SYNC"; payload: TrackedOrderRecord }
  | { type: "SUPERVISOR_NEXT_STEP"; payload: SupervisorNextStepPayload }
  | { type: "SOP_PUBLISHED"; payload: SopDefinition }
  | { type: "STEP_SIGNOFF_REQUESTED"; payload: SignoffRequestPayload }
  | {
      type: "STEP_SIGNOFF_GRANTED";
      payload: { requestId: string; orderId: string; stepId: string; approvedBy: string };
    }
  | { type: "STATION_HEARTBEAT"; payload: StationHealthPayload }
  | { type: "AI_TRACE_LOGGED"; payload: AiTraceRecord }
  | RxHandoffEvent
  | SopOverrideEvent
  | ReworkApprovalEvent;

export function readStoredEvents(): StationEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(EVENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return (parsed as StationEvent[]).filter((ev) => {
      if (!ev?.id || seen.has(ev.id)) return false;
      seen.add(ev.id);
      return true;
    });
  } catch {
    return [];
  }
}

export function appendStoredEvent(event: StationEvent): StationEvent[] {
  if (typeof window === "undefined") return [];
  const current = readStoredEvents().filter((e) => e.id !== event.id);
  const next = [event, ...current].slice(0, 150);
  try {
    window.localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  fetch("/api/db/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event }),
  }).catch(() => {});
  return next;
}

export async function hydrateEventsFromDb(): Promise<StationEvent[]> {
  const local = readStoredEvents();
  if (typeof window === "undefined") return local;
  try {
    const res = await fetch("/api/db/events", { cache: "no-store" });
    if (!res.ok) return local;
    const data = (await res.json()) as {
      storage?: string;
      events?: StationEvent[];
    };
    if (data.storage !== "dynamodb" || !Array.isArray(data.events)) {
      return local;
    }
    const byId = new Map<string, StationEvent>();
    for (const ev of local) {
      if (ev?.id) byId.set(ev.id, ev);
    }
    for (const remote of data.events) {
      if (remote?.id && !byId.has(remote.id)) {
        byId.set(remote.id, remote);
      }
    }
    const merged = Array.from(byId.values())
      .sort((a, b) => (b.timestamp || "").localeCompare(a.timestamp || ""))
      .slice(0, 150);
    try {
      window.localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage quota errors
    }
    return merged;
  } catch {
    return local;
  }
}

export function readStoredAlerts(): ActiveAlert[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ALERTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ActiveAlert[]) : [];
  } catch {
    return [];
  }
}

export function appendStoredAlert(alert: ActiveAlert): ActiveAlert[] {
  if (typeof window === "undefined") return [];
  const current = readStoredAlerts();
  const next = [alert, ...current].slice(0, 20);
  try {
    window.localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function removeStoredAlert(alertId: string): ActiveAlert[] {
  if (typeof window === "undefined") return [];
  const next = readStoredAlerts().filter((a) => a.id !== alertId);
  try {
    window.localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function readStoredTokens(): CustomerToken[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(TOKENS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomerToken[]) : [];
  } catch {
    return [];
  }
}

export function saveStoredTokens(tokens: CustomerToken[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TOKENS_STORAGE_KEY, JSON.stringify(tokens));
  } catch {
    // Ignore
  }
}

export function appendStoredToken(token: CustomerToken): CustomerToken[] {
  const existing = readStoredTokens().filter((t) => t.tokenId !== token.tokenId);
  const next = [token, ...existing].slice(0, 25);
  saveStoredTokens(next);
  return next;
}

export function readStoredSopConfig(): DynamicSopConfig {
  if (typeof window === "undefined") {
    return { overrides: {}, customSteps: [] };
  }
  try {
    const raw = window.localStorage.getItem(SOP_OVERRIDES_STORAGE_KEY);
    if (!raw) return { overrides: {}, customSteps: [] };
    const parsed = JSON.parse(raw) as Partial<DynamicSopConfig>;
    return {
      overrides:
        parsed.overrides && typeof parsed.overrides === "object"
          ? parsed.overrides
          : {},
      customSteps: Array.isArray(parsed.customSteps) ? parsed.customSteps : [],
    };
  } catch {
    return { overrides: {}, customSteps: [] };
  }
}

export function saveStoredSopConfig(config: DynamicSopConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SOP_OVERRIDES_STORAGE_KEY,
      JSON.stringify(config)
    );
  } catch {
    // Ignore
  }
}

export function readReadyForPickupOrders(): OrderPayload[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(READY_PICKUP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OrderPayload[]) : [];
  } catch {
    return [];
  }
}

export function appendReadyForPickupOrder(order: OrderPayload): OrderPayload[] {
  if (typeof window === "undefined") return [];
  const existing = readReadyForPickupOrders().filter(
    (o) => o.orderId !== order.orderId
  );
  const next = [{ ...order, preferredMode: "store" as const }, ...existing].slice(
    0,
    20
  );
  try {
    window.localStorage.setItem(READY_PICKUP_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function removeReadyForPickupOrder(orderId: string): OrderPayload[] {
  if (typeof window === "undefined") return [];
  const next = readReadyForPickupOrders().filter((o) => o.orderId !== orderId);
  try {
    window.localStorage.setItem(READY_PICKUP_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function readStoredOverrideRequests(): OverrideRequestPayload[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OVERRIDE_REQUESTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OverrideRequestPayload[]) : [];
  } catch {
    return [];
  }
}

export function appendStoredOverrideRequest(
  req: OverrideRequestPayload
): OverrideRequestPayload[] {
  if (typeof window === "undefined") return [];
  const current = readStoredOverrideRequests().filter((r) => r.id !== req.id);
  const next = [req, ...current].slice(0, 15);
  try {
    window.localStorage.setItem(
      OVERRIDE_REQUESTS_STORAGE_KEY,
      JSON.stringify(next)
    );
  } catch {
    // Ignore
  }
  return next;
}

export function removeStoredOverrideRequest(
  requestId: string
): OverrideRequestPayload[] {
  if (typeof window === "undefined") return [];
  const next = readStoredOverrideRequests().filter((r) => r.id !== requestId);
  try {
    window.localStorage.setItem(
      OVERRIDE_REQUESTS_STORAGE_KEY,
      JSON.stringify(next)
    );
  } catch {
    // Ignore
  }
  return next;
}

export function readActiveOrderState(): ActiveOrderStatePayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_ORDER_STATE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ActiveOrderStatePayload;
  } catch {
    return null;
  }
}

export function saveActiveOrderState(
  state: ActiveOrderStatePayload | null
): void {
  if (typeof window === "undefined") return;
  try {
    if (!state) {
      window.localStorage.removeItem(ACTIVE_ORDER_STATE_KEY);
    } else {
      window.localStorage.setItem(ACTIVE_ORDER_STATE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore
  }
}

export function readTrackedOrders(): TrackedOrderRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(TRACKED_ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TrackedOrderRecord[]) : [];
  } catch {
    return [];
  }
}

export function upsertTrackedOrder(
  record: TrackedOrderRecord
): TrackedOrderRecord[] {
  if (typeof window === "undefined") return [];
  const current = readTrackedOrders().filter(
    (r) => r.order.orderId !== record.order.orderId
  );
  const next = [record, ...current].slice(0, 30);
  try {
    window.localStorage.setItem(TRACKED_ORDERS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  fetch("/api/db/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderRecord: record }),
  }).catch(() => {});
  return next;
}

export function readStoredSignoffRequests(): SignoffRequestPayload[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SIGNOFF_REQUESTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SignoffRequestPayload[]) : [];
  } catch {
    return [];
  }
}

export function appendStoredSignoffRequest(
  req: SignoffRequestPayload
): SignoffRequestPayload[] {
  if (typeof window === "undefined") return [];
  const current = readStoredSignoffRequests().filter((r) => r.id !== req.id);
  const next = [req, ...current].slice(0, 15);
  try {
    window.localStorage.setItem(
      SIGNOFF_REQUESTS_STORAGE_KEY,
      JSON.stringify(next)
    );
  } catch {
    // Ignore
  }
  return next;
}

export function removeStoredSignoffRequest(
  requestId: string
): SignoffRequestPayload[] {
  if (typeof window === "undefined") return [];
  const next = readStoredSignoffRequests().filter((r) => r.id !== requestId);
  try {
    window.localStorage.setItem(
      SIGNOFF_REQUESTS_STORAGE_KEY,
      JSON.stringify(next)
    );
  } catch {
    // Ignore
  }
  return next;
}

export function readStationStates(): Record<string, StationHealthPayload> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STATIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, StationHealthPayload>)
      : {};
  } catch {
    return {};
  }
}

export function upsertStationState(
  payload: StationHealthPayload
): Record<string, StationHealthPayload> {
  const current = readStationStates();
  const next = { ...current, [payload.stationId]: payload };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STATIONS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function clearAllStoredTelemetry(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(EVENTS_STORAGE_KEY);
    window.localStorage.removeItem(ALERTS_STORAGE_KEY);
    window.localStorage.removeItem(OVERRIDE_REQUESTS_STORAGE_KEY);
    window.localStorage.removeItem(SIGNOFF_REQUESTS_STORAGE_KEY);
    window.localStorage.removeItem(TRACKED_ORDERS_STORAGE_KEY);
    window.localStorage.removeItem(ACTIVE_ORDER_STATE_KEY);
    window.localStorage.removeItem(STATIONS_STORAGE_KEY);
    window.localStorage.removeItem(SEEDED_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function seedDemoTelemetryIfNeeded(): StationEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const alreadySeeded = window.localStorage.getItem(SEEDED_STORAGE_KEY);
    const existing = readStoredEvents();
    if (alreadySeeded || existing.length > 0) {
      return existing;
    }
    const seeded = createInitialDemoEvents();
    window.localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(seeded));
    window.localStorage.setItem(SEEDED_STORAGE_KEY, "1");
    return seeded;
  } catch {
    return [];
  }
}

export function resetDemoTelemetry(): StationEvent[] {
  if (typeof window === "undefined") return [];
  const seeded = createInitialDemoEvents();
  try {
    window.localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(seeded));
    window.localStorage.removeItem(ALERTS_STORAGE_KEY);
    window.localStorage.removeItem(OVERRIDE_REQUESTS_STORAGE_KEY);
    window.localStorage.setItem(SEEDED_STORAGE_KEY, "1");
  } catch {
    // Ignore
  }
  return seeded;
}

export function broadcastFloorMessage(message: FloorOsMessage): void {
  if (typeof window === "undefined") return;
  try {
    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    channel.postMessage(message);
    channel.close();
  } catch {
    // BroadcastChannel unavailable
  }
}
