export type WorkspaceMode = 'docs' | 'pdf';

export type ThemeMode = 'light' | 'dark';

export type DocFontFamily = 'sans' | 'serif' | 'mono';

export type PageLayoutMode = 'paginated' | 'pageless';

export type TerminalLanguage = 'python' | 'c' | 'java';

export interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface TableData {
  headers: string[];
  rows: string[][];
}

export interface TerminalExecutionResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
  engine: 'local-python' | 'pyodide';
  ranAt: string;
}

export type DocBlock =
  | {
      id: string;
      type: 'richtext';
      html: string;
    }
  | {
      id: string;
      type: 'terminal';
      title: string;
      language: TerminalLanguage;
      code: string;
      stdin: string;
      lastRun?: TerminalExecutionResult;
      collapsed?: boolean;
    }
  | {
      id: string;
      type: 'checklist';
      items: ChecklistItem[];
    }
  | {
      id: string;
      type: 'table';
      data: TableData;
    }
  | {
      id: string;
      type: 'callout';
      label: string;
      html: string;
    }
  | {
      id: string;
      type: 'image';
      src: string;
      caption: string;
    }
  | {
      id: string;
      type: 'divider';
    };

export interface FolioDocument {
  id: string;
  title: string;
  subtitle?: string;
  starred?: boolean;
  source?: 'created' | 'pdf-import';
  fontFamily: DocFontFamily;
  lineSpacing: number;
  layoutMode: PageLayoutMode;
  blocks: DocBlock[];
  createdAt: string;
  updatedAt: string;
}

export interface DocumentStats {
  words: number;
  characters: number;
  readingMinutes: number;
  terminalCount: number;
}

export interface OutlineItem {
  blockId: string;
  level: 1 | 2 | 3;
  text: string;
}

// PDF Editor types
export type PdfTool = 'select' | 'text' | 'highlight' | 'draw' | 'whiteout' | 'rect';

export interface PdfPoint {
  x: number; // normalized 0..1 relative to page width
  y: number; // normalized 0..1 relative to page height
}

export interface PdfAnnotation {
  id: string;
  pageIndex: number; // logical index in page order
  type: 'text' | 'highlight' | 'draw' | 'whiteout' | 'rect';
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  width: number; // normalized 0..1
  height: number; // normalized 0..1
  text?: string;
  fontSize?: number; // PDF points
  color: string; // hex color
  opacity?: number;
  strokeWidth?: number;
  points?: PdfPoint[];
}

export interface PdfPageMeta {
  id: string;
  originalIndex: number; // -1 if newly inserted blank page
  rotation: 0 | 90 | 180 | 270;
  width: number; // PDF points
  height: number; // PDF points
}

export interface ExtractedPdfLine {
  pageNumber: number;
  text: string;
  fontSize: number;
  y: number;
  isBold?: boolean;
}
