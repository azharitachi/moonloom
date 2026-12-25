import { useSettings } from '../../shared/hooks/useSettings.js';
import Icon from '../../shared/components/ui/Icon.jsx';
import Button from '../../shared/components/ui/Button.jsx';

function Row({ icon, label, children }) {
  return (
    <div className="contact-row">
      <span className="contact-icon">
        <Icon name={icon} />
      </span>
      <div>
        <span className="muted">{label}</span>
        <div className="contact-value">{children}</div>
      </div>
    </div>
  );
}

// Contact details come from Admin → Appearance → Footer & contact, and Settings (WhatsApp).
export default function ContactPage() {
  const currentUseSettings = useSettings();
  const { phone, email, address, hours } = currentUseSettings.site.footer;
  const wa = (currentUseSettings.whatsapp || '').replace(/\D/g, '');
  const any = phone || email || address || hours || wa;
  return (
    <div className="narrow-wide stack" style={{ gap: 16 }}>
      <div>
        <h1>Contact us</h1>
        <p className="muted">
          Questions about an order, a product or delivery? We are happy to help.
        </p>
      </div>
      {!any && <div className="card muted">Contact details have not been added yet.</div>}
      {any && (
        <div className="card contact-card">
          {wa && (
            <Row icon="chat" label="WhatsApp">
              <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">
                +{wa}
              </a>
            </Row>
          )}
          {phone && (
            <Row icon="phone" label="Phone">
              <a href={`tel:${phone}`}>{phone}</a>
            </Row>
          )}
          {email && (
            <Row icon="mail" label="Email">
              <a href={`mailto:${email}`}>{email}</a>
            </Row>
          )}
          {address && (
            <Row icon="pin" label="Address">
              {address}
            </Row>
          )}
          {hours && (
            <Row icon="clock" label="Opening hours">
              {hours}
            </Row>
          )}
        </div>
      )}
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {wa && (
          <a
            className="btn btn-primary grow"
            href={`https://wa.me/${wa}`}
            target="_blank"
            rel="noreferrer"
          >
            Chat on WhatsApp
          </a>
        )}
        {phone && (
          <a className="btn btn-ghost grow" href={`tel:${phone}`}>
            Call us
          </a>
        )}
        {!wa && !phone && email && (
          <a className="btn btn-primary grow" href={`mailto:${email}`}>
            Send an email
          </a>
        )}
      </div>
      <Button to="/shop" variant="ghost">
        Continue shopping
      </Button>
    </div>
  );
}
