/**
 * Asks the API for the current version of something the site has a saved copy of. Returns null when it's the same,
 * and when it can't be loaded, because the saved copy is still good to show.
 * @param comparable the same value for the same content, whatever order its parts are in
 */
export async function fetchNewer<T>(
  path: string,
  saved: T,
  isValid: (reply: T) => boolean,
  comparable: (content: T) => unknown,
  init?: RequestInit,
): Promise<T | null> {
  try {
    const res = await fetch(path, init);
    if (!res.ok) return null;
    const current = (await res.json()) as T;
    if (!isValid(current)) return null;
    return JSON.stringify(comparable(current)) === JSON.stringify(comparable(saved)) ? null : current;
  } catch {
    return null;
  }
}
