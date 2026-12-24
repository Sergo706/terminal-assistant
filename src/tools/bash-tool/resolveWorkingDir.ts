import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";

export function resolveWorkingDir(baseDir: string, target?: string): string {
  const raw = target?.trim();
  if (!raw) return resolve(baseDir);
  const expanded =
    raw === "~"
      ? homedir()
      : raw.startsWith("~/")
        ? resolve(homedir(), raw.slice(2))
        : raw;
  return resolve(baseDir, expanded);
}

function resolveRealOrNearest(target: string): string {
  let current = resolve(target);
  const missingSegments: string[] = [];

  while (true) {
    try {
      return resolve(realpathSync(current), ...missingSegments.reverse());
    } catch {
      const parent = dirname(current);
      if (parent === current) return resolve(target);
      missingSegments.push(basename(current));
      current = parent;
    }
  }
}

export function isPathWithinDir(baseDir: string, targetPath: string): boolean {
  const realBase = resolveRealOrNearest(baseDir);
  const realTarget = resolveRealOrNearest(targetPath);
  const rel = relative(realBase, realTarget);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

export function isSameDir(a: string, b: string): boolean {
  return resolveRealOrNearest(a) === resolveRealOrNearest(b);
}