import { NextRequest, NextResponse } from "next/server";
import { getOpenAIClient, safeParseJson } from "@/lib/openai";
import { buildAiTrace } from "@/lib/aiTrace";
import { QcResult } from "@/types/workflow";

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  try {
    const body = (await req.json()) as {
      imageBase64?: string;
      orderId?: string;
      frameType?: string;
      customPrompt?: string;
    };

    if (!body.imageBase64) {
      return NextResponse.json(
        { error: "Missing imageBase64 payload" },
        { status: 400 }
      );
    }

    const client = getOpenAIClient();
    if (!client) {
      return NextResponse.json({
        passed: false,
        confidence: 0.5,
        detectedIssues: [
          "OPENAI_API_KEY not configured — offline Vision QC fallback active.",
        ],
        nextInstruction:
          "Use Shift+P (PASS) or Shift+F (FAIL) fail-safe to complete QC gate.",
        fallback: true,
        _trace: buildAiTrace({
          route: "/api/qc-verify",
          model: "offline-fallback",
          startedAt,
          guardStatus: "FALLBACK",
          summary: "No API key",
        }),
      });
    }

    const dataUrl = body.imageBase64.startsWith("data:")
      ? body.imageBase64
      : `data:image/jpeg;base64,${body.imageBase64}`;

    const prompt = body.customPrompt?.trim()
      ? `${body.customPrompt.trim()}
Order: ${body.orderId ?? "UNKNOWN"} (${body.frameType ?? "Eyeglasses"}).
Respond ONLY with strict JSON: { "passed": boolean, "confidence": number (0..1), "detectedIssues": string[], "nextInstruction": string }.`
      : `You are an automated optical quality control vision system at a Lenskart eyewear assembly station.
Inspect this frame image for Order ${body.orderId ?? "UNKNOWN"} (${body.frameType ?? "Eyeglasses"}).
Check for:
1. Lens seating inside the rim/bevel (no gaps or popped edges).
2. Frame and temple alignment (symmetry, hinge closure).
3. Visible surface defects (deep scratches, chips, smudges obscuring inspection).

Respond ONLY with strict JSON: { "passed": boolean, "confidence": number (0..1), "detectedIssues": string[], "nextInstruction": string }.`;

    const completion = await client.chat.completions.create(
      {
        model: "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: dataUrl } },
            ],
          },
        ],
        max_tokens: 300,
      },
      { timeout: 10000 }
    );

    const rawText = completion.choices[0]?.message?.content;
    if (!rawText) {
      throw new Error("Empty response from OpenAI Vision API");
    }

    const fallback: QcResult = {
      passed: false,
      confidence: 0.5,
      detectedIssues: ["Unable to parse Vision QC response"],
      nextInstruction: "Re-capture frame or use Shift+P / Shift+F fail-safe.",
    };

    const parsed = safeParseJson<QcResult>(rawText, fallback);
    return NextResponse.json({
      ...parsed,
      _trace: buildAiTrace({
        route: "/api/qc-verify",
        model: "gpt-4o-mini",
        startedAt,
        promptTokens: completion.usage?.prompt_tokens,
        completionTokens: completion.usage?.completion_tokens,
        guardStatus: "PASSED",
        summary: parsed.passed ? "QC_PASS" : "QC_FAIL",
      }),
    });
  } catch {
    return NextResponse.json({
      passed: false,
      confidence: 0.5,
      detectedIssues: ["Vision QC request timed out or offline fallback triggered."],
      nextInstruction:
        "Re-capture frame or use Shift+P (PASS) / Shift+F (FAIL) fail-safe.",
      fallback: true,
      _trace: buildAiTrace({
        route: "/api/qc-verify",
        model: "offline-fallback",
        startedAt,
        guardStatus: "FALLBACK",
        summary: "Timeout fallback",
      }),
    });
  }
}
