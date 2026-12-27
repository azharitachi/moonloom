import { useState } from 'react';
import Button from '../../../shared/components/ui/Button.jsx';
import { formatPrice } from '../../../shared/lib/format.js';
import { hoursText } from '../../../shared/lib/appointments.js';

function Person({ person, word, onPick }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="bk-person" data-testid={`provider-${person.name}`}>
      {person.photo ? (
        <img className="bk-face" src={person.photo} alt="" />
      ) : (
        <span className="bk-face" aria-hidden="true">
          {person.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <div>
        <h3>{person.name}</h3>
        {person.title && <div className="muted">{person.title}</div>}
        {person.bio && <p className={`bk-bio${open ? ' open' : ''}`}>{person.bio}</p>}
        {person.bio && person.bio.length > 150 && (
          <button type="button" className="link-btn" onClick={() => setOpen(!open)}>
            {open ? 'Show less' : 'Read more'}
          </button>
        )}
        {person.specialities.length > 0 && (
          <div className="bk-tags">
            {person.specialities.map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
        )}
        <div className="bk-facts">
          {person.years !== null && <span>{person.years} years of experience</span>}
          {person.languages && <span>Speaks {person.languages}</span>}
        </div>
      </div>
      <div className="bk-person-foot">
        <span>
          <strong>{formatPrice(person.price)}</strong>
          <span className="muted"> · {hoursText(person.duration)}</span>
        </span>
        <Button onClick={() => onPick(person)} data-testid="choose-provider">
          Choose {person.name.split(' ')[0]}
        </Button>
      </div>
      <span hidden>{word}</span>
    </article>
  );
}

// Step 2: who with? Their profile is here so the choice is informed, and the price is the one for this person.
export default function ProviderStep({ people, word, onPick }) {
  return (
    <div className="stack" style={{ gap: 12 }} data-testid="step-provider">
      {people.map((person) => (
        <Person key={person.id} person={person} word={word} onPick={onPick} />
      ))}
    </div>
  );
}
