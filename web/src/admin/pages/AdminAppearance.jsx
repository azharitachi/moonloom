import { useEffect, useState } from 'react';
import useTabParam from '../../shared/hooks/useTabParam.js';
import { adminApi } from '../api/adminApi.js';
import BrandSection from '../components/appearance/BrandSection.jsx';
import CardsSection from '../components/appearance/CardsSection.jsx';
import CurrencySection from '../components/appearance/CurrencySection.jsx';
import FooterSection from '../components/appearance/FooterSection.jsx';
import FilterLookSection from '../components/appearance/FilterLookSection.jsx';
import HeaderSection from '../components/appearance/HeaderSection.jsx';
import HeroSection, { HeroExtras } from '../components/appearance/HeroSection.jsx';
import LayoutSection from '../components/appearance/LayoutSection.jsx';
import ListingSection from '../components/appearance/ListingSection.jsx';
import OptionsSection from '../components/appearance/OptionsSection.jsx';
import PerksSection from '../components/appearance/PerksSection.jsx';
import PresetPicker from '../components/appearance/PresetPicker.jsx';
import SeasonSection from '../components/appearance/SeasonSection.jsx';
import SectionsEditor from '../components/appearance/SectionsEditor.jsx';
import DevicePreview from '../components/appearance/DevicePreview.jsx';
import ThemeSection, { ThemeMore } from '../components/appearance/ThemeSection.jsx';
import WordingSection from '../components/appearance/WordingSection.jsx';
import { SEASONS } from '../../../../api/shared/lib/seasons.js';
import { MoreDetails, useDetails, withDetails } from '../../shared/components/ui/FormSection.jsx';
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
  ['look', 'Look'],
  ['brand', 'Brand'],
  ['home', 'Home page'],
  ['shop', 'Shop page'],
  ['header', 'Menu & footer'],
];
const TAB_HELP = {
  look: 'Colours, fonts and corners for the whole store. Or start from a ready-made template.',
  brand: 'Your store name, logo and currency.',
  home: 'What shoppers see first: banner, rows of products and highlights.',
  shop: 'How products and filters look on the shop page, and the choices buyers make.',
  header: 'The bar at the top of every page, its menu and the footer at the bottom.',
};
// the preview shows the page you are editing
const PREVIEW_PAGE = { shop: '/shop' };
const fold = (summary) => ({ optional: true, summary });

const WIDTHS = { boxed: 'centred', wide: 'wide', full: 'full-width' };
const optionsSummary = (options) => {
  const more = (options.extra || []).length;
  return `${options.option1} and ${options.option2}${more ? `, plus ${more} more` : ''}`;
};
const TAB_IDS = TABS.map((tab) => tab[0]);

function AdminAppearance() {
  const { reveal } = useDetails();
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
          subtitle="How your online store looks to shoppers. Changes show in the preview first and go live when you press Save & publish."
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
      reveal();
    } finally {
      setBusy(false);
    }
  };

  const props = { cfg, set };
  return (
    <>
      <PageHeader
        title="Appearance"
        subtitle="How your online store looks to shoppers. Changes show in the preview first and go live when you press Save & publish."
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
          {tab === 'look' && (
            <>
              <ThemeSection {...props} />
              <MoreDetails hint="Optional. The look works without these." />
              <ThemeMore
                {...props}
                fold={fold(
                  `Main colour ${cfg.theme.primary}, ${WIDTHS[cfg.theme.width || 'boxed']} pages`,
                )}
              />
              <PresetPicker
                presets={data.presets}
                onPick={pickPreset}
                fold={fold(
                  `${data.presets.length} ready-made looks. Replaces the settings you see here`,
                )}
              />
            </>
          )}
          {tab === 'brand' && (
            <>
              <BrandSection {...props} />
              <MoreDetails hint="Optional. The defaults suit most stores." />
              <CurrencySection
                {...props}
                fold={fold(`${cfg.currency.symbol}, ${cfg.currency.locale}`)}
              />
            </>
          )}
          {tab === 'home' && (
            <>
              <LayoutSection {...props} />
              <HeroSection {...props} />
              <MoreDetails hint="Optional. The home page already looks complete without these." />
              <HeroExtras
                {...props}
                fold={fold(
                  [
                    cfg.hero.image_url && 'Picture',
                    cfg.hero.video_url && 'Video',
                    (cfg.hero.slides || []).length && `${cfg.hero.slides.length} extra slides`,
                  ]
                    .filter(Boolean)
                    .join(', ') || 'No picture, video or slides yet',
                )}
              />
              <SectionsEditor
                {...props}
                categories={data.categories}
                fold={fold(`${cfg.sections.length} rows below the banner`)}
              />
              <PerksSection {...props} fold={fold(`${cfg.perks.length} highlights`)} />
              <SeasonSection
                {...props}
                fold={fold(cfg.seasonal?.id ? SEASONS[cfg.seasonal.id]?.name : 'None')}
              />
            </>
          )}
          {tab === 'shop' && (
            <>
              <ListingSection {...props} />
              <CardsSection {...props} />
              <MoreDetails hint="Optional. Filters and extra product options." />
              <FilterLookSection
                {...props}
                fold={fold(cfg.filter_ui.position === 'side' ? 'Left sidebar' : 'Bar on top')}
              />
              <OptionsSection {...props} fold={fold(optionsSummary(cfg.options))} />
            </>
          )}
          {tab === 'header' && (
            <>
              <HeaderSection {...props} />
              <MoreDetails hint="Optional. Wording and footer." />
              <WordingSection
                {...props}
                fold={fold(
                  cfg.announcement ? `Announcement: ${cfg.announcement}` : 'No announcement',
                )}
              />
              <FooterSection {...props} fold={fold('Footer colour, links and contact details')} />
            </>
          )}
        </div>
        {!isMobile && (
          <aside className="ap-preview">
            <h2 className="card-title">Live preview</h2>
            <DevicePreview cfg={cfg} follow={PREVIEW_PAGE[tab] || '/'} />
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

export default withDetails(AdminAppearance);
