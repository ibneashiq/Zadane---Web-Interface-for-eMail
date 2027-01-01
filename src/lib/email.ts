import { Resend } from "resend";
import {
  escapeHtml,
  formatReportTimestamp,
  parseRecipientEmails,
  safeUrl,
} from "./format";
import type { AssessmentReport } from "@/types/assessment";

export function getMissingEmailEnvVars(): string[] {
  const missing: string[] = [];
  if (!process.env.RESEND_API_KEY?.trim()) missing.push("RESEND_API_KEY");
  if (!process.env.RESEND_FROM_EMAIL?.trim()) missing.push("RESEND_FROM_EMAIL");
  return missing;
}

export function isEmailConfigured(): boolean {
  return getMissingEmailEnvVars().length === 0;
}

/**
 * Resolves email recipients in priority order:
 * 1. Optional override entered in the form UI
 * 2. RECIPIENT_EMAIL (primary Phase 1 POC env var)
 * 3. REPORT_RECIPIENT_EMAIL (legacy fallback for existing deployments)
 */
export function resolveRecipients(overrideEmail?: string): string[] {
  const fromForm = overrideEmail ? parseRecipientEmails(overrideEmail) : [];
  if (fromForm.length > 0) return fromForm;

  const configured =
    process.env.RECIPIENT_EMAIL?.trim() ||
    process.env.REPORT_RECIPIENT_EMAIL?.trim() ||
    "";
  return configured ? parseRecipientEmails(configured) : [];
}

function formatMultilineHtml(text: string): string {
  const cleaned = text.trim();
  if (!cleaned) return `<span style="color:#71717a;">None provided</span>`;
  return escapeHtml(cleaned).replace(/\r?\n/g, "<br>");
}

