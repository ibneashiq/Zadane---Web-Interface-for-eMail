import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  escapeHtml,
  formatBytes,
  getFileFingerprint,
  parseRecipientEmails,
  safeUrl,
  sanitizeFilename,
} from "../format";
import { assessmentSubmissionSchema, PROPERTY_TYPES, ROOF_TYPES } from "../schema";
import {
  filterClientSuggestions,
  mergeClientLists,
  removeClientName,
  upsertClientName,
} from "../clients";
import { buildReportEmailHtml, buildReportEmailText } from "../email";
import type { ReportManifest } from "@/types/assessment";

describe("format utilities", () => {
  it("formats byte sizes readably", () => {
    assert.equal(formatBytes(0), "0 B");
    assert.equal(formatBytes(512), "512 B");
    assert.equal(formatBytes(1024), "1.0 KB");
    assert.equal(formatBytes(15 * 1024 * 1024), "15 MB");
  });

  it("sanitizes unsafe filenames while keeping extension", () => {
    assert.equal(sanitizeFilename("My Site Photo (1).JPG"), "my-site-photo-1.jpg");
    assert.equal(sanitizeFilename("../../../evil.png"), "evil.png");
  });

  it("escapes HTML special characters", () => {
    assert.equal(
      escapeHtml(`<script>alert("xss" & 'bad')</script>`),
      "&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;bad&#39;)&lt;/script&gt;",
    );
  });

  it("parses comma/semicolon-separated recipient emails", () => {
    assert.deepEqual(parseRecipientEmails("a@example.com, b@example.com; c@example.com"), [
      "a@example.com",
      "b@example.com",
      "c@example.com",
    ]);
  });

  it("rejects javascript: URLs in safeUrl", () => {
    assert.equal(safeUrl("javascript:alert(1)"), "#");
    assert.equal(safeUrl("https://cdn.example.com/a.jpg"), "https://cdn.example.com/a.jpg");
  });

  it("generates stable duplicate fingerprints", () => {
    const fp = getFileFingerprint({ name: "photo.jpg", size: 1234, lastModified: 999 });
    assert.equal(fp, "photo.jpg-1234-999");
  });
});

describe("assessmentSubmissionSchema", () => {
  const baseFields = {
    client: "Acme Property Management",
    address: "10 High Street, London SW1A 1AA",
    propertyType: "Residential/HMO",
    roofType: "Flat roof",
    roofTypeDetails: "",
    layout: "Three-storey building with two stairwells.",
    finalFireExitCount: "2",
    finalFireExitComments: "Rear exit push bar stiff.",
    totalStaircases: "2",
    internalStaircases: "1",
    externalStaircases: "1",
    staircaseProtection: "Protected",
    staircaseComments: "Fire doors self-closing properly.",
    present: "Fire alarms, extinguishers on each floor, emergency lighting.",
    notPresentOrNeedsFixing: "Rear fire door closer is loose and needs replacement.",
    notes: "Follow-up visit requested in 14 days.",
    recipientEmail: "inspector@example.com",
  };

  it("uses combined Residential/HMO property type option", () => {
    assert.ok((PROPERTY_TYPES as readonly string[]).includes("Residential/HMO"));
    assert.ok(!(PROPERTY_TYPES as readonly string[]).includes("Residential"));
    assert.ok(!(PROPERTY_TYPES as readonly string[]).includes("HMO"));
  });

  it("includes all required roof type options and requires details for Mixed/Other", () => {
    assert.deepEqual([...ROOF_TYPES], [
      "Flat roof",
      "Pitched roof",
      "Mono-pitched roof",
      "Sawtooth roof",
      "Curved/barrel-vaulted roof",
      "Mixed/combination roof",
      "Other",
      "Unknown/not accessible",
    ]);

    const missingMixed = assessmentSubmissionSchema.safeParse({
      ...baseFields,
      roofType: "Mixed/combination roof",
      roofTypeDetails: "",
      images: [],
    });
    assert.equal(missingMixed.success, false);

    const validOther = assessmentSubmissionSchema.safeParse({
      ...baseFields,
      roofType: "Other",
      roofTypeDetails: "Mansard slate roof",
      images: [],
    });
    assert.equal(validOther.success, true);
  });

  it("validates staircase totals match internal + external and requires protection when > 0", () => {
    const mismatch = assessmentSubmissionSchema.safeParse({
      ...baseFields,
      totalStaircases: "3",
      internalStaircases: "1",
      externalStaircases: "1",
      images: [],
    });
    assert.equal(mismatch.success, false);

    const missingProtection = assessmentSubmissionSchema.safeParse({
      ...baseFields,
      totalStaircases: "1",
      internalStaircases: "1",
      externalStaircases: "0",
      staircaseProtection: "",
      images: [],
    });
    assert.equal(missingProtection.success, false);

    const zeroStaircases = assessmentSubmissionSchema.safeParse({
      ...baseFields,
      totalStaircases: "0",
      internalStaircases: "0",
      externalStaircases: "0",
      staircaseProtection: "",
      images: [],
    });
    assert.equal(zeroStaircases.success, true);
  });

  it("accepts 0 images", () => {
    const parsed = assessmentSubmissionSchema.safeParse({
      ...baseFields,
      images: [],
    });
    assert.equal(parsed.success, true);
  });

  it("accepts 100+ images with no artificial cap", () => {
    const images = Array.from({ length: 120 }, (_, i) => ({
      id: `img-${i}`,
      key: `assessments/2026-12-30/photo-${i}.jpg`,
      url: `https://pub-demo.r2.dev/assessments/2026-12-30/photo-${i}.jpg`,
      filename: `photo-${i}.jpg`,
      contentType: "image/jpeg",
      size: 350_000,
    }));

    const parsed = assessmentSubmissionSchema.safeParse({
      ...baseFields,
      images,
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.images.length, 120);
    }
  });

  it("rejects invalid storage keys outside assessments/ prefix", () => {
    const parsed = assessmentSubmissionSchema.safeParse({
      ...baseFields,
      images: [
        {
          id: "bad-1",
          key: "secrets/../passwords.jpg",
          url: "https://pub-demo.r2.dev/secrets/passwords.jpg",
          filename: "passwords.jpg",
          contentType: "image/jpeg",
          size: 1000,
        },
      ],
    });
    assert.equal(parsed.success, false);
  });
});

