import { useEffect, useRef, useState } from 'react';
import { formatMb, type LoadedFile } from '../hooks/useDocSlice';

interface Props { file: LoadedFile | null; busy: boolean; onFile: (file: File) => void }

export function FilePicker({ file, busy, onFile }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  // A drop that misses the zone would otherwise make the browser leave the page.
  useEffect(() => {
    const block = (e: DragEvent) => e.preventDefault();
    window.addEventListener('dragover', block);
    window.addEventListener('drop', block);
    return () => {
      window.removeEventListener('dragover', block);
      window.removeEventListener('drop', block);
    };
  }, []);

  const pick = () => input.current?.click();

  return (
    <div
      data-testid="dropzone"
      onDragOver={(e) => { e.preventDefault(); if (!busy) setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const dropped = e.dataTransfer.files[0];
        if (dropped && !busy) onFile(dropped);
      }}
      className={`sheet p-3 ${over ? 'bg-gold' : ''}`}
    >
      <input
        ref={input}
        type="file"
        accept="application/pdf"
        aria-label="Choose a PDF"
        tabIndex={-1}
        className="sr-only"
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = ''; // lets the same file be chosen twice in a row
          if (chosen) onFile(chosen);
        }}
      />

      {file ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 p-1 sm:p-2">
          <div className="min-w-0 flex-1 basis-36">
            <p className="break-words text-lg font-bold leading-snug" data-testid="file-name">{file.name}</p>
            <p className="mt-1" aria-live="polite">
              <span data-testid="file-size">{formatMb(file.size)}</span>
              <span className="mx-2 inline-block h-3.5 w-0.5 bg-ink align-[-1px]" aria-hidden="true" />
              <span data-testid="file-pages">
                {file.pages ? `${file.pages.toLocaleString()} ${file.pages === 1 ? 'page' : 'pages'}` : 'Counting pages...'}
              </span>
            </p>
          </div>
          <button type="button" onClick={pick} disabled={busy} className="press bg-white">Change file</button>
        </div>
      ) : (
        <div
          onClick={pick}
          className="flex cursor-pointer flex-col items-center border-2 border-dashed border-ink px-5 py-9 text-center sm:py-14"
        >
          <svg viewBox="0 0 88 84" className="h-20" aria-hidden="true" stroke="#17102B" strokeWidth="3" strokeLinejoin="round">
            <path fill="#FFC52E" d="M14 4h46v30L14 46z" />
            <path fill="#5B2BBF" d="M24 54l46-12v38H24z" />
            <path d="M2 54L86 32" strokeDasharray="6 5" fill="none" />
          </svg>
          <button type="button" onClick={(e) => { e.stopPropagation(); pick(); }} className="press mt-6 bg-gold px-8 text-lg">
            Choose a PDF
          </button>
          <p className="mt-4">{over ? 'Let go to load it' : 'or drop one here'}</p>
        </div>
      )}
    </div>
  );
}
