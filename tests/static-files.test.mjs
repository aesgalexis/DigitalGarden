import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolvePublicFile } from '../scripts/static-files.mjs';

test('preview resolves application files, models and recognition fixtures only', async t => {
  const root = await mkdtemp(join(tmpdir(), 'digitalgarden-static-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of ['src', 'models', 'tests/fixtures/recognition', '.git', 'node_modules']) await mkdir(join(root, dir), { recursive: true });
  for (const file of ['index.html', 'src/catalog.js', 'models/model.tflite', 'tests/fixtures/recognition/sample.jpg', '.git/config', '.env', 'node_modules/private.js', 'private.json', 'src/.hidden.json']) await writeFile(join(root, file), 'fixture');
  for (const name of ['/', '/src/catalog.js', '/models/model.tflite', '/tests/fixtures/recognition/sample.jpg']) assert.ok((await resolvePublicFile(root, name)).file);
  for (const name of ['/.git/config', '/.env', '/node_modules/private.js', '/private.json', '/src/.hidden.json', '/src/../private.json', '/src\\..\\private.json']) await assert.rejects(resolvePublicFile(root, name));
});

test('preview rejects a public-looking link into a private directory', async t => {
  const root = await mkdtemp(join(tmpdir(), 'digitalgarden-static-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'src'));
  await mkdir(join(root, 'node_modules'));
  await writeFile(join(root, 'node_modules', 'private.js'), 'fixture');
  try {
    await symlink(join(root, 'node_modules'), join(root, 'src', 'packages'), process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOSYS'].includes(error.code)) { t.skip('Link creation is unavailable in this environment'); return; }
    throw error;
  }
  await assert.rejects(resolvePublicFile(root, '/src/packages/private.js'));
});
