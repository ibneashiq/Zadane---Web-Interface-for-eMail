import { z } from "zod";
import { parseRecipientEmails } from "./format";

/**
 * Extensible dropdown options.
 * Add, remove, or reorder entries here and both client UI and server validation update automatically.
 */
export const PROPERTY_TYPES = [
  "Residential/HMO",
  "Commercial",
  "Industrial",
  "Other",
] as const;

export const ROOF_TYPES = [
  "Flat roof",
  "Pitched roof",
  "Mono-pitched roof",
  "Sawtooth roof",
  "Curved/barrel-vaulted roof",
  "Mixed/combination roof",
  "Other",
  "Unknown/not accessible",
] as const;

export const ROOF_TYPES_REQUIRING_DETAILS = [
  "Mixed/combination roof",
  "Other",
] as const;

export function roofTypeNeedsDetails(roofType: string): boolean {
  return (ROOF_TYPES_REQUIRING_DETAILS as readonly string[]).includes(roofType);
}

export const STAIRCASE_PROTECTION_OPTIONS = [
  "Protected",
  "Unprotected",
  "Mixed (protected and unprotected)",
  "Not applicable",
] as const;

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

export const MAX_RAW_FILE_BYTES = 50 * 1024 * 1024; // 50 MB raw input guard
export const MAX_UPLOADED_FILE_BYTES = 15 * 1024 * 1024; // 15 MB per compressed file

const singleEmailSchema = z.string().email("Enter a valid email address.");

const optionalRecipientEmailSchema = z
  .string()
  .trim()
  .max(500, "Recipient email list is too long.")
  .refine(
    (value) => {
      if (!value) return true;
      const list = parseRecipientEmails(value);
      return list.length > 0 && list.every((email) => singleEmailSchema.safeParse(email).success);
    },
    { message: "Enter one or more valid email addresses separated by commas." },
  );

const nonNegativeCountSchema = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter the ${label}.`)
    .regex(/^\d+$/, `${label} must be a whole number (0 or more).`)
    .refine((value) => {
      const n = Number.parseInt(value, 10);
      return Number.isSafeInteger(n) && n >= 0 && n <= 999;
    }, `${label} must be between 0 and 999.`);

const assessmentFormBaseSchema = z.object({
  client: z
    .string()
    .trim()
    .min(2, "Client name must be at least 2 characters.")
    .max(150, "Client name must be 150 characters or fewer."),
  address: z
    .string()
    .trim()
    .min(5, "Full address must be at least 5 characters.")
    .max(500, "Address must be 500 characters or fewer."),
  propertyType: z
    .string()
    .trim()
    .refine(
      (value) => (PROPERTY_TYPES as readonly string[]).includes(value),
      "Select a property type.",
    ),
  roofType: z
    .string()
    .trim()
    .refine(
      (value) => (ROOF_TYPES as readonly string[]).includes(value),
      "Select a roof type.",
    ),
  roofTypeDetails: z
    .string()
    .trim()
    .max(1000, "Roof type description must be 1,000 characters or fewer."),
  layout: z
    .string()
    .trim()
    .min(1, "Describe the property layout.")
    .max(2000, "Layout description must be 2,000 characters or fewer."),
  finalFireExitCount: nonNegativeCountSchema("number of final fire exits"),
  finalFireExitComments: z
    .string()
    .trim()
    .max(2000, "Final fire exit comments must be 2,000 characters or fewer."),
  totalStaircases: nonNegativeCountSchema("total number of staircases"),
  internalStaircases: nonNegativeCountSchema("number of internal staircases"),
  externalStaircases: nonNegativeCountSchema("number of external staircases"),
  staircaseProtection: z
    .string()
    .trim()
    .refine(
      (value) =>
        value === "" || (STAIRCASE_PROTECTION_OPTIONS as readonly string[]).includes(value),
      "Select a valid staircase protection option.",
    ),
  staircaseComments: z
    .string()
    .trim()
    .max(2000, "Staircase comments must be 2,000 characters or fewer."),
  present: z
    .string()
    .trim()
    .min(1, "List the fire safety items present.")
    .max(2000, "Items present must be 2,000 characters or fewer."),
  notPresentOrNeedsFixing: z
    .string()
    .trim()
    .min(1, "List missing items or repairs required.")
    .max(2000, "Missing items / repairs must be 2,000 characters or fewer."),
  notes: z
    .string()
    .trim()
    .max(3000, "Notes must be 3,000 characters or fewer."),
  recipientEmail: optionalRecipientEmailSchema,
});

function applyAssessmentRefinements(
  data: z.infer<typeof assessmentFormBaseSchema>,
  ctx: z.RefinementCtx,
) {
  if (roofTypeNeedsDetails(data.roofType) && data.roofTypeDetails.trim().length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["roofTypeDetails"],
      message: "Describe the roof type or combination.",
    });
  }

  const totalOk = /^\d+$/.test(data.totalStaircases);
  const internalOk = /^\d+$/.test(data.internalStaircases);
  const externalOk = /^\d+$/.test(data.externalStaircases);

  if (totalOk && internalOk && externalOk) {
    const total = Number.parseInt(data.totalStaircases, 10);
    const internal = Number.parseInt(data.internalStaircases, 10);
    const external = Number.parseInt(data.externalStaircases, 10);

    if (internal + external !== total) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["totalStaircases"],
        message: `Internal (${internal}) + External (${external}) must equal Total (${total}).`,
      });
    }

    if (total > 0 && (!data.staircaseProtection || data.staircaseProtection === "Not applicable")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["staircaseProtection"],
        message: "Select whether the staircases are protected or unprotected.",
      });
    }
  }
}

export const assessmentFormSchema = assessmentFormBaseSchema.superRefine(
  applyAssessmentRefinements,
);

export type AssessmentFormValues = z.infer<typeof assessmentFormBaseSchema>;

export const uploadUrlRequestSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  contentType: z
    .string()
    .trim()
    .toLowerCase()
    .refine(
      (value) => (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(value),
      "Only JPEG, PNG, WebP, or GIF images are supported.",
    ),
  size: z
    .number()
    .int()
    .positive()
    .max(
      MAX_UPLOADED_FILE_BYTES,
      `Compressed image exceeds the ${Math.round(MAX_UPLOADED_FILE_BYTES / (1024 * 1024))} MB per-file upload limit.`,
    ),
});

export const uploadedImageRecordSchema = z.object({
  id: z.string().trim().min(1).max(100),
  key: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .regex(/^assessments\/\d{4}-\d{2}-\d{2}\/[a-zA-Z0-9._-]+$/, "Invalid image storage key."),
  url: z.string().url("Invalid image URL.").max(2000),
  filename: z.string().trim().min(1).max(200),
  contentType: z
    .string()
    .trim()
    .toLowerCase()
    .refine(
      (value) => (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(value),
      "Unsupported image content type.",
    ),
  size: z.number().int().positive().max(MAX_UPLOADED_FILE_BYTES),
  originalSize: z.number().int().positive().max(MAX_RAW_FILE_BYTES).optional(),
  width: z.number().int().positive().max(20000).optional(),
  height: z.number().int().positive().max(20000).optional(),
});

/**
 * Notice there is NO .max() limit on `images` — unlimited uploads by design.
 */
export const assessmentSubmissionSchema = assessmentFormBaseSchema
  .extend({
    images: z.array(uploadedImageRecordSchema),
    website: z.string().max(0).optional(),
  })
  .superRefine(applyAssessmentRefinements);

export type ValidatedSubmission = z.infer<typeof assessmentSubmissionSchema>;
