import React, { useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  Download,
  FileCode2,
  FileText,
  ListTree,
  MessageSquareQuote,
  PanelLeftOpen,
  Plus,
  Printer,
  Star,
  Table2,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type { DocBlock, FolioDocument } from '../types/workspace';
import { computeDocumentStats, createId, extractOutline } from '../utils/docHelpers';
import {
  exportDocumentToDocx,
  exportDocumentToMarkdown,
  exportDocumentToPdf,
} from '../utils/docExport';
import { DocsToolbar } from './DocsToolbar';
import { PythonTerminalBlock } from './PythonTerminalBlock';
import { RichTextBlock } from './RichTextBlock';

interface DocsWorkspaceProps {
  doc: FolioDocument;
  onUpdateDoc: (updater: (prev: FolioDocument) => FolioDocument, recordHistory?: boolean) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  sidebarOpen: boolean;
  onOpenSidebar: () => void;
}

export const DocsWorkspace: React.FC<DocsWorkspaceProps> = ({
  doc,
  onUpdateDoc,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  sidebarOpen,
  onOpenSidebar,
}) => {
  const [zoom, setZoom] = useState(100);
  const [showOutline, setShowOutline] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [replaceFeedback, setReplaceFeedback] = useState<string | null>(null);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [linkLabel, setLinkLabel] = useState('');
  const [exporting, setExporting] = useState<string | null>(null);

  const focusedBlockIdRef = useRef<string | null>(doc.blocks[0]?.id ?? null);
  const focusedEditableRef = useRef<HTMLDivElement | null>(null);

  const stats = useMemo(() => computeDocumentStats(doc), [doc]);
  const outline = useMemo(() => extractOutline(doc.blocks), [doc.blocks]);

  const fontClass =
    doc.fontFamily === 'serif'
      ? 'font-[family-name:var(--font-serif)]'
      : doc.fontFamily === 'mono'
      ? 'font-mono'
      : 'font-[family-name:var(--font-sans)]';

  const insertBlockAfter = (afterBlockId: string | null, newBlock: DocBlock) => {
    onUpdateDoc((prev) => {
      const idx = afterBlockId
        ? prev.blocks.findIndex((b) => b.id === afterBlockId)
        : prev.blocks.length - 1;
      const insertAt = idx >= 0 ? idx + 1 : prev.blocks.length;
      const nextBlocks = [...prev.blocks];
      nextBlocks.splice(insertAt, 0, newBlock);
      return { ...prev, blocks: nextBlocks };
    }, true);
  };

  const updateBlock = (blockId: string, updater: (block: DocBlock) => DocBlock, recordHistory = false) => {
    onUpdateDoc(
      (prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) => (b.id === blockId ? updater(b) : b)),
      }),
      recordHistory,
    );
  };

  const deleteBlock = (blockId: string) => {
    onUpdateDoc((prev) => {
      const remaining = prev.blocks.filter((b) => b.id !== blockId);
      if (remaining.length === 0) {
        return {
          ...prev,
          blocks: [{ id: createId('rt'), type: 'richtext', html: '<p></p>' }],
        };
      }
      return { ...prev, blocks: remaining };
    }, true);
  };

  const moveBlock = (blockId: string, direction: -1 | 1) => {
    onUpdateDoc((prev) => {
      const idx = prev.blocks.findIndex((b) => b.id === blockId);
      const target = idx + direction;
      if (idx < 0 || target < 0 || target >= prev.blocks.length) return prev;
      const next = [...prev.blocks];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...prev, blocks: next };
    }, true);
  };

  const handleInsertTerminal = (afterId?: string) => {
    const count = doc.blocks.filter((b) => b.type === 'terminal').length + 1;
    const newTerm: DocBlock = {
      id: createId('term'),
      type: 'terminal',
      title: `example_${count}.py`,
      language: 'python',
      code: `# Live Python 3 Terminal\nfor i in range(1, 6):\n    print(f"Step {i}: {i ** 2}")`,
      stdin: '',
    };
    insertBlockAfter(afterId ?? focusedBlockIdRef.current, newTerm);
  };

  const handleInsertTextAfter = (afterId: string) => {
    const newRt: DocBlock = {
      id: createId('rt'),
      type: 'richtext',
      html: '<p></p>',
    };
    insertBlockAfter(afterId, newRt);
    focusedBlockIdRef.current = newRt.id;
  };

  const handleExecCommand = (cmd: string, value?: string) => {
    if (focusedEditableRef.current) {
      focusedEditableRef.current.focus();
    }
    document.execCommand(cmd, false, value);
    // Sync updated innerHTML back into state immediately
    if (focusedEditableRef.current && focusedBlockIdRef.current) {
      const html = focusedEditableRef.current.innerHTML;
      const targetId = focusedBlockIdRef.current;
      updateBlock(targetId, (b) => (b.type === 'richtext' ? { ...b, html } : b), true);
    }
  };

  const handleInsertInlineCode = () => {
    const sel = window.getSelection();
    const selectedText = sel && sel.toString() ? sel.toString() : 'code';
    handleExecCommand('insertHTML', `<code>${selectedText}</code>`);
  };

  const handleApplyLink = (e: React.FormEvent) => {
    e.preventDefault();
    const safeUrl = linkUrl.trim();
    if (!/^https?:\/\//i.test(safeUrl)) return;
    const text = linkLabel.trim() || safeUrl;
    handleExecCommand(
      'insertHTML',
      `<a href="${safeUrl.replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer">${text.replace(/</g, '&lt;')}</a>`,
    );
    setShowLinkModal(false);
    setLinkUrl('https://');
    setLinkLabel('');
  };

  const handleReplaceAll = () => {
    const q = findQuery.trim();
    if (!q) return;
    let replacements = 0;
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'gi');

    onUpdateDoc((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => {
        if (b.type === 'richtext') {
          const matches = b.html.match(regex);
          if (matches) replacements += matches.length;
          return { ...b, html: b.html.replace(regex, replaceQuery) };
        }
        return b;
      }),
    }), true);

    setReplaceFeedback(
      replacements > 0
        ? `Replaced ${replacements} occurrence${replacements === 1 ? '' : 's'}.`
        : 'No matches found.',
    );
  };

  const handleExport = async (kind: 'docx' | 'pdf' | 'md' | 'print') => {
    setShowExportMenu(false);
    if (kind === 'print') {
      window.print();
      return;
    }
    setExporting(kind);
    try {
      if (kind === 'docx') await exportDocumentToDocx(doc);
      else if (kind === 'pdf') await exportDocumentToPdf(doc);
      else exportDocumentToMarkdown(doc);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-[#F5F5F7] dark:bg-[#0B0C0F]">
      {/* Contextual Document Header */}
      <header className="no-print flex h-14 shrink-0 items-center justify-between gap-4 border-b border-black/[0.07] bg-white/90 px-4 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#111318]/90 sm:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {!sidebarOpen && (
            <button
              type="button"
              onClick={onOpenSidebar}
              aria-label="Open sidebar"
              title="Open sidebar"
              className="rounded-lg p-1.5 text-[#6E6E73] transition-colors hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}

          <input
            type="text"
            value={doc.title}
            onChange={(e) =>
              onUpdateDoc((prev) => ({ ...prev, title: e.target.value }), false)
            }
            aria-label="Document title"
            placeholder="Untitled Document"
            className="min-w-0 flex-1 truncate rounded-lg bg-transparent px-2 py-1 text-[16px] font-semibold tracking-[-0.015em] text-[#1D1D1F] hover:bg-black/[0.04] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0071E3]/40 dark:text-[#F5F5F7] dark:hover:bg-white/[0.06] dark:focus:bg-[#181B22]"
          />

          <button
            type="button"
            onClick={() =>
              onUpdateDoc((prev) => ({ ...prev, starred: !prev.starred }), false)
            }
            aria-label={doc.starred ? 'Unstar document' : 'Star document'}
            title={doc.starred ? 'Unpin document' : 'Pin document'}
            className="rounded-lg p-1.5 text-[#6E6E73] transition-colors hover:bg-black/[0.05] dark:text-[#8E8E93] dark:hover:bg-white/[0.08]"
          >
            <Star
              className={`h-4 w-4 ${doc.starred ? 'fill-amber-400 text-amber-500' : ''}`}
            />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setShowOutline((v) => !v)}
            aria-pressed={showOutline}
            className={`hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors sm:inline-flex ${
              showOutline
                ? 'bg-black/[0.07] text-[#1D1D1F] dark:bg-white/[0.12] dark:text-[#F5F5F7]'
                : 'text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:bg-white/[0.07] dark:hover:text-[#F5F5F7]'
            }`}
          >
            <ListTree className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Outline</span>
          </button>

          {/* Export Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((v) => !v)}
              aria-expanded={showExportMenu}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0071E3] px-3.5 py-1.5 text-[13px] font-medium text-white shadow-xs whitespace-nowrap transition-all duration-150 hover:bg-[#0077ED] dark:bg-[#2997FF] dark:text-[#0B0C0F] dark:hover:bg-[#4AA8FF]"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{exporting ? `Exporting…` : 'Export'}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>

            {showExportMenu && (
              <div className="absolute right-0 z-30 mt-2 w-52 rounded-2xl border border-black/[0.1] bg-white/95 p-1.5 shadow-xl backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#1C1F26]/95">
                <button
                  type="button"
                  onClick={() => handleExport('docx')}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] text-[#1D1D1F] hover:bg-black/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                >
                  <FileText className="h-4 w-4 text-[#0071E3] dark:text-[#2997FF]" aria-hidden="true" />
                  <span>Word Document (.docx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('pdf')}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] text-[#1D1D1F] hover:bg-black/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                >
                  <Download className="h-4 w-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                  <span>PDF Document (.pdf)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('md')}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] text-[#1D1D1F] hover:bg-black/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                >
                  <FileCode2 className="h-4 w-4 text-[#6E6E73] dark:text-[#8E8E93]" aria-hidden="true" />
                  <span>Markdown (.md)</span>
                </button>
                <div className="my-1 h-px bg-black/[0.07] dark:bg-white/[0.08]" />
                <button
                  type="button"
                  onClick={() => handleExport('print')}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] text-[#1D1D1F] hover:bg-black/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                >
                  <Printer className="h-4 w-4 text-[#6E6E73] dark:text-[#8E8E93]" aria-hidden="true" />
                  <span>Print Document</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Google Docs Formatting Ribbon */}
      <DocsToolbar
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        fontFamily={doc.fontFamily}
        onFontFamilyChange={(fontFamily) =>
          onUpdateDoc((prev) => ({ ...prev, fontFamily }), false)
        }
        lineSpacing={doc.lineSpacing}
        onLineSpacingChange={(lineSpacing) =>
          onUpdateDoc((prev) => ({ ...prev, lineSpacing }), false)
        }
        layoutMode={doc.layoutMode}
        onLayoutModeChange={(layoutMode) =>
          onUpdateDoc((prev) => ({ ...prev, layoutMode }), false)
        }
        zoom={zoom}
        onZoomChange={setZoom}
        onExecCommand={handleExecCommand}
        onInsertInlineCode={handleInsertInlineCode}
        onInsertLink={() => setShowLinkModal(true)}
        onInsertTerminal={() => handleInsertTerminal()}
        onInsertTable={() =>
          insertBlockAfter(focusedBlockIdRef.current, {
            id: createId('tbl'),
            type: 'table',
            data: {
              headers: ['Concept', 'Description', 'Example'],
              rows: [
                ['', '', ''],
                ['', '', ''],
              ],
            },
          })
        }
        onInsertChecklist={() =>
          insertBlockAfter(focusedBlockIdRef.current, {
            id: createId('chk'),
            type: 'checklist',
            items: [
              { id: createId('item'), text: 'Review algorithm steps', checked: false },
              { id: createId('item'), text: 'Run live code demonstration', checked: false },
            ],
          })
        }
        onInsertCallout={() =>
          insertBlockAfter(focusedBlockIdRef.current, {
            id: createId('call'),
            type: 'callout',
            label: 'Key Takeaway',
            html: '<p>Highlight an important concept or classroom reminder here.</p>',
          })
        }
        onInsertDivider={() =>
          insertBlockAfter(focusedBlockIdRef.current, {
            id: createId('div'),
            type: 'divider',
          })
        }
        onInsertImage={(src) =>
          insertBlockAfter(focusedBlockIdRef.current, {
            id: createId('img'),
            type: 'image',
            src,
            caption: '',
          })
        }
        showFindReplace={showFindReplace}
        onToggleFindReplace={() => {
          setShowFindReplace((v) => !v);
          setReplaceFeedback(null);
        }}
      />

      {/* Find & Replace Drawer */}
      {showFindReplace && (
        <div className="no-print flex flex-wrap items-center gap-2 border-b border-black/[0.07] bg-[#FBFBFD] px-5 py-2.5 dark:border-white/[0.08] dark:bg-[#14161B]">
          <input
            type="text"
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder="Find in notes…"
            aria-label="Find text"
            className="w-44 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 text-[13px] text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.1] dark:bg-[#1C1F26] dark:text-[#F5F5F7]"
          />
          <input
            type="text"
            value={replaceQuery}
            onChange={(e) => setReplaceQuery(e.target.value)}
            placeholder="Replace with…"
            aria-label="Replace with text"
            className="w-44 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 text-[13px] text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.1] dark:bg-[#1C1F26] dark:text-[#F5F5F7]"
          />
          <button
            type="button"
            onClick={handleReplaceAll}
            className="rounded-lg bg-[#0071E3] px-3 py-1 text-[12.5px] font-medium text-white hover:bg-[#0077ED] dark:bg-[#2997FF] dark:text-[#0B0C0F]"
          >
            Replace All
          </button>
          {replaceFeedback && (
            <span className="text-[12.5px] text-[#6E6E73] dark:text-[#8E8E93]">
              {replaceFeedback}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowFindReplace(false)}
            aria-label="Close find and replace"
            className="ml-auto rounded-lg p-1 text-[#6E6E73] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Editor Body + Optional Outline Rail */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {showOutline && (
          <aside
            aria-label="Document outline"
            className="no-print hidden w-60 shrink-0 overflow-y-auto border-r border-black/[0.07] bg-[#FBFBFD] p-4 dark:border-white/[0.08] dark:bg-[#111318] md:block"
          >
            <p className="mb-3 text-[12px] font-semibold text-[#6E6E73] dark:text-[#8E8E93]">
              Document Outline
            </p>
            {outline.length === 0 ? (
              <p className="text-[12.5px] text-[#86868B]">
                Add headings or Python terminals to build an interactive outline.
              </p>
            ) : (
              <nav className="space-y-1">
                {outline.map((item, idx) => (
                  <button
                    key={`${item.blockId}-${idx}`}
                    type="button"
                    onClick={() => {
                      document
                        .getElementById(item.blockId)
                        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className={`block w-full truncate rounded-lg py-1.5 text-left text-[12.5px] text-[#424245] transition-colors hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#A1A1A6] dark:hover:bg-white/[0.07] dark:hover:text-[#F5F5F7] ${
                      item.level === 1 ? 'px-2 font-medium' : item.level === 2 ? 'pl-4 pr-2' : 'pl-6 pr-2'
                    }`}
                  >
                    {item.text}
                  </button>
                ))}
              </nav>
            )}
          </aside>
        )}

        {/* Scrollable Document Viewport */}
        <main className="flex-1 overflow-y-auto px-3 py-6 sm:px-8 sm:py-10">
          <div
            style={{
              transform: zoom !== 100 ? `scale(${zoom / 100})` : undefined,
              transformOrigin: 'top center',
              lineHeight: doc.lineSpacing,
            }}
            className={`mx-auto transition-all duration-200 ${fontClass} ${
              doc.layoutMode === 'paginated'
                ? 'max-w-[820px] rounded-2xl border border-black/[0.07] bg-white px-6 py-8 shadow-[0_2px_20px_rgba(0,0,0,0.035)] dark:border-white/[0.08] dark:bg-[#14161B] dark:shadow-[0_4px_24px_rgba(0,0,0,0.35)] sm:px-14 sm:py-14'
                : 'max-w-[960px] px-2 py-2 sm:px-6'
            }`}
          >
            {/* Optional Quiet Subtitle */}
            {doc.subtitle && (
              <p className="mb-3 text-[13px] font-medium text-[#6E6E73] dark:text-[#8E8E93]">
                {doc.subtitle}
              </p>
            )}

            {/* Ordered Document Blocks */}
            {doc.blocks.map((block, index) => {
              if (block.type === 'richtext') {
                return (
                  <RichTextBlock
                    key={block.id}
                    id={block.id}
                    html={block.html}
                    isFirst={index === 0}
                    isLast={index === doc.blocks.length - 1}
                    canDelete={doc.blocks.length > 1}
                    onFocus={(el) => {
                      focusedBlockIdRef.current = block.id;
                      focusedEditableRef.current = el;
                    }}
                    onChange={(html) =>
                      updateBlock(block.id, (b) => (b.type === 'richtext' ? { ...b, html } : b))
                    }
                    onInsertTerminalBelow={() => handleInsertTerminal(block.id)}
                    onMoveUp={() => moveBlock(block.id, -1)}
                    onMoveDown={() => moveBlock(block.id, 1)}
                    onDelete={() => deleteBlock(block.id)}
                  />
                );
              }

              if (block.type === 'terminal') {
                return (
                  <PythonTerminalBlock
                    key={block.id}
                    id={block.id}
                    title={block.title}
                    language={block.language}
                    code={block.code}
                    stdin={block.stdin}
                    lastRun={block.lastRun}
                    collapsed={block.collapsed}
                    onChange={(patch) =>
                      updateBlock(block.id, (b) =>
                        b.type === 'terminal' ? { ...b, ...patch } : b,
                      )
                    }
                    onDelete={() => deleteBlock(block.id)}
                    onAddTextBelow={() => handleInsertTextAfter(block.id)}
                  />
                );
              }

              if (block.type === 'checklist') {
                return (
                  <div
                    key={block.id}
                    id={block.id}
                    className="group my-4 rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-4 dark:border-white/[0.08] dark:bg-[#191C24]"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[12px] font-medium text-[#6E6E73] dark:text-[#8E8E93]">
                        Checklist
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteBlock(block.id)}
                        aria-label="Delete checklist"
                        className="rounded-md p-1 text-[#86868B] opacity-0 transition-opacity hover:text-red-600 group-hover:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="space-y-2">
                      {block.items.map((item) => (
                        <div key={item.id} className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={item.checked}
                            aria-label={`Toggle '${item.text}'`}
                            onChange={(e) =>
                              updateBlock(
                                block.id,
                                (b) =>
                                  b.type === 'checklist'
                                    ? {
                                        ...b,
                                        items: b.items.map((it) =>
                                          it.id === item.id
                                            ? { ...it, checked: e.target.checked }
                                            : it,
                                        ),
                                      }
                                    : b,
                                true,
                              )
                            }
                            className="h-4 w-4 rounded border-black/20 accent-[#0071E3] dark:accent-[#2997FF]"
                          />
                          <input
                            type="text"
                            value={item.text}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.type === 'checklist'
                                  ? {
                                      ...b,
                                      items: b.items.map((it) =>
                                        it.id === item.id ? { ...it, text: e.target.value } : it,
                                      ),
                                    }
                                  : b,
                              )
                            }
                            className={`flex-1 bg-transparent text-[15px] focus:outline-none ${
                              item.checked
                                ? 'text-[#86868B] line-through'
                                : 'text-[#1D1D1F] dark:text-[#ECEEF2]'
                            }`}
                          />
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateBlock(
                          block.id,
                          (b) =>
                            b.type === 'checklist'
                              ? {
                                  ...b,
                                  items: [
                                    ...b.items,
                                    { id: createId('item'), text: 'New task', checked: false },
                                  ],
                                }
                              : b,
                          true,
                        )
                      }
                      className="mt-2.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-[#0071E3] hover:underline dark:text-[#2997FF]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add item</span>
                    </button>
                  </div>
                );
              }

              if (block.type === 'table') {
                return (
                  <div
                    key={block.id}
                    id={block.id}
                    className="group my-5 overflow-hidden rounded-xl border border-black/[0.09] dark:border-white/[0.1]"
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-[14px]">
                        <thead>
                          <tr className="border-b border-black/[0.08] bg-[#F5F5F7] dark:border-white/[0.08] dark:bg-[#1B1E27]">
                            {block.data.headers.map((header, colIdx) => (
                              <th key={colIdx} className="p-0">
                                <input
                                  type="text"
                                  value={header}
                                  aria-label={`Table header ${colIdx + 1}`}
                                  onChange={(e) =>
                                    updateBlock(block.id, (b) => {
                                      if (b.type !== 'table') return b;
                                      const headers = [...b.data.headers];
                                      headers[colIdx] = e.target.value;
                                      return { ...b, data: { ...b.data, headers } };
                                    })
                                  }
                                  className="w-full bg-transparent px-3.5 py-2.5 font-semibold text-[#1D1D1F] focus:bg-white/60 focus:outline-none dark:text-[#F5F5F7] dark:focus:bg-white/[0.06]"
                                />
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {block.data.rows.map((row, rowIdx) => (
                            <tr
                              key={rowIdx}
                              className="border-b border-black/[0.06] last:border-b-0 dark:border-white/[0.06]"
                            >
                              {row.map((cell, colIdx) => (
                                <td key={colIdx} className="p-0">
                                  <input
                                    type="text"
                                    value={cell}
                                    aria-label={`Row ${rowIdx + 1} column ${colIdx + 1}`}
                                    onChange={(e) =>
                                      updateBlock(block.id, (b) => {
                                        if (b.type !== 'table') return b;
                                        const rows = b.data.rows.map((r, ri) =>
                                          ri === rowIdx
                                            ? r.map((c, ci) =>
                                                ci === colIdx ? e.target.value : c,
                                              )
                                            : r,
                                        );
                                        return { ...b, data: { ...b.data, rows } };
                                      })
                                    }
                                    className="w-full bg-transparent px-3.5 py-2 text-[#424245] focus:bg-[#0071E3]/[0.04] focus:outline-none dark:text-[#D1D1D6] dark:focus:bg-white/[0.04]"
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="no-print flex items-center justify-between border-t border-black/[0.06] bg-[#FAFAFC] px-3 py-1.5 text-[12px] dark:border-white/[0.06] dark:bg-[#161920]">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            updateBlock(
                              block.id,
                              (b) =>
                                b.type === 'table'
                                  ? {
                                      ...b,
                                      data: {
                                        ...b.data,
                                        rows: [
                                          ...b.data.rows,
                                          new Array(b.data.headers.length).fill(''),
                                        ],
                                      },
                                    }
                                  : b,
                              true,
                            )
                          }
                          className="font-medium text-[#0071E3] hover:underline dark:text-[#2997FF]"
                        >
                          + Add Row
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateBlock(
                              block.id,
                              (b) =>
                                b.type === 'table'
                                  ? {
                                      ...b,
                                      data: {
                                        headers: [...b.data.headers, `Column ${b.data.headers.length + 1}`],
                                        rows: b.data.rows.map((r) => [...r, '']),
                                      },
                                    }
                                  : b,
                              true,
                            )
                          }
                          className="font-medium text-[#0071E3] hover:underline dark:text-[#2997FF]"
                        >
                          + Add Column
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteBlock(block.id)}
                        aria-label="Delete table"
                        className="text-[#86868B] hover:text-red-600 dark:hover:text-red-400"
                      >
                        Remove table
                      </button>
                    </div>
                  </div>
                );
              }

              if (block.type === 'callout') {
                return (
                  <div
                    key={block.id}
                    id={block.id}
                    className="group my-4 rounded-2xl border border-[#0071E3]/20 bg-[#0071E3]/[0.045] p-4 dark:border-[#2997FF]/25 dark:bg-[#2997FF]/[0.08]"
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <input
                        type="text"
                        value={block.label}
                        aria-label="Callout title"
                        onChange={(e) =>
                          updateBlock(block.id, (b) =>
                            b.type === 'callout' ? { ...b, label: e.target.value } : b,
                          )
                        }
                        className="bg-transparent text-[13px] font-semibold text-[#0058B0] focus:outline-none dark:text-[#66B2FF]"
                      />
                      <button
                        type="button"
                        onClick={() => deleteBlock(block.id)}
                        aria-label="Delete callout"
                        className="rounded-md p-1 text-[#6E6E73] opacity-0 transition-opacity hover:text-red-600 group-hover:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <RichTextBlock
                      id={`${block.id}_inner`}
                      html={block.html}
                      canDelete={false}
                      isFirst
                      isLast
                      onFocus={(el) => {
                        focusedBlockIdRef.current = block.id;
                        focusedEditableRef.current = el;
                      }}
                      onChange={(html) =>
                        updateBlock(block.id, (b) => (b.type === 'callout' ? { ...b, html } : b))
                      }
                      onInsertTerminalBelow={() => handleInsertTerminal(block.id)}
                      onMoveUp={() => {}}
                      onMoveDown={() => {}}
                      onDelete={() => {}}
                    />
                  </div>
                );
              }

              if (block.type === 'image') {
                return (
                  <figure
                    key={block.id}
                    id={block.id}
                    className="group my-5 overflow-hidden rounded-2xl border border-black/[0.08] bg-[#FAFAFC] p-3 dark:border-white/[0.08] dark:bg-[#191C24]"
                  >
                    <img
                      src={block.src}
                      alt={block.caption || 'Inserted document image'}
                      referrerPolicy="no-referrer"
                      className="mx-auto max-h-[420px] rounded-xl object-contain"
                    />
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={block.caption}
                        placeholder="Add image caption…"
                        aria-label="Image caption"
                        onChange={(e) =>
                          updateBlock(block.id, (b) =>
                            b.type === 'image' ? { ...b, caption: e.target.value } : b,
                          )
                        }
                        className="flex-1 bg-transparent text-center text-[12.5px] text-[#6E6E73] focus:outline-none dark:text-[#8E8E93]"
                      />
                      <button
                        type="button"
                        onClick={() => deleteBlock(block.id)}
                        aria-label="Remove image"
                        className="rounded-md p-1 text-[#86868B] hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </figure>
                );
              }

              return (
                <div key={block.id} id={block.id} className="group relative my-6 flex items-center">
                  <hr className="flex-1 border-t border-black/[0.1] dark:border-white/[0.12]" />
                  <button
                    type="button"
                    onClick={() => deleteBlock(block.id)}
                    aria-label="Remove divider"
                    className="no-print ml-2 rounded-md p-1 text-[#86868B] opacity-0 transition-opacity hover:text-red-600 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}

            {/* Quick Inline Block Insertion Bar */}
            <div className="no-print mt-8 flex flex-wrap items-center gap-2 border-t border-black/[0.07] pt-5 dark:border-white/[0.08]">
              <span className="mr-1 text-[12.5px] text-[#86868B]">Insert block:</span>
              <button
                type="button"
                onClick={() =>
                  insertBlockAfter(doc.blocks[doc.blocks.length - 1]?.id ?? null, {
                    id: createId('rt'),
                    type: 'richtext',
                    html: '<p></p>',
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.08] bg-[#FAFAFC] px-3 py-1.5 text-[12.5px] font-medium text-[#1D1D1F] transition-colors hover:bg-black/[0.05] dark:border-white/[0.1] dark:bg-[#1A1D24] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Notes</span>
              </button>
              <button
                type="button"
                onClick={() => handleInsertTerminal(doc.blocks[doc.blocks.length - 1]?.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#0071E3]/25 bg-[#0071E3]/[0.07] px-3 py-1.5 text-[12.5px] font-medium text-[#0071E3] transition-colors hover:bg-[#0071E3]/[0.12] dark:border-[#2997FF]/30 dark:bg-[#2997FF]/12 dark:text-[#66B2FF] dark:hover:bg-[#2997FF]/20"
              >
                <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Python Terminal</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  insertBlockAfter(doc.blocks[doc.blocks.length - 1]?.id ?? null, {
                    id: createId('tbl'),
                    type: 'table',
                    data: {
                      headers: ['Topic', 'Details', 'Complexity'],
                      rows: [['', '', '']],
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.08] bg-[#FAFAFC] px-3 py-1.5 text-[12.5px] font-medium text-[#1D1D1F] transition-colors hover:bg-black/[0.05] dark:border-white/[0.1] dark:bg-[#1A1D24] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
              >
                <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Table</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  insertBlockAfter(doc.blocks[doc.blocks.length - 1]?.id ?? null, {
                    id: createId('chk'),
                    type: 'checklist',
                    items: [{ id: createId('item'), text: 'Classroom checkpoint', checked: false }],
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.08] bg-[#FAFAFC] px-3 py-1.5 text-[12.5px] font-medium text-[#1D1D1F] transition-colors hover:bg-black/[0.05] dark:border-white/[0.1] dark:bg-[#1A1D24] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
              >
                <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Checklist</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  insertBlockAfter(doc.blocks[doc.blocks.length - 1]?.id ?? null, {
                    id: createId('call'),
                    type: 'callout',
                    label: 'Teaching Note',
                    html: '<p>Key insight for students.</p>',
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.08] bg-[#FAFAFC] px-3 py-1.5 text-[12.5px] font-medium text-[#1D1D1F] transition-colors hover:bg-black/[0.05] dark:border-white/[0.1] dark:bg-[#1A1D24] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
              >
                <MessageSquareQuote className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Callout</span>
              </button>
            </div>
          </div>

          {/* Quiet Unboxed Document Metadata Footer */}
          <div className="no-print mx-auto mt-4 flex max-w-[820px] items-center justify-center gap-2 text-[12px] text-[#86868B] tabular-nums">
            <span>{stats.words} words</span>
            <span aria-hidden="true">·</span>
            <span>{stats.characters} characters</span>
            <span aria-hidden="true">·</span>
            <span>
              {stats.terminalCount} {stats.terminalCount === 1 ? 'terminal' : 'terminals'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{stats.readingMinutes} min read</span>
            <span aria-hidden="true">·</span>
            <span>Saved locally</span>
          </div>
        </main>
      </div>

      {/* Accessible Insert Link Dialog */}
      {showLinkModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="insert-link-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleApplyLink}
            className="w-full max-w-md rounded-2xl border border-black/[0.1] bg-white p-6 shadow-2xl dark:border-white/[0.12] dark:bg-[#1C1F26]"
          >
            <h2 id="insert-link-title" className="text-[16px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Insert Link
            </h2>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[#6E6E73] dark:text-[#8E8E93]">
                  URL
                </label>
                <input
                  type="url"
                  required
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://docs.python.org/3/"
                  className="w-full rounded-xl border border-black/[0.1] bg-[#FAFAFC] px-3 py-2 text-[13.5px] text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.1] dark:bg-[#111318] dark:text-[#F5F5F7]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[#6E6E73] dark:text-[#8E8E93]">
                  Display Text (optional)
                </label>
                <input
                  type="text"
                  value={linkLabel}
                  onChange={(e) => setLinkLabel(e.target.value)}
                  placeholder="Python Documentation"
                  className="w-full rounded-xl border border-black/[0.1] bg-[#FAFAFC] px-3 py-2 text-[13.5px] text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.1] dark:bg-[#111318] dark:text-[#F5F5F7]"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLinkModal(false)}
                className="rounded-xl px-4 py-2 text-[13px] font-medium text-[#6E6E73] hover:bg-black/[0.05] dark:text-[#8E8E93] dark:hover:bg-white/[0.08]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#0071E3] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#0077ED] dark:bg-[#2997FF] dark:text-[#0B0C0F]"
              >
                Insert
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
