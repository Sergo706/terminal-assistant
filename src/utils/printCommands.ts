import { styleText } from "util";

export function printCommands() {
  process.stderr.write(
    `\n${styleText("dim", "Commands:")} ${styleText("cyan", "/resume [id]")} ${styleText("dim", "(list or resume conversation),")} ${styleText("cyan", "/cd [dir]")} ${styleText("dim", "(working dir),")} ${styleText("cyan", "/new")} ${styleText("dim", "or")} ${styleText("cyan", "/clear")} ${styleText("dim", "(reset),")} ${styleText("cyan", "/exit")} ${styleText("dim", "(quit)")}\n`,
  );
}