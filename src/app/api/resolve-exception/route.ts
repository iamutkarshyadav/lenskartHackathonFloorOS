import { NextRequest, NextResponse } from "next/server";
import { ExceptionResolution } from "@/types/workflow";
import { getOpenAIClient, safeParseJson } from "@/lib/openai";
import { buildAiTrace } from "@/lib/aiTrace";

function buildOfflineFallback(
  issueDescription: string,
  frameModel?: string
): ExceptionResolution {
  const lower = issueDescription.toLowerCase();
  const isCritical =
    lower.includes("crack") ||
    lower.includes("chip") ||
    lower.includes("wrong") ||
    lower.includes("broken") ||
    lower.includes("toot") ||
    lower.includes("scratch") ||
    lower.includes("galat");

  if (isCritical) {
    return {
      severity: "STOP_LINE",
      actionTitle: "ISOLATE UNIT & INSPECT INTEGRITY",
      steps: [
        `Halt assembly on ${frameModel ?? "frame"} immediately to prevent lens stress fracture.`,
        "Verify Rx packet against tray slip and inspect rim bevel under bench magnifier.",
        "Route tray to Quarantine Red Bin and notify line supervisor.",
      ],
      routeToRedBin: true,
      supervisorNote: `Offline SOP fallback triggered for critical issue: "${issueDescription}"`,
      offlineFallback: true,
    };
  }

  return {
    severity: "HIGH",
    actionTitle: "CONTROLLED BENCH RECOVERY PROCEDURE",
    steps: [
      `Stabilize ${frameModel ?? "frame"} on padded optical block before applying tool force.`,
      "Clean contact surface with isopropyl wipe and re-verify alignment tolerance (±0.1mm).",
      "If resistance persists after 10s, escalate to Quarantine Red Bin.",
    ],
    routeToRedBin: false,
    supervisorNote: `Offline SOP fallback applied for: "${issueDescription}"`,
    offlineFallback: true,
  };
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  let body: {
    orderId?: string;
    mode?: string;
    role?: string;
    frameModel?: string;
    rx?: unknown;
    currentStepTitle?: string;
    issueDescription?: string;
  } = {};

  try {
    body = await req.json();
    const issueDescription = (body.issueDescription ?? "").trim();

    if (!issueDescription) {
      return NextResponse.json(
        { error: "Missing issueDescription" },
        { status: 400 }
      );
    }

    const client = getOpenAIClient();
    if (!client) {
      return NextResponse.json({
        ...buildOfflineFallback(issueDescription, body.frameModel),
        fallback: true,
        _trace: buildAiTrace({
          route: "/api/resolve-exception",
          model: "offline-fallback",
          startedAt,
          guardStatus: "FALLBACK",
          summary: "Offline SOP fallback",
        }),
      });
    }

    const prompt = `You are Lenskart FloorOS, an industrial optical assembly and retail store exception solver.
Context:
- Order ID: ${body.orderId ?? "N/A"}
- Mode: ${body.mode ?? "factory"} (Role: ${body.role ?? "technician"})
- Frame Model: ${body.frameModel ?? "Eyeglasses"}
- Current Step: ${body.currentStepTitle ?? "Assembly"}
- Rx Data: ${JSON.stringify(body.rx ?? {})}
- Staff Reported Issue: "${issueDescription}"

Return ONLY strict JSON with this exact shape:
{
  "severity": "LOW" | "HIGH" | "STOP_LINE",
  "actionTitle": string,
  "steps": string[] (2-3 short actionable physical recovery steps),
  "routeToRedBin": boolean (true only if damaged, wrong Rx, or unsafe),
  "supervisorNote": string
}`;

    const completion = await client.chat.completions.create(
      {
        model: "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
        max_tokens: 350,
      },
      { timeout: 10000 }
    );

    const raw = completion.choices[0]?.message?.content;
    const fallback = buildOfflineFallback(issueDescription, body.frameModel);
    const parsed = safeParseJson<ExceptionResolution>(raw, fallback);
    return NextResponse.json({
      ...parsed,
      _trace: buildAiTrace({
        route: "/api/resolve-exception",
        model: "gpt-4o-mini",
        startedAt,
        promptTokens: completion.usage?.prompt_tokens,
        completionTokens: completion.usage?.completion_tokens,
        guardStatus: "PASSED",
        summary: parsed.actionTitle,
      }),
    });
  } catch {
    return NextResponse.json({
      ...buildOfflineFallback(
        body.issueDescription ?? "Unplanned floor exception",
        body.frameModel
      ),
      fallback: true,
      _trace: buildAiTrace({
        route: "/api/resolve-exception",
        model: "offline-fallback",
        startedAt,
        guardStatus: "FALLBACK",
        summary: "Runtime fallback",
      }),
    });
  }
}
