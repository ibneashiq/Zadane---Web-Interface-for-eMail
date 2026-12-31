export type UploadStatus =
  | "queued"
  | "compressing"
  | "uploading"
  | "uploaded"
  | "error";

export interface UploadedImageRecord {
  id: string;
  key: string;
  url: string;
  filename: string;
  contentType: string;
  size: number;
  originalSize?: number;
  width?: number;
  height?: number;
}

export interface LocalImageItem {
  id: string;
  fingerprint: string;
  file: File;
  compressedFile?: File;
  previewUrl: string;
  filename: string;
  originalSize: number;
  compressedSize?: number;
  width?: number;
  height?: number;
  status: UploadStatus;
  progress: number;
  error?: string;
  attempts: number;
  key?: string;
  url?: string;
  contentType?: string;
}

export interface UploadUrlRequest {
  filename: string;
  contentType: string;
  size: number;
}

export interface UploadUrlResponse {
  uploadUrl: string;
  publicUrl: string;
  key: string;
  contentType: string;
  expiresIn: number;
}

export interface AssessmentFormFields {
  client: string;
  address: string;
  propertyType: string;
  roofType: string;
  roofTypeDetails: string;
  layout: string;
  finalFireExitCount: string;
  finalFireExitComments: string;
  totalStaircases: string;
  internalStaircases: string;
  externalStaircases: string;
  staircaseProtection: string;
  staircaseComments: string;
  present: string;
  notPresentOrNeedsFixing: string;
  notes: string;
  recipientEmail: string;
}

export interface AssessmentSubmissionPayload extends AssessmentFormFields {
  images: UploadedImageRecord[];
  /** Anti-bot honeypot field; must remain empty. */
  website?: string;
}

export interface ReportManifest extends AssessmentFormFields {
  reportId: string;
  submittedAt: string;
  totalImages: number;
  totalSizeBytes: number;
  deliveryMode: "attachments" | "gallery";
  images: UploadedImageRecord[];
}

export interface SubmitReportResponse {
  ok: true;
  reportId: string;
  submittedAt: string;
  emailId?: string;
  deliveryMode: "attachments" | "gallery";
  attachedCount: number;
  totalImages: number;
  totalSizeBytes: number;
  galleryUrl: string | null;
}
