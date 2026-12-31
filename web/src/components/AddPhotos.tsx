import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { useAccount } from '../data/useAccount';
import { signInUrl, type PhotoSpot } from '../lib/account';
import { localToday } from '../lib/outings';
import { captureTime, shrink } from '../lib/photos';
import { useUnsaved } from '../lib/unsaved';

/** Enough to keep the connection busy, without filling a phone's memory. */
const AT_ONCE = 2;

interface Pick {
  /** Made here, so that sending it again adds it once. */
  id: string;
  file: File;
  takenAt?: string;
  /** Why it didn't upload. */
  problem?: string;
}

interface Props {
  to: PhotoSpot;
  /** What they're of, for screen readers. */
  label: string;
  /** When the photos were probably taken, for ones that don't say. Without it, the person is asked. */
  date?: string;
}

/** Picks photos and uploads them one after another. The ones that fail can be tried again. */
export function AddPhotos({ to, label, date }: Readonly<Props>) {
  const { addPhoto } = useAccount();
  const { pathname, search } = useLocation();
  const [state, setState] = useState<'idle' | 'reading' | 'asking' | 'sending'>('idle');
  const [picks, setPicks] = useState<Pick[]>([]);
  const [asked, setAsked] = useState('');
  const [count, setCount] = useState({ done: 0, total: 0 });
  const [signedOut, setSignedOut] = useState(false);
  const left = useRef(false);
  useUnsaved(picks.length > 0);

  useEffect(() => {
    left.current = false;
    return () => void (left.current = true);
  }, []);

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const files = [...e.target.files!];
    // So that choosing the same ones again counts as a change.
    e.target.value = '';
    if (!files.length) return;
    setState('reading');
    const chosen: Pick[] = [];
    // One at a time, because each is read whole.
    for (const file of files) chosen.push({ id: crypto.randomUUID(), file, takenAt: captureTime(await file.arrayBuffer().catch(() => new ArrayBuffer(0))) ?? date });
    setPicks(chosen);
    if (chosen.every((p) => p.takenAt)) void send(chosen);
    else setState('asking');
  }

  async function send(list: Pick[]) {
    setState('sending');
    setSignedOut(false);
    setCount({ done: 0, total: list.length });
    setPicks(list);
    const queue = [...list];
    const failed: Pick[] = [];
    let expired = false;
    const work = async () => {
      for (let pick = queue.shift(); pick && !left.current; pick = queue.shift()) {
        // Without a sign-in, the rest would fail too.
        const problem = expired ? 'Not sent yet.' : await upload(pick);
        if (problem === SIGNED_OUT) expired = true;
        if (problem) failed.push({ ...pick, problem });
        else setCount((c) => ({ ...c, done: c.done + 1 }));
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    if (left.current) return;
    setSignedOut(expired);
    setPicks(failed);
    setState('idle');
  }

  async function upload({ id, file, takenAt }: Pick): Promise<string | undefined> {
    let copy: Blob;
    try {
      copy = await shrink(file);
    } catch {
      return "This browser can't open it.";
    }
    const result = await addPhoto(id, copy, { ...to, takenAt, name: file.name });
    if (result.status === 'saved') return undefined;
    return result.status === 'signed-out' ? SIGNED_OUT : 'message' in result ? result.message : "It didn't upload.";
  }

  const undated = picks.filter((p) => !p.takenAt).length;
  return (
    <div className="add-photos">
      {state === 'idle' && picks.length === 0 && (
        <label className="link-button">
          + Add photos<span className="visually-hidden"> {label}</span>
          <input type="file" accept="image/*" multiple className="visually-hidden" onChange={choose} />
        </label>
      )}
      <div role="status">
        {state === 'reading' && <p className="muted">Reading…</p>}
        {state === 'sending' && (
          <p className="muted">
            Adding photo {Math.min(count.done + 1, count.total)} of {count.total}. Keep this page open.
            <progress value={count.done} max={count.total} />
          </p>
        )}
        {state === 'idle' && count.done > 0 && <p className="muted">{count.done === 1 ? 'Photo added.' : `${count.done} photos added.`}</p>}
      </div>

      {state === 'asking' && (
        <form className="editor" onSubmit={(e) => { e.preventDefault(); void send(picks.map((p) => ({ ...p, takenAt: p.takenAt ?? (asked || undefined) }))); }}>
          <label>
            {undated === 1 && picks.length === 1 ? "This photo doesn't" : `${undated} of ${picks.length} photos ${undated === 1 ? "doesn't" : "don't"}`} say when it was taken. Do you know the date?
            <input type="date" value={asked} max={localToday()} onChange={(e) => setAsked(e.target.value)} />
          </label>
          <p className="editor__actions">
            <button type="submit" className="button">{asked ? 'Add photos' : 'Add without a date'}</button>
            <button type="button" className="link-button" onClick={() => { setPicks([]); setState('idle'); }}>Cancel</button>
          </p>
        </form>
      )}

      {state === 'idle' && picks.length > 0 && (
        <div className="editor__problem" role="alert">
          <p>{picks.length === 1 ? "1 photo wasn't added:" : `${picks.length} photos weren't added:`}</p>
          <ul>{picks.map((p) => <li key={p.id}>{p.file.name}: {p.problem}</li>)}</ul>
          {signedOut && <p><a href={signInUrl(pathname + search)} target="_blank" rel="noreferrer">Sign in again in a new tab</a>, then try again here.</p>}
          <p className="editor__actions">
            <button type="button" className="button" onClick={() => void send(picks)}>Try again</button>
            <button type="button" className="link-button" onClick={() => setPicks([])}>Leave {picks.length === 1 ? 'it' : 'them'} out</button>
          </p>
        </div>
      )}
    </div>
  );
}

const SIGNED_OUT = 'Your sign-in has expired.';
