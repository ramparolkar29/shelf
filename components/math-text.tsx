"use client";

import katex from "katex";
import { splitMath } from "@/lib/client/math";

/**
 * Renders assistant prose with $…$, $$…$$, \(…\) and \[…\] spans as real
 * equations. Only the LaTeX inside those delimiters becomes KaTeX markup —
 * the surrounding text still goes through React as escaped prose.
 */
export default function MathText({ text }: { text: string }) {
  return (
    <>
      {splitMath(text).map((segment, i) =>
        segment.type === "text" ? (
          <span key={i}>{segment.text}</span>
        ) : (
          <MathSpan key={i} latex={segment.latex} display={segment.display} />
        ),
      )}
    </>
  );
}

function MathSpan({ latex, display }: { latex: string; display: boolean }) {
  const html = katex.renderToString(latex, {
    throwOnError: false,
    displayMode: display,
  });
  return (
    <span
      dangerouslySetInnerHTML={{ __html: html }}
      className={display ? "my-3 block overflow-x-auto" : undefined}
    />
  );
}
