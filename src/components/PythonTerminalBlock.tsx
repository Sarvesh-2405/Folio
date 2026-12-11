import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Eraser,
  Maximize2,
  Minimize2,
  Play,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { TerminalExecutionResult, TerminalLanguage } from '../types/workspace';
import { executePythonCode } from '../utils/pyodideRunner';

interface PythonTerminalBlockProps {
  id: string;
  title: string;
  language: TerminalLanguage;
  code: string;
  stdin: string;
  lastRun?: TerminalExecutionResult;
  collapsed?: boolean;
  onChange: (patch: {
    title?: string;
    language?: TerminalLanguage;
    code?: string;
    stdin?: string;
    lastRun?: TerminalExecutionResult;
    collapsed?: boolean;
  }) => void;
  onDelete: () => void;
  onAddTextBelow: () => void;
}

const TEACHING_SNIPPETS: { label: string; filename: string; code: string; stdin?: string }[] = [
  {
    label: 'Prime Number Finder',
    filename: 'prime_numbers.py',
    code: `import math

def is_prime(n):
    if n < 2:
        return False
    for d in range(2, math.isqrt(n) + 1):
        if n % d == 0:
            return False
    return True

limit = 30
primes = [x for x in range(2, limit + 1) if is_prime(x)]
print(f"Primes up to {limit}: {primes}")`,
  },
  {
    label: 'Bubble Sort Trace',
    filename: 'bubble_sort.py',
    code: `def bubble_sort(arr):
    nums = arr.copy()
    n = len(nums)
    for i in range(n):
        for j in range(0, n - i - 1):
            if nums[j] > nums[j + 1]:
                nums[j], nums[j + 1] = nums[j + 1], nums[j]
        print(f"Pass {i + 1}: {nums}")
    return nums

data = [42, 17, 8, 91, 23]
print("Sorted:", bubble_sort(data))`,
  },
  {
    label: 'Binary Search',
    filename: 'binary_search.py',
    code: `def binary_search(arr, target):
    low, high = 0, len(arr) - 1
    while low <= high:
        mid = (low + high) // 2
        if arr[mid] == target:
            return mid
        elif arr[mid] < target:
            low = mid + 1
        else:
            high = mid - 1
    return -1

scores = [12, 25, 37, 48, 63, 79, 94]
idx = binary_search(scores, 63)
print(f"Found 63 at index {idx}")`,
  },
  {
    label: 'Interactive Input Demo',
    filename: 'interactive_prime.py',
    stdin: '29',
    code: `n = int(input("Enter a number: "))
is_prime = n > 1 and all(n % d != 0 for d in range(2, int(n ** 0.5) + 1))
print(f"\\n{n} is {'prime' if is_prime else 'not prime'}.")`,
  },
];

const PY_KEYWORDS = new Set([
  'False', 'None', 'True', 'and', 'as', 'assert', 'break', 'class', 'continue',
  'def', 'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global',
  'if', 'import', 'in', 'is', 'lambda', 'not', 'or', 'pass', 'raise', 'return',
  'try', 'while',
]);

const PY_BUILTINS = new Set([
  'print', 'input', 'range', 'len', 'int', 'float', 'str', 'bool', 'list',
  'tuple', 'dict', 'set', 'abs', 'round', 'min', 'max', 'sum', 'sorted',
  'reversed', 'enumerate', 'zip', 'map', 'filter', 'all', 'any', 'type', 'isinstance',
]);

