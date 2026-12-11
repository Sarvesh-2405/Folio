import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ExtractedPdfLine, PdfAnnotation, PdfPageMeta } from '../types/workspace';

// Configure PDF.js worker using Vite bundled asset URL
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

/**
 * Generates a realistic 2-page interactive sample Computer Science lesson PDF
 * so teachers and students can test PDF Editing & PDF-to-Docs conversion in one click.
 */
export async function createSampleLessonPdf(): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const mono = await pdfDoc.embedFont(StandardFonts.Courier);

  // Page 1
  const page1 = pdfDoc.addPage([612, 792]);
  const ink = rgb(0.11, 0.11, 0.12);
  const muted = rgb(0.42, 0.42, 0.45);
  const accent = rgb(0.0, 0.44, 0.89);

  page1.drawText('CS 101 Lecture Handout', {
    x: 56,
    y: 730,
    size: 11,
    font: bold,
    color: accent,
  });

  page1.drawText('Introduction to Prime Numbers & Loops', {
    x: 56,
    y: 700,
    size: 22,
    font: bold,
    color: ink,
  });

  page1.drawText(
    'This handout summarizes how loops and modular arithmetic determine whether a number is prime.',
    { x: 56, y: 668, size: 11.5, font: regular, color: ink },
  );
  page1.drawText(
    'Edit this PDF directly with highlights or notes, or click Convert to Doc to add live Python terminals.',
    { x: 56, y: 650, size: 11.5, font: regular, color: ink },
  );

  page1.drawText('Key Concepts Covered', {
    x: 56,
    y: 610,
    size: 15,
    font: bold,
    color: ink,
  });

  const bullets = [
    '- A prime number is greater than 1 and divisible only by 1 and itself.',
    '- Checking divisors up to the square root of n improves speed from O(n) to O(sqrt(n)).',
    '- Python range() and modulo (%) make loop-based primality testing concise and readable.',
    '- Teachers can annotate student questions directly on this page or convert it into editable notes.',
  ];

  bullets.forEach((line, idx) => {
    page1.drawText(line, {
      x: 64,
      y: 582 - idx * 22,
      size: 11.5,
      font: regular,
      color: ink,
    });
  });

  page1.drawText('Reference Python Implementation', {
    x: 56,
    y: 472,
    size: 15,
    font: bold,
    color: ink,
  });

  page1.drawRectangle({
    x: 56,
    y: 328,
    width: 500,
    height: 128,
    color: rgb(0.96, 0.96, 0.97),
    borderColor: rgb(0.85, 0.85, 0.88),
    borderWidth: 1,
  });

  const codeLines = [
    'def is_prime(n):',
    '    if n < 2:',
    '        return False',
    '    for d in range(2, int(n ** 0.5) + 1):',
    '        if n % d == 0:',
    '            return False',
    '    return True',
    'print([x for x in range(2, 25) if is_prime(x)])',
  ];

  codeLines.forEach((line, idx) => {
    page1.drawText(line, {
      x: 70,
      y: 434 - idx * 14,
      size: 10,
      font: mono,
      color: ink,
    });
  });

  page1.drawText('Classroom Discussion Prompt', {
    x: 56,
    y: 288,
    size: 15,
    font: bold,
    color: ink,
  });

  page1.drawText(
    'Why do we start testing divisors at 2 instead of 1? What happens if we test even numbers separately?',
    { x: 56, y: 264, size: 11.5, font: regular, color: ink },
  );

  page1.drawText('Page 1 of 2 · Folio Classroom Pack', {
    x: 56,
    y: 44,
    size: 9.5,
    font: regular,
    color: muted,
  });

  // Page 2
  const page2 = pdfDoc.addPage([612, 792]);
  page2.drawText('Practice Worksheet & Exercises', {
    x: 56,
    y: 716,
    size: 20,
    font: bold,
    color: ink,
  });

  page2.drawText('Homework Questions', {
    x: 56,
    y: 676,
    size: 15,
    font: bold,
    color: ink,
  });

  const exercises = [
    '- Exercise 1: Print all twin primes (pairs of primes separated by 2) below 100.',
    '- Exercise 2: Count how many prime numbers exist between 100 and 200.',
    '- Exercise 3: Write a function next_prime(k) that returns the smallest prime larger than k.',
  ];

  exercises.forEach((line, idx) => {
    page2.drawText(line, {
      x: 64,
      y: 646 - idx * 26,
      size: 11.5,
      font: regular,
      color: ink,
    });
  });

  page2.drawText('Grading Rubric Notes', {
    x: 56,
    y: 536,
    size: 15,
    font: bold,
    color: ink,
  });
  page2.drawText(
    'Full credit requires clear variable names, handling edge cases like 0 and 1, and verified terminal output.',
    { x: 56, y: 510, size: 11.5, font: regular, color: ink },
  );

  page2.drawText('Page 2 of 2 · Folio Classroom Pack', {
    x: 56,
    y: 44,
    size: 9.5,
    font: regular,
    color: muted,
  });

  return pdfDoc.save();
}

