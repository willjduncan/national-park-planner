import { useState } from 'react';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import type { Covered, PhotoSpot, SaveResult } from '../lib/account';
import { whenDone } from '../lib/outings';
import { SaveProblem } from './SaveProblem';

const keyOf = ({ place, outing }: PhotoSpot) => `${place}|${outing ?? ''}`;

/** Makes one of my photos a cover, moves it, or deletes it. */
export function PhotoEditor({ id }: Readonly<{ id: string }>) {
  const { getListed, getPlace, profile } = useData();
  const { saveCover, savePhoto } = useAccount();
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | 'signed-out'>();

  const photo = profile.photos.find((p) => p.id === id);
  if (!photo?.place) return null;
  const spot: PhotoSpot = { place: photo.place, ...(photo.outing && { outing: photo.outing }) };
  const outing = profile.outings.find((o) => o.id === photo.outing);
  const nameOf = (excursion: string) => getListed(excursion)?.name ?? excursion;

  async function save(send: () => Promise<SaveResult<unknown>>) {
    if (saving) return;
    setSaving(true);
    setProblem(undefined);
    const result = await send();
    setSaving(false);
    if (result.status === 'signed-out') setProblem('signed-out');
    if (result.status === 'conflict') setProblem('This was changed somewhere else. Reload the page to see it.');
    if (result.status === 'failed') setProblem(result.message);
  }

  const cover = (name: string, of: Covered, current: string | undefined) => (
    <label>
      <input
        type="checkbox"
        checked={current === id}
        onChange={(e) => void save(() => saveCover(of, { photo: current }, { photo: e.target.checked ? id : undefined }))}
      />{' '}
      Cover of {name}
    </label>
  );

  // Its own park first. A photo can also be from an outing that began in another park, which has to be on the list too.
  const groups = profile.visits
    .map(({ place }) => ({ place, name: getPlace(place)?.name ?? place }))
    .sort((a, b) => Number(b.place === spot.place) - Number(a.place === spot.place) || a.name.localeCompare(b.name))
    .map((park) => ({
      ...park,
      outings: profile.outings
        .filter((o) => o.excursion.split('--')[0] === park.place || (park.place === spot.place && o.id === spot.outing))
        .map((o) => ({ key: keyOf({ place: park.place, outing: o.id }), name: `${nameOf(o.excursion)}, ${whenDone(o)}` }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }));

  function move(key: string) {
    const [place, to] = key.split('|');
    void save(() => savePhoto(id, spot, { place, ...(to && { outing: to }) }));
  }

  return (
    <div className="viewer__edit">
      {/* Not disabled while saving: that would drop the keyboard's focus, and the arrow keys with it. */}
      <div className="viewer__fields" aria-busy={saving}>
        {cover(getPlace(spot.place)?.name ?? spot.place, { visit: spot.place }, profile.visits.find((v) => v.place === spot.place)?.coverPhotoId)}
        {outing && cover(nameOf(outing.excursion), { outing: outing.id }, outing.coverPhotoId)}
        <label>
          From{' '}
          <select value={keyOf(spot)} onChange={(e) => move(e.target.value)}>
            {groups.map((g) => (
              <optgroup key={g.place} label={g.name}>
                <option value={keyOf({ place: g.place })}>Just the park: {g.name}</option>
                {g.outings.map((o) => <option key={o.key} value={o.key}>{o.name}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <button type="button" className="link-button" onClick={() => window.confirm('Delete this photo from the site? The original on your phone stays.') && void save(() => savePhoto(id, spot, null))}>
          Delete
        </button>
      </div>
      <SaveProblem
        problem={problem === undefined ? undefined : problem === 'signed-out' ? { status: 'signed-out' } : { status: 'failed', message: problem }}
        showCurrent={() => null}
      />
    </div>
  );
}
