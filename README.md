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
| MCP servers   | `AI_WORKSPACE_DIR`, `FFMPEG_SKILL_DIR`, `FFMPEG_SKILL_TIMEOUT`, `FFMPEG_SKILL_HW`, `FFMPEG_SKILL_MCP_FULL`, `YTDLP_COOKIES_FROM_BROWSER`                                                        |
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

The agent gets its tools from [`utils/agent.ts`](utils/agent.ts). The `tools` object
there has three parts: built-in tools that [`@riavzon/ai`](https://ai.riavzon.com/)
implements, custom tools defined in this repo, and MCP servers that run as child
processes. You can add, remove, or reconfigure any of them.

### Built-in tools

The `tools.common` array turns on the tools the library ships. `calculator`
and `get_current_datetime` do what their names say. `extractor` pulls text and
transcripts out of media with ffmpeg and whisper.cpp. `list_documents` and
`get_document` browse the RAG index, and `search_db` runs the semantic search the agent
is told to try first.

### Custom tools

The `tools.specs` array holds tools defined in this repo. `search_web`
([`tools/webTool.ts`](tools/webTool.ts)) calls DeepSeek search. The bash tool
([`tools/bash-tool/`](tools/bash-tool/)) runs shell commands: read-only commands go
through without asking, anything else prompts you to confirm first, and commands run
in the working directory you set with `/cd`.

### MCP servers

The `tools.mcp` array starts external MCP servers as child processes. Each entry
declares a `namespace`, the `command` and `args` that launch the server, and optional
settings such as `env`, `cwd`, `exclude`, `policy`, and timeouts. The repo configures
four servers:

- `ffmpeg-skill` runs the video and audio editor from
  [kajisho5/ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill); the server is
  loaded from `FFMPEG_SKILL_DIR/mcp/server.py`, and its model path comes from
  `WHISPER_CPP_MODEL_PATH`.
- `fs` gives the agent read-only access to `AI_WORKSPACE_DIR`; the write and edit
  tools are excluded.
- `chrome` automates a headless Chrome browser through
  [`chrome-devtools-mcp`](https://www.npmjs.com/package/chrome-devtools-mcp), with
  its filesystem root set to `AI_WORKSPACE_DIR`.
- `yt-dlp` downloads videos and audio through
  [`@kevinwatt/yt-dlp-mcp`](https://www.npmjs.com/package/@kevinwatt/yt-dlp-mcp) into
  `AI_WORKSPACE_DIR`.

### Tool media

When a tool returns an image, audio clip, or document, `tools.media` decides whether
the agent passes it to the model. Images and documents are forwarded as content parts;
audio is transcribed with whisper.cpp first and sent as text.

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
