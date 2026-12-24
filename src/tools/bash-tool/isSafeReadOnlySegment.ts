

import { resolve } from "node:path";
import { isPathWithinDir, resolveWorkingDir } from "./resolveWorkingDir";

const READ_ONLY_COMMANDS = new Set([
  "ls",
  "ll",
  "la",
  "dir",
  "tree",
  "pwd",
  "which",
  "whereis",
  "type",
  "file",
  "stat",
  "du",
  "df",
  "wc",
  "cat",
  "head",
  "tail",
  "nl",
  "tac",
  "rev",
  "grep",
  "egrep",
  "fgrep",
  "rg",
  "ag",
  "ack",
  "fd",
  "sort",
  "uniq",
  "cut",
  "tr",
  "diff",
  "cmp",
  "comm",
  "basename",
  "dirname",
  "realpath",
  "readlink",
  "uname",
  "whoami",
  "id",
  "date",
  "echo",
  "printf",
]);

const READ_ONLY_GIT_SUBCOMMANDS = new Set([
  "status",
  "log",
  "diff",
  "show",
  "ls-files",
  "grep",
  "blame",
  "rev-parse",
  "shortlog",
  "describe",
]);

const UNSAFE_FIND_PRIMARIES = new Set([
  "-exec",
  "-execdir",
  "-ok",
  "-okdir",
  "-delete",
  "-fprint",
  "-fprint0",
  "-fprintf",
  "-fls",
  "-L",
  "-H",
  "-follow",
]);

interface UnsafeFlagRules {
  short?: readonly string[];
  /** Short flags whose remainder in the same cluster is an operand value, not more flags. */
  valueShort?: readonly string[];
  longPrefixes?: readonly string[];
}

const UNSAFE_COMMAND_FLAGS: Readonly<Record<string, UnsafeFlagRules>> = {
  sort: {
    short: ["o"],
    valueShort: ["t", "k", "S", "T"],
    longPrefixes: ["--o", "--comp"],
  },
  tree: { short: ["o", "l"], valueShort: ["I", "P", "L", "H", "T"] },
  rg: {
    short: ["L"],
    valueShort: ["e", "f", "g", "t", "T", "m", "A", "B", "C", "M", "j", "d"],
    longPrefixes: ["--pre", "--follow"],
  },
  fd: {
    short: ["x", "X", "L"],
    valueShort: ["e", "E", "t", "d", "S", "c", "j"],
    longPrefixes: ["--exec", "--follow"],
  },
  grep: {
    short: ["R"],
    valueShort: ["e", "f", "m", "A", "B", "C", "d", "D"],
    longPrefixes: ["--dereference-recursive"],
  },
  egrep: {
    short: ["R"],
    valueShort: ["e", "f", "m", "A", "B", "C", "d", "D"],
    longPrefixes: ["--dereference-recursive"],
  },
  fgrep: {
    short: ["R"],
    valueShort: ["e", "f", "m", "A", "B", "C", "d", "D"],
    longPrefixes: ["--dereference-recursive"],
  },
  du: {
    short: ["L", "H"],
    valueShort: ["B", "d", "t", "X"],
    longPrefixes: ["--dereference"],
  },
  ag: {
    short: ["f"],
    valueShort: ["G", "A", "B", "C", "m", "W"],
    longPrefixes: ["--pager", "--follow"],
  },
  ack: { longPrefixes: ["--pager", "--ackrc", "--follow"] },
  file: {
    short: ["C"],
    valueShort: ["m", "f", "F", "e", "P"],
    longPrefixes: ["--comp"],
  },
  date: {
    short: ["s"],
    valueShort: ["d", "f", "r", "I"],
    longPrefixes: ["--s"],
  },
};

const UNSAFE_GIT_FLAGS: UnsafeFlagRules = {
  short: ["O"],
  valueShort: ["n", "S", "G", "U", "L", "C", "M", "B", "l"],
  longPrefixes: [
    "--out",
    "--open",
    "--ext-diff",
    "--textconv",
    "--pager",
    "--exec",
  ],
};

const DATE_VALUE_FLAGS = new Set([
  "-d",
  "-f",
  "-r",
  "--date",
  "--file",
  "--reference",
]);

const UNIQ_VALUE_FLAGS = new Set([
  "-f",
  "-s",
  "-w",
  "--skip-fields",
  "--skip-chars",
  "--check-chars",
]);

