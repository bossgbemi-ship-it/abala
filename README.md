# DocSlice

Splits large PDFs into smaller, renamed, metadata-free PDFs, or into clean JSON text chunks of at most 290 words. Everything runs in the browser. There is no backend and nothing is uploaded.

## Run it

```bash
npm install
npm run dev      # local development
npm test         # unit tests
npm run build    # type check and production build into dist/
```

Needs Node 22.12 or newer. Netlify reads `netlify.toml` for the build and `.nvmrc` for the Node version.

## How it fits together

| File | Job |
| --- | --- |
| `src/lib/pdfProcessor.ts` | Splitting, scrubbing, text extraction, chunking |
| `src/lib/ranges.ts` | Page range parsing and file naming |
| `src/lib/zip.ts` | Streams the ZIP so large files fit in memory |
| `src/worker/pdf.worker.ts` | Runs all of the above off the main thread |
| `src/hooks/useDocSlice.ts` | File, stage, log and result state |
| `src/components/` | File picker, mode picker, cut preview, activity panel |
| `public/_headers` | Content Security Policy that blocks requests to other servers |

## Memory

- The page count is read from small slices of the file, not the whole file.
- The document is read once, transferred to the worker and never copied into React state.
- pdf-lib works on views of that one buffer. Finished parts become Blobs, which the browser can move to disk.

## Good to know

- Header and footer removal looks for lines on more than 60% of pages. Running heads with a moving page number count too. Every removed pattern is shown in the activity log.
- Links between pages are dropped when splitting, because their targets end up in other files. Web links stay.
- The PDF title is replaced with the clean output name. Author, subject, keywords, creator, producer and embedded XMP are removed.
- PDFs locked against editing can't be split, but their text can be chunked. Scanned PDFs need OCR before chunking.

Made by Joseph
