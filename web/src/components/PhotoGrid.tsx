import { useState } from 'react';
import type { Photo } from '../data/content';
import { useAccount } from '../data/useAccount';
import { PhotoCredit } from './PhotoCredit';
import { PhotoEditor } from './PhotoEditor';
import { PhotoViewer } from './PhotoViewer';

interface Props {
  title: string;
  photos: Photo[];
  /** The first photo is already on the page as the banner: leave it out of the grid, but not the viewer. */
  firstIsBanner?: boolean;
}

export function PhotoGrid({ title, photos, firstIsBanner = false }: Readonly<Props>) {
  const { canEdit } = useAccount();
  /** Which photo is open, and where it was, because editing can reorder or remove it. */
  const [open, setOpen] = useState<{ src: string; index: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const show = (index: number) => setOpen({ src: photos[index].src, index });
  const found = open ? photos.findIndex((p) => p.src === open.src) : -1;
  // When it's gone, the next one takes its place.
  const index = open && found < 0 ? Math.min(open.index, photos.length - 1) : found;
  const current = photos[index];
  // The banner can't be opened by itself, so whoever can edit it gets it here too.
  const skipped = firstIsBanner && !(canEdit && photos[0]?.id) ? 1 : 0;
  const shown = photos.slice(skipped);
  if (!shown.length) return null;

  return (
    <section className="gallery">
      <h2>{title}</h2>
      <div className="gallery__grid">
        {shown.map((img, i) => (
          <figure key={img.src}>
            <button
              type="button"
              className="gallery__open"
              aria-label={`Open photo ${i + skipped + 1} of ${photos.length}: ${img.alt}`}
              onClick={() => show(i + skipped)}
            >
              <img src={img.src} srcSet={img.srcSet} sizes="(max-width: 860px) 100vw, 360px" alt="" loading="lazy" />
            </button>
            {(img.caption || img.credit) && (
              <figcaption>
                {img.caption}
                {img.credit && <small> · <PhotoCredit credit={img.credit} url={img.creditUrl} /></small>}
              </figcaption>
            )}
          </figure>
        ))}
      </div>
      {open && current && (
        <PhotoViewer photos={photos} index={index} onMove={show} onClose={() => setOpen(null)}>
          {/* Stays open from photo to photo, for sorting many. */}
          {canEdit && current.id && (editing ? <PhotoEditor key={current.id} id={current.id} /> : (
            <button type="button" className="link-button" onClick={() => setEditing(true)}>Edit photo</button>
          ))}
        </PhotoViewer>
      )}
    </section>
  );
}
