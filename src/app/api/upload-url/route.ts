import { NextResponse } from "next/server";
import { uploadUrlRequestSchema } from "@/lib/schema";
import {
  createPresignedUploadUrl,
  getMissingStorageEnvVars,
  isStorageConfigured,
} from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isStorageConfigured()) {
    const missing = getMissingStorageEnvVars();
    return NextResponse.json(
      {
        error: `Cloud storage is not configured on this server. Missing: ${missing.join(", ")}.`,
        code: "STORAGE_NOT_CONFIGURED",
        missing,
      },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = uploadUrlRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid upload request.",
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  try {
    const result = await createPresignedUploadUrl({
      contentType: parsed.data.contentType,
      size: parsed.data.size,
    });
    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[api/upload-url] Failed to generate presigned URL:", error);
    return NextResponse.json(
      {
        error: "Could not initialize photo upload URL. Please check storage credentials and try again.",
      },
      { status: 500 },
    );
  }
}
