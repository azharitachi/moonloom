// The videos a store can show: a file uploaded to the store (MP4, WebM or MOV under /api/media/), or a YouTube or Vimeo link.
// Shared by the server (what may be saved) and the pages (how to play it).
const FILE = /^\/api\/media\/[\w-]+\.(?:mp4|webm|mov)$/i;
const YOUTUBE =
  /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})(?:[?&#].*)?$/i;
const VIMEO = /^https:\/\/(?:www\.)?vimeo\.com\/(?:video\/)?(\d{6,12})(?:[/?#].*)?$/i;

// background: a silent looping picture behind words (no controls), otherwise a video the shopper plays.
// Returns { kind: 'file', src } or { kind: 'embed', src } (a player page to show in a frame), or null when it is not a video we can play.
export function videoSource(value, { background = false } = {}) {
  const text = String(value || '').trim();
  if (FILE.test(text)) return { kind: 'file', src: text };
  const youtube = YOUTUBE.exec(text)?.[1];
  if (youtube) {
    const common = 'rel=0&playsinline=1&modestbranding=1';
    const quiet = `autoplay=1&mute=1&controls=0&loop=1&playlist=${youtube}`;
    return {
      kind: 'embed',
      src: `https://www.youtube-nocookie.com/embed/${youtube}?${common}${background ? `&${quiet}` : ''}`,
    };
  }
  const vimeo = VIMEO.exec(text)?.[1];
  if (vimeo)
    return {
      kind: 'embed',
      src: `https://player.vimeo.com/video/${vimeo}${background ? '?background=1' : ''}`,
    };
  return null;
}

// What may be saved: the same text when it is a video we can play, otherwise nothing.
export const cleanVideo = (value) => (videoSource(value) ? String(value).trim() : '');

export const VIDEO_HELP = 'Use an MP4, WebM or MOV file you uploaded, or a YouTube or Vimeo link';
