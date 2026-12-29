import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { signInUrl, type SaveProblem as Problem } from '../lib/account';

interface Props<T> {
  problem: Problem<T> | undefined;
  /** Shows the version that was saved somewhere else. */
  showCurrent: (current: T) => ReactNode;
}

/** Why an edit wasn't saved, and what to do about it. */
export function SaveProblem<T>({ problem, showCurrent }: Readonly<Props<T>>) {
  const { pathname, search } = useLocation();
  return (
    <div role="alert">
      {problem?.status === 'failed' && <p className="editor__problem">{problem.message}</p>}
      {problem?.status === 'signed-out' && (
        <p className="editor__problem">
          Your sign-in has expired. <a href={signInUrl(pathname + search)} target="_blank" rel="noreferrer">Sign in again in a new tab</a>, then save here.
        </p>
      )}
      {problem?.status === 'conflict' && (
        <div className="editor__problem">
          <p>This was changed somewhere else. It now says:</p>
          {showCurrent(problem.current)}
          <p>Saving again replaces that with your version.</p>
        </div>
      )}
    </div>
  );
}
