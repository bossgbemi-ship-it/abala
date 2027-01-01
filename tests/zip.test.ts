import { expect, it } from 'vitest';
import JSZip from 'jszip';
import { packageZip } from '../src/lib/zip';

it('packs blobs and text without changing them', async () => {
  const files = Array.from({ length: 12 }, (_, i) => ({ filename: `f${i}.pdf`, content: new Blob([new Uint8Array(70000).fill(i)]) }));
  const zip = await JSZip.loadAsync(await (await packageZip([...files, { filename: 'a.json', content: '{"a":1}' }], () => {})).arrayBuffer());
  expect(Object.keys(zip.files)).toHaveLength(13);
  const last = await zip.file('f11.pdf')!.async('uint8array');
  expect([last.length, last[0], last[69999]]).toEqual([70000, 11, 11]);
  expect(await zip.file('a.json')!.async('string')).toBe('{"a":1}');
});
