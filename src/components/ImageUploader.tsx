"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { useDropzone } from "react-dropzone";
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import pLimit from "p-limit";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  CloudUpload,
  Info,
  RotateCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { compressImage, validateRawImageFile } from "@/lib/compress";
import { formatBytes, getFileFingerprint } from "@/lib/format";
import type { LocalImageItem, UploadUrlResponse } from "@/types/assessment";
import { ImageThumbnail } from "./ImageThumbnail";

const MAX_CONCURRENT_UPLOADS = 4;
const MAX_AUTO_RETRIES = 2;
const PAGE_SIZE = 24;
const ATTACHMENT_THRESHOLD_BYTES = 15 * 1024 * 1024;

interface NoticeBanner {
  id: string;
  tone: "warning" | "error" | "info";
  message: string;
}

interface ImageUploaderProps {
  items: LocalImageItem[];
  onItemsChange: (updater: (prev: LocalImageItem[]) => LocalImageItem[]) => void;
  disabled?: boolean;
  onAnnounce?: (message: string) => void;
}

function delayWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function uploadFileWithProgress(params: {
  url: string;
  file: File;
  contentType: string;
  signal: AbortSignal;
  onProgress: (percent: number) => void;
}): Promise<void> {
  const { url, file, contentType, signal, onProgress } = params;
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    xhr.setRequestHeader("Content-Type", contentType);

    const onAbort = () => {
      xhr.abort();
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      signal.removeEventListener("abort", onAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Storage upload failed (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      signal.removeEventListener("abort", onAbort);
      reject(new Error("Network error while uploading image to cloud storage."));
    };

    xhr.onabort = () => {
      signal.removeEventListener("abort", onAbort);
      reject(new DOMException("Aborted", "AbortError"));
    };

    xhr.send(file);
  });
}

class NonRetryableUploadError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

