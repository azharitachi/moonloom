import { useEffect, useState } from 'react';

const WIDE = '(min-width: 1000px)'; // wide enough to dock the cart beside the page
export function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const matchMedia = window.matchMedia(WIDE);
    const on = () => setWide(matchMedia.matches);
    matchMedia.addEventListener('change', on);
    return () => matchMedia.removeEventListener('change', on);
  }, []);
  return wide;
}
