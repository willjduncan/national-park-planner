import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import type { SaveProblem as Problem, SaveResult } from '../lib/account';
import { moveTo, sameRanking, step, toggleTie, withParksOf, type Ranking } from '../lib/ranking';
import { useUnsaved } from '../lib/unsaved';
import { SaveProblem } from './SaveProblem';

interface Props {
  ranking: Ranking;
  nameOf: (place: string) => string;
  onSave: (before: Ranking, after: Ranking) => Promise<SaveResult<Ranking | null>>;
  onSaved: () => void;
  /** Where Cancel goes. */
  backTo: string;
}

/** Every row's height in pixels, also in index.css. With one height for all, where a park is dropped is simple division. */
const ROW = 56;
/** How close to the top or bottom of the window a dragged park scrolls it, in pixels. The header and the save bar cover part of it. */
const EDGE = 110;

interface Drag {
  place: string;
  from: number;
  to: number;
  /** How far the row has moved, in pixels. */
  by: number;
}

/** Puts parks in order by dragging, or with buttons. Nothing is saved until the end, so a slip does no harm. */
export function RankingEditor({ ranking, nameOf, onSave, onSaved, backTo }: Readonly<Props>) {
  // Kept from when editing started, even if newer data arrives meanwhile.
  const [before, setBefore] = useState(ranking);
  const [draft, setDraft] = useState(ranking);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<Problem<Ranking | null>>();
  /** What a button just did, for screen readers. */
  const [news, setNews] = useState('');
  const dirty = !sameRanking(before, draft);
  useUnsaved(dirty);

  const places = draft.flat();
  const { list, drag, handle } = useDrag(places, (place, index) => change(moveTo(draft, place, index), place));
  const rankIn = (order: Ranking, place: string) => order.findIndex((group) => group.includes(place)) + 1;

  function change(next: Ranking, place: string) {
    if (saving || sameRanking(next, draft)) return;
    setDraft(next);
    if (problem?.status === 'failed') setProblem(undefined);
    const tied = next[rankIn(next, place) - 1].filter((p) => p !== place).map(nameOf);
    setNews(`${nameOf(place)} is now number ${rankIn(next, place)}${tied.length ? `, tied with ${tied.join(' and ')}` : ''}.`);
  }

  function stepBy(place: string, by: -1 | 1) {
    const next = step(draft, place, by);
    change(next, place);
    // Keeps the button under the finger, to press it again.
    window.scrollBy(0, (next.flat().indexOf(place) - places.indexOf(place)) * ROW);
  }

  async function save() {
    setSaving(true);
    setProblem(undefined);
    const result = await onSave(before, draft);
    setSaving(false);
    if (result.status === 'saved') return onSaved();
    setProblem(result);
    if (result.status === 'conflict' && result.current) {
      // They have now seen the other version, so saving again replaces it.
      setBefore(result.current);
      setDraft(withParksOf(draft, result.current));
    }
  }

  return (
    <>
      <ol className="ranking" ref={list}>
        {places.map((place, i) => {
          const name = nameOf(place);
          const tied = i > 0 && rankIn(draft, place) === rankIn(draft, places[i - 1]);
          return (
            <li key={place} className={drag?.place === place ? 'is-dragged' : undefined} style={{ translate: `0 ${shift(drag, i)}px` }}>
              <span className="ranking__handle" aria-hidden="true" {...handle(place, i)}>⠿</span>
              <span className="ranking__number">{rankIn(draft, place)}</span>
              <span className="ranking__name">{name}</span>
              {/* Not disabled at the ends: that would drop the keyboard's focus. */}
              <button type="button" aria-label={`Move ${name} up`} aria-disabled={i === 0} onClick={() => stepBy(place, -1)}>↑</button>
              <button type="button" aria-label={`Move ${name} down`} aria-disabled={i === places.length - 1} onClick={() => stepBy(place, 1)}>↓</button>
              <button type="button" aria-label={`Tie ${name} with the park above`} aria-disabled={i === 0} aria-pressed={tied} onClick={() => change(toggleTie(draft, place), place)}>=</button>
            </li>
          );
        })}
      </ol>
      <p className="visually-hidden" aria-live="polite">{news}</p>

      <div className="ranking__save">
        <SaveProblem
          problem={problem}
          showCurrent={(current) => <blockquote>{current?.map((group, i) => `${i + 1}. ${group.map(nameOf).join(' and ')}`).join('\n')}</blockquote>}
        />
        <p className="editor__actions">
          <button type="button" className="button" disabled={saving || !dirty} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</button>
          <Link to={backTo}>Cancel</Link>
          <span className="muted">{dirty ? 'Not saved yet.' : 'No changes.'}</span>
        </p>
      </div>
    </>
  );
}

/** How far row `i` is from its place while another is dragged past it. */
function shift(drag: Drag | undefined, i: number): number {
  if (!drag) return 0;
  if (i === drag.from) return drag.by;
  if (i > drag.from && i <= drag.to) return -ROW;
  if (i < drag.from && i >= drag.to) return ROW;
  return 0;
}

/**
 * Dragging with a mouse, pen or finger. The rows only look moved until one is dropped: moving the
 * elements themselves would end the drag.
 */
function useDrag(places: string[], onDrop: (place: string, index: number) => void) {
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<Drag>();
  /** Where the pointer is, and where in the row it took hold. */
  const pointer = useRef({ y: 0, hold: 0 });
  const dragging = drag !== undefined;

  function follow() {
    const top = list.current!.getBoundingClientRect().top;
    setDrag((d) => {
      if (!d) return d;
      const y = Math.min(Math.max(pointer.current.y - pointer.current.hold - top, 0), (places.length - 1) * ROW);
      return { ...d, by: y - d.from * ROW, to: Math.round(y / ROW) };
    });
  }

  // Near the top or bottom of the window, keep scrolling, even while the pointer stays still.
  const latest = useRef(follow);
  useEffect(() => void (latest.current = follow));
  useEffect(() => {
    if (!dragging) return;
    let frame = requestAnimationFrame(function scroll() {
      const { y } = pointer.current;
      const past = y < EDGE ? y - EDGE : Math.max(0, y - (window.innerHeight - EDGE));
      if (past) {
        window.scrollBy(0, Math.max(-14, Math.min(14, past / 5)));
        latest.current();
      }
      frame = requestAnimationFrame(scroll);
    });
    return () => cancelAnimationFrame(frame);
  }, [dragging]);

  const handle = (place: string, i: number) => ({
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.button !== 0 || drag) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      pointer.current = { y: e.clientY, hold: e.clientY - list.current!.getBoundingClientRect().top - i * ROW };
      setDrag({ place, from: i, to: i, by: 0 });
    },
    onPointerMove(e: PointerEvent) {
      if (drag?.place !== place) return;
      pointer.current.y = e.clientY;
      follow();
    },
    onPointerUp() {
      if (drag?.place !== place) return;
      setDrag(undefined);
      onDrop(place, drag.to);
    },
    // Such as when a call comes in: put it back.
    onPointerCancel: () => setDrag(undefined),
  });

  return { list, drag, handle };
}
