import { useEffect, useRef } from 'react';
import { formatMb, type LogEntry, type Result, type Status } from '../hooks/useDocSlice';
import { STAGES, type Stage } from '../lib/types';

interface Props {
  status: Status;
  stageTimes: Partial<Record<Stage, Date>>;
  failedStage: Stage | null;
  log: LogEntry[];
  result: Result | null;
  onReset: () => void;
}

const clock = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function ActivityPanel({ status, stageTimes, failedStage, log, result, onReset }: Props) {
  const list = useRef<HTMLOListElement>(null);
  const reached = STAGES.filter((s) => stageTimes[s]).length;
  const running = status === 'opening' || status === 'working';
  const error = status === 'error' ? log[log.length - 1]?.text : null;

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [log.length]);

  return (
    <section aria-labelledby="activity" className="sheet">
      <div className="flex items-center justify-between gap-4 border-b-2 border-ink p-4">
        <h2 id="activity" className="text-xl font-bold">Activity</h2>
        <button type="button" onClick={onReset} disabled={status === 'idle'} className="press min-h-[2.75rem] bg-white">Reset</button>
      </div>

      <ol className="px-4 py-3">
        {STAGES.map((name, i) => {
          const failed = failedStage === name;
          const at = stageTimes[name];
          const active = running && i === reached - 1;
          const done = Boolean(at) && !failed && !active;
          const word = failed ? 'Stopped' : active ? 'Working' : at ? clock(at) : 'Waiting';
          return (
            <li key={name} data-stage={name} data-state={failed ? 'failed' : active ? 'active' : done ? 'done' : 'waiting'} className="flex min-h-[2.5rem] items-center gap-3">
              <span
                aria-hidden="true"
                className={`grid h-6 w-6 flex-none place-items-center border-2 ${
                  failed ? 'border-ink bg-alarm text-white' : active ? 'border-ink bg-gold' : done ? 'border-ink bg-plum-bright text-white' : 'border-[#8A829C] bg-white'
                }`}
              >
                {(done || failed) && (
                  <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3">
                    <path d={failed ? 'M3 3l10 10M13 3L3 13' : 'M2 8.5l4 4 8-9'} />
                  </svg>
                )}
              </span>
              <span className={`flex-1 ${at || failed ? 'font-bold' : ''}`}>{name}</span>
              <span className={`text-[0.9375rem] tabular-nums ${failed ? 'font-bold text-alarm' : ''}`}>{word}</span>
            </li>
          );
        })}
      </ol>

      {error && (
        <p role="alert" className="border-t-2 border-ink bg-alarm p-4 font-bold text-white">{error}</p>
      )}

      {result && (
        <div className="border-t-2 border-ink bg-gold p-4">
          <p className="mb-3">{result.summary}, {formatMb(result.size)} zipped</p>
          <a href={result.url} download={result.filename} className="press w-full bg-plum text-lg text-white">Download ZIP</a>
        </div>
      )}

      {log.length > 0 && (
        <ol ref={list} tabIndex={0} aria-label="Activity log" className="max-h-52 overflow-y-auto border-t-2 border-ink bg-plum-wash px-4 py-3 text-[0.9375rem]">
          {log.map((l) => (
            <li key={l.id} className="flex gap-3 py-0.5">
              <time className="flex-none tabular-nums">{clock(l.at)}</time>
              <span className={`min-w-0 break-words ${l.kind === 'error' ? 'font-bold text-alarm' : l.kind === 'done' ? 'font-bold' : ''}`}>{l.text}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="sr-only" role="status">{status === 'done' ? 'Your ZIP is ready to download' : running ? STAGES[Math.max(0, reached - 1)] : ''}</p>
    </section>
  );
}
