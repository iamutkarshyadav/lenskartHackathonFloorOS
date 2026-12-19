import { NextRequest, NextResponse } from "next/server";
import { SopDefinition, SopStepNode } from "@/types/workflow";
import { getOpenAIClient, safeParseJson } from "@/lib/openai";
import { buildAiTrace } from "@/lib/aiTrace";

function normalizeGeneratedSop(
  raw: Partial<SopDefinition>,
  promptText: string
): SopDefinition {
  const id = `sop-ai-${Date.now()}`;
  const rawSteps = Array.isArray(raw.steps) && raw.steps.length > 0 ? raw.steps : [];

  const steps: SopStepNode[] = rawSteps.map((s, idx) => ({
    stepId: s.stepId || `ai_step_${idx + 1}`,
    title: s.title || `Step ${idx + 1}`,
    instruction: s.instruction || `EXECUTE STEP ${idx + 1} FOR {{orderId}}`,
    subNote: s.subNote,
    targetPart: s.targetPart || "all",
    targetSec: typeof s.targetSec === "number" && s.targetSec >= 5 ? s.targetSec : 20,
    references: {
      images: [],
      docs: Array.isArray(s.references?.docs) ? s.references.docs : [],
    },
    thresholdRule: s.thresholdRule?.enabled
      ? {
          enabled: true,
          metricName: s.thresholdRule.metricName || "Tolerance",
          unit: s.thresholdRule.unit || "mm",
          minValid: s.thresholdRule.minValid,
          maxValid: s.thresholdRule.maxValid,
          strictCap: Boolean(s.thresholdRule.strictCap),
        }
      : undefined,
    hardware: {
      cameraAccess: Boolean(s.hardware?.cameraAccess),
      cameraPrompt: s.hardware?.cameraPrompt,
      barcodeInterlock: Boolean(s.hardware?.barcodeInterlock),
      expectedBarcodeField: s.hardware?.expectedBarcodeField,
      customBarcodeValue: s.hardware?.customBarcodeValue,
      voiceEnabled: s.hardware?.voiceEnabled ?? true,
    },
    validatedBy: s.validatedBy || "WORKER_MANUAL",
    onPassNextStepId:
      s.onPassNextStepId ||
      (idx + 1 < rawSteps.length
        ? rawSteps[idx + 1]?.stepId || `ai_step_${idx + 2}`
        : "COMPLETE_ORDER"),
    onFailAction: s.onFailAction || "HOLD_FOR_SUPERVISOR",
    onFailJumpStepId: s.onFailJumpStepId,
  }));

  return {
    id,
    name: raw.name || `AI SOP: ${promptText.slice(0, 32)}`,
    category: raw.category || "FACTORY",
    standardCode: raw.standardCode || "LK-AI-STD-01",
    isActive: false,
    steps:
      steps.length > 0
        ? steps
        : [
            {
              stepId: "ai_step_1",
              title: "Verify & Inspect Unit",
              instruction: `VERIFY {{orderId}} // {{frameModel}}`,
              targetPart: "all",
              targetSec: 20,
              references: { images: [], docs: [] },
              hardware: {
                cameraAccess: true,
                cameraPrompt: "Inspect frame alignment and lens seating.",
                barcodeInterlock: false,
                voiceEnabled: true,
              },
              validatedBy: "AI_VISION",
              onPassNextStepId: "COMPLETE_ORDER",
              onFailAction: "ROUTE_RED_BIN",
            },
          ],
  };
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  let promptText = "";
  try {
    const body = (await req.json()) as { prompt?: string };
    promptText = (body.prompt ?? "").trim();

    if (!promptText) {
      return NextResponse.json(
        { error: "Missing SOP generation prompt" },
        { status: 400 }
      );
    }

    const client = getOpenAIClient();
    if (!client) {
      return NextResponse.json({
        ...normalizeGeneratedSop({}, promptText),
        fallback: true,
        _trace: buildAiTrace({
          route: "/api/generate-sop",
          model: "offline-fallback",
          startedAt,
          guardStatus: "FALLBACK",
          summary: "Offline SOP template",
        }),
      });
    }

    const systemPrompt = `You are Lenskart FloorOS SOP Architect. Generate a complete, production-ready SopDefinition JSON matching this exact TypeScript schema:
{
  "name": string,
  "category": "FACTORY" | "STORE_OPTOMETRIST" | "STORE_STYLIST" | "STORE_DISPENSER" | "QC_AUDIT" | "MAINTENANCE",
  "standardCode": string (e.g. "ISO-8980-1 // LK-TI-04"),
  "steps": [
    {
      "stepId": string (snake_case),
      "title": string,
      "instruction": string (uppercase, can use {{orderId}}, {{frameModel}}, {{rx.left.sph}}, {{rx.right.sph}}),
      "subNote": string,
      "targetPart": "left_lens" | "right_lens" | "bridge" | "hinges" | "all" | "none",
      "targetSec": number (10..60),
      "thresholdRule": { "enabled": boolean, "metricName": string, "unit": string, "minValid": number, "maxValid": number, "strictCap": boolean } (optional),
      "hardware": { "cameraAccess": boolean, "cameraPrompt": string (optional), "barcodeInterlock": boolean, "expectedBarcodeField": "leftLens" | "rightLens" | "awb" (optional), "voiceEnabled": boolean },
      "validatedBy": "WORKER_MANUAL" | "BARCODE_INTERLOCK" | "THRESHOLD_CHECK" | "AI_VISION" | "SUPERVISOR_SIGNOFF",
      "onPassNextStepId": string (next stepId or "COMPLETE_ORDER"),
      "onFailAction": "HOLD_FOR_SUPERVISOR" | "ROUTE_RED_BIN" | "JUMP_TO_STEP"
    }
  ]
}
Return ONLY strict JSON.`;

    const completion = await client.chat.completions.create(
      {
        model: "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: promptText },
        ],
        max_tokens: 1200,
      },
      { timeout: 10000 }
    );

    const rawText = completion.choices[0]?.message?.content;
    const parsed = safeParseJson<Partial<SopDefinition>>(rawText, {});
    const normalized = normalizeGeneratedSop(parsed, promptText);
    return NextResponse.json({
      ...normalized,
      _trace: buildAiTrace({
        route: "/api/generate-sop",
        model: "gpt-4o-mini",
        startedAt,
        promptTokens: completion.usage?.prompt_tokens,
        completionTokens: completion.usage?.completion_tokens,
        guardStatus: "PASSED",
        summary: normalized.name,
      }),
    });
  } catch {
    return NextResponse.json({
      ...normalizeGeneratedSop({}, promptText || "Custom Standard"),
      fallback: true,
      _trace: buildAiTrace({
        route: "/api/generate-sop",
        model: "offline-fallback",
        startedAt,
        guardStatus: "FALLBACK",
        summary: "Timeout fallback",
      }),
    });
  }
}
