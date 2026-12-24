import { UploadSource } from "@riavzon/ai";
import { readFileSync as readFile } from "node:fs";
import { glob, stat } from "node:fs/promises";
import { basename, extname, join, relative } from "node:path";
import { styleText } from "node:util";
const UNSUPPORTED_BINARIES = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".svgz",
  ".mp3",
  ".wav",
  ".mp4",
  ".mov",
  ".avi",
  ".mkv",
  ".zip",
  ".tar",
  ".gz",
  ".7z",
  ".rar",
  ".exe",
  ".dll",
  ".so",
  ".dylib",
  ".bin",
  ".wasm",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".xls",
  ".DS_Store",
]);

async function toGlobPattern(inputPath: string): Promise<string> {
  try {
    const info = await stat(inputPath);
    if (info.isDirectory()) {
      return join(inputPath, "**/*").replaceAll("\\", "/");
    }
  } catch {}
  return inputPath.replaceAll("\\", "/");
}

export async function crawl(paths: string[]) {
  const seen = new Set<string>();
  const files: UploadSource[] = [];

  for (const rawPath of paths) {
    const pattern = await toGlobPattern(rawPath);

    for await (const entry of glob(pattern, {
      withFileTypes: true,
      exclude: ["**/node_modules/**", "**/.git/**"],
    })) {
      if (!entry.isFile()) continue;

      const fullPath = join(entry.parentPath, entry.name);
      if (seen.has(fullPath)) continue;
      seen.add(fullPath);

      const ext = extname(entry.name).toLowerCase();
      if (UNSUPPORTED_BINARIES.has(ext)) continue;

      const relName = relative(rawPath, fullPath).replaceAll("\\", "/") || basename(fullPath);
      console.log(styleText("dim", `Seen file: ${relName}`))

      const buffer = await readFile(fullPath);
      files.push({
        name: relName,
        data: buffer,
      });
    }
  }

  console.log(styleText(["bold", "cyan"], `Total files: ${String(files.length)}`));
  return files;
}
