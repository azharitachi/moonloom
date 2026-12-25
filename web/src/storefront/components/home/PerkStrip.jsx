import { useSite } from '../../../shared/hooks/useSettings.js';
import { fillTokens } from '../../../shared/lib/siteStore.js';
import Icon from '../../../shared/components/ui/Icon.jsx';

export default function PerkStrip({ perks: override }) {
  const site = useSite();
  const perks = override || site.perks;
  if (!perks.length) return null;
  return (
    <div
      className="perks"
      style={{ gridTemplateColumns: `repeat(${Math.min(perks.length, 2)}, 1fr)` }}
    >
      {perks.map((perk) => (
        <div key={perk.title} className="perk">
          <Icon name={perk.icon} />
          <div>
            <strong>{fillTokens(perk.title)}</strong>
            <span className="muted">{fillTokens(perk.text)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
