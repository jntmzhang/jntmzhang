import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const assetsDir = path.resolve('assets');
const files = (await readdir(assetsDir)).filter((f) => f.endsWith('.svg'));

if (files.length === 0) {
  throw new Error('No SVG files found in assets/');
}

const SELF_CLOSING_OR_VOID = new Set(['stop', 'rect', 'circle', 'line', 'path', 'use']);

for (const file of files) {
  const fullPath = path.join(assetsDir, file);
  const raw = await readFile(fullPath, 'utf8');
  const withoutComments = raw.replace(/<!--[\s\S]*?-->/g, '');

  if (!withoutComments.trim().startsWith('<svg') || !withoutComments.trim().endsWith('</svg>')) {
    throw new Error(`${file}: Missing root <svg>...</svg> wrapper`);
  }

  // Detect unescaped ampersands outside XML comments
  const badAmp = withoutComments.match(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/);
  if (badAmp) {
    throw new Error(`${file}: Found unescaped '&' near index ${badAmp.index}`);
  }

  // Simple XML tag stack balance check
  const stack = [];
  const tagRegex = /<\/?([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g;
  let match;
  while ((match = tagRegex.exec(withoutComments)) !== null) {
    const fullTag = match[0];
    const tagName = match[1];
    const selfClosing = match[3] === '/' || fullTag.endsWith('/>');

    if (fullTag.startsWith('</')) {
      const top = stack.pop();
      if (top !== tagName) {
        throw new Error(`${file}: Mismatched closing </${tagName}> (expected </${top}>)`);
      }
    } else if (!selfClosing) {
      if (SELF_CLOSING_OR_VOID.has(tagName) && !raw.includes(`</${tagName}>`)) {
        throw new Error(`${file}: Unclosed <${tagName}> tag`);
      }
      stack.push(tagName);
    }
  }

  if (stack.length > 0) {
    throw new Error(`${file}: Unclosed XML tags remaining: ${stack.join(', ')}`);
  }

  console.log(`✔ Validated ${file} (${raw.length} bytes)`);
}
