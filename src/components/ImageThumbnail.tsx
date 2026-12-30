"use client";

import { memo } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  GripVertical,
  Loader2,
  RotateCw,
  X,
} from "lucide-react";
import { formatBytes } from "@/lib/format";
import type { LocalImageItem } from "@/types/assessment";

interface ImageThumbnailProps {
  item: LocalImageItem;
  index: number;
  totalCount: number;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
  onMove: (id: string, direction: "up" | "down") => void;
  reorderDisabled?: boolean;
}

function ImageThumbnailComponent({
  item,
  index,
  totalCount,
  onRemove,
  onRetry,
  onMove,
  reorderDisabled = false,
}: ImageThumbnailProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id, disabled: reorderDisabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const statusTone =
    item.status === "uploaded"
      ? "success"
      : item.status === "error"
        ? "error"
        : item.status === "compressing"
          ? "compressing"
          : "uploading";

  const statusLabel =
    item.status === "queued"
      ? "Queued"
      : item.status === "compressing"
        ? item.progress > 0 && item.progress < 100
          ? `Compressing ${item.progress}%`
          : "Compressing..."
        : item.status === "uploading"
          ? `Uploading ${item.progress}%`
          : item.status === "uploaded"
            ? "Uploaded"
            : "Failed";

  const progressValue =
    item.status === "queued"
      ? undefined
      : item.status === "uploaded"
        ? 100
        : item.status === "error"
          ? 100
          : item.progress > 0
            ? item.progress
            : undefined;

  const sizeInfo =
    item.compressedSize && item.compressedSize < item.originalSize
      ? `${formatBytes(item.originalSize)} → ${formatBytes(item.compressedSize)}`
      : formatBytes(item.compressedSize ?? item.originalSize);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative flex flex-col overflow-hidden rounded-xl border bg-[#1f1f26] transition-shadow ${
        isDragging
          ? "z-30 border-blue-400/80 shadow-2xl shadow-black/70 ring-2 ring-blue-400/40"
          : item.status === "error"
            ? "border-red-500/60"
            : item.status === "uploaded"
              ? "border-[#32323c] hover:border-[#464655]"
              : "border-[#3c3c48]"
      }`}
    >
      {/* Image preview */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#141418]">
        <img
          src={item.previewUrl}
          alt={`Photo ${index + 1}: ${item.filename}`}
          loading="lazy"
          decoding="async"
          className={`h-full w-full object-cover transition-opacity ${
            item.status === "uploading" || item.status === "compressing"
              ? "opacity-75"
              : item.status === "error"
                ? "opacity-50"
                : "opacity-100"
          }`}
        />

        {/* Top bar overlay: index + drag handle + remove */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-1 bg-gradient-to-b from-black/75 via-black/35 to-transparent p-2">
          <div className="pointer-events-auto flex items-center gap-1">
            <span className="rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white backdrop-blur-sm">
              #{index + 1}
            </span>
            {!reorderDisabled ? (
              <button
                type="button"
                aria-label={`Drag to reorder photo ${index + 1}`}
                className="flex h-8 w-8 cursor-grab touch-none items-center justify-center rounded-md bg-black/65 text-zinc-200 transition-colors hover:bg-black/85 hover:text-white active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 sm:h-7 sm:w-7"
                {...attributes}
                {...listeners}
              >
                <GripVertical className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => onRemove(item.id)}
            aria-label={`Remove photo ${index + 1} (${item.filename})`}
            className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-md bg-black/65 text-zinc-200 transition-colors hover:bg-red-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 sm:h-7 sm:w-7"
          >
            <X className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Status badge bottom-left */}
        <div className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[11px] font-medium backdrop-blur-sm">
          {item.status === "uploaded" ? (
            <CheckCircle2 className="h-3 w-3 text-emerald-400" aria-hidden="true" />
          ) : item.status === "error" ? (
            <AlertTriangle className="h-3 w-3 text-red-400" aria-hidden="true" />
          ) : (
            <Loader2 className="h-3 w-3 animate-spin text-blue-400" aria-hidden="true" />
          )}
          <span
            className={
              item.status === "uploaded"
                ? "text-emerald-300"
                : item.status === "error"
                  ? "text-red-300"
                  : item.status === "compressing"
                    ? "text-amber-300"
                    : "text-blue-200"
            }
          >
            {statusLabel}
          </span>
        </div>
      </div>

      {/* Native <progress> bar */}
      <progress
        className="upload-progress rounded-none"
        max={100}
        value={progressValue}
        data-tone={statusTone}
        aria-label={`Upload progress for ${item.filename}`}
      />

      {/* Footer metadata & actions */}
      <div className="flex flex-col gap-1.5 p-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-zinc-100" title={item.filename}>
              {item.filename}
            </p>
            <p className="truncate text-[11px] tabular-nums text-zinc-400">
              {sizeInfo}
            </p>
          </div>

          {!reorderDisabled && totalCount > 1 ? (
            <div className="flex shrink-0 items-center gap-1 sm:gap-0.5">
              <button
                type="button"
                onClick={() => onMove(item.id, "up")}
                disabled={index === 0}
                aria-label={`Move photo ${index + 1} earlier`}
                className="flex h-8 w-8 items-center justify-center rounded border border-[#32323c] bg-[#2a2a32] text-zinc-300 transition-colors hover:border-[#4c4c5c] hover:text-white disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 sm:h-6 sm:w-6"
              >
                <ArrowUp className="h-3.5 w-3.5 sm:h-3 sm:w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onMove(item.id, "down")}
                disabled={index === totalCount - 1}
                aria-label={`Move photo ${index + 1} later`}
                className="flex h-8 w-8 items-center justify-center rounded border border-[#32323c] bg-[#2a2a32] text-zinc-300 transition-colors hover:border-[#4c4c5c] hover:text-white disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 sm:h-6 sm:w-6"
              >
                <ArrowDown className="h-3.5 w-3.5 sm:h-3 sm:w-3" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>

        {item.status === "error" ? (
          <div className="flex flex-col gap-1.5 rounded-md border border-red-500/30 bg-red-950/35 p-2">
            <p className="break-words text-[11px] leading-snug text-red-300">
              {item.error || "Upload failed."}
            </p>
            <button
              type="button"
              onClick={() => onRetry(item.id)}
              className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded bg-red-500/20 px-2.5 py-1.5 text-[11px] font-medium text-red-200 transition-colors hover:bg-red-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 sm:min-h-[28px] sm:px-2 sm:py-1"
            >
              <RotateCw className="h-3 w-3" aria-hidden="true" />
              Retry upload
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export const ImageThumbnail = memo(ImageThumbnailComponent);
