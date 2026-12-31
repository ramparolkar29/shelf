import { unzipSync, strFromU8 } from "fflate";

export type SlideDeck = {
  /** Text of each slide that carries content, in presentation order. */
  slides: string[];
  /** Total number of slide files in the deck, empty ones included. */
  slideCount: number;
};

function unescapeXml(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function slideText(slideXml: string): string {
  const lines: string[] = [];
  for (const paragraph of slideXml.matchAll(/<a:p(?:\s[^>]*)?>([\s\S]*?)<\/a:p>/g)) {
    const runs = [...paragraph[1].matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)].map((run) =>
      unescapeXml(run[1]).replace(/\s+/g, " ").trim(),
    );
    const line = runs.join("").trim();
    if (line) lines.push(line);
  }
  return lines.join("\n");
}

/**
 * Presentation order lives in ppt/presentation.xml's slide id list, whose
 * r:id entries map through the relationships file to slide parts. Filenames
 * alone are numbered by creation, which can drift from the deck's order.
 */
function slideFilePaths(zip: Record<string, Uint8Array>): string[] {
  const parts = Object.keys(zip).filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path));
  if (parts.length === 0) return [];

  try {
    const targets = new Map<string, string>();
    const rels = strFromU8(zip["ppt/_rels/presentation.xml.rels"]);
    for (const rel of rels.matchAll(/<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
      const raw = rel[2].replace(/^\//, "");
      // Relationship targets resolve against the part's own directory (ppt/),
      // so decks store "slides/slide1.xml", not "ppt/slides/slide1.xml".
      const target = raw.startsWith("ppt/") ? raw : `ppt/${raw}`;
      if (/^ppt\/slides\/slide\d+\.xml$/.test(target)) targets.set(rel[1], target);
    }

    const presentation = strFromU8(zip["ppt/presentation.xml"]);
    const ordered: string[] = [];
    for (const slideId of presentation.matchAll(/<p:sldId\b[^>]*r:id="([^"]+)"/g)) {
      const target = targets.get(slideId[1]);
      if (target) ordered.push(target);
    }
    if (ordered.length > 0) return ordered;
  } catch {
    // A malformed or missing ordering file falls through to filename order.
  }

  return parts.sort(
    (a, b) => Number(a.match(/(\d+)/)?.[1] ?? 0) - Number(b.match(/(\d+)/)?.[1] ?? 0),
  );
}

export function extractPptxText(bytes: Uint8Array): SlideDeck {
  const zip = unzipSync(bytes);
  const paths = slideFilePaths(zip);
  const slides: string[] = [];

  for (const path of paths) {
    const text = slideText(strFromU8(zip[path]));
    if (text) slides.push(text);
  }

  return { slides, slideCount: paths.length };
}
