"use client";

import { useCallback, useEffect, useRef, useState, type TouchEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  X,
} from "lucide-react";
import { formatBytes } from "@/lib/format";
import type { UploadedImageRecord } from "@/types/assessment";

interface GalleryClientProps {
  images: UploadedImageRecord[];
}

const GALLERY_PAGE_SIZE = 36;

export function GalleryClient({ images }: GalleryClientProps) {
  const [visibleCount, setVisibleCount] = useState(GALLERY_PAGE_SIZE);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const visibleImages = images.slice(0, visibleCount);
  const remaining = images.length - visibleImages.length;

  const closeLightbox = useCallback(() => setActiveIndex(null), []);
  const showPrev = useCallback(() => {
    setActiveIndex((prev) =>
      prev === null ? null : (prev - 1 + images.length) % images.length,
    );
  }, [images.length]);
  const showNext = useCallback(() => {
    setActiveIndex((prev) =>
      prev === null ? null : (prev + 1) % images.length,
    );
  }, [images.length]);

  useEffect(() => {
    if (activeIndex === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeLightbox();
      else if (event.key === "ArrowLeft") showPrev();
      else if (event.key === "ArrowRight") showNext();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, closeLightbox, showNext, showPrev]);

  const handleTouchStart = useCallback((event: TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = event.changedTouches[0]?.clientX ?? null;
  }, []);

  const handleTouchEnd = useCallback(
    (event: TouchEvent<HTMLDivElement>) => {
      if (images.length <= 1 || touchStartXRef.current === null) return;
      const endX = event.changedTouches[0]?.clientX ?? touchStartXRef.current;
      const deltaX = endX - touchStartXRef.current;
      touchStartXRef.current = null;
      if (Math.abs(deltaX) < 50) return;
      if (deltaX < 0) showNext();
      else showPrev();
    },
    [images.length, showNext, showPrev],
  );

  const activeImage = activeIndex !== null ? images[activeIndex] : null;

  return (
    <>
      <div className="grid grid-cols-1 gap-3.5 min-[440px]:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
        {visibleImages.map((img, index) => (
          <figure
            key={img.id || img.key}
            className="flex flex-col overflow-hidden rounded-xl border border-[#32323c] bg-[#18181d]"
          >
            <button
              type="button"
              onClick={() => setActiveIndex(index)}
              className="group relative aspect-[4/3] w-full overflow-hidden bg-[#111115] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400"
              aria-label={`Open photo ${index + 1}: ${img.filename}`}
            >
              <img
                src={img.url}
                alt={`Photo ${index + 1}: ${img.filename}`}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
              />
              <span className="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white backdrop-blur-sm">
                #{index + 1}
              </span>
            </button>
            <figcaption className="flex items-center justify-between gap-2 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-zinc-100" title={img.filename}>
                  {img.filename}
                </p>
                <p className="text-[11px] tabular-nums text-zinc-400">
                  {formatBytes(img.size)}
                  {img.width && img.height ? ` · ${img.width}×${img.height}` : ""}
                </p>
              </div>
              <a
                href={img.url}
                download={img.filename}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open or download ${img.filename}`}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#32323c] bg-[#2a2a32] text-zinc-200 transition-colors hover:border-[#525263] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 sm:h-8 sm:w-8"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </figcaption>
          </figure>
        ))}
      </div>

      {remaining > 0 ? (
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + GALLERY_PAGE_SIZE)}
            className="min-h-[42px] rounded-lg border border-[#3c3c48] bg-[#2a2a32] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#32323c]"
          >
            Load {Math.min(GALLERY_PAGE_SIZE, remaining)} more ({remaining} remaining)
          </button>
          {remaining > GALLERY_PAGE_SIZE ? (
            <button
              type="button"
              onClick={() => setVisibleCount(images.length)}
              className="min-h-[42px] rounded-lg border border-[#32323c] px-5 py-2 text-sm font-medium text-zinc-300 transition-colors hover:text-white"
            >
              Show all ({images.length})
            </button>
          ) : null}
        </div>
      ) : null}

      {activeImage && activeIndex !== null ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Photo ${activeIndex + 1} of ${images.length}`}
          className="fixed inset-0 z-50 flex flex-col bg-black/95 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] backdrop-blur-sm sm:p-5"
          onClick={closeLightbox}
        >
          <div
            className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 pb-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">
                #{activeIndex + 1} · {activeImage.filename}
              </p>
              <p className="text-xs text-zinc-400">
                {activeIndex + 1} of {images.length} · {formatBytes(activeImage.size)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <a
                href={activeImage.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-white hover:bg-zinc-800 sm:h-9"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden min-[380px]:inline">Full size</span>
              </a>
              <button
                type="button"
                onClick={closeLightbox}
                aria-label="Close photo viewer"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 hover:text-white sm:h-9 sm:w-9"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            className="relative flex flex-1 items-center justify-center overflow-hidden"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {images.length > 1 ? (
              <button
                type="button"
                onClick={showPrev}
                aria-label="Previous photo"
                className="absolute left-2 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-zinc-700 bg-black/75 text-white hover:bg-zinc-900"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : null}

            <img
              src={activeImage.url}
              alt={activeImage.filename}
              className="max-h-[82dvh] max-w-full rounded-lg object-contain"
            />

            {images.length > 1 ? (
              <button
                type="button"
                onClick={showNext}
                aria-label="Next photo"
                className="absolute right-2 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-zinc-700 bg-black/75 text-white hover:bg-zinc-900"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
