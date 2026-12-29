import { useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import Field from '../../shared/components/ui/Field.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { noticeText } from '../../shared/lib/launch.js';
import Callout from '../../shared/components/ui/Callout.jsx';
import FormSection from '../../shared/components/ui/FormSection.jsx';

// "Coming soon": the product is shown (or hidden) before it can be bought. Two kinds: the price is already announced,
// or it is still to be announced and the shop shows no price at all.
export default function ProductLaunch({ form, set, productId }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const on = !!form.upcoming;

  const [waiting, setWaiting] = useState(null); // how many people asked to be told (null = not loaded / new product)
  useEffect(() => {
    if (!productId) return;
    adminApi.products
      .notify(productId)
      .then((result) => setWaiting(result.items.length))
      .catch(() => {});
  }, [productId]);

  const copyEmails = async () => {
    setBusy(true);
    try {
      const { items } = await adminApi.products.notify(productId);
      if (!items.length) toast('Nobody has asked to be notified yet');
      else {
        await navigator.clipboard.writeText(items.map((item) => item.email).join(', '));
        toast(`${items.length} email${items.length === 1 ? '' : 's'} copied`);
      }
    } catch (err) {
      toast(err.message);
    }
    setBusy(false);
  };
  const sendNow = async () => {
    setBusy(true);
    try {
      const { notice } = await adminApi.products.notifySend(productId);
      toast(noticeText(notice) || 'Nobody is waiting');
      setWaiting(Math.max(0, notice.waiting - notice.sending));
    } catch (err) {
      toast(err.message);
    }
    setBusy(false);
  };

  return (
    <FormSection
      optional
      title="Coming soon"
      summary={form.upcoming ? 'On: not on sale yet' : 'Off'}
      description="Announce a product before it can be bought. Shoppers see it, but cannot add it to the cart until it launches."
    >
      <div className="asec-row">
        <span>
          <b>This product is coming soon</b>
          <small>It cannot be ordered while this is on, even if it has stock.</small>
        </span>
        <Switch
          label="This product is coming soon"
          checked={on}
          onChange={(value) => set({ upcoming: value, ...(value ? {} : { price_tba: false }) })}
        />
      </div>
      {on && (
        <>
          <Field label="What is known about the price?">
            <Segmented
              value={form.price_tba ? 'tba' : 'known'}
              onChange={(value) => set({ price_tba: value === 'tba' })}
              options={[
                { value: 'known', label: 'Price is announced' },
                { value: 'tba', label: 'Price to be announced' },
              ]}
            />
          </Field>
          {form.price_tba ? (
            <Callout tone="info" title="The price stays hidden">
              Shoppers see “Price to be announced”. The product stays coming soon until you turn it
              off here, even after the launch date, because it has no price yet.
            </Callout>
          ) : (
            <Callout tone="info" title="The price is shown">
              Shoppers see the selling price you entered above, with a “Coming soon” label instead
              of Add to cart.
            </Callout>
          )}
          <Field
            label="Launch date and time"
            optional
            type="datetime-local"
            value={form.launch_at || ''}
            onChange={(event) => set({ launch_at: event.target.value })}
            hint={
              form.price_tba
                ? 'Leave empty if the date is not announced either.'
                : 'It goes on sale by itself at this time. Leave empty if the date is not announced: it then stays coming soon until you turn it off.'
            }
          />
          <div className="asec-row">
            <span>
              <b>Show it in the shop before launch</b>
              <small>Turn off to keep it completely hidden until it launches.</small>
            </span>
            <Switch
              label="Show it in the shop before launch"
              checked={!!form.teaser}
              onChange={(value) => set({ teaser: value })}
            />
          </div>
        </>
      )}
      {productId && waiting > 0 && (
        <div className="asec-row">
          <span>
            <b>
              {waiting} {waiting === 1 ? 'person is' : 'people are'} waiting for this product
            </b>
            <small>
              They are emailed automatically when you save it as available, back in stock, or with
              its price announced. You can also email them now, or copy the list.
            </small>
          </span>
          <span className="row" style={{ gap: 8 }}>
            <Button type="button" variant="soft" size="sm" disabled={busy} onClick={sendNow}>
              Send email now
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={copyEmails}>
              Copy emails
            </Button>
          </span>
        </div>
      )}
    </FormSection>
  );
}
