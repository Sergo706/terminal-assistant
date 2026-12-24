import { z } from "zod";


export const bashArgsSchema = z.strictObject({
  command: z.string().min(1, "Command cannot be empty"),
  cwd: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Optional working directory (absolute, ~, or relative to current directory)",
    ),
  timeout: z
    .number()
    .default(30_000)
    .describe("timeout for execution default to 30 second"),
});