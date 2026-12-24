export interface TerminalStream {
  write(chunk: string): boolean;
  columns?: number;
  rows?: number;
  isTTY?: boolean;
}

export interface LiveMarkdownPrinterOptions {
  stream?: TerminalStream;
}

export interface OpenFence {
  char: "`" | "~";
  len: number;
}

export interface BlockScan {
  splitIdx: number;
  openFence: OpenFence | null;
}

export interface RenderedPreview {
  text: string;
  rows: number;
}