// What FBR's Digital Invoicing API expects (Technical Documentation for DI API v1.12), kept in one place.

export const MOCK_TOKEN = 'mock-token';
export const GATEWAY = 'https://gw.fbr.gov.pk';
export const MODES = ['mock', 'sandbox', 'production'];

// Used when FBR's own lists cannot be read (mock mode, or no token yet). In sandbox/production the real lists are fetched.
export const PROVINCES = [
  'AZAD JAMMU AND KASHMIR',
  'BALOCHISTAN',
  'CAPITAL TERRITORY',
  'GILGIT BALTISTAN',
  'KHYBER PAKHTUNKHWA',
  'PUNJAB',
  'SINDH',
];
export const SALE_TYPES = [
  'Goods at standard rate (default)',
  'Goods at Reduced Rate',
  'Exempt goods',
  'Goods at zero-rate',
  '3rd Schedule Goods',
  '8th Schedule Goods',
  'Services',
  'Fixed Notified Value or Retail Price',
];
export const UOMS = [
  'Numbers, pieces, units',
  'KG',
  'Pack',
  'Pair',
  'Dozen',
  'Meter',
  'Litre',
  'Square Metre',
];
export const RATES = [
  { desc: '18%', value: 18 },
  { desc: '10%', value: 10 },
  { desc: '8%', value: 8 },
  { desc: '5%', value: 5 },
  { desc: '1%', value: 1 },
  { desc: '0%', value: 0 },
  { desc: 'Exempt', value: 0 },
];
export const SAMPLE_HS = [
  ['0101.2100', 'Live horses: pure-bred breeding animals'],
  ['0402.2100', 'Milk powder, not sweetened'],
  ['0804.1020', 'Dates, fresh or dried'],
  ['3004.9099', 'Medicaments, in measured doses'],
  ['3304.9900', 'Beauty or skin-care preparations'],
  ['6109.1000', 'T-shirts, knitted, of cotton'],
  ['6203.4200', "Men's trousers of cotton"],
  ['6307.9090', 'Other made-up textile articles'],
  ['8517.1300', 'Smartphones'],
  ['8518.3000', 'Headphones and earphones'],
  ['8544.4290', 'Cables and connectors'],
  ['9403.6000', 'Wooden furniture'],
];

// Sandbox scenarios (section 10 of the document). `retail`: the ones a shop selling at a counter usually needs.
export const SCENARIOS = [
  [
    'SN001',
    'Goods at standard rate to a registered buyer',
    'Goods at standard rate (default)',
    'Registered',
    false,
  ],
  [
    'SN002',
    'Goods at standard rate to an unregistered buyer',
    'Goods at standard rate (default)',
    'Unregistered',
    true,
  ],
  [
    'SN003',
    'Sale of steel (melted and re-rolled)',
    'Steel melting and re-rolling',
    'Registered',
    false,
  ],
  ['SN004', 'Sale by ship breakers', 'Ship breakers', 'Registered', false],
  ['SN005', 'Reduced rate sale', 'Goods at Reduced Rate', 'Unregistered', true],
  ['SN006', 'Exempt goods sale', 'Exempt goods', 'Unregistered', true],
  ['SN007', 'Zero-rated sale', 'Goods at zero-rate', 'Unregistered', true],
  ['SN008', 'Sale of third schedule goods', '3rd Schedule Goods', 'Unregistered', true],
  ['SN009', 'Cotton spinners buying from ginners', 'Cotton ginners', 'Registered', false],
  ['SN010', 'Telecom services', 'Telecommunication services', 'Registered', false],
  ['SN011', 'Toll manufacturing (steel)', 'Toll Manufacturing', 'Registered', false],
  ['SN012', 'Petroleum products', 'Petroleum Products', 'Registered', false],
  [
    'SN013',
    'Electricity supply to retailers',
    'Electricity Supply to Retailers',
    'Registered',
    false,
  ],
  ['SN014', 'Gas to CNG stations', 'Gas to CNG stations', 'Registered', false],
  ['SN015', 'Mobile phones', 'Mobile Phones', 'Registered', false],
  [
    'SN016',
    'Processing or conversion of goods',
    'Processing/ Conversion of Goods',
    'Registered',
    false,
  ],
  ['SN017', 'Goods with FED in sales tax mode', 'Goods (FED in ST Mode)', 'Registered', false],
  [
    'SN018',
    'Services with FED in sales tax mode',
    'Services (FED in ST Mode)',
    'Registered',
    false,
  ],
  ['SN019', 'Services', 'Services', 'Registered', false],
  ['SN020', 'Electric vehicles', 'Electric Vehicle', 'Registered', false],
  ['SN021', 'Cement or concrete block', 'Cement /Concrete Block', 'Registered', false],
  ['SN022', 'Potassium chlorate', 'Potassium Chlorate', 'Registered', false],
  ['SN023', 'CNG sales', 'CNG Sales', 'Registered', false],
  ['SN024', 'Goods listed in SRO 297(I)/2023', 'Goods as per SRO.297(|)/2023', 'Registered', false],
  ['SN025', 'Drugs at fixed rate (Eighth Schedule)', '8th Schedule Goods', 'Unregistered', true],
  [
    'SN026',
    'Sale to an end consumer by a retailer: standard rate',
    'Goods at standard rate (default)',
    'Unregistered',
    true,
  ],
  [
    'SN027',
    'Sale to an end consumer by a retailer: third schedule goods',
    '3rd Schedule Goods',
    'Unregistered',
    true,
  ],
  [
    'SN028',
    'Sale to an end consumer by a retailer: reduced rate',
    'Goods at Reduced Rate',
    'Unregistered',
    true,
  ],
].map(([id, name, sale_type, buyer, retail]) => ({ id, name, sale_type, buyer, retail }));

// The scenario a real counter sale is sent under in the sandbox, by its sale type (sandbox only; production ignores it).
export function scenarioForSaleType(saleType) {
  const lowerCase = String(saleType || '').toLowerCase();
  if (lowerCase.includes('3rd')) return 'SN027';
  if (lowerCase.includes('reduced')) return 'SN028';
  return 'SN026';
}

export const money2 = (number) => Math.round((Number(number) || 0) * 100) / 100;
// The shop's calendar day (Pakistan, UTC+5) of a moment.
export const pkDay = (iso) => new Date(Date.parse(iso) + 5 * 3600000).toISOString().slice(0, 10);
export const rateValueOf = (desc) => {
  const match = String(desc ?? '').match(/(\d+(?:\.\d+)?)\s*%/);
  return match ? Number(match[1]) : 0;
};
export const tokenName = (env, profile, isDefault) =>
  `FBR_${env === 'production' ? 'PRODUCTION' : 'SANDBOX'}_TOKEN${isDefault ? '' : `_${profile.token_key}`}`;
