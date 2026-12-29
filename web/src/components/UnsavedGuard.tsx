import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';
import { hasUnsaved } from '../lib/unsaved';

/** Asks before a link drops unsaved changes. There can only be one: the router supports a single blocker. */
export function UnsavedGuard() {
  const blocker = useBlocker(hasUnsaved);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm('Leave without saving your changes?')) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
  return null;
}
