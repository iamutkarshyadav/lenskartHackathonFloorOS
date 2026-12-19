import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { ExceptionResolution } from "@/types/workflow";

function buildOfflineFallback(
  issueDescription: string,
  frameModel?: string
): ExceptionResolution {
  const lower = issueDescription.toLowerCase();
  const isCritical =
    lower.includes("crack") ||
    lower.includes("chip") ||
    lower.includes("wrong") ||
    lower.includes("broken");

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

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        buildOfflineFallback(issueDescription, body.frameModel)
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    const prompt = `You are Lenskart FloorOS, an industrial optical assembly and retail store exception solver.
Context:
- Order ID: ${body.orderId ?? "N/A"}
- Mode: ${body.mode ?? "factory"} (Role: ${body.role ?? "technician"})
- Frame Model: ${body.frameModel ?? "Eyeglasses"}
- Current Step: ${body.currentStepTitle ?? "Assembly"}
- Rx Data: ${JSON.stringify(body.rx ?? {})}
- Staff Reported Issue: "${issueDescription}"

Provide a concise, deterministic, physical recovery plan in strict JSON. Keep steps actionable (2-3 short steps). Set routeToRedBin=true only if the frame/lens is physically damaged, wrong Rx, or unsafe to continue.`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            severity: {
              type: Type.STRING,
              enum: ["LOW", "HIGH", "STOP_LINE"],
            },
            actionTitle: { type: Type.STRING },
            steps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            routeToRedBin: { type: Type.BOOLEAN },
            supervisorNote: { type: Type.STRING },
          },
          required: [
            "severity",
            "actionTitle",
            "steps",
            "routeToRedBin",
            "supervisorNote",
          ],
        },
      },
    });

    const raw = response.text;
    if (!raw) {
      return NextResponse.json(
        buildOfflineFallback(issueDescription, body.frameModel)
      );
    }

    const parsed = JSON.parse(raw) as ExceptionResolution;
    return NextResponse.json(parsed);
  } catch {
    return NextResponse.json(
      buildOfflineFallback(
        body.issueDescription ?? "Unplanned floor exception",
        body.frameModel
      )
    );
  }
}
