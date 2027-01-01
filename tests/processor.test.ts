import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { extractCleanJsonChunks, findBoilerplate, splitAndScrubPdf } from '../src/lib/pdfProcessor';
import { autoRanges, parseRanges, slug } from '../src/lib/ranges';

const quiet = () => {};

async function book(pages: number) {
  const doc = await PDFDocument.create();
  doc.setTitle('SECRET TITLE');
  doc.setAuthor('SECRET AUTHOR');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let p = 1; p <= pages; p++) {
    const page = doc.addPage();
    page.drawText('Atlas of Anatomy', { x: 50, y: 800, size: 9, font });
    // Word-by-word placement, the way many publishers' PDFs are written.
    `The humerus number w${p} is the longest bone of the upper limb`.split(' ').reduce((x, w) => {
      page.drawText(w, { x, y: 700, size: 11, font });
      return x + font.widthOfTextAtSize(`${w} `, 11);
    }, 50);
    page.drawText(`Page ${p} of ${pages}`, { x: 250, y: 30, size: 9, font });
  }
  const first = doc.getPage(0);
  const link = doc.context.register(
    doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 50, 50], Dest: [doc.getPage(pages - 1).ref, 'Fit'] })
  );
  const web = doc.context.register(
    doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 50, 50], A: { S: 'URI', URI: PDFString.of('https://example.com') } })
  );
  first.node.set(PDFName.of('Annots'), doc.context.obj([link, web]));
  first.node.set(PDFName.of('Metadata'), doc.context.register(doc.context.stream('<x>SECRET XMP</x>')));
  const bytes = await doc.save({ useObjectStreams: false });
  return bytes.slice().buffer as ArrayBuffer;
}

describe('split', () => {
  it('cuts the right pages, names files and removes metadata', async () => {
    const out = await splitAndScrubPdf(await book(60), 'unit', [
      { label: 'Intro!', startPage: 1, endPage: 25 },
      { label: 'Core', startPage: 26, endPage: 60 },
    ], quiet);
    expect(out.map((o) => o.filename)).toEqual(['unit-01-intro.pdf', 'unit-02-core.pdf']);
    const a = await PDFDocument.load(out[0].bytes, { updateMetadata: false });
    const b = await PDFDocument.load(out[1].bytes, { updateMetadata: false });
    expect([a.getPageCount(), b.getPageCount()]).toEqual([25, 35]);
    expect(a.getTitle()).toBe('unit_Intro!');
    for (const v of [a.getAuthor(), a.getSubject(), a.getCreator(), a.getProducer(), a.getKeywords()]) expect(v || '').toBe('');
    const plain = Buffer.from(await a.save({ useObjectStreams: false })).toString('latin1');
    expect(plain).not.toContain('SECRET');
  });

  it('does not drag linked pages into a part, and keeps web links', async () => {
    const [part] = await splitAndScrubPdf(await book(60), 'u', [{ label: 'a', startPage: 1, endPage: 1 }], quiet);
    const doc = await PDFDocument.load(part.bytes);
    const pages = doc.context.enumerateIndirectObjects().filter(([, o]) => /\/Type \/Page\b(?!s)/.test(o.toString()));
    expect(pages).toHaveLength(1);
    expect(doc.getPage(0).node.Annots()?.size()).toBe(1);
  });
});

describe('chunks', () => {
  it('keeps common words, drops headers and page numbers, respects the cap', async () => {
    const chunks = await extractCleanJsonChunks(await book(60), 'unit', 290, quiet);
    const text = chunks.map((c) => c.text).join(' ');
    expect(text).not.toMatch(/Atlas of Anatomy|Page \d/);
    expect(text).toContain('The humerus number w1 is the longest bone of the upper limb The humerus number w2');
    expect(text.split(' ')).toHaveLength(60 * 12);
    for (const c of chunks) {
      expect(c.word_count).toBeLessThanOrEqual(290);
      expect(c.text.split(' ')).toHaveLength(c.word_count);
    }
    expect(Object.keys(chunks[0])).toEqual(['id', 'section', 'page_range', 'word_count', 'text']);
    expect(chunks[0].id).toBe('unit-0001');
  });

  it('removes running heads with moving page numbers but not question numbers', () => {
    const pages = Array.from({ length: 10 }, (_, i) => [`Cell Biology ${i + 40}`, `Question ${i + 1}`, 'A.', `body ${i} x`, 'l5', 'l6', 'Explanation:', 'l7', 'l8', 'l9', `end${i}`]);
    const { clean } = findBoilerplate(pages);
    const first = clean(pages[0]);
    expect(first).not.toContain('Cell Biology 40');
    expect(first).toContain('Question 1');
    expect(first).toContain('Explanation:');
  });

  it('needs more than 60%, not exactly 60%', () => {
    const pages = Array.from({ length: 10 }, (_, i) => (i < 6 ? ['Head', `a${i}`] : [`b${i}`]));
    expect(findBoilerplate(pages).patterns).toEqual([]);
  });
});

describe('ranges', () => {
  it('reads lines, commas and labels with commas', () => {
    expect(parseRanges('1-25: Intro, 26-60: Bones, joints', 60).ranges).toEqual([
      { label: 'Intro', startPage: 1, endPage: 25 },
      { label: 'Bones, joints', startPage: 26, endPage: 60 },
    ]);
    expect(parseRanges('1\u201310: A\n12: B', 20)).toMatchObject({ errors: [], notes: ['Left out: pages 11, 13-20.'] });
  });
  it('explains mistakes', () => {
    expect(parseRanges('9-2: x\n1-99: y\nhello', 20).errors).toHaveLength(3);
  });
  it('splits evenly and makes safe names', () => {
    expect(autoRanges(60, 25).map((r) => [r.startPage, r.endPage])).toEqual([[1, 25], [26, 50], [51, 60]]);
    expect(slug(' \u1ecc\u0300n\u00e0 / Unit 1! ')).toBe('ona-unit-1');
  });
});
