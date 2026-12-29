import { useEffect, useRef, useState } from 'react';
import Segmented from '../../../shared/components/ui/Segmented.jsx';

const DEVICES = { phone: { w: 390, h: 700 }, desktop: { w: 1280, h: 800 } };
const PAGES = [
  { value: '/', label: 'Home' },
  { value: '/shop', label: 'Shop' },
];

// The real storefront in an iframe at true phone / desktop width, fed the unsaved draft.
export default function DevicePreview({
  cfg,
  pages = PAGES,
  reloadKey = 0,
  initialDevice = 'phone',
  follow = '',
}) {
  const [device, setDevice] = useState(initialDevice);
  const [page, setPage] = useState(pages[0].value);
  const [ready, setReady] = useState(false);
  const [boxW, setBoxW] = useState(0);
  const frame = useRef(null);
  const box = useRef(null);
  const { w: item, h: entry } = DEVICES[device];

  useEffect(() => {
    const onMsg = (error) => {
      if (
        error.origin === location.origin &&
        error.data?.type === 'moonloom-preview-ready' &&
        error.source === frame.current?.contentWindow
      )
        setReady(true);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  useEffect(() => {
    if (follow) setPage(follow); // show the page that is being edited
  }, [follow]);
  useEffect(() => {
    setReady(false);
  }, [page, reloadKey]);

  useEffect(() => {
    if (!ready) return undefined;
    const currentSetTimeout = setTimeout(
      () =>
        frame.current?.contentWindow?.postMessage(
          { type: 'moonloom-preview', site: cfg },
          location.origin,
        ),
      250,
    );
    return () => clearTimeout(currentSetTimeout);
  }, [cfg, ready]);

  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    setBoxW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const scale = boxW ? Math.min(1, boxW / item) : 1;
  return (
    <div className="dp">
      <div className="dp-bar">
        <Segmented
          value={device}
          onChange={setDevice}
          options={[
            { value: 'phone', label: 'Mobile' },
            { value: 'desktop', label: 'Desktop' },
          ]}
        />
        {pages.length > 1 && <Segmented value={page} onChange={setPage} options={pages} />}
      </div>
      <div className="dp-box" ref={box} style={{ height: entry * scale }}>
        <div
          className={`dp-frame dp-${device}`}
          style={{ width: item, height: entry, transform: `scale(${scale})` }}
        >
          <iframe
            ref={frame}
            key={`${page}-${reloadKey}`}
            title="Store preview"
            src={`${page}?preview=1`}
          />
        </div>
      </div>
    </div>
  );
}
