import {
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { FolioDocument } from '../types/workspace';
import { documentToMarkdown, stripHtml } from './docHelpers';

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeFilename(name: string): string {
  return (name || 'folio-document')
    .replace(/[^a-z0-9\-_ ]/gi, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase();
}

export async function exportDocumentToDocx(doc: FolioDocument): Promise<void> {
  const children: (Paragraph | Table)[] = [
    new Paragraph({
      text: doc.title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 200 },
    }),
  ];

  for (const block of doc.blocks) {
    if (block.type === 'richtext') {
      // Split HTML into coarse semantic chunks for Word paragraphs/headings
      const chunkRegex = /<(h1|h2|h3|p|li|blockquote)[^>]*>([\s\S]*?)<\/\1>/gi;
      let match: RegExpExecArray | null;
      let matchedAny = false;
      while ((match = chunkRegex.exec(block.html)) !== null) {
        matchedAny = true;
        const tag = match[1].toLowerCase();
        const text = stripHtml(match[2]);
        if (!text) continue;
        if (tag === 'h1') {
          children.push(
            new Paragraph({ text, heading: HeadingLevel.HEADING_1, spacing: { before: 240, after: 120 } }),
          );
        } else if (tag === 'h2') {
          children.push(
            new Paragraph({ text, heading: HeadingLevel.HEADING_2, spacing: { before: 200, after: 100 } }),
          );
        } else if (tag === 'h3') {
          children.push(
            new Paragraph({ text, heading: HeadingLevel.HEADING_3, spacing: { before: 160, after: 80 } }),
          );
        } else if (tag === 'li') {
          children.push(
            new Paragraph({ text, bullet: { level: 0 }, spacing: { after: 60 } }),
          );
        } else {
          children.push(new Paragraph({ text, spacing: { after: 120 } }));
        }
      }
      if (!matchedAny) {
        const plain = stripHtml(block.html);
        if (plain) children.push(new Paragraph({ text: plain, spacing: { after: 120 } }));
      }
    } else if (block.type === 'terminal') {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `Python Terminal — ${block.title}`,
              bold: true,
              size: 20,
            }),
          ],
          spacing: { before: 200, after: 80 },
        }),
      );
      for (const codeLine of block.code.split('\n')) {
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: codeLine || ' ',
                font: 'Courier New',
                size: 19,
              }),
            ],
            shading: {
              type: ShadingType.CLEAR,
              fill: 'F3F4F6',
            },
            spacing: { after: 20 },
          }),
        );
      }
      if (block.lastRun?.stdout) {
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: 'Output: ', bold: true, size: 18 }),
              new TextRun({
                text: block.lastRun.stdout.trim(),
                font: 'Courier New',
                size: 18,
              }),
            ],
            spacing: { before: 60, after: 160 },
          }),
        );
      }
    } else if (block.type === 'checklist') {
      for (const item of block.items) {
        children.push(
          new Paragraph({
            text: `${item.checked ? '[x]' : '[ ]'} ${item.text}`,
            spacing: { after: 60 },
          }),
        );
      }
    } else if (block.type === 'callout') {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `${block.label}: `, bold: true }),
            new TextRun({ text: stripHtml(block.html) }),
          ],
          shading: { type: ShadingType.CLEAR, fill: 'EFF6FF' },
          spacing: { before: 120, after: 120 },
        }),
      );
    } else if (block.type === 'table') {
      const rows = [
        new TableRow({
          children: block.data.headers.map(
            (h) =>
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: 'F3F4F6' },
                children: [new Paragraph({ children: [new TextRun({ text: h, bold: true })] })],
              }),
          ),
        }),
        ...block.data.rows.map(
          (row) =>
            new TableRow({
              children: row.map(
                (cell) =>
                  new TableCell({
                    children: [new Paragraph({ text: cell })],
                  }),
              ),
            }),
        ),
      ];
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.SINGLE, size: 1, color: 'D1D5DB' },
            bottom: { style: BorderStyle.SINGLE, size: 1, color: 'D1D5DB' },
            left: { style: BorderStyle.SINGLE, size: 1, color: 'D1D5DB' },
            right: { style: BorderStyle.SINGLE, size: 1, color: 'D1D5DB' },
            insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: 'E5E7EB' },
            insideVertical: { style: BorderStyle.SINGLE, size: 1, color: 'E5E7EB' },
          },
          rows,
        }),
      );
    }
  }

  const wordDoc = new Document({
    sections: [{ children }],
  });
  const blob = await Packer.toBlob(wordDoc);
  triggerBlobDownload(blob, `${sanitizeFilename(doc.title)}.docx`);
}

