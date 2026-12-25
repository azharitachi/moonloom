import { useEffect, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import Button from '../../../shared/components/ui/Button.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';

// Renders the unsaved draft with sample data (server side, so it is exactly what customers get).
export default function EmailPreview({ cfg, template }) {
  const [html, setHtml] = useState('');
  const [subject, setSubject] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    const id = setTimeout(() => {
      adminApi.email
        .preview({ template, config: cfg })
        .then((mail) => {
          setHtml(mail.html);
          setSubject(mail.subject);
        })
        .catch(() => {});
    }, 350);
    return () => clearTimeout(id);
  }, [cfg, template]);

  const send = async () => {
    setBusy(true);
    try {
      await adminApi.email.test({ template, to, config: cfg });
      toast(`Test sent to ${to}`);
    } catch (error) {
      toast(error.message || 'Could not send');
    }
    setBusy(false);
  };

  return (
    <div className="stack" style={{ gap: 10 }}>
      <h2 className="card-title">Preview</h2>
      <p className="muted em-subject">
        <b>Subject:</b> {subject}
      </p>
      <iframe className="em-frame" title="Email preview" srcDoc={html} sandbox="" />
      <div className="row em-test">
        <input
          type="email"
          placeholder="Send a test to…"
          maxLength={limits.email}
          value={to}
          onChange={(event) => setTo(event.target.value)}
        />
        <Button variant="secondary" disabled={!to} loading={busy} onClick={send}>
          Send test
        </Button>
      </div>
      <p className="muted">Test emails use your current (unsaved) design and sample order data.</p>
    </div>
  );
}
