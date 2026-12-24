import type { Interface } from "node:readline/promises";
import { type ToolSpec } from "@riavzon/ai";
import z from "zod";
import { isReadOnlyBashCommand } from "./isReadOnlyBashCommand";
import { createBashOnConfirm } from "./onConfirm";
import { isSameDir, resolveWorkingDir } from "./resolveWorkingDir";
import { bashArgsSchema } from "./schema";
import { bashExecutor } from "./toolHandler";


export interface BashToolOptions {
  getCwd?: () => string;
  maxCalls?: number;
  concurrency?: number;
}

export function createBashToolSpec(
  rl: Interface,
  options?: BashToolOptions,
): ToolSpec {
  const getCwd = options?.getCwd ?? (() => process.cwd());

  return {
    name: "execute_bash",
    maxCalls: options?.maxCalls ?? 15,
    concurrency: options?.concurrency ?? 2,
    requireConfirmation: (args) => {
      const cmd = typeof args.command === "string" ? args.command : "";
      const baseDir = getCwd();
      if (typeof args.cwd === "string" && args.cwd.trim() !== "") {
        const targetCwd = resolveWorkingDir(baseDir, args.cwd);
        if (!isSameDir(baseDir, targetCwd)) return true;
      }
      return !isReadOnlyBashCommand(cmd, baseDir);
    },
    onConfirm: createBashOnConfirm(rl, getCwd),
    definitions: {
      type: "function",
      function: {
        name: "execute_bash",
        description:
          "Execute a bash command. Pass cwd to run in a specific directory instead of chaining cd.",
        parameters: z.toJSONSchema(bashArgsSchema, { io: "input" }),
      },
    },
    make: () => bashExecutor(getCwd, { allowOutsideCwd: true }),
  };
}
