import type { TerminalExecutionResult } from '../types/workspace';
import { runLocalPython } from './pythonEngine';

/**
 * Executes Python 3 code with zero cold-start latency using our local Python 3 engine,
 * and seamlessly escalates to Pyodide WebAssembly CPython if the script imports
 * extended stdlib modules (e.g. json, re, statistics, collections, itertools, datetime).
 */

const EXTENDED_STDLIB_PATTERN =
  /^\s*(?:import|from)\s+(json|re|statistics|collections|itertools|datetime|functools|heapq|bisect|decimal|fractions|string)\b/m;

declare global {
  interface Window {
    loadPyodide?: (opts?: { indexURL?: string }) => Promise<PyodideInstance>;
  }
}

interface PyodideInstance {
  runPythonAsync: (code: string) => Promise<unknown>;
  globals: {
    set: (key: string, value: unknown) => void;
    get: (key: string) => unknown;
  };
}

let pyodidePromise: Promise<PyodideInstance | null> | null = null;

async function ensurePyodide(): Promise<PyodideInstance | null> {
  if (typeof window === 'undefined') return null;
  if (pyodidePromise) return pyodidePromise;

  pyodidePromise = (async () => {
    try {
      if (!window.loadPyodide) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://cdn.jsdelivr.net/pyodide/v0.27.4/full/pyodide.js';
          script.async = true;
          script.onload = () => resolve();
          script.onerror = () => reject(new Error('Failed to load Pyodide runtime'));
          document.head.appendChild(script);
        });
      }
      if (!window.loadPyodide) return null;
      return await window.loadPyodide({
        indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.27.4/full/',
      });
    } catch {
      pyodidePromise = null;
      return null;
    }
  })();

  return pyodidePromise;
}

export async function executePythonCode(
  code: string,
  stdin = '',
): Promise<TerminalExecutionResult> {
  const needsExtendedStdlib = EXTENDED_STDLIB_PATTERN.test(code);

  // Instant zero-latency local Python 3 execution for standard teaching code
  if (!needsExtendedStdlib) {
    const localResult = runLocalPython(code, stdin);
    // If local interpreter succeeded or produced a real Python syntax/runtime error
    // (rather than an unsupported feature), return immediately.
    if (
      localResult.exitCode === 0 ||
      !localResult.stderr.includes('ModuleNotFoundError')
    ) {
      return localResult;
    }
  }

  // Try Pyodide WebAssembly CPython for extended stdlib modules
  const pyodide = await ensurePyodide();
  if (!pyodide) {
    return runLocalPython(code, stdin);
  }

  const start = performance.now();
  try {
    pyodide.globals.set('__folio_code__', code);
    pyodide.globals.set('__folio_stdin__', stdin);
    const wrapper = `
import io, sys, traceback
__stdout = io.StringIO()
__stderr = io.StringIO()
__old_out, __old_err, __old_in = sys.stdout, sys.stderr, sys.stdin
sys.stdout = __stdout
sys.stderr = __stderr
sys.stdin = io.StringIO(__folio_stdin__)
__exit = 0
try:
    exec(compile(__folio_code__, "main.py", "exec"), {"__name__": "__main__"})
except Exception:
    __exit = 1
    traceback.print_exc(file=__stderr)
finally:
    sys.stdout, sys.stderr, sys.stdin = __old_out, __old_err, __old_in
(__stdout.getvalue(), __stderr.getvalue(), __exit)
`;
    const resultProxy = (await pyodide.runPythonAsync(wrapper)) as {
      toJs: () => [string, string, number];
    };
    const [stdout, stderr, exitCode] = resultProxy.toJs();
    return {
      stdout,
      stderr,
      exitCode,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      engine: 'pyodide',
      ranAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      stdout: '',
      stderr: err instanceof Error ? err.message : String(err),
      exitCode: 1,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      engine: 'pyodide',
      ranAt: new Date().toISOString(),
    };
  }
}
