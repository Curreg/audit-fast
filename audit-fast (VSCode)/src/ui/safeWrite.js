import { lstat, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { resolveInsideRoot } from './exportAgents.js';

// This is the only node:fs write path in the extension.
export async function writeInsideRoot(rootPath, relPath, content, { overwrite = false } = {}) {
  const root = path.resolve(rootPath);
  const resolved = resolveInsideRoot(root, relPath);
  if (!resolved) return { ok: false, reason: 'path-outside-root' };

  const relative = path.relative(root, resolved);
  const segments = relative.split(path.sep);
  let current = root;
  for (let index = 0; index < segments.length - 1; index += 1) {
    current = path.join(current, segments[index]);
    try {
      const stat = await lstat(current);
      if (stat.isSymbolicLink()) return { ok: false, reason: 'symlink-component' };
    } catch (error) {
      if (error?.code === 'ENOENT') break;
      return { ok: false, reason: 'stat-failed' };
    }
  }

  try {
    const rootReal = await realpath(root);
    const parentReal = await realpath(path.dirname(resolved));
    if (parentReal !== rootReal && !parentReal.startsWith(rootReal + path.sep)) {
      return { ok: false, reason: 'realpath-escape' };
    }
  } catch {
    return { ok: false, reason: 'realpath-failed' };
  }

  let targetExists = false;
  try {
    const stat = await lstat(resolved);
    if (stat.isSymbolicLink() || !stat.isFile()) return { ok: false, reason: 'target-not-regular-file' };
    targetExists = true;
  } catch (error) {
    if (error?.code !== 'ENOENT') return { ok: false, reason: 'stat-failed' };
  }
  if (targetExists && !overwrite) return { ok: false, reason: 'exists' };

  try {
    await writeFile(resolved, content, { flag: overwrite ? 'w' : 'wx' });
  } catch (error) {
    if (error?.code === 'EEXIST') return { ok: false, reason: 'exists' };
    return { ok: false, reason: 'write-failed' };
  }
  return { ok: true, path: resolved };
}
