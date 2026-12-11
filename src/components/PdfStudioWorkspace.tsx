import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Download,
  Eraser,
  FileOutput,
  FilePlus2,
  FileText,
  FileUp,
  Highlighter,
  MousePointer2,
  PanelLeftOpen,
  PenTool,
  RotateCw,
  Square,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { FolioDocument, PdfAnnotation, PdfPageMeta, PdfPoint, PdfTool } from '../types/workspace';
import { buildBlocksFromPdfLines, createId } from '../utils/docHelpers';
import { exportDocumentToDocx, triggerBlobDownload } from '../utils/docExport';
import {
  createSampleLessonPdf,
  exportEditedPdf,
  extractStructuredLinesFromPdf,
  loadPdfFromBytes,
  renderPdfPageToCanvas,
  type LoadedPdfDocument,
} from '../utils/pdfEngine';

interface PdfStudioWorkspaceProps {
  onConvertToDoc: (newDoc: FolioDocument) => void;
  sidebarOpen: boolean;
  onOpenSidebar: () => void;
}

const COLOR_SWATCHES = [
  { label: 'Ink', value: '#1D1D1F' },
  { label: 'Blue', value: '#0071E3' },
  { label: 'Crimson', value: '#DC2626' },
  { label: 'Emerald', value: '#059669' },
  { label: 'Amber', value: '#FACC15' },
];

