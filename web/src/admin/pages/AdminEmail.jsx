import { useEffect, useState } from 'react';
import useTabParam from '../../shared/hooks/useTabParam.js';
import { adminApi } from '../api/adminApi.js';
import DesignPanel from '../components/email/DesignPanel.jsx';
import EmailLog from '../components/email/EmailLog.jsx';
import EmailPreview from '../components/email/EmailPreview.jsx';
import SendingPanel from '../components/email/SendingPanel.jsx';
import TemplateEditor from '../components/email/TemplateEditor.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import SaveBar from '../../shared/components/ui/SaveBar.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { ErrorMessage, FormSkeleton, Skeleton } from '../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { setIn } from '../lib/setIn.js';

const TABS = [
  ['templates', 'Emails'],
  ['design', 'Design'],
  ['sending', 'Sending'],
  ['log', 'Log'],
];

const TAB_IDS = TABS.map((tab) => tab[0]);

export default function AdminEmail() {
  const [info, setInfo] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [saved, setSaved] = useState('');
  const [tab, setTab] = useTabParam(TAB_IDS);
  const [current, setCurrent] = useState('welcome');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();

  useEffect(() => {
    adminApi.email
      .get()
      .then((result) => {
        setInfo(result);
        setCfg(result.config);
        setSaved(JSON.stringify(result.config));
      })
      .catch((failure) => setError(failure.message));
  }, []);

  if (!cfg)
    return error ? (
      <ErrorMessage message={error} />
    ) : (
      <>
        <PageHeader
          title="Email"
          subtitle="The emails customers get when they sign up, place an order or when its status changes. Sent through Resend."
        />
        <div className="ap-layout em-layout" data-testid="loading" role="status" aria-busy="true">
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
          <aside className="em-preview">
            <Skeleton height={420} />
          </aside>
        </div>
      </>
    );
  const dirty = JSON.stringify(cfg) !== saved;
  const set = (path, value) => setCfg((previousCfg) => setIn(previousCfg, path, value));
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const { config } = await adminApi.email.save(cfg);
      setCfg(config);
      setSaved(JSON.stringify(config));
      toast('Email settings saved');
    } catch (failure) {
      setError(failure.message);
    }
    setBusy(false);
  };
  const resetDesign = async () => {
    if (
      await confirm({
        title: 'Reset emails to defaults?',
        text: 'All email texts and the design go back to the original wording. Your sender details stay. Nothing is saved until you press Save.',
        confirmLabel: 'Reset',
      })
    )
      setCfg((previousCfg) => ({
        ...info.defaults,
        from_name: previousCfg.from_name,
        from_email: previousCfg.from_email,
        reply_to: previousCfg.reply_to,
        admin_copy: previousCfg.admin_copy,
        enabled: previousCfg.enabled,
      }));
  };

  return (
    <>
      <PageHeader
        title="Email"
        subtitle="The emails customers get when they sign up, place an order or when its status changes. Sent through Resend."
      />
      <ErrorMessage message={error} />
      <div className="ap-layout em-layout">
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
          {tab === 'templates' && (
            <TemplateEditor
              cfg={cfg}
              set={set}
              meta={info.meta}
              placeholders={info.placeholders}
              current={current}
              setCurrent={setCurrent}
            />
          )}
          {tab === 'design' && (
            <>
              <DesignPanel cfg={cfg} set={set} />
              <Button variant="ghost" onClick={resetDesign}>
                Reset to defaults
              </Button>
            </>
          )}
          {tab === 'sending' && (
            <SendingPanel cfg={cfg} set={set} keyConfigured={info.keyConfigured} />
          )}
          {tab === 'log' && <EmailLog />}
        </div>
        {tab !== 'log' && tab !== 'sending' && (
          <aside className="em-preview">
            <EmailPreview cfg={cfg} template={current} />
          </aside>
        )}
      </div>
      <SaveBar
        dirty={dirty}
        busy={busy}
        onSave={save}
        label="Save emails"
        onCancel={dirty ? () => setCfg(JSON.parse(saved)) : undefined}
      />
    </>
  );
}
