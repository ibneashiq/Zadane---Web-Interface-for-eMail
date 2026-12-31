"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  DoorOpen,
  ExternalLink,
  Loader2,
  Mail,
  RotateCcw,
  Send,
} from "lucide-react";
import {
  assessmentFormSchema,
  type AssessmentFormValues,
  PROPERTY_TYPES,
  ROOF_TYPES,
  roofTypeNeedsDetails,
  STAIRCASE_PROTECTION_OPTIONS,
} from "@/lib/schema";
import {
  mergeClientLists,
  readLocalClients,
  removeClientName,
  upsertClientName,
  writeLocalClients,
} from "@/lib/clients";
import { formatBytes } from "@/lib/format";
import type {
  LocalImageItem,
  SubmitReportResponse,
  UploadedImageRecord,
} from "@/types/assessment";
import { ClientAutocomplete } from "./ClientAutocomplete";
import { SelectField, TextareaField, TextInputField } from "./FormField";
import { ImageUploader } from "./ImageUploader";

interface AssessmentFormProps {
  showRecipientField: boolean;
}

const DEFAULT_VALUES: AssessmentFormValues = {
  client: "",
  address: "",
  propertyType: "",
  roofType: "",
  roofTypeDetails: "",
  layout: "",
  finalFireExitCount: "",
  finalFireExitComments: "",
  totalStaircases: "",
  internalStaircases: "",
  externalStaircases: "",
  staircaseProtection: "",
  staircaseComments: "",
  present: "",
  notPresentOrNeedsFixing: "",
  notes: "",
  recipientEmail: "",
};

const FIELD_ORDER: (keyof AssessmentFormValues)[] = [
  "client",
  "address",
  "propertyType",
  "roofType",
  "roofTypeDetails",
  "layout",
  "finalFireExitCount",
  "finalFireExitComments",
  "totalStaircases",
  "internalStaircases",
  "externalStaircases",
  "staircaseProtection",
  "staircaseComments",
  "present",
  "notPresentOrNeedsFixing",
  "notes",
  "recipientEmail",
];

