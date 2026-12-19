import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";

export async function POST(req: NextRequest) {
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

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY is not configured in .env.local. Use Shift+P or Shift+F fail-safe.",
        },
        { status: 500 }
      );
    }

    const base64Data = body.imageBase64.includes(",")
      ? body.imageBase64.split(",")[1]
      : body.imageBase64;

    const ai = new GoogleGenAI({ apiKey });

    const prompt = body.customPrompt?.trim()
      ? `${body.customPrompt.trim()}\nOrder: ${body.orderId ?? "UNKNOWN"} (${body.frameType ?? "Eyeglasses"}).\nReturn strict JSON matching the schema.`
      : `You are an automated optical quality control vision system at a Lenskart eyewear assembly station.
Inspect this frame image for Order ${body.orderId ?? "UNKNOWN"} (${body.frameType ?? "Eyeglasses"}).
Check for:
1. Lens seating inside the rim/bevel (no gaps or popped edges).
2. Frame and temple alignment (symmetry, hinge closure).
3. Visible surface defects (deep scratches, chips, smudges obscuring inspection).

Return strict JSON matching the schema.`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: "image/jpeg",
                data: base64Data,
              },
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            passed: { type: Type.BOOLEAN },
            confidence: { type: Type.NUMBER },
            detectedIssues: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            nextInstruction: { type: Type.STRING },
          },
          required: [
            "passed",
            "confidence",
            "detectedIssues",
            "nextInstruction",
          ],
        },
      },
    });

    const rawText = response.text;
    if (!rawText) {
      throw new Error("Empty response from Gemini Vision API");
    }

    const parsed = JSON.parse(rawText);
    return NextResponse.json(parsed);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Vision QC verification failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
