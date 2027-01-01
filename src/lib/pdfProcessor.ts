import { ParseSpeeds, PDFArray, PDFDict, PDFDocument, PDFName, PDFStream } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import { slug } from './ranges';
import type { Stage } from './types';

export interface SplitRange {
  label: string;
  startPage: number; // 1-based
  endPage: number; // 1-based inclusive
}

export interface JsonChunk {
  id: string;
  section: string;
  page_range: string;
  word_count: number;
  text: string;
}

export type Progress = (msg: string, stage?: Stage) => void;

const N = (name: string) => PDFName.of(name);

/**
 * Removes what would otherwise travel along with copied pages:
 * - embedded XMP metadata and editor data on pages, images and fonts
 * - jumps to other pages. pdf-lib follows those references, so one contents
 *   page full of links would drag the whole source file into every part.
 * Web links are kept.
 */
function detachPages(doc: PDFDocument): void {
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    const dict = obj instanceof PDFStream ? obj.dict : obj instanceof PDFDict ? obj : undefined;
    dict?.delete(N('Metadata'));
    dict?.delete(N('PieceInfo'));
  }

  for (const page of doc.getPages()) {
    page.node.delete(N('B'));
    page.node.delete(N('AA'));
    const annots = page.node.lookup(N('Annots'));
    if (!(annots instanceof PDFArray)) continue;

    for (let i = annots.size() - 1; i >= 0; i--) {
      const annot = annots.lookup(i);
      if (!(annot instanceof PDFDict)) continue;
      const action = annot.lookup(N('A'));
      const isJump =
        annot.has(N('Dest')) || (action instanceof PDFDict && action.lookup(N('S')) === N('GoTo'));
      if (isJump && annot.lookup(N('Subtype')) === N('Link')) {
        annots.remove(i);
        continue;
      }
      if (isJump) {
        annot.delete(N('Dest'));
        annot.delete(N('A'));
      }
      annot.delete(N('AA'));
      annot.delete(N('P'));
    }
  }
}

/**
 * Splits a PDF into clean, renamed, metadata-free chapter PDFs.
 * Reads from a single ArrayBuffer to avoid double-buffering large files.
 * With onPart, each finished PDF is handed over at once and not held here.
 */
export async function splitAndScrubPdf(
  sourceBuffer: ArrayBuffer,
  prefix: string,
  ranges: SplitRange[],
  onProgress: Progress,
  onPart?: (part: { filename: string; bytes: Uint8Array }) => void
): Promise<{ filename: string; bytes: Uint8Array }[]> {
  onProgress('Loading source PDF into memory...', 'Parsing');
  // pdf-lib calls slice() for every image and font, which copies the whole document.
  // Handing it views instead keeps one copy in memory.
  const source = new Uint8Array(sourceBuffer);
  source.slice = source.subarray as typeof source.slice;
  const srcDoc = await PDFDocument.load(source, {
    ignoreEncryption: true,
    updateMetadata: false,
    parseSpeed: ParseSpeeds.Fastest,
  });
  // pdf-lib opens locked files but cannot decrypt them: the parts would be blank.
  if (srcDoc.isEncrypted) throw new Error(ENCRYPTED_SPLIT);

  const totalPages = srcDoc.getPageCount();
  detachPages(srcDoc);
  const outputs: { filename: string; bytes: Uint8Array }[] = [];

  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    const startIdx = Math.max(0, r.startPage - 1);
    const endIdx = Math.min(totalPages - 1, r.endPage - 1);
    if (startIdx > endIdx) continue;

    onProgress(
      `Slicing part ${i + 1} of ${ranges.length}: ${r.label}${/^pages? \d/.test(r.label) ? '' : ` (pages ${r.startPage} to ${r.endPage})`}...`,
      'Scrubbing & Splitting'
    );
    const newDoc = await PDFDocument.create({ updateMetadata: false });
    const pageIndices = Array.from({ length: endIdx - startIdx + 1 }, (_, k) => startIdx + k);
    const copiedPages = await newDoc.copyPages(srcDoc, pageIndices);
    copiedPages.forEach((p) => newDoc.addPage(p));

    // Scrub all identifying metadata. The source Title is replaced by the clean name.
    newDoc.setTitle(`${prefix}_${r.label}`);
    newDoc.setAuthor('');
    newDoc.setSubject('');
    newDoc.setKeywords([]);
    newDoc.setProducer('');
    newDoc.setCreator('');

    const bytes = await newDoc.save({ useObjectStreams: true, objectsPerTick: Infinity });
    const part = {
      filename: `${prefix}-${String(i + 1).padStart(2, '0')}-${slug(r.label) || 'part'}.pdf`,
      bytes,
    };
    if (onPart) onPart(part);
    else outputs.push(part);
  }

  return outputs;
}

export const ENCRYPTED_SPLIT =
  'This PDF is locked against editing, so it can\'t be split. Save an unlocked copy, or use Clean JSON chunks instead.';

const PAGE_NUMBER = /^[-\u2013\u2014\s|]*(?:(?:page|pg\.?|p\.)\s*)?\d+(?:\s*(?:of|\/)\s*\d+)?[-\u2013\u2014\s|]*$/i;
const NUMBERED_CONTENT = /^(question|q|item|case|problem|exercise|answer|step|example|figure|table|chapter|section|unit|lesson|part)\b/i;
const EDGE_LINES = 4;

