import { saveUploadedScrappedFile, UploadSource } from "@riavzon/ai";


export async function uploadFiles(userId: string, files: UploadSource[]) {
  const formData = files
  const summary = await saveUploadedScrappedFile(formData, userId, {
    extensions: [".md", ".txt", ".pdf", ".xlsx", ".csv"],
    pdf: { includeMetadata: true },
    batchSize: 100,
    prepare: {
      maxTokens: 800,
      overlapTokens: 100,
      embeddingConcurrency: 8,
    },
  });

  return {
    summary,
    status:
      summary.errors.length > 0 && summary.ingested.length === 0
        ? "FAILED"
        : "OK",
  };
}
