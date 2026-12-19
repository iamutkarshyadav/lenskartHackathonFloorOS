import { NextRequest, NextResponse } from "next/server";
import { getOpenAIClient, safeParseJson } from "@/lib/openai";
import { buildContextGraphSlice } from "@/lib/floorEngine";
import { buildAiTrace } from "@/lib/aiTrace";
import { OrderPayload, SopStepNode } from "@/types/workflow";

interface CopilotResponse {
  summary: string;
  bullets: string[];
  fallback?: boolean;
}

const OFFLINE_COPILOT_FALLBACK: CopilotResponse = {
  summary: "OFFLINE COPILOT FALLBACK",
  bullets: [
    "Verify frame material & Rx specs in the HUD Rx table before applying heat or torque.",
    "For high-index or rimless orders, keep torque <= 0.45 Nm and check optical axis marks.",
    "Configure OPENAI_API_KEY in .env.local for live gpt-4o-mini guidance.",
  ],
  fallback: true,
};

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  try {
    const body = (await req.json()) as {
      question?: string;
      mode?: string;
      role?: string;
      order?: OrderPayload | null;
      currentStep?: SopStepNode | null;
      activeLock?: string | null;
    };

    const question = (body.question ?? "").trim();
    if (!question) {
      return NextResponse.json(
        { error: "Missing question" },
        { status: 400 }
      );
    }

    const client = getOpenAIClient();
    if (!client) {
      return NextResponse.json({
        ...OFFLINE_COPILOT_FALLBACK,
        _trace: buildAiTrace({
          route: "/api/floor-copilot",
          model: "offline-fallback",
          startedAt,
          guardStatus: "FALLBACK",
          summary: "No OPENAI_API_KEY configured",
        }),
      });
    }

    const contextSlice = buildContextGraphSlice({
      mode: body.mode ?? "factory",
      role: body.role ?? "technician",
      order: body.order ?? null,
      currentStep: body.currentStep ?? null,
      activeLock: body.activeLock ?? null,
    });

    const prompt = `You are Lenskart FloorOS Copilot, a precision optical engineering & retail assistant for eyewear technicians and store staff.
Context Graph Slice: ${JSON.stringify(contextSlice)}
Staff Question: "${question}"

Respond ONLY with strict JSON:
{
  "summary": string (1-line direct answer),
  "bullets": string[] (2-3 crisp, technical, actionable bullet points tailored to the active order/Rx/frame)
}`;

    const completion = await client.chat.completions.create(
      {
        model: "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
        max_tokens: 300,
      },
      { timeout: 10000 }
    );

    const raw = completion.choices[0]?.message?.content;
    const parsed = safeParseJson<CopilotResponse>(raw, {
      summary: "TECHNICAL GUIDANCE",
      bullets: [
        "Follow active step tolerances and verify Rx alignment before proceeding.",
      ],
    });

    return NextResponse.json({
      ...parsed,
      _trace: buildAiTrace({
        route: "/api/floor-copilot",
        model: "gpt-4o-mini",
        startedAt,
        promptTokens: completion.usage?.prompt_tokens,
        completionTokens: completion.usage?.completion_tokens,
        guardStatus: "PASSED",
        summary: parsed.summary,
      }),
    });
  } catch {
    return NextResponse.json({
      ...OFFLINE_COPILOT_FALLBACK,
      _trace: buildAiTrace({
        route: "/api/floor-copilot",
        model: "offline-fallback",
        startedAt,
        guardStatus: "FALLBACK",
        summary: "Timeout or runtime fallback",
      }),
    });
  }
}
