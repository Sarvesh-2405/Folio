import type {
  DocBlock,
  DocumentStats,
  ExtractedPdfLine,
  FolioDocument,
  OutlineItem,
} from '../types/workspace';

export function createId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|h3|li|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function computeDocumentStats(doc: FolioDocument): DocumentStats {
  let plainParts: string[] = [doc.title];
  let terminalCount = 0;

  for (const block of doc.blocks) {
    if (block.type === 'richtext' || block.type === 'callout') {
      plainParts.push(stripHtml(block.html));
    } else if (block.type === 'checklist') {
      plainParts.push(block.items.map((item) => item.text).join(' '));
    } else if (block.type === 'table') {
      plainParts.push(block.data.headers.join(' '));
      plainParts.push(block.data.rows.flat().join(' '));
    } else if (block.type === 'terminal') {
      terminalCount += 1;
    } else if (block.type === 'image' && block.caption) {
      plainParts.push(block.caption);
    }
  }

  const combined = plainParts.join(' ').replace(/\s+/g, ' ').trim();
  const words = combined ? combined.split(' ').filter(Boolean).length : 0;
  const characters = combined.length;
  const readingMinutes = Math.max(1, Math.ceil(words / 200));

  return {
    words,
    characters,
    readingMinutes,
    terminalCount,
  };
}

export function extractOutline(blocks: DocBlock[]): OutlineItem[] {
  const items: OutlineItem[] = [];
  const headingRegex = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi;

  for (const block of blocks) {
    if (block.type === 'richtext') {
      let match: RegExpExecArray | null;
      while ((match = headingRegex.exec(block.html)) !== null) {
        const level = Number(match[1]) as 1 | 2 | 3;
        const text = stripHtml(match[2]);
        if (text) {
          items.push({ blockId: block.id, level, text });
        }
      }
      headingRegex.lastIndex = 0;
    } else if (block.type === 'terminal') {
      items.push({
        blockId: block.id,
        level: 3,
        text: `Terminal: ${block.title || 'script.py'}`,
      });
    }
  }

  return items;
}

/**
 * Converts structured lines extracted from a PDF into clean Folio document blocks
 * (detecting headings via relative font size, bullets, Python code snippets, and paragraphs).
 */
