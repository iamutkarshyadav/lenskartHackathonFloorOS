import { NextResponse } from "next/server";
import {
  getDynamoRegion,
  getDynamoTableName,
  isDynamoConfigured,
} from "@/lib/dynamodb";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    storage: isDynamoConfigured() ? "dynamodb" : "local_fallback",
    region: getDynamoRegion(),
    table: getDynamoTableName(),
  });
}
