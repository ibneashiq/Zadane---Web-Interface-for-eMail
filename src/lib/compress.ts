import imageCompression from "browser-image-compression";
import { ALLOWED_IMAGE_MIME_TYPES, MAX_RAW_FILE_BYTES } from "./schema";
import { formatBytes, sanitizeFilename } from "./format";

export interface CompressionResult {
  file: File;
  width?: number;
  height?: number;
  contentType: string;
}

const HEIC_EXTENSIONS = [".heic", ".heif"];

export function isHeicFile(file: File): boolean {
  const lowerType = file.type.toLowerCase();
  if (lowerType === "image/heic" || lowerType === "image/heif") return true;
  const lowerName = file.name.toLowerCase();
  return HEIC_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
}

export function isSupportedImageFile(file: File): boolean {
  if (isHeicFile(file)) return true; // Attempt browser decode (Safari auto-converts)
  const lowerType = file.type.toLowerCase();
  if ((ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(lowerType)) return true;
  if (!lowerType && /\.(jpe?g|png|webp|gif)$/i.test(file.name)) return true;
  return false;
}

export function validateRawImageFile(file: File): string | null {
  if (file.size > MAX_RAW_FILE_BYTES) {
    return `"${file.name}" is ${formatBytes(file.size)} — maximum raw file size is ${formatBytes(MAX_RAW_FILE_BYTES)}.`;
  }
  if (!isSupportedImageFile(file)) {
    return `"${file.name}" is not a supported image format (JPEG, PNG, WebP, or GIF).`;
  }
  return null;
}

async function readImageDimensions(file: Blob): Promise<{ width?: number; height?: number }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      const dimensions = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return dimensions;
    } catch {
      return {};
    }
  }
  return {};
}

function replaceExtension(filename: string, nextExt: string): string {
  const safe = sanitizeFilename(filename);
  const dot = safe.lastIndexOf(".");
  const stem = dot > 0 ? safe.slice(0, dot) : safe;
  return `${stem}.${nextExt}`;
}

/**
 * Compresses and resizes an image client-side inside a Web Worker.
 * - Max dimension: 1920px
 * - Quality: 0.8 (JPEG/WebP friendly)
 * - Normalizes EXIF orientation so portrait photos render upright everywhere.
 * - Animated/small GIFs are passed through untouched to avoid losing animation.
 */
export async function compressImage(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<CompressionResult> {
  const lowerType = file.type.toLowerCase();

  if (lowerType === "image/gif" && file.size <= 3 * 1024 * 1024) {
    onProgress?.(100);
    const dims = await readImageDimensions(file);
    return {
      file,
      contentType: "image/gif",
      ...dims,
    };
  }

  // Output JPEG for photos (including PNGs > 1MB or HEIC) so email previews & sizes stay small.
  const targetType =
    lowerType === "image/png" && file.size <= 600 * 1024
      ? "image/png"
      : lowerType === "image/webp"
        ? "image/webp"
        : "image/jpeg";

  const ext = targetType === "image/png" ? "png" : targetType === "image/webp" ? "webp" : "jpg";

  try {
    const compressedBlob = await imageCompression(file, {
      maxSizeMB: 0.8,
      maxWidthOrHeight: 1920,
      initialQuality: 0.8,
      useWebWorker: true,
      fileType: targetType,
      preserveExif: false, // Redraws canvas using EXIF orientation so portrait photos stay upright
      onProgress: (p) => {
        if (typeof p === "number" && Number.isFinite(p)) {
          onProgress?.(Math.min(100, Math.max(0, Math.round(p))));
        }
      },
    });

    // If compression produced a larger file on an already-tiny supported image, keep the original.
    const shouldKeepOriginal =
      compressedBlob.size >= file.size &&
      (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(lowerType) &&
      file.size <= 1.5 * 1024 * 1024;

    const finalBlob = shouldKeepOriginal ? file : compressedBlob;
    const finalType = shouldKeepOriginal ? lowerType : finalBlob.type || targetType;
    const finalName = shouldKeepOriginal ? sanitizeFilename(file.name) : replaceExtension(file.name, ext);

    const outputFile = new File([finalBlob], finalName, {
      type: finalType,
      lastModified: file.lastModified,
    });

    const dims = await readImageDimensions(outputFile);
    onProgress?.(100);

    return {
      file: outputFile,
      contentType: finalType,
      ...dims,
    };
  } catch (error) {
    if (isHeicFile(file)) {
      throw new Error(
        `Your browser could not decode HEIC image "${file.name}". Please convert it to JPEG or upload directly from iOS Safari.`,
      );
    }

    // Fallback: if the original is a supported image within reasonable size, let it upload directly.
    if ((ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(lowerType) && file.size <= 10 * 1024 * 1024) {
      const dims = await readImageDimensions(file);
      onProgress?.(100);
      return {
        file,
        contentType: lowerType,
        ...dims,
      };
    }

    const message = error instanceof Error ? error.message : "Compression failed.";
    throw new Error(`Could not process "${file.name}": ${message}`);
  }
}
