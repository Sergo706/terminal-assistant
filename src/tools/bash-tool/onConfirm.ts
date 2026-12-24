import type { Interface } from "node:readline/promises";
import { styleText } from "node:util";
import type { ToolSpecConfirmFn } from "@riavzon/ai";
import { isSameDir, resolveWorkingDir } from "./resolveWorkingDir";

export function createBashOnConfirm(
  rl: Interface,
  getCwd: () => string,
): ToolSpecConfirmFn {
  let promptQueue = Promise.resolve();

  return (args, _ctx, execCtx) => {
    const result = promptQueue.then(async () => {
      if (execCtx.signal?.aborted) {
        const abortErr = new Error("Confirmation aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }

      const cmd =
        typeof args.command === "string" ? args.command : JSON.stringify(args);
      const baseDir = getCwd();
      const cwd = resolveWorkingDir(
        baseDir,
        typeof args.cwd === "string" ? args.cwd : undefined,
      );
      const differentDir = !isSameDir(baseDir, cwd);

      const dirLabel = differentDir
        ? styleText(["bold", "yellow"], `(different dir: ${cwd}) ›`)
        : styleText("dim", `(${cwd}) ›`);

      const prompt =
        `\n${styleText(["bold", "yellow"], "⚠ Allow bash")} ` +
        `${dirLabel} ${styleText("cyan", cmd)}\n` +
        `${styleText("dim", "  Confirm execution?")} ${styleText("bold", "[y/N]")} `;

      const ans = await rl.question(prompt, { signal: execCtx.signal });
      const allowed = /^y(es)?$/i.test(ans.trim());

      process.stderr.write(
        allowed
          ? `${styleText("green", "  ✓ Allowed")}\n`
          : `${styleText("red", "  ✖ Denied")}\n`,
      );

      return allowed;
    });


    promptQueue = result.then(
      () => {},
      () => {},
    );
    return result;
  };
}