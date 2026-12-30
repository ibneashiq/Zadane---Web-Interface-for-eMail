import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Calendar, Images, MapPin, ShieldAlert } from "lucide-react";
import { loadReportManifest } from "@/lib/storage";
import { formatBytes, formatReportTimestamp } from "@/lib/format";
import { GalleryClient } from "@/components/GalleryClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface GalleryPageProps {
  params: Promise<{ reportId: string }>;
}

function riskBadgeClass(rating: string): string {
  switch (rating.toLowerCase()) {
    case "critical":
      return "border-red-500/40 bg-red-950/60 text-red-300";
    case "high":
      return "border-orange-500/40 bg-orange-950/60 text-orange-300";
    case "medium":
      return "border-amber-500/40 bg-amber-950/60 text-amber-300";
    case "low":
      return "border-emerald-500/40 bg-emerald-950/60 text-emerald-300";
    default:
      return "border-zinc-700 bg-zinc-800 text-zinc-300";
  }
}

export default async function GalleryPage({ params }: GalleryPageProps) {
  const { reportId } = await params;
  const manifest = await loadReportManifest(reportId);

  if (!manifest) {
    notFound();
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-6xl py-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] sm:py-10 lg:pl-[max(2rem,env(safe-area-inset-left))] lg:pr-[max(2rem,env(safe-area-inset-right))]">
      <div className="mb-5 sm:mb-6">
        <Link
          href="/"
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to assessment form
        </Link>
      </div>

      <header className="mb-6 rounded-2xl border border-[#32323c] bg-[#18181d] p-4 min-[420px]:p-5 sm:mb-8 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Fire Risk Assessment Photo Gallery
            </p>
            <h1 className="mt-1.5 break-words text-[clamp(1.375rem,4vw,1.875rem)] font-bold leading-tight tracking-tight text-white">
              {manifest.client}
            </h1>
            <p className="mt-2 flex items-start gap-1.5 break-words text-sm text-zinc-300">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
              <span className="min-w-0">{manifest.address}</span>
            </p>
          </div>

          {manifest.overallRiskRating ? (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${riskBadgeClass(
                manifest.overallRiskRating,
              )}`}
            >
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              {manifest.overallRiskRating} Risk
            </span>
          ) : null}
        </div>

        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 border-t border-[#2a2a32] pt-4 text-xs text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            {formatReportTimestamp(manifest.submittedAt)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Images className="h-3.5 w-3.5" aria-hidden="true" />
            {manifest.totalImages} photo{manifest.totalImages === 1 ? "" : "s"} ({formatBytes(manifest.totalSizeBytes)})
          </span>
          <span>Property Type: {manifest.propertyType}</span>
          <span className="font-mono text-zinc-500">
            Ref {manifest.reportId.slice(0, 8).toUpperCase()}
          </span>
        </div>
      </header>

      {manifest.images.length > 0 ? (
        <GalleryClient images={manifest.images} />
      ) : (
        <div className="rounded-2xl border border-[#32323c] bg-[#18181d] p-12 text-center text-sm text-zinc-400">
          No photographs were included in this report.
        </div>
      )}
    </main>
  );
}
