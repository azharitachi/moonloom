// A store's features and limits as one tidy list: a row each with its state, a one-line summary and a button that opens the panel.
import React from 'react';
import { COURIER_NAMES, limitWord, taxLabel } from './boxes.jsx';
import {
  branchesFlow,
  fbrFlow,
  inboxFlow,
  integrationsFlow,
  limitsFlow,
  posFlow,
  rxFlow,
  restaurantFlow,
  appointmentsFlow,
  slotsFlow,
  taxFlow,
  teamFlow,
  warehouseFlow,
  whatsappFlow,
} from './settingsFlows.jsx';

function Row({ title, on, state, summary, button, onClick, disabled, warn, note }) {
  const pill = state || (on ? 'On' : 'Off');
  return (
    <div className="frow">
      <div className="frow-main">
        <div className="frow-t">
          <b>{title}</b>
          <span className={`pill ${warn ? 'soon' : on ? 'ok' : 'gray'}`}>{pill}</span>
        </div>
        <div className="small muted">{summary}</div>
        {note ? <div className="small frow-note">{note}</div> : null}
      </div>
      <button type="button" className="btn s" disabled={disabled} onClick={onClick}>
        {button}
      </button>
    </div>
  );
}
const count = (used, max) => `${used} of ${limitWord(max)}`;

