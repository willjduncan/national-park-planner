import type { Photo } from '../data/content';

export function PhotoGrid({ title, photos }: Readonly<{ title: string; photos: Photo[] }>) {
  if (!photos.length) return null;
  return (
    <section className="gallery">
      <h2>{title}</h2>
      <div className="gallery__grid">
        {photos.map((img) => (
          <figure key={img.src}>
            <a href={img.srcSet ? img.src.replace(/-1024\.webp$/, '-1600.webp') : img.src} target="_blank" rel="noreferrer">
              <img src={img.src} srcSet={img.srcSet} sizes="(max-width: 860px) 100vw, 360px" alt={img.alt} loading="lazy" />
            </a>
            {(img.caption || img.credit) && (
              <figcaption>{img.caption}{img.credit && <small> · {img.credit}</small>}</figcaption>
            )}
          </figure>
        ))}
      </div>
    </section>
  );
}
