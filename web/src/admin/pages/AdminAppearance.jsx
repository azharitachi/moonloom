import { useEffect, useState } from 'react';
import useTabParam from '../../shared/hooks/useTabParam.js';
import { adminApi } from '../api/adminApi.js';
import BrandSection from '../components/appearance/BrandSection.jsx';
import CardsSection from '../components/appearance/CardsSection.jsx';
import CurrencySection from '../components/appearance/CurrencySection.jsx';
import FooterSection from '../components/appearance/FooterSection.jsx';
import FilterLookSection from '../components/appearance/FilterLookSection.jsx';
import HeaderSection from '../components/appearance/HeaderSection.jsx';
import HeroSection from '../components/appearance/HeroSection.jsx';
import LayoutSection from '../components/appearance/LayoutSection.jsx';
import ListingSection from '../components/appearance/ListingSection.jsx';
import OptionsSection from '../components/appearance/OptionsSection.jsx';
import PerksSection from '../components/appearance/PerksSection.jsx';
import PresetPicker from '../components/appearance/PresetPicker.jsx';
import SeasonSection from '../components/appearance/SeasonSection.jsx';
import SectionsEditor from '../components/appearance/SectionsEditor.jsx';
import DevicePreview from '../components/appearance/DevicePreview.jsx';
import ThemeSection from '../components/appearance/ThemeSection.jsx';
import WordingSection from '../components/appearance/WordingSection.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import SaveBar from '../../shared/components/ui/SaveBar.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { ErrorMessage, FormSkeleton, Skeleton } from '../../shared/components/ui/Feedback.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { useIsMobile } from '../../shared/hooks/useMediaQuery.js';
import { setIn } from '../lib/setIn.js';
import { loadSettings } from '../../shared/lib/siteStore.js';

const TABS = [
  ['template', 'Template'],
  ['brand', 'Brand & wording'],
  ['style', 'Colours & fonts'],
  ['header', 'Header & menu'],
  ['home', 'Home page'],
  ['shop', 'Shop & cards'],
  ['footer', 'Footer'],
];
const TAB_HELP = {
  template:
    'Start from a ready-made look. It replaces the settings below, and you can keep tweaking afterwards.',
  brand: 'Your store name, logo and the words shoppers read.',
  style: 'Colours, fonts and corner style used across the whole store.',
  header: 'The bar at the top of every page and its menu.',
  home: 'What shoppers see first: banner, sections and highlights.',
  shop: 'How products and the filter panel look on the shop page.',
  footer: 'The bottom of every page.',
};

const TAB_IDS = TABS.map((tab) => tab[0]);

export default function AdminAppearance() {
  const [data, setData] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useTabParam(TAB_IDS);
  const [previewOpen, setPreviewOpen] = useState(false);
  const isMobile = useIsMobile();
  const toast = useToast();
  const confirm = useConfirm();

  useEffect(() => {
    Promise.all([adminApi.appearance.get(), adminApi.categories.list({ all: 1 })])
      .then(([value, item]) => {
        setData({ presets: value.presets, categories: item.items });
        setCfg(value.config);
        setSaved(JSON.stringify(value.config));
      })
      .catch((failure) => setError(failure.message));
  }, []);

  if (!cfg)
    return error ? (
      <ErrorMessage message={error} />
    ) : (
      <>
        <PageHeader
          title="Appearance"
          subtitle="Controls how your online store looks to shoppers. The admin panel itself always keeps its own fixed look."
        />
        <div className="ap-layout" data-testid="loading" role="status" aria-busy="true">
          <div className="stack ap-forms" style={{ gap: 14 }}>
            <div className="ap-tabs">
              {TABS.map(([id, label]) => (
                <button key={id} type="button" disabled>
                  {label}
                </button>
              ))}
            </div>
            <FormSkeleton fields={6} />
          </div>
          <aside className="ap-preview">
            <Skeleton height={420} />
          </aside>
        </div>
      </>
    );
  const dirty = JSON.stringify(cfg) !== saved;
  const set = (path, value) => setCfg((previousCfg) => setIn(previousCfg, path, value));

  const pickPreset = async (product) => {
    if (
      dirty &&
      !(await confirm({
        title: `Apply the “${product.name}” template?`,
        text: 'Your unsaved changes will be replaced. Nothing goes live until you press Save.',
        confirmLabel: 'Apply template',
      }))
    )
      return;
    setCfg({
      ...product.config,
      options: { ...product.config.options, extra: cfg.options.extra || [] },
      seasonal: cfg.seasonal, // nor a campaign that is already planned
    }); // a template changes the look, never the extra product options
    toast(`${product.name} template applied. Review and press Save.`);
  };
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const { config } = await adminApi.appearance.save(cfg);
      setCfg(config);
      setSaved(JSON.stringify(config));
      await loadSettings(); // the whole app (including this admin) picks up the new look
      toast('Store look saved');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const props = { cfg, set };
  return (
    <>
      <PageHeader
        title="Appearance"
        subtitle="Controls how your online store looks to shoppers. The admin panel itself always keeps its own fixed look."
      />
      <ErrorMessage message={error} />
      <div className="ap-layout">
        <div className="stack ap-forms" style={{ gap: 14 }}>
          <div className="ap-tabs" role="tablist">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={tab === id ? 'on' : ''}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="tab-help">{TAB_HELP[tab]}</p>
          {tab === 'template' && <PresetPicker presets={data.presets} onPick={pickPreset} />}
          {tab === 'brand' && (
            <>
              <BrandSection {...props} />
              <OptionsSection {...props} />
              <WordingSection {...props} />
              <CurrencySection {...props} />
            </>
          )}
          {tab === 'style' && <ThemeSection {...props} />}
          {tab === 'header' && <HeaderSection {...props} />}
          {tab === 'home' && (
            <>
              <SeasonSection {...props} />
              <LayoutSection {...props} />
              <HeroSection {...props} />
              <SectionsEditor {...props} categories={data.categories} />
              <PerksSection {...props} />
            </>
          )}
          {tab === 'shop' && (
            <>
              <ListingSection {...props} />
              <CardsSection {...props} />
              <FilterLookSection {...props} />
            </>
          )}
          {tab === 'footer' && <FooterSection {...props} />}
        </div>
        {!isMobile && (
          <aside className="ap-preview">
            <h2 className="card-title">Live preview</h2>
            <DevicePreview cfg={cfg} />
          </aside>
        )}
      </div>
      <SaveBar
        dirty={dirty}
        busy={busy}
        onSave={save}
        label="Save & publish"
        onCancel={dirty ? () => setCfg(JSON.parse(saved)) : undefined}
      >
        {isMobile && (
          <Button type="button" variant="ghost" onClick={() => setPreviewOpen(true)}>
            Preview
          </Button>
        )}
      </SaveBar>
      <Sheet
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Preview"
        variant="full"
      >
        <DevicePreview cfg={cfg} />
      </Sheet>
    </>
  );
}
