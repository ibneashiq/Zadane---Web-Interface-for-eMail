import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
import { getMimeExtension } from "./format";
import { mergeClientLists, removeClientName, upsertClientName } from "./clients";
import type { ReportManifest } from "@/types/assessment";

export interface StorageConfig {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string;
  presignExpiresSeconds: number;
  forcePathStyle: boolean;
}

const REQUIRED_STORAGE_ENV_KEYS = [
  "S3_BUCKET_NAME",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "S3_PUBLIC_BASE_URL",
] as const;

export function getMissingStorageEnvVars(): string[] {
  return REQUIRED_STORAGE_ENV_KEYS.filter((key) => !process.env[key]?.trim());
}

export function isStorageConfigured(): boolean {
  return getMissingStorageEnvVars().length === 0;
}

export function getStorageConfig(): StorageConfig {
  const missing = getMissingStorageEnvVars();
  if (missing.length > 0) {
    throw new Error(
      `Cloud storage is not configured. Missing environment variables: ${missing.join(", ")}`,
    );
  }

  const endpoint = process.env.S3_ENDPOINT?.trim() || undefined;
  const region = process.env.S3_REGION?.trim() || (endpoint ? "auto" : "us-east-1");
  const publicBaseUrl = process.env.S3_PUBLIC_BASE_URL!.trim().replace(/\/+$/, "");
  const parsedExpiry = Number.parseInt(process.env.S3_PRESIGN_EXPIRES_SECONDS ?? "900", 10);
  const presignExpiresSeconds =
    Number.isFinite(parsedExpiry) && parsedExpiry >= 60 && parsedExpiry <= 3600
      ? parsedExpiry
      : 900;

  return {
    endpoint,
    region,
    bucket: process.env.S3_BUCKET_NAME!.trim(),
    accessKeyId: process.env.S3_ACCESS_KEY_ID!.trim(),
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!.trim(),
    publicBaseUrl,
    presignExpiresSeconds,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
  };
}

let cachedClient: S3Client | null = null;
let cachedConfigKey = "";

function getS3Client(config: StorageConfig): S3Client {
  const key = [
    config.endpoint ?? "",
    config.region,
    config.accessKeyId,
    config.forcePathStyle ? "1" : "0",
  ].join("|");

  if (cachedClient && cachedConfigKey === key) {
    return cachedClient;
  }

  cachedClient = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
  cachedConfigKey = key;
  return cachedClient;
}

export function buildImageObjectKey(contentType: string): string {
  const datePrefix = new Date().toISOString().slice(0, 10);
  const ext = getMimeExtension(contentType);
  return `assessments/${datePrefix}/${randomUUID()}.${ext}`;
}

export function buildPublicImageUrl(key: string): string {
  const config = getStorageConfig();
  return `${config.publicBaseUrl}/${key}`;
}

export function isAllowedPublicImageUrl(url: string, key: string): boolean {
  if (!isStorageConfigured()) return false;
  try {
    const config = getStorageConfig();
    const expected = `${config.publicBaseUrl}/${key}`;
    return url === expected;
  } catch {
    return false;
  }
}

export async function createPresignedUploadUrl(params: {
  contentType: string;
  size: number;
}): Promise<{
  uploadUrl: string;
  publicUrl: string;
  key: string;
  contentType: string;
  expiresIn: number;
}> {
  const config = getStorageConfig();
  const client = getS3Client(config);
  const key = buildImageObjectKey(params.contentType);

  const command = new PutObjectCommand({
    Bucket: config.bucket,
    Key: key,
    ContentType: params.contentType,
    ContentLength: params.size,
    CacheControl: "public, max-age=31536000, immutable",
  });

  const uploadUrl = await getSignedUrl(client, command, {
    expiresIn: config.presignExpiresSeconds,
  });

  return {
    uploadUrl,
    publicUrl: `${config.publicBaseUrl}/${key}`,
    key,
    contentType: params.contentType,
    expiresIn: config.presignExpiresSeconds,
  };
}

export async function fetchObjectBuffer(key: string): Promise<Buffer | null> {
  const config = getStorageConfig();
  const client = getS3Client(config);
  const response = await client.send(
    new GetObjectCommand({
      Bucket: config.bucket,
      Key: key,
    }),
  );

  if (!response.Body) return null;
  const bytes = await response.Body.transformToByteArray();
  return Buffer.from(bytes);
}

export function buildManifestKey(reportId: string): string {
  return `reports/${reportId}/manifest.json`;
}

export async function saveReportManifest(manifest: ReportManifest): Promise<string> {
  const config = getStorageConfig();
  const client = getS3Client(config);
  const key = buildManifestKey(manifest.reportId);

  await client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      ContentType: "application/json; charset=utf-8",
      Body: JSON.stringify(manifest, null, 2),
      CacheControl: "private, max-age=300",
    }),
  );

  return key;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function loadReportManifest(reportId: string): Promise<ReportManifest | null> {
  if (!UUID_REGEX.test(reportId)) return null;
  if (!isStorageConfigured()) return null;

  try {
    const buffer = await fetchObjectBuffer(buildManifestKey(reportId));
    if (!buffer) return null;
    const parsed = JSON.parse(buffer.toString("utf-8")) as ReportManifest;
    if (!parsed || parsed.reportId !== reportId || !Array.isArray(parsed.images)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const CLIENTS_INDEX_KEY = "contacts/clients.json";

export async function loadSavedClients(): Promise<string[]> {
  if (!isStorageConfigured()) return [];

  try {
    const buffer = await fetchObjectBuffer(CLIENTS_INDEX_KEY);
    if (!buffer) return [];
    const parsed = JSON.parse(buffer.toString("utf-8")) as { clients?: unknown };
    if (!parsed || !Array.isArray(parsed.clients)) return [];
    return mergeClientLists(
      parsed.clients.filter((item): item is string => typeof item === "string"),
      [],
    );
  } catch {
    return [];
  }
}

async function writeSavedClients(clients: string[]): Promise<string[]> {
  const config = getStorageConfig();
  const client = getS3Client(config);
  const cleaned = mergeClientLists(clients, []);

  await client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: CLIENTS_INDEX_KEY,
      ContentType: "application/json; charset=utf-8",
      Body: JSON.stringify({ clients: cleaned, updatedAt: new Date().toISOString() }, null, 2),
      CacheControl: "no-store",
    }),
  );

  return cleaned;
}

export async function recordSavedClient(name: string): Promise<string[]> {
  if (!isStorageConfigured()) return [];
  const existing = await loadSavedClients();
  const next = upsertClientName(existing, name);
  return writeSavedClients(next);
}

export async function deleteSavedClient(name: string): Promise<string[]> {
  if (!isStorageConfigured()) return [];
  const existing = await loadSavedClients();
  const next = removeClientName(existing, name);
  return writeSavedClients(next);
}
