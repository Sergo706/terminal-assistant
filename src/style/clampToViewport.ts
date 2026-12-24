import { styleText } from "util";
import { RenderedPreview } from "./types";
import { countLineRows, truncateVisible } from "./utils";



export function clampToViewport(
  body: string,
  cols: number,
  maxRows: number,
): RenderedPreview {
  const lines = body.split("\n");
  const heights = lines.map((line) => countLineRows(line, cols));
  let totalRows = 0;
  for (const h of heights) totalRows += h;

  if (totalRows <= maxRows) {
    return { text: `${body}\n`, rows: totalRows };
  }

  if (maxRows <= 1) {
    const label = truncateVisible(
      `⋮ streaming (${String(totalRows)} lines)…`,
      cols - 1,
    );
    return { text: `${styleText("dim", label)}\n`, rows: 1 };
  }

  const tailBudget = maxRows - 1;
  let keptRows = 0;
  let startIdx = lines.length;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (keptRows + heights[i] > tailBudget) break;
    keptRows += heights[i];
    startIdx = i;
  }

  if (startIdx === lines.length) {
    const label = truncateVisible(
      `⋮ streaming (${String(totalRows)} lines)…`,
      cols - 1,
    );
    return { text: `${styleText("dim", label)}\n`, rows: 1 };
  }

  const hiddenRows = totalRows - keptRows;
  const banner = styleText(
    "dim",
    truncateVisible(
      `⋮ ${String(hiddenRows)} more ${hiddenRows === 1 ? "line" : "lines"} above (streaming…)`,
      cols - 1,
    ),
  );
  const tail = lines.slice(startIdx).join("\n");
  return {
    text: `${banner}\n${tail}\x1b[0m\n`,
    rows: 1 + keptRows,
  };
}