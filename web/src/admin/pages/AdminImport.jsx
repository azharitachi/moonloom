import { useSearchParams } from 'react-router-dom';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import ImportFromFile from '../components/import/ImportFromFile.jsx';
import ImportFromShop from '../components/import/ImportFromShop.jsx';

const WAYS = [
  { value: 'file', label: 'From an Excel file', testid: 'import-way-file' },
  { value: 'shop', label: 'From another shop (Shopify)', testid: 'import-way-shop' },
];
const ABOUT = {
  file: 'Add or update many products, categories and filters at once from an Excel file. Nothing changes until you press “Import now”.',
  shop: 'Bring your products, categories and order history over from the platform you use now. Your old shop is only read, never changed.',
};

// One page for bringing a catalogue in: from a file you fill in, or straight from another shop. The way is kept in the address (?from=shop).
export default function AdminImport() {
  const [params, setParams] = useSearchParams();
  const way = params.get('from') === 'shop' ? 'shop' : 'file';
  return (
    <>
      <PageHeader title="Import" subtitle={ABOUT[way]} />
      <Segmented
        options={WAYS}
        value={way}
        onChange={(value) => setParams(value === 'shop' ? { from: 'shop' } : {}, { replace: true })}
      />
      {way === 'file' ? <ImportFromFile /> : <ImportFromShop />}
    </>
  );
}
