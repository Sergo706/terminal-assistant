import { toolError, ToolHandler, ToolSpec } from "@riavzon/ai";
import { envRequired } from "@riavzon/utils/server";
import z from "zod";

export interface DeepSeekSearchConfig {
  query: string;
  /**Results count from 1 to 50 default to 10 */
  count: number;
  ori_question?: string;
  /**An optional IP address used to localize search results. */
  localization?: string;
  /**Whether to return page content in content, which is always an empty string when false. */
  need_content: boolean;
}
export interface DeepSeekSearchResults {
  /**A relevance score from 0 to 3 that combines signals such as relevance, authority, and freshness, with scores of 1.5 or above considered high-quality results. */
  rerank_score: number;
  title: string;
  url: string;
  /**A short summary related to the query, typically 100 to 200 characters, intended for display in a UI. */
  snippet: string;
  /**A long summary related to the query, typically 600 to 800 characters, intended to be read by a model. */
  summary: string;
  /**	The page content, which is empty when need_content is false or when the content is unavailable. */
  content: string;
  site_name?: string;
  site_icon?: string;
  date?: string;
  /**The authority tier of the page, 0 to 4 (-1 means unknown), with values of 3 or above indicating highly authoritative sources. */
  authority: number;
}
const s = z.object({
  query: z.string().describe("The search query"),
  count: z
    .number()
    .min(1)
    .max(50)
    .default(10)
    .describe("Results count from 1 to 50 default to 10 "),
});

export function search(): ToolHandler {
  return async (rawArgs, exec) => {
    const parsed = s.safeParse(rawArgs);
    if (!parsed.success) {
      return toolError("VALIDATION_ERROR", JSON.stringify(parsed.error.issues));
    }

    try {
      const res = await deepSeekSearchEngine({
        query: parsed.data.query,
        count: parsed.data.count,
        need_content: true,
      });
      return res;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "search errored";
      return toolError("SEARCH_ERROR", msg);
    }
  };
}

export async function deepSeekSearchEngine(options: DeepSeekSearchConfig) {
  const DEEPSEEK_SEARCH_API_KEY = envRequired("DEEPSEEK_SEARCH_API_KEY");

  const res = await fetch("https://api.deepseek.com/v1/tools/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${DEEPSEEK_SEARCH_API_KEY}`,
    },

    body: JSON.stringify(options),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(
      ` search failed (${res.status.toString()}): ${body.slice(0, 300)}`,
    );
  }
  const payload: unknown = await res.json();
  const results = Array.isArray(payload)
    ? payload
    : (payload as { results?: unknown }).results;

  if (!Array.isArray(results)) {
    throw new Error(
      ` search returned an unexpected payload: ${JSON.stringify(payload).slice(0, 300)}`,
    );
  }

  return results as DeepSeekSearchResults[];
}


export const searchSpecs: ToolSpec<unknown> = {
  name: "search_web",
  definitions: {
    type: "function",
    function: {
      name: "search_web",
      description: "Search the web.",
      parameters: z.toJSONSchema(s, { io: "input" }),
    },
  },
  cache: {
    ttl: 300,
  },
  maxCalls: 30,
  concurrency: 5,
  stream: {
    emitArgs: true,
    emitResult: "none",
  },
  make: (ctx) => search(),
};