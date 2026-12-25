export function parseToolInput(input) {
  const source = input && typeof input === 'object' ? input : {};
  const mode = source.mode === 'full' ? 'full' : 'summary';
  const path = typeof source.path === 'string' && source.path.trim() ? source.path.slice(0, 200) : undefined;
  const numeric = Number(source.maxFindings);
  const maxFindings = Number.isFinite(numeric) ? Math.min(100, Math.max(1, Math.floor(numeric))) : 20;
  return { mode, path, maxFindings };
}
