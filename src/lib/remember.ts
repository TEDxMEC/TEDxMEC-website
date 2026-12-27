const remembered = new Map<string, unknown>();

export function recall<T>(key: string, fallback: T) {
  return remembered.has(key) ? (remembered.get(key) as T) : fallback;
}

export function isRemembered(key: string) {
  return remembered.has(key);
}

export function remember<T>(key: string, value: T) {
  const previous = remembered.get(key) as T;
  if (
    remembered.has(key) &&
    JSON.stringify(previous) === JSON.stringify(value)
  ) {
    return previous;
  }
  remembered.set(key, value);
  return value;
}

export function forgetAll() {
  remembered.clear();
}
