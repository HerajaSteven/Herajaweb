import sharp from 'sharp';
import { readdirSync, statSync, existsSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';

/*
 * WebP copies of the product screenshots, at the widths they are shown.
 *
 * The captures are 1170×2532 PNGs of 120–400 KB, and the gallery shows them
 * at most ~360 CSS pixels wide. A phone downloading ten of them was fetching
 * roughly 2 MB of pixels it would scale away. ProductScreenshot serves these
 * through <picture>, with the original PNG kept as the fallback.
 *
 * Generated, not committed (see .gitignore): the PNG stays the single source,
 * so a re-captured screenshot cannot ship next to a stale WebP of the old one.
 * Runs before both `dev` and `build`. A copy newer than its PNG is reused.
 *
 * Widths must match SCREENSHOT_WIDTHS in src/components/evidence/ProductScreenshot.tsx.
 */

const WIDTHS = [480, 960];
const DIR = fileURLToPath(new URL('../public/assets/product', import.meta.url));

let made = 0;
let reused = 0;

for (const file of readdirSync(DIR)) {
  if (!file.endsWith('.png')) continue;
  const source = join(DIR, file);
  const sourceTime = statSync(source).mtimeMs;

  for (const width of WIDTHS) {
    const target = join(DIR, file.replace(/\.png$/, `-${width}.webp`));
    if (existsSync(target) && statSync(target).mtimeMs >= sourceTime) {
      reused++;
      continue;
    }
    await sharp(source).resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toFile(target);
    made++;
  }
}

console.log(`optimize-images: ${made} WebP file(s) written, ${reused} up to date.`);
