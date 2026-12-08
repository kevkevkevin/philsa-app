export async function readImage(request: Request, limit: number) {
  if (!request.body || Number(request.headers.get("Content-Length")) > limit) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}
export const imageUploadLimit = 4 * 1024 * 1024;
export const imageMimeTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageMimeType = (typeof imageMimeTypes)[number];
export const imageExtensions: Record<ImageMimeType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export function matchesImageType(bytes: Uint8Array, type: ImageMimeType) {
  if (bytes.length < 16) return false;
  if (type === "image/jpeg") return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (type === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
  const decoder = new TextDecoder();
  return decoder.decode(bytes.slice(0, 4)) === "RIFF" && decoder.decode(bytes.slice(8, 12)) === "WEBP";
}