function highlightPythonLine(line: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < line.length) {
    // Comment
    if (line[i] === '#') {
      nodes.push(
        <span key={key++} className="italic text-[#7F8C98] dark:text-[#6C7986]">
          {line.slice(i)}
        </span>,
      );
      break;
    }

    // Strings (including f/r prefix)
    const hasPrefix =
      (line[i] === 'f' || line[i] === 'r' || line[i] === 'F' || line[i] === 'R') &&
      (line[i + 1] === '"' || line[i + 1] === "'");
    if (line[i] === '"' || line[i] === "'" || hasPrefix) {
      let j = hasPrefix ? i + 1 : i;
      const q = line[j];
      j++;
      while (j < line.length && line[j] !== q) {
        if (line[j] === '\\') j++;
        j++;
      }
      if (j < line.length) j++;
      nodes.push(
        <span key={key++} className="text-[#C41A16] dark:text-[#FC6A5D]">
          {line.slice(i, j)}
        </span>,
      );
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(line[i]) && (i === 0 || !/[a-zA-Z0-9_]/.test(line[i - 1]))) {
      let j = i;
      while (j < line.length && /[0-9._]/.test(line[j])) j++;
      nodes.push(
        <span key={key++} className="text-[#1C00CF] dark:text-[#D0BF69]">
          {line.slice(i, j)}
        </span>,
      );
      i = j;
      continue;
    }

    // Identifiers, keywords, builtins
    if (/[a-zA-Z_]/.test(line[i])) {
      let j = i;
      while (j < line.length && /[a-zA-Z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (PY_KEYWORDS.has(word)) {
        nodes.push(
          <span key={key++} className="font-semibold text-[#AD3DA4] dark:text-[#FC5FA3]">
            {word}
          </span>,
        );
      } else if (PY_BUILTINS.has(word)) {
        nodes.push(
          <span key={key++} className="text-[#3E8087] dark:text-[#67B7A4]">
            {word}
          </span>,
        );
      } else if (line[j] === '(') {
        nodes.push(
          <span key={key++} className="text-[#0F68A0] dark:text-[#41A1C0]">
            {word}
          </span>,
        );
      } else {
        nodes.push(<React.Fragment key={key++}>{word}</React.Fragment>);
      }
      i = j;
      continue;
    }

    nodes.push(<React.Fragment key={key++}>{line[i]}</React.Fragment>);
    i++;
  }

  return nodes.length > 0 ? nodes : ['\u00A0'];
}

export const PythonTerminalBlock: React.FC<PythonTerminalBlockProps> = ({
  id,
  title,
  language,
  code,
  stdin,
  lastRun,
  collapsed = false,
  onChange,
  onDelete,
  onAddTextBelow,
}) => {
  const [isRunning, setIsRunning] = useState(false);
  const [showStdin, setShowStdin] = useState(Boolean(stdin));
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showSnippets, setShowSnippets] = useState(false);
  const [roadmapNotice, setRoadmapNotice] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);

  const lines = useMemo(() => code.split('\n'), [code]);

  const handleRun = async () => {
    setIsRunning(true);
    setRoadmapNotice(null);
    // Allow button loading state to paint smoothly
    await new Promise((r) => setTimeout(r, 25));
    try {
      const result = await executePythonCode(code, stdin);
      onChange({ lastRun: result });
    } finally {
      setIsRunning(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleRun();
      return;
    }

    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;

    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        // Outdent current line by up to 4 spaces
        const lineStart = code.lastIndexOf('\n', start - 1) + 1;
        const linePrefix = code.slice(lineStart, lineStart + 4);
        const removeCount = linePrefix.match(/^ {1,4}/)?.[0].length ?? 0;
        if (removeCount > 0) {
          const updated = code.slice(0, lineStart) + code.slice(lineStart + removeCount);
          onChange({ code: updated });
          requestAnimationFrame(() => {
            el.selectionStart = Math.max(lineStart, start - removeCount);
            el.selectionEnd = Math.max(lineStart, end - removeCount);
          });
        }
      } else {
        const updated = code.slice(0, start) + '    ' + code.slice(end);
        onChange({ code: updated });
        requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = start + 4;
        });
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const lineStart = code.lastIndexOf('\n', start - 1) + 1;
      const currentLine = code.slice(lineStart, start);
      const baseIndent = currentLine.match(/^\s*/)?.[0] ?? '';
      const extraIndent = currentLine.trimEnd().endsWith(':') ? '    ' : '';
      const insertion = '\n' + baseIndent + extraIndent;
      const updated = code.slice(0, start) + insertion + code.slice(end);
      onChange({ code: updated });
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + insertion.length;
      });
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be restricted in headless contexts
    }
  };

  const handleLanguageSelect = (val: string) => {
    if (val === 'c' || val === 'java') {
      const label = val === 'c' ? 'C (GCC)' : 'Java (JDK)';
      setRoadmapNotice(`${label} compiler support is planned for the next release. Python 3 is active now.`);
      return;
    }
    setRoadmapNotice(null);
    onChange({ language: 'python' });
  };

  const syncScroll = () => {
    if (textareaRef.current && preRef.current) {
      preRef.current.scrollTop = textareaRef.current.scrollTop;
      preRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  return (
    <section
      id={id}
      data-testid="python-terminal-block"
      aria-label={`Python terminal ${title}`}
      className={`my-5 overflow-hidden rounded-2xl border border-black/[0.1] bg-[#FFFFFF] shadow-[0_8px_30px_rgba(0,0,0,0.06)] transition-all duration-200 dark:border-white/[0.12] dark:bg-[#111318] dark:shadow-[0_12px_36px_rgba(0,0,0,0.45)] ${
        expanded ? '-mx-3 sm:-mx-8' : ''
      }`}
    >
      {/* Apple macOS / Xcode Window Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] bg-[#F5F5F7]/95 px-3 py-2 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#181B22]/95 sm:flex-nowrap">
        <div className="flex min-w-0 items-center gap-2">
          {/* macOS traffic lights as functional window controls */}
          <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="Terminal window controls">
            <button
              type="button"
              onClick={onDelete}
              aria-label={`Remove terminal ${title}`}
              title="Remove terminal"
              className="h-3 w-3 rounded-full bg-[#FF5F56] ring-1 ring-black/10 transition-transform hover:scale-110"
            />
            <button
              type="button"
              onClick={() => onChange({ collapsed: !collapsed })}
              aria-label={collapsed ? `Expand terminal ${title}` : `Collapse terminal ${title}`}
              title={collapsed ? 'Expand terminal' : 'Collapse terminal'}
              className="h-3 w-3 rounded-full bg-[#FFBD2E] ring-1 ring-black/10 transition-transform hover:scale-110"
            />
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-label={expanded ? 'Restore terminal width' : 'Expand terminal width'}
              title={expanded ? 'Restore width' : 'Wide focus view'}
              className="h-3 w-3 rounded-full bg-[#27C93F] ring-1 ring-black/10 transition-transform hover:scale-110"
            />
          </div>

          <div className="flex min-w-0 items-center gap-1">
            <Terminal className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#8E8E93]" aria-hidden="true" />
            <input
              type="text"
              value={title}
              onChange={(e) => onChange({ title: e.target.value })}
              aria-label="Script filename"
              className="w-28 truncate rounded-md bg-transparent px-1 py-0.5 font-mono text-[12px] font-medium text-[#1D1D1F] hover:bg-black/[0.04] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0071E3] dark:text-[#F5F5F7] dark:hover:bg-white/[0.06] dark:focus:bg-[#111318] sm:w-36"
            />
          </div>

          {/* Language Selector (Python 3 active; C & Java roadmap) */}
          <select
            value={language}
            onChange={(e) => handleLanguageSelect(e.target.value)}
            aria-label="Compiler language"
            className="shrink-0 rounded-lg border border-black/[0.09] bg-white px-2 py-1 text-[11.5px] font-medium text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.1] dark:bg-[#23262F] dark:text-[#F5F5F7]"
          >
            <option value="python">Python 3</option>
            <option value="c">C (Coming Soon)</option>
            <option value="java">Java (Coming Soon)</option>
          </select>
        </div>

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-1">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowSnippets((v) => !v)}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-[#424245] whitespace-nowrap transition-colors hover:bg-black/[0.05] dark:text-[#A1A1A6] dark:hover:bg-white/[0.07]"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Snippets</span>
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            </button>
            {showSnippets && (
              <div className="absolute right-0 z-20 mt-1.5 w-52 rounded-xl border border-black/[0.1] bg-white/95 p-1.5 shadow-xl backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#1C1F26]/95">
                {TEACHING_SNIPPETS.map((snippet) => (
                  <button
                    key={snippet.filename}
                    type="button"
                    onClick={() => {
                      onChange({
                        title: snippet.filename,
                        code: snippet.code,
                        stdin: snippet.stdin ?? '',
                        lastRun: undefined,
                      });
                      if (snippet.stdin) setShowStdin(true);
                      setShowSnippets(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-[#1D1D1F] hover:bg-black/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                  >
                    <span>{snippet.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowStdin((v) => !v)}
            aria-expanded={showStdin}
            className={`rounded-lg px-2 py-1 text-[12px] font-medium whitespace-nowrap transition-colors ${
              showStdin
                ? 'bg-black/[0.08] text-[#1D1D1F] dark:bg-white/[0.12] dark:text-[#F5F5F7]'
                : 'text-[#424245] hover:bg-black/[0.05] dark:text-[#A1A1A6] dark:hover:bg-white/[0.07]'
            }`}
          >
            Input
          </button>

          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy Python code"
            title="Copy code"
            className="rounded-lg p-1.5 text-[#6E6E73] transition-colors hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:bg-white/[0.07] dark:hover:text-[#F5F5F7]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Exit wide terminal view' : 'Wide terminal view'}
            title={expanded ? 'Normal width' : 'Wide view'}
            className="hidden rounded-lg p-1.5 text-[#6E6E73] transition-colors hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:bg-white/[0.07] dark:hover:text-[#F5F5F7] sm:inline-flex"
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleRun}
            disabled={isRunning}
            aria-label={`Run ${title}`}
            className="flex items-center gap-1.5 rounded-lg bg-[#0071E3] px-3 py-1 text-[12px] font-medium text-white shadow-xs whitespace-nowrap transition-all duration-150 hover:bg-[#0077ED] active:scale-[0.98] disabled:opacity-60 dark:bg-[#2997FF] dark:text-[#0B0C0F] dark:hover:bg-[#4AA8FF]"
          >
            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
            <span>{isRunning ? 'Running…' : 'Run'}</span>
          </button>
        </div>
      </div>

      {roadmapNotice && (
        <div className="flex items-center justify-between border-b border-black/[0.07] bg-[#0071E3]/[0.07] px-4 py-2 text-[12.5px] text-[#0058B0] dark:border-white/[0.08] dark:bg-[#2997FF]/10 dark:text-[#7CC0FF]">
          <span>{roadmapNotice}</span>
          <button
            type="button"
            onClick={() => setRoadmapNotice(null)}
            className="ml-3 text-[12px] font-medium underline underline-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {!collapsed && (
        <>
          {/* Code Editor Surface with Synchronized Syntax Highlighting */}
          <div className="relative flex bg-[#FFFFFF] dark:bg-[#111318]">
            {/* Line Numbers Gutter */}
            <div
              aria-hidden="true"
              className="select-none border-r border-black/[0.06] bg-[#FAFAFC] px-3 py-3.5 text-right font-mono text-[13px] leading-[1.6] text-[#AEAEB2] tabular-nums dark:border-white/[0.06] dark:bg-[#14171E] dark:text-[#545864]"
            >
              {lines.map((_, idx) => (
                <div key={idx}>{idx + 1}</div>
              ))}
            </div>

            {/* Layered Highlight + Transparent Textarea */}
            <div className="relative min-h-[140px] flex-1 overflow-hidden">
              <pre
                ref={preRef}
                aria-hidden="true"
                className="pointer-events-none m-0 overflow-hidden whitespace-pre p-3.5 font-mono text-[13.5px] leading-[1.6] text-[#1D1D1F] dark:text-[#E5E7EB]"
              >
                {lines.map((line, idx) => (
                  <div key={idx}>{highlightPythonLine(line)}</div>
                ))}
              </pre>
              <textarea
                ref={textareaRef}
                value={code}
                onChange={(e) => onChange({ code: e.target.value })}
                onKeyDown={handleKeyDown}
                onScroll={syncScroll}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                aria-label={`Python code editor for ${title}`}
                rows={Math.max(6, lines.length)}
                className="absolute inset-0 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent p-3.5 font-mono text-[13.5px] leading-[1.6] text-transparent caret-[#0071E3] selection:bg-[#0071E3]/20 focus:outline-none dark:caret-[#2997FF] dark:selection:bg-[#2997FF]/25"
              />
            </div>
          </div>

          {/* Optional Standard Input Tray */}
          {showStdin && (
            <div className="border-t border-black/[0.07] bg-[#F8F8FA] px-4 py-2.5 dark:border-white/[0.08] dark:bg-[#151820]">
              <label className="mb-1 block text-[11.5px] font-medium text-[#6E6E73] dark:text-[#8E8E93]">
                Standard Input (stdin — one value per line for input())
              </label>
              <textarea
                value={stdin}
                onChange={(e) => onChange({ stdin: e.target.value })}
                rows={2}
                placeholder="Type values read by input()..."
                className="w-full rounded-lg border border-black/[0.08] bg-white px-2.5 py-1.5 font-mono text-[12.5px] text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.09] dark:bg-[#111318] dark:text-[#F5F5F7] dark:placeholder:text-[#545864]"
              />
            </div>
          )}

          {/* Console Output Pane */}
          <div className="border-t border-black/[0.08] bg-[#F8F8FA] dark:border-white/[0.08] dark:bg-[#0D0F14]">
            <div className="flex items-center justify-between px-4 py-2 text-[12px] text-[#6E6E73] dark:text-[#8E8E93]">
              <div className="flex items-center gap-2">
                <span className="font-medium text-[#424245] dark:text-[#C7C7CC]">Console Output</span>
                {lastRun && (
                  <>
                    <span aria-hidden="true">·</span>
                    {lastRun.exitCode === 0 ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Exited with code 0</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
                        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Error (code {lastRun.exitCode})</span>
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{lastRun.durationMs} ms</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                {lastRun && (
                  <button
                    type="button"
                    onClick={() => onChange({ lastRun: undefined })}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#8E8E93] dark:hover:bg-white/[0.07] dark:hover:text-[#F5F5F7]"
                  >
                    <Eraser className="h-3 w-3" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onAddTextBelow}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium text-[#0071E3] hover:bg-[#0071E3]/10 dark:text-[#2997FF] dark:hover:bg-[#2997FF]/15"
                >
                  <span>Continue notes below</span>
                  <ChevronRight className="h-3 w-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onDelete}
                  aria-label={`Delete terminal block ${title}`}
                  title="Delete terminal block"
                  className="rounded-md p-1 text-[#86868B] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {lastRun ? (
              <div
                data-testid="terminal-output"
                className="max-h-64 overflow-auto border-t border-black/[0.05] px-4 py-3 font-mono text-[13px] leading-relaxed dark:border-white/[0.06]"
              >
                {lastRun.stdout && (
                  <pre className="whitespace-pre-wrap text-[#1D1D1F] dark:text-[#E5E7EB]">
                    {lastRun.stdout}
                  </pre>
                )}
                {lastRun.stderr && (
                  <pre className="whitespace-pre-wrap text-red-600 dark:text-red-400">
                    {lastRun.stderr}
                  </pre>
                )}
                {!lastRun.stdout && !lastRun.stderr && (
                  <span className="italic text-[#86868B]">Program finished with no output.</span>
                )}
              </div>
            ) : (
              <div className="border-t border-black/[0.05] px-4 py-2.5 text-[12.5px] text-[#86868B] dark:border-white/[0.06]">
                Press Run or ⌘ + Enter to compile and execute Python right inside your notes.
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};