export function buildBlocksFromPdfLines(lines: ExtractedPdfLine[]): DocBlock[] {
  if (lines.length === 0) {
    return [
      {
        id: createId('rt'),
        type: 'richtext',
        html: '<p>No selectable text was found in this PDF. You can type your notes here or insert a Python terminal below.</p>',
      },
    ];
  }

  // Calculate median font size as body baseline
  const sizes = lines
    .map((l) => l.fontSize)
    .filter((s) => s > 0)
    .sort((a, b) => a - b);
  const medianSize = sizes.length > 0 ? sizes[Math.floor(sizes.length / 2)] : 12;

  const blocks: DocBlock[] = [];
  let currentHtmlParts: string[] = [];
  let inBulletList = false;
  let currentCodeLines: string[] = [];

  const flushList = () => {
    if (inBulletList) {
      currentHtmlParts.push('</ul>');
      inBulletList = false;
    }
  };

  const flushRichText = () => {
    flushList();
    if (currentHtmlParts.length > 0) {
      blocks.push({
        id: createId('rt'),
        type: 'richtext',
        html: currentHtmlParts.join('\n'),
      });
      currentHtmlParts = [];
    }
  };

  const flushCode = () => {
    if (currentCodeLines.length > 0) {
      blocks.push({
        id: createId('term'),
        type: 'terminal',
        title: `converted_snippet_${blocks.filter((b) => b.type === 'terminal').length + 1}.py`,
        language: 'python',
        code: currentCodeLines.join('\n'),
        stdin: '',
      });
      currentCodeLines = [];
    }
  };

  const looksLikePythonCode = (text: string): boolean => {
    const trimmed = text.trim();
    return (
      /^(def |class |for |while |if |elif |else:|return |print\(|import |from .+ import )/.test(
        trimmed,
      ) ||
      (/^[a-zA-Z_][a-zA-Z0-9_]*\s*=\s*.+/.test(trimmed) && !/[.!?]$/.test(trimmed))
    );
  };

  let lastPage = lines[0].pageNumber;

  for (const line of lines) {
    const text = line.text.trim();
    if (!text) continue;

    if (line.pageNumber !== lastPage) {
      flushCode();
      flushList();
      currentHtmlParts.push(`<p><strong>Page ${line.pageNumber}</strong></p>`);
      lastPage = line.pageNumber;
    }

    if (looksLikePythonCode(text)) {
      flushRichText();
      currentCodeLines.push(line.text.replace(/\s+$/, ''));
      continue;
    } else if (currentCodeLines.length > 0) {
      // Allow indented continuation lines inside detected code block
      if (/^\s{2,}/.test(line.text) || /^#/.test(text)) {
        currentCodeLines.push(line.text.replace(/\s+$/, ''));
        continue;
      }
      flushCode();
    }

    const ratio = medianSize > 0 ? line.fontSize / medianSize : 1;
    const isBullet = /^[•\-–—*]\s+/.test(text);

    if (ratio >= 1.45) {
      flushList();
      currentHtmlParts.push(`<h1>${escapeHtml(text)}</h1>`);
    } else if (ratio >= 1.2 || (line.isBold && text.length < 75 && !text.endsWith('.'))) {
      flushList();
      currentHtmlParts.push(`<h2>${escapeHtml(text)}</h2>`);
    } else if (isBullet) {
      if (!inBulletList) {
        currentHtmlParts.push('<ul>');
        inBulletList = true;
      }
      const cleaned = text.replace(/^[•\-–—*]\s+/, '');
      currentHtmlParts.push(`<li>${escapeHtml(cleaned)}</li>`);
    } else {
      flushList();
      currentHtmlParts.push(`<p>${escapeHtml(text)}</p>`);
    }
  }

  flushCode();
  flushRichText();

  return blocks.length > 0
    ? blocks
    : [{ id: createId('rt'), type: 'richtext', html: '<p></p>' }];
}

export function documentToMarkdown(doc: FolioDocument): string {
  const lines: string[] = [`# ${doc.title}`, ''];

  for (const block of doc.blocks) {
    if (block.type === 'richtext') {
      const md = block.html
        .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, t) => `# ${stripHtml(t)}\n`)
        .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, t) => `## ${stripHtml(t)}\n`)
        .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, t) => `### ${stripHtml(t)}\n`)
        .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, t) => `- ${stripHtml(t)}\n`)
        .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, t) => `> ${stripHtml(t)}\n`)
        .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_, t) => `${stripHtml(t)}\n`)
        .replace(/<[^>]+>/g, '');
      lines.push(md.trim(), '');
    } else if (block.type === 'terminal') {
      lines.push(`\`\`\`${block.language}`, block.code, '```', '');
      if (block.lastRun?.stdout) {
        lines.push('Output:', '```text', block.lastRun.stdout.trimEnd(), '```', '');
      }
    } else if (block.type === 'checklist') {
      for (const item of block.items) {
        lines.push(`- [${item.checked ? 'x' : ' '}] ${item.text}`);
      }
      lines.push('');
    } else if (block.type === 'table') {
      lines.push(`| ${block.data.headers.join(' | ')} |`);
      lines.push(`| ${block.data.headers.map(() => '---').join(' | ')} |`);
      for (const row of block.data.rows) {
        lines.push(`| ${row.join(' | ')} |`);
      }
      lines.push('');
    } else if (block.type === 'callout') {
      lines.push(`> **${block.label}:** ${stripHtml(block.html)}`, '');
    } else if (block.type === 'divider') {
      lines.push('---', '');
    }
  }

  return lines.join('\n').trim() + '\n';
}

export function filterDocuments(docs: FolioDocument[], query: string): FolioDocument[] {
  const q = query.trim().toLowerCase();
  if (!q) return docs;
  return docs.filter((doc) => {
    if (doc.title.toLowerCase().includes(q)) return true;
    return doc.blocks.some((b) => {
      if (b.type === 'richtext' || b.type === 'callout') {
        return stripHtml(b.html).toLowerCase().includes(q);
      }
      if (b.type === 'terminal') {
        return b.title.toLowerCase().includes(q) || b.code.toLowerCase().includes(q);
      }
      return false;
    });
  });
}

