import { createAgent, getDocument, searchDb } from "@riavzon/ai";
import { envRequired, envStr } from "@riavzon/utils/server";
import { createBashToolSpec } from "../tools/bash-tool/bashToolDefinitions";
import { searchSpecs } from "../tools/webTool";
import type { Interface } from "node:readline/promises";
import { printCompaction } from "./printCompaction";
import { printMcpProgress } from "./printMcpProgress";

export async function buildAgent(
  getCwd: () => string,
  rl: Interface,
  model: string,
) {
  const workspaceDir = envRequired("AI_WORKSPACE_DIR");
  const ffmpegSkillDir = envRequired("FFMPEG_SKILL_DIR");
  const whisperModelPath = envRequired("WHISPER_CPP_MODEL_PATH");
  const ffmpegSkillTimeout = envStr("FFMPEG_SKILL_TIMEOUT", "1800");
  const ffmpegSkillHw = envStr("FFMPEG_SKILL_HW", "1");
  const ffmpegSkillMcpFull = envStr("FFMPEG_SKILL_MCP_FULL", "1");
  const ytDlpCookiesFromBrowser = envStr(
    "YTDLP_COOKIES_FROM_BROWSER",
    "chrome",
  );

  const agent = await createAgent({
    compaction: {
      attempts: 2,
      maxTokens: 8096,
      temperature: 0.2,
      keepRecentMessages: 12,
      tokenThreshold: 450_000,
      reserveTokens: 120_000,
    },
    model: {
      model: model,
      maxTokens: 35_000,
      tools: {
        maxRounds: 60,
        maxCalls: 80,
        media: {
          images: { enabled: true },
          audio: {
            enabled: true,
            maxBytes: 1024 ** 3,
            allowedMimes: ["audio/mpeg", "audio/wav", "audio/mp4", "audio/ogg"],
          },
          documents: { enabled: true },
        },
        context: {
          contextWindow: 1_048_576,
          reserveTokens: 120_000,
          keepRecentRounds: 2,
          summarize: true,
          onCompact: printCompaction,
        },
      },
      body: { parallel_tool_calls: true },
    },
    systemInstructions: [
      "Be direct, plain, and concise. Use short, everyday sentences.",
      "Lead with the direct answer in the first sentence. Default to short paragraphs (3–5 sentences max) unless asked for code or deep detail.",
      "Do not use disclaimers, throat-clearing preambles, or wrap-up summaries.",
      "Search the indexed knowledge base (`search_db`) first when a question could relate to the user's docs or code, and cite document titles when used.",
      "If the knowledge base has no match, answer directly from general knowledge (or `search_web` for live facts) WITHOUT explaining what is or isn't in the knowledge base.",

      "When editing video or audio, use the `ffmpeg-skill` MCP tools and never overwrite original source files.",
      `When calling \`ffmpeg-skill__caption\` (or any \`ffmpeg-skill\` transcription tool), omit \`model\` and \`engine\`. The environment already selects whisper.cpp and the installed model; passing a short name like \`small\` makes whisper-cli fail because it is treated as a literal file path. If a \`model\` is truly required, use the full path \`${whisperModelPath}\`.`,
      "To pick viral or meaningful moments from a long video, do not rely on loudness highlights alone: transcribe the full video to an `.srt` file first (`ffmpeg-skill__caption` with `transcribe: true` and `write_srt`), read that `.srt` file with the `fs` tools, and choose self-contained segments with strong hooks.",
      'Follow this stage order for Shorts/Reels: probe -> cut -> silence (tight jump cuts) -> fit (9:16 1080x1920 BEFORE captions so text never crops off-frame) -> caption (`transcribe: true`, `animate: "pop"`, `karaoke: true`, `max_lines: 2`) -> graphics (optional hook title) -> loudness (-14 LUFS) -> export (`preset: "reels"`) -> check (`platform: "reels"`).',
      "Since you cannot visually inspect PNG contact sheets returned by `look`, skip `look` and verify outputs using `probe` and `check`. if u can inspect the PNG inspect it directly",
      "Use the chrome mcp tools to automate user tasks",
      "Use the yt-dlp tool to download videos/audios and serach them when needed",
    ].join("\n"),
    tools: {
      mcp: [
        {
          namespace: "ffmpeg-skill",
          command: "python3",
          args: [`${ffmpegSkillDir}/mcp/server.py`],
          requestTimeoutMs: 1_200_000,
          resetTimeoutOnProgress: true,
          onProgress: printMcpProgress,
          policy: { concurrency: 1 },
          env: {
            PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
            FFMPEG_SKILL_ROOTS: workspaceDir,
            FFMPEG_SKILL_MCP_FULL: ffmpegSkillMcpFull,
            FFMPEG_SKILL_ASR_ENGINE: "whisper.cpp",
            FFMPEG_SKILL_ASR_MODEL: whisperModelPath,
            FFMPEG_SKILL_TIMEOUT: ffmpegSkillTimeout,
            FFMPEG_SKILL_HW: ffmpegSkillHw,
          },
          cwd: workspaceDir,
          stderr: "pipe",
        },
        {
          namespace: "fs",
          command: "npx",
          args: ["-y", "@modelcontextprotocol/server-filesystem", workspaceDir],
          exclude: ["write_file", "edit_file", "move_file", "create_directory"],
          onProgress: printMcpProgress,
          stderr: "pipe",
        },
        {
          namespace: "chrome",
          command: "npx",
          requestTimeoutMs: 1_200_000,
          resetTimeoutOnProgress: true,
          onProgress: printMcpProgress,
          // Agent mode
          args: [
            "-y",
            "chrome-devtools-mcp@latest",
            "--headless",
            "--isolated",
            "--viewport=1280x720",
            "--idleTimeout=20m",
            "--no-usage-statistics",
            "--no-performance-crux",
            // "--userDataDir=~/.config/google-chrome/Default"
            `--filesystemRoot=${workspaceDir}`,
          ],
          // Mode B: Agent attaches to an already-running Chrome on port 9222
          // args: [
          //   "-y",
          //   "chrome-devtools-mcp@latest",
          //   "--browser-url=http://127.0.0.1:9222",
          //   "--idleTimeout=20m",
          //   "--no-usage-statistics",
          //   // "--no-performance-crux",
          //   // "--userDataDir=~/.config/google-chrome/Default"
          //   `--filesystemRoot=${workspaceDir}`,
          // ],
          cwd: workspaceDir,
          stderr: "pipe",
          policy: { concurrency: 3 },
        },
        {
          namespace: "yt-dlp",
          requestTimeoutMs: 1_200_000,
          resetTimeoutOnProgress: true,
          onProgress: printMcpProgress,
          command: "npx",
          args: ["-y", "@kevinwatt/yt-dlp-mcp@latest"],
          env: {
            ...process.env,
            YTDLP_COOKIES_FROM_BROWSER: ytDlpCookiesFromBrowser,
            YTDLP_DOWNLOADS_DIR: workspaceDir,
          },
          cwd: workspaceDir,
          stderr: "pipe",
        },
      ],
      common: [
        "calculator",
        "get_current_datetime",
        "extractor",
        "list_documents",
        {
          name: "search_db",
          cache: { ttl: 3600, scoped: true },
          make: (ctx) => searchDb(ctx.userId),
        },
        {
          name: "get_document",
          maxCalls: 6,
          make: (ctx) =>
            getDocument(ctx.userId, {
              maxDocTokens: 4000,
              maxChunksPerRead: 8,
            }),
        },
      ],
      specs: [searchSpecs, createBashToolSpec(rl, { getCwd })],
    },
    conversation: { persist: true },
  });
  return agent;
}
