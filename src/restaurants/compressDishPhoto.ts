const MAX_BYTES = 100_000;
const MAX_EDGE = 800;
const MAX_INPUT_BYTES = 20_000_000;
const MAX_PIXELS = 40_000_000;

/** Compress locally; never sends the original or the result over the network. */
export async function compressDishPhoto(file: File): Promise<Blob> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > MAX_INPUT_BYTES || !file.size) {
    throw new Error('Unsupported image or image exceeds 20 MB');
  }
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > MAX_PIXELS) {
      throw new Error('Invalid image dimensions');
    }
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image compression unavailable');
    for (const reduction of [1, 0.8, 0.64, 0.5]) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale * reduction));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale * reduction));
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.75, 0.65, 0.55]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', quality));
        if (!blob || blob.type !== 'image/webp') throw new Error('WebP encoding unavailable');
        if (blob.size <= MAX_BYTES) return blob;
      }
    }
    throw new Error('Unable to compress image within 100 KB');
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}
