import OpenAI from "openai";
import { stripJsonFences } from "@/lib/json";

export function getOpenAIClient(): OpenAI | null {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  return new OpenAI({ apiKey });
}

export function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(stripJsonFences(raw)) as T;
  } catch {
    return fallback;
  }
}

export { stripJsonFences };