export const PdfStudioWorkspace: React.FC<PdfStudioWorkspaceProps> = ({
  onConvertToDoc,
  sidebarOpen,
  onOpenSidebar,
}) => {
  const [loadedPdf, setLoadedPdf] = useState<LoadedPdfDocument | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [pages, setPages] = useState<PdfPageMeta[]>([]);
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [annotations, setAnnotations] = useState<PdfAnnotation[]>([]);
  const [selectedAnnotId, setSelectedAnnotId] = useState<string | null>(null);
  const [tool, setTool] = useState<PdfTool>('select');
  const [color, setColor] = useState('#0071E3');
  const [fontSize, setFontSize] = useState(14);
  const [strokeWidth, setStrokeWidth] = useState(2.5);
  const [scale, setScale] = useState(1.15);
  const [canvasDims, setCanvasDims] = useState({ width: 612, height: 792 });
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isBusyAction, setIsBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [draftAnnot, setDraftAnnot] = useState<PdfAnnotation | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragMoveRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const activePage = pages[activePageIdx];

  // Render active PDF page onto canvas whenever page, rotation, or zoom changes
  useEffect(() => {
    if (!loadedPdf || !activePage || !canvasRef.current) return;
    let cancelled = false;

    renderPdfPageToCanvas(loadedPdf.pdfJsDoc, activePage, canvasRef.current, scale)
      .then((dims) => {
        if (!cancelled) setCanvasDims(dims);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to render PDF page.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [loadedPdf, activePage, scale]);

  const loadBytes = async (bytes: Uint8Array, name: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const loaded = await loadPdfFromBytes(bytes);
      setLoadedPdf(loaded);
      setPages(loaded.pages);
      setFileName(name);
      setActivePageIdx(0);
      setAnnotations([]);
      setSelectedAnnotId(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Could not open PDF: ${err.message}`
          : 'Could not read that PDF file.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileSelected = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setErrorMsg('Please choose a valid .pdf file.');
      return;
    }
    const buf = await file.arrayBuffer();
    await loadBytes(new Uint8Array(buf), file.name);
  };

  const handleLoadSample = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const sampleBytes = await createSampleLessonPdf();
      await loadBytes(sampleBytes, 'CS101-Prime-Numbers-Handout.pdf');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create sample PDF.');
      setIsLoading(false);
    }
  };

  const getNormalizedPoint = (e: React.MouseEvent): PdfPoint => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleOverlayMouseDown = (e: React.MouseEvent) => {
    if (!activePage) return;
    if (e.target !== overlayRef.current && tool !== 'draw' && tool !== 'highlight' && tool !== 'whiteout' && tool !== 'rect') {
      return;
    }

    const pt = getNormalizedPoint(e);

    if (tool === 'select') {
      setSelectedAnnotId(null);
      return;
    }

    if (tool === 'text') {
      const newText: PdfAnnotation = {
        id: createId('ann'),
        pageIndex: activePageIdx,
        type: 'text',
        x: pt.x,
        y: pt.y,
        width: 0.3,
        height: 0.05,
        text: 'Teacher note',
        fontSize,
        color,
      };
      setAnnotations((prev) => [...prev, newText]);
      setSelectedAnnotId(newText.id);
      setTool('select');
      return;
    }

    if (tool === 'draw') {
      setDraftAnnot({
        id: createId('ann'),
        pageIndex: activePageIdx,
        type: 'draw',
        x: pt.x,
        y: pt.y,
        width: 0,
        height: 0,
        color,
        strokeWidth,
        points: [pt],
      });
      return;
    }

    if (tool === 'highlight' || tool === 'whiteout' || tool === 'rect') {
      setDraftAnnot({
        id: createId('ann'),
        pageIndex: activePageIdx,
        type: tool,
        x: pt.x,
        y: pt.y,
        width: 0,
        height: 0,
        color: tool === 'highlight' ? (color === '#1D1D1F' ? '#FACC15' : color) : tool === 'whiteout' ? '#FFFFFF' : color,
        opacity: tool === 'highlight' ? 0.35 : 1,
        strokeWidth,
      });
    }
  };

  const handleOverlayMouseMove = (e: React.MouseEvent) => {
    if (dragMoveRef.current) {
      const pt = getNormalizedPoint(e);
      const { id, startX, startY, origX, origY } = dragMoveRef.current;
      const dx = pt.x - startX;
      const dy = pt.y - startY;
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === id
            ? {
                ...a,
                x: Math.max(0, Math.min(0.95, origX + dx)),
                y: Math.max(0, Math.min(0.95, origY + dy)),
              }
            : a,
        ),
      );
      return;
    }

    if (!draftAnnot) return;
    const pt = getNormalizedPoint(e);

    if (draftAnnot.type === 'draw') {
      setDraftAnnot((prev) =>
        prev ? { ...prev, points: [...(prev.points ?? []), pt] } : null,
      );
    } else {
      setDraftAnnot((prev) =>
        prev
          ? {
              ...prev,
              width: pt.x - prev.x,
              height: pt.y - prev.y,
            }
          : null,
      );
    }
  };

  const handleOverlayMouseUp = () => {
    if (dragMoveRef.current) {
      dragMoveRef.current = null;
      return;
    }

    if (!draftAnnot) return;

    if (draftAnnot.type === 'draw') {
      if ((draftAnnot.points?.length ?? 0) > 1) {
        setAnnotations((prev) => [...prev, draftAnnot]);
      }
    } else {
      const normX = draftAnnot.width < 0 ? draftAnnot.x + draftAnnot.width : draftAnnot.x;
      const normY = draftAnnot.height < 0 ? draftAnnot.y + draftAnnot.height : draftAnnot.y;
      const w = Math.abs(draftAnnot.width);
      const h = Math.abs(draftAnnot.height);
      if (w > 0.01 && h > 0.01) {
        const finalized: PdfAnnotation = {
          ...draftAnnot,
          x: normX,
          y: normY,
          width: w,
          height: h,
        };
        setAnnotations((prev) => [...prev, finalized]);
        setSelectedAnnotId(finalized.id);
      }
    }
    setDraftAnnot(null);
  };

  const handleRotatePage = (idx: number) => {
    setPages((prev) =>
      prev.map((p, i) =>
        i === idx ? { ...p, rotation: ((p.rotation + 90) % 360) as 0 | 90 | 180 | 270 } : p,
      ),
    );
  };

  const handleMovePage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setAnnotations((prev) =>
      prev.map((a) => {
        if (a.pageIndex === idx) return { ...a, pageIndex: target };
        if (a.pageIndex === target) return { ...a, pageIndex: idx };
        return a;
      }),
    );
    setActivePageIdx(target);
  };

  const handleDeletePage = (idx: number) => {
    if (pages.length <= 1) return;
    setPages((prev) => prev.filter((_, i) => i !== idx));
    setAnnotations((prev) =>
      prev
        .filter((a) => a.pageIndex !== idx)
        .map((a) => (a.pageIndex > idx ? { ...a, pageIndex: a.pageIndex - 1 } : a)),
    );
    setActivePageIdx((cur) => Math.max(0, Math.min(cur, pages.length - 2)));
  };

  const handleAddBlankPage = () => {
    const refPage = pages[activePageIdx] ?? { width: 612, height: 792 };
    const blank: PdfPageMeta = {
      id: createId('blank'),
      originalIndex: -1,
      rotation: 0,
      width: refPage.width,
      height: refPage.height,
    };
    setPages((prev) => [...prev, blank]);
    setActivePageIdx(pages.length);
  };

  const handleDownloadEditedPdf = async () => {
    if (!loadedPdf) return;
    setIsBusyAction('pdf');
    try {
      const bytes = await exportEditedPdf(loadedPdf.bytes, pages, annotations);
      const outName = fileName.replace(/\.pdf$/i, '') + '-edited.pdf';
      triggerBlobDownload(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }), outName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not export edited PDF.');
    } finally {
      setIsBusyAction(null);
    }
  };

  const buildConvertedDocument = async (): Promise<FolioDocument | null> => {
    if (!loadedPdf) return null;
    const lines = await extractStructuredLinesFromPdf(loadedPdf.pdfJsDoc, pages, annotations);
    const blocks = buildBlocksFromPdfLines(lines);
    const cleanTitle = fileName.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').trim() || 'Converted PDF Document';
    const now = new Date().toISOString();

    return {
      id: createId('doc'),
      title: cleanTitle,
      subtitle: `Converted from ${fileName}`,
      starred: false,
      source: 'pdf-import',
      fontFamily: 'sans',
      lineSpacing: 1.65,
      layoutMode: 'paginated',
      blocks,
      createdAt: now,
      updatedAt: now,
    };
  };

  const handleConvertToDoc = async () => {
    setIsBusyAction('convert');
    setErrorMsg(null);
    try {
      const converted = await buildConvertedDocument();
      if (converted) {
        onConvertToDoc(converted);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF conversion failed.');
    } finally {
      setIsBusyAction(null);
    }
  };

  const handleExportAsDocx = async () => {
    setIsBusyAction('docx');
    setErrorMsg(null);
    try {
      const converted = await buildConvertedDocument();
      if (converted) {
        await exportDocumentToDocx(converted);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Word export failed.');
    } finally {
      setIsBusyAction(null);
    }
  };

  const activeAnnotations = annotations.filter((a) => a.pageIndex === activePageIdx);
  const allVisibleAnnotations = draftAnnot ? [...activeAnnotations, draftAnnot] : activeAnnotations;

  // Empty Upload Screen
  if (!loadedPdf) {
    return (
      <div className="flex h-full min-w-0 flex-1 flex-col bg-[#F5F5F7] dark:bg-[#0B0C0F]">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-black/[0.07] bg-white/90 px-5 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#111318]/90">
          <div className="flex items-center gap-2.5">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={onOpenSidebar}
                aria-label="Open sidebar"
                className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}
            <h1 className="text-[16px] font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7]">
              PDF Studio
            </h1>
          </div>
          <span className="text-[12.5px] text-[#6E6E73] dark:text-[#8E8E93]">
            Edit PDFs · Convert to Editable Docs &amp; Word
          </span>
        </header>

        <main className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 py-10">
          <div className="w-full max-w-2xl">
            <div className="mb-8 text-center">
              <h2 className="text-[28px] font-semibold tracking-[-0.025em] text-[#1D1D1F] text-balance dark:text-[#F5F5F7] sm:text-[34px]">
                Edit any PDF or convert it into an interactive document
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-[#6E6E73] dark:text-[#8E8E93]">
                Add text notes, highlight passages, mark up pages with freehand ink, reorder or rotate sheets, and convert PDFs into editable Folio Docs with live Python terminals.
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-[13px] text-red-700 dark:text-red-300"
              >
                {errorMsg}
              </div>
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingFile(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleFileSelected(file);
              }}
              className={`rounded-3xl border-2 border-dashed p-10 text-center transition-all duration-200 ${
                isDraggingFile
                  ? 'border-[#0071E3] bg-[#0071E3]/[0.06] dark:border-[#2997FF] dark:bg-[#2997FF]/10'
                  : 'border-black/[0.12] bg-white shadow-[0_4px_24px_rgba(0,0,0,0.03)] dark:border-white/[0.12] dark:bg-[#14161B]'
              }`}
            >
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F5F5F7] text-[#1D1D1F] dark:bg-[#1E212B] dark:text-[#F5F5F7]">
                <FileUp className="h-6 w-6" aria-hidden="true" />
              </div>

              <p className="text-[16px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                {isLoading ? 'Loading PDF…' : 'Drop a PDF file here to begin'}
              </p>
              <p className="mt-1 text-[13.5px] text-[#6E6E73] dark:text-[#8E8E93]">
                Everything stays private in your browser with instant export.
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0071E3] px-5 py-2.5 text-[13.5px] font-medium text-white shadow-xs transition-all duration-150 hover:bg-[#0077ED] active:scale-[0.99] dark:bg-[#2997FF] dark:text-[#0B0C0F] dark:hover:bg-[#4AA8FF]"
                >
                  <FileUp className="h-4 w-4" aria-hidden="true" />
                  <span>Choose PDF File</span>
                </button>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={handleLoadSample}
                  className="inline-flex items-center gap-2 rounded-xl border border-black/[0.1] bg-[#FAFAFC] px-5 py-2.5 text-[13.5px] font-medium text-[#1D1D1F] transition-colors hover:bg-black/[0.05] dark:border-white/[0.12] dark:bg-[#1C1F26] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  <span>Load Sample Lesson PDF</span>
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                aria-label="Upload PDF file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileSelected(file);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14161B]">
                <p className="text-[13.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Direct PDF Editing
                </p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[#6E6E73] dark:text-[#8E8E93]">
                  Place text, highlight sections, redact with whiteout, draw ink notes, and rotate or reorder pages.
                </p>
              </div>
              <div className="rounded-2xl border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14161B]">
                <p className="text-[13.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  PDF to Editable Docs
                </p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[#6E6E73] dark:text-[#8E8E93]">
                  Extracts headings, paragraphs, bullets, and Python snippets straight into your Folio Doc editor.
                </p>
              </div>
              <div className="rounded-2xl border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14161B]">
                <p className="text-[13.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Word &amp; PDF Export
                </p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[#6E6E73] dark:text-[#8E8E93]">
                  Save modified sheets back to PDF or export converted handouts as Microsoft Word (.docx).
                </p>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-[#F5F5F7] dark:bg-[#0B0C0F]">
      {/* Top PDF Studio Header */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-black/[0.07] bg-white/90 px-4 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#111318]/90 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          {!sidebarOpen && (
            <button
              type="button"
              onClick={onOpenSidebar}
              aria-label="Open sidebar"
              className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}
          <span className="truncate text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
            {fileName}
          </span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="hidden rounded-lg px-2.5 py-1 text-[12.5px] font-medium text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:bg-white/[0.07] dark:hover:text-[#F5F5F7] sm:inline-flex"
          >
            Open another
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            aria-label="Replace PDF file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileSelected(file);
              e.target.value = '';
            }}
            className="hidden"
          />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={isBusyAction !== null}
            onClick={handleExportAsDocx}
            className="hidden items-center gap-1.5 rounded-xl border border-black/[0.1] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#1D1D1F] whitespace-nowrap transition-colors hover:bg-black/[0.04] dark:border-white/[0.1] dark:bg-[#1C1F26] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08] md:inline-flex"
          >
            <FileOutput className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isBusyAction === 'docx' ? 'Exporting…' : 'Export .docx'}</span>
          </button>

          <button
            type="button"
            disabled={isBusyAction !== null}
            onClick={handleDownloadEditedPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.1] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#1D1D1F] whitespace-nowrap transition-colors hover:bg-black/[0.04] dark:border-white/[0.1] dark:bg-[#1C1F26] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isBusyAction === 'pdf' ? 'Saving…' : 'Download PDF'}</span>
          </button>

          <button
            type="button"
            disabled={isBusyAction !== null}
            onClick={handleConvertToDoc}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0071E3] px-3.5 py-1.5 text-[12.5px] font-medium text-white shadow-xs whitespace-nowrap transition-all duration-150 hover:bg-[#0077ED] dark:bg-[#2997FF] dark:text-[#0B0C0F] dark:hover:bg-[#4AA8FF]"
          >
            <span>{isBusyAction === 'convert' ? 'Converting…' : 'Convert to Doc'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* PDF Editing Toolbar */}
      <div
        role="toolbar"
        aria-label="PDF editing tools"
        className="flex items-center gap-1.5 overflow-x-auto border-b border-black/[0.07] bg-white/85 px-4 py-2 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#14161B]/85"
      >
        {(
          [
            { id: 'select', label: 'Select', icon: MousePointer2 },
            { id: 'text', label: 'Add Text', icon: Type },
            { id: 'highlight', label: 'Highlight', icon: Highlighter },
            { id: 'draw', label: 'Draw', icon: PenTool },
            { id: 'whiteout', label: 'Whiteout', icon: Eraser },
            { id: 'rect', label: 'Box', icon: Square },
          ] as { id: PdfTool; label: string; icon: React.ElementType }[]
        ).map((item) => {
          const Icon = item.icon;
          const active = tool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTool(item.id)}
              aria-pressed={active}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[#1D1D1F] text-white dark:bg-[#F5F5F7] dark:text-[#0B0C0F]'
                  : 'text-[#424245] hover:bg-black/[0.05] dark:text-[#A1A1A6] dark:hover:bg-white/[0.08]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}

        <span className="mx-1 h-4 w-px shrink-0 bg-black/[0.1] dark:bg-white/[0.12]" aria-hidden="true" />

        {/* Color Swatches */}
        <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="Annotation color">
          {COLOR_SWATCHES.map((swatch) => (
            <button
              key={swatch.value}
              type="button"
              onClick={() => setColor(swatch.value)}
              aria-label={`Color ${swatch.label}`}
              aria-pressed={color === swatch.value}
              style={{ backgroundColor: swatch.value }}
              className={`h-5 w-5 rounded-full border border-black/15 transition-transform ${
                color === swatch.value ? 'scale-115 ring-2 ring-[#0071E3] ring-offset-2 dark:ring-offset-[#14161B]' : 'hover:scale-105'
              }`}
            />
          ))}
        </div>

        <span className="mx-1 h-4 w-px shrink-0 bg-black/[0.1] dark:bg-white/[0.12]" aria-hidden="true" />

        {/* Font size or Stroke size */}
        {tool === 'text' ? (
          <select
            value={String(fontSize)}
            onChange={(e) => setFontSize(Number(e.target.value))}
            aria-label="Text annotation size"
            className="h-8 rounded-lg border border-black/[0.09] bg-white px-2 text-[12px] text-[#1D1D1F] dark:border-white/[0.1] dark:bg-[#1E2129] dark:text-[#F5F5F7]"
          >
            <option value="11">11 pt</option>
            <option value="14">14 pt</option>
            <option value="18">18 pt</option>
            <option value="24">24 pt</option>
          </select>
        ) : (
          <select
            value={String(strokeWidth)}
            onChange={(e) => setStrokeWidth(Number(e.target.value))}
            aria-label="Stroke thickness"
            className="h-8 rounded-lg border border-black/[0.09] bg-white px-2 text-[12px] text-[#1D1D1F] dark:border-white/[0.1] dark:bg-[#1E2129] dark:text-[#F5F5F7]"
          >
            <option value="1.5">Thin</option>
            <option value="2.5">Medium</option>
            <option value="4.5">Bold</option>
          </select>
        )}

        <button
          type="button"
          disabled={annotations.length === 0}
          onClick={() => setAnnotations((prev) => prev.slice(0, -1))}
          aria-label="Undo last PDF annotation"
          title="Undo last annotation"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#424245] hover:bg-black/[0.05] disabled:opacity-35 dark:text-[#A1A1A6] dark:hover:bg-white/[0.08]"
        >
          <Undo2 className="h-4 w-4" />
        </button>

        {/* Zoom Controls */}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.65, Number((s - 0.15).toFixed(2))))}
            aria-label="Zoom out PDF"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#424245] hover:bg-black/[0.05] dark:text-[#A1A1A6] dark:hover:bg-white/[0.08]"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="w-12 text-center text-[12px] font-medium text-[#424245] tabular-nums dark:text-[#A1A1A6]">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.0, Number((s + 0.15).toFixed(2))))}
            aria-label="Zoom in PDF"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#424245] hover:bg-black/[0.05] dark:text-[#A1A1A6] dark:hover:bg-white/[0.08]"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="border-b border-red-500/20 bg-red-500/10 px-5 py-2 text-[12.5px] text-red-700 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}

      {/* Main Split: Page Rail + Interactive PDF Canvas */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Page Organizer Rail */}
        <aside
          aria-label="PDF pages"
          className="hidden w-52 shrink-0 flex-col border-r border-black/[0.07] bg-[#FBFBFD] p-3 dark:border-white/[0.08] dark:bg-[#111318] md:flex"
        >
          <p className="mb-2 px-1 text-[12px] font-medium text-[#6E6E73] dark:text-[#8E8E93]">
            Pages ({pages.length})
          </p>
          <div className="flex-1 space-y-2 overflow-y-auto">
            {pages.map((pg, idx) => {
              const isSelected = idx === activePageIdx;
              const pageEdits = annotations.filter((a) => a.pageIndex === idx).length;
              return (
                <div
                  key={pg.id}
                  className={`rounded-xl border p-2.5 transition-colors ${
                    isSelected
                      ? 'border-[#0071E3] bg-[#0071E3]/[0.06] dark:border-[#2997FF] dark:bg-[#2997FF]/10'
                      : 'border-black/[0.07] bg-white hover:bg-black/[0.02] dark:border-white/[0.08] dark:bg-[#181B22]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActivePageIdx(idx)}
                    className="flex w-full items-center justify-between text-left"
                  >
                    <span className="text-[13px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                      Page {idx + 1}
                    </span>
                    <span className="text-[11px] text-[#6E6E73] tabular-nums dark:text-[#8E8E93]">
                      {pg.rotation > 0 ? `${pg.rotation}°` : pageEdits > 0 ? `${pageEdits} edits` : ''}
                    </span>
                  </button>
                  <div className="mt-2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleRotatePage(idx)}
                      aria-label={`Rotate page ${idx + 1}`}
                      title="Rotate 90°"
                      className="rounded-md p-1 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:bg-white/[0.08]"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMovePage(idx, -1)}
                      aria-label={`Move page ${idx + 1} up`}
                      title="Move up"
                      className="rounded-md p-1 text-[#6E6E73] hover:bg-black/[0.06] disabled:opacity-30 dark:text-[#8E8E93] dark:hover:bg-white/[0.08]"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === pages.length - 1}
                      onClick={() => handleMovePage(idx, 1)}
                      aria-label={`Move page ${idx + 1} down`}
                      title="Move down"
                      className="rounded-md p-1 text-[#6E6E73] hover:bg-black/[0.06] disabled:opacity-30 dark:text-[#8E8E93] dark:hover:bg-white/[0.08]"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    {pages.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeletePage(idx)}
                        aria-label={`Delete page ${idx + 1}`}
                        title="Delete page"
                        className="ml-auto rounded-md p-1 text-[#6E6E73] hover:bg-red-500/10 hover:text-red-600 dark:text-[#8E8E93] dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleAddBlankPage}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-black/[0.09] bg-white px-3 py-2 text-[12.5px] font-medium text-[#1D1D1F] hover:bg-black/[0.04] dark:border-white/[0.1] dark:bg-[#1C1F26] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Blank Page</span>
          </button>
        </aside>

        {/* Center PDF Canvas Stage */}
        <main className="flex flex-1 flex-col items-center overflow-auto p-4 sm:p-8">
          <div
            data-testid="pdf-page-stage"
            style={{ width: canvasDims.width, height: canvasDims.height }}
            className="relative shrink-0 overflow-hidden rounded-xl border border-black/[0.1] bg-white shadow-[0_12px_38px_rgba(0,0,0,0.12)] dark:border-white/[0.12]"
          >
            <canvas ref={canvasRef} className="block" />

            {/* Interactive SVG + Text Annotation Layer */}
            <div
              ref={overlayRef}
              onMouseDown={handleOverlayMouseDown}
              onMouseMove={handleOverlayMouseMove}
              onMouseUp={handleOverlayMouseUp}
              onMouseLeave={handleOverlayMouseUp}
              className={`absolute inset-0 ${
                tool === 'text'
                  ? 'cursor-text'
                  : tool === 'select'
                  ? 'cursor-default'
                  : 'cursor-crosshair'
              }`}
            >
              {/* Vector annotations (highlights, whiteouts, rectangles, freehand ink) */}
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                {allVisibleAnnotations.map((ann) => {
                  const rx = (ann.width < 0 ? ann.x + ann.width : ann.x) * 100;
                  const ry = (ann.height < 0 ? ann.y + ann.height : ann.y) * 100;
                  const rw = Math.abs(ann.width) * 100;
                  const rh = Math.abs(ann.height) * 100;

                  if (ann.type === 'highlight') {
                    return (
                      <rect
                        key={ann.id}
                        x={rx}
                        y={ry}
                        width={rw}
                        height={rh}
                        fill={ann.color}
                        fillOpacity={ann.opacity ?? 0.35}
                      />
                    );
                  }
                  if (ann.type === 'whiteout') {
                    return (
                      <rect
                        key={ann.id}
                        x={rx}
                        y={ry}
                        width={rw}
                        height={rh}
                        fill="#FFFFFF"
                        stroke="#E5E7EB"
                        strokeWidth={0.2}
                      />
                    );
                  }
                  if (ann.type === 'rect') {
                    return (
                      <rect
                        key={ann.id}
                        x={rx}
                        y={ry}
                        width={rw}
                        height={rh}
                        fill="none"
                        stroke={ann.color}
                        strokeWidth={(ann.strokeWidth ?? 2.5) * 0.16}
                      />
                    );
                  }
                  if (ann.type === 'draw' && ann.points && ann.points.length > 1) {
                    const pts = ann.points.map((p) => `${p.x * 100},${p.y * 100}`).join(' ');
                    return (
                      <polyline
                        key={ann.id}
                        points={pts}
                        fill="none"
                        stroke={ann.color}
                        strokeWidth={(ann.strokeWidth ?? 2.5) * 0.18}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    );
                  }
                  return null;
                })}
              </svg>

              {/* Interactive Text Annotations */}
              {activeAnnotations
                .filter((a) => a.type === 'text')
                .map((ann) => {
                  const isSel = selectedAnnotId === ann.id;
                  return (
                    <div
                      key={ann.id}
                      style={{
                        left: `${ann.x * 100}%`,
                        top: `${ann.y * 100}%`,
                        color: ann.color,
                        fontSize: `${(ann.fontSize ?? 14) * scale}px`,
                      }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setSelectedAnnotId(ann.id);
                        if (tool === 'select') {
                          const pt = getNormalizedPoint(e);
                          dragMoveRef.current = {
                            id: ann.id,
                            startX: pt.x,
                            startY: pt.y,
                            origX: ann.x,
                            origY: ann.y,
                          };
                        }
                      }}
                      className={`absolute flex items-center gap-1 rounded px-1 py-0.5 leading-tight ${
                        isSel ? 'bg-white/85 ring-2 ring-[#0071E3]' : 'hover:ring-1 hover:ring-[#0071E3]/60'
                      }`}
                    >
                      <input
                        type="text"
                        value={ann.text ?? ''}
                        aria-label="PDF text annotation"
                        onChange={(e) =>
                          setAnnotations((prev) =>
                            prev.map((item) =>
                              item.id === ann.id ? { ...item, text: e.target.value } : item,
                            ),
                          )
                        }
                        style={{ color: ann.color }}
                        className="min-w-[80px] bg-transparent font-medium focus:outline-none"
                      />
                      {isSel && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setAnnotations((prev) => prev.filter((item) => item.id !== ann.id));
                            setSelectedAnnotId(null);
                          }}
                          aria-label="Delete text annotation"
                          className="rounded bg-red-500 p-0.5 text-white hover:bg-red-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Quiet Status Line */}
          <div className="mt-4 flex items-center gap-2 text-[12px] text-[#6E6E73] tabular-nums dark:text-[#8E8E93]">
            <span>
              Page {activePageIdx + 1} of {pages.length}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {annotations.length} {annotations.length === 1 ? 'edit' : 'edits'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {tool === 'select'
                ? 'Select tool active'
                : tool === 'text'
                ? 'Click anywhere on the page to add text'
                : `Drag on the page to apply ${tool}`}
            </span>
          </div>
        </main>
      </div>
    </div>
  );
};
