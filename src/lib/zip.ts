import JSZip from 'jszip';

export interface ZipEntry { filename: string; content: Blob | string }

/**
 * Streams the archive into Blob parts, reading one PDF at a time.
 * JSZip's own blob output loads every file and then joins them all in memory,
 * which is what breaks large files on older machines.
 */
export function packageZip(files: ZipEntry[], onPercent: (percent: number) => void): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const zip = new JSZip();
    const startReading = new Map<string, () => void>();

    for (const { filename, content } of files) {
      if (typeof content === 'string') {
        zip.file(filename, content, { compression: 'DEFLATE' });
        continue;
      }
      const turn = new Promise<void>((go) => startReading.set(filename, go));
      const bytes = turn.then(() => content.arrayBuffer());
      bytes.catch(reject);
      // PDFs are already compressed, so squeezing them again only costs time.
      zip.file(filename, bytes, { compression: 'STORE' });
    }

    const parts: Blob[] = [];
    let pending: BlobPart[] = [];
    let size = 0;
    let current: string | null = null;
    let index = 0;
    let reported = 0;
    const flush = () => {
      if (size) parts.push(new Blob(pending));
      pending = [];
      size = 0;
    };

    startReading.get(files[0].filename)?.();
    zip
      .generateInternalStream({ type: 'uint8array', streamFiles: true })
      .on('data', (chunk, meta) => {
        pending.push(chunk as Uint8Array<ArrayBuffer>);
        size += chunk.length;
        if (size > 8 * 1024 * 1024) flush();
        if (meta.currentFile && meta.currentFile !== current) {
          current = meta.currentFile;
          index++;
          // This file is being written, so the next one can be read.
          if (index < files.length) startReading.get(files[index].filename)?.();
          const percent = Math.floor(((index - 1) / files.length) * 4) * 25;
          if (percent > reported) onPercent((reported = percent));
        }
      })
      .on('error', reject)
      .on('end', () => {
        flush();
        resolve(new Blob(parts, { type: 'application/zip' }));
      })
      .resume();
  });
}
