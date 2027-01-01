# Abala

**Split a huge PDF into clean parts, or into text chunks an AI can use, without uploading it anywhere.**

[Try it](https://abala-mbj.netlify.app)

![Abala after splitting a PDF](docs/screenshot.png)

Most online PDF splitters upload your document and stop at a size limit. Abala does the work in your browser, and has been tested on files over 500 MB.

| Mode | What you get |
| --- | --- |
| **Split and scrub** | Smaller PDFs, cut by page count or your own ranges, renamed, with author, subject, keywords and software details removed |
| **Clean JSON chunks** | Text pieces of up to 290 words with page ranges, with page numbers and repeating headers and footers taken out |

In testing, a 541 MB, 1,150 page PDF split into 46 parts in about 8 seconds while the page stayed responsive. Time depends on the computer.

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
| `src/hooks/useAbala.ts` | File, stage, log and result state |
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

## Licence

MIT

Made by [Joseph Adewumi](https://madebyjoseph.com)
