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
  /**
   * Phase 2 hook: optional link to the client's dedicated Google Drive folder
   * where site photographs will be stored. Omitted/empty in Phase 1 POC.
   */
  driveFolderUrl?: string;
  /** Anti-bot honeypot field; must remain empty. */
  website?: string;
}

export interface AssessmentReport extends AssessmentFormFields {
  reportId: string;
  submittedAt: string;
  /** Optional Google Drive folder URL (populated once Phase 2 is enabled). */
  driveFolderUrl?: string;
}

export interface SubmitReportResponse {
  ok: true;
  reportId: string;
  submittedAt: string;
  emailId: string;
  recipients: string[];
  driveFolderUrl: string | null;
}
