import { McpProgressHandler } from "@riavzon/ai";
import { styleText } from "util";

export const printMcpProgress: McpProgressHandler = (progress, ctx) => {
  const namespace = ctx.namespace ?? "mcp";
  const count =
    progress.total === undefined
      ? String(progress.progress)
      : `${String(progress.progress)}/${String(progress.total)}`;
  const parts = [
    styleText(["bold", "cyan"], `[${namespace}]`),
    styleText("dim", ctx.operation),
    styleText("cyan", ctx.target),
    styleText("yellow", count),
  ];
  if (progress.message) {
    parts.push(styleText("dim", progress.message));
  }
  process.stderr.write(`${styleText("magenta", "◈")} ${parts.join(" ")}\n`);
};