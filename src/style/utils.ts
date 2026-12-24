import { Marked, MarkedExtension } from "marked";
import { markedTerminal } from "marked-terminal";
import { stripVTControlCharacters } from "util";
import { OpenFence } from "./types";


export const output = process.stdout;
const ZERO_WIDTH = /^[\p{Default_Ignorable_Code_Point}\p{Mark}\p{Cc}\p{Cf}]+$/u;
const ASCII_PRINTABLE_ONLY = /^[\x20-\x7e]*$/;
const EMOJI_WIDE = /\p{Emoji_Presentation}|\uFE0F/u;

const graphemeSegmenter = new Intl.Segmenter(undefined, {
  granularity: "grapheme",
});

let cachedMd: Marked | null = null;
let cachedMdWidth = -1;

function getRenderWidth(cols?: number): number {
  const terminalCols = cols && cols > 0 ? cols : 100;
  return Math.max(20, Math.min(terminalCols - 1, 110));
}


function createCliMarkdown(
  width = getRenderWidth(output.columns),
): Marked {
  const md = new Marked();
  md.use(
    markedTerminal({
      width,
      reflowText: true,
      tab: 2,
    }) as MarkedExtension,
  );
  return md;
}

function isFullWidthCodePoint(cp: number): boolean {
  return (
    cp >= 0x1100 &&
    (cp <= 0x115f ||
      cp === 0x2329 ||
      cp === 0x232a ||
      (cp >= 0x2e80 && cp <= 0x3247 && cp !== 0x303f) ||
      (cp >= 0x3250 && cp <= 0x4dbf) ||
      (cp >= 0x4e00 && cp <= 0xa4c6) ||
      (cp >= 0xa960 && cp <= 0xa97c) ||
      (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xfe10 && cp <= 0xfe19) ||
      (cp >= 0xfe30 && cp <= 0xfe6b) ||
      (cp >= 0xff01 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) ||
      (cp >= 0x1b000 && cp <= 0x1b001) ||
      (cp >= 0x1f200 && cp <= 0x1f251) ||
      (cp >= 0x20000 && cp <= 0x3fffd))
  );
}

export function getCliMarkdown(cols?: number): Marked {
  const width = getRenderWidth(cols);
  if (cachedMd === null || cachedMdWidth !== width) {
    cachedMd = createCliMarkdown(width);
    cachedMdWidth = width;
  }
  return cachedMd;
}



function graphemeWidth(segment: string, currentCol: number): number {
  if (segment === "\t") return 8 - (currentCol % 8);
  if (ZERO_WIDTH.test(segment)) return 0;
  if (EMOJI_WIDE.test(segment)) return 2;
  const cp = segment.codePointAt(0) ?? 0;
  return isFullWidthCodePoint(cp) ? 2 : 1;
}

function visualWidth(str: string): number {
  const plain = stripVTControlCharacters(str);
  if (ASCII_PRINTABLE_ONLY.test(plain)) return plain.length;

  let width = 0;
  for (const { segment } of graphemeSegmenter.segment(plain)) {
    width += graphemeWidth(segment, width);
  }
  return width;
}

export function truncateVisible(text: string, maxCols: number): string {
  if (maxCols <= 0) return "";
  if (visualWidth(text) <= maxCols) return text;
  if (maxCols === 1) return "…";

  let result = "";
  let width = 0;
  for (const { segment } of graphemeSegmenter.segment(text)) {
    const segWidth = graphemeWidth(segment, width);
    if (width + segWidth > maxCols - 1) break;
    result += segment;
    width += segWidth;
  }
  return `${result}…`;
}

export function countLineRows(line: string, cols: number): number {
  const width = visualWidth(line);
  return Math.max(1, Math.ceil(width / cols));
}

export function countTerminalRows(rendered: string, cols: number): number {
  if (!rendered) return 0;
  const width = cols > 0 ? cols : 100;
  const lines = rendered.split("\n");
  let rows = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    rows += countLineRows(lines[i], width);
  }
  const tailWidth = visualWidth(lines.at(-1) ?? "");
  if (tailWidth > 0) {
    rows += Math.ceil(tailWidth / width);
  }
  return rows;
}


export function closeOpenFence(markdown: string, openFence: OpenFence | null): string {
  if (openFence === null) return markdown;
  const closing = openFence.char.repeat(openFence.len);
  return markdown.endsWith("\n")
    ? `${markdown}${closing}`
    : `${markdown}\n${closing}`;
}