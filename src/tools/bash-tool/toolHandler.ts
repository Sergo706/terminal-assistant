import { spawn, type ChildProcess } from "node:child_process";
import { toolError, type ToolHandler } from "@riavzon/ai";
import { isPathWithinDir, resolveWorkingDir } from "./resolveWorkingDir";
import { bashArgsSchema } from "./schema";

const MAX_STDOUT_BYTES = 25_000;
const MAX_STDERR_BYTES = 8_000;
const MAX_ERROR_STDOUT_CHARS = 8_000;
const KILL_GRACE_MS = 1_500;
const TRUNCATION_MARKER = "\n…[truncated]";

export interface BashExecutorOptions {
  /** Allow running in a cwd outside `getDefaultCwd()`. Only enable behind explicit user confirmation. */
  allowOutsideCwd?: boolean;
}

interface CommandResult {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
  timedOut: boolean;
}

function appendCapped(
  chunks: Buffer[],
  currentBytes: number,
  chunk: Buffer,
  limit: number,
): { bytes: number; truncated: boolean } {
  if (currentBytes >= limit) return { bytes: currentBytes, truncated: true };
  const remaining = limit - currentBytes;
  if (chunk.length <= remaining) {
    chunks.push(chunk);
    return { bytes: currentBytes + chunk.length, truncated: false };
  }
  chunks.push(chunk.subarray(0, remaining));
  return { bytes: limit, truncated: true };
}

function formatOutput(
  text: string,
  truncated: boolean,
  maxChars?: number,
): string {
  if (maxChars !== undefined && text.length > maxChars) {
    return `${text.slice(0, maxChars)}${TRUNCATION_MARKER}`;
  }
  return truncated ? `${text}${TRUNCATION_MARKER}` : text;
}

function killProcessTree(child: ChildProcess, signal: NodeJS.Signals): void {
  if (process.platform !== "win32" && child.pid !== undefined) {
    try {
      process.kill(-child.pid, signal);
      return;
    } catch {
      // Fall back to direct child kill if the process group already exited.
    }
  }
  child.kill(signal);
}

function runShellCommand(
  command: string,
  options: { cwd: string; timeout: number; signal?: AbortSignal },
): Promise<CommandResult> {
  return new Promise((resolvePromise, rejectPromise) => {
    if (options.signal?.aborted) {
      const err = new Error("Command aborted");
      err.name = "AbortError";
      rejectPromise(err);
      return;
    }

    const child = spawn(command, {
      cwd: options.cwd,
      shell: true,
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let stdoutTruncated = false;
    let stderrTruncated = false;
    let timedOut = false;
    let terminating = false;
    let settled = false;
    let killGraceTimer: NodeJS.Timeout | undefined;

    const clearWatchers = () => {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
    };

    const clearKillGrace = () => {
      if (killGraceTimer !== undefined) {
        clearTimeout(killGraceTimer);
        killGraceTimer = undefined;
      }
    };

    const terminateChild = () => {
      if (terminating) return;
      terminating = true;
      killProcessTree(child, "SIGTERM");
      killGraceTimer = setTimeout(() => {
        killProcessTree(child, "SIGKILL");
      }, KILL_GRACE_MS);
      killGraceTimer.unref();
    };

    const onAbort = () => {
      terminateChild();
      if (!settled) {
        settled = true;
        clearWatchers();
        const err = new Error("Command aborted");
        err.name = "AbortError";
        rejectPromise(err);
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      terminateChild();
    }, options.timeout);

    options.signal?.addEventListener("abort", onAbort, { once: true });

    child.stdout.on("data", (chunk: Buffer) => {
      const next = appendCapped(
        stdoutChunks,
        stdoutBytes,
        chunk,
        MAX_STDOUT_BYTES,
      );
      stdoutBytes = next.bytes;
      if (next.truncated) stdoutTruncated = true;
    });

    child.stderr.on("data", (chunk: Buffer) => {
      const next = appendCapped(
        stderrChunks,
        stderrBytes,
        chunk,
        MAX_STDERR_BYTES,
      );
      stderrBytes = next.bytes;
      if (next.truncated) stderrTruncated = true;
    });

    child.on("error", (err) => {
      clearKillGrace();
      if (settled) return;
      settled = true;
      clearWatchers();
      rejectPromise(err);
    });

    child.on("close", (exitCode, signal) => {
      clearKillGrace();
      if (settled) return;
      settled = true;
      clearWatchers();
      resolvePromise({
        exitCode,
        signal,
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        stdoutTruncated,
        stderrTruncated,
        timedOut,
      });
    });
  });
}

export function bashExecutor(
  getDefaultCwd: () => string = () => process.cwd(),
  options?: BashExecutorOptions,
): ToolHandler {
  const allowOutsideCwd = options?.allowOutsideCwd ?? false;

  return async (rawArgs, execContext) => {
    const parsed = bashArgsSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return toolError("VALIDATION_ERROR", JSON.stringify(parsed.error.issues));
    }

    const baseDir = getDefaultCwd();
    const cwd = resolveWorkingDir(baseDir, parsed.data.cwd);
    if (!allowOutsideCwd && !isPathWithinDir(baseDir, cwd)) {
      return toolError(
        "OUTSIDE_WORKING_DIR",
        JSON.stringify({
          message: `Working directory "${cwd}" is outside allowed directory "${baseDir}"`,
          cwd,
        }),
      );
    }

    try {
      const res = await runShellCommand(parsed.data.command, {
        cwd,
        timeout: parsed.data.timeout,
        signal: execContext.signal,
      });

      if (!res.timedOut && res.signal === null && res.exitCode === 0) {
        return {
          exitCode: 0,
          cwd,
          stdout: formatOutput(res.stdout, res.stdoutTruncated),
          stderr: formatOutput(res.stderr, res.stderrTruncated),
        };
      }

      const message = res.timedOut
        ? `Command timed out after ${String(parsed.data.timeout)}ms`
        : res.signal !== null
          ? `Command terminated by signal ${res.signal}`
          : `Command exited with code ${String(res.exitCode ?? 1)}`;

      return toolError(
        "EXECUTION_FAILED",
        JSON.stringify({
          message,
          cwd,
          exitCode: res.exitCode,
          signal: res.signal,
          timedOut: res.timedOut,
          stdout: formatOutput(
            res.stdout,
            res.stdoutTruncated,
            MAX_ERROR_STDOUT_CHARS,
          ),
          stderr: formatOutput(res.stderr, res.stderrTruncated),
        }),
      );
    } catch (err: unknown) {
      if (
        execContext.signal?.aborted ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        throw err;
      }

      const message = err instanceof Error ? err.message : "Command failed";
      return toolError(
        "EXECUTION_FAILED",
        JSON.stringify({
          message,
          cwd,
          exitCode: 1,
          signal: null,
          timedOut: false,
          stdout: "",
          stderr: "",
        }),
      );
    }
  };
}