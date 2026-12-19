import { NextRequest, NextResponse } from "next/server";
import { StationEvent, TrackedOrderRecord } from "@/types/workflow";
import { requireRole } from "@/lib/auth";
import {
  isDynamoConfigured,
  putTableItem,
  queryByPartition,
} from "@/lib/dynamodb";

export async function GET(req: NextRequest) {
  const auth = await requireRole(req);
  if (auth.error) return auth.error;

  if (!isDynamoConfigured()) {
    return NextResponse.json({
      storage: "local_fallback",
      events: [],
    });
  }

  try {
    const items = await queryByPartition<
      StationEvent & { PK?: string; SK?: string }
    >("EVENT", {
      scanIndexForward: false,
      limit: 150,
    });
    const events = items.map(({ PK: _pk, SK: _sk, ...rest }) => {
      void _pk;
      void _sk;
      return rest as StationEvent;
    });
    return NextResponse.json({ storage: "dynamodb", events });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to query events from DynamoDB";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["ADMIN", "SUPERVISOR", "FLOOR_STAFF"]);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      event?: StationEvent;
      orderRecord?: TrackedOrderRecord;
    };

    if (!isDynamoConfigured()) {
      return NextResponse.json({
        ok: true,
        storage: "local_fallback",
      });
    }

    if (body.event) {
      await putTableItem(
        "EVENT",
        `${body.event.timestamp}#${body.event.id}`,
        body.event as unknown as Record<string, unknown>
      );
    }

    if (body.orderRecord) {
      await putTableItem(
        "ORDER",
        `ORD#${body.orderRecord.order.orderId}`,
        body.orderRecord as unknown as Record<string, unknown>
      );
    }

    return NextResponse.json({ ok: true, storage: "dynamodb" });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to write to DynamoDB";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
