// Copies the product screenshots, mark and fonts from the installer.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const installer = join(here, '..', '..', 'installer');
const source = join(installer, 'installer', 'ui');
const target = join(here, '..', 'public', 'shared');
mkdirSync(target, { recursive: true });
for (const file of ['zennia-mark.svg', 'product-library.png', 'product-sidebar.png', 'product-spaces.png', 'product-commands.png'])
  copyFileSync(join(source, file), join(target, file));
for (const file of ['geist-400.woff2', 'geist-500.woff2', 'geist-600.woff2', 'Geist-LICENSE.txt'])
  copyFileSync(join(installer, 'payload', 'content', file), join(target, file));
// The tab icon sets the mark inside a white circle so it stays legible on dark browser chrome.
const mark = readFileSync(join(source, 'zennia-mark.svg'), 'utf8').replace(/^<svg [^>]*>/, '<svg x="9" y="9" width="82" height="82" viewBox="0 0 100 100">');
writeFileSync(join(here, '..', 'public', 'icon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<circle cx="50" cy="50" r="50" fill="#fff"/>
${mark}</svg>
`);
