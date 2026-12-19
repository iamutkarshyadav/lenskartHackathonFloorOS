export interface AiTraceRecord {
  id: string;
  timestamp: string;
  route: string;
  model: string;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
  guardStatus: "PASSED" | "BLOCKED" | "FALLBACK";
  summary?: string;
}

export const AI_TRACES_STORAGE_KEY = "lenskart-floor-os:ai-traces";

// gpt-4o-mini pricing ($0.15 / 1M input, $0.60 / 1M output)
export function estimateMiniCostUsd(
  promptTokens: number,
  completionTokens: number
): number {
  return Number(
    ((promptTokens * 0.15 + completionTokens * 0.6) / 1_000_000).toFixed(6)
  );
}

export function buildAiTrace(params: {
  route: string;
  model: string;
  startedAt: number;
  promptTokens?: number;
  completionTokens?: number;
  guardStatus: AiTraceRecord["guardStatus"];
  summary?: string;
}): AiTraceRecord {
  const promptTokens = params.promptTokens ?? 0;
  const completionTokens = params.completionTokens ?? 0;
  return {
    id: `trc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    route: params.route,
    model: params.model,
    latencyMs: Math.max(1, Date.now() - params.startedAt),
    promptTokens,
    completionTokens,
    estimatedCostUsd: estimateMiniCostUsd(promptTokens, completionTokens),
    guardStatus: params.guardStatus,
    summary: params.summary,
  };
}

export function readStoredAiTraces(): AiTraceRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(AI_TRACES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AiTraceRecord[]) : [];
  } catch {
    return [];
  }
}

export function appendStoredAiTrace(trace: AiTraceRecord): AiTraceRecord[] {
  if (typeof window === "undefined") return [];
  const current = readStoredAiTraces().filter((t) => t.id !== trace.id);
  const next = [trace, ...current].slice(0, 50);
  try {
    window.localStorage.setItem(AI_TRACES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}
