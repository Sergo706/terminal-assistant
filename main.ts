import { stat } from "node:fs/promises";
import { loadEnvFile, stdin as input, stdout as output } from "node:process";
import { createInterface } from "node:readline/promises";
import { styleText } from "node:util";
import { configuration } from "@riavzon/ai";
import OpenAI from "openai";
import { envInt, envList, envRequired, envStr } from "@riavzon/utils/server";
import { crawl } from "./src/utils/crawlFiles";
import { LiveMarkdownPrinter } from "./src/style/style";
import { handleResumeCommand, USER_ID } from "./src/utils/resuemConvo";
import { resolveWorkingDir } from "./src/tools/bash-tool/resolveWorkingDir";
import { uploadFiles } from "./src/utils/uploadFiles";
import { fileLogger } from "./src/utils/silentLogger";
import { buildAgent } from "./src/utils/agent";
import { printExitNotice } from "./src/utils/printExitNotice";
import { printRagProgress } from "./src/utils/printRagProgress";
import { printCommands } from "./src/utils/printCommands";

loadEnvFile();

await configuration({
  openAiConfig: new OpenAI({
    apiKey: envRequired("OPENAI_API_KEY"),
    baseURL: envRequired("OPENAI_BASE_URL"),
  }),
  extractor: {
    ffmpegBin: envStr("FFMPEG_BIN", ""),
    whisperCppBin: envRequired("WHISPER_CPP_BIN"),
    whisperCppModelPath: envRequired("WHISPER_CPP_MODEL_PATH"),
    whisperCppModelVadPath: envRequired("WHISPER_CPP_MODEL_VAD_PATH"),
  },
  embeddingConfig: {
    retrievalModel: envRequired("EMBEDDING_RETRIEVAL_MODEL"),
    matchingModel: envRequired("EMBEDDING_MATCHING_MODEL"),
    dimensions: envInt("EMBEDDING_DIMENSIONS", 768, { min: 1 }),
    queryPrefix: `${envStr("EMBEDDING_QUERY_PREFIX", "Query:")} `,
    documentPrefix: `${envStr("EMBEDDING_DOCUMENT_PREFIX", "Document:")} `,
    client: new OpenAI({
      apiKey: envRequired("OPENAI_EMBEDDING_API_KEY"),
      baseURL: envRequired("OPENAI_EMBEDDING_BASE_URL"),
    }),
  },
  db: "./app.db",
  redis: "memory",
  logger: fileLogger,
});

const RAG_DOCUMENTS_PATHS = envList("RAG_DOCUMENTS_PATHS");

if (RAG_DOCUMENTS_PATHS.length > 0) {
  const sources = await crawl(RAG_DOCUMENTS_PATHS);
  const uploaded = await uploadFiles(USER_ID, sources);
  printRagProgress(uploaded.status, uploaded.summary);
}

const rl = createInterface({ input, output });
let currentDir = process.cwd();
const agent = await buildAgent(() => currentDir, rl, "ds/deepseek-flash");

let conversationId: number | undefined;
let activeAbort: AbortController | null = null;

process.on("SIGINT", () => {
  if (activeAbort !== null) {
    activeAbort.abort();
    process.stderr.write(`\n${styleText("yellow", "[cancelled]")}\n`);
    return;
  }
  printExitNotice(conversationId);
  rl.close();
  void agent.close().finally(() => process.exit(0));
});

printCommands();

