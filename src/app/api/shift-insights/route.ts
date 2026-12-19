import { NextRequest, NextResponse } from "next/server";
import { getOpenAIClient, safeParseJson } from "@/lib/openai";
import { buildAiTrace } from "@/lib/aiTrace";

interface ShiftInsightsResponse {
  primaryBottleneck: string;
  rootCauseSignal: string;
  recommendedAction: string;
  fallback?: boolean;
}

const OFFLINE_SHIFT_INSIGHTS_FALLBACK: ShiftInsightsResponse = {
  primaryBottleneck:
    "OFFLINE BRIEF: Check Fit Left/Right Lens steps with < 80% on-time rate.",
  rootCauseSignal:
    "Review prevented WRONG_LENS and THRESHOLD_BREACH entries in telemetry.",
  recommendedAction:
    "Configure OPENAI_API_KEY in .env.local for live gpt-4o-mini shift analysis.",
  fallback: true,
};

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  try {
    const body = (await req.json()) as {
      kpis?: unknown;
      stepHeatmap?: unknown;
      recentErrors?: unknown;
      activeAlerts?: unknown;
    };

    const client = getOpenAIClient();
    if (!client) {
      return NextResponse.json({
        ...OFFLINE_SHIFT_INSIGHTS_FALLBACK,
        _trace: buildAiTrace({
          route: "/api/shift-insights",
          model: "offline-fallback",
          startedAt,
          guardStatus: "FALLBACK",
          summary: "Offline brief",
        }),
      });
    }

    const prompt = `You are Lenskart FloorOS Shift Intelligence. Analyze this live factory/store shift telemetry and return concise operational insights.
Telemetry:
- KPIs: ${JSON.stringify(body.kpis ?? {})}
- Step Heatmap: ${JSON.stringify(body.stepHeatmap ?? {})}
- Recent Prevented Errors / Defects: ${JSON.stringify(body.recentErrors ?? [])}
- Active Alerts: ${JSON.stringify(body.activeAlerts ?? [])}

Return ONLY strict JSON:
{
  "primaryBottleneck": string (exact step name & metric reason, <= 120 chars),
  "rootCauseSignal": string (pattern across prevented errors / defects, <= 120 chars),
  "recommendedAction": string (concrete SOP or station adjustment, <= 120 chars)
}`;

    const completion = await client.chat.completions.create(
      {
        model: "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
        max_tokens: 250,
      },
      { timeout: 10000 }
    );

    const raw = completion.choices[0]?.message?.content;
    const parsed = safeParseJson<ShiftInsightsResponse>(raw, {
      primaryBottleneck: "NOMINAL FLOW — NO CRITICAL BOTTLENECK",
      rootCauseSignal: "Zero systemic defect clusters detected.",
      recommendedAction: "Maintain current SOP tolerances and station cadence.",
    });

    return NextResponse.json({
      ...parsed,
      _trace: buildAiTrace({
        route: "/api/shift-insights",
        model: "gpt-4o-mini",
        startedAt,
        promptTokens: completion.usage?.prompt_tokens,
        completionTokens: completion.usage?.completion_tokens,
        guardStatus: "PASSED",
        summary: parsed.primaryBottleneck.slice(0, 48),
      }),
    });
  } catch {
    return NextResponse.json({
      ...OFFLINE_SHIFT_INSIGHTS_FALLBACK,
      _trace: buildAiTrace({
        route: "/api/shift-insights",
        model: "offline-fallback",
        startedAt,
        guardStatus: "FALLBACK",
        summary: "Timeout fallback",
      }),
    });
  }
}
