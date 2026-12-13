// Ids that stay stable across devices: prefix + time + random (no counter shared between devices).
export function newId(prefix) {
  const r = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${r}`;
}
