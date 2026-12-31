import { Resend } from "resend";
import {
  escapeHtml,
  formatBytes,
  formatReportTimestamp,
  parseRecipientEmails,
  safeUrl,
} from "./format";
import type { ReportManifest, UploadedImageRecord } from "@/types/assessment";

const DEFAULT_ATTACHMENT_LIMIT_MB = 15;
const MAX_INLINE_PREVIEWS = 60;

export function getAttachmentLimitBytes(): number {
  const raw = process.env.EMAIL_ATTACHMENT_LIMIT_MB?.trim();
  const parsed = raw ? Number.parseFloat(raw) : DEFAULT_ATTACHMENT_LIMIT_MB;
  const mb = Number.isFinite(parsed) && parsed > 0 && parsed <= 25 ? parsed : DEFAULT_ATTACHMENT_LIMIT_MB;
  return Math.floor(mb * 1024 * 1024);
}

export function getMissingEmailEnvVars(): string[] {
  const missing: string[] = [];
  if (!process.env.RESEND_API_KEY?.trim()) missing.push("RESEND_API_KEY");
  if (!process.env.RESEND_FROM_EMAIL?.trim()) missing.push("RESEND_FROM_EMAIL");
  return missing;
}

export function isEmailConfigured(): boolean {
  return getMissingEmailEnvVars().length === 0;
}

export function resolveRecipients(overrideEmail?: string): string[] {
  const fromForm = overrideEmail ? parseRecipientEmails(overrideEmail) : [];
  if (fromForm.length > 0) return fromForm;

  const fromEnv = process.env.REPORT_RECIPIENT_EMAIL
    ? parseRecipientEmails(process.env.REPORT_RECIPIENT_EMAIL)
    : [];
  return fromEnv;
}

function formatMultilineHtml(text: string): string {
  const cleaned = text.trim();
  if (!cleaned) return `<span style="color:#71717a;">None provided</span>`;
  return escapeHtml(cleaned).replace(/\r?\n/g, "<br>");
}

