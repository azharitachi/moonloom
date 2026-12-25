import { useEffect, useMemo, useState } from 'react';
import useTabParam from '../../../shared/hooks/useTabParam.js';
import { stockApi } from '../../api/stockApi.js';
import Button from '../../../shared/components/ui/Button.jsx';
import { ErrorMessage, Spinner } from '../../../shared/components/ui/Feedback.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import StaffShell from '../StaffShell.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import { ExpiryTab, HistoryTab, ReceiptsTab, StockTab, WriteOffsTab } from './Panels.jsx';
import { CountSheet, ReceiveSheet } from './StockSheets.jsx';
import { TransfersTab } from './Transfers.jsx';
import './stock.css';

// One screen for owner, branch managers and warehouse staff. Staff only ever see their own place; the owner picks one.
export default function StockWorkspace({ extraTabs = [], shell = null }) {
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  const tabIds = useMemo(
    () => [
      ...extraTabs.filter((extraTab) => extraTab.first).map((extraTab) => extraTab.value),
      'stock',
      'transfers',
      'expiry',
      'writeoffs',
      'receipts',
      'history',
      ...extraTabs.filter((extraTab) => !extraTab.first).map((extraTab) => extraTab.value),
    ],
    [extraTabs],
  );
  const [tab, setTab] = useTabParam(tabIds);
  const [place, setPlace] = useState('');
  const [key, setKey] = useState(0);
  const [receive, setReceive] = useState(false);
  const [count, setCount] = useState(false);
  useEffect(() => {
    stockApi
      .me()
      .then((match) => {
        setMe(match);
        if (match.role === 'admin') {
          const first = match.locations?.find((location) => location.active);
          if (first) setPlace(`${first.type}:${first.id}`);
        }
      })
      .catch((failure) => setError(failure.message));
  }, []);
  const bump = () => {
    setKey((previousKey) => previousKey + 1);
    stockApi
      .me()
      .then(setMe)
      .catch(() => {});
  };
  const ctx = useMemo(() => {
    if (!me) return null;
    const [text, ...result] = place.split(':');
    const scope = me.role === 'admin' && place ? { loc_type: text, loc_id: result.join(':') } : {};
    return {
      role: me.role,
      loc: me.loc,
      locations: me.locations || [],
      settings: me.settings,
      scope,
      reloadKey: key,
      bump,
    };
  }, [me, place, key]);
  if (!me) return error ? <ErrorMessage message={error} /> : <Spinner />;
  const here =
    me.role === 'admin'
      ? me.locations?.find((location) => `${location.type}:${location.id}` === place)
      : me.loc;
  // the tab counts what is waiting at the place you are looking at; the Place list shows where the rest are
  const waitingHere =
    me.role === 'admin' ? me.pending_by_place?.[here?.id] || 0 : me.pending_writeoffs;
  const tabs = [
    { value: 'stock', label: 'Stock' },
    ...(me.warehouses
      ? [
          {
            value: 'transfers',
            label: me.open_transfers ? `Transfers (${me.open_transfers})` : 'Transfers',
          },
        ]
      : []),
    { value: 'expiry', label: 'Expiry' },
    {
      value: 'writeoffs',
      label: waitingHere ? `Write-offs & counts (${waitingHere})` : 'Write-offs & counts',
    },
    { value: 'receipts', label: 'Deliveries' },
    { value: 'history', label: 'History' },
    ...extraTabs.map((extraTab) => ({ value: extraTab.value, label: extraTab.label })),
  ];
  const extra = extraTabs.find((extraTab) => extraTab.value === tab);
  const actions = (
    <>
      <Button
        size="sm"
        variant="soft"
        onClick={() => setCount(true)}
        data-testid="stk-count-open"
        disabled={!here}
      >
        Count stock
      </Button>
      <Button
        size="sm"
        onClick={() => setReceive(true)}
        data-testid="stk-receive-open"
        disabled={!here}
      >
        Receive stock
      </Button>
    </>
  );
  const body = (
    <div className="stack" style={{ gap: 14 }} data-testid="stk-workspace">
      {me.role === 'admin' && !extra && (
        <div className="stk-bar">
          <Field label="Place">
            <Select
              label="Place"
              value={place}
              onChange={setPlace}
              options={me.locations
                .filter((location) => location.active)
                .map((location) => ({
                  value: `${location.type}:${location.id}`,
                  label: `${location.name}${location.type === 'warehouse' ? ' (warehouse)' : ''}${me.pending_by_place?.[location.id] ? ` · ${me.pending_by_place[location.id]} waiting` : ''}`,
                }))}
            />
          </Field>
        </div>
      )}
      {!shell && (
        <div className="stk-bar">
          <div className="stk-tabs">
            <Segmented value={tab} onChange={setTab} options={tabs} />
          </div>
          {!extra && (
            <div className="row" style={{ gap: 8 }}>
              <Button
                size="sm"
                variant="soft"
                onClick={() => setCount(true)}
                data-testid="stk-count-open"
                disabled={!here}
              >
                Count stock
              </Button>
              <Button
                size="sm"
                onClick={() => setReceive(true)}
                data-testid="stk-receive-open"
                disabled={!here}
              >
                Receive stock
              </Button>
            </div>
          )}
        </div>
      )}
      {me.role === 'admin' && !here && (
        <Callout tone="info">Add a branch or warehouse first.</Callout>
      )}
      {ctx &&
        (tab === 'stock' ? (
          <StockTab ctx={ctx} />
        ) : tab === 'transfers' ? (
          <TransfersTab ctx={ctx} />
        ) : tab === 'expiry' ? (
          <ExpiryTab ctx={ctx} />
        ) : tab === 'writeoffs' ? (
          <WriteOffsTab ctx={ctx} />
        ) : tab === 'receipts' ? (
          <ReceiptsTab ctx={ctx} />
        ) : tab === 'history' ? (
          <HistoryTab ctx={ctx} />
        ) : (
          extra?.render(ctx)
        ))}
      <ReceiveSheet
        open={receive}
        onClose={() => setReceive(false)}
        scope={ctx?.scope || {}}
        place={here?.name}
        onDone={bump}
      />
      <CountSheet
        open={count}
        onClose={() => setCount(false)}
        scope={ctx?.scope || {}}
        place={here?.name}
        canApprove={ctx?.role === 'admin'}
        autoLimit={ctx?.settings?.writeoff_limit || 0}
        onDone={bump}
      />
    </div>
  );
  if (!shell) return body;
  const ICON = {
    stock: 'box',
    transfers: 'truck',
    expiry: 'clock',
    writeoffs: 'trash',
    receipts: 'download',
    history: 'list',
  };
  const SUB = {
    stock: 'What is on the shelves right now. Count it, set minimums, or receive a delivery.',
    transfers: 'Requests from branches and stock on its way. Approve, send and receive here.',
    expiry: 'Batches that expire soon or already have.',
    writeoffs:
      'Damaged, lost or expired stock, and stock counts that found less, waiting for a decision.',
    receipts: 'Deliveries received from suppliers.',
    history: 'Every change to the stock, with who made it.',
  };
  const shellTabs = [
    ...extraTabs.filter((extraTab) => extraTab.first),
    ...tabs.filter(
      (currentTab) => !extraTabs.some((extraTab) => extraTab.value === currentTab.value),
    ),
    ...extraTabs.filter((extraTab) => !extraTab.first),
  ].map((item) => ({
    value: item.value,
    label: item.label.replace(/ \(\d+\)$/, ''),
    icon: item.icon || ICON[item.value] || 'box',
    badge: (item.label.match(/\((\d+)\)$/) || [])[1],
  }));
  return (
    <StaffShell
      place={here?.name || shell.place}
      kind={shell.kind}
      tabs={shellTabs}
      tab={tab}
      onTab={setTab}
      subtitle={extra ? extra.subtitle : SUB[tab]}
      actions={!extra ? actions : null}
    >
      {body}
    </StaffShell>
  );
}
