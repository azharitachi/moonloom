import Field from '../../../shared/components/ui/Field.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import Section from '../appearance/Section.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';

export default function SendingPanel({ cfg, set, keyConfigured }) {
  return (
    <Section title="Sending" hint="Emails are sent through Resend.">
      <div className={`em-status ${keyConfigured ? 'ok' : 'warn'}`}>
        {keyConfigured ? (
          'Resend API key found.'
        ) : (
          <>
            No Resend API key yet. Add it as a secret:{' '}
            <code>wrangler secret put RESEND_API_KEY</code> (or <code>RESEND_API_KEY</code> in
            .dev.vars). Until then emails are skipped and shown in the log.
          </>
        )}
      </div>
      <div className="asec-row">
        <span>
          <b>Send emails</b>
          <small>Turn everything off at once</small>
        </span>
        <Switch
          label="Send emails"
          checked={cfg.enabled}
          onChange={(value) => set(['enabled'], value)}
        />
      </div>
      <Field
        label="Sender name"
        maxLength={80}
        hint="The name customers see in their inbox."
        example="Moonloom"
        value={cfg.from_name}
        placeholder="Defaults to your store name"
        onChange={(event) => set(['from_name'], event.target.value)}
      />
      <Field
        label="Sender email"
        maxLength={limits.email}
        type="email"
        value={cfg.from_email}
        hint="Must be on a domain you verified in Resend, e.g. shop@yourdomain.com. onboarding@resend.dev only works for testing."
        onChange={(event) => set(['from_email'], event.target.value)}
      />
      <Field
        label="Reply-to"
        maxLength={limits.email}
        optional
        type="email"
        value={cfg.reply_to}
        hint="Where customer replies go."
        onChange={(event) => set(['reply_to'], event.target.value)}
      />
      <Field
        label="Copy new orders to"
        maxLength={limits.email}
        optional
        type="email"
        value={cfg.admin_copy}
        hint="You get a copy of every order confirmation."
        onChange={(event) => set(['admin_copy'], event.target.value)}
      />
    </Section>
  );
}
