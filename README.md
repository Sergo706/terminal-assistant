# Terminal Assistant

A minimal terminal assistant built on [`@riavzon/ai`](https://ai.riavzon.com/), with
web search, a local RAG index, MCP tool servers (media editing, filesystem, Chrome,
yt-dlp), and persistent conversations.

## Requirements

- Node.js with native TypeScript support (e.g. Node 23.6+, `node main.ts`) or `tsx`
- ffmpeg / whisper.cpp for the media tools

## Setup

Clone this repo:

```sh
git clone https://github.com/Sergo706/terminal-assistant.git
cd terminal-assistant
```

Then install dependencies, copy the example env file, and fill in the required values:

```sh
npm install
cp .env.example .env
```

`main.ts` loads `.env` automatically via `loadEnvFile()`. Values are read with the
`envRequired` / `envStr` / `envInt` / `envList` helpers from `@riavzon/utils/server`.

| Group         | Variables                                                                                                                                                                                       |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model / chat  | `OPENAI_API_KEY`, `OPENAI_BASE_URL`                                                                                                                                                             |
| Embeddings    | `OPENAI_EMBEDDING_API_KEY`, `OPENAI_EMBEDDING_BASE_URL`, `EMBEDDING_RETRIEVAL_MODEL`, `EMBEDDING_MATCHING_MODEL`, `EMBEDDING_DIMENSIONS`, `EMBEDDING_QUERY_PREFIX`, `EMBEDDING_DOCUMENT_PREFIX` |
| Web search    | `DEEPSEEK_SEARCH_API_KEY`                                                                                                                                                                       |
| Media tools   | `FFMPEG_BIN`, `WHISPER_CPP_BIN`, `WHISPER_CPP_MODEL_PATH`, `WHISPER_CPP_MODEL_VAD_PATH`                                                                                                         |
| RAG ingestion | `RAG_DOCUMENTS_PATHS` (comma-separated; empty or unset skips ingestion)                                                                                                                         |

`EMBEDDING_QUERY_PREFIX` and `EMBEDDING_DOCUMENT_PREFIX` are trimmed by `envStr`;
the trailing space is appended in code, so do not add one.

## Running

```sh
node main.ts
# Or
tsx main.ts
```

On startup, if `RAG_DOCUMENTS_PATHS` is set, the listed files are crawled and
uploaded into the local index (`app.db`). Then the prompt starts:

```
you>
```

### REPL commands

| Command          | Effect                                                      |
| ---------------- | ----------------------------------------------------------- |
| `/resume [id]`   | List conversations or resume one                            |
| `/cd [dir]`      | Print or change the working directory used by the bash tool |
| `/new`, `/clear` | Start a fresh conversation                                  |
| `/exit`          | Quit                                                        |
| `Ctrl+C`         | Cancel the current turn, or exit when idle                  |

Conversations are persisted and can be resumed.
Logs are written to `debug.log` by `utils/silentLogger.ts`.

## Tools

Tools are configured in [`utils/agent.ts`](utils/agent.ts) under `tools`:

- **`common`** — built-in agent tools: `calculator`, `get_current_datetime`,
  `extractor` (media extraction/transcription via ffmpeg + whisper.cpp),
  `list_documents`, `search_db`, and `get_document` (reads chunks from the RAG index).
- **`specs`** — custom tool definitions: `search_web` (`tools/webTool.ts`, DeepSeek
  search) and the bash tool (`tools/bash-tool/`, confirmation-gated, read-only
  detection, cwd resolution).
- **`mcp`** — external MCP servers started as child processes:
  - `ffmpeg-skill` — video/audio editing, transcription, Shorts pipeline
    ([kajisho5/ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill), local server
    at `~/.claude/skills/ffmpeg-skill/mcp/server.py`)
  - `fs` — filesystem reads (write tools excluded) scoped to `ai-workspace`
  - `chrome` — headless Chrome automation via `chrome-devtools-mcp`
  - `yt-dlp` — video/audio downloads via `@kevinwatt/yt-dlp-mcp`

Tool-returned media can be forwarded to the model through `tools.media`.

## Customizing

Everything about the model and its tools lives in `buildAgent` in
[`utils/agent.ts`](utils/agent.ts):

- **Change the model / limits**: `model.model` (passed from `main.ts`), `maxTokens`,
  `body` (`parallel_tool_calls`), `compaction` settings.
- **Edit the prompt**: `systemInstructions` — plain strings joined with newlines.
- **Add an MCP server**: append an entry to `tools.mcp` with `namespace`,
  `command`, `args`, and optional `env`, `cwd`, `exclude`, `policy`,
  `requestTimeoutMs`, `onProgress`, `stderr`.
- **Remove an MCP server**: delete its entry from `tools.mcp` (and any related prompt
  lines in `systemInstructions`).
- **Add/remove built-in tools**: edit the `tools.common` array.
- **Add/remove custom tools**: import a `ToolSpec` and add it to `tools.specs`.
- **Tool loop / context**: `tools.maxRounds`, `tools.maxCalls`, `tools.context`
  (`contextWindow`, `summarize`, `keepRecentRounds`, `onCompact`), and `tools.media`.
- **RAG ingestion**: set or change `RAG_DOCUMENTS_PATHS` in `.env`; ingestion logic
  is in `main.ts` (`crawl` + `uploadFiles`).
- **HTTP/model provider**: `openAiConfig` in `main.ts` (OpenAI-compatible client).

## Changing the webTool

Web access uses DeepSeek's search API. All of it is in
[`tools/webTool.ts`](tools/webTool.ts), wired in as `search_web` via `tools.specs` in
[`utils/agent.ts`](utils/agent.ts).

To switch providers or run it on your own infra:

1. **Replace the request** — `deepSeekSearchEngine` in `tools/webTool.ts` is the only
   place that talks to the provider (`fetch("https://api.deepseek.com/v1/tools/search")`).
   Point it at the new URL (or drop it and call your own client) and return an array of
   results, or update `DeepSeekSearchResults` to match the new response shape.
2. **Update the tool surface if needed** — the Zod schema `s` controls the arguments
   the model can pass (`query`, `count`); extend or trim it to match the new API, and
   adjust the `searchSpecs` `description`, `maxCalls`, `concurrency`, or `cache.ttl` if
   the new provider has different limits or pricing.
3. **Remove the old env requirement** — `DEEPSEEK_SEARCH_API_KEY` is read in
   `deepSeekSearchEngine` via `envRequired`. If the new provider needs a different key,
   rename it there and in `.env` / `.env.example`; if it needs no auth (e.g. local
   `searxng`), delete the `envRequired` call and the variable from the env files, and
   remove the `DEEPSEEK_SEARCH_API_KEY` row from the table above.
4. **Or disable web search entirely** — remove `searchSpecs` from `tools.specs` in
   `utils/agent.ts` (and the `search_web` mention in `systemInstructions`), then drop
   `DEEPSEEK_SEARCH_API_KEY` from `.env` / `.env.example`.


## Docs

For the full API see the [`@riavzon/ai` docs](https://ai.riavzon.com/) and the
[`@riavzon/utils` docs](https://docs.riavzon.com/docs/utils).

---

MIT Licence
