import { ToolContextCompactionInfo } from "@riavzon/ai";
import { styleText } from "util";

export const printCompaction = (info: ToolContextCompactionInfo) => {
  const strategyColor =
    info.strategy === "summarize"
      ? "green"
      : info.strategy === "truncate"
        ? "red"
        : "yellow";
  const saved = info.tokensBefore - info.tokensAfter;
  const savedPct =
    info.tokensBefore > 0
      ? ((saved / info.tokensBefore) * 100).toFixed(1)
      : "0.0";
  const budgetPct =
    info.effectiveBudget > 0
      ? ((info.tokensAfter / info.effectiveBudget) * 100).toFixed(1)
      : "0.0";

  const label = (text: string) => styleText("dim", text.padEnd(9));
  const plural = (n: number, word: string) =>
    `${String(n)} ${word}${n === 1 ? "" : "s"}`;

  const actions: string[] = [];
  if (info.summarizedThroughRound !== null) {
    actions.push(
      styleText(
        "green",
        `summarized through round ${String(info.summarizedThroughRound)}`,
      ),
    );
  }
  if (info.prunedRounds > 0) {
    actions.push(
      styleText("cyan", `pruned ${plural(info.prunedRounds, "round")}`),
    );
  }
  if (info.truncatedResults > 0) {
    actions.push(
      styleText(
        "yellow",
        `truncated ${plural(info.truncatedResults, "tool result")}`,
      ),
    );
  }
  if (info.droppedToolRounds > 0) {
    actions.push(
      styleText(
        "red",
        `dropped ${plural(info.droppedToolRounds, "tool round")}`,
      ),
    );
  }
  if (info.droppedHistoryMessages > 0) {
    actions.push(
      styleText(
        "red",
        `dropped ${plural(info.droppedHistoryMessages, "history message")}`,
      ),
    );
  }

  const lines = [
    `${styleText("magenta", "◈")} ${styleText(["bold", "cyan"], "Context compacted")} ${styleText("dim", `— round ${String(info.round)}`)}`,
    `  ${label("strategy")} ${styleText(["bold", strategyColor], info.strategy)}`,
    `  ${label("tokens")} ${styleText("yellow", info.tokensBefore.toLocaleString())} → ${styleText("yellow", info.tokensAfter.toLocaleString())} ${styleText("green", `(saved ${saved.toLocaleString()}, ${savedPct}% smaller)`)}`,
    `  ${label("budget")} ${styleText("dim", `${info.tokensAfter.toLocaleString()} / ${info.effectiveBudget.toLocaleString()} used (${budgetPct}%)`)}`,
    `  ${label("actions")} ${actions.length > 0 ? actions.join(styleText("dim", ", ")) : styleText("dim", "none")}`,
  ];

  process.stderr.write(`${lines.join("\n")}\n`);
};