import {
  SEASONS,
  SEASON_IDS,
  activeSeason,
  suggestDates,
  today,
} from '../../../../../api/shared/lib/seasons.js';
import Field from '../../../shared/components/ui/Field.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Section from './Section.jsx';

// A campaign for a few days or weeks: its colours, announcement and banner words go on top of the shop between the two dates,
// then the shop goes back to normal by itself. The look saved below is never changed.
export default function SeasonSection({ cfg, set, fold }) {
  const season = cfg.seasonal;
  const chosen = SEASONS[season.id];
  const live = activeSeason(cfg);
  const choose = (id) => {
    const [from, to] = id ? suggestDates(id) : ['', ''];
    set(['seasonal'], { id, on: !!id, from, to });
  };
  return (
    <Section
      {...fold}
      title="Seasonal look"
      hint="Dress the shop for Ramadan, Eid, 14 August or Black Friday. It switches on and off by date."
    >
      <div>
        <span className="field-label">Campaign</span>
        <Select
          label="Campaign"
          value={season.id}
          onChange={choose}
          options={[
            { value: '', label: 'None' },
            ...SEASON_IDS.map((id) => ({ value: id, label: SEASONS[id].name })),
          ]}
        />
        {chosen && <p className="field-hint">{chosen.note}</p>}
      </div>
      {chosen && (
        <>
          <div className="row-2">
            <Field
              label="Starts"
              type="date"
              value={season.from}
              onChange={(event) => set(['seasonal', 'from'], event.target.value)}
            />
            <Field
              label="Ends"
              type="date"
              value={season.to}
              hint="The last day it shows."
              onChange={(event) => set(['seasonal', 'to'], event.target.value)}
            />
          </div>
          {(season.id === 'ramadan' || season.id === 'eid') && (
            <p className="field-hint">
              The Ramadan and Eid dates follow the moon. These are the expected days: check them
              against the announced dates.
            </p>
          )}
          <div className="asec-row">
            <span>
              <b>Turn on</b>
              <small>
                {live
                  ? 'Showing in your shop right now.'
                  : season.to && season.to < today()
                    ? 'These dates have passed, so it is not showing.'
                    : 'Shows automatically from the start date.'}
              </small>
            </span>
            <Switch
              label="Turn on"
              checked={season.on}
              onChange={(value) => set(['seasonal', 'on'], value)}
            />
          </div>
          <p className="field-hint">
            While it shows, the banner words and announcement are replaced by the campaign&apos;s,
            and the main and accent colours change. Your banner picture and everything else stay.
          </p>
        </>
      )}
    </Section>
  );
}
