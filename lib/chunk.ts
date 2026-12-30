/**
 * Turns raw document text into overlapping windows that are small enough to
 * embed and specific enough to retrieve. Windows are exact strides, so a
 * sentence split across two chunks is still recoverable from either side.
 */

export type Chunk = {
  index: number;
  text: string;
  start: number;
  end: number;
};

export const CHUNK_SIZE = 1200;
export const CHUNK_OVERLAP = 200;

/** Rough page estimate for parsers that report no page count. */
export const CHARS_PER_PAGE = 3000;

export function normaliseText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ ]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function chunkText(
  raw: string,
  options: { size?: number; overlap?: number } = {},
): Chunk[] {
  const text = normaliseText(raw);
  if (!text) return [];

  const size = Math.max(200, Math.floor(options.size ?? CHUNK_SIZE));
  const overlap = Math.min(
    Math.max(0, Math.floor(options.overlap ?? CHUNK_OVERLAP)),
    Math.floor(size / 2),
  );
  const stride = size - overlap;

  const chunks: Chunk[] = [];
  for (let start = 0; start < text.length; start += stride) {
    const end = Math.min(start + size, text.length);
    const body = text.slice(start, end);
    if (body.trim().length > 0) {
      chunks.push({ index: chunks.length, text: body, start, end });
    }
    if (end === text.length) break;
  }

  return chunks;
}

export function estimatePages(charCount: number): number {
  return Math.max(1, Math.round(charCount / CHARS_PER_PAGE));
}

/** First line of a chunk, used as the citation label when a doc has no headings. */
export function chunkLabel(text: string, maxLength = 90): string {
  const line = normaliseText(text).split("\n")[0]?.trim() ?? "";
  if (line.length <= maxLength) return line;
  return `${line.slice(0, maxLength).trimEnd()}…`;
}
