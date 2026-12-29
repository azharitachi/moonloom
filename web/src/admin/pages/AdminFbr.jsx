import { useEffect, useState } from 'react';
import { withDetails } from '../../shared/components/ui/FormSection.jsx';
import useTabParam from '../../shared/hooks/useTabParam.js';
import { adminApi } from '../api/adminApi.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import { ErrorMessage, PageSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import './fbr.css';
import { formatPrice } from '../../shared/lib/format.js';
import { MODE_WORD } from '../components/fbr/shared.js';
import { Invoices } from '../components/fbr/Invoices.jsx';
import { Setup } from '../components/fbr/Setup.jsx';
import { ProductTax } from '../components/fbr/ProductTax.jsx';
import { Tests } from '../components/fbr/Tests.jsx';

const FBR_TABS = ['invoices', 'setup', 'products', 'tests'];

function AdminFbr() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useTabParam(FBR_TABS);
  const [error, setError] = useState('');
  const load = () =>
    adminApi.fbr
      .overview()
      .then(setData)
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    load();
  }, []);
  if (!data) return error ? <ErrorMessage message={error} /> : <PageSkeleton />;
  if (!data.enabled)
    return (
      <>
        <PageHeader title="FBR" subtitle="Send till sales to FBR as sales tax invoices." />
        <Callout tone="info" title="FBR invoicing is not switched on for this store">
          Ask your service provider to turn it on. It needs the till.
        </Callout>
      </>
    );
  const noBusiness = !data.profiles.length;
  const { stats } = data;
  return (
    <div className="fbr-page">
      <PageHeader
        title="FBR"
        subtitle={`Every till sale is sent to FBR as a sales tax invoice. Now sending to: ${MODE_WORD[data.mode]}.`}
      />
      {noBusiness && (
        <Callout tone="warn" title="Enter your business details to start">
          Add the business NTN, province and address under Setup. Until then, sales wait and are
          sent once this is filled in.
        </Callout>
      )}
      {stats.rejected > 0 && (
        <Callout
          tone="danger"
          title={`${stats.rejected} invoice${stats.rejected === 1 ? ' was' : 's were'} rejected`}
        >
          Open Invoices, choose Rejected, read the reason, fix it and press Send again.
        </Callout>
      )}
      <div className="fbr-tiles" data-testid="fbr-tiles">
        <div className="fbr-tile big">
          <span>Sent to FBR</span>
          <b data-testid="fbr-posted">{stats.posted}</b>
          <small>{formatPrice(stats.posted_tax)} sales tax</small>
        </div>
        <div className="fbr-tile">
          <span>Waiting</span>
          <b data-testid="fbr-pending">{stats.pending}</b>
          <small>tried again automatically</small>
        </div>
        <div className="fbr-tile">
          <span>Rejected</span>
          <b data-testid="fbr-rejected">{stats.rejected}</b>
          <small>need a fix</small>
        </div>
      </div>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'invoices', label: 'Invoices' },
          { value: 'setup', label: 'Setup' },
          { value: 'products', label: 'Product tax' },
          { value: 'tests', label: 'Sandbox tests' },
        ]}
      />
      <div className="fbr-body">
        {tab === 'invoices' && <Invoices stats={stats} reload={load} />}
        {tab === 'setup' && <Setup data={data} reload={load} />}
        {tab === 'products' && <ProductTax defaults={data.defaults} />}
        {tab === 'tests' && <Tests data={data} />}
      </div>
    </div>
  );
}

export default withDetails(AdminFbr);
