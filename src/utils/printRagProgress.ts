import { Results } from "@riavzon/ai";
import { styleText } from "util";

export function printRagProgress(status: string, summary: Results) {
  console.log(
    styleText("bold", "Ingest Status:"),
    status,
    styleText("green", `ingested: ${String(summary.ingested.length)}`),
    styleText(
      "yellow",
      `skipped: ${String(summary.skippedDuplicates.length)}`,
    ),
    styleText("red", `errors: ${String(summary.errors.length)}`),
  );
}