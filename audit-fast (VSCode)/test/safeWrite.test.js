import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { writeInsideRoot } from '../src/ui/safeWrite.js';

async function withTempRoot(fn) {
  const root = await mkdtemp(path.join(tmpdir(), 'audit-fast-safe-'));
  try {
    await fn(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('writeInsideRoot writes a new file inside the root', async () => {
  await withTempRoot(async (root) => {
    const result = await writeInsideRoot(root, 'notes.txt', 'hello', { overwrite: false });
    assert.equal(result.ok, true);
    assert.equal(await readFile(result.path, 'utf8'), 'hello');
  });
});

test('writeInsideRoot refuses to overwrite without permission', async () => {
  await withTempRoot(async (root) => {
    await writeFile(path.join(root, 'exists.txt'), 'old');
    const refused = await writeInsideRoot(root, 'exists.txt', 'new', { overwrite: false });
    assert.equal(refused.ok, false);
    assert.equal(refused.reason, 'exists');
    const allowed = await writeInsideRoot(root, 'exists.txt', 'new', { overwrite: true });
    assert.equal(allowed.ok, true);
    assert.equal(await readFile(allowed.path, 'utf8'), 'new');
  });
});

test('writeInsideRoot refuses paths through a symlinked directory', async (t) => {
  await withTempRoot(async (root) => {
    const outside = await mkdtemp(path.join(tmpdir(), 'audit-fast-out-'));
    try {
      try {
        await symlink(outside, path.join(root, 'linked-real'), 'junction');
      } catch (error) {
        if (error?.code === 'EPERM' || error?.code === 'ENOTSUP') return t.skip('symlink creation requires privileges on this platform');
        throw error;
      }
      const result = await writeInsideRoot(root, 'linked-real/evil.txt', 'pwned', { overwrite: true });
      assert.equal(result.ok, false);
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});

test('writeInsideRoot refuses a symlinked target file and leaves it unchanged', async (t) => {
  await withTempRoot(async (root) => {
    const outside = await mkdtemp(path.join(tmpdir(), 'audit-fast-out-'));
    try {
      const outsideFile = path.join(outside, 'secret.txt');
      await writeFile(outsideFile, 'ORIGINAL');
      try {
        await symlink(outsideFile, path.join(root, 'link.txt'));
      } catch (error) {
        if (error?.code === 'EPERM' || error?.code === 'ENOTSUP') return t.skip('symlink creation requires privileges on this platform');
        throw error;
      }
      const result = await writeInsideRoot(root, 'link.txt', 'PWNED', { overwrite: true });
      assert.equal(result.ok, false);
      assert.equal(await readFile(outsideFile, 'utf8'), 'ORIGINAL');
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});

test('writeInsideRoot refuses ../ escapes', async () => {
  await withTempRoot(async (root) => {
    const result = await writeInsideRoot(root, '../escape.txt', 'nope', { overwrite: true });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'path-outside-root');
  });
});
