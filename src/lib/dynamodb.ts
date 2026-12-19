import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";

export function getDynamoRegion(): string {
  return process.env.APP_AWS_REGION || "ap-south-1";
}

export function getDynamoTableName(): string {
  return process.env.DYNAMODB_TABLE_NAME || "LenskartFloorOS";
}

export function isDynamoConfigured(): boolean {
  return Boolean(
    process.env.APP_AWS_ACCESS_KEY_ID && process.env.APP_AWS_SECRET_ACCESS_KEY
  );
}

let docClient: DynamoDBDocumentClient | null = null;

export function getDynamoDocClient(): DynamoDBDocumentClient | null {
  if (!isDynamoConfigured()) return null;
  if (!docClient) {
    const baseClient = new DynamoDBClient({
      region: getDynamoRegion(),
      credentials: {
        accessKeyId: process.env.APP_AWS_ACCESS_KEY_ID!,
        secretAccessKey: process.env.APP_AWS_SECRET_ACCESS_KEY!,
      },
    });
    docClient = DynamoDBDocumentClient.from(baseClient, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }
  return docClient;
}

export async function putTableItem(
  pk: string,
  sk: string,
  data: Record<string, unknown>
): Promise<boolean> {
  const client = getDynamoDocClient();
  if (!client) return false;
  await client.send(
    new PutCommand({
      TableName: getDynamoTableName(),
      Item: {
        PK: pk,
        SK: sk,
        ...data,
      },
    })
  );
  return true;
}

export async function queryByPartition<T>(
  pk: string,
  options?: { scanIndexForward?: boolean; limit?: number }
): Promise<T[]> {
  const client = getDynamoDocClient();
  if (!client) return [];
  const res = await client.send(
    new QueryCommand({
      TableName: getDynamoTableName(),
      KeyConditionExpression: "PK = :pk",
      ExpressionAttributeValues: { ":pk": pk },
      ScanIndexForward: options?.scanIndexForward ?? true,
      Limit: options?.limit,
    })
  );
  return (res.Items ?? []) as T[];
}
