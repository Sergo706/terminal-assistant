import { getConversations, getMessages } from "@riavzon/ai";
import { styleText } from "util";

function parseConversationId(raw: string): number | null {
  const normalized = raw.trim().replace(/^#/, "");
  if (!/^\d+$/.test(normalized)) return null;
  const id = Number(normalized);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function previewText(text: string, maxLen = 90): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  return collapsed.length > maxLen
    ? `${collapsed.slice(0, maxLen - 1)}…`
    : collapsed;
}

function formatDate(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

export const USER_ID = "cli-user";

export async function handleResumeCommand(
  arg: string,
  currentId: number | undefined,
): Promise<number | undefined> {
  if (!arg) {
    const convos = await getConversations(USER_ID, 10);
    if (!convos.ok || convos.data.length === 0) {
      process.stderr.write(
        `${styleText("dim", "No saved conversations found.")}\n`,
      );
      return currentId;
    }

    process.stderr.write(
      `\n${styleText(["bold", "cyan"], "◈ Recent conversations")}\n`,
    );
    for (const convo of convos.data) {
      const isCurrent = convo.id === currentId;
      const badge = isCurrent
        ? styleText(["bold", "green"], `● #${String(convo.id)}`)
        : styleText("cyan", `  #${String(convo.id)}`);
      const title = convo.title
        ? previewText(convo.title, 60)
        : styleText("dim", "(untitled)");
      const tag = isCurrent ? ` ${styleText("green", "(active)")}` : "";
      const updated = styleText("dim", formatDate(convo.updatedAt));
      process.stderr.write(`  ${badge}  ${title}${tag}  ${updated}\n`);
    }
    process.stderr.write(
      `${styleText("dim", "Use")} ${styleText("cyan", "/resume <id>")} ${styleText("dim", "to resume a conversation.")}\n`,
    );
    return currentId;
  }

  const targetId = parseConversationId(arg);
  if (targetId === null) {
    process.stderr.write(
      `${styleText("red", `✖ Invalid conversation ID "${arg}".`)} ${styleText("dim", "Usage:")} ${styleText("cyan", "/resume <id>")}\n`,
    );
    return currentId;
  }

  const history = await getMessages(USER_ID, targetId);
  if (!history.ok) {
    process.stderr.write(
      `${styleText("red", `✖ Conversation #${String(targetId)} not found.`)}\n`,
    );
    return currentId;
  }

  const count = history.data.length;
  const countLabel = `${String(count)} ${count === 1 ? "message" : "messages"}`;
  process.stderr.write(
    `\n${styleText(["bold", "magenta"], "↺ Resumed conversation")} ${styleText(["bold", "cyan"], `#${String(targetId)}`)} ${styleText("dim", `(${countLabel})`)}\n`,
  );

  for (const msg of history.data.slice(-2)) {
    const label =
      msg.role === "user"
        ? styleText("cyan", "you:")
        : styleText("green", "ai: ");
    const content =
      msg.role === "user"
        ? previewText(msg.content)
        : styleText("dim", previewText(msg.content));
    process.stderr.write(`  ${label} ${content}\n`);
  }

  return targetId;
}
