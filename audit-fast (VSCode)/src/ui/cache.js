import { createHash } from 'node:crypto';

export const FILE_CACHE_KEY = 'auditFast.fileCache';

export function hashText(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function readFileCache(workspaceState) {
  const cache = workspaceState.get(FILE_CACHE_KEY);
  return cache && typeof cache === 'object' ? cache : {};
}

export function recordFileResult(cache, key, hash, findingCount) {
  return { ...cache, [key]: { hash, count: findingCount } };
}

export function fileCacheKey(relativePath, hash, rulesVersion) {
  return `${rulesVersion}|${hash}|${relativePath}`;
}

export function recordFileFindings(cache, key, findings) {
  return { ...cache, [key]: findings };
}
