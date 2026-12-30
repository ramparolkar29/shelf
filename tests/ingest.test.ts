import { describe, expect, it } from "vitest";
import { buildChunkRecords, documentTitle } from "@/lib/ingest";
import { chunkText } from "@/lib/chunk";

describe("documentTitle", () => {
  it("drops the extension", () => {
    expect(documentTitle("chapter-3.pdf")).toBe("chapter 3");
  });

  it("keeps dots inside the name but drops the last one", () => {
    expect(documentTitle("notes.v2.docx")).toBe("notes.v2");
  });

  it("strips path separators so a filename cannot smuggle a path into the UI", () => {
    const title = documentTitle("../../etc/passwd.txt");
    expect(title).not.toContain("/");
    expect(title).not.toContain("\\");
    expect(title).toContain("passwd");
  });

  it("falls back when the name is only an extension", () => {
    expect(documentTitle(".pdf")).toBe("Untitled document");
    expect(documentTitle("   .txt")).toBe("Untitled document");
  });

  it("caps very long names", () => {
    expect(documentTitle(`${"a".repeat(400)}.pdf`).length).toBeLessThanOrEqual(120);
  });
});

describe("buildChunkRecords", () => {
  const chunks = chunkText(`${"sentence one. ".repeat(200)}sentence tail.`, {
    size: 400,
    overlap: 100,
  });

  it("pairs each chunk with its own vector, in order", () => {
    const embeddings = chunks.map((_, i) => [i, i, i]);
    const rows = buildChunkRecords({
      chunks,
      embeddings,
      documentId: "doc-1",
      workspaceId: "ws-1",
      userId: "user-1",
    });

    expect(rows).toHaveLength(chunks.length);
    expect(rows[2].embedding).toEqual([2, 2, 2]);
    expect(rows[2].chunk_index).toBe(2);
    expect(rows.every((r) => r.document_id === "doc-1" && r.workspace_id === "ws-1")).toBe(true);
  });

  it("labels a chunk with its own opening line", () => {
    const rows = buildChunkRecords({
      chunks,
      embeddings: chunks.map(() => [0]),
      documentId: "d",
      workspaceId: "w",
      userId: "u",
    });
    expect(rows[0].source_label.startsWith("sentence one")).toBe(true);
    expect(rows[0].source_label.length).toBeLessThanOrEqual(91);
  });

  it("fails loudly when the embedding count does not match", () => {
    expect(() =>
      buildChunkRecords({
        chunks,
        embeddings: chunks.slice(0, -1).map(() => [0]),
        documentId: "d",
        workspaceId: "w",
        userId: "u",
      }),
    ).toThrowError(/embeddings for/);
  });
});
