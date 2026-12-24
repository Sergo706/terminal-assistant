import { appendFileSync } from "node:fs";
import { Logger } from "@riavzon/ai";

const format = (arg: unknown): string => {
  if (arg instanceof Error) return arg.stack ?? arg.message;
  if (typeof arg === "string") return arg;
  try {
    return JSON.stringify(arg);
  } catch {
    return String(arg);
  }
};

export function createFileLogger(
  filePath = "debug.log",
  context: unknown[] = [],
): Logger {
  const write =
    (level: string) =>
    (...args: unknown[]) => {
      const line = [
        new Date().toISOString(),
        `[${level}]`,
        ...context.map(format),
        ...args.map(format),
      ].join(" ");
      appendFileSync(filePath, line + "\n");
    };

  return {
    debug: write("DEBUG"),
    info: write("INFO"),
    warn: write("WARN"),
    error: write("ERROR"),
    child: (...childContext: unknown[]) =>
      createFileLogger(filePath, [...context, ...childContext]),
  };
}

export const fileLogger: Logger = createFileLogger("debug.log");
