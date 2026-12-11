import React from 'react';
import {
  Copy,
  FileCode2,
  FilePlus2,
  FileText,
  FileUp,
  Moon,
  PanelLeftClose,
  Search,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { FolioDocument, ThemeMode, WorkspaceMode } from '../types/workspace';
import { computeDocumentStats } from '../utils/docHelpers';

interface SidebarProps {
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  documents: FolioDocument[];
  activeDocId: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectDoc: (id: string) => void;
  onCreateDoc: () => void;
  onDuplicateDoc: (id: string) => void;
  onToggleStar: (id: string) => void;
  onDeleteDoc: (id: string) => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  isOpen: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  mode,
  onModeChange,
  documents,
  activeDocId,
  searchQuery,
  onSearchChange,
  onSelectDoc,
  onCreateDoc,
  onDuplicateDoc,
  onToggleStar,
  onDeleteDoc,
  theme,
  onThemeChange,
  isOpen,
  onClose,
}) => {
  const starredDocs = documents.filter((d) => d.starred);
  const regularDocs = documents.filter((d) => !d.starred);

  const renderDocItem = (doc: FolioDocument) => {
    const isActive = mode === 'docs' && doc.id === activeDocId;
    const stats = computeDocumentStats(doc);

    return (
      <div
        key={doc.id}
        className={`group relative rounded-xl px-3 py-2.5 transition-colors duration-150 ${
          isActive
            ? 'bg-black/[0.06] text-[#1D1D1F] dark:bg-white/[0.1] dark:text-[#F5F5F7]'
            : 'text-[#424245] hover:bg-black/[0.035] dark:text-[#A1A1A6] dark:hover:bg-white/[0.05]'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onSelectDoc(doc.id);
            onModeChange('docs');
          }}
          className="flex w-full min-w-0 flex-col items-start text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] rounded-md"
        >
          <span className="flex w-full items-center gap-1.5 text-[13.5px] font-medium leading-snug text-[#1D1D1F] dark:text-[#F5F5F7]">
            {doc.source === 'pdf-import' ? (
              <FileUp className="h-3.5 w-3.5 shrink-0 text-[#0071E3] dark:text-[#2997FF]" aria-hidden="true" />
            ) : stats.terminalCount > 0 ? (
              <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#8E8E93]" aria-hidden="true" />
            ) : (
              <FileText className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#8E8E93]" aria-hidden="true" />
            )}
            <span className="truncate">{doc.title || 'Untitled Document'}</span>
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 pl-5 text-[11.5px] whitespace-nowrap text-[#6E6E73] dark:text-[#8E8E93] tabular-nums">
            <span>{stats.words} words</span>
            {stats.terminalCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {stats.terminalCount} {stats.terminalCount === 1 ? 'terminal' : 'terminals'}
                </span>
              </>
            )}
          </span>
        </button>

        <div className="pointer-events-none absolute right-2 top-2 flex items-center gap-0.5 rounded-lg bg-[#FBFBFD]/95 px-1 py-0.5 opacity-0 shadow-xs backdrop-blur-sm transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100 dark:bg-[#1B1E26]/95">
          <button
            type="button"
            onClick={() => onToggleStar(doc.id)}
            aria-label={doc.starred ? `Unstar '${doc.title}'` : `Star '${doc.title}'`}
            title={doc.starred ? 'Remove star' : 'Star document'}
            className="rounded-md p-1 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
          >
            <Star
              className={`h-3.5 w-3.5 ${doc.starred ? 'fill-amber-400 text-amber-500' : ''}`}
            />
          </button>
          <button
            type="button"
            onClick={() => onDuplicateDoc(doc.id)}
            aria-label={`Duplicate '${doc.title}'`}
            title="Duplicate document"
            className="rounded-md p-1 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          {documents.length > 1 && (
            <button
              type="button"
              onClick={() => onDeleteDoc(doc.id)}
              aria-label={`Delete '${doc.title}'`}
              title="Delete document"
              className="rounded-md p-1 text-[#6E6E73] hover:bg-red-500/10 hover:text-red-600 dark:text-[#8E8E93] dark:hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const sidebarContent = (
    <aside
      aria-label="Workspace navigation"
      className="no-print flex h-full w-[268px] shrink-0 flex-col border-r border-black/[0.08] bg-[#FBFBFD] text-[#1D1D1F] dark:border-white/[0.08] dark:bg-[#111318] dark:text-[#F5F5F7]"
    >
      {/* Top Brand Lockup */}
      <div className="flex h-14 items-center justify-between px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1D1D1F] text-white dark:bg-[#F5F5F7] dark:text-[#111318]">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
              <path d="M6 4h9l3 3v13H6z" strokeLinejoin="round" />
              <path d="M9 12l2 2-2 2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M13 16h3" strokeLinecap="round" />
            </svg>
          </div>
          <span className="text-[16px] font-semibold tracking-[-0.02em] whitespace-nowrap">
            Folio
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          className="rounded-lg p-1.5 text-[#6E6E73] transition-colors hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
        >
          <PanelLeftClose className="hidden h-4 w-4 lg:block" />
          <X className="h-4 w-4 lg:hidden" />
        </button>
      </div>

      {/* Primary Mode Switcher (Apple Segmented Control) */}
      <div className="px-3 pb-3">
        <div
          role="tablist"
          aria-label="Workspace studio"
          className="grid grid-cols-2 gap-1 rounded-xl bg-black/[0.05] p-1 dark:bg-white/[0.06]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'docs'}
            onClick={() => onModeChange('docs')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-all duration-150 ${
              mode === 'docs'
                ? 'bg-white text-[#1D1D1F] shadow-xs dark:bg-[#23262F] dark:text-[#F5F5F7]'
                : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:text-[#F5F5F7]'
            }`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Docs</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'pdf'}
            onClick={() => onModeChange('pdf')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-all duration-150 ${
              mode === 'pdf'
                ? 'bg-white text-[#1D1D1F] shadow-xs dark:bg-[#23262F] dark:text-[#F5F5F7]'
                : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:text-[#F5F5F7]'
            }`}
          >
            <FileUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>PDF Studio</span>
          </button>
        </div>
      </div>

      {/* New Document + Search */}
      <div className="space-y-2 px-3 pb-3">
        <button
          type="button"
          onClick={() => {
            onCreateDoc();
            onModeChange('docs');
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0071E3] px-3.5 py-2 text-[13.5px] font-medium text-white shadow-xs transition-all duration-150 hover:bg-[#0077ED] active:scale-[0.99] dark:bg-[#2997FF] dark:text-[#0B0C0F] dark:hover:bg-[#4AA8FF]"
        >
          <FilePlus2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">New Document</span>
        </button>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search notes & code..."
            aria-label="Search documents"
            className="w-full rounded-xl border border-black/[0.08] bg-white py-1.5 pl-8 pr-3 text-[13px] text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.08] dark:bg-[#181B22] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-[#2997FF]"
          />
        </div>
      </div>

      {/* Document Lists */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-4">
        {starredDocs.length > 0 && (
          <div className="mb-3">
            <p className="px-3 pb-1.5 pt-1 text-[11.5px] font-medium text-[#86868B] dark:text-[#6E6E73]">
              Pinned
            </p>
            <div className="space-y-0.5">{starredDocs.map(renderDocItem)}</div>
          </div>
        )}

        <div>
          <p className="px-3 pb-1.5 pt-1 text-[11.5px] font-medium text-[#86868B] dark:text-[#6E6E73]">
            Documents
          </p>
          {regularDocs.length === 0 && starredDocs.length === 0 ? (
            <p className="px-3 py-6 text-center text-[12.5px] text-[#86868B]">
              No matching documents.
            </p>
          ) : (
            <div className="space-y-0.5">{regularDocs.map(renderDocItem)}</div>
          )}
        </div>
      </div>

      {/* Appearance Toggle Footer */}
      <div className="border-t border-black/[0.07] p-3 dark:border-white/[0.08]">
        <div
          role="group"
          aria-label="Appearance theme"
          className="grid grid-cols-2 gap-1 rounded-xl bg-black/[0.05] p-1 dark:bg-white/[0.06]"
        >
          <button
            type="button"
            onClick={() => onThemeChange('light')}
            aria-pressed={theme === 'light'}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12.5px] font-medium whitespace-nowrap transition-all duration-150 ${
              theme === 'light'
                ? 'bg-white text-[#1D1D1F] shadow-xs'
                : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:text-[#F5F5F7]'
            }`}
          >
            <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => onThemeChange('dark')}
            aria-pressed={theme === 'dark'}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12.5px] font-medium whitespace-nowrap transition-all duration-150 ${
              theme === 'dark'
                ? 'bg-[#23262F] text-[#F5F5F7] shadow-xs'
                : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:text-[#F5F5F7]'
            }`}
          >
            <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Dark</span>
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div className={`hidden lg:block ${isOpen ? 'w-[268px]' : 'w-0 overflow-hidden'} transition-[width] duration-200 ease-out`}>
        {isOpen && sidebarContent}
      </div>

      {/* Mobile slide-over drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-xs"
            onClick={onClose}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-2xl">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