function renderPhotoGrid(images: UploadedImageRecord[]): string {
  if (images.length === 0) {
    return `<p style="margin:0;color:#9ca3af;font-size:14px;">No site photographs were attached to this assessment.</p>`;
  }

  const visible = images.slice(0, MAX_INLINE_PREVIEWS);
  const remaining = images.length - visible.length;
  const rows: string[] = [];

  for (let i = 0; i < visible.length; i += 2) {
    const pair = visible.slice(i, i + 2);
    const cells = pair
      .map((img, offset) => {
        const index = i + offset + 1;
        const href = escapeHtml(safeUrl(img.url));
        const name = escapeHtml(img.filename);
        const sizeLabel = escapeHtml(formatBytes(img.size));
        return `
          <td width="50%" valign="top" style="padding:6px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#22222a;border:1px solid #32323c;border-radius:8px;overflow:hidden;">
              <tr>
                <td style="padding:0;">
                  <a href="${href}" target="_blank" rel="noopener noreferrer" style="display:block;text-decoration:none;">
                    <img src="${href}" alt="Photo ${index}: ${name}" width="260" style="display:block;width:100%;height:170px;object-fit:cover;border:0;background-color:#18181d;">
                  </a>
                </td>
              </tr>
              <tr>
                <td style="padding:8px 10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
                  <div style="font-size:12px;font-weight:600;color:#f4f4f5;line-height:1.3;word-break:break-word;">#${index} · ${name}</div>
                  <div style="font-size:11px;color:#9ca3af;margin-top:2px;">
                    ${sizeLabel} · <a href="${href}" target="_blank" rel="noopener noreferrer" style="color:#93c5fd;text-decoration:underline;">Open full size</a>
                  </div>
                </td>
              </tr>
            </table>
          </td>
        `;
      })
      .join("");

    const emptyCell = pair.length === 1 ? `<td width="50%" style="padding:6px;"></td>` : "";
    rows.push(`<tr>${cells}${emptyCell}</tr>`);
  }

  const remainingNote =
    remaining > 0
      ? `<p style="margin:12px 6px 0;font-size:13px;color:#d4d4d8;">Showing the first ${visible.length} of ${images.length} photos inline. Open the full photo gallery below to view and download all ${images.length} images.</p>`
      : "";

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
      ${rows.join("")}
    </table>
    ${remainingNote}
  `;
}

export function buildReportEmailHtml(params: {
  manifest: ReportManifest;
  galleryUrl: string | null;
  attachedCount: number;
}): string {
  const { manifest, galleryUrl, attachedCount } = params;
  const formattedDate = formatReportTimestamp(manifest.submittedAt);
  const totalSize = formatBytes(manifest.totalSizeBytes);

  const deliverySummary =
    manifest.totalImages === 0
      ? "No images uploaded"
      : manifest.deliveryMode === "attachments"
        ? `${attachedCount} of ${manifest.totalImages} image${manifest.totalImages === 1 ? "" : "s"} attached directly (${totalSize}) with full-resolution cloud links below.`
        : `Total photo size (${totalSize}) exceeds the email attachment limit. Inline previews are linked directly to full-resolution cloud images — open the Photo Gallery below to view or download all ${manifest.totalImages} photos.`;

  const galleryCta =
    galleryUrl && manifest.totalImages > 0
      ? `
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 6px;">
          <tr>
            <td style="border-radius:8px;background-color:#f4f4f5;">
              <a href="${escapeHtml(safeUrl(galleryUrl))}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;font-weight:600;color:#0f0f12;text-decoration:none;">
                View Full Photo Gallery (${manifest.totalImages} photo${manifest.totalImages === 1 ? "" : "s"})
              </a>
            </td>
          </tr>
        </table>
      `
      : "";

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
                Submitted ${escapeHtml(formattedDate)} · Ref <span style="color:#d4d4d8;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(manifest.reportId.slice(0, 8).toUpperCase())}</span>
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding:20px 24px 8px;">
              <h2 style="margin:0 0 12px;font-size:16px;font-weight:600;color:#ffffff;">Project Information</h2>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #2a2a32;border-radius:8px;border-collapse:separate;border-spacing:0;overflow:hidden;">
                ${row("Client", escapeHtml(manifest.client))}
                ${row("Address", formatMultilineHtml(manifest.address))}
                ${row("Property Type", escapeHtml(manifest.propertyType))}
                ${row(
                  "Roof Type",
                  manifest.roofTypeDetails?.trim()
                    ? `${escapeHtml(manifest.roofType)}<div style="margin-top:4px;font-size:13px;color:#d4d4d8;">${formatMultilineHtml(manifest.roofTypeDetails)}</div>`
                    : escapeHtml(manifest.roofType || "Not specified"),
                )}
                ${row("Layout", formatMultilineHtml(manifest.layout))}
                ${row("Present", formatMultilineHtml(manifest.present))}
                ${row("Not Present / Needs Fixing", formatMultilineHtml(manifest.notPresentOrNeedsFixing))}
                ${row("Notes", formatMultilineHtml(manifest.notes))}
                ${row("Images", `${manifest.totalImages} photo${manifest.totalImages === 1 ? "" : "s"} (${escapeHtml(totalSize)})`)}
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:16px 24px 8px;">
              <h2 style="margin:0 0 12px;font-size:16px;font-weight:600;color:#ffffff;">Final Fire Exit Points</h2>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #2a2a32;border-radius:8px;border-collapse:separate;border-spacing:0;overflow:hidden;">
                ${row("Number of Final Fire Exits", escapeHtml(manifest.finalFireExitCount || "Not specified"))}
                ${row("Comments", formatMultilineHtml(manifest.finalFireExitComments || ""))}
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:16px 24px 8px;">
              <h2 style="margin:0 0 12px;font-size:16px;font-weight:600;color:#ffffff;">Number of Staircases</h2>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #2a2a32;border-radius:8px;border-collapse:separate;border-spacing:0;overflow:hidden;">
                ${row("Total Staircases", escapeHtml(manifest.totalStaircases || "Not specified"))}
                ${row("Internal Staircases", escapeHtml(manifest.internalStaircases || "Not specified"))}
                ${row("External Staircases", escapeHtml(manifest.externalStaircases || "Not specified"))}
                ${row("Protection Status", escapeHtml(manifest.staircaseProtection || "Not applicable"))}
                ${row("Comments & Observations", formatMultilineHtml(manifest.staircaseComments || ""))}
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:20px 24px 28px;">
              <h2 style="margin:0 0 6px;font-size:16px;font-weight:600;color:#ffffff;">Site Photographs</h2>
              <p style="margin:0 0 12px;font-size:13px;line-height:1.45;color:#9ca3af;">
                ${escapeHtml(deliverySummary)}
              </p>
              ${galleryCta}
              <div style="margin-top:12px;">
                ${renderPhotoGrid(manifest.images)}
              </div>
            </td>
          </tr>

          <tr>
            <td style="padding:16px 24px;border-top:1px solid #2a2a32;background-color:#141418;font-size:12px;color:#71717a;">
              Report ID: ${escapeHtml(manifest.reportId)} · Delivered by Fire Risk Assessment Web Interface
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildReportEmailText(params: {
  manifest: ReportManifest;
  galleryUrl: string | null;
}): string {
  const { manifest, galleryUrl } = params;
  const lines = [
    "FIRE RISK ASSESSMENT REPORT",
    "===========================",
    `Report ID: ${manifest.reportId}`,
    `Submitted: ${formatReportTimestamp(manifest.submittedAt)}`,
    "",
    `Client: ${manifest.client}`,
    `Address: ${manifest.address}`,
    `Property Type: ${manifest.propertyType}`,
    `Roof Type: ${manifest.roofType}${manifest.roofTypeDetails?.trim() ? ` — ${manifest.roofTypeDetails.trim()}` : ""}`,
    "",
    "Layout:",
    manifest.layout,
    "",
    "Final Fire Exit Points:",
    `  Number of Final Fire Exits: ${manifest.finalFireExitCount}`,
    `  Comments: ${manifest.finalFireExitComments || "None provided"}`,
    "",
    "Number of Staircases:",
    `  Total Staircases: ${manifest.totalStaircases}`,
    `  Internal Staircases: ${manifest.internalStaircases}`,
    `  External Staircases: ${manifest.externalStaircases}`,
    `  Protection Status: ${manifest.staircaseProtection || "Not applicable"}`,
    `  Comments & Observations: ${manifest.staircaseComments || "None provided"}`,
    "",
    "Present:",
    manifest.present,
    "",
    "Not Present / Needs Fixing:",
    manifest.notPresentOrNeedsFixing,
    "",
    "Notes:",
    manifest.notes || "None provided",
    "",
    `Images (${manifest.totalImages}, ${formatBytes(manifest.totalSizeBytes)}):`,
  ];

  if (galleryUrl && manifest.totalImages > 0) {
    lines.push(`Full Photo Gallery: ${galleryUrl}`, "");
  }

  manifest.images.forEach((img, index) => {
    lines.push(`${index + 1}. ${img.filename} (${formatBytes(img.size)}): ${img.url}`);
  });

  return lines.join("\n");
}

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export async function sendAssessmentEmail(params: {
  to: string[];
  manifest: ReportManifest;
  galleryUrl: string | null;
  attachments: EmailAttachment[];
}): Promise<{ id: string }> {
  const missing = getMissingEmailEnvVars();
  if (missing.length > 0) {
    throw new Error(
      `Email delivery is not configured. Missing environment variables: ${missing.join(", ")}`,
    );
  }

  if (params.to.length === 0) {
    throw new Error(
      "No recipient email configured. Enter a recipient email or set REPORT_RECIPIENT_EMAIL.",
    );
  }

  const resend = new Resend(process.env.RESEND_API_KEY!.trim());
  const subject = `Fire Risk Assessment: ${params.manifest.client} (${params.manifest.totalImages} photo${params.manifest.totalImages === 1 ? "" : "s"})`;

  const html = buildReportEmailHtml({
    manifest: params.manifest,
    galleryUrl: params.galleryUrl,
    attachedCount: params.attachments.length,
  });

  const text = buildReportEmailText({
    manifest: params.manifest,
    galleryUrl: params.galleryUrl,
  });

  const result = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL!.trim(),
    to: params.to,
    subject,
    html,
    text,
    attachments:
      params.attachments.length > 0
        ? params.attachments.map((att) => ({
            filename: att.filename,
            content: att.content,
            contentType: att.contentType,
          }))
        : undefined,
  });

  if (result.error) {
    throw new Error(result.error.message || "Resend failed to send the email.");
  }

  return { id: result.data?.id ?? "sent" };
}
