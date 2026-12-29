// The FBR setup tab: the business, tokens, branches and mode.
import { useState } from 'react';
import FoldedFields from '../../../shared/components/ui/FoldedFields.jsx';
import { adminApi } from '../../api/adminApi.js';
import DataTable from '../DataTable.jsx';
import Badge from '../ui/Badge.jsx';
import { useConfirm } from '../../../shared/components/ui/Confirm.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { MODE_WORD, useList } from './shared.js';
import { NONE } from './ProductTax.jsx';

function TokenLine({ label, t: text }) {
  return (
    <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
      <span>
        {label}: <code>{text.name}</code>
      </span>
      <Badge tone={text.set ? 'ok' : 'warn'}>{text.set ? 'Token saved' : 'Token not added'}</Badge>
    </div>
  );
}

export function Setup({ data, reload }) {
  const own = data.profiles.find((profile) => profile.is_default);
  const [value, setValue] = useState({
    business_name: own?.business_name || '',
    ntn: own?.ntn || '',
    strn: own?.strn || '',
    province: own?.province || '',
    address: own?.address || '',
  });
  const [payload, setPayload] = useState({ ...data.defaults });
  const [error, setError] = useState('');
  const [extra, setExtra] = useState(null);
  const toast = useToast();
  const confirm = useConfirm();
  const provinces = useList('provinces');
  const saleTypes = useList('saletypes');
  const uoms = useList('uom');
  const rates = useList('rates', { sale_type: payload.sale_type });
  const set = (key) => (event) => setValue({ ...value, [key]: event.target.value });
  const wrap = async (fn, ok) => {
    setError('');
    try {
      await fn();
      toast(ok);
      reload();
    } catch (failure) {
      setError(failure.message);
    }
  };
  const saveBusiness = () => wrap(() => adminApi.fbr.saveBusiness(value), 'Business saved');
  const saveDefaults = () => wrap(() => adminApi.fbr.saveSettings(payload), 'Tax defaults saved');
  const saveBranch = (br, patch) =>
    wrap(
      () =>
        adminApi.fbr.saveBranch(br.id, {
          pos_id: patch.pos_id ?? br.pos_id,
          profile_id: patch.profile_id === undefined ? br.profile_id : patch.profile_id,
        }),
      'Outlet saved',
    );
  const saveExtra = () =>
    wrap(async () => {
      if (extra.id) await adminApi.fbr.updateBusiness(extra.id, extra);
      else await adminApi.fbr.addBusiness(extra);
      setExtra(null);
    }, 'Business saved');
  const removeExtra = async (profile) => {
    if (!(await confirm({ title: `Remove ${profile.business_name}?`, confirmLabel: 'Remove' })))
      return;
    wrap(() => adminApi.fbr.removeBusiness(profile.id), 'Business removed');
  };
  const [posIds, setPosIds] = useState(() =>
    Object.fromEntries(data.branches.map((branch) => [branch.id, branch.pos_id])),
  );
  return (
    <div className="stack" style={{ gap: 18 }}>
      <ErrorMessage message={error} />
      <section className="stack" style={{ gap: 10 }}>
        <h3>Your business</h3>
        <p className="muted">
          As registered with FBR. These print on every invoice sent for this store.
        </p>
        <Field
          label="Business name"
          value={value.business_name}
          onChange={set('business_name')}
          data-testid="fbr-name"
        />
        <Field
          label="NTN or CNIC"
          hint="7 digits (NTN) or 13 digits (CNIC), no dashes"
          value={value.ntn}
          onChange={set('ntn')}
          data-testid="fbr-ntn"
        />
        <Field
          label="Sales tax registration number"
          optional
          value={value.strn}
          onChange={set('strn')}
        />
        <Select
          label="Province"
          value={value.province}
          onChange={(other) => setValue({ ...value, province: other })}
          options={provinces}
          placeholder="Choose province"
        />
        <Field
          label="Address"
          value={value.address}
          onChange={set('address')}
          data-testid="fbr-address"
        />
        <div>
          <Button onClick={saveBusiness} data-testid="fbr-save-business">
            Save business
          </Button>
        </div>
      </section>

      <FoldedFields
        title="Tax details for products without their own"
        summary={
          [payload.hs_code && `HS ${payload.hs_code}`, payload.rate].filter(Boolean).join(' · ') ||
          'Not set'
        }
      >
        <p className="muted">
          Each product can have its own HS code, unit and rate (Product tax tab). Anything left
          blank uses these.
        </p>
        <Field
          label="HS code"
          hint="For example 6109.1000"
          value={payload.hs_code}
          onChange={(event) => setPayload({ ...payload, hs_code: event.target.value })}
          data-testid="fbr-hs"
        />
        <Select
          label="Unit"
          value={payload.uom}
          onChange={(other) => setPayload({ ...payload, uom: other })}
          options={[NONE('None'), ...uoms]}
          placeholder="Choose unit"
        />
        <Select
          label="Sale type"
          value={payload.sale_type}
          onChange={(other) => setPayload({ ...payload, sale_type: other })}
          options={[NONE('None'), ...saleTypes]}
          placeholder="Choose sale type"
        />
        <Select
          label="Tax rate"
          value={payload.rate}
          onChange={(other) => setPayload({ ...payload, rate: other })}
          options={[NONE('None'), ...rates]}
          placeholder="Choose rate"
        />
        <div>
          <Button onClick={saveDefaults} data-testid="fbr-save-defaults">
            Save tax details
          </Button>
        </div>
      </FoldedFields>

      <section className="stack" style={{ gap: 10 }}>
        <h3>Outlets</h3>
        <p className="muted">
          FBR registers each point of sale. Enter the POS ID for each branch. A branch that belongs
          to a different business picks it here.
        </p>
        <DataTable
          rows={data.branches}
          empty="No branches yet."
          columns={[
            { key: 'name', label: 'Branch', primary: true },
            {
              key: 'pos_id',
              label: 'POS ID',
              render: (br) => (
                <input
                  className="input"
                  aria-label={`POS ID for ${br.name}`}
                  data-testid={`fbr-pos-${br.name}`}
                  value={posIds[br.id] ?? ''}
                  onChange={(event) => setPosIds({ ...posIds, [br.id]: event.target.value })}
                  onBlur={() =>
                    posIds[br.id] !== br.pos_id && saveBranch(br, { pos_id: posIds[br.id] })
                  }
                  style={{ maxWidth: 160 }}
                />
              ),
            },
            {
              key: 'profile_id',
              label: 'Business',
              render: (br) => (
                <Select
                  compact
                  value={br.profile_id || ''}
                  onChange={(other) => saveBranch(br, { profile_id: other || null })}
                  options={[
                    { value: '', label: 'This store’s business' },
                    ...data.profiles
                      .filter((profile) => !profile.is_default)
                      .map((profile) => ({ value: profile.id, label: profile.business_name })),
                  ]}
                />
              ),
            },
          ]}
        />
      </section>

      <section className="stack" style={{ gap: 10 }}>
        <h3>Other businesses</h3>
        <p className="muted">
          Only if some branches are legally another business with its own NTN. Each needs its own
          FBR token.
        </p>
        {data.profiles
          .filter((profile) => !profile.is_default)
          .map((profile) => (
            <div key={profile.id} className="stack" style={{ gap: 6 }}>
              <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                <span>
                  {profile.business_name} · {profile.ntn}
                </span>
                <span className="row" style={{ gap: 6 }}>
                  <Button size="sm" variant="ghost" onClick={() => setExtra({ ...profile })}>
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => removeExtra(profile)}>
                    Remove
                  </Button>
                </span>
              </div>
              <TokenLine label="Sandbox" t={profile.tokens.sandbox} />
              <TokenLine label="Live" t={profile.tokens.production} />
            </div>
          ))}
        <div>
          <Button
            variant="ghost"
            onClick={() =>
              setExtra({ business_name: '', ntn: '', strn: '', province: '', address: '' })
            }
            data-testid="fbr-add-business"
          >
            Add a business
          </Button>
        </div>
      </section>

      <section className="stack" style={{ gap: 8 }}>
        <h3>Tokens</h3>
        <p className="muted">
          FBR gives each business a token from the IRIS portal. Your service provider adds it as a
          secret setting; it is never shown here.
        </p>
        {own ? (
          <>
            <TokenLine label="Sandbox" t={own.tokens.sandbox} />
            <TokenLine label="Live" t={own.tokens.production} />
          </>
        ) : (
          <p className="muted">Save the business first.</p>
        )}
        {data.mode === 'mock' && (
          <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
            <span>Pretend FBR is down (practice mode only)</span>
            <Switch
              checked={data.mock_down}
              onChange={(other) =>
                wrap(
                  () => adminApi.fbr.saveSettings({ mock_down: other }),
                  other ? 'FBR is now down' : 'FBR is back',
                )
              }
              label="Pretend FBR is down"
            />
          </div>
        )}
        <Field label="Sending to" value={MODE_WORD[data.mode]} readOnly />
        <p className="muted">
          Your service provider changes this when you move from practice to the sandbox and then
          live.
        </p>
      </section>

      <Sheet
        open={!!extra}
        onClose={() => setExtra(null)}
        variant="drawer"
        title={extra?.id ? 'Edit business' : 'Add a business'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setExtra(null)}>
              Cancel
            </Button>
            <Button onClick={saveExtra} data-testid="fbr-save-extra">
              Save
            </Button>
          </>
        }
      >
        {extra && (
          <div className="stack" style={{ gap: 10 }}>
            <Field
              label="Business name"
              value={extra.business_name}
              onChange={(event) => setExtra({ ...extra, business_name: event.target.value })}
              data-testid="fbr-x-name"
            />
            <Field
              label="NTN or CNIC"
              value={extra.ntn}
              onChange={(event) => setExtra({ ...extra, ntn: event.target.value })}
              data-testid="fbr-x-ntn"
            />
            <Field
              label="Sales tax registration number"
              optional
              value={extra.strn || ''}
              onChange={(event) => setExtra({ ...extra, strn: event.target.value })}
            />
            <Select
              label="Province"
              value={extra.province}
              onChange={(other) => setExtra({ ...extra, province: other })}
              options={provinces}
              placeholder="Choose province"
            />
            <Field
              label="Address"
              value={extra.address}
              onChange={(event) => setExtra({ ...extra, address: event.target.value })}
              data-testid="fbr-x-address"
            />
            {!extra.id && (
              <Field
                label="Token name"
                optional
                hint="Short word for its token setting, such as ACME. The settings become FBR_SANDBOX_TOKEN_ACME and FBR_PRODUCTION_TOKEN_ACME."
                value={extra.token_key || ''}
                onChange={(event) => setExtra({ ...extra, token_key: event.target.value })}
              />
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}
