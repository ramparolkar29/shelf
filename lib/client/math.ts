export type MathSegment =
  | { type: "text"; text: string }
  | { type: "math"; latex: string; display: boolean };

// Inline $…$ must carry a formula signal (\, ^, _, {, =) so money like
// "$5 and $10" stays plain text; $$…$$ and \[…\] are taken as display math.
const INLINE_FORMULA = /[\\^_={]/;

const PATTERN = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g;

/**
 * Splits model output into prose and equation spans. LaTeX is only extracted
 * from explicit math delimiters — everything else stays escaped prose.
 */
export function splitMath(content: string): MathSegment[] {
  const segments: MathSegment[] = [];
  const pattern = new RegExp(PATTERN);
  let cursor = 0;
  let plain = "";

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    const [whole, display, inline, bracket, paren] = match;
    const latex = (display ?? bracket ?? inline ?? paren ?? "").trim();
    const isDisplay = display !== undefined || bracket !== undefined;

    if (!latex || (inline !== undefined && !INLINE_FORMULA.test(latex))) {
      // Not real math (e.g. "$5 and $10"). Rescan one character ahead so this
      // opening $ cannot swallow the next $...$ pair.
      pattern.lastIndex = match.index + (display !== undefined ? 2 : 1);
      continue;
    }

    plain += content.slice(cursor, match.index);
    if (plain) {
      segments.push({ type: "text", text: plain });
      plain = "";
    }
    cursor = match.index + whole.length;
    segments.push({ type: "math", latex, display: isDisplay });
  }

  plain += content.slice(cursor);
  if (plain) segments.push({ type: "text", text: plain });
  return segments;
}
