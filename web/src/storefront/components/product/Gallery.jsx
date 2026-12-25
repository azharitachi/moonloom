import { useRef, useState } from 'react';
import { useSite } from '../../../shared/hooks/useSettings.js';
import Icon from '../../../shared/components/ui/Icon.jsx';
import ImageViewer from './ImageViewer.jsx';

// Swipeable on phones (scroll-snap), thumbnails and arrows on desktop. A click opens the photo large.
export default function Gallery({ images, name }) {
  const site = useSite();
  const track = useRef(null);
  const [index, setIndex] = useState(0);
  const [viewing, setViewing] = useState(false);

  if (!images.length)
    return (
      <div className="gallery-track">
        <span className="img-fallback">{site.brand.mark}</span>
      </div>
    );

  const onScroll = () => setIndex(Math.round(track.current.scrollLeft / track.current.clientWidth));
  const go = (page) =>
    track.current.scrollTo({ left: page * track.current.clientWidth, behavior: 'smooth' });

  return (
    <div className="gallery">
      <div className="gallery-frame">
        <div className="gallery-track" ref={track} onScroll={onScroll}>
          {images.map((src, position) => (
            <img
              key={src}
              src={src}
              alt={`${name} photo ${position + 1}`}
              loading={position ? 'lazy' : 'eager'}
              onClick={() => setViewing(true)}
            />
          ))}
        </div>
        {images.length > 1 && (
          <>
            <span className="gallery-count">
              {index + 1} / {images.length}
            </span>
            <button
              type="button"
              className="gallery-arrow prev hide-mobile"
              onClick={() => go(Math.max(0, index - 1))}
              disabled={index === 0}
              aria-label="Previous photo"
            >
              <Icon name="left" />
            </button>
            <button
              type="button"
              className="gallery-arrow next hide-mobile"
              onClick={() => go(Math.min(images.length - 1, index + 1))}
              disabled={index === images.length - 1}
              aria-label="Next photo"
            >
              <Icon name="right" />
            </button>
          </>
        )}
      </div>
      {images.length > 1 && (
        <div className="gallery-dots hide-desktop">
          {images.map((src, position) => (
            <span key={src} className={position === index ? 'on' : ''} />
          ))}
        </div>
      )}
      {images.length > 1 && (
        <div className="gallery-thumbs hide-mobile">
          {images.map((src, position) => (
            <button
              key={src}
              className={position === index ? 'on' : ''}
              onClick={() => go(position)}
              aria-label={`Show photo ${position + 1}`}
            >
              <img src={src} alt="" />
            </button>
          ))}
        </div>
      )}
      {viewing && (
        <ImageViewer images={images} name={name} start={index} onClose={() => setViewing(false)} />
      )}
    </div>
  );
}
