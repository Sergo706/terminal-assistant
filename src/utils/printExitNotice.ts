import { styleText } from "util";

let printedExitNotice = false;

export function printExitNotice(conversationId: number | undefined): void {
  if (printedExitNotice || conversationId === undefined) return;
  printedExitNotice = true;
  process.stderr.write(
    `\n${styleText("dim", "◈ Conversation")} ${styleText(["bold", "cyan"], `#${String(conversationId)}`)} ${styleText("dim", `saved — resume later with /resume ${String(conversationId)}`)}\n`,
  );
}