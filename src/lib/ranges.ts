import type { SplitRange } from './pdfProcessor';

export function slug(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function autoRanges(totalPages: number, every: number): SplitRange[] {
  const size = Math.max(1, Math.floor(every) || 1);
  const out: SplitRange[] = [];
  for (let start = 1; start <= totalPages; start += size) {
    const end = Math.min(totalPages, start + size - 1);
    out.push({ label: start === end ? `page ${start}` : `pages ${start}-${end}`, startPage: start, endPage: end });
  }
  return out;
}

export interface ParsedRanges {
  ranges: SplitRange[];
  errors: string[];
  notes: string[];
}

/** Reads `1-25: Intro` entries, one per line or separated by commas. */
export function parseRanges(input: string, totalPages: number): ParsedRanges {
  const ranges: SplitRange[] = [];
  const errors: string[] = [];
  const notes: string[] = [];

  // A comma only separates entries when a new page number follows it,
  // so a label such as "Bones, joints" stays whole.
  const entries = input
    .split(/\n|,(?=\s*\d+\s*(?:[-\u2013\u2014]\s*\d+\s*)?(?::|,|$))/m)
    .map((e) => e.trim())
    .filter(Boolean);

  for (const entry of entries) {
    const m = entry.match(/^(\d+)\s*(?:(?:[-\u2013\u2014]|to)\s*(\d+))?\s*(?::\s*(.*))?$/i);
    if (!m) {
      errors.push(`"${entry}" isn't a page range. Write it like 1-25: Intro`);
      continue;
    }
    const startPage = Number(m[1]);
    const endPage = m[2] ? Number(m[2]) : startPage;
    if (startPage < 1 || endPage < startPage) {
      errors.push(`"${entry}" runs backwards. Put the lower page number first.`);
    } else if (endPage > totalPages) {
      errors.push(`"${entry}" goes past the last page, which is ${totalPages}.`);
    } else {
      const label = m[3]?.trim() || (startPage === endPage ? `page ${startPage}` : `pages ${startPage}-${endPage}`);
      ranges.push({ label, startPage, endPage });
    }
  }

  if (errors.length === 0 && ranges.length > 0) {
    const sorted = [...ranges].sort((a, b) => a.startPage - b.startPage);
    const gaps: string[] = [];
    let covered = 0;
    let overlap = false;
    for (const r of sorted) {
      if (r.startPage <= covered) overlap = true;
      if (r.startPage > covered + 1) gaps.push(span(covered + 1, r.startPage - 1));
      covered = Math.max(covered, r.endPage);
    }
    if (covered < totalPages) gaps.push(span(covered + 1, totalPages));
    if (gaps.length) notes.push(`Left out: pages ${gaps.join(', ')}.`);
    if (overlap) notes.push('Some pages appear in more than one part.');
  }
  return { ranges, errors, notes };
}

const span = (a: number, b: number) => (a === b ? `${a}` : `${a}-${b}`);
