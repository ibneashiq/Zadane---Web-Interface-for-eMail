import { z } from "zod";
import { parseRecipientEmails } from "./format";

/**
 * Extensible dropdown options.
 * Add, remove, or reorder entries here and both client UI and server validation update automatically.
 */
export const PROPERTY_TYPES = [
  "Residential",
  "Commercial",
  "Industrial",
  "HMO",
  "Other",
] as const;

export const RISK_RATINGS = ["Low", "Medium", "High", "Critical"] as const;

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

export const assessmentFormSchema = z.object({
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
  overallRiskRating: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || (RISK_RATINGS as readonly string[]).includes(value),
      "Select a valid risk rating.",
    ),
  layout: z
    .string()
    .trim()
    .min(1, "Describe the property layout.")
    .max(2000, "Layout description must be 2,000 characters or fewer."),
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

export type AssessmentFormValues = z.infer<typeof assessmentFormSchema>;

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
export const assessmentSubmissionSchema = assessmentFormSchema.extend({
  images: z.array(uploadedImageRecordSchema),
  website: z.string().max(0).optional(),
});

export type ValidatedSubmission = z.infer<typeof assessmentSubmissionSchema>;
