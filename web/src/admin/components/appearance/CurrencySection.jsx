import Field from '../../../shared/components/ui/Field.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Section from './Section.jsx';

export default function CurrencySection({ cfg, set, fold }) {
  const { currency } = cfg;
  return (
    <Section {...fold} title="Currency">
      <div className="row-2">
        <Field
          label="Symbol"
          hint="The currency sign printed before every price."
          example="Rs."
          value={currency.symbol}
          maxLength={6}
          placeholder="Rs., $, AED"
          onChange={(event) => set(['currency', 'symbol'], event.target.value)}
        />
        <Field
          label="Number format"
          maxLength={8}
          value={currency.locale}
          placeholder="en-PK"
          onChange={(event) => set(['currency', 'locale'], event.target.value)}
          hint="e.g. en-US → 1,299.00 style grouping, de-DE → 1.299"
        />
      </div>
      <div>
        <span className="field-label">Symbol position</span>
        <Segmented
          value={currency.position}
          onChange={(value) => set(['currency', 'position'], value)}
          options={[
            { value: 'before', label: 'Before: Rs. 500' },
            { value: 'after', label: 'After: 500 Rs.' },
          ]}
        />
      </div>
    </Section>
  );
}
