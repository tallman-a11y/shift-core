/**
 * Markdown-lite parser for assistant replies. Pure (no React Native), so it is tested
 * in node; MarkdownText renders its output.
 *
 * The model writes GitHub-flavoured markdown (headings, **bold**, `code`, bullets); the
 * chat bubble used to print it raw ("## How the Off-Market Finder works") — caught in
 * Tyler's App Store screenshots, 2026-09-27. Covers what Shift emits, no dependency:
 * headings, bold, italics, inline code, links (label only), bullet and numbered lists,
 * horizontal rules, blank-line paragraphs.
 *
 * Source: RealShift main components/MarkdownText.tsx (AgentShift's port is identical),
 * split into parse + render.
 */

export type Inline =
  | { t: "text"; s: string }
  | { t: "bold"; s: string }
  | { t: "italic"; s: string }
  | { t: "code"; s: string };

export type Block =
  | { t: "p"; inline: Inline[] }
  | { t: "h"; level: number; inline: Inline[] }
  | { t: "li"; marker: string; inline: Inline[] };

/** **bold**, *italic* / _italic_, `code`, and [label](url) → label. */
export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  const text = (v: string) => {
    if (!v) return;
    const prev = out[out.length - 1];
    if (prev && prev.t === "text") prev.s += v;
    else out.push({ t: "text", s: v });
  };
  while ((m = re.exec(s)) !== null) {
    if (m.index > last) text(s.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) out.push({ t: "bold", s: tok.slice(2, -2) });
    else if (tok.startsWith("`")) out.push({ t: "code", s: tok.slice(1, -1) });
    else if (tok.startsWith("[")) text(tok.slice(1, tok.indexOf("]")));
    else out.push({ t: "italic", s: tok.slice(1, -1) });
    last = m.index + tok.length;
  }
  if (last < s.length) text(s.slice(last));
  return out;
}

export function parseMarkdownLite(text: string): Block[] {
  const lines = (text ?? "").replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length === 0) return;
    blocks.push({ t: "p", inline: parseInline(paragraph.join("\n")) });
    paragraph = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line.trim() === "") { flush(); continue; }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { flush(); continue; }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      blocks.push({ t: "h", level: heading[1].length, inline: parseInline(heading[2]) });
      continue;
    }
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      flush();
      blocks.push(bullet ? { t: "li", marker: "•", inline: parseInline(bullet[1]) } : { t: "li", marker: `${numbered![1]}.`, inline: parseInline(numbered![2]) });
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}
