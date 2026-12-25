const MAX_SCOPE_PATH_LENGTH = 200;

export function scopeToPatterns(scopePath, folderNames) {
  const names = Array.isArray(folderNames) ? folderNames.filter((name) => typeof name === 'string' && name) : [];
  if (!names.length) return [];
  const normalized = typeof scopePath === 'string' ? scopePath.replaceAll('\\', '/') : '';
  if (!normalized.trim()) {
    return names.map((_, folderIndex) => ({ folderIndex, glob: '**/*' }));
  }
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) return [];
  const raw = normalized.replace(/^\/+|\/+$/g, '');
  if (!raw || raw.length > MAX_SCOPE_PATH_LENGTH) return [];
  const segments = raw.split('/').filter(Boolean);
  if (segments.includes('..') || !segments.length) return [];

  let folderIndex = -1;
  const nameMatch = names.findIndex((name) => name === segments[0]);
  if (nameMatch !== -1) {
    folderIndex = nameMatch;
    segments.shift();
  }
  const targets = folderIndex === -1 ? names.map((_, index) => index) : [folderIndex];
  const remainder = segments.join('/');
  if (!remainder) return targets.map((index) => ({ folderIndex: index, glob: '**/*' }));
  return targets.flatMap((index) => [
    { folderIndex: index, glob: `${remainder}/**` },
    { folderIndex: index, glob: remainder }
  ]);
}