/** "Cell Biology 45" and "45 | Cell Biology" both become "cell biology". */
function runningHeadKey(line: string): string | null {
  const key = line
    .toLowerCase()
    .replace(/^\d+[\s|.\u00b7\u2022\u2013\u2014-]+|[\s|.\u00b7\u2022\u2013\u2014-]+\d+$/, '')
    .trim();
  return key && key !== line.toLowerCase() && !NUMBERED_CONTENT.test(key) ? key : null;
}

/** Works out which lines are page furniture rather than content. */
export function findBoilerplate(pageLines: string[][]) {
  const lineFreq = new Map<string, number>();
  const headFreq = new Map<string, number>();
  const bump = (map: Map<string, number>, keys: Iterable<string>) => {
    for (const k of new Set(keys)) map.set(k, (map.get(k) ?? 0) + 1);
  };
  const isEdge = (i: number, total: number) => i < EDGE_LINES || i >= total - EDGE_LINES;

  // Short lines in the middle of a page ("A.", "Explanation:") are content even when
  // they repeat. Longer ones that repeat are watermarks.
  const countable = (line: string, i: number, total: number) =>
    isEdge(i, total) || line.split(/\s+/).length >= 3;

  for (const lines of pageLines) {
    bump(lineFreq, lines.filter((l, i) => countable(l, i, lines.length)).map((l) => l.toLowerCase()));
    bump(
      headFreq,
      lines.filter((_, i) => isEdge(i, lines.length)).flatMap((l) => runningHeadKey(l) ?? [])
    );
  }

  // Anything repeating on more than 60% of pages is boilerplate.
  const threshold = Math.max(3, Math.floor(pageLines.length * 0.6) + 1);
  const keep = (map: Map<string, number>) =>
    new Set([...map].filter(([, count]) => count >= threshold).map(([line]) => line));
  const redundantLines = keep(lineFreq);
  const redundantHeads = keep(headFreq);

  return {
    patterns: [...new Set([...redundantLines, ...redundantHeads])].filter((p) => !PAGE_NUMBER.test(p)),
    clean: (lines: string[]) =>
      lines.filter((line, i) => {
        if (PAGE_NUMBER.test(line) && (isEdge(i, lines.length) || /^\d+$/.test(line))) return false;
        if (redundantLines.has(line.toLowerCase()) && countable(line, i, lines.length)) return false;
        const head = isEdge(i, lines.length) ? runningHeadKey(line) : null;
        return !(head && redundantHeads.has(head));
      }),
  };
}

/**
 * Extracts text, strips repeating headers/footers/watermarks,
 * and outputs JSON chunks strictly under maxWords (default 290).
 * pdf.js takes ownership of sourceBuffer, so it can't be reused afterwards.
 */
export async function extractCleanJsonChunks(
  sourceBuffer: ArrayBuffer,
  prefix: string,
  maxWords = 290,
  onProgress: Progress,
  stripRepeats = true
): Promise<JsonChunk[]> {
  onProgress('Indexing pages for text extraction...', 'Parsing');
  const task = pdfjsLib.getDocument({ data: sourceBuffer, verbosity: 0 });
  const pageLines: string[][] = [];
  let numPages = 0;

  try {
    const pdf = await task.promise;
    numPages = pdf.numPages;
    for (let p = 1; p <= numPages; p++) {
      if (p % 25 === 0 || p === numPages) onProgress(`Reading page ${p} of ${numPages}...`);
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      // pdf.js supplies its own spaces and marks line ends. Adding more would break
      // lines into single words, and common words would then count as repeating lines.
      const rawText = content.items
        .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
        .join('');
      pageLines.push(
        rawText
          .split('\n')
          .map((l) => l.replace(/\s+/g, ' ').trim())
          .filter((l) => l.length > 0)
      );
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }

  const boilerplate = stripRepeats ? findBoilerplate(pageLines) : null;
  if (boilerplate) {
    const { patterns } = boilerplate;
    onProgress(
      `Stripped ${patterns.length} repeating header/footer ${patterns.length === 1 ? 'pattern' : 'patterns'}. Building chunks...`,
      'Scrubbing & Splitting'
    );
    patterns.slice(0, 6).forEach((p) => onProgress(`Removed: "${p.length > 70 ? `${p.slice(0, 70)}...` : p}"`));
  } else {
    onProgress('Keeping headers and footers. Building chunks...', 'Scrubbing & Splitting');
  }

  const chunks: JsonChunk[] = [];
  let bufferWords: string[] = [];
  let chunkStartPage = 1;
  let chunkEndPage = 1;
  let chunkIndex = 1;

  const flushChunk = () => {
    if (bufferWords.length === 0) return;
    chunks.push({
      id: `${prefix}-${String(chunkIndex).padStart(4, '0')}`,
      section: prefix,
      page_range: `${chunkStartPage}-${chunkEndPage}`,
      word_count: bufferWords.length,
      text: bufferWords.join(' '),
    });
    chunkIndex++;
    bufferWords = [];
  };

  for (let p = 0; p < pageLines.length; p++) {
    const cleanLines = boilerplate ? boilerplate.clean(pageLines[p]) : pageLines[p];
    const words = cleanLines.join(' ').split(/\s+/).filter(Boolean);

    for (const word of words) {
      if (bufferWords.length === 0) chunkStartPage = p + 1;
      chunkEndPage = p + 1;
      bufferWords.push(word);
      if (bufferWords.length >= maxWords) flushChunk();
    }
  }
  flushChunk();

  return chunks;
}
