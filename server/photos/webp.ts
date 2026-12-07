export const MAX_PHOTO_BYTES = 100_000;
export const MAX_PHOTO_EDGE = 800;

export class PhotoError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}

const invalid = (): never => { throw new PhotoError(422, 'PHOTO_INVALID_WEBP'); };

/** Validate the stored bytes, not only their media type or object metadata.
 * Accept only a static WebP image, with well-formed chunk boundaries and a
 * single VP8/VP8L image. Reject metadata and animations from untrusted uploads.
 */
export function inspectWebP(bytes: Buffer) {
  if (bytes.length > MAX_PHOTO_BYTES) throw new PhotoError(413, 'PHOTO_TOO_LARGE');
  if (bytes.length < 26 || bytes.toString('ascii', 0, 4) !== 'RIFF' ||
    bytes.readUInt32LE(4) !== bytes.length - 8 || bytes.toString('ascii', 8, 12) !== 'WEBP') invalid();
  let extended: { width: number; height: number; alpha: boolean } | undefined;
  let image: { width: number; height: number; lossless: boolean } | undefined;
  let alpha = false;
  let offset = 12;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) invalid();
    const kind = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const start = offset + 8, end = start + size;
    if (end > bytes.length || end + (size & 1) > bytes.length ||
      ((size & 1) && bytes[end] !== 0)) invalid();
    if (kind === 'VP8X') {
      if (offset !== 12 || size !== 10 || (bytes[start] & ~0x10) !== 0 ||
          bytes.readUIntLE(start + 1, 3) !== 0) invalid();
      extended = { width: bytes.readUIntLE(start + 4, 3) + 1, height: bytes.readUIntLE(start + 7, 3) + 1, alpha: !!(bytes[start] & 0x10) };
    } else if (kind === 'ALPH') {
      if (!extended?.alpha || image || alpha || size < 2 || (bytes[start] & 0xc0) !== 0) invalid();
      alpha = true;
    } else if (kind === 'VP8 ') {
      if (image || size < 11 || (bytes[start] & 1) !== 0 || bytes[start + 3] !== 0x9d ||
        bytes[start + 4] !== 0x01 || bytes[start + 5] !== 0x2a) invalid();
      const firstPartition = bytes.readUIntLE(start, 3) >>> 5;
      if (firstPartition === 0 || firstPartition > size - 10) invalid();
      image = { width: bytes.readUInt16LE(start + 6) & 0x3fff, height: bytes.readUInt16LE(start + 8) & 0x3fff, lossless: false };
    } else if (kind === 'VP8L') {
      if (image || alpha || size < 6 || bytes[start] !== 0x2f) invalid();
      const bits = bytes.readUInt32LE(start + 1);
      if ((bits >>> 29) !== 0 || (extended && extended.alpha !== !!(bits & 0x10000000))) invalid();
      image = { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, lossless: true };
    } else invalid();
    offset = end + (size & 1);
  }
  if (!image || !image.width || !image.height ||
    (extended && (extended.width !== image.width || extended.height !== image.height || (!image.lossless && extended.alpha !== alpha)))) return invalid();
  if (image.width > MAX_PHOTO_EDGE || image.height > MAX_PHOTO_EDGE) throw new PhotoError(422, 'PHOTO_DIMENSIONS_LIMIT');
  return { width: image.width, height: image.height, bytes: bytes.length };
}