export function AssessmentForm({ showRecipientField }: AssessmentFormProps) {
  const [images, setImages] = useState<LocalImageItem[]>([]);
  const [savedClients, setSavedClients] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedReport, setSubmittedReport] = useState<SubmitReportResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [liveMessage, setLiveMessage] = useState("");
  const announceTimerRef = useRef<number | null>(null);

  const {
    control,
    register,
    handleSubmit,
    watch,
    reset,
    setValue,
    clearErrors,
    formState: { errors, isDirty },
  } = useForm<AssessmentFormValues>({
    resolver: zodResolver(assessmentFormSchema),
    defaultValues: DEFAULT_VALUES,
    mode: "onTouched",
  });

  // Load saved client names immediately from localStorage, then merge shared cloud contacts
  useEffect(() => {
    const local = readLocalClients();
    if (local.length > 0) {
      setSavedClients(local);
    }

    let cancelled = false;
    fetch("/api/clients", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { clients?: unknown } | null) => {
        if (cancelled || !data || !Array.isArray(data.clients)) return;
        const remote = data.clients.filter(
          (item): item is string => typeof item === "string",
        );
        if (remote.length === 0) return;
        setSavedClients((prev) => {
          const merged = mergeClientLists(prev, remote);
          writeLocalClients(merged);
          return merged;
        });
      })
      .catch(() => {
        // Offline or unconfigured storage: continue smoothly with localStorage contacts
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleRemoveClient = useCallback((name: string) => {
    setSavedClients((prev) => {
      const next = removeClientName(prev, name);
      writeLocalClients(next);
      return next;
    });
    fetch("/api/clients", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }).catch(() => {
      // Local removal already applied
    });
  }, []);

  const layoutValue = watch("layout") ?? "";
  const roofTypeValue = watch("roofType") ?? "";
  const roofTypeDetailsValue = watch("roofTypeDetails") ?? "";
  const finalFireExitCommentsValue = watch("finalFireExitComments") ?? "";
  const totalStaircasesValue = watch("totalStaircases") ?? "";
  const internalStaircasesValue = watch("internalStaircases") ?? "";
  const externalStaircasesValue = watch("externalStaircases") ?? "";
  const staircaseProtectionValue = watch("staircaseProtection") ?? "";
  const staircaseCommentsValue = watch("staircaseComments") ?? "";
  const presentValue = watch("present") ?? "";
  const notPresentValue = watch("notPresentOrNeedsFixing") ?? "";
  const notesValue = watch("notes") ?? "";
  const addressValue = watch("address") ?? "";

  const showRoofDetails = roofTypeNeedsDetails(roofTypeValue);

  // Clear stale roof description if user switches to a standard roof type
  useEffect(() => {
    if (!showRoofDetails && roofTypeDetailsValue) {
      setValue("roofTypeDetails", "", { shouldValidate: false });
      clearErrors("roofTypeDetails");
    }
  }, [clearErrors, roofTypeDetailsValue, setValue, showRoofDetails]);

  const staircaseSumInfo = useMemo(() => {
    const hasInternal = /^\d+$/.test(internalStaircasesValue.trim());
    const hasExternal = /^\d+$/.test(externalStaircasesValue.trim());
    const hasTotal = /^\d+$/.test(totalStaircasesValue.trim());
    if (!hasInternal || !hasExternal) return null;

    const internal = Number.parseInt(internalStaircasesValue.trim(), 10);
    const external = Number.parseInt(externalStaircasesValue.trim(), 10);
    const sum = internal + external;
    const total = hasTotal ? Number.parseInt(totalStaircasesValue.trim(), 10) : null;
    return { internal, external, sum, total, matches: total !== null && sum === total };
  }, [externalStaircasesValue, internalStaircasesValue, totalStaircasesValue]);

  const announce = useCallback((message: string) => {
    if (announceTimerRef.current) {
      window.clearTimeout(announceTimerRef.current);
    }
    setLiveMessage("");
    announceTimerRef.current = window.setTimeout(() => {
      setLiveMessage(message);
    }, 150);
  }, []);

  useEffect(() => {
    return () => {
      if (announceTimerRef.current) {
        window.clearTimeout(announceTimerRef.current);
      }
    };
  }, []);

  const uploadStats = useMemo(() => {
    let active = 0;
    let uploaded = 0;
    let failed = 0;
    for (const img of images) {
      if (img.status === "uploaded") uploaded += 1;
      else if (img.status === "error") failed += 1;
      else active += 1;
    }
    return {
      total: images.length,
      active,
      uploaded,
      failed,
    };
  }, [images]);

  // Warn before accidentally closing/refreshing tab with dirty fields or active/unsubmitted uploads
  useEffect(() => {
    const hasUnsavedWork = !submittedReport && (isDirty || images.length > 0);
    if (!hasUnsavedWork) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty, images.length, submittedReport]);

  const dispatchSubmission = useCallback(
    async (values: AssessmentFormValues, imageItems: LocalImageItem[]) => {
      setSubmitError(null);
      setIsSubmitting(true);
      announce("Submitting fire risk assessment report...");

      const uploadedRecords: UploadedImageRecord[] = imageItems
        .filter((item) => item.status === "uploaded" && item.key && item.url)
        .map((item) => ({
          id: item.id,
          key: item.key!,
          url: item.url!,
          filename: item.filename,
          contentType: item.contentType || "image/jpeg",
          size: item.compressedSize ?? item.originalSize,
          originalSize: item.originalSize,
          width: item.width,
          height: item.height,
        }));

      try {
        const response = await fetch("/api/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...values,
            images: uploadedRecords,
            website: honeypot,
          }),
        });

        const data = (await response.json().catch(() => null)) as
          | SubmitReportResponse
          | { error?: string }
          | null;

        if (!response.ok) {
          const message =
            data && "error" in data && data.error
              ? data.error
              : `Submission failed (HTTP ${response.status}).`;
          setSubmitError(message);
          announce(`Submission failed: ${message}`);
          return;
        }

        const success = data as SubmitReportResponse;
        setSavedClients((prev) => {
          const next = upsertClientName(prev, values.client);
          writeLocalClients(next);
          return next;
        });
        setSubmittedReport(success);
        announce("Fire Risk Assessment report submitted and emailed successfully.");
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Network error while sending the report. Please try again.";
        setSubmitError(message);
        announce(`Submission failed: ${message}`);
      } finally {
        setIsSubmitting(false);
      }
    },
    [announce, honeypot],
  );

  const onValidSubmit = useCallback(
    async (values: AssessmentFormValues) => {
      if (uploadStats.active > 0) {
        setSubmitError("Please wait for all image uploads to finish before submitting.");
        return;
      }
      if (uploadStats.failed > 0) {
        setSubmitError(
          `${uploadStats.failed} photo${uploadStats.failed === 1 ? "" : "s"} failed to upload. Retry the failed photo${uploadStats.failed === 1 ? "" : "s"} or remove them before submitting.`,
        );
        return;
      }
      await dispatchSubmission(values, images);
    },
    [dispatchSubmission, images, uploadStats.active, uploadStats.failed],
  );

  const onInvalidSubmit = useCallback(
    (formErrors: FieldErrors<AssessmentFormValues>) => {
      const firstKey = FIELD_ORDER.find((key) => Boolean(formErrors[key]));
      if (firstKey) {
        const el = document.getElementById(firstKey);
        el?.focus();
        const message = formErrors[firstKey]?.message;
        if (typeof message === "string") {
          announce(`Please check ${firstKey}: ${message}`);
        }
      }
    },
    [announce],
  );

  const handleRemoveFailedAndSubmit = useCallback(() => {
    const kept = images.filter((item) => item.status !== "error");
    setImages(kept);
    setSubmitError(null);
    void handleSubmit(
      (values) => dispatchSubmission(values, kept),
      onInvalidSubmit,
    )();
  }, [dispatchSubmission, handleSubmit, images, onInvalidSubmit]);

  const handleStartNew = useCallback(() => {
    reset(DEFAULT_VALUES);
    setImages([]);
    setSubmitError(null);
    setSubmittedReport(null);
    setHoneypot("");
    announce("Started a new fire risk assessment form.");
  }, [announce, reset]);

  if (submittedReport) {
    return (
      <section
        className="rounded-2xl border border-[#32323c] bg-[#18181d] p-4 shadow-2xl shadow-black/40 min-[420px]:p-5 sm:p-8"
        aria-labelledby="submission-success-heading"
      >
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-950/50 text-emerald-400">
            <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2
            id="submission-success-heading"
            className="text-2xl font-semibold tracking-tight text-white"
          >
            Report Sent Successfully
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-zinc-400">
            Your Fire Risk Assessment has been formatted and dispatched via email.
          </p>
        </div>

        <dl className="mt-6 grid grid-cols-1 gap-3 rounded-xl border border-[#2a2a32] bg-[#141418] p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-500">
              Report Reference
            </dt>
            <dd className="mt-1 font-mono text-zinc-100">
              {submittedReport.reportId.slice(0, 8).toUpperCase()}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-500">
              Photos Included
            </dt>
            <dd className="mt-1 text-zinc-100">
              {submittedReport.totalImages} photo
              {submittedReport.totalImages === 1 ? "" : "s"} (
              {formatBytes(submittedReport.totalSizeBytes)})
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs uppercase tracking-wider text-zinc-500">
              Email Delivery Mode
            </dt>
            <dd className="mt-1 flex items-center gap-2 text-zinc-200">
              <Mail className="h-4 w-4 text-blue-400" aria-hidden="true" />
              {submittedReport.totalImages === 0
                ? "Report details emailed (no photos uploaded)"
                : submittedReport.deliveryMode === "attachments"
                  ? `${submittedReport.attachedCount} image${submittedReport.attachedCount === 1 ? "" : "s"} attached directly + cloud links`
                  : "Unlimited Mode — inline previews linked to full-resolution cloud photos + hosted gallery"}
            </dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          {submittedReport.galleryUrl && submittedReport.totalImages > 0 ? (
            <a
              href={submittedReport.galleryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg border border-[#3c3c48] bg-[#2a2a32] px-4 py-3 text-sm font-medium text-white transition-colors hover:border-[#525263] hover:bg-[#32323c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              View Photo Gallery
            </a>
          ) : null}
          <button
            type="button"
            onClick={handleStartNew}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-white px-4 py-3 text-sm font-semibold text-[#0f0f12] transition-colors hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#18181d]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            New Assessment
          </button>
        </div>

        <div className="visually-hidden" aria-live="polite" role="status">
          {liveMessage}
        </div>
      </section>
    );
  }

  const submitButtonDisabled = isSubmitting || uploadStats.active > 0;

  return (
    <section
      className="rounded-2xl border border-[#32323c] bg-[#18181d] p-4 shadow-2xl shadow-black/40 min-[420px]:p-5 sm:p-8"
      aria-labelledby="project-info-heading"
    >
      <h2
        id="project-info-heading"
        className="mb-5 text-lg font-semibold tracking-tight text-white sm:mb-6 sm:text-xl"
      >
        Project Information
      </h2>

      <form
        method="POST"
        action="/api/submit"
        noValidate
        aria-labelledby="project-info-heading"
        onSubmit={handleSubmit(onValidSubmit, onInvalidSubmit)}
        className="flex flex-col gap-5"
      >
        {/* Anti-bot honeypot field */}
        <div className="visually-hidden" aria-hidden="true">
          <label htmlFor="website">Website</label>
          <input
            id="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </div>

        <Controller
          name="client"
          control={control}
          render={({ field }) => (
            <ClientAutocomplete
              id="client"
              label="Client"
              required
              maxLength={150}
              placeholder="Enter client name"
              disabled={isSubmitting}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              inputRef={field.ref}
              savedClients={savedClients}
              onRemoveClient={handleRemoveClient}
              error={errors.client?.message}
            />
          )}
        />

        <TextareaField
          id="address"
          label="Address"
          required
          rows={3}
          maxLength={500}
          placeholder="Enter full address"
          autoComplete="street-address"
          disabled={isSubmitting}
          charCount={addressValue.length}
          error={errors.address?.message}
          {...register("address")}
        />

        <SelectField
          id="propertyType"
          label="Property Type"
          required
          placeholder="Select property type"
          options={PROPERTY_TYPES}
          disabled={isSubmitting}
          error={errors.propertyType?.message}
          {...register("propertyType")}
        />

        <div className="flex flex-col gap-3">
          <SelectField
            id="roofType"
            label="Roof Type"
            required
            placeholder="Select roof type"
            options={ROOF_TYPES}
            disabled={isSubmitting}
            error={errors.roofType?.message}
            {...register("roofType")}
          />

          {showRoofDetails ? (
            <div className="rounded-xl border border-[#2f2f3b] bg-[#141418] p-3.5 sm:p-4">
              <TextareaField
                id="roofTypeDetails"
                label={
                  roofTypeValue === "Mixed/combination roof"
                    ? "Describe roof combination"
                    : "Describe roof type"
                }
                required
                rows={2}
                maxLength={1000}
                placeholder={
                  roofTypeValue === "Mixed/combination roof"
                    ? "e.g. Pitched tiled main roof with flat felt rear extension"
                    : "Specify the roof type"
                }
                disabled={isSubmitting}
                charCount={roofTypeDetailsValue.length}
                error={errors.roofTypeDetails?.message}
                {...register("roofTypeDetails")}
              />
            </div>
          ) : null}
        </div>

        <TextareaField
          id="layout"
          label="Layout"
          required
          rows={3}
          maxLength={2000}
          placeholder="Describe property layout"
          disabled={isSubmitting}
          charCount={layoutValue.length}
          error={errors.layout?.message}
          {...register("layout")}
        />

        {/* Separate Section: Final Fire Exit Points */}
        <fieldset className="flex flex-col gap-4 rounded-xl border border-[#2e2e38] bg-[#141418] p-4 sm:p-5">
          <legend className="flex items-center gap-2 px-1 text-[15px] font-semibold tracking-tight text-white">
            <DoorOpen className="h-4 w-4 text-zinc-400" aria-hidden="true" />
            Final Fire Exit Points
          </legend>

          <TextInputField
            id="finalFireExitCount"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            label="Number of Final Fire Exits"
            required
            maxLength={3}
            placeholder="e.g. 2"
            enterKeyHint="next"
            disabled={isSubmitting}
            error={errors.finalFireExitCount?.message}
            {...register("finalFireExitCount")}
          />

          <TextareaField
            id="finalFireExitComments"
            label="Comments (unsatisfactory responses)"
            optionalTag
            rows={3}
            maxLength={2000}
            placeholder="Record any issues, obstructions, signage, or door defects"
            disabled={isSubmitting}
            charCount={finalFireExitCommentsValue.length}
            error={errors.finalFireExitComments?.message}
            {...register("finalFireExitComments")}
          />
        </fieldset>

        {/* Separate Section: Number of Staircases */}
        <fieldset className="flex flex-col gap-4 rounded-xl border border-[#2e2e38] bg-[#141418] p-4 sm:p-5">
          <legend className="flex items-center gap-2 px-1 text-[15px] font-semibold tracking-tight text-white">
            <ArrowUpDown className="h-4 w-4 text-zinc-400" aria-hidden="true" />
            Number of Staircases
          </legend>

          <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-3 min-[420px]:gap-3.5">
            <TextInputField
              id="totalStaircases"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              label="Total"
              required
              maxLength={3}
              placeholder="0"
              enterKeyHint="next"
              disabled={isSubmitting}
              error={errors.totalStaircases?.message}
              {...register("totalStaircases")}
            />

            <TextInputField
              id="internalStaircases"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              label="Internal"
              required
              maxLength={3}
              placeholder="0"
              enterKeyHint="next"
              disabled={isSubmitting}
              error={errors.internalStaircases?.message}
              {...register("internalStaircases")}
            />

            <TextInputField
              id="externalStaircases"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              label="External"
              required
              maxLength={3}
              placeholder="0"
              enterKeyHint="next"
              disabled={isSubmitting}
              error={errors.externalStaircases?.message}
              {...register("externalStaircases")}
            />
          </div>

          {staircaseSumInfo ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2a2a32] bg-[#18181d] px-3 py-2 text-xs">
              <span
                className={
                  staircaseSumInfo.matches
                    ? "text-emerald-400"
                    : "text-amber-300"
                }
              >
                {staircaseSumInfo.matches
                  ? `Internal (${staircaseSumInfo.internal}) + External (${staircaseSumInfo.external}) = Total (${staircaseSumInfo.total})`
                  : `Internal (${staircaseSumInfo.internal}) + External (${staircaseSumInfo.external}) = ${staircaseSumInfo.sum}${staircaseSumInfo.total !== null ? ` (Total is currently ${staircaseSumInfo.total})` : ""}`}
              </span>
              {!staircaseSumInfo.matches ? (
                <button
                  type="button"
                  onClick={() => {
                    setValue("totalStaircases", String(staircaseSumInfo.sum), {
                      shouldDirty: true,
                      shouldValidate: true,
                    });
                  }}
                  className="rounded-md border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 text-[11px] font-medium text-amber-200 transition-colors hover:bg-amber-900/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  Set total to {staircaseSumInfo.sum}
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <span className="text-[15px] font-medium leading-snug text-white">
              Staircase protection
              {totalStaircasesValue.trim() !== "0" ? (
                <span className="ml-1 text-red-400" aria-hidden="true">
                  *
                </span>
              ) : (
                <span className="ml-2 text-xs font-normal text-zinc-400">
                  Optional when total is 0
                </span>
              )}
            </span>
            <div
              className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2"
              role="radiogroup"
              aria-label="Staircase protection"
              aria-invalid={errors.staircaseProtection ? "true" : "false"}
              aria-describedby={
                errors.staircaseProtection ? "staircaseProtection-error" : undefined
              }
            >
              {STAIRCASE_PROTECTION_OPTIONS.map((option, index) => {
                const selected = staircaseProtectionValue === option;
                return (
                  <label
                    key={option}
                    className={`flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-400/70 ${
                      selected
                        ? "border-blue-400/70 bg-blue-950/30 text-white"
                        : "border-[#3c3c48] bg-[#2a2a32] text-zinc-200 hover:border-[#525263]"
                    }`}
                  >
                    <input
                      id={index === 0 ? "staircaseProtection" : undefined}
                      type="radio"
                      value={option}
                      disabled={isSubmitting}
                      className="h-4 w-4 shrink-0 accent-blue-400"
                      {...register("staircaseProtection")}
                    />
                    <span className="leading-snug">{option}</span>
                  </label>
                );
              })}
            </div>
            {errors.staircaseProtection?.message ? (
              <p
                id="staircaseProtection-error"
                className="flex items-start gap-1.5 text-xs font-medium leading-relaxed text-red-400"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{errors.staircaseProtection.message}</span>
              </p>
            ) : null}
          </div>

          <TextareaField
            id="staircaseComments"
            label="Additional comments and observations"
            optionalTag
            rows={3}
            maxLength={2000}
            placeholder="Record fire doors, enclosure integrity, lighting, handrails, or obstructions"
            disabled={isSubmitting}
            charCount={staircaseCommentsValue.length}
            error={errors.staircaseComments?.message}
            {...register("staircaseComments")}
          />
        </fieldset>

        <TextareaField
          id="present"
          label="Present"
          required
          rows={3}
          maxLength={2000}
          placeholder="List items present"
          disabled={isSubmitting}
          charCount={presentValue.length}
          error={errors.present?.message}
          {...register("present")}
        />

        <TextareaField
          id="notPresentOrNeedsFixing"
          label="Not Present / Needs Fixing"
          required
          rows={3}
          maxLength={2000}
          placeholder="List missing items or repairs required"
          disabled={isSubmitting}
          charCount={notPresentValue.length}
          error={errors.notPresentOrNeedsFixing?.message}
          {...register("notPresentOrNeedsFixing")}
        />

        <TextareaField
          id="notes"
          label="Notes"
          optionalTag
          rows={3}
          maxLength={3000}
          placeholder="Enter additional notes"
          disabled={isSubmitting}
          charCount={notesValue.length}
          error={errors.notes?.message}
          {...register("notes")}
        />

        {showRecipientField ? (
          <TextInputField
            id="recipientEmail"
            type="email"
            label="Recipient Email"
            optionalTag
            placeholder="Leave blank to use default configured email"
            autoComplete="email"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            hint="Override the default recipient address (comma-separated for multiple)."
            disabled={isSubmitting}
            error={errors.recipientEmail?.message}
            {...register("recipientEmail")}
          />
        ) : null}

        <div className="pt-1">
          <ImageUploader
            items={images}
            onItemsChange={setImages}
            disabled={isSubmitting}
            onAnnounce={announce}
          />
        </div>

        {/* Submission error alert */}
        {submitError ? (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-red-500/40 bg-red-950/35 p-4 text-sm text-red-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              <p className="min-w-0 break-words leading-relaxed">{submitError}</p>
            </div>
            {uploadStats.failed > 0 && uploadStats.active === 0 ? (
              <div className="flex flex-wrap gap-2 pl-6">
                <button
                  type="button"
                  onClick={handleRemoveFailedAndSubmit}
                  className="inline-flex min-h-[34px] items-center rounded-lg border border-red-400/40 bg-red-500/20 px-3 py-1.5 text-xs font-medium text-red-100 transition-colors hover:bg-red-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                >
                  Remove failed &amp; submit ({uploadStats.uploaded} photo
                  {uploadStats.uploaded === 1 ? "" : "s"})
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="pt-2">
          <button
            type="submit"
            disabled={submitButtonDisabled}
            className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-white px-5 py-3.5 text-[15px] font-semibold text-[#0f0f12] transition-colors hover:bg-zinc-200 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#18181d]"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Sending report...
              </>
            ) : uploadStats.active > 0 ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Uploading {uploadStats.uploaded} of {uploadStats.total} images...
              </>
            ) : (
              <>
                <Send className="h-4 w-4" aria-hidden="true" />
                Submit Report
                {uploadStats.uploaded > 0
                  ? ` (${uploadStats.uploaded} photo${uploadStats.uploaded === 1 ? "" : "s"})`
                  : ""}
              </>
            )}
          </button>
        </div>
      </form>

      {/* Single polite live region for dynamic error, upload & submit announcements */}
      <div className="visually-hidden" aria-live="polite" role="status">
        {liveMessage}
      </div>
    </section>
  );
}
