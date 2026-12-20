import { realpath, stat } from 'node:fs/promises';
import { resolve, relative, isAbsolute, extname, sep } from 'node:path';

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.tflite': 'application/octet-stream', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8' };
const publicFiles = new Set(['index.html', 'app.js', 'styles.css', 'tests/recognition-harness.html']);
const publicDirectories = ['src/', 'models/', 'tests/fixtures/recognition/', 'docs/images/'];

function allowed(name) {
  return !name.split('/').some(part => part.startsWith('.') || part === 'node_modules') &&
    (publicFiles.has(name) || publicDirectories.some(prefix => name.startsWith(prefix))) &&
    Object.hasOwn(types, extname(name));
}

export async function resolvePublicFile(root, pathname) {
  const name = pathname.replace(/^\/+/, '') || 'index.html';
  if (name.includes('\\') || name.includes('\0') || !allowed(name)) throw new Error('Forbidden');
  const canonicalRoot = await realpath(root);
  const file = await realpath(resolve(canonicalRoot, name));
  const inside = relative(canonicalRoot, file);
  const canonicalName = inside.split(sep).join('/');
  if (isAbsolute(inside) || !allowed(canonicalName) || !(await stat(file)).isFile()) throw new Error('Forbidden');
  return { file, type: types[extname(file)] };
}