export async function exportDocumentToPdf(doc: FolioDocument): Promise<void> {
  const pdfDoc = await PDFDocument.create();
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const mono = await pdfDoc.embedFont(StandardFonts.Courier);

  let page = pdfDoc.addPage([612, 792]);
  let y = 736;
  const marginX = 56;
  const maxWidth = 500;

  const ensureSpace = (needed: number) => {
    if (y - needed < 56) {
      page = pdfDoc.addPage([612, 792]);
      y = 736;
    }
  };

  // Helper to replace non-WinAnsi characters safely for StandardFonts
  const safeText = (text: string) =>
    text
      .replace(/√/g, 'sqrt')
      .replace(/—/g, '-')
      .replace(/–/g, '-')
      .replace(/·/g, '|')
      .replace(/[^\x20-\x7E]/g, '');

  const drawWrapped = (
    text: string,
    fontObj: typeof regular,
    size: number,
    color = rgb(0.11, 0.11, 0.12),
    indent = 0,
  ) => {
    const clean = safeText(text);
    const words = clean.split(/\s+/);
    let line = '';
    const lineH = size * 1.45;
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (fontObj.widthOfTextAtSize(candidate, size) > maxWidth - indent && line) {
        ensureSpace(lineH);
        page.drawText(line, { x: marginX + indent, y, size, font: fontObj, color });
        y -= lineH;
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) {
      ensureSpace(lineH);
      page.drawText(line, { x: marginX + indent, y, size, font: fontObj, color });
      y -= lineH;
    }
  };

  drawWrapped(doc.title, bold, 21);
  y -= 10;

  for (const block of doc.blocks) {
    if (block.type === 'richtext') {
      const plain = stripHtml(block.html);
      if (plain) {
        drawWrapped(plain, regular, 11.5);
        y -= 8;
      }
    } else if (block.type === 'terminal') {
      ensureSpace(40);
      drawWrapped(`Terminal: ${block.title} (${block.language})`, bold, 11, rgb(0, 0.44, 0.89));
      for (const codeLine of block.code.split('\n')) {
        ensureSpace(14);
        page.drawText(safeText(codeLine).slice(0, 82), {
          x: marginX + 10,
          y,
          size: 9.5,
          font: mono,
          color: rgb(0.15, 0.15, 0.18),
        });
        y -= 13.5;
      }
      if (block.lastRun?.stdout) {
        y -= 4;
        drawWrapped(`Output: ${block.lastRun.stdout.trim()}`, mono, 9.5, rgb(0.08, 0.45, 0.25), 10);
      }
      y -= 10;
    } else if (block.type === 'checklist') {
      for (const item of block.items) {
        drawWrapped(`${item.checked ? '[x]' : '[ ]'} ${item.text}`, regular, 11, rgb(0.11, 0.11, 0.12), 8);
      }
      y -= 8;
    } else if (block.type === 'callout') {
      drawWrapped(`${block.label}: ${stripHtml(block.html)}`, regular, 11, rgb(0.2, 0.25, 0.35), 8);
      y -= 8;
    } else if (block.type === 'table') {
      drawWrapped(block.data.headers.join(' | '), bold, 10.5);
      for (const row of block.data.rows) {
        drawWrapped(row.join(' | '), regular, 10.5);
      }
      y -= 8;
    }
  }

  const bytes = await pdfDoc.save();
  triggerBlobDownload(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }), `${sanitizeFilename(doc.title)}.pdf`);
}

export function exportDocumentToMarkdown(doc: FolioDocument): void {
  const md = documentToMarkdown(doc);
  triggerBlobDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${sanitizeFilename(doc.title)}.md`);
}
