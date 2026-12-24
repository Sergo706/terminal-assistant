import { isSafeReadOnlySegment } from "./isSafeReadOnlySegment";

const UNQUOTED_FORBIDDEN = new Set([";", "&", "<", ">", "`", "(", ")", "{", "}"]);
const EXPANSION_START = /[A-Za-z0-9_@{(*?!#$'-]/;
const DOUBLE_QUOTE_ESCAPABLE = new Set(['"', "\\", "$", "`"]);

function parseReadOnlyPipeline(command: string): string[][] | null {
  if (!command || /[\n\r\0]/.test(command)) return null;

  const segments: string[][] = [];
  let tokens: string[] = [];
  let current = "";
  let hasToken = false;
  let quote: "'" | '"' | null = null;

  for (let i = 0; i < command.length; i++) {
    const ch = command[i];

    if (quote === "'") {
      if (ch === "'") {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }

    if (quote === '"') {
      if (ch === '"') {
        quote = null;
      } else if (ch === "`") {
        return null;
      } else if (ch === "$") {
        const next = command[i + 1];
        if (next !== undefined && EXPANSION_START.test(next) && next !== "'") {
          return null;
        }
        current += ch;
      } else if (ch === "\\") {
        const next = command[i + 1];
        if (next === undefined) return null;
        if (DOUBLE_QUOTE_ESCAPABLE.has(next)) {
          current += next;
          i++;
        } else {
          current += ch;
        }
      } else {
        current += ch;
      }
      continue;
    }

    // Unquoted context
    if (ch === " " || ch === "\t") {
      if (hasToken) {
        tokens.push(current);
        current = "";
        hasToken = false;
      }
      continue;
    }

    if (ch === "#") {
      if (!hasToken) return null;
      current += ch;
      continue;
    }

    if (UNQUOTED_FORBIDDEN.has(ch)) {
      return null;
    }

    if (ch === "$") {
      const next = command[i + 1];
      if (next !== undefined && EXPANSION_START.test(next)) {
        return null;
      }
      current += ch;
      hasToken = true;
      continue;
    }

    if (ch === "|") {
      if (command[i + 1] === "|") return null;
      if (hasToken) {
        tokens.push(current);
        current = "";
        hasToken = false;
      }
      if (tokens.length === 0) return null;
      segments.push(tokens);
      tokens = [];
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      hasToken = true;
      continue;
    }

    if (ch === "\\") {
      const next = command[i + 1];
      if (next === undefined) return null;
      current += next;
      hasToken = true;
      i++;
      continue;
    }

    current += ch;
    hasToken = true;
  }

  if (quote !== null) return null;

  if (hasToken) {
    tokens.push(current);
  }
  if (tokens.length === 0) return null;
  segments.push(tokens);

  return segments;
}

export function isReadOnlyBashCommand(
  command: string,
  baseDir: string = process.cwd(),
): boolean {
  const segments = parseReadOnlyPipeline(command.trim());
  if (segments === null) return false;

  return segments.every((segment) => isSafeReadOnlySegment(segment, baseDir));
}
