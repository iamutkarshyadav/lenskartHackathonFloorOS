import { NextRequest, NextResponse } from "next/server";
import { SopDefinition } from "@/types/workflow";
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
      sops: [],
    });
  }

  try {
    const items = await queryByPartition<
      SopDefinition & { PK?: string; SK?: string }
    >("SOP");
    const sops = items.map(({ PK: _pk, SK: _sk, ...rest }) => {
      void _pk;
      void _sk;
      return rest as SopDefinition;
    });
    return NextResponse.json({ storage: "dynamodb", sops });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to query SOPs from DynamoDB";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["ADMIN"]);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as { sop?: SopDefinition };
    if (!body.sop || !body.sop.id) {
      return NextResponse.json(
        { error: "Missing sop payload" },
        { status: 400 }
      );
    }

    if (!isDynamoConfigured()) {
      return NextResponse.json({
        ok: true,
        storage: "local_fallback",
      });
    }

    await putTableItem("SOP", `SOP#${body.sop.id}`, {
      ...body.sop,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({ ok: true, storage: "dynamodb" });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to upsert SOP to DynamoDB";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
