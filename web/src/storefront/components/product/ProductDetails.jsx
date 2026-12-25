import { formatPrice } from '../../../shared/lib/format.js';
import { descriptionBlocks } from '../../../shared/lib/description.js';
import Icon from '../../../shared/components/ui/Icon.jsx';

function Section({ title, defaultOpen, children }) {
  return (
    <details className="acc" open={defaultOpen}>
      <summary>
        {title}
        <Icon name="down" />
      </summary>
      <div className="acc-body">{children}</div>
    </details>
  );
}

function Formatted({ text }) {
  return descriptionBlocks(text).map((block, position) =>
    block.list ? (
      <ul key={position} className="desc-list">
        {block.list.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    ) : (
      <p key={position}>{block.text}</p>
    ),
  );
}

// Description, admin-defined attributes (brand, material …) and delivery info as accordions.
export default function ProductDetails({ product, freeOver }) {
  return (
    <div className="accs">
      {product.description && (
        <Section title="Description" defaultOpen>
          <Formatted text={product.description} />
        </Section>
      )}
      {product.attributes.length > 0 && (
        <Section title="Details">
          <dl className="specs">
            {product.attributes.map((attribute) => (
              <div key={attribute.label}>
                <dt>{attribute.label}</dt>
                <dd>{attribute.values.join(', ')}</dd>
              </div>
            ))}
            <div>
              <dt>Category</dt>
              <dd>{product.category_name}</dd>
            </div>
          </dl>
        </Section>
      )}
      <Section title="Delivery & payment">
        <p>
          <Icon name="cash" style={{ verticalAlign: 'middle' }} /> Cash on delivery available.
        </p>
        {freeOver > 0 && (
          <p>
            <Icon name="truck" style={{ verticalAlign: 'middle' }} /> Free delivery on orders over{' '}
            {formatPrice(freeOver)}.
          </p>
        )}
      </Section>
    </div>
  );
}