export function ImageUploader({
  items,
  onItemsChange,
  disabled = false,
  onAnnounce,
}: ImageUploaderProps) {
  const [notices, setNotices] = useState<NoticeBanner[]>([]);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [confirmClear, setConfirmClear] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const limitRef = useRef(pLimit(MAX_CONCURRENT_UPLOADS));
  const controllersRef = useRef<Map<string, AbortController>>(new Map());
  const objectUrlsRef = useRef<Map<string, string>>(new Map());
  const itemsRef = useRef<LocalImageItem[]>(items);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Revoke any object URLs removed externally (e.g. parent reset)
  useEffect(() => {
    const activeIds = new Set(items.map((item) => item.id));
    for (const [id, controller] of controllersRef.current.entries()) {
      if (!activeIds.has(id)) {
        controller.abort();
        controllersRef.current.delete(id);
      }
    }
    for (const [id, previewUrl] of objectUrlsRef.current.entries()) {
      if (!activeIds.has(id)) {
        URL.revokeObjectURL(previewUrl);
        objectUrlsRef.current.delete(id);
      }
    }
    if (items.length === 0) {
      setVisibleCount(PAGE_SIZE);
      setConfirmClear(false);
    }
  }, [items]);

  // Full cleanup on unmount to prevent mobile Safari/Chrome memory leaks
  useEffect(() => {
    const controllers = controllersRef.current;
    const objectUrls = objectUrlsRef.current;
    return () => {
      for (const controller of controllers.values()) {
        controller.abort();
      }
      controllers.clear();
      for (const url of objectUrls.values()) {
        URL.revokeObjectURL(url);
      }
      objectUrls.clear();
    };
  }, []);

  const addNotice = useCallback((tone: NoticeBanner["tone"], message: string) => {
    const id = crypto.randomUUID();
    setNotices((prev) => [...prev.slice(-3), { id, tone, message }]);
  }, []);

  const dismissNotice = useCallback((id: string) => {
    setNotices((prev) => prev.filter((notice) => notice.id !== id));
  }, []);

  const patchItem = useCallback(
    (id: string, patch: Partial<LocalImageItem>) => {
      onItemsChange((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      );
    },
    [onItemsChange],
  );

  const processItem = useCallback(
    (id: string, sourceFile: File, existingCompressed?: {
      file: File;
      contentType: string;
      width?: number;
      height?: number;
    }) => {
      // Abort any previous attempt for this id
      controllersRef.current.get(id)?.abort();
      const controller = new AbortController();
      controllersRef.current.set(id, controller);

      void limitRef.current(async () => {
        if (controller.signal.aborted) return;

        try {
          let compressed = existingCompressed;

          if (!compressed) {
            patchItem(id, {
              status: "compressing",
              progress: 0,
              error: undefined,
            });

            compressed = await compressImage(sourceFile, (percent) => {
              if (!controller.signal.aborted) {
                patchItem(id, { progress: percent });
              }
            });

            if (controller.signal.aborted) return;

            // Swap preview URL to lightweight compressed blob URL and free original blob URL
            const oldPreview = objectUrlsRef.current.get(id);
            const nextPreview = URL.createObjectURL(compressed.file);
            objectUrlsRef.current.set(id, nextPreview);
            if (oldPreview) {
              URL.revokeObjectURL(oldPreview);
            }

            patchItem(id, {
              compressedFile: compressed.file,
              compressedSize: compressed.file.size,
              contentType: compressed.contentType,
              width: compressed.width,
              height: compressed.height,
              previewUrl: nextPreview,
              filename: compressed.file.name,
            });
          }

          let lastError: Error | null = null;

          for (let attempt = 0; attempt <= MAX_AUTO_RETRIES; attempt++) {
            if (controller.signal.aborted) return;

            if (attempt > 0) {
              const backoffMs = attempt === 1 ? 1000 : 2500;
              patchItem(id, {
                status: "uploading",
                progress: 0,
                attempts: attempt + 1,
                error: undefined,
              });
              await delayWithAbort(backoffMs, controller.signal);
            } else {
              patchItem(id, {
                status: "uploading",
                progress: 0,
                attempts: 1,
                error: undefined,
              });
            }

            try {
              const urlRes = await fetch("/api/upload-url", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  filename: compressed.file.name,
                  contentType: compressed.contentType,
                  size: compressed.file.size,
                }),
                signal: controller.signal,
              });

              if (!urlRes.ok) {
                const payload = (await urlRes.json().catch(() => null)) as {
                  error?: string;
                  code?: string;
                } | null;
                const message =
                  payload?.error || `Failed to prepare upload (HTTP ${urlRes.status}).`;

                if (
                  urlRes.status === 400 ||
                  urlRes.status === 401 ||
                  urlRes.status === 403 ||
                  payload?.code === "STORAGE_NOT_CONFIGURED"
                ) {
                  throw new NonRetryableUploadError(message, payload?.code);
                }
                throw new Error(message);
              }

              const presign = (await urlRes.json()) as UploadUrlResponse;

              await uploadFileWithProgress({
                url: presign.uploadUrl,
                file: compressed.file,
                contentType: presign.contentType,
                signal: controller.signal,
                onProgress: (percent) => {
                  if (!controller.signal.aborted) {
                    patchItem(id, { progress: percent });
                  }
                },
              });

              if (controller.signal.aborted) return;

              patchItem(id, {
                status: "uploaded",
                progress: 100,
                key: presign.key,
                url: presign.publicUrl,
                contentType: presign.contentType,
                error: undefined,
              });
              return;
            } catch (err) {
              if (err instanceof DOMException && err.name === "AbortError") {
                return;
              }
              if (err instanceof NonRetryableUploadError) {
                throw err;
              }
              lastError = err instanceof Error ? err : new Error("Upload failed.");
            }
          }

          throw lastError ?? new Error("Upload failed after multiple attempts.");
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
          const message =
            error instanceof Error ? error.message : "Could not upload this image.";
          patchItem(id, {
            status: "error",
            progress: 0,
            error: message,
          });
          if (error instanceof NonRetryableUploadError && error.code === "STORAGE_NOT_CONFIGURED") {
            addNotice("error", message);
          }
        } finally {
          if (controllersRef.current.get(id) === controller) {
            controllersRef.current.delete(id);
          }
        }
      });
    },
    [addNotice, patchItem],
  );

  const enqueueFiles = useCallback(
    (incoming: File[]) => {
      if (disabled || incoming.length === 0) return;

      const existingFingerprints = new Set(itemsRef.current.map((item) => item.fingerprint));
      const newItems: LocalImageItem[] = [];
      let skippedDuplicates = 0;
      const rejectedMessages: string[] = [];

      for (const file of incoming) {
        const fingerprint = getFileFingerprint(file);
        if (existingFingerprints.has(fingerprint)) {
          skippedDuplicates += 1;
          continue;
        }

        const validationError = validateRawImageFile(file);
        if (validationError) {
          rejectedMessages.push(validationError);
          continue;
        }

        existingFingerprints.add(fingerprint);
        const id = crypto.randomUUID();
        const previewUrl = URL.createObjectURL(file);
        objectUrlsRef.current.set(id, previewUrl);

        newItems.push({
          id,
          fingerprint,
          file,
          previewUrl,
          filename: file.name,
          originalSize: file.size,
          status: "queued",
          progress: 0,
          attempts: 0,
        });
      }

      if (skippedDuplicates > 0) {
        addNotice(
          "warning",
          `Skipped ${skippedDuplicates} duplicate photo${skippedDuplicates === 1 ? "" : "s"} already in the list.`,
        );
      }

      if (rejectedMessages.length > 0) {
        const preview = rejectedMessages.slice(0, 2).join(" ");
        const extra =
          rejectedMessages.length > 2
            ? ` (+${rejectedMessages.length - 2} more skipped)`
            : "";
        addNotice("error", `${preview}${extra}`);
      }

      if (newItems.length === 0) return;

      onItemsChange((prev) => [...prev, ...newItems]);
      onAnnounce?.(
        `Added ${newItems.length} photo${newItems.length === 1 ? "" : "s"} to upload queue.`,
      );

      for (const item of newItems) {
        processItem(item.id, item.file);
      }
    },
    [addNotice, disabled, onAnnounce, onItemsChange, processItem],
  );

  const { getRootProps, getInputProps, isDragActive, isDragReject } = useDropzone({
    onDrop: (acceptedFiles) => {
      enqueueFiles(acceptedFiles);
    },
    accept: {
      "image/*": [],
    },
    multiple: true,
    // Intentionally NO maxFiles limit — truly unlimited photo uploads
    disabled,
    noKeyboard: false,
  });

  const handleCameraChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const files = event.target.files ? Array.from(event.target.files) : [];
      if (files.length > 0) {
        enqueueFiles(files);
      }
      // Reset so the user can take another photo immediately
      event.target.value = "";
    },
    [enqueueFiles],
  );

  const handleRemove = useCallback(
    (id: string) => {
      controllersRef.current.get(id)?.abort();
      controllersRef.current.delete(id);
      const previewUrl = objectUrlsRef.current.get(id);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        objectUrlsRef.current.delete(id);
      }
      onItemsChange((prev) => prev.filter((item) => item.id !== id));
    },
    [onItemsChange],
  );

  const handleRetry = useCallback(
    (id: string) => {
      const target = itemsRef.current.find((item) => item.id === id);
      if (!target) return;
      patchItem(id, { status: "queued", progress: 0, error: undefined });
      const existingCompressed =
        target.compressedFile && target.contentType
          ? {
              file: target.compressedFile,
              contentType: target.contentType,
              width: target.width,
              height: target.height,
            }
          : undefined;
      processItem(target.id, target.file, existingCompressed);
    },
    [patchItem, processItem],
  );

  const handleRetryAllFailed = useCallback(() => {
    const failed = itemsRef.current.filter((item) => item.status === "error");
    if (failed.length === 0) return;
    onAnnounce?.(`Retrying ${failed.length} failed photo${failed.length === 1 ? "" : "s"}.`);
    for (const item of failed) {
      handleRetry(item.id);
    }
  }, [handleRetry, onAnnounce]);

  const handleClearAll = useCallback(() => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    for (const controller of controllersRef.current.values()) {
      controller.abort();
    }
    controllersRef.current.clear();
    for (const url of objectUrlsRef.current.values()) {
      URL.revokeObjectURL(url);
    }
    objectUrlsRef.current.clear();
    onItemsChange(() => []);
    setConfirmClear(false);
    onAnnounce?.("Removed all photos.");
  }, [confirmClear, onAnnounce, onItemsChange]);

  const handleMove = useCallback(
    (id: string, direction: "up" | "down") => {
      onItemsChange((prev) => {
        const index = prev.findIndex((item) => item.id === id);
        if (index === -1) return prev;
        const nextIndex = direction === "up" ? index - 1 : index + 1;
        if (nextIndex < 0 || nextIndex >= prev.length) return prev;
        return arrayMove(prev, index, nextIndex);
      });
    },
    [onItemsChange],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      onItemsChange((prev) => {
        const oldIndex = prev.findIndex((item) => item.id === active.id);
        const newIndex = prev.findIndex((item) => item.id === over.id);
        if (oldIndex === -1 || newIndex === -1) return prev;
        return arrayMove(prev, oldIndex, newIndex);
      });
    },
    [onItemsChange],
  );

  const stats = useMemo(() => {
    let uploaded = 0;
    let active = 0;
    let failed = 0;
    let totalBytes = 0;
    for (const item of items) {
      if (item.status === "uploaded") uploaded += 1;
      else if (item.status === "error") failed += 1;
      else active += 1;
      totalBytes += item.compressedSize ?? item.originalSize;
    }
    const overallProgress =
      items.length > 0
        ? Math.round(
            items.reduce((sum, item) => {
              if (item.status === "uploaded") return sum + 100;
              if (item.status === "error") return sum + 0;
              return sum + item.progress;
            }, 0) / items.length,
          )
        : 0;
    return {
      total: items.length,
      uploaded,
      active,
      failed,
      totalBytes,
      overallProgress,
      usesGalleryMode: totalBytes > ATTACHMENT_THRESHOLD_BYTES,
    };
  }, [items]);

  const visibleItems = useMemo(
    () => items.slice(0, visibleCount),
    [items, visibleCount],
  );
  const remainingCount = items.length - visibleItems.length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[15px] font-medium text-white">Images</span>
        <span className="text-xs text-zinc-400">No photo count limit</span>
      </div>

      {/* Dropzone matching reference mockup */}
      <div
        {...getRootProps()}
        className={`group flex min-h-[144px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-8 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/70 ${
          disabled
            ? "cursor-not-allowed border-[#32323c] bg-[#1c1c23]/60 opacity-60"
            : isDragReject
              ? "border-red-400 bg-red-950/20"
              : isDragActive
                ? "border-blue-400 bg-blue-950/20"
                : "border-[#4b4b59] bg-[#1c1c23] hover:border-[#6e6e82] hover:bg-[#22222a]"
        }`}
      >
        <input {...getInputProps()} aria-label="Select multiple photos to upload" />
        <Upload
          className={`mb-2.5 h-6 w-6 transition-transform ${
            isDragActive
              ? "scale-110 text-blue-400"
              : "text-[#9ca3af] group-hover:text-zinc-200"
          }`}
          aria-hidden="true"
        />
        <p className="text-[15px] font-medium text-zinc-200">
          {isDragActive ? "Drop photos to start uploading" : "Tap to upload images"}
        </p>
        <p className="mt-1 text-xs text-zinc-400">
          Drag &amp; drop or select multiple photos · Auto-compressed for fast upload
        </p>
      </div>

      {/* Footer helper row + mobile camera button */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed text-zinc-400">
          Select multiple photos (JPEG, PNG, WebP, GIF · max 50 MB raw per photo)
        </p>
        <div className="flex items-center gap-2 sm:shrink-0">
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="visually-hidden"
            tabIndex={-1}
            onChange={handleCameraChange}
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#3c3c48] bg-[#2a2a32] px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-[#525263] hover:text-white disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 sm:min-h-[36px] sm:w-auto sm:px-3 sm:py-1.5"
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            Take photo
          </button>
        </div>
      </div>

      {/* Dismissible notices (duplicates, oversized raw files, storage config errors) */}
      {notices.length > 0 ? (
        <div className="flex flex-col gap-2" role="region" aria-label="Upload notifications">
          {notices.map((notice) => (
            <div
              key={notice.id}
              className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs leading-relaxed ${
                notice.tone === "error"
                  ? "border-red-500/40 bg-red-950/35 text-red-200"
                  : notice.tone === "warning"
                    ? "border-amber-500/40 bg-amber-950/30 text-amber-200"
                    : "border-blue-500/40 bg-blue-950/30 text-blue-200"
              }`}
            >
              <div className="flex min-w-0 items-start gap-2">
                {notice.tone === "error" ? (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="min-w-0 break-words">{notice.message}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissNotice(notice.id)}
                aria-label="Dismiss notification"
                className="shrink-0 rounded p-0.5 opacity-75 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* Overall upload progress & summary bar */}
      {items.length > 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-[#32323c] bg-[#141418] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-white">
                {stats.active > 0 ? (
                  <CloudUpload className="h-4 w-4 text-blue-400" aria-hidden="true" />
                ) : stats.failed > 0 ? (
                  <AlertTriangle className="h-4 w-4 text-amber-400" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                )}
                {stats.active > 0
                  ? `Uploading ${stats.uploaded} of ${stats.total} images...`
                  : `${stats.uploaded} of ${stats.total} uploaded`}
              </span>
              <span className="tabular-nums text-zinc-400">
                {formatBytes(stats.totalBytes)} compressed
              </span>
              {stats.failed > 0 ? (
                <span className="font-medium text-red-400">
                  {stats.failed} failed
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {stats.failed > 0 ? (
                <button
                  type="button"
                  onClick={handleRetryAllFailed}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-red-500/40 bg-red-950/40 px-2.5 py-1 text-xs font-medium text-red-200 transition-colors hover:bg-red-900/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                >
                  <RotateCw className="h-3 w-3" aria-hidden="true" />
                  Retry Failed ({stats.failed})
                </button>
              ) : null}

              <button
                type="button"
                disabled={disabled}
                onClick={handleClearAll}
                onBlur={() => setConfirmClear(false)}
                className={`inline-flex min-h-[30px] items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 ${
                  confirmClear
                    ? "border-red-500/60 bg-red-950/50 text-red-200 hover:bg-red-900/60"
                    : "border-[#32323c] bg-[#1f1f26] text-zinc-300 hover:border-[#4b4b59] hover:text-white"
                }`}
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                {confirmClear ? "Confirm clear all?" : "Clear all"}
              </button>
            </div>
          </div>

          <progress
            className="upload-progress"
            max={100}
            value={stats.overallProgress}
            data-tone={
              stats.failed > 0 && stats.active === 0
                ? "error"
                : stats.active === 0 && stats.uploaded === stats.total
                  ? "success"
                  : "uploading"
            }
            aria-label="Overall image upload progress"
          />

          <p className="text-[11px] text-zinc-400">
            {stats.usesGalleryMode
              ? "Unlimited Mode active (>15 MB): email will embed inline previews linked to full-resolution cloud photos + a Photo Gallery link."
              : "Direct attachment mode (≤15 MB): email will attach compressed photos directly and include cloud links."}
          </p>
        </div>
      ) : null}

      {/* Reorderable thumbnail grid */}
      {items.length > 0 ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={visibleItems.map((item) => item.id)}
            strategy={rectSortingStrategy}
          >
            <div
              className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 sm:grid-cols-3"
              aria-label="Uploaded photo previews"
            >
              {visibleItems.map((item, index) => (
                <ImageThumbnail
                  key={item.id}
                  item={item}
                  index={index}
                  totalCount={items.length}
                  onRemove={handleRemove}
                  onRetry={handleRetry}
                  onMove={handleMove}
                  reorderDisabled={disabled}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      ) : null}

      {/* Pagination for large uploads (>24 images) to keep DOM lightweight */}
      {remainingCount > 0 ? (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
            className="min-h-[38px] rounded-lg border border-[#3c3c48] bg-[#2a2a32] px-4 py-2 text-xs font-medium text-zinc-100 transition-colors hover:border-[#525263] hover:bg-[#32323c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            Show {Math.min(PAGE_SIZE, remainingCount)} more ({remainingCount} remaining)
          </button>
          {remainingCount > PAGE_SIZE ? (
            <button
              type="button"
              onClick={() => setVisibleCount(items.length)}
              className="min-h-[38px] rounded-lg border border-[#32323c] bg-transparent px-4 py-2 text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              Show all ({items.length})
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
