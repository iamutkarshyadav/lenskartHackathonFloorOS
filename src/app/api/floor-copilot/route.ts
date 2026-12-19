import { NextRequest, NextResponse } from "next/server";
import { getOpenAIClient, safeParseJson } from "@/lib/openai";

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
  try {
    const body = (await req.json()) as {
      question?: string;
      mode?: string;
      role?: string;
      order?: unknown;
      currentStep?: unknown;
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
      return NextResponse.json(OFFLINE_COPILOT_FALLBACK);
    }

    const prompt = `You are Lenskart FloorOS Copilot, a precision optical engineering & retail assistant for eyewear technicians and store staff.
Live Station Context:
- Mode: ${body.mode ?? "factory"} (Role: ${body.role ?? "technician"})
- Active Order: ${JSON.stringify(body.order ?? null)}
- Current Step: ${JSON.stringify(body.currentStep ?? null)}
- Active Interlock/Breach: ${body.activeLock ?? "None"}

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

    return NextResponse.json(parsed);
  } catch {
    return NextResponse.json(OFFLINE_COPILOT_FALLBACK);
  }
}
