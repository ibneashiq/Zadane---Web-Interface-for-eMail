import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { assessmentSubmissionSchema, roofTypeNeedsDetails } from "@/lib/schema";
import {
  getMissingEmailEnvVars,
  isEmailConfigured,
  resolveRecipients,
  sendAssessmentEmail,
} from "@/lib/email";
import type { AssessmentReport, SubmitReportResponse } from "@/types/assessment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
          "No recipient email is configured. Enter a recipient email address or set RECIPIENT_EMAIL in environment variables.",
      },
      { status: 400 },
    );
  }

  const reportId = randomUUID();
  const submittedAt = new Date().toISOString();
  const roofTypeDetails = roofTypeNeedsDetails(data.roofType) ? data.roofTypeDetails : "";
  const staircaseProtection =
    Number.parseInt(data.totalStaircases, 10) === 0 && !data.staircaseProtection
      ? "Not applicable"
      : data.staircaseProtection;

  // TODO (Phase 2): Create/locate the per-client Google Drive folder here,
  // upload submitted images to it, and assign the resulting URL to `driveFolderUrl`.
  const driveFolderUrl = data.driveFolderUrl?.trim() || "";

  const report: AssessmentReport = {
    reportId,
    submittedAt,
    client: data.client,
    address: data.address,
    propertyType: data.propertyType,
    roofType: data.roofType,
    roofTypeDetails,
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
    driveFolderUrl: driveFolderUrl || undefined,
  };

  try {
    const emailResult = await sendAssessmentEmail({
      to: recipients,
      report,
    });

    const responsePayload: SubmitReportResponse = {
      ok: true,
      reportId,
      submittedAt,
      emailId: emailResult.id,
      recipients,
      driveFolderUrl: driveFolderUrl || null,
    };

    return NextResponse.json(responsePayload, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to dispatch assessment email.";
    console.error("[api/submit] Email dispatch error:", error);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