try {
  while (true) {
    const promptPrefix =
      conversationId !== undefined
        ? styleText("cyan", `\nyou #${String(conversationId)}> `)
        : styleText("cyan", "\nyou> ");

    const line = (await rl.question(promptPrefix)).trim();
    if (!line) continue;
    if (line === "/exit") break;

    if (line === "/cd" || line.startsWith("/cd ")) {
      const target = line.slice("/cd".length).trim();
      if (!target) {
        process.stderr.write(
          `${styleText("dim", "◈ Working directory:")} ${styleText("cyan", currentDir)}\n`,
        );
        continue;
      }

      const nextDir = resolveWorkingDir(currentDir, target);
      try {
        const info = await stat(nextDir);
        if (!info.isDirectory()) {
          process.stderr.write(
            `${styleText("red", `✖ Not a directory: ${nextDir}`)}\n`,
          );
          continue;
        }
        currentDir = nextDir;
        process.stderr.write(
          `${styleText("dim", "◈ Working directory:")} ${styleText(["bold", "cyan"], currentDir)}\n`,
        );
      } catch {
        process.stderr.write(
          `${styleText("red", `✖ Directory not found: ${nextDir}`)}\n`,
        );
      }
      continue;
    }

    if (line === "/resume" || line.startsWith("/resume ")) {
      conversationId = await handleResumeCommand(
        line.slice("/resume".length).trim(),
        conversationId,
      );
      continue;
    }

    if (line === "/new" || line === "/clear") {
      const previousId = conversationId;
      conversationId = undefined;
      if (line === "/clear") output.write("\x1b[2J\x1b[H");
      const resumeHint =
        previousId !== undefined
          ? ` ${styleText("dim", `(use /resume ${String(previousId)} to return)`)}`
          : "";
      process.stderr.write(
        `${styleText("magenta", "✦ Started a fresh conversation.")}${resumeHint}\n`,
      );
      continue;
    }

    activeAbort = new AbortController();

    const turn = await agent.chat({
      userId: USER_ID,
      conversationId,
      message: line,
      signal: activeAbort.signal,
    });
    let printedHeader = false;
    let inReasoning = false;
    const mdPrinter = new LiveMarkdownPrinter();

    for await (const frame of turn.frames) {
      switch (frame.type) {
        case "init":
          if (typeof frame.conversationId === "number") {
            const changed = conversationId !== frame.conversationId;
            conversationId = frame.conversationId;
            if (changed) {
              process.stderr.write(
                `\n${styleText("dim", "◈ Conversation:")} ${styleText(["bold", "cyan"], `#${String(conversationId)}`)}\n`,
              );
            }
          }
          break;

        case "reasoning": {
          if (!inReasoning) {
            process.stderr.write(
              `\n${styleText(["dim", "italic"], "💭 [thinking] ")}`,
            );
            inReasoning = true;
          }
          process.stderr.write(styleText("dim", String(frame.delta)));
          break;
        }

        case "tool_start": {
          if (inReasoning) {
            process.stderr.write("\n");
            inReasoning = false;
          }
          process.stderr.write(
            `\n${styleText(
              "cyan",
              `⚙ [tool ${String(frame.callIndex)}/${String(frame.callTotal)}] ${String(frame.name)}...`,
            )}\n`,
          );
          break;
        }

        case "tool_end": {
          process.stderr.write(
            `${styleText(
              "green",
              `✓ [tool ${String(frame.name)}] done in ${String(frame.durationMs)}ms`,
            )}\n`,
          );
          break;
        }

        case "chunk": {
          if (inReasoning) {
            process.stderr.write("\n");
            inReasoning = false;
          }
          if (!printedHeader) {
            output.write(`\n${styleText(["bold", "green"], "ai>")}\n`);
            printedHeader = true;
          }
          mdPrinter.append(String(frame.text));
          break;
        }

        case "error": {
          mdPrinter.finish();
          process.stderr.write(
            `\n${styleText("red", `✖ [error] ${String(frame.message)}`)}\n`,
          );
          break;
        }

        case "done": {
          if (inReasoning) {
            process.stderr.write("\n");
            inReasoning = false;
          }
          mdPrinter.finish();
          break;
        }

        default:
          break;
      }
    }

    const result = await turn.done;
    activeAbort = null;
    if (result.cached) {
      process.stderr.write(
        `${styleText("dim", "⚡ (served from semantic cache)")}\n`,
      );
    }
  }
} finally {
  printExitNotice(conversationId);
  rl.close();
  await agent.close();
}
