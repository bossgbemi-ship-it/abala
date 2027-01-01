import type { SplitRange } from '../lib/pdfProcessor';
import { slug } from '../lib/ranges';

interface Props { ranges: SplitRange[]; totalPages: number; prefix: string }

/** The document drawn edge-on, to scale, with every cut where it will land. */
export function CutPreview({ ranges, totalPages, prefix }: Props) {
  if (!ranges.length) return null;
  const pct = (pages: number) => `${(pages / totalPages) * 100}%`;
  const name = (r: SplitRange, i: number) =>
    `${prefix}-${String(i + 1).padStart(2, '0')}-${slug(r.label) || 'part'}.pdf`;

  return (
    <div data-testid="cut-preview">
      <div
        className="relative h-12 border-2 border-ink bg-[repeating-linear-gradient(90deg,#fff_0_3px,#CFC8DE_3px_4px)]"
        role="img"
        aria-label={`${totalPages} pages cut into ${ranges.length} ${ranges.length === 1 ? 'part' : 'parts'}`}
      >
        {ranges.map((r, i) => (
          <span
            key={`${i}-${r.startPage}-${r.endPage}`}
            className={`absolute inset-y-0 border-r-2 border-ink last:border-r-0 ${i % 2 ? 'bg-plum-bright' : 'bg-gold'}`}
            style={{ left: pct(r.startPage - 1), width: pct(r.endPage - r.startPage + 1) }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[0.9375rem]" aria-hidden="true">
        <span>Page 1</span>
        <span>{totalPages.toLocaleString()}</span>
      </div>
      <details className="group mt-2">
        <summary className="flex min-h-[2.75rem] cursor-pointer items-center gap-2 font-bold underline decoration-2 underline-offset-4">
          <span className="group-open:hidden">See the {ranges.length === 1 ? 'file name' : `${ranges.length} file names`}</span>
          <span className="hidden group-open:inline">Hide file names</span>
        </summary>
        <ul className="max-h-64 overflow-y-auto border-l-4 border-gold pl-3">
          {ranges.map((r, i) => (
            <li key={i} className="break-all py-1">{name(r, i)}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
