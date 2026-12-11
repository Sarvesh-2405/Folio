import React, { useRef } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckSquare,
  Code,
  FileSpreadsheet,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  MessageSquareQuote,
  Minus,
  Redo2,
  Search,
  Strikethrough,
  Terminal,
  Underline,
  Undo2,
} from 'lucide-react';
import type { DocFontFamily, PageLayoutMode } from '../types/workspace';

interface DocsToolbarProps {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  fontFamily: DocFontFamily;
  onFontFamilyChange: (font: DocFontFamily) => void;
  lineSpacing: number;
  onLineSpacingChange: (spacing: number) => void;
  layoutMode: PageLayoutMode;
  onLayoutModeChange: (mode: PageLayoutMode) => void;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onExecCommand: (cmd: string, value?: string) => void;
  onInsertInlineCode: () => void;
  onInsertLink: () => void;
  onInsertTerminal: () => void;
  onInsertTable: () => void;
  onInsertChecklist: () => void;
  onInsertCallout: () => void;
  onInsertDivider: () => void;
  onInsertImage: (dataUrl: string) => void;
  showFindReplace: boolean;
  onToggleFindReplace: () => void;
}

const ToolbarDivider = () => (
  <span className="mx-1 h-4 w-px shrink-0 bg-black/[0.1] dark:bg-white/[0.12]" aria-hidden="true" />
);

