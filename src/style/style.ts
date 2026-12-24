import { clampToViewport } from "./clampToViewport";
import { scanMarkdownBlock } from "./scanMarkdownBlock";
import {
  LiveMarkdownPrinterOptions,
  OpenFence,
  RenderedPreview,
  TerminalStream,
} from "./types";
import { closeOpenFence, getCliMarkdown, output } from "./utils";

export class LiveMarkdownPrinter {
  private readonly stream: TerminalStream;
  private activeBlock = "";
  private activeRows = 0;
  private lastPreview = "";

  constructor(options?: LiveMarkdownPrinterOptions) {
    this.stream = options?.stream ?? output;
  }

  append(delta: string): void {
    if (!delta) return;
    this.activeBlock += delta.replace(/\r\n?/g, "\n");

    const { splitIdx, openFence } = scanMarkdownBlock(this.activeBlock);
    const cols = this.getCols();
    let committedOutput = "";

    if (splitIdx !== -1) {
      const toCommit = this.activeBlock.slice(0, splitIdx);
      this.activeBlock = this.activeBlock.slice(splitIdx);

      if (toCommit.trim()) {
        const body = this.renderMarkdown(toCommit, cols);
        if (body) {
          committedOutput = `${body}\n\n`;
        }
      }
    }

    if (!this.isTTY()) {
      if (committedOutput) {
        this.stream.write(committedOutput);
      }
      return;
    }

    const preview = this.buildPreview(cols, openFence);
    if (
      !committedOutput &&
      preview.text === this.lastPreview &&
      preview.rows === this.activeRows
    ) {
      return;
    }

    const clearSeq = this.buildClearSequence();
    const frame = `${clearSeq}${committedOutput}${preview.text}`;
    if (frame) {
      this.stream.write(frame);
    }
    this.activeRows = preview.rows;
    this.lastPreview = preview.text;
  }

  finish(): void {
    const clearSeq = this.buildClearSequence();
    if (!this.activeBlock.trim()) {
      if (clearSeq) {
        this.stream.write(clearSeq);
      }
      this.activeBlock = "";
      this.activeRows = 0;
      this.lastPreview = "";
      return;
    }

    const { openFence } = scanMarkdownBlock(this.activeBlock);
    const finalMd = closeOpenFence(this.activeBlock, openFence);
    const body = this.renderMarkdown(finalMd, this.getCols());
    const finalOutput = body ? `${body}\n` : "";
    const frame = `${clearSeq}${finalOutput}`;
    if (frame) {
      this.stream.write(frame);
    }

    this.activeBlock = "";
    this.activeRows = 0;
    this.lastPreview = "";
  }

  private isTTY(): boolean {
    return this.stream.isTTY === true;
  }

  private getCols(): number {
    return this.stream.columns && this.stream.columns > 0
      ? this.stream.columns
      : 100;
  }

  private getMaxLiveRows(): number {
    const rows =
      this.stream.rows && this.stream.rows > 0 ? this.stream.rows : 24;
    // ANSI cursor-up clamps at row 1 of the visible viewport; never rewrite more rows than fit on screen
    return Math.max(1, rows - 2);
  }

  private renderMarkdown(markdown: string, cols: number): string {
    return String(getCliMarkdown(cols).parse(markdown)).replace(/\n+$/, "");
  }

  private buildClearSequence(): string {
    if (!this.isTTY() || this.activeRows <= 0) return "";
    return `\x1b[${String(this.activeRows)}A\r\x1b[J`;
  }

  private buildPreview(
    cols: number,
    openFence: OpenFence | null,
  ): RenderedPreview {
    if (!this.activeBlock.trim()) {
      return { text: "", rows: 0 };
    }

    const previewMd = closeOpenFence(this.activeBlock, openFence);
    const body = this.renderMarkdown(previewMd, cols);
    if (!body) {
      return { text: "", rows: 0 };
    }

    return clampToViewport(body, cols, this.getMaxLiveRows());
  }
}
