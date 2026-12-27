const MAX_IMAGE_DIMENSION = 1800;
const COMPRESS_SIZE_THRESHOLD = 900 * 1024; // 900 KB
const JPEG_QUALITY = 0.82;

function isCompressibleImage(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  const name = file.name.toLowerCase();
  return (
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/png' ||
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg') ||
    name.endsWith('.png')
  );
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Image decode failed'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

export async function compressImageIfNeeded(
  file: File,
): Promise<{ file: File; compressed: boolean }> {
  if (!isCompressibleImage(file)) {
    return { file, compressed: false };
  }

  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource;
    let closeBitmap: (() => void) | null = null;

    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file);
      sourceWidth = bitmap.width;
      sourceHeight = bitmap.height;
      drawSource = bitmap;
      closeBitmap = () => bitmap.close();
    } else {
      const img = await loadImageElement(file);
      sourceWidth = img.naturalWidth;
      sourceHeight = img.naturalHeight;
      drawSource = img;
    }

    if (sourceWidth <= 0 || sourceHeight <= 0) {
      closeBitmap?.();
      return { file, compressed: false };
    }

    const longestSide = Math.max(sourceWidth, sourceHeight);
    const needsResize = longestSide > MAX_IMAGE_DIMENSION;
    const needsReencode = file.size > COMPRESS_SIZE_THRESHOLD;

    if (!needsResize && !needsReencode) {
      closeBitmap?.();
      return { file, compressed: false };
    }

    const scale = needsResize ? MAX_IMAGE_DIMENSION / longestSide : 1;
    const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
    const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      closeBitmap?.();
      return { file, compressed: false };
    }

    // White background so transparent PNGs remain crisp when converted to JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(drawSource, 0, 0, targetWidth, targetHeight);
    closeBitmap?.();

    const blob = await canvasToBlob(canvas, JPEG_QUALITY);
    if (!blob || blob.size === 0 || blob.size >= file.size) {
      return { file, compressed: false };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'cours';
    const compressedFile = new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });

    return { file: compressedFile, compressed: true };
  } catch {
    return { file, compressed: false };
  }
}
