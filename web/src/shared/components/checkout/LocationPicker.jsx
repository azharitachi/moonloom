import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import leaflet from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Icon from '../ui/Icon.jsx';
import Button from '../ui/Button.jsx';
import { useDebounce } from '../../hooks/useDebounce.js';

const dot = leaflet.divIcon({ className: 'pin-dot', iconSize: [22, 22], iconAnchor: [11, 11] });
const branchDot = leaflet.divIcon({
  className: 'pin-dot pin-branch',
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

// The map itself: tap or drag to put the pin. `marks` are branches (with a coverage circle when they have a delivery radius);
// `radiusKm` draws the circle around the pin (admin: the branch being edited).
function MapView({
  lat,
  lng,
  onChange,
  marks = [],
  radiusKm = 0,
  height = 260,
  center = [30.3753, 69.3451],
  zoom = 5,
  fit = false,
}) {
  const el = useRef(null);
  const map = useRef(null);
  const pin = useRef(null);
  const change = useRef(onChange);
  change.current = onChange;
  const wide = useRef(false);
  wide.current = hasCircles(marks, radiusKm);

  useEffect(() => {
    const setView = leaflet
      .map(el.current, { zoomControl: true, attributionControl: true })
      .setView(lat != null ? [lat, lng] : center, lat != null ? 15 : zoom);
    leaflet
      .tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap',
      })
      .addTo(setView);
    setView.on('click', (event) =>
      change.current?.(+event.latlng.lat.toFixed(6), +event.latlng.lng.toFixed(6)),
    );
    map.current = setView;
    setTimeout(() => setView.invalidateSize(), 50);
    return () => {
      setView.remove();
      map.current = null;
      pin.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const { current } = map;
    if (!current) return;
    if (lat == null || lng == null) {
      pin.current?.remove();
      pin.current = null;
      return;
    }
    if (!pin.current) {
      pin.current = leaflet.marker([lat, lng], { icon: dot, draggable: true }).addTo(current);
      pin.current.on('dragend', () => {
        const latLng = pin.current.getLatLng();
        change.current?.(+latLng.lat.toFixed(6), +latLng.lng.toFixed(6));
      });
    } else pin.current.setLatLng([lat, lng]);
    // with coverage circles on the map, keep the zoom wide enough to see them
    current.setView([lat, lng], wide.current ? current.getZoom() : Math.max(current.getZoom(), 15));
  }, [lat, lng]);

  useEffect(() => {
    const { current } = map;
    if (!current) return undefined;
    const layers = marks
      .filter((mark) => mark.lat != null)
      .map((mark) =>
        leaflet
          .marker([mark.lat, mark.lng], { icon: branchDot, interactive: true, title: mark.name })
          .addTo(current)
          .bindTooltip(mark.name),
      );
    return () => layers.forEach((layer) => layer.remove());
  }, [JSON.stringify(marks.map((mark) => [mark.lat, mark.lng, mark.name]))]); // eslint-disable-line react-hooks/exhaustive-deps

  // coverage circles: each branch's delivery radius, and the radius around the pin being edited
  const circleKey = JSON.stringify([
    marks.map((mark) => [mark.lat, mark.lng, mark.radius_km, mark.delivers]),
    lat,
    lng,
    radiusKm,
  ]);
  useEffect(() => {
    const { current } = map;
    if (!current) return undefined;
    const style = { weight: 2, fillOpacity: 0.1, interactive: false };
    const layers = marks
      .filter((mark) => mark.lat != null && mark.delivers !== false && Number(mark.radius_km) > 0)
      .map((mark) =>
        leaflet
          .circle([mark.lat, mark.lng], {
            ...style,
            radius: Number(mark.radius_km) * 1000,
            color: '#0f766e',
            fillColor: '#0f766e',
          })
          .addTo(current),
      );
    if (Number(radiusKm) > 0 && lat != null && lng != null)
      layers.push(
        leaflet
          .circle([lat, lng], {
            ...style,
            radius: Number(radiusKm) * 1000,
            color: '#0f766e',
            fillColor: '#0f766e',
            dashArray: '6 6',
          })
          .addTo(current),
      );
    return () => layers.forEach((layer) => layer.remove());
  }, [circleKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // show every branch with its coverage (and the pin) at once; runs when the branches or the radius change, not on every tap
  const fitKey = JSON.stringify([
    marks.map((mark) => [mark.lat, mark.lng, mark.radius_km, mark.delivers]),
    radiusKm,
  ]);
  useEffect(() => {
    const { current } = map;
    if (!current || !fit) return;
    const bounds = leaflet.latLngBounds([]);
    for (const mark of marks) {
      if (mark.lat == null) continue;
      const reach = Number(mark.delivers !== false && mark.radius_km) || 0;
      if (reach > 0) bounds.extend(leaflet.latLng(mark.lat, mark.lng).toBounds(reach * 2000));
      else bounds.extend([mark.lat, mark.lng]);
    }
    if (lat != null) {
      const reach = Number(radiusKm) || 0;
      if (reach > 0) bounds.extend(leaflet.latLng(lat, lng).toBounds(reach * 2000));
      else bounds.extend([lat, lng]);
    }
    if (bounds.isValid()) current.fitBounds(bounds, { padding: [24, 24], maxZoom: 15 });
  }, [fitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={el}
      className="locmap"
      style={{ height }}
      role="application"
      aria-label="Map. Tap to place the pin."
    />
  );
}

// Search an area, street or landmark by name (OpenStreetMap's Nominatim); picking a result moves the pin there.
function PlaceSearch({ onPick }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState(null);
  const [state, setState] = useState('idle');
  const text = useDebounce(query.trim(), 450);
  useEffect(() => {
    if (text.length < 3) {
      setFound(null);
      setState('idle');
      return undefined;
    }
    let live = true;
    const controller = new AbortController();
    setState('busy');
    fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=en&q=${encodeURIComponent(text)}`,
      { signal: controller.signal },
    )
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('search'))))
      .then((rows) => {
        if (!live) return;
        setFound(rows);
        setState('done');
      })
      .catch(() => {
        if (live) setState('error');
      });
    return () => {
      live = false;
      controller.abort();
    };
  }, [text]);
  const choose = (row) => {
    onPick(+Number(row.lat).toFixed(6), +Number(row.lon).toFixed(6));
    setQuery('');
    setFound(null);
    setState('idle');
  };
  return (
    <div className="locsearch">
      <input
        className="input"
        type="search"
        placeholder="Search an area or address, e.g. Gulberg, Lahore"
        aria-label="Search for a place"
        data-testid="map-search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            if (found?.length) choose(found[0]);
          }
        }}
      />
      {state === 'busy' && <p className="muted locsearch-note">Searching…</p>}
      {state === 'error' && (
        <p className="muted locsearch-note">
          Search is not available right now. Tap the map instead.
        </p>
      )}
      {state === 'done' && found?.length === 0 && (
        <p className="muted locsearch-note">Nothing found. Try the area and the city.</p>
      )}
      {found?.length > 0 && (
        <ul className="locsearch-list" data-testid="map-search-results">
          {found.map((row) => (
            <li key={row.place_id}>
              <button type="button" onClick={() => choose(row)}>
                {row.display_name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const hasCircles = (marks, radiusKm) =>
  Number(radiusKm) > 0 ||
  marks.some((mark) => mark.delivers !== false && Number(mark.radius_km) > 0);

// Small map with an "Expand" button that opens the same map full screen, so the pin can be placed precisely.
export default function LocationPicker(props) {
  const [big, setBig] = useState(false);
  const { marks = [], radiusKm = 0, lat, height = 260, onChange: onPlace } = props;
  const overlay = useRef(null);

  useEffect(() => {
    if (!big) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    overlay.current?.focus();
    return () => {
      document.body.style.overflow = previous;
    };
  }, [big]);

  const legend = hasCircles(marks, radiusKm) && (
    <p className="locmap-legend muted">
      {marks.some((mark) => mark.lat != null) && (
        <span>
          <i className="dot teal" /> Branch
        </span>
      )}
      <span>
        <i className="ring" /> Area it delivers to
      </span>
      {marks.some((mark) => mark.delivers !== false && !Number(mark.radius_km)) && (
        <span>A branch with no circle delivers anywhere</span>
      )}
    </p>
  );

  if (big)
    return (
      <>
        <div className="locmap-placeholder" style={{ height }}>
          <Button type="button" variant="soft" onClick={() => setBig(false)}>
            Back to the small map
          </Button>
        </div>
        {createPortal(
          <div
            ref={overlay}
            className="locmap-full"
            role="dialog"
            aria-modal="true"
            aria-label="Choose a place on the map"
            tabIndex={-1}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                setBig(false);
              }
            }}
          >
            <div className="locmap-full-head">
              <b>
                {lat != null
                  ? 'Pin placed. Drag it or tap elsewhere to move it.'
                  : 'Tap the map to place the pin'}
              </b>
              <Button type="button" data-testid="map-done" onClick={() => setBig(false)}>
                Done
              </Button>
            </div>
            <div className="locmap-full-search">
              <PlaceSearch onPick={onPlace} />
            </div>
            <div className="locmap-full-body">
              <MapView {...props} height="100%" fit />
            </div>
            {legend}
          </div>,
          document.body,
        )}
      </>
    );

  return (
    <div className="locmap-wrap">
      <PlaceSearch onPick={onPlace} />
      <MapView {...props} fit />
      <button
        type="button"
        className="locmap-expand"
        data-testid="map-expand"
        aria-label="Expand the map"
        onClick={() => setBig(true)}
      >
        <Icon name="expand" /> Expand
      </button>
      {legend}
    </div>
  );
}