export interface LoadedPdfDocument {
  bytes: Uint8Array;
  pdfJsDoc: pdfjsLib.PDFDocumentProxy;
  pages: PdfPageMeta[];
}

export async function loadPdfFromBytes(bytes: Uint8Array): Promise<LoadedPdfDocument> {
  // Clone bytes because pdfjs transfers the underlying ArrayBuffer to its worker
  const copy = new Uint8Array(bytes);
  const loadingTask = pdfjsLib.getDocument({ data: copy });
  const pdfJsDoc = await loadingTask.promise;

  const pages: PdfPageMeta[] = [];
  for (let i = 1; i <= pdfJsDoc.numPages; i++) {
    const page = await pdfJsDoc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    pages.push({
      id: `pg_${i}_${Date.now()}`,
      originalIndex: i - 1,
      rotation: 0,
      width: viewport.width,
      height: viewport.height,
    });
  }

  return { bytes: new Uint8Array(bytes), pdfJsDoc, pages };
}

export async function renderPdfPageToCanvas(
  pdfJsDoc: pdfjsLib.PDFDocumentProxy,
  pageMeta: PdfPageMeta,
  canvas: HTMLCanvasElement,
  scale: number,
): Promise<{ width: number; height: number }> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { width: 612, height: 792 };

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

  // Handle newly inserted blank page
  if (pageMeta.originalIndex < 0) {
    const isSwapped = pageMeta.rotation === 90 || pageMeta.rotation === 270;
    const cssW = Math.round((isSwapped ? pageMeta.height : pageMeta.width) * scale);
    const cssH = Math.round((isSwapped ? pageMeta.width : pageMeta.height) * scale);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cssW, cssH);
    return { width: cssW, height: cssH };
  }

  const page = await pdfJsDoc.getPage(pageMeta.originalIndex + 1);
  const viewport = page.getViewport({
    scale,
    rotation: (page.rotate + pageMeta.rotation) % 360,
  });

  canvas.width = Math.round(viewport.width * dpr);
  canvas.height = Math.round(viewport.height * dpr);
  canvas.style.width = `${Math.round(viewport.width)}px`;
  canvas.style.height = `${Math.round(viewport.height)}px`;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, viewport.width, viewport.height);

  await page.render({
    canvasContext: ctx,
    viewport,
    canvas,
  }).promise;

  return { width: Math.round(viewport.width), height: Math.round(viewport.height) };
}

/**
 * Extracts ordered text lines with approximate font sizes from all active pages
 * so PDF-to-Docs conversion preserves headings, bullets, paragraphs, and code blocks.
 */
export async function extractStructuredLinesFromPdf(
  pdfJsDoc: pdfjsLib.PDFDocumentProxy,
  pages: PdfPageMeta[],
  annotations: PdfAnnotation[],
): Promise<ExtractedPdfLine[]> {
  const extracted: ExtractedPdfLine[] = [];

  for (let logicalIdx = 0; logicalIdx < pages.length; logicalIdx++) {
    const meta = pages[logicalIdx];
    const pageNumber = logicalIdx + 1;

    if (meta.originalIndex >= 0) {
      const page = await pdfJsDoc.getPage(meta.originalIndex + 1);
      const textContent = await page.getTextContent();

      interface RawItem {
        str: string;
        x: number;
        y: number;
        fontSize: number;
        isBold: boolean;
      }

      const items: RawItem[] = [];
      for (const item of textContent.items) {
        if ('str' in item && item.str.trim().length > 0) {
          const transform = item.transform as number[];
          const fontSize = Math.hypot(transform[0], transform[1]) || 12;
          const x = transform[4];
          const y = transform[5];
          const fontName = ('fontName' in item ? String(item.fontName) : '').toLowerCase();
          items.push({
            str: item.str,
            x,
            y,
            fontSize,
            isBold: fontName.includes('bold') || fontName.includes('heavy'),
          });
        }
      }

      // Group items sharing approximately the same baseline Y coordinate
      items.sort((a, b) => b.y - a.y || a.x - b.x);
      const lineGroups: RawItem[][] = [];

      for (const item of items) {
        const lastGroup = lineGroups[lineGroups.length - 1];
        if (lastGroup && Math.abs(lastGroup[0].y - item.y) <= Math.max(4, item.fontSize * 0.45)) {
          lastGroup.push(item);
        } else {
          lineGroups.push([item]);
        }
      }

      for (const group of lineGroups) {
        group.sort((a, b) => a.x - b.x);
      }

      // Determine left margin baseline for indentation preservation (especially for code blocks)
      const xs = lineGroups.map((g) => g[0].x).sort((a, b) => a - b);
      const baseX = xs.length > 0 ? xs[Math.floor(xs.length * 0.1)] : 56;

      for (const group of lineGroups) {
        const rawText = group.map((g) => g.str).join(' ').replace(/\s+/g, ' ').trim();
        const maxFont = Math.max(...group.map((g) => g.fontSize));
        const isBold = group.some((g) => g.isBold);
        if (rawText) {
          // Estimate indentation spaces relative to left margin / code box margin
          const deltaX = Math.max(0, group[0].x - baseX);
          const charWidth = Math.max(4.5, maxFont * 0.58);
          const rawSpaces = Math.round(deltaX / charWidth);
          // Snap indented code-like lines cleanly while keeping normal body margins flush
          const indentSpaces =
            maxFont <= 10.5 && deltaX > 18
              ? Math.max(0, Math.round((group[0].x - 70) / 6))
              : rawSpaces >= 4
              ? rawSpaces
              : 0;
          const text = indentSpaces > 0 ? ' '.repeat(indentSpaces) + rawText : rawText;
          extracted.push({
            pageNumber,
            text,
            fontSize: maxFont,
            y: group[0].y,
            isBold,
          });
        }
      }
    }

    // Also include text annotations added by the teacher in the PDF Editor
    const pageTextNotes = annotations.filter(
      (a) => a.pageIndex === logicalIdx && a.type === 'text' && a.text?.trim(),
    );
    for (const note of pageTextNotes) {
      extracted.push({
        pageNumber,
        text: `[Note] ${note.text!.trim()}`,
        fontSize: note.fontSize ?? 12,
        y: (1 - note.y) * meta.height,
      });
    }
  }

  return extracted;
}

