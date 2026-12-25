import Icon from '../../../shared/components/ui/Icon.jsx';

const SHEETS = [
  ['Store', 'Name, colours, template, shipping, contact'],
  ['HomeRows', 'What the home page shows'],
  ['Categories', 'Product categories'],
  ['Filters', 'Filters shoppers use (max 10)'],
  ['Products', 'Products, purchase price + one column per filter'],
  ['Variants', 'Sizes / colours, stock, own price and purchase price'],
  [
    'Branches',
    'Your physical stores (needs the Branches extra). Add stock:<Branch> columns to Products and Variants',
  ],
  ['Cashiers', 'Till logins, one branch each (needs the Till extra)'],
  ['BranchStaff', 'Branch staff logins (needs the Branches extra)'],
  ['Pharmacists', 'Pharmacist logins (needs the Prescriptions extra)'],
  ['Promotions', 'Product, variant, bundle and order promotions'],
  ['Coupons', 'Coupon codes with a percent or amount off the order'],
];

function Card({ href, title, text, tag, primary }) {
  return (
    <a className={`tpl-card ${primary ? 'primary' : ''}`} href={href} download>
      <span className="tpl-icon">
        <Icon name="download" />
      </span>
      <span className="tpl-body">
        <b>{title}</b>
        <span>{text}</span>
      </span>
      <span className="tpl-tag">{tag}</span>
    </a>
  );
}

export default function TemplateCards() {
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="tpl-grid">
        <Card
          primary
          href="/sample-store.xlsx"
          title="Sample store"
          text="Voltix electronics: 24 products, 61 variants, filters and look. Import it to see everything working."
          tag=".xlsx"
        />
        <Card
          href="/full-store.xlsx"
          title="Full test store"
          text="Moonloom Mart: everything in one file. 2 branches with 2 cashiers each, pharmacists, promotions and coupons, coming-soon products, variants, barcodes, filters and the store look."
          tag=".xlsx"
        />
        <Card
          href="/blank-template.xlsx"
          title="Blank template"
          text="Same sheets and columns with no data. Fill in your own store."
          tag=".xlsx"
        />
      </div>
      <details className="tpl-sheets">
        <summary>What is inside the workbook?</summary>
        <ul>
          {SHEETS.map(([number, data]) => (
            <li key={number}>
              <b>{number}</b>
              <span>{data}</span>
            </li>
          ))}
        </ul>
        <p className="muted">
          Every sheet is optional. The “Read me” sheet inside the file explains each column.
        </p>
      </details>
    </div>
  );
}