export function LimitsRow({ item, text }) {
  const { limits } = text;
  const user = text.usage || {};
  if (!limits)
    return (
      <Row
        title="Store limits"
        state="Not set"
        warn
        summary="No limits are set, so this store can add as many products, categories and promotions as it likes."
        button="Set limits"
        onClick={() => limitsFlow(item, limits, text.requests)}
      />
    );
  const reached = [
    ['maxProducts', 'products'],
    ['maxCategories', 'categories'],
    ['maxPromotions', 'promotions'],
  ].some(([key, usage]) => limits[key] && user[usage] != null && user[usage] >= limits[key]);
  const summary = [
    `Products ${user.products ?? '–'} of ${limitWord(limits.maxProducts)}`,
    `categories ${user.categories ?? '–'} of ${limitWord(limits.maxCategories)}`,
    `promotions ${user.promotions ?? '–'} of ${limitWord(limits.maxPromotions)}`,
    `variants per product ${limits.maxVariants ? `up to ${limits.maxVariants}` : 'the usual maximum'}`,
    `shopper requests today ${text.requests?.today ?? 0} of ${limitWord(text.requests?.max || 0)}`,
  ].join(' · ');
  return (
    <Row
      title="Store limits"
      on
      state={reached ? 'Limit reached' : 'Set'}
      warn={reached}
      summary={summary}
      note={reached ? 'This store cannot add more of that until you raise the limit.' : ''}
      button="Change limits"
      onClick={() => limitsFlow(item, limits, text.requests)}
    />
  );
}
export function BranchesRow({ item, text }) {
  const mode = text.branches || { enabled: false, max: 0 };
  return (
    <Row
      title="Branches"
      on={mode.enabled}
      summary={
        mode.enabled
          ? `${count(text.usage?.branches ?? 0, mode.max)} branches. Orders go to the nearest branch with the items.`
          : 'Online-only store. Turn on for stores with physical shops (for example pharmacies).'
      }
      button={mode.enabled ? 'Change branches' : 'Turn on branches'}
      onClick={() => branchesFlow(item, mode)}
    />
  );
}
export function PosRow({ item, text }) {
  const mode = text.pos || { enabled: false, max: 0 };
  const hasBranches = !!text.branches?.enabled;
  let off = 'Off. Turn it on for stores whose branches sell at a counter.';
  if (!hasBranches) off = 'Off. The till needs branches: turn on branches first.';
  return (
    <Row
      title="Till (POS)"
      on={mode.enabled}
      summary={
        mode.enabled
          ? `${count(text.usage?.cashiers ?? 0, mode.max)} cashiers. The owner adds cashier logins under Admin → POS.`
          : off
      }
      button={mode.enabled ? 'Change till' : 'Turn on till'}
      disabled={!hasBranches && !mode.enabled}
      onClick={() => posFlow(item, mode)}
    />
  );
}
export function TeamRow({ item, text }) {
  const mode = text.team || { enabled: false, max: 0 };
  return (
    <Row
      title="Team (staff logins)"
      on={mode.enabled}
      summary={
        mode.enabled
          ? `${count(text.usage?.staff ?? 0, mode.max)} staff. The owner adds staff under Admin → Team.`
          : 'Off. Turn it on for stores whose owner wants staff to help in the admin.'
      }
      button={mode.enabled ? 'Change team' : 'Turn on team'}
      onClick={() => teamFlow(item, mode)}
    />
  );
}
export function TaxRow({ item, text }) {
  const content = text.tax || { mode: 'none' };
  const on = content.mode !== 'none';
  return (
    <Row
      title="Sales tax (Pakistan)"
      on={on}
      summary={
        on
          ? `${taxLabel(content)} · ${content.includes ? 'prices include tax' : 'tax added at checkout'}`
          : 'Off: no tax is shown. Choose federal (goods) or provincial (services) for stores that charge sales tax.'
      }
      button={on ? 'Change sales tax' : 'Set up sales tax'}
      onClick={() => taxFlow(item, content)}
    />
  );
}
export function FbrRow({ item, text }) {
  const entry = text.fbr || { enabled: false, mode: 'mock', tokens: {} };
  const tk = entry.tokens || {};
  const posOn = !!text.pos?.enabled;
  const word = (value) => (value ? 'saved' : 'not added');
  let off = 'Off. Turn it on for stores that must report till sales to FBR.';
  if (!posOn) off = 'Off. FBR invoicing is for the till: turn on the till first.';
  return (
    <Row
      title="FBR invoicing (Pakistan)"
      on={entry.enabled}
      summary={
        entry.enabled
          ? `${entry.mode === 'mock' ? 'Practice (no FBR contact)' : entry.mode} · fee ${entry.fee ? `Rs. ${entry.fee}` : 'none'} · sandbox token ${word(tk.sandbox)} · production token ${word(tk.production)}`
          : off
      }
      button={entry.enabled ? 'Change FBR' : 'Turn on FBR'}
      disabled={!posOn && !entry.enabled}
      onClick={() => fbrFlow(item, entry)}
    />
  );
}
export function WarehouseRow({ item, text }) {
  const mode = text.warehouses || { enabled: false, max: 0 };
  const hasBranches = !!text.branches?.enabled;
  let off = 'Off. Turn it on for stores with a central warehouse that supplies the branches.';
  if (!hasBranches) off = 'Off. Warehouses need branches: turn on branches first.';
  return (
    <Row
      title="Warehouses and stock"
      on={mode.enabled}
      summary={
        mode.enabled
          ? `${count(text.usage?.warehouses ?? 0, mode.max)} warehouses. Stock is received, requested and moved by transfers; every change is in the history.`
          : off
      }
      button={mode.enabled ? 'Change warehouses' : 'Turn on warehouses'}
      disabled={!hasBranches && !mode.enabled}
      onClick={() => warehouseFlow(item, mode)}
    />
  );
}
export function IntegrationsRow({ item, text }) {
  const index = text.integrations || { couriers: false, allowed: [], payments: false };
  return (
    <Row
      title="Couriers and payments"
      on={index.couriers || index.payments}
      state={index.couriers || index.payments ? 'On' : 'Manual'}
      summary={`${
        index.couriers
          ? `Couriers booked from the order with ${index.allowed.map((id) => COURIER_NAMES[id]).join(', ')}`
          : 'Couriers by hand (staff type the tracking id)'
      } · online payments ${index.payments ? 'on (JazzCash)' : 'off'}`}
      button="Change"
      onClick={() => integrationsFlow(item, index)}
    />
  );
}
export function RxRow({ item, text }) {
  const on = !!text.rx?.enabled;
  return (
    <Row
      title="Prescriptions"
      on={on}
      summary={
        on
          ? 'Products can need a prescription; a pharmacist approves it before the order is confirmed.'
          : 'Off. Turn it on for pharmacies that sell prescription-only medicines.'
      }
      button={on ? 'Change prescriptions' : 'Turn on prescriptions'}
      onClick={() => rxFlow(item, on)}
    />
  );
}
export function RestaurantRow({ item, text }) {
  const on = !!text.restaurant?.enabled;
  return (
    <Row
      title="Restaurant"
      on={on}
      summary={
        on
          ? 'A menu instead of stock: items are available or not, the store has a Menu page (Admin → Menu) and can open or close its kitchen.'
          : 'Off. Turn it on for restaurants and cafes whose food is prepared when ordered.'
      }
      button={on ? 'Change restaurant' : 'Turn on restaurant'}
      onClick={() => restaurantFlow(item, on)}
    />
  );
}
export function AppointmentsRow({ item, text }) {
  const on = !!text.appointments?.enabled;
  return (
    <Row
      title="Appointments"
      on={on}
      summary={
        on
          ? 'Services are booked at a time with a person (salon, spa, car wash, clinic). The store has Calendar and Team and services pages, and customers book at /book.'
          : 'Off. Turn it on for salons, spas, barbers, car washes and other businesses that work by appointment.'
      }
      button={on ? 'Change appointments' : 'Turn on appointments'}
      onClick={() => appointmentsFlow(item, on)}
    />
  );
}
export function SlotsRow({ item, text }) {
  const on = !!text.slots?.enabled;
  return (
    <Row
      title="Time slots"
      on={on}
      summary={
        on
          ? 'Shoppers choose a delivery or pickup time at checkout; the store sets its weekly windows in Admin → Time slots.'
          : 'Off. Turn it on for stores that deliver or hand over in time windows (groceries, flowers, cakes).'
      }
      button={on ? 'Change time slots' : 'Turn on time slots'}
      onClick={() => slotsFlow(item, on)}
    />
  );
}
export function InboxRow({ item, text }) {
  const cur = text.inbox || { enabled: false, retentionDays: 30 };
  return (
    <Row
      title="Messages"
      on={cur.enabled}
      summary={
        cur.enabled
          ? `Shoppers write to the store from their account; staff answer in Admin → Messages. Closed conversations are ${cur.retentionDays ? `deleted after ${cur.retentionDays} days` : 'deleted when closed'}.`
          : 'Off. Turn it on to let shoppers message the store.'
      }
      button={cur.enabled ? 'Messages settings' : 'Turn on messages'}
      onClick={() => inboxFlow(item, cur)}
    />
  );
}

export function WhatsappRow({ item, text }) {
  const cur = text.whatsapp || { enabled: false, balance: 0, carried: 0, added: 0, used: 0 };
  return (
    <Row
      title="WhatsApp messages"
      on={cur.enabled}
      warn={cur.enabled && cur.balance < 1}
      summary={
        cur.enabled
          ? `Order messages go to shoppers who ask for them. ${cur.balance} credit${cur.balance === 1 ? '' : 's'} left (${cur.carried} carried over, ${cur.added} added and ${cur.used} used in ${cur.month || 'this month'}). One credit is one message.`
          : 'Off. Turn it on for stores that want to message shoppers on WhatsApp. The store pays through credits that carry over from month to month.'
      }
      note={
        cur.enabled && cur.balance < 1
          ? 'Out of credits: no messages go out until the store buys more.'
          : ''
      }
      button={cur.enabled ? 'Credits and settings' : 'Turn on WhatsApp'}
      onClick={() => whatsappFlow(item, cur)}
    />
  );
}
