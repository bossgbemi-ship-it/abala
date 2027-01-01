import type { Mode } from '../lib/types';

const MODES: { id: Mode; name: string; detail: string }[] = [
  { id: 'split', name: 'Split & scrub PDFs', detail: 'Smaller PDFs with new names and the old metadata gone' },
  { id: 'json', name: 'Clean JSON chunks', detail: 'Just the text, under 300 words a piece' },
];

interface Props { mode: Mode; disabled: boolean; splitLocked: boolean; onChange: (mode: Mode) => void }

export function ModePicker({ mode, disabled, splitLocked, onChange }: Props) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-3 text-xl font-bold">What do you want back?</legend>
      <div className="grid grid-cols-2 border-2 border-ink">
        {MODES.map((m, i) => {
          const locked = m.id === 'split' && splitLocked;
          return (
            <label
              key={m.id}
              className={`relative cursor-pointer p-3 focus-within:z-10 focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-plum-bright sm:p-4 ${i ? 'border-l-2 border-ink' : ''} ${
                mode === m.id ? 'bg-plum text-white' : 'bg-white'
              } ${locked ? 'cursor-not-allowed bg-[#E4E0EC] text-[#5A526E]' : ''}`}
            >
              <input
                type="radio"
                name="mode"
                value={m.id}
                checked={mode === m.id}
                disabled={locked}
                onChange={() => onChange(m.id)}
                className="sr-only"
              />
              <span className="block font-bold leading-tight sm:text-lg">{m.name}</span>
              <span className="mt-1.5 block text-[0.9375rem] leading-snug">{m.detail}</span>
            </label>
          );
        })}
      </div>
      {splitLocked && (
        <p className="mt-3 border-l-4 border-alarm pl-3">
          This PDF is locked against editing, so it can't be split. Its text can still be turned into JSON chunks.
        </p>
      )}
    </fieldset>
  );
}
