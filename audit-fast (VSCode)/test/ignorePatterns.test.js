import test from 'node:test';
import assert from 'node:assert/strict';
import { isIgnoredByMatchers, parseIgnorePatterns } from '../src/ui/ignorePatterns.js';

test('parseIgnorePatterns rejects overlong and wildcard-heavy patterns', () => {
  const overlong = 'a'.repeat(201);
  const starHeavy = '*a*a*a*a*a*a*a*b';
  const parsed = parseIgnorePatterns([overlong, starHeavy, '*.log', '# comment', ''].join('\n'));
  assert.equal(parsed.rejectedCount, 2);
  assert.equal(parsed.matchers.length, 1);
});

test('rejected glob patterns cannot cause regex backtracking', () => {
  const parsed = parseIgnorePatterns('*a*a*a*a*a*a*a*b');
  assert.equal(parsed.matchers.length, 0);
  assert.equal(parsed.rejectedCount, 1);
  const started = Date.now();
  const haystack = 'a'.repeat(5000) + 'b';
  for (const matcher of parsed.matchers) matcher.regex.test(haystack);
  assert.ok(Date.now() - started < 500);
});

test('safe patterns still match files and directories', () => {
  const { matchers, rejectedCount } = parseIgnorePatterns('*.log\nbuild/**\n!keep.log');
  assert.equal(rejectedCount, 0);
  assert.equal(isIgnoredByMatchers('debug.log', matchers), true);
  assert.equal(isIgnoredByMatchers('src/debug.log', matchers), true);
  assert.equal(isIgnoredByMatchers('build/output.js', matchers), true);
  assert.equal(isIgnoredByMatchers('src/app.js', matchers), false);
});
