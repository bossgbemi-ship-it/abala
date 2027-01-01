import { useCallback, useEffect, useRef, useState } from 'react';
import { STAGES, type FromWorker, type Job, type Stage, type ToWorker } from '../lib/types';

export type Status = 'idle' | 'opening' | 'ready' | 'working' | 'done' | 'error';
export interface LogEntry { id: number; at: Date; text: string; kind: 'info' | 'error' | 'done' }
export interface LoadedFile { name: string; size: number; pages: number | null; encrypted: boolean }
export interface Result { url: string; filename: string; size: number; summary: string }

interface State {
  status: Status;
  file: LoadedFile | null;
  stageTimes: Partial<Record<Stage, Date>>;
  failedStage: Stage | null;
  log: LogEntry[];
  result: Result | null;
}

const START: State = { status: 'idle', file: null, stageTimes: {}, failedStage: null, log: [], result: null };
export const formatMb = (bytes: number) => `${Math.max(0.01, bytes / 1024 / 1024).toFixed(bytes < 10485760 ? 2 : 1)} MB`;

export function useDocSlice() {
  const [state, setState] = useState<State>(START);
  const worker = useRef<Worker | null>(null);
  const source = useRef<File | null>(null); // a handle to the file on disk, not its bytes
  const url = useRef<string | null>(null);
  const nextId = useRef(0);

  const entry = (text: string, kind: LogEntry['kind'] = 'info'): LogEntry => ({
    id: nextId.current++, at: new Date(), text, kind,
  });

  const fail = useCallback((message: string) => {
    const line = entry(message, 'error');
    setState((s) => ({
      ...s,
      status: 'error',
      failedStage: [...STAGES].reverse().find((n) => s.stageTimes[n]) ?? 'File Loaded',
      log: [...s.log, line],
    }));
  }, []);

  const stop = useCallback(() => {
    worker.current?.terminate();
    worker.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  }, []);

  const start = useCallback(() => {
    stop();
    const w = new Worker(new URL('../worker/pdf.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (worker.current !== w) return;
      if (data.type === 'error') return fail(data.message);
      if (data.type === 'opened') {
        const line = entry(`${data.pages} ${data.pages === 1 ? 'page' : 'pages'} found. Ready when you are.`);
        setState((s) => ({
          ...s,
          status: 'ready',
          file: s.file && { ...s.file, pages: data.pages, encrypted: data.encrypted },
          log: [...s.log, line],
        }));
        return;
      }
      if (data.type === 'progress') {
        const line = entry(data.message);
        setState((s) => ({
          ...s,
          stageTimes: data.stage && !s.stageTimes[data.stage] ? { ...s.stageTimes, [data.stage]: line.at } : s.stageTimes,
          log: [...s.log, line],
        }));
        return;
      }
      if (data.type !== 'done') return;
      url.current = URL.createObjectURL(data.zip);
      const result = { url: url.current, filename: data.filename, size: data.zip.size, summary: data.summary };
      const line = entry(`${data.filename} is ready: ${data.summary}, ${formatMb(data.zip.size)}.`, 'done');
      setState((s) => ({
        ...s, status: 'done', result, log: [...s.log, line],
        stageTimes: { ...s.stageTimes, 'Ready to Download': line.at },
      }));
      // Frees the source document. The ZIP lives on as a Blob.
      w.terminate();
      worker.current = null;
    };
    w.onerror = (e) => {
      e.preventDefault();
      if (worker.current === w) fail('The PDF engine stopped. The file may be too big for this device, or this browser may be out of date.');
    };
    worker.current = w;
    return w;
  }, [fail, stop]);

  const load = useCallback((file: File) => {
    source.current = null;
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
      stop();
      setState({ ...START, status: 'error', failedStage: 'File Loaded', log: [entry(`"${file.name}" isn't a PDF. Choose a file ending in .pdf`, 'error')] });
      return;
    }
    source.current = file;
    const line = entry(`Loaded ${file.name} (${formatMb(file.size)}). Counting pages...`);
    setState({
      ...START,
      status: 'opening',
      file: { name: file.name, size: file.size, pages: null, encrypted: false },
      stageTimes: { 'File Loaded': line.at },
      log: [line],
    });
    start().postMessage({ type: 'open', file } satisfies ToWorker);
  }, [start, stop]);

  const run = useCallback(async (job: Job) => {
    const file = source.current;
    if (!file) return;
    const w = start();
    const line = entry(job.mode === 'split' ? 'Starting the split...' : 'Starting text extraction...');
    setState((s) => ({
      ...s, status: 'working', result: null, failedStage: null,
      stageTimes: { 'File Loaded': s.stageTimes['File Loaded'], Parsing: line.at },
      log: [...s.log, line],
    }));
    try {
      const buffer = await file.arrayBuffer();
      if (worker.current !== w) return;
      // Transferred, not copied: this page keeps no second copy of the document.
      w.postMessage({ type: 'run', job, buffer } satisfies ToWorker, [buffer]);
    } catch {
      if (worker.current === w) fail('The file could not be read. It may have moved, or there may not be enough memory free to open it.');
    }
  }, [fail, start]);

  const reset = useCallback(() => {
    stop();
    source.current = null;
    setState(START);
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { ...state, load, run, reset };
}
