import { createHash } from 'node:crypto';

export const FILE_CACHE_KEY = 'auditFast.fileCache';
export const MAX_CACHE_ENTRIES = 500;

export function hashText(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function readFileCache(workspaceState) {
  const cache = workspaceState.get(FILE_CACHE_KEY);
  return cache && typeof cache === 'object' && !Array.isArray(cache) ? cache : {};
}

export function getCachedFindings(cache, relativePath, contentHash, rulesVersion) {
  const entry = cache?.[relativePath];
  if (!entry || entry.complete !== true) return undefined;
  if (entry.rulesVersion !== rulesVersion || entry.contentHash !== contentHash) return undefined;
  return Array.isArray(entry.findings) ? entry.findings : undefined;
}

export function recordFileFindings(cache, relativePath, { contentHash, rulesVersion, complete, findings }) {
  const next = { ...cache };
  if (!(relativePath in next) && Object.keys(next).length >= MAX_CACHE_ENTRIES) {
    delete next[Object.keys(next)[0]];
  }
  next[relativePath] = {
    contentHash,
    rulesVersion,
    complete: complete === true,
    findings: Array.isArray(findings) ? findings : []
  };
  return next;
}
