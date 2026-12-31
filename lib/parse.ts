import "server-only";
import { getDocumentProxy, extractText } from "unpdf";
import mammoth from "mammoth";
import { MIN_DOC_CHARS } from "@/lib/env";
import { normaliseText } from "@/lib/chunk";
import { extractPptxText } from "@/lib/pptx";

export type DocKind = "pdf" | "text" | "docx" | "pptx";

export type ParsedDoc = {
  text: string;
  pageCount: number;
  kind: DocKind;
};

export class EmptyFileError extends Error {
  constructor() {
    super("That file is empty.");
    this.name = "EmptyFileError";
  }
}

export class UnsupportedFileError extends Error {
  constructor() {
    super("Only PDF, TXT, MD, DOCX and PPTX files can be added to a shelf.");
    this.name = "UnsupportedFileError";
  }
}

export class NoTextError extends Error {
  constructor() {
    super(
      "No readable text found. Scanned or image-only files need to be exported as text-based PDFs first.",
    );
    this.name = "NoTextError";
  }
}

const EXTENSIONS: Record<string, DocKind> = {
  pdf: "pdf",
  txt: "text",
  md: "text",
  markdown: "text",
  docx: "docx",
  pptx: "pptx",
};

const MIME_FOR_KIND: Record<DocKind, (mime: string) => boolean> = {
  pdf: (mime) => mime === "application/pdf",
  text: (mime) => mime.startsWith("text/") || mime === "application/json",
  docx: (mime) => mime.includes("word") || mime.includes("officedocument"),
  pptx: (mime) => mime.includes("presentation") || mime.includes("officedocument"),
};

export function kindOf(fileName: string): DocKind | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  return EXTENSIONS[ext] ?? null;
}

/**
 * Extension decides the kind, and a mismatched MIME type is treated as a lie:
 * browsers and download tools frequently rename `.exe` to `.pdf`.
 */
export function accepts(fileName: string, mime: string): boolean {
  const kind = kindOf(fileName);
  if (!kind) return false;
  const declared = (mime ?? "").trim().toLowerCase();
  if (!declared || declared === "application/octet-stream") return true;
  return MIME_FOR_KIND[kind](declared);
}

export function assertReadable(text: string): string {
  const clean = normaliseText(text);
  if (clean.length < MIN_DOC_CHARS) throw new NoTextError();
  return clean;
}

export async function parseUpload(file: File): Promise<ParsedDoc> {
  if (file.size === 0) throw new EmptyFileError();

  const kind = kindOf(file.name);
  if (!kind || !accepts(file.name, file.type)) throw new UnsupportedFileError();

  if (kind === "pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const { totalPages, text } = await extractText(pdf, { mergePages: true });
    return { kind, pageCount: totalPages || 1, text: assertReadable(text ?? "") };
  }

  if (kind === "docx") {
    const { value } = await mammoth.extractRawText({
      buffer: Buffer.from(await file.arrayBuffer()),
    });
    return { kind, pageCount: 1, text: assertReadable(value ?? "") };
  }

  if (kind === "pptx") {
    const deck = extractPptxText(new Uint8Array(await file.arrayBuffer()));
    return {
      kind,
      pageCount: Math.max(1, deck.slideCount),
      text: assertReadable(deck.slides.join("\n\n")),
    };
  }

  return { kind, pageCount: 1, text: assertReadable(await file.text()) };
}
