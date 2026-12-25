import { useSettings } from '../../../shared/hooks/useSettings.js';
import { fillTokens } from '../../../shared/lib/siteStore.js';

export default function AnnouncementBar() {
  const text = fillTokens(useSettings().site.announcement);
  if (!text) return null;
  return <div className="announce">{text}</div>;
}
