import { BlockScan, OpenFence } from "./types";




export function scanMarkdownBlock(text: string): BlockScan {
  let openFence: OpenFence | null = null;
  let splitIdx = -1;
  let hasContent = false;
  let lineStart = 0;

  while (lineStart < text.length) {
    const newlineIdx = text.indexOf("\n", lineStart);
    const hasNewline = newlineIdx !== -1;
    const lineEnd = hasNewline ? newlineIdx : text.length;
    const line = text.slice(lineStart, lineEnd);

    if (openFence === null) {
      const openMatch = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (openMatch) {
        const marker = openMatch[1];
        const info = openMatch[2];
        if (!(marker[0] === "`" && info.includes("`"))) {
          openFence = {
            char: marker[0] as "`" | "~",
            len: marker.length,
          };
        }
        hasContent = true;
      } else if (line.trim() === "") {
        if (hasNewline && hasContent) {
          splitIdx = newlineIdx + 1;
        }
      } else {
        hasContent = true;
      }
    } else {
      const closeMatch = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
      if (
        closeMatch &&
        closeMatch[1][0] === openFence.char &&
        closeMatch[1].length >= openFence.len
      ) {
        openFence = null;
      }
    }

    if (!hasNewline) break;
    lineStart = newlineIdx + 1;
  }

  return { splitIdx, openFence };
}