describe("email template builder", () => {
  const sampleManifest: ReportManifest = {
    reportId: "12345678-1234-1234-1234-1234567890ab",
    submittedAt: "2026-12-30T18:00:00.000Z",
    client: "Acme <Test> Corp",
    address: "10 High Street\nLondon",
    propertyType: "Residential/HMO",
    roofType: "Mixed/combination roof",
    roofTypeDetails: "Pitched slate & flat felt rear extension",
    layout: "4 floors",
    finalFireExitCount: "2",
    finalFireExitComments: "Rear exit signage faded.",
    totalStaircases: "2",
    internalStaircases: "1",
    externalStaircases: "1",
    staircaseProtection: "Mixed (protected and unprotected)",
    staircaseComments: "External stair handrail slightly loose.",
    present: "Smoke detectors",
    notPresentOrNeedsFixing: "Missing signage",
    notes: "Urgent review",
    recipientEmail: "ops@example.com",
    totalImages: 2,
    totalSizeBytes: 800_000,
    deliveryMode: "attachments",
    images: [
      {
        id: "1",
        key: "assessments/2026-12-30/a.jpg",
        url: "https://pub-demo.r2.dev/assessments/2026-12-30/a.jpg",
        filename: "lobby.jpg",
        contentType: "image/jpeg",
        size: 400_000,
      },
      {
        id: "2",
        key: "assessments/2026-12-30/b.jpg",
        url: "https://pub-demo.r2.dev/assessments/2026-12-30/b.jpg",
        filename: "stairwell.jpg",
        contentType: "image/jpeg",
        size: 400_000,
      },
    ],
  };

  it("escapes user input and includes gallery link in HTML output", () => {
    const html = buildReportEmailHtml({
      manifest: sampleManifest,
      galleryUrl: "https://app.example.com/gallery/12345678-1234-1234-1234-1234567890ab",
      attachedCount: 2,
    });
    assert.ok(html.includes("Acme &lt;Test&gt; Corp"));
    assert.ok(!html.includes("Acme <Test> Corp"));
    assert.ok(html.includes("View Full Photo Gallery"));
    assert.ok(html.includes("2 of 2 images attached directly"));
    assert.ok(html.includes("Final Fire Exit Points"));
    assert.ok(html.includes("Number of Staircases"));
    assert.ok(html.includes("Pitched slate &amp; flat felt rear extension"));
  });

  it("switches copy cleanly for unlimited gallery mode (>15MB)", () => {
    const html = buildReportEmailHtml({
      manifest: {
        ...sampleManifest,
        totalSizeBytes: 42 * 1024 * 1024,
        deliveryMode: "gallery",
      },
      galleryUrl: "https://app.example.com/gallery/12345678-1234-1234-1234-1234567890ab",
      attachedCount: 0,
    });
    assert.ok(html.includes("exceeds the email attachment limit"));
    const text = buildReportEmailText({
      manifest: sampleManifest,
      galleryUrl: "https://app.example.com/gallery/12345678-1234-1234-1234-1234567890ab",
    });
    assert.ok(text.includes("Full Photo Gallery:"));
  });
});

describe("client contacts book helpers", () => {
  it("deduplicates case-insensitively and moves latest entry to top", () => {
    const updated = upsertClientName(
      ["Northgate Estates", "Safe Housing Ltd"],
      "safe housing ltd",
    );
    assert.deepEqual(updated, ["safe housing ltd", "Northgate Estates"]);
  });

  it("ranks prefix matches before substring matches", () => {
    const results = filterClientSuggestions(
      ["Not Safe Properties", "Acme Homes", "Safe Housing Ltd", "SafeCare Living"],
      "Safe",
    );
    assert.deepEqual(results, [
      "Safe Housing Ltd",
      "SafeCare Living",
      "Not Safe Properties",
    ]);
  });

  it("merges and removes client contacts cleanly", () => {
    const merged = mergeClientLists(
      ["Safe Housing Ltd", "Acme Homes"],
      ["safe housing ltd", "Harbour Lettings"],
    );
    assert.deepEqual(merged, [
      "Safe Housing Ltd",
      "Acme Homes",
      "Harbour Lettings",
    ]);
    assert.deepEqual(removeClientName(merged, "acme homes"), [
      "Safe Housing Ltd",
      "Harbour Lettings",
    ]);
  });
});
