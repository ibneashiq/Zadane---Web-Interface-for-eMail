import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import pLimit from "p-limit";
import { assessmentSubmissionSchema, roofTypeNeedsDetails } from "@/lib/schema";
import {
  fetchObjectBuffer,
  getMissingStorageEnvVars,
  isAllowedPublicImageUrl,
  isStorageConfigured,
  recordSavedClient,
  saveReportManifest,
} from "@/lib/storage";
import {
  type EmailAttachment,
  getAttachmentLimitBytes,
  getMissingEmailEnvVars,
  isEmailConfigured,
  resolveRecipients,
  sendAssessmentEmail,
} from "@/lib/email";
import type { ReportManifest, SubmitReportResponse } from "@/types/assessment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function resolveAppBaseUrl(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");

  const origin = request.headers.get("origin");
  if (origin) return origin.replace(/\/+$/, "");

  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") || "https";
  if (host) return `${proto}://${host}`;

  return "";
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = assessmentSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Please check the form fields and try again.",
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const data = parsed.data;

  // Reject silent spam bots that fill the hidden honeypot field
  if (data.website && data.website.length > 0) {
    return NextResponse.json({ error: "Submission rejected." }, { status: 400 });
  }

  // Ensure email service is configured
  if (!isEmailConfigured()) {
    const missing = getMissingEmailEnvVars();
    return NextResponse.json(
      {
        error: `Email delivery is not configured on this server. Missing: ${missing.join(", ")}.`,
        code: "EMAIL_NOT_CONFIGURED",
        missing,
      },
      { status: 503 },
    );
  }

  const recipients = resolveRecipients(data.recipientEmail);
  if (recipients.length === 0) {
    return NextResponse.json(
      {
        error:
          "No recipient email is configured. Enter a recipient email address or set REPORT_RECIPIENT_EMAIL in environment variables.",
      },
      { status: 400 },
    );
  }

  // Validate uploaded images against configured cloud storage origin (prevents SSRF / spoofed URLs)
  if (data.images.length > 0) {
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

    const invalidImage = data.images.find((img) => !isAllowedPublicImageUrl(img.url, img.key));
    if (invalidImage) {
      return NextResponse.json(
        {
          error: `Image "${invalidImage.filename}" does not belong to the configured storage bucket.`,
        },
        { status: 400 },
      );
    }
  }

  const reportId = randomUUID();
  const submittedAt = new Date().toISOString();
  const totalSizeBytes = data.images.reduce((sum, img) => sum + img.size, 0);
  const attachmentLimitBytes = getAttachmentLimitBytes();
  const shouldAttach = data.images.length > 0 && totalSizeBytes <= attachmentLimitBytes;
  const deliveryMode: "attachments" | "gallery" = shouldAttach ? "attachments" : "gallery";

  const roofDetails = roofTypeNeedsDetails(data.roofType) ? data.roofTypeDetails : "";
  const staircaseProtection =
    Number.parseInt(data.totalStaircases, 10) === 0 && !data.staircaseProtection
      ? "Not applicable"
      : data.staircaseProtection;

  const manifest: ReportManifest = {
    reportId,
    submittedAt,
    client: data.client,
    address: data.address,
    propertyType: data.propertyType,
    roofType: data.roofType,
    roofTypeDetails: roofDetails,
    layout: data.layout,
    finalFireExitCount: data.finalFireExitCount,
    finalFireExitComments: data.finalFireExitComments,
    totalStaircases: data.totalStaircases,
    internalStaircases: data.internalStaircases,
    externalStaircases: data.externalStaircases,
    staircaseProtection,
    staircaseComments: data.staircaseComments,
    present: data.present,
    notPresentOrNeedsFixing: data.notPresentOrNeedsFixing,
    notes: data.notes,
    recipientEmail: recipients.join(", "),
    totalImages: data.images.length,
    totalSizeBytes,
    deliveryMode,
    images: data.images,
  };

  // Persist lightweight report manifest for the hosted /gallery/[reportId] page
  let galleryUrl: string | null = null;
  if (data.images.length > 0 && isStorageConfigured()) {
    try {
      await saveReportManifest(manifest);
      const baseUrl = resolveAppBaseUrl(request);
      if (baseUrl) {
        galleryUrl = `${baseUrl}/gallery/${reportId}`;
      }
    } catch (error) {
      console.error("[api/submit] Failed to save report manifest for gallery:", error);
    }
  }

  // Smart Attachment Strategy: attach compressed files directly only when total size <= 15 MB
  const attachments: EmailAttachment[] = [];
  if (shouldAttach) {
    const limit = pLimit(4);
    const fetched = await Promise.all(
      data.images.map((img, index) =>
        limit(async () => {
          try {
            const buffer = await fetchObjectBuffer(img.key);
            if (!buffer) return null;
            return {
              filename: `${String(index + 1).padStart(2, "0")}-${img.filename}`,
              content: buffer,
              contentType: img.contentType,
            } satisfies EmailAttachment;
          } catch (error) {
            console.warn(`[api/submit] Could not fetch ${img.key} for attachment:`, error);
            return null;
          }
        }),
      ),
    );

    let runningBytes = 0;
    for (const item of fetched) {
      if (!item) continue;
      if (runningBytes + item.content.byteLength > attachmentLimitBytes) break;
      runningBytes += item.content.byteLength;
      attachments.push(item);
    }
  }

  try {
    const emailResult = await sendAssessmentEmail({
      to: recipients,
      manifest,
      galleryUrl,
      attachments,
    });

    // Save client name into shared contacts book (best-effort; never blocks report success)
    if (isStorageConfigured()) {
      try {
        await recordSavedClient(data.client);
      } catch (error) {
        console.warn("[api/submit] Could not update saved clients list:", error);
      }
    }

    const responsePayload: SubmitReportResponse = {
      ok: true,
      reportId,
      submittedAt,
      emailId: emailResult.id,
      deliveryMode,
      attachedCount: attachments.length,
      totalImages: manifest.totalImages,
      totalSizeBytes: manifest.totalSizeBytes,
      galleryUrl,
    };

    return NextResponse.json(responsePayload, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to dispatch assessment email.";
    console.error("[api/submit] Email dispatch error:", error);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
