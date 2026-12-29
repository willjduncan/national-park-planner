import { useEffect } from 'react';

/** Forms on the page with changes that aren't saved. */
const unsaved = new Set<symbol>();

export const hasUnsaved = () => unsaved.size > 0;

/** Warns before the page is left, for as long as `dirty` is true. <UnsavedGuard /> covers links within the site. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const form = Symbol();
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    unsaved.add(form);
    window.addEventListener('beforeunload', warn);
    return () => {
      unsaved.delete(form);
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);
}
