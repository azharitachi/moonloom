import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { inboxApi } from '../../../shared/api/inboxApi.js';
import { useAuth } from '../../../shared/context/AuthContext.jsx';
import { useSettings, useSite } from '../../../shared/hooks/useSettings.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';

const optionLine = (variant) =>
  [variant?.size, variant?.color].filter((part) => part && part !== 'Standard').join(' / ');

// What a shopper sees instead of "Add to cart" when the price is "contact for price": the ways to reach the store about this
// product. WhatsApp and a phone call when the store has those numbers, and a message in the shopper's inbox when Messages is on.
export default function ContactForPrice({ product, variant }) {
  const settings = useSettings();
  const site = useSite();
  const { user } = useAuth();
  const where = useLocation();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const option = optionLine(variant);
  const what = option ? `${product.name} (${option})` : product.name;
  const number = String(settings.whatsapp || '').replace(/\D/g, '');
  const phone = site.footer?.phone || '';
  const text = `Hi, what is the price of ${what}? ${window.location.origin}/product/${product.slug}`;
  const canMessage = !!settings.inbox;
  const any = number || phone || canMessage;

  const send = async (event) => {
    event.preventDefault();
    setBusy(true);
    setProblem('');
    try {
      await inboxApi.create({
        topic: 'product',
        subject: `Price of ${what}`.slice(0, 120),
        body: body.trim() || `Hi, what is the price of ${what}?`,
      });
      setOpen(false);
      setBody('');
      toast('Message sent. We will reply in your Messages.');
    } catch (failure) {
      setProblem(failure.message);
    }
    setBusy(false);
  };

  return (
    <div className="ask-box" data-testid="contact-for-price">
      <strong>Contact for price</strong>
      <p className="muted">
        {option ? `The price of ${option} is` : 'The price is'} given on request. Ask us and we will
        tell you.
      </p>
      <div className="ask-actions">
        {number && (
          <a
            className="btn btn-primary"
            href={`https://wa.me/${number}?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noreferrer"
            data-testid="ask-whatsapp"
          >
            <Icon name="chat" /> WhatsApp us
          </a>
        )}
        {phone && (
          <a
            className={`btn ${number ? 'btn-ghost' : 'btn-primary'}`}
            href={`tel:${phone}`}
            data-testid="ask-call"
          >
            <Icon name="phone" /> Call {phone}
          </a>
        )}
        {canMessage && (
          <Button
            variant={number || phone ? 'ghost' : 'primary'}
            onClick={() => setOpen(true)}
            data-testid="ask-message"
          >
            <Icon name="mail" /> Send a message
          </Button>
        )}
        {!any && (
          <Button to="/contact" data-testid="ask-contact-page">
            Contact the store
          </Button>
        )}
      </div>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Ask about the price"
        variant="drawer"
      >
        {user ? (
          <form className="stack" style={{ gap: 12 }} onSubmit={send}>
            <p className="muted">
              We will reply in your Messages. This is about <b>{what}</b>.
            </p>
            <Field label="Your message" optional>
              <textarea
                rows="4"
                maxLength={2000}
                value={body}
                placeholder={`Hi, what is the price of ${what}?`}
                onChange={(event) => setBody(event.target.value)}
                data-testid="ask-body"
              />
            </Field>
            <ErrorMessage message={problem} />
            {problem && (
              <Link to="/shopper?tab=messages" onClick={() => setOpen(false)}>
                Open your messages
              </Link>
            )}
            <Button type="submit" disabled={busy} data-testid="ask-send">
              {busy ? 'Sending…' : 'Send message'}
            </Button>
          </form>
        ) : (
          <div className="stack" style={{ gap: 12 }}>
            <p className="muted">Sign in and we will reply in your Messages.</p>
            <Button to={`/login?next=${encodeURIComponent(where.pathname)}`}>
              Sign in to send a message
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
