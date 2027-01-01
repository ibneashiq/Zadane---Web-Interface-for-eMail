import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  escapeHtml,
  parseRecipientEmails,
  safeUrl,
} from "../format";
import { assessmentSubmissionSchema, PROPERTY_TYPES, ROOF_TYPES } from "../schema";
import {
  filterClientSuggestions,
  mergeClientLists,
  removeClientName,
  upsertClientName,
} from "../clients";
import { buildReportEmailHtml, buildReportEmailText } from "../email";
import type { AssessmentReport } from "@/types/assessment";

describe("format utilities", () => {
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
    assert.equal(safeUrl("https://drive.google.com/drive/folders/abc"), "https://drive.google.com/drive/folders/abc");
  });
});

describe("assessmentSubmissionSchema (Phase 1 POC)", () => {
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
    });
    assert.equal(missingMixed.success, false);

    const validOther = assessmentSubmissionSchema.safeParse({
      ...baseFields,
      roofType: "Other",
      roofTypeDetails: "Mansard slate roof",
    });
    assert.equal(validOther.success, true);
  });

  it("validates staircase totals match internal + external and requires protection when > 0", () => {
    const mismatch = assessmentSubmissionSchema.safeParse({
      ...baseFields,
      totalStaircases: "3",
      internalStaircases: "1",
      externalStaircases: "1",
    });
    assert.equal(mismatch.success, false);

    const missingProtection = assessmentSubmissionSchema.safeParse({
      ...baseFields,
      totalStaircases: "1",
      internalStaircases: "1",
      externalStaircases: "0",
      staircaseProtection: "",
    });
    assert.equal(missingProtection.success, false);

    const zeroStaircases = assessmentSubmissionSchema.safeParse({
      ...baseFields,
      totalStaircases: "0",
      internalStaircases: "0",
      externalStaircases: "0",
      staircaseProtection: "",
    });
    assert.equal(zeroStaircases.success, true);
  });

  it("accepts optional Phase 2 driveFolderUrl and rejects unsafe schemes", () => {
    assert.equal(
      assessmentSubmissionSchema.safeParse(baseFields).success,
      true,
    );
    assert.equal(
      assessmentSubmissionSchema.safeParse({
        ...baseFields,
        driveFolderUrl: "",
      }).success,
      true,
    );
    assert.equal(
      assessmentSubmissionSchema.safeParse({
        ...baseFields,
        driveFolderUrl: "https://drive.google.com/drive/folders/1AbCdEf",
      }).success,
      true,
    );
    assert.equal(
      assessmentSubmissionSchema.safeParse({
        ...baseFields,
        driveFolderUrl: "javascript:alert(1)",
      }).success,
      false,
    );
  });
});

describe("email template builder", () => {
  const sampleReport: AssessmentReport = {
    reportId: "12345678-1234-1234-1234-1234567890ab",
    submittedAt: "2027-01-01T10:00:00.000Z",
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
  };

  it("escapes user input and renders Phase 2 placeholder when driveFolderUrl is absent", () => {
    const html = buildReportEmailHtml(sampleReport);
    assert.ok(html.includes("Acme &lt;Test&gt; Corp"));
    assert.ok(!html.includes("Acme <Test> Corp"));
    assert.ok(html.includes("Final Fire Exit Points"));
    assert.ok(html.includes("Number of Staircases"));
    assert.ok(html.includes("Pitched slate &amp; flat felt rear extension"));
    assert.ok(html.includes("scheduled for Phase 2"));

    const text = buildReportEmailText(sampleReport);
    assert.ok(text.includes("Google Drive photo uploads are scheduled for Phase 2."));
  });

  it("renders Google Drive folder button and link when driveFolderUrl is provided", () => {
    const url = "https://drive.google.com/drive/folders/1AbCdEfGhIjKl";
    const html = buildReportEmailHtml({ ...sampleReport, driveFolderUrl: url });
    assert.ok(html.includes("Open Client Google Drive Folder"));
    assert.ok(html.includes(url));

    const text = buildReportEmailText({ ...sampleReport, driveFolderUrl: url });
    assert.ok(text.includes(url));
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
