import { Link } from 'react-router-dom';
import Callout from '../../../shared/components/ui/Callout.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import { Keys } from '../keys/ShortcutGuide.jsx';
import Inline, { keyLabel } from './Inline.jsx';
import Checklist from './widgets/Checklist.jsx';
import Glossary from './widgets/Glossary.jsx';
import Practice from './widgets/Practice.jsx';
import ProfitCalc from './widgets/ProfitCalc.jsx';
import PromoCalc from './widgets/PromoCalc.jsx';

const WIDGETS = { checklist: Checklist, profit: ProfitCalc, promo: PromoCalc, practice: Practice };

// Renders an article's blocks. `compact` is the narrow version used inside the help drawer.
export default function ArticleBody({ blocks, onNavigate, compact }) {
  const nav = onNavigate;
  return (
    <div className={`wk-body${compact ? ' compact' : ''}`}>
      {blocks.map((block, index) => {
        if (block.h)
          return (
            <h2 key={index} id={block.id} className="wk-h">
              <a
                href={`#${block.id}`}
                className="wk-anchor"
                aria-label={`Link to ${block.h}`}
                onClick={(event) => {
                  if (compact) event.preventDefault();
                }}
              >
                #
              </a>
              {block.h}
            </h2>
          );
        if (block.p)
          return (
            <p key={index}>
              <Inline text={block.p} onNavigate={nav} />
            </p>
          );
        if (block.steps)
          return (
            <ol key={index} className="wk-steps">
              {block.steps.map((step, position) => (
                <li key={position}>
                  <Inline text={step} onNavigate={nav} />
                </li>
              ))}
            </ol>
          );
        if (block.list)
          return (
            <ul key={index} className="wk-list">
              {block.list.map((item, position) => (
                <li key={position}>
                  <Inline text={item} onNavigate={nav} />
                </li>
              ))}
            </ul>
          );
        if (block.tip)
          return (
            <Callout key={index} tone="tip" title="Tip">
              <Inline text={block.tip} onNavigate={nav} />
            </Callout>
          );
        if (block.warn)
          return (
            <Callout key={index} tone="warn" title="Careful">
              <Inline text={block.warn} onNavigate={nav} />
            </Callout>
          );
        if (block.note)
          return (
            <Callout key={index} tone="info">
              <Inline text={block.note} onNavigate={nav} />
            </Callout>
          );
        if (block.example)
          return (
            <div key={index} className="wk-example">
              <strong>{block.example.title}</strong>
              <p>
                <Inline text={block.example.text} onNavigate={nav} />
              </p>
            </div>
          );
        if (block.table)
          return (
            <div key={index} className="wk-table" role="region" tabIndex={0} aria-label="Table">
              <table>
                <thead>
                  <tr>
                    {block.table.head.map((item) => (
                      <th key={item}>{item}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.table.rows.map((row, position) => (
                    <tr key={position}>
                      {row.map((item, offset) => (
                        <td key={offset} data-label={block.table.head[offset]}>
                          <Inline text={item} onNavigate={nav} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        if (block.keys)
          return (
            <dl key={index} className="wk-keys">
              {block.keys.map(([words, text]) => (
                <div key={words.join() + text}>
                  <dt>
                    <Keys keys={words.map(keyLabel)} />
                  </dt>
                  <dd>
                    <Inline text={text} onNavigate={nav} />
                  </dd>
                </div>
              ))}
            </dl>
          );
        if (block.try)
          return (
            <p key={index}>
              <Link to={block.try.to} className="btn btn-soft btn-sm" onClick={nav}>
                {block.try.label} <Icon name="right" />
              </Link>
            </p>
          );
        if (block.faq)
          return block.faq.map(([query, value]) => (
            <details key={query} className="wk-faq">
              <summary>{query}</summary>
              <p>
                <Inline text={value} onNavigate={nav} />
              </p>
            </details>
          ));
        if (block.widget === 'glossary') return <Glossary key={index} terms={block.terms} />;
        if (block.widget) {
          const Widget = WIDGETS[block.widget];
          return Widget ? <Widget key={index} /> : null;
        }
        return null;
      })}
    </div>
  );
}
