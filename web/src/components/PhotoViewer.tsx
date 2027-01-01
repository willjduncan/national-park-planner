import { useEffect, useRef, type KeyboardEvent, type ReactNode, type TouchEvent } from 'react';
import type { Photo } from '../data/content';
import { PhotoCredit } from './PhotoCredit';

const SWIPE_PX = 50;

interface Props {
  photos: Photo[];
  index: number;
  onMove: (index: number) => void;
  onClose: () => void;
  /** Shown below the caption. */
  children?: ReactNode;
}



/** Full-screen photos over the page. The dialog element handles Escape, focus and screen readers. */
export function PhotoViewer({ photos, index, onMove, onClose, children }: Readonly<Props>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const photo = photos[index];
  const many = photos.length > 1;

  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);

  // What had the focus may have gone with the last photo, and the arrow keys only work from inside.
  useEffect(() => {
    if (!dialog.current!.contains(document.activeElement)) dialog.current!.focus();
  }, [photo.src]);

  // Closing through the dialog returns focus to the photo that was clicked, then calls onClose.
  const close = () => dialog.current!.close();
  const move = (by: number) => many && onMove((index + by + photos.length) % photos.length);

  const onKeyDown = (e: KeyboardEvent) => {
    // In a list, the arrows change the choice.
    if ((e.target as Element).closest('select')) return;
    if (e.key === 'ArrowLeft') move(-1);
    if (e.key === 'ArrowRight') move(1);
  };

  const onTouchStart = (e: TouchEvent) => {
    // Two fingers means zooming, not swiping.
    touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    if (!touch.current) return;
    const dx = e.changedTouches[0].clientX - touch.current.x;
    const dy = e.changedTouches[0].clientY - touch.current.y;
    touch.current = null;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? -1 : 1);
  };

  return (
    <dialog
      ref={dialog}
      className="viewer"
      tabIndex={-1}
      aria-label="Photo viewer"
      onClose={onClose}
      onKeyDown={onKeyDown}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      // Anywhere that isn't the photo, its caption or a button closes it.
      onClick={(e) => {
        if (!(e.target as Element).closest('img, button, .viewer__caption, .viewer__edit')) close();
      }}
    >
      <img key={photo.src} src={photo.src} srcSet={photo.srcSet} sizes="100vw" alt={photo.alt} />
      <div className="viewer__caption">
        {photo.caption && <span>{photo.caption}</span>}
        {photo.credit && <small>Photo: <PhotoCredit credit={photo.credit} url={photo.creditUrl} /></small>}
        {many && <small aria-live="polite">{index + 1} of {photos.length}</small>}
      </div>
      {children}
      <button type="button" className="viewer__button viewer__close" aria-label="Close" onClick={close}>✕</button>
      {many && (
        <>
          <button type="button" className="viewer__button viewer__prev" aria-label="Previous photo" onClick={() => move(-1)}>‹</button>
          <button type="button" className="viewer__button viewer__next" aria-label="Next photo" onClick={() => move(1)}>›</button>
        </>
      )}
    </dialog>
  );
}
