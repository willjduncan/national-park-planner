import { useState } from 'react';
import type { Photo } from '../data/content';
import { PhotoCredit } from './PhotoCredit';
import { PhotoViewer } from './PhotoViewer';

interface Props {
  title: string;
  photos: Photo[];
  /** The first photo is already on the page as the banner: leave it out of the grid, but not the viewer. */
  firstIsBanner?: boolean;
}

export function PhotoGrid({ title, photos, firstIsBanner = false }: Readonly<Props>) {
  const [open, setOpen] = useState<number | null>(null);
  const skipped = firstIsBanner ? 1 : 0;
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
              onClick={() => setOpen(i + skipped)}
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
      {open !== null && photos[open] && <PhotoViewer photos={photos} index={open} onMove={setOpen} onClose={() => setOpen(null)} />}
    </section>
  );
}
