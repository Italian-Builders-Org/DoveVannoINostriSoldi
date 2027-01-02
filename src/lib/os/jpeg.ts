import { PICTURE_MAX_BYTES } from "@/lib/os/jpeg-limit";

/**
 * The browser shrinks every picture and turns it into JPEG. The server does not
 * trust that: it accepts JPEG only, and drops every block that can carry
 * position, device or comments (EXIF, XMP, IPTC), keeping what is needed to draw.
 */
const MAX_SIDE = 4_000;

export type CleanPicture = Readonly<{ bytes: Buffer; width: number; height: number }>;

export function cleanJpeg(input: Uint8Array): CleanPicture | null {
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (data.length < 100 || data.length > PICTURE_MAX_BYTES || data[0] !== 0xff || data[1] !== 0xd8) return null;
  const kept: Buffer[] = [data.subarray(0, 2)];
  let size: { width: number; height: number } | null = null;
  let at = 2;
  while (at + 4 <= data.length) {
    if (data[at] !== 0xff) return null;
    const marker = data[at + 1]!;
    if (marker === 0xff) { at += 1; continue; }
    const length = data.readUInt16BE(at + 2);
    const end = at + 2 + length;
    if (length < 2 || end > data.length) return null;
    if (marker === 0xda) {
      // From here on there are pixels, up to the end marker: anything after it is dropped.
      const stop = data.lastIndexOf(Buffer.from([0xff, 0xd9]));
      if (!size || stop < end) return null;
      // Progressive files repeat tables between scans; metadata blocks are not allowed there.
      for (let i = end; i < stop; i += 1) {
        if (data[i] === 0xff && (data[i + 1]! >= 0xe1 && data[i + 1]! <= 0xef || data[i + 1] === 0xfe)) return null;
      }
      kept.push(data.subarray(at, stop + 2));
      return { bytes: Buffer.concat(kept), ...size };
    }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      if (length < 8) return null;
      size = { height: data.readUInt16BE(at + 5), width: data.readUInt16BE(at + 7) };
      if (!size.width || !size.height || size.width > MAX_SIDE || size.height > MAX_SIDE) return null;
    }
    const metadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!metadata) kept.push(data.subarray(at, end));
    at = end;
  }
  return null;
}
