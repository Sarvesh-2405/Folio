import { useCallback, useEffect, useMemo, useState } from 'react';
import { DocsWorkspace } from './components/DocsWorkspace';
import { PdfStudioWorkspace } from './components/PdfStudioWorkspace';
import { Sidebar } from './components/Sidebar';
import type { FolioDocument, ThemeMode, WorkspaceMode } from './types/workspace';
import { createId, createStarterDocuments, filterDocuments } from './utils/docHelpers';

const STORAGE_DOCS_KEY = 'folio_documents_v1';
const STORAGE_THEME_KEY = 'folio_theme_v1';
const STORAGE_ACTIVE_DOC_KEY = 'folio_active_doc_v1';

function loadInitialDocuments(): FolioDocument[] {
  try {
    const raw = localStorage.getItem(STORAGE_DOCS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FolioDocument[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Fallback to starter lessons
  }
  return createStarterDocuments();
}

function loadInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage error
  }
  return 'light';
}

export default function App() {
  const [documents, setDocuments] = useState<FolioDocument[]>(loadInitialDocuments);
  const [activeDocId, setActiveDocId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ACTIVE_DOC_KEY);
      if (saved) return saved;
    } catch {
      // Ignore
    }
    return loadInitialDocuments()[0].id;
  });
  const [mode, setMode] = useState<WorkspaceMode>('docs');
  const [theme, setTheme] = useState<ThemeMode>(loadInitialTheme);
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );

  // Per-session undo/redo snapshots for the active document
  const [historyPast, setHistoryPast] = useState<FolioDocument[]>([]);
  const [historyFuture, setHistoryFuture] = useState<FolioDocument[]>([]);

  // Auto-collapse sidebar drawer when viewport narrows below desktop breakpoint
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleChange = (e: MediaQueryListEvent) => {
      setSidebarOpen(e.matches);
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Apply Tailwind v4 `.dark` class cleanly to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme]);

  // Persist documents to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DOCS_KEY, JSON.stringify(documents));
    } catch {
      // Ignore quota errors
    }
  }, [documents]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ACTIVE_DOC_KEY, activeDocId);
    } catch {
      // Ignore
    }
  }, [activeDocId]);

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? documents[0],
    [documents, activeDocId],
  );

  const visibleDocuments = useMemo(
    () => filterDocuments(documents, searchQuery),
    [documents, searchQuery],
  );

  const handleSelectDoc = useCallback((id: string) => {
    setActiveDocId(id);
    setHistoryPast([]);
    setHistoryFuture([]);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, []);

  const handleUpdateActiveDoc = useCallback(
    (updater: (prev: FolioDocument) => FolioDocument, recordHistory = false) => {
      setDocuments((prevDocs) => {
        const target = prevDocs.find((d) => d.id === activeDoc.id);
        if (!target) return prevDocs;
        if (recordHistory) {
          setHistoryPast((past) => [...past.slice(-24), target]);
          setHistoryFuture([]);
        }
        const nextDoc: FolioDocument = {
          ...updater(target),
          updatedAt: new Date().toISOString(),
        };
        return prevDocs.map((d) => (d.id === target.id ? nextDoc : d));
      });
    },
    [activeDoc.id],
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((future) => [activeDoc, ...future.slice(0, 24)]);
      setDocuments((docs) => docs.map((d) => (d.id === previous.id ? previous : d)));
      return past.slice(0, -1);
    });
  }, [activeDoc]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setHistoryPast((past) => [...past.slice(-24), activeDoc]);
      setDocuments((docs) => docs.map((d) => (d.id === next.id ? next : d)));
      return future.slice(1);
    });
  }, [activeDoc]);

  const handleCreateDoc = useCallback(() => {
    const now = new Date().toISOString();
    const fresh: FolioDocument = {
      id: createId('doc'),
      title: 'Untitled Lesson Notes',
      starred: false,
      source: 'created',
      fontFamily: 'sans',
      lineSpacing: 1.65,
      layoutMode: 'paginated',
      blocks: [
        {
          id: createId('rt'),
          type: 'richtext',
          html: '<h1>Untitled Lesson Notes</h1><p>Start writing your notes here, or click <strong>+ Terminal</strong> in the toolbar to embed a live Python 3 compiler.</p>',
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    setDocuments((prev) => [fresh, ...prev]);
    setActiveDocId(fresh.id);
    setHistoryPast([]);
    setHistoryFuture([]);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, []);

  const handleDuplicateDoc = useCallback((id: string) => {
    setDocuments((prev) => {
      const src = prev.find((d) => d.id === id);
      if (!src) return prev;
      const now = new Date().toISOString();
      const copy: FolioDocument = {
        ...src,
        id: createId('doc'),
        title: `${src.title} (Copy)`,
        starred: false,
        blocks: src.blocks.map((b) => ({ ...b, id: createId(b.type) })),
        createdAt: now,
        updatedAt: now,
      };
      setActiveDocId(copy.id);
      return [copy, ...prev];
    });
  }, []);

  const handleToggleStar = useCallback((id: string) => {
    setDocuments((prev) =>
      prev.map((d) => (d.id === id ? { ...d, starred: !d.starred } : d)),
    );
  }, []);

  const handleDeleteDoc = useCallback(
    (id: string) => {
      setDocuments((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((d) => d.id !== id);
        if (id === activeDocId && next.length > 0) {
          setActiveDocId(next[0].id);
        }
        return next;
      });
    },
    [activeDocId],
  );

  const handlePdfConvertedToDoc = useCallback((newDoc: FolioDocument) => {
    setDocuments((prev) => [newDoc, ...prev]);
    setActiveDocId(newDoc.id);
    setMode('docs');
    setHistoryPast([]);
    setHistoryFuture([]);
  }, []);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#F5F5F7] text-[#1D1D1F] transition-colors duration-200 dark:bg-[#0B0C0F] dark:text-[#F5F5F7]">
      <Sidebar
        mode={mode}
        onModeChange={(nextMode) => {
          setMode(nextMode);
          if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            setSidebarOpen(false);
          }
        }}
        documents={visibleDocuments}
        activeDocId={activeDoc.id}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectDoc={handleSelectDoc}
        onCreateDoc={handleCreateDoc}
        onDuplicateDoc={handleDuplicateDoc}
        onToggleStar={handleToggleStar}
        onDeleteDoc={handleDeleteDoc}
        theme={theme}
        onThemeChange={setTheme}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      {mode === 'docs' ? (
        <DocsWorkspace
          doc={activeDoc}
          onUpdateDoc={handleUpdateActiveDoc}
          canUndo={historyPast.length > 0}
          canRedo={historyFuture.length > 0}
          onUndo={handleUndo}
          onRedo={handleRedo}
          sidebarOpen={sidebarOpen}
          onOpenSidebar={() => setSidebarOpen(true)}
        />
      ) : (
        <PdfStudioWorkspace
          onConvertToDoc={handlePdfConvertedToDoc}
          sidebarOpen={sidebarOpen}
          onOpenSidebar={() => setSidebarOpen(true)}
        />
      )}
    </div>
  );
}
