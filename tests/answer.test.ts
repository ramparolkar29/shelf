import { describe, expect, it } from "vitest";
import {
  NOT_FOUND_ANSWER,
  buildPrompt,
  buildSources,
  extractCitations,
  isNotFound,
  toCitations,
  type Citation,
  type RetrievedChunk,
} from "@/lib/answer";

function chunk(over: Partial<RetrievedChunk> = {}): RetrievedChunk {
  return {
    id: "c1",
    documentId: "d1",
    content: "B-trees keep sorted data on disk with a high fanout.",
    label: "Chapter 4: Indexing",
    similarity: 0.71,
    ...over,
  };
}

const titles = { d1: "database-notes.pdf", d2: "lecture-7.txt" };

describe("buildSources", () => {
  it("numbers sources from 1 and wraps each in its own tag", () => {
    const sources = buildSources(
      [chunk(), chunk({ id: "c2", documentId: "d2", content: "Vacuum reclaims dead tuples." })],
      titles,
    );

    expect(sources).toContain('<source id="1" title="database-notes.pdf"');
    expect(sources).toContain('<source id="2" title="lecture-7.txt"');
    expect(sources).toContain("Vacuum reclaims dead tuples.");
  });

  it("contains only the chunks that were retrieved", () => {
    const sources = buildSources([chunk()], titles);
    expect(sources).not.toContain("Vacuum");
    expect(sources.split("<source").length - 1).toBe(1);
  });

  it("falls back to a neutral title for an unknown document", () => {
    expect(buildSources([chunk({ documentId: "gone" })], titles)).toContain(
      'title="Untitled document"',
    );
  });
});

describe("toCitations", () => {
  it("assigns ids in retrieval order and rounds similarity", () => {
    const citations = toCitations(
      [chunk({ similarity: 0.7123456 }), chunk({ id: "c2", documentId: "d2" })],
      titles,
    );
    expect(citations.map((c) => c.id)).toEqual([1, 2]);
    expect(citations[0].similarity).toBe(0.712);
    expect(citations[1].title).toBe("lecture-7.txt");
  });

  it("keeps snippets bounded so a huge chunk cannot bloat the payload", () => {
    const citations = toCitations([chunk({ content: "x".repeat(5000) })], titles);
    expect(citations[0].snippet.length).toBeLessThanOrEqual(260);
  });
});

describe("extractCitations", () => {
  const citations = toCitations(
    [chunk(), chunk({ id: "c2", documentId: "d2", content: "Vacuum reclaims dead tuples." })],
    titles,
  );

  it("keeps only the sources the answer actually cited", () => {
    const { citations: used } = extractCitations("Fanout is high [1].", citations);
    expect(used.map((c) => c.id)).toEqual([1]);
  });

  it("drops a marker the model invented", () => {
    const { content, citations: used } = extractCitations(
      "Fanout is high [1] and vacuum helps [9].",
      citations,
    );
    expect(used.map((c) => c.id)).toEqual([1]);
    expect(content).not.toContain("[9]");
    expect(content).toContain("[1]");
  });

  it("treats an uncited answer as not grounded", () => {
    const { content, citations: used } = extractCitations(
      "B-trees are great, everyone knows that.",
      citations,
    );
    expect(content).toBe(NOT_FOUND_ANSWER);
    expect(used).toEqual([]);
  });

  it("supports several markers on one sentence", () => {
    const { citations: used } = extractCitations("Both matter [1][2].", citations);
    expect(used.map((c) => c.id)).toEqual([1, 2]);
  });

  it("survives an empty citation list", () => {
    const { content, citations: used } = extractCitations("Anything [1]", [] as Citation[]);
    expect(content).toBe(NOT_FOUND_ANSWER);
    expect(used).toEqual([]);
  });
});

describe("buildPrompt", () => {
  it("carries the question and the sources", () => {
    const prompt = buildPrompt("What is a b-tree?", buildSources([chunk()], titles), []);
    expect(prompt).toContain("QUESTION: What is a b-tree?");
    expect(prompt).toContain("high fanout");
    expect(prompt).toContain("[n] markers");
  });

  it("includes at most the last six turns of history", () => {
    const history = Array.from({ length: 12 }, (_, i) => ({
      role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
      content: `turn ${i}`,
    }));
    const prompt = buildPrompt("next?", "S", history);
    expect(prompt).toContain("turn 11");
    expect(prompt).not.toContain("turn 5\n");
  });

  it("omits the history block entirely for a first question", () => {
    expect(buildPrompt("q", "S", [])).not.toContain("CONVERSATION SO FAR");
  });

  it("never leaks a chunk that was not retrieved", () => {
    const prompt = buildPrompt("q", buildSources([chunk()], titles), []);
    expect(prompt).not.toContain("Vacuum reclaims");
  });
});

describe("isNotFound", () => {
  it("is true only for an empty retrieval", () => {
    expect(isNotFound([])).toBe(true);
    expect(isNotFound([chunk()])).toBe(false);
  });
});
