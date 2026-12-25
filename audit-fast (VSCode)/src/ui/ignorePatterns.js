import path from 'node:path';

const MAX_IGNORE_PATTERN_LENGTH = 200;
const MAX_WILDCARDS_PER_SEGMENT = 2;
const GLOB_SENTINEL = String.fromCharCode(1);

export function globToRegExp(pattern) {
  const anchored = pattern.includes('/');
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, GLOB_SENTINEL)
    .replace(/\*/g, '[^/]*')
    .replaceAll(GLOB_SENTINEL, '.*')
    .replace(/\?/g, '[^/]');
  return new RegExp(anchored ? `^${escaped}$` : `(?:^|/)${escaped}$`);
}

function isSafePattern(pattern) {
  if (pattern.length > MAX_IGNORE_PATTERN_LENGTH) return false;
  return pattern
    .split('/')
    .every((segment) => (segment.match(/\*/g) ?? []).length <= MAX_WILDCARDS_PER_SEGMENT);
}

export function parseIgnorePatterns(text) {
  const matchers = [];
  let rejectedCount = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    let negate = false;
    let pattern = line;
    if (pattern.startsWith('!')) {
      negate = true;
      pattern = pattern.slice(1);
    }
    pattern = pattern.replace(/^\/+|\/+$/g, '');
    if (!pattern) continue;
    if (!isSafePattern(pattern)) {
      rejectedCount += 1;
      continue;
    }
    matchers.push({ negate, regex: globToRegExp(pattern) });
  }
  return { matchers, rejectedCount };
}

export function isIgnoredByMatchers(relativePath, matchers) {
  if (!matchers?.length) return false;
  const candidates = [];
  let current = relativePath;
  while (current && current !== '.') {
    candidates.push(current);
    const parent = path.posix.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  let ignored = false;
  for (const matcher of matchers) {
    if (candidates.some((candidate) => matcher.regex.test(candidate))) ignored = !matcher.negate;
  }
  return ignored;
}