function hasUnsafeFlag(args: readonly string[], rules: UnsafeFlagRules): boolean {
  for (const arg of args) {
    if (arg === "--") break;
    if (!arg.startsWith("-") || arg === "-") continue;

    if (arg.startsWith("--")) {
      const name = arg.split("=", 1)[0];
      if (rules.longPrefixes?.some((prefix) => name.startsWith(prefix))) {
        return true;
      }
      continue;
    }

    if (rules.short) {
      const cluster = arg.slice(1);
      for (const ch of cluster) {
        if (rules.short.includes(ch)) return true;
        if (rules.valueShort?.includes(ch)) break;
      }
    }
  }
  return false;
}

function collectPositionalArgs(
  args: readonly string[],
  valueFlags: ReadonlySet<string>,
): string[] {
  const positionals: string[] = [];
  let afterDoubleDash = false;
  let skipNext = false;

  for (const arg of args) {
    if (skipNext) {
      skipNext = false;
      continue;
    }
    if (afterDoubleDash) {
      positionals.push(arg);
      continue;
    }
    if (arg === "--") {
      afterDoubleDash = true;
      continue;
    }
    if (arg.startsWith("-") && arg !== "-") {
      if (!arg.includes("=") && valueFlags.has(arg)) {
        skipNext = true;
      }
      continue;
    }
    positionals.push(arg);
  }

  return positionals;
}

const PARENT_SEGMENT_RE = /(?:^|\/)\.\.(?:\/|$)/;

function isValueWithinBaseDir(value: string, baseDir: string): boolean {
  if (value === "") return true;

  if (value.startsWith("~")) {
    if (value !== "~" && !value.startsWith("~/")) return false;
    return isPathWithinDir(baseDir, resolveWorkingDir(baseDir, value));
  }

  if (PARENT_SEGMENT_RE.test(value)) return false;

  if (value.startsWith("/")) {
    return isPathWithinDir(baseDir, value);
  }

  return isPathWithinDir(baseDir, resolve(baseDir, value));
}

function areArgsWithinBaseDir(
  args: readonly string[],
  baseDir: string,
): boolean {
  let afterDoubleDash = false;

  for (const arg of args) {
    if (!afterDoubleDash && arg === "--") {
      afterDoubleDash = true;
      continue;
    }

    if (!afterDoubleDash && arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq !== -1 && !isValueWithinBaseDir(arg.slice(eq + 1), baseDir)) {
        return false;
      }
      continue;
    }

    if (!afterDoubleDash && arg.startsWith("-") && arg !== "-") {
      if (arg.includes("~") || PARENT_SEGMENT_RE.test(arg)) return false;
      const slashIdx = arg.indexOf("/");
      if (
        slashIdx !== -1 &&
        !isValueWithinBaseDir(arg.slice(slashIdx), baseDir)
      ) {
        return false;
      }
      if (arg.length > 2 && !isValueWithinBaseDir(arg.slice(2), baseDir)) {
        return false;
      }
      continue;
    }

    if (!isValueWithinBaseDir(arg, baseDir)) return false;
  }

  return true;
}

export function isSafeReadOnlySegment(
  tokens: readonly string[],
  baseDir: string = process.cwd(),
): boolean {
  if (tokens.length === 0) return false;

  const [cmd, ...args] = tokens;
  if (!areArgsWithinBaseDir(args, baseDir)) return false;

  if (cmd === "find") {
    if (args.some((arg) => UNSAFE_FIND_PRIMARIES.has(arg))) return false;
    const findRules = UNSAFE_COMMAND_FLAGS.find;
    return !(findRules && hasUnsafeFlag(args, findRules));
  }

  if (cmd === "git") {
    const [sub, ...subArgs] = args;
    if (sub === undefined || !READ_ONLY_GIT_SUBCOMMANDS.has(sub)) {
      return false;
    }
    return !hasUnsafeFlag(subArgs, UNSAFE_GIT_FLAGS);
  }

  if (!READ_ONLY_COMMANDS.has(cmd)) return false;

  const rules = UNSAFE_COMMAND_FLAGS[cmd];
  if (rules && hasUnsafeFlag(args, rules)) return false;

  // POSIX `date MMDDhhmm` sets the system clock; only allow `+FORMAT` operands
  if (cmd === "date") {
    const positionals = collectPositionalArgs(args, DATE_VALUE_FLAGS);
    return positionals.every((arg) => arg.startsWith("+"));
  }

  // `uniq INPUT OUTPUT` overwrites OUTPUT; allow at most 1 positional argument
  if (cmd === "uniq") {
    return collectPositionalArgs(args, UNIQ_VALUE_FLAGS).length <= 1;
  }

  return true;
}