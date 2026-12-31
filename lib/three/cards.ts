/**
 * Pure placement maths for the 3D shelf, kept free of three.js so it can be
 * unit-tested in node. The renderer only ever consumes the positions here.
 */

export const CARD_WIDTH = 1.6;
export const CARD_HEIGHT = 1.0;
export const GAP_X = 0.36;
export const GAP_Y = 0.58;
export const PER_ROW = 5;

export type CardPosition = { x: number; y: number; z: number };

/**
 * Rows of five, each row centred on x = 0 and the whole block centred on the
 * origin, so the camera can sit on the z axis and every card is on screen.
 */
export function layoutCards(count: number): CardPosition[] {
  if (!Number.isFinite(count) || count <= 0) return [];

  const total = Math.floor(count);
  const rows = Math.ceil(total / PER_ROW);
  const stepX = CARD_WIDTH + GAP_X;
  const stepY = CARD_HEIGHT + GAP_Y;
  const out: CardPosition[] = [];

  for (let i = 0; i < total; i += 1) {
    const row = Math.floor(i / PER_ROW);
    const slot = i % PER_ROW;
    const inThisRow = Math.min(PER_ROW, total - row * PER_ROW);
    const rowWidth = inThisRow * CARD_WIDTH + (inThisRow - 1) * GAP_X;

    out.push({
      x: -rowWidth / 2 + CARD_WIDTH / 2 + slot * stepX,
      y: ((rows - 1) / 2 - row) * stepY,
      z: 0,
    });
  }

  return out;
}

/** Distance the camera needs to sit back so the widest row fits the frustum. */
export function cameraDepth(count: number, aspect = 16 / 9, fov = 52): number {
  const positions = layoutCards(count);
  if (positions.length === 0) return 5;

  const widest = Math.max(...positions.map((p) => p.x)) + CARD_WIDTH / 2;
  const tallest = Math.max(...positions.map((p) => p.y)) + CARD_HEIGHT / 2;

  const visibleWidth = Math.max(widest * 2 + CARD_WIDTH, 4);
  const visibleHeight = Math.max(tallest * 2 + CARD_HEIGHT, 3);

  const halfFov = (fov / 2) * (Math.PI / 180);
  const byHeight = visibleHeight / 2 / Math.tan(halfFov);
  const byWidth = visibleWidth / 2 / (Math.tan(halfFov) * Math.max(aspect, 0.4));

  return Math.max(4.2, byHeight, byWidth);
}

/** Hard-wraps a title for the card canvas; no measurement, so it stays testable. */
export function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = word.length > maxChars ? word.slice(0, Math.max(1, maxChars - 1)) + "…" : word;
    if (lines.length === maxLines) break;
  }

  if (current && lines.length < maxLines) lines.push(current);
  return lines.slice(0, maxLines);
}

export type CardFace = {
  kind: string;
  title: string;
  meta: string;
};

/** Everything the canvas needs, decided outside the renderer. */
export function cardFace(doc: {
  title: string;
  kind: string;
  pageCount: number;
  chunkCount: number;
}): CardFace {
  const meta: string[] = [];
  if (doc.kind === "pdf" && doc.pageCount > 0) meta.push(`${doc.pageCount}p`);
  if (doc.kind === "pptx" && doc.pageCount > 0) meta.push(`${doc.pageCount} slides`);
  meta.push(`${doc.chunkCount} chunks`);
  return { kind: doc.kind, title: doc.title, meta: meta.join(" · ") };
}
