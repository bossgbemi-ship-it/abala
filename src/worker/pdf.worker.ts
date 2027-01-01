/// <reference lib="webworker" />
import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { extractCleanJsonChunks, splitAndScrubPdf, type Progress } from '../lib/pdfProcessor';
import { packageZip, type ZipEntry } from '../lib/zip';
import type { FromWorker, Job, ToWorker } from '../lib/types';

declare const self: DedicatedWorkerGlobalScope;

// pdf.js reads window.location to start its own worker. Without this it falls back to
// running here and hooks itself onto this worker's message channel.
(self as unknown as { window: unknown }).window = self;

// Absolute, because pdf.js resolves it again from inside this worker.
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(workerSrc, self.location.origin).href;

const send = (msg: FromWorker) => self.postMessage(msg);
const progress: Progress = (message, stage) => send({ type: 'progress', message, stage });

/** Reads only the parts of the file pdf.js asks for, so counting pages in a 300 MB PDF stays cheap. */
class FileRange extends pdfjsLib.PDFDataRangeTransport {
  constructor(private file: File) {
    super(file.size, null);
  }
  requestDataRange(begin: number, end: number) {
    this.file
      .slice(begin, end)
      .arrayBuffer()
      .then((b) => this.onDataRange(begin, new Uint8Array(b)))
      .catch((e) => send({ type: 'error', message: explain(e) }));
  }
}

/** Frees the source document before packing starts, rather than whenever the browser gets to it. */
function release(buffer: ArrayBuffer) {
  const b = buffer as ArrayBuffer & { transfer?: (size: number) => ArrayBuffer };
  b.transfer?.(0);
}

async function open(file: File) {
  const task = pdfjsLib.getDocument({
    range: new FileRange(file),
    disableAutoFetch: true,
    disableStream: true,
    verbosity: 0,
  });
  try {
    const pdf = await task.promise;
    const { info } = await pdf.getMetadata();
    const encrypted = Boolean((info as { EncryptFilterName?: string | null }).EncryptFilterName);
    send({ type: 'opened', pages: pdf.numPages, encrypted });
  } finally {
    await task.destroy();
  }
}

async function run(job: Job, buffer: ArrayBuffer) {
  let files: ZipEntry[] = [];
  let summary: string;

  if (job.mode === 'split') {
    // Finished parts become Blobs, which the browser can move to disk when memory is short.
    await splitAndScrubPdf(buffer, job.prefix, job.ranges, progress, ({ filename, bytes }) => {
      files.push({ filename, content: new Blob([bytes as Uint8Array<ArrayBuffer>]) });
    });
    if (!files.length) throw new Error('None of those ranges match a page in this PDF.');
    release(buffer);
    summary = `${files.length} ${files.length === 1 ? 'PDF' : 'PDFs'}`;
  } else {
    const chunks = await extractCleanJsonChunks(buffer, job.prefix, job.maxWords, progress, job.stripRepeats);
    if (!chunks.length) {
      throw new Error('No selectable text found. This looks like a scanned PDF, so it needs text recognition (OCR) first.');
    }
    files = job.separateFiles
      ? chunks.map((c) => ({ filename: `${c.id}.json`, content: JSON.stringify(c, null, 2) }))
      : [{ filename: `${job.prefix}-chunks.json`, content: JSON.stringify(chunks, null, 2) }];
    summary = `${chunks.length} text ${chunks.length === 1 ? 'chunk' : 'chunks'}`;
  }

  progress(`Packing ${files.length} ${files.length === 1 ? 'file' : 'files'}...`, 'Packaging ZIP');
  const zip = await packageZip(files, (pct) => progress(`ZIP ${pct}% packed`));
  send({ type: 'done', zip, filename: `${job.prefix}-${job.mode === 'split' ? 'pdfs' : 'json'}.zip`, summary });
}

function explain(e: unknown): string {
  const err = e as { name?: string; message?: string };
  if (err?.name === 'PasswordException') return 'This PDF needs a password to open. Save a copy without the password, then load that one.';
  if (err?.name === 'InvalidPDFException') return 'This file is damaged or isn\'t really a PDF. Try opening it in a PDF reader and saving a fresh copy.';
  if (err?.name === 'NotReadableError') return 'The file could not be read. If it lives in cloud storage, download it to this device first.';
  if (err instanceof RangeError || /allocation|out of memory/i.test(err?.message ?? '')) return 'This device ran out of memory. Close other tabs and try again, or use a computer with more memory.';
  return err?.message || 'Something in this PDF could not be processed.';
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  try {
    if (msg.type === 'open') await open(msg.file);
    else await run(msg.job, msg.buffer);
  } catch (err) {
    send({ type: 'error', message: explain(err) });
  }
};
