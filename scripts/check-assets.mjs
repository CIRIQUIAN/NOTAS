import { readFile } from 'node:fs/promises';
import { defaultImage, themes } from '../appearance.mjs';
let missing = false;
for (const theme of themes) {
  for (const slot of ['header', 'footer']) {
    const name = defaultImage(theme, slot);
    try {
      const bytes = await readFile(new URL(`../${name}`, import.meta.url));
      const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
      const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      if (!jpeg && !png) throw new Error('Expected an original JPG or PNG image.');
    } catch (error) {
      console.error(`${name}: ${error.code === 'ENOENT' ? 'Original image is missing.' : error.message}`);
      missing = true;
    }
  }
}
if (missing) process.exitCode = 1;
else console.log('All original iPhone and Android images are available.');