/**
 * Bakes all page reorders, deletions, rotations, blank pages, text edits,
 * highlights, whiteouts, shapes, and freehand strokes into a real downloadable PDF.
 */
export async function exportEditedPdf(
  originalBytes: Uint8Array,
  pages: PdfPageMeta[],
  annotations: PdfAnnotation[],
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(originalBytes);
  const outDoc = await PDFDocument.create();
  const font = await outDoc.embedFont(StandardFonts.Helvetica);

  for (let logicalIdx = 0; logicalIdx < pages.length; logicalIdx++) {
    const meta = pages[logicalIdx];
    let outPage;

    if (meta.originalIndex >= 0) {
      const [copied] = await outDoc.copyPages(srcDoc, [meta.originalIndex]);
      outPage = outDoc.addPage(copied);
      if (meta.rotation !== 0) {
        const existingAngle = outPage.getRotation().angle;
        outPage.setRotation(degrees((existingAngle + meta.rotation) % 360));
      }
    } else {
      outPage = outDoc.addPage([meta.width, meta.height]);
    }

    const { width, height } = outPage.getSize();
    const pageAnnots = annotations.filter((a) => a.pageIndex === logicalIdx);

    for (const annot of pageAnnots) {
      const c = hexToRgb(annot.color);
      const color = rgb(c.r, c.g, c.b);

      if (annot.type === 'whiteout') {
        const x = annot.x * width;
        const w = annot.width * width;
        const h = annot.height * height;
        const y = height - (annot.y + annot.height) * height;
        outPage.drawRectangle({
          x,
          y,
          width: w,
          height: h,
          color: rgb(1, 1, 1),
        });
      } else if (annot.type === 'highlight') {
        const x = annot.x * width;
        const w = annot.width * width;
        const h = annot.height * height;
        const y = height - (annot.y + annot.height) * height;
        outPage.drawRectangle({
          x,
          y,
          width: w,
          height: h,
          color,
          opacity: annot.opacity ?? 0.35,
        });
      } else if (annot.type === 'rect') {
        const x = annot.x * width;
        const w = annot.width * width;
        const h = annot.height * height;
        const y = height - (annot.y + annot.height) * height;
        outPage.drawRectangle({
          x,
          y,
          width: w,
          height: h,
          borderColor: color,
          borderWidth: annot.strokeWidth ?? 2,
        });
      } else if (annot.type === 'text' && annot.text) {
        const fontSize = annot.fontSize ?? 14;
        const x = annot.x * width;
        const yTop = height - annot.y * height - fontSize;
        const textLines = annot.text.split('\n');
        textLines.forEach((lineText, idx) => {
          outPage.drawText(lineText, {
            x,
            y: yTop - idx * (fontSize * 1.3),
            size: fontSize,
            font,
            color,
          });
        });
      } else if (annot.type === 'draw' && annot.points && annot.points.length > 1) {
        for (let i = 1; i < annot.points.length; i++) {
          const p0 = annot.points[i - 1];
          const p1 = annot.points[i];
          outPage.drawLine({
            start: { x: p0.x * width, y: height - p0.y * height },
            end: { x: p1.x * width, y: height - p1.y * height },
            thickness: annot.strokeWidth ?? 2.5,
            color,
          });
        }
      }
    }
  }

  return outDoc.save();
}