export const DocsToolbar: React.FC<DocsToolbarProps> = ({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  fontFamily,
  onFontFamilyChange,
  lineSpacing,
  onLineSpacingChange,
  layoutMode,
  onLayoutModeChange,
  zoom,
  onZoomChange,
  onExecCommand,
  onInsertInlineCode,
  onInsertLink,
  onInsertTerminal,
  onInsertTable,
  onInsertChecklist,
  onInsertCallout,
  onInsertDivider,
  onInsertImage,
  showFindReplace,
  onToggleFindReplace,
}) => {
  const imageInputRef = useRef<HTMLInputElement>(null);

  const iconBtnClass =
    'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#424245] transition-colors duration-150 hover:bg-black/[0.06] hover:text-[#1D1D1F] disabled:opacity-35 dark:text-[#A1A1A6] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]';

  const selectClass =
    'h-7 shrink-0 rounded-lg border border-black/[0.08] bg-white/80 px-1.5 text-[12px] font-medium text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.1] dark:bg-[#1E2129] dark:text-[#F5F5F7]';

  const handleStyleSelect = (tag: string) => {
    if (!tag) return;
    onExecCommand('formatBlock', tag);
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onInsertImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div
      role="toolbar"
      aria-label="Document formatting toolbar"
      className="no-print sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-black/[0.07] bg-white/85 px-3 py-1.5 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#14161B]/85 sm:px-4"
    >
      <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto py-0.5">
        {/* Undo / Redo */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo (⌘Z)"
          className={iconBtnClass}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo (⌘⇧Z)"
          className={iconBtnClass}
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>

        <ToolbarDivider />

        {/* Heading / Paragraph Style */}
        <select
          defaultValue="P"
          onChange={(e) => handleStyleSelect(e.target.value)}
          aria-label="Text style"
          className={selectClass}
        >
          <option value="P">Normal</option>
          <option value="H1">Heading 1</option>
          <option value="H2">Heading 2</option>
          <option value="H3">Heading 3</option>
          <option value="BLOCKQUOTE">Quote</option>
        </select>

        {/* Font Family */}
        <select
          value={fontFamily}
          onChange={(e) => onFontFamilyChange(e.target.value as DocFontFamily)}
          aria-label="Document font family"
          className={selectClass}
        >
          <option value="sans">Sans</option>
          <option value="serif">Serif</option>
          <option value="mono">Mono</option>
        </select>

        {/* Font Size */}
        <select
          defaultValue="3"
          onChange={(e) => onExecCommand('fontSize', e.target.value)}
          aria-label="Selection font size"
          className={selectClass}
        >
          <option value="2">Small</option>
          <option value="3">16px</option>
          <option value="4">Large</option>
          <option value="5">XL</option>
        </select>

        <ToolbarDivider />

        {/* Basic Character Formatting */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('bold')}
          aria-label="Bold"
          title="Bold (⌘B)"
          className={iconBtnClass}
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('italic')}
          aria-label="Italic"
          title="Italic (⌘I)"
          className={iconBtnClass}
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('underline')}
          aria-label="Underline"
          title="Underline (⌘U)"
          className={iconBtnClass}
        >
          <Underline className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('strikeThrough')}
          aria-label="Strikethrough"
          title="Strikethrough"
          className={iconBtnClass}
        >
          <Strikethrough className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onInsertInlineCode}
          aria-label="Inline code"
          title="Inline code"
          className={iconBtnClass}
        >
          <Code className="h-3.5 w-3.5" />
        </button>

        {/* Text Color & Highlight */}
        <label
          title="Text color"
          className="relative inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[12.5px] font-semibold text-[#1D1D1F] hover:bg-black/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
        >
          <span className="border-b-2 border-[#0071E3] leading-none">A</span>
          <input
            type="color"
            aria-label="Text color"
            defaultValue="#1D1D1F"
            onChange={(e) => onExecCommand('foreColor', e.target.value)}
            className="sr-only"
          />
        </label>

        <label
          title="Highlight color"
          className="relative inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#424245] hover:bg-black/[0.06] dark:text-[#A1A1A6] dark:hover:bg-white/[0.08]"
        >
          <Highlighter className="h-3.5 w-3.5" />
          <input
            type="color"
            aria-label="Highlight color"
            defaultValue="#FEF08A"
            onChange={(e) => onExecCommand('hiliteColor', e.target.value)}
            className="sr-only"
          />
        </label>

        <ToolbarDivider />

        {/* Alignment */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('justifyLeft')}
          aria-label="Align left"
          title="Align left"
          className={iconBtnClass}
        >
          <AlignLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('justifyCenter')}
          aria-label="Align center"
          title="Align center"
          className={iconBtnClass}
        >
          <AlignCenter className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('justifyRight')}
          aria-label="Align right"
          title="Align right"
          className={iconBtnClass}
        >
          <AlignRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('justifyFull')}
          aria-label="Justify"
          title="Justify"
          className={iconBtnClass}
        >
          <AlignJustify className="h-3.5 w-3.5" />
        </button>

        <ToolbarDivider />

        {/* Lists & Rich Inserts */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('insertUnorderedList')}
          aria-label="Bulleted list"
          title="Bulleted list"
          className={iconBtnClass}
        >
          <List className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('insertOrderedList')}
          aria-label="Numbered list"
          title="Numbered list"
          className={iconBtnClass}
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onInsertChecklist}
          aria-label="Insert checklist"
          title="Insert checklist"
          className={iconBtnClass}
        >
          <CheckSquare className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onInsertTable}
          aria-label="Insert table"
          title="Insert table"
          className={iconBtnClass}
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onInsertCallout}
          aria-label="Insert callout box"
          title="Insert note callout"
          className={iconBtnClass}
        >
          <MessageSquareQuote className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onInsertLink}
          aria-label="Insert link"
          title="Insert link"
          className={iconBtnClass}
        >
          <Link2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          aria-label="Insert image"
          title="Insert image"
          className={iconBtnClass}
        >
          <ImageIcon className="h-3.5 w-3.5" />
        </button>
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          onChange={handleImagePick}
          className="hidden"
        />
        <button
          type="button"
          onClick={onInsertDivider}
          aria-label="Insert divider"
          title="Insert divider"
          className={iconBtnClass}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <ToolbarDivider />

        {/* Line Spacing, Page Mode & Zoom */}
        <select
          value={String(lineSpacing)}
          onChange={(e) => onLineSpacingChange(Number(e.target.value))}
          aria-label="Line spacing"
          title="Line spacing"
          className={selectClass}
        >
          <option value="1.35">1.35×</option>
          <option value="1.5">1.5×</option>
          <option value="1.65">1.65×</option>
          <option value="2">2.0×</option>
        </select>

        <select
          value={layoutMode}
          onChange={(e) => onLayoutModeChange(e.target.value as PageLayoutMode)}
          aria-label="Page layout mode"
          className={selectClass}
        >
          <option value="paginated">Page</option>
          <option value="pageless">Flow</option>
        </select>

        <select
          value={String(zoom)}
          onChange={(e) => onZoomChange(Number(e.target.value))}
          aria-label="Document zoom"
          className={selectClass}
        >
          <option value="90">90%</option>
          <option value="100">100%</option>
          <option value="110">110%</option>
          <option value="125">125%</option>
        </select>

        <button
          type="button"
          onClick={onToggleFindReplace}
          aria-label="Find and replace"
          aria-pressed={showFindReplace}
          title="Find and replace"
          className={`${iconBtnClass} ${showFindReplace ? 'bg-black/[0.08] text-[#1D1D1F] dark:bg-white/[0.12] dark:text-[#F5F5F7]' : ''}`}
        >
          <Search className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Permanently Pinned Teacher Action: Insert Inline Python Terminal */}
      <div className="flex shrink-0 items-center border-l border-black/[0.08] pl-2.5 dark:border-white/[0.1]">
        <button
          type="button"
          onClick={onInsertTerminal}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#1D1D1F] px-3 text-[12.5px] font-medium text-white whitespace-nowrap transition-all duration-150 hover:bg-[#333336] active:scale-[0.98] dark:bg-[#F5F5F7] dark:text-[#0B0C0F] dark:hover:bg-white"
        >
          <Terminal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>+ Terminal</span>
        </button>
      </div>
    </div>
  );
};
