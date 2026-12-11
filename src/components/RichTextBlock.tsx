import React, { useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, Terminal, Trash2 } from 'lucide-react';

interface RichTextBlockProps {
  id: string;
  html: string;
  placeholder?: string;
  isFirst?: boolean;
  isLast?: boolean;
  canDelete?: boolean;
  onChange: (html: string) => void;
  onFocus: (el: HTMLDivElement) => void;
  onInsertTerminalBelow: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
}

export const RichTextBlock: React.FC<RichTextBlockProps> = ({
  id,
  html,
  placeholder = 'Write lecture notes, explanations, or press + Terminal to run Python inline…',
  isFirst,
  isLast,
  canDelete,
  onChange,
  onFocus,
  onInsertTerminalBelow,
  onMoveUp,
  onMoveDown,
  onDelete,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastHtmlRef = useRef<string>(html);

  // Sync external HTML updates (undo/redo, switching docs, find & replace) without losing cursor while typing
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (html !== lastHtmlRef.current && el.innerHTML !== html) {
      el.innerHTML = html;
      lastHtmlRef.current = html;
    }
  }, [html]);

  // Initial mount hydration
  useEffect(() => {
    const el = editorRef.current;
    if (el) {
      el.innerHTML = html;
      lastHtmlRef.current = html;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return (
    <div id={id} className="group relative my-2">
      {/* Subtle floating block action rail on hover */}
      <div className="no-print absolute -top-3 right-0 z-10 flex items-center gap-0.5 rounded-lg border border-black/[0.08] bg-white/95 px-1 py-0.5 opacity-0 shadow-xs backdrop-blur-md transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 dark:border-white/[0.1] dark:bg-[#1C1F26]/95">
        <button
          type="button"
          onClick={onInsertTerminalBelow}
          title="Insert Python Terminal below this note"
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium text-[#0071E3] hover:bg-[#0071E3]/10 dark:text-[#2997FF] dark:hover:bg-[#2997FF]/15"
        >
          <Terminal className="h-3 w-3" aria-hidden="true" />
          <span>Add Terminal</span>
        </button>
        {!isFirst && (
          <button
            type="button"
            onClick={onMoveUp}
            aria-label="Move block up"
            title="Move block up"
            className="rounded-md p-1 text-[#6E6E73] hover:bg-black/[0.05] dark:text-[#8E8E93] dark:hover:bg-white/[0.08]"
          >
            <ArrowUp className="h-3 w-3" />
          </button>
        )}
        {!isLast && (
          <button
            type="button"
            onClick={onMoveDown}
            aria-label="Move block down"
            title="Move block down"
            className="rounded-md p-1 text-[#6E6E73] hover:bg-black/[0.05] dark:text-[#8E8E93] dark:hover:bg-white/[0.08]"
          >
            <ArrowDown className="h-3 w-3" />
          </button>
        )}
        {canDelete && (
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete text block"
            title="Delete text block"
            className="rounded-md p-1 text-[#6E6E73] hover:bg-red-500/10 hover:text-red-600 dark:text-[#8E8E93] dark:hover:text-red-400"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        )}
      </div>

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Document rich text block"
        data-placeholder={placeholder}
        onFocus={(e) => onFocus(e.currentTarget)}
        onInput={(e) => {
          const next = e.currentTarget.innerHTML;
          lastHtmlRef.current = next;
          onChange(next);
        }}
        className="folio-prose min-h-[2.25rem] rounded-xl px-1 py-1 text-[16px] text-[#1D1D1F] dark:text-[#ECEEF2]"
      />
    </div>
  );
};
