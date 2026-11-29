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
export type Inline = {
    t: "text";
    s: string;
} | {
    t: "bold";
    s: string;
} | {
    t: "italic";
    s: string;
} | {
    t: "code";
    s: string;
};
export type Block = {
    t: "p";
    inline: Inline[];
} | {
    t: "h";
    level: number;
    inline: Inline[];
} | {
    t: "li";
    marker: string;
    inline: Inline[];
};
/** **bold**, *italic* / _italic_, `code`, and [label](url) → label. */
export declare function parseInline(s: string): Inline[];
export declare function parseMarkdownLite(text: string): Block[];
