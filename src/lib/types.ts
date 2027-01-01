export const STAGES = [
  'File Loaded',
  'Parsing',
  'Scrubbing & Splitting',
  'Packaging ZIP',
  'Ready to Download',
] as const;

export type Stage = (typeof STAGES)[number];
export type Mode = 'split' | 'json';

export type Job =
  | { mode: 'split'; prefix: string; ranges: import('./pdfProcessor').SplitRange[] }
  | { mode: 'json'; prefix: string; maxWords: number; stripRepeats: boolean; separateFiles: boolean };

export type ToWorker =
  | { type: 'open'; file: File }
  | { type: 'run'; job: Job; buffer: ArrayBuffer };

export type FromWorker =
  | { type: 'opened'; pages: number; encrypted: boolean }
  | { type: 'progress'; message: string; stage?: Stage }
  | { type: 'done'; zip: Blob; filename: string; summary: string }
  | { type: 'error'; message: string };