export function createStarterDocuments(): FolioDocument[] {
  const now = new Date().toISOString();

  return [
    {
      id: 'doc_prime_numbers_lesson',
      title: 'Prime Numbers & Loops in Python',
      subtitle: 'CS 101 · Interactive Classroom Notes',
      starred: true,
      source: 'created',
      fontFamily: 'sans',
      lineSpacing: 1.65,
      layoutMode: 'paginated',
      createdAt: now,
      updatedAt: now,
      blocks: [
        {
          id: 'blk_intro',
          type: 'richtext',
          html: `<h1>Lesson 4: Finding Prime Numbers</h1>
<p>A <strong>prime number</strong> is a natural number greater than 1 that has no positive divisors other than 1 and itself. In today's lecture, we will write a clean Python function to test primality and list all primes up to a given limit.</p>
<h2>Algorithm Intuition</h2>
<ul>
  <li>Numbers less than <code>2</code> are never prime.</li>
  <li>If a number <code>n</code> has a factor larger than <code>√n</code>, it must also have a corresponding factor smaller than or equal to <code>√n</code>.</li>
  <li>Therefore, we only need to test divisors from <code>2</code> up to <code>int(n ** 0.5)</code>, reducing time complexity to <code>O(√n)</code>.</li>
</ul>`,
        },
        {
          id: 'blk_terminal_primes',
          type: 'terminal',
          title: 'prime_numbers.py',
          language: 'python',
          code: `import math

def is_prime(n):
    if n < 2:
        return False
    for divisor in range(2, math.isqrt(n) + 1):
        if n % divisor == 0:
            return False
    return True

limit = 30
primes = [num for num in range(2, limit + 1) if is_prime(num)]

print(f"Primes up to {limit}: {primes}")
print(f"Total prime numbers found: {len(primes)}")`,
          stdin: '',
        },
        {
          id: 'blk_followup',
          type: 'richtext',
          html: `<h2>In-Class Practice Exercise</h2>
<p>Try modifying <code>limit = 30</code> above to <code>100</code> and press <strong>Run</strong> (or <code>⌘ + Enter</code>) to see how quickly the square-root optimization finds all 25 prime numbers below 100. Next, review the complexity comparison table below before moving to the Sieve of Eratosthenes.</p>`,
        },
        {
          id: 'blk_table_complexity',
          type: 'table',
          data: {
            headers: ['Method', 'Time Complexity', 'Best Use Case'],
            rows: [
              ['Trial Division (to n - 1)', 'O(n)', 'Introductory concept demonstration'],
              ['Square-Root Trial Division', 'O(√n)', 'Checking a single number quickly'],
              ['Sieve of Eratosthenes', 'O(n log log n)', 'Listing all primes up to a large N'],
            ],
          },
        },
        {
          id: 'blk_checklist',
          type: 'checklist',
          items: [
            { id: 'chk_1', text: 'Explain base cases for n < 2', checked: true },
            { id: 'chk_2', text: 'Demonstrate live prime check with students', checked: false },
            { id: 'chk_3', text: 'Assign twin-prime homework problem', checked: false },
          ],
        },
      ],
    },
    {
      id: 'doc_recursion_notes',
      title: 'Recursion & Fibonacci Sequence',
      subtitle: 'CS 102 · Algorithms Workshop',
      starred: false,
      source: 'created',
      fontFamily: 'serif',
      lineSpacing: 1.7,
      layoutMode: 'paginated',
      createdAt: now,
      updatedAt: now,
      blocks: [
        {
          id: 'blk_rec_1',
          type: 'richtext',
          html: `<h1>Understanding Recursion with Memoization</h1>
<p>A recursive function solves a problem by breaking it into smaller instances of itself until it reaches a <em>base case</em>. Caching previously computed results—called <strong>memoization</strong>—turns exponential recursion into linear time.</p>`,
        },
        {
          id: 'blk_rec_term',
          type: 'terminal',
          title: 'fibonacci.py',
          language: 'python',
          code: `memo = {0: 0, 1: 1}

def fib(n):
    if n not in memo:
        memo[n] = fib(n - 1) + fib(n - 2)
    return memo[n]

sequence = [fib(i) for i in range(12)]
print("First 12 Fibonacci numbers:")
print(sequence)`,
          stdin: '',
        },
        {
          id: 'blk_rec_callout',
          type: 'callout',
          label: 'Teaching Tip',
          html: '<p>Ask students to print <code>len(memo)</code> after calling <code>fib(20)</code> to verify that each subproblem is computed only once.</p>',
        },
      ],
    },
  ];
}
