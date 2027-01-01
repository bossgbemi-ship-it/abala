import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityPanel } from './components/ActivityPanel';
import { CutPreview } from './components/CutPreview';
import { Disclosure } from './components/Disclosure';
import { FilePicker } from './components/FilePicker';
import { ModePicker } from './components/ModePicker';
import { useAbala } from './hooks/useAbala';
import { autoRanges, parseRanges, slug } from './lib/ranges';
import type { Mode } from './lib/types';

const MAX_WORDS = 290;

export default function App() {
  const doc = useAbala();
  const [mode, setMode] = useState<Mode>('split');
  const [prefixText, setPrefixText] = useState('unit');
  const [everyText, setEveryText] = useState('25');
  const [custom, setCustom] = useState(false);
  const [rangeText, setRangeText] = useState('');
  const [wordsText, setWordsText] = useState(String(MAX_WORDS));
  const [stripRepeats, setStripRepeats] = useState(true);
  const [separateFiles, setSeparateFiles] = useState(false);
  const activity = useRef<HTMLDivElement>(null);

  const pages = doc.file?.pages ?? 0;
  const encrypted = doc.file?.encrypted ?? false;
  const activeMode: Mode = encrypted ? 'json' : mode;
  const busy = doc.status === 'opening' || doc.status === 'working';
  const prefix = slug(prefixText);
  const every = Number(everyText);
  const words = Number(wordsText);
  const everyOk = Number.isInteger(every) && every >= 1;
  const wordsOk = Number.isInteger(words) && words >= 20 && words <= MAX_WORDS;

  const plan = useMemo(() => {
    if (!pages) return { ranges: [], errors: [], notes: [] };
    if (custom) return parseRanges(rangeText, pages);
    return { ranges: everyOk ? autoRanges(pages, every) : [], errors: [], notes: [] };
  }, [pages, custom, rangeText, every, everyOk]);

  const canRun =
    pages > 0 && !busy && Boolean(prefix) &&
    (activeMode === 'split' ? plan.ranges.length > 0 && plan.errors.length === 0 : wordsOk);

  // On a phone the activity panel sits below the button, so bring it into view.
  useEffect(() => {
    if (doc.status !== 'working' || window.matchMedia('(min-width: 1024px)').matches) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    activity.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }, [doc.status]);

  const go = () =>
    doc.run(
      activeMode === 'split'
        ? { mode: 'split', prefix, ranges: plan.ranges }
        : { mode: 'json', prefix, maxWords: words, stripRepeats, separateFiles }
    );

  const count = plan.ranges.length;
  const action =
    doc.status === 'working' ? 'Working...'
    : activeMode === 'json' ? 'Make JSON chunks'
    : count ? `Slice into ${count} ${count === 1 ? 'PDF' : 'PDFs'}` : 'Slice PDF';

  return (
    <div className="flex min-h-screen flex-col">
      <header className="relative overflow-hidden border-b-2 border-ink bg-plum text-white">
        <div className="halftone absolute inset-y-0 right-0 w-3/5" aria-hidden="true" />
        <div className={`relative mx-auto max-w-6xl px-4 pt-5 sm:px-8 ${doc.file ? 'pb-5' : 'pb-28 sm:pb-32'}`}>
          <p className="flex items-center gap-2.5 font-display text-xl">
            <img src="/favicon.svg" alt="" className="h-8 w-8" />Abala
          </p>
          <h1 className={doc.file ? 'sr-only' : 'mt-7 max-w-[15ch] font-display text-[2.1rem] leading-[1.1] sm:mt-10 sm:text-6xl'}>
            Cut a big PDF down to size
          </h1>
          {!doc.file && (
            <p className="mt-4 max-w-md text-lg">Your file never leaves this device. All the work happens right here in your browser.</p>
          )}
        </div>
      </header>

      <main className={`relative mx-auto grid w-full max-w-6xl flex-1 items-start gap-7 px-4 pb-14 sm:px-8 lg:grid-cols-[minmax(0,1fr)_23.75rem] lg:gap-10 ${doc.file ? 'pt-7' : '-mt-20'}`}>
        <div className="min-w-0 space-y-7">
          <FilePicker file={doc.file} busy={doc.status === 'working'} onFile={doc.load} />

          {pages > 0 && (
            <form
              className="space-y-6"
              onSubmit={(e) => { e.preventDefault(); if (canRun) go(); }}
            >
              <ModePicker mode={activeMode} disabled={busy} splitLocked={encrypted} onChange={setMode} />

              <fieldset disabled={busy} aria-label="Options" className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className={activeMode === 'split' && !custom ? '' : 'col-span-2'}>
                    <label htmlFor="prefix" className="mb-1.5 block font-bold">File name starts with</label>
                    <input id="prefix" className="field" value={prefixText} maxLength={60} autoComplete="off" autoCapitalize="none" spellCheck={false}
                      aria-invalid={!prefix} aria-describedby="prefix-note" onChange={(e) => setPrefixText(e.target.value)} />
                  </div>
                  {activeMode === 'split' && !custom && (
                    <div>
                      <label htmlFor="every" className="mb-1.5 block font-bold">Pages per part</label>
                      <input id="every" className="field" type="number" inputMode="numeric" min={1} value={everyText}
                        aria-invalid={!everyOk} onChange={(e) => setEveryText(e.target.value)} />
                    </div>
                  )}
                  {(!prefix || prefix !== prefixText) && (
                    <p id="prefix-note" className={`col-span-2 -mt-2 text-[0.9375rem] ${prefix ? '' : 'font-bold text-alarm'}`}>
                      {prefix ? `Saved as "${prefix}"` : 'Type at least one letter or number.'}
                    </p>
                  )}
                </div>

                {activeMode === 'split' ? (
                  <>
                    <CutPreview ranges={plan.ranges} totalPages={pages} prefix={prefix || 'unit'} />
                    <Disclosure title="Choose my own page ranges" open={custom} onToggle={setCustom}>
                      <div>
                        <label htmlFor="ranges" className="mb-1.5 block">One part per line: pages, then a name</label>
                        <textarea id="ranges" rows={4} className="field resize-y" placeholder={'1-25: Intro\n26-60: Core'} value={rangeText}
                          aria-invalid={plan.errors.length > 0} aria-describedby="range-notes" onChange={(e) => setRangeText(e.target.value)} />
                        <div id="range-notes" aria-live="polite">
                          {plan.errors.map((m) => <p key={m} className="mt-2 font-bold text-alarm">{m}</p>)}
                          {plan.notes.map((m) => <p key={m} className="mt-2">{m}</p>)}
                        </div>
                      </div>
                      <p className="text-[0.9375rem]">Close this to go back to equal parts.</p>
                    </Disclosure>
                  </>
                ) : (
                  <Disclosure title="Chunk options">
                    <div>
                      <label htmlFor="words" className="mb-1.5 block font-bold">Most words in a chunk</label>
                      <input id="words" className="field max-w-[9rem]" type="number" inputMode="numeric" min={20} max={MAX_WORDS} value={wordsText}
                        aria-invalid={!wordsOk} aria-describedby="words-note" onChange={(e) => setWordsText(e.target.value)} />
                      <p id="words-note" className={`mt-1.5 text-[0.9375rem] ${wordsOk ? '' : 'font-bold text-alarm'}`}>Anything from 20 to {MAX_WORDS}</p>
                    </div>
                    <Check checked={stripRepeats} onChange={setStripRepeats} label="Remove page numbers and repeating headers and footers" />
                    <Check checked={separateFiles} onChange={setSeparateFiles} label="Save every chunk as its own file" />
                  </Disclosure>
                )}
              </fieldset>

              <button type="submit" disabled={!canRun} className="press min-h-[3.75rem] w-full bg-gold text-xl">{action}</button>
            </form>
          )}
        </div>

        <div ref={activity} className="min-w-0 scroll-mt-4 lg:sticky lg:top-6">
          <ActivityPanel status={doc.status} stageTimes={doc.stageTimes} failedStage={doc.failedStage} log={doc.log} result={doc.result} onReset={doc.reset} />
        </div>
      </main>

      <footer className="px-4 pb-6 text-center text-[0.9375rem]">
        <a href="https://madebyjoseph.com" target="_blank" rel="noopener" className="inline-flex min-h-[2.75rem] items-center px-3 hover:underline">Made by Joseph</a>
        <a href="https://github.com/bossgbemi-ship-it/abala" target="_blank" rel="noopener" className="inline-flex min-h-[2.75rem] items-center px-3 hover:underline">Source code</a>
      </footer>
    </div>
  );
}

function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex min-h-[2.75rem] cursor-pointer items-center gap-3">
      <input type="checkbox" className="h-6 w-6 flex-none accent-plum-bright" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
