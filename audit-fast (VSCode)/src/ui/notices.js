export function scopeNotice(path) {
  if (typeof path !== 'string' || !path.trim()) return undefined;
  return 'path scope is not supported in 0.2.0; scanned whole workspace';
}
