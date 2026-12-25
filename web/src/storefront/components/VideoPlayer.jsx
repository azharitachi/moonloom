import { videoSource } from '../../../../api/shared/lib/video.js';

// A promotional video played inside the page.
// background: a silent looping picture behind words (no controls); otherwise the shopper plays it with controls.
// An uploaded file uses the browser's own player; a YouTube or Vimeo link is shown in a frame, so it costs the store no bandwidth.
export default function VideoPlayer({ url, background = false, poster = '', title = 'Video' }) {
  const source = videoSource(url, { background });
  if (!source) return null;
  if (source.kind === 'embed')
    return (
      <iframe
        className={background ? 'video-frame video-bg' : 'video-frame'}
        src={source.src}
        title={title}
        loading="lazy"
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen={!background}
        tabIndex={background ? -1 : undefined}
        aria-hidden={background || undefined}
      />
    );
  return background ? (
    <video
      className="video-bg"
      src={source.src}
      poster={poster || undefined}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden="true"
    />
  ) : (
    // eslint-disable-next-line jsx-a11y/media-has-caption -- the store's own clip: there is no caption file to attach
    <video
      className="video-file"
      src={source.src}
      poster={poster || undefined}
      controls
      playsInline
      preload="metadata"
      aria-label={title}
    />
  );
}
