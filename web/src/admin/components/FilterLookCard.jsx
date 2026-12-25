import { useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import { loadSettings } from '../../shared/lib/siteStore.js';
import Button from '../../shared/components/ui/Button.jsx';
import { ErrorMessage } from '../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import FilterLookSection from './appearance/FilterLookSection.jsx';

// Controlled: the page owns the draft so the shopper preview can show unsaved changes.
export default function FilterLookCard({ cfg, set, saved, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const dirty = JSON.stringify(cfg.filter_ui) !== JSON.stringify(saved);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const { config } = await adminApi.appearance.save(cfg);
      await loadSettings();
      toast('Filter look saved');
      onSaved(config);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack" style={{ gap: 10 }}>
      <FilterLookSection cfg={cfg} set={set} />
      <ErrorMessage message={error} />
      <Button onClick={save} loading={busy} disabled={!dirty}>
        {dirty ? 'Save filter look' : 'Saved'}
      </Button>
    </div>
  );
}