export function buildReportEmailHtml(report: AssessmentReport): string {
  const formattedDate = formatReportTimestamp(report.submittedAt);
  const cleanedDriveUrl = report.driveFolderUrl?.trim() || "";
  const safeDriveHref = cleanedDriveUrl ? safeUrl(cleanedDriveUrl) : "";
  const hasDriveLink = safeDriveHref !== "" && safeDriveHref !== "#";

  const row = (label: string, valueHtml: string) => `
    <tr>
      <th align="left" valign="top" width="32%" style="padding:12px 14px;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#9ca3af;border-bottom:1px solid #2a2a32;background-color:#1c1c23;">
        ${escapeHtml(label)}
      </th>
      <td valign="top" style="padding:12px 14px;font-size:14px;line-height:1.5;color:#f4f4f5;border-bottom:1px solid #2a2a32;">
        ${valueHtml}
      </td>
    </tr>
  `;

  const photosSectionHtml = hasDriveLink
    ? `
      <p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#d4d4d8;">
        Site photographs for this client are stored in their dedicated Google Drive folder:
      </p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px;">
        <tr>
          <td style="border-radius:8px;background-color:#f4f4f5;">
            <a href="${escapeHtml(safeDriveHref)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;font-weight:600;color:#0f0f12;text-decoration:none;">
              Open Client Google Drive Folder
            </a>
          </td>
        </tr>
      </table>
      <p style="margin:8px 0 0;font-size:12px;word-break:break-all;">
        <a href="${escapeHtml(safeDriveHref)}" target="_blank" rel="noopener noreferrer" style="color:#93c5fd;text-decoration:underline;">${escapeHtml(safeDriveHref)}</a>
      </p>
    `
    : `
      <div style="padding:14px 16px;border-radius:8px;border:1px dashed #3c3c48;background-color:#141418;font-size:13px;line-height:1.5;color:#9ca3af;">
        Google Drive photo uploads are scheduled for Phase 2. Once enabled, this client's Google Drive folder link will appear here automatically.
      </div>
    `;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="dark">
  <title>Fire Risk Assessment Report</title>
</head>
<body style="margin:0;padding:0;background-color:#0f0f12;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f4f5;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0f0f12;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;background-color:#18181d;border:1px solid #32323c;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:28px 24px 20px;border-bottom:1px solid #2a2a32;">
              <div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.08em;color:#9ca3af;margin-bottom:6px;">
                Automated Inspection Report
              </div>
              <h1 style="margin:0;font-size:24px;line-height:1.25;font-weight:700;color:#ffffff;">
                Fire Risk Assessment
              </h1>
              <p style="margin:8px 0 0;font-size:13px;color:#9ca3af;">
                Submitted ${escapeHtml(formattedDate)} · Ref <span style="color:#d4d4d8;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(report.reportId.slice(0, 8).toUpperCase())}</span>
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding:20px 24px 8px;">
              <h2 style="margin:0 0 12px;font-size:16px;font-weight:600;color:#ffffff;">Project Information</h2>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #2a2a32;border-radius:8px;border-collapse:separate;border-spacing:0;overflow:hidden;">
                ${row("Client", escapeHtml(report.client))}
                ${row("Address", formatMultilineHtml(report.address))}
                ${row("Property Type", escapeHtml(report.propertyType))}
                ${row(
                  "Roof Type",
                  report.roofTypeDetails?.trim()
                    ? `${escapeHtml(report.roofType)}<div style="margin-top:4px;font-size:13px;color:#d4d4d8;">${formatMultilineHtml(report.roofTypeDetails)}</div>`
                    : escapeHtml(report.roofType || "Not specified"),
                )}
                ${row("Layout", formatMultilineHtml(report.layout))}
                ${row("Present", formatMultilineHtml(report.present))}
                ${row("Not Present / Needs Fixing", formatMultilineHtml(report.notPresentOrNeedsFixing))}
                ${row("Notes", formatMultilineHtml(report.notes))}
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:16px 24px 8px;">
              <h2 style="margin:0 0 12px;font-size:16px;font-weight:600;color:#ffffff;">Final Fire Exit Points</h2>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #2a2a32;border-radius:8px;border-collapse:separate;border-spacing:0;overflow:hidden;">
                ${row("Number of Final Fire Exits", escapeHtml(report.finalFireExitCount || "Not specified"))}
                ${row("Comments", formatMultilineHtml(report.finalFireExitComments || ""))}
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:16px 24px 8px;">
              <h2 style="margin:0 0 12px;font-size:16px;font-weight:600;color:#ffffff;">Number of Staircases</h2>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #2a2a32;border-radius:8px;border-collapse:separate;border-spacing:0;overflow:hidden;">
                ${row("Total Staircases", escapeHtml(report.totalStaircases || "Not specified"))}
                ${row("Internal Staircases", escapeHtml(report.internalStaircases || "Not specified"))}
                ${row("External Staircases", escapeHtml(report.externalStaircases || "Not specified"))}
                ${row("Protection Status", escapeHtml(report.staircaseProtection || "Not applicable"))}
                ${row("Comments & Observations", formatMultilineHtml(report.staircaseComments || ""))}
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:20px 24px 28px;">
              <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#ffffff;">Photos &amp; Google Drive Folder</h2>
              ${photosSectionHtml}
            </td>
          </tr>

          <tr>
            <td style="padding:16px 24px;border-top:1px solid #2a2a32;background-color:#141418;font-size:12px;color:#71717a;">
              Report ID: ${escapeHtml(report.reportId)} · Delivered by Fire Risk Assessment Web Interface
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildReportEmailText(report: AssessmentReport): string {
  const cleanedDriveUrl = report.driveFolderUrl?.trim() || "";
  const safeDriveHref = cleanedDriveUrl ? safeUrl(cleanedDriveUrl) : "";
  const hasDriveLink = safeDriveHref !== "" && safeDriveHref !== "#";

  const lines = [
    "FIRE RISK ASSESSMENT REPORT",
    "===========================",
    `Report ID: ${report.reportId}`,
    `Submitted: ${formatReportTimestamp(report.submittedAt)}`,
    "",
    `Client: ${report.client}`,
    `Address: ${report.address}`,
    `Property Type: ${report.propertyType}`,
    `Roof Type: ${report.roofType}${report.roofTypeDetails?.trim() ? ` — ${report.roofTypeDetails.trim()}` : ""}`,
    "",
    "Layout:",
    report.layout,
    "",
    "Final Fire Exit Points:",
    `  Number of Final Fire Exits: ${report.finalFireExitCount}`,
    `  Comments: ${report.finalFireExitComments || "None provided"}`,
    "",
    "Number of Staircases:",
    `  Total Staircases: ${report.totalStaircases}`,
    `  Internal Staircases: ${report.internalStaircases}`,
    `  External Staircases: ${report.externalStaircases}`,
    `  Protection Status: ${report.staircaseProtection || "Not applicable"}`,
    `  Comments & Observations: ${report.staircaseComments || "None provided"}`,
    "",
    "Present:",
    report.present,
    "",
    "Not Present / Needs Fixing:",
    report.notPresentOrNeedsFixing,
    "",
    "Notes:",
    report.notes || "None provided",
    "",
    "Photos & Google Drive Folder:",
    hasDriveLink
      ? safeDriveHref
      : "Google Drive photo uploads are scheduled for Phase 2.",
  ];

  return lines.join("\n");
}

export async function sendAssessmentEmail(params: {
  to: string[];
  report: AssessmentReport;
}): Promise<{ id: string }> {
  const missing = getMissingEmailEnvVars();
  if (missing.length > 0) {
    throw new Error(
      `Email delivery is not configured. Missing environment variables: ${missing.join(", ")}`,
    );
  }

  if (params.to.length === 0) {
    throw new Error(
      "No recipient email configured. Enter a recipient email or set RECIPIENT_EMAIL.",
    );
  }

  const resend = new Resend(process.env.RESEND_API_KEY!.trim());
  const subject = `Fire Risk Assessment: ${params.report.client}`;
  const html = buildReportEmailHtml(params.report);
  const text = buildReportEmailText(params.report);

  const result = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL!.trim(),
    to: params.to,
    subject,
    html,
    text,
  });

  if (result.error) {
    throw new Error(result.error.message || "Resend failed to send the email.");
  }

  return { id: result.data?.id ?? "sent" };
}
