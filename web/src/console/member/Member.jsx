import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { api } from '../lib/api.js';
import { fmt, fmtDay } from '../lib/format.js';
import Field, { Radio } from '../ui/Field.jsx';
import Host, { TopBar } from '../ui/Host.jsx';
import Icon from '../ui/Icon.jsx';
import { ModeButton } from '../ui/Shell.jsx';
import { SideHead, confirmBox, copyText, failBox } from '../ui/dialogs.jsx';
import { panel, toast } from '../ui/ui.js';

// the page a free account sees: the same look and parts as the Console (cards, pills, side panels, toasts); it only offers this
// person's own store
const SHARED_KEY = 'ml_store_shared';
const DAY = 86400000;
const number = (value) => Number(value).toLocaleString();
const help = (data) =>
  data.support.way ? `${data.support.name}: ${data.support.way}` : data.support.name;
const wait = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const shared = () => {
  try {
    return localStorage.getItem(SHARED_KEY) === '1';
  } catch {
    return false;
  }
};
const markShared = () => {
  try {
    localStorage.setItem(SHARED_KEY, '1');
  } catch {
    /* not remembered in private mode */
  }
};

// ---- small parts ----
function Meter({ label, used, limit }) {
  const known = used != null;
  const share = known ? Math.min(1, used / limit) : 0;
  let kind = '';
  if (share >= 1) kind = 'bad';
  else if (share >= 0.8) kind = 'soon';
  return (
    <div style={{ marginTop: 14 }}>
      <div className="row">
        <b>{label}</b>
        <span className="sp" />
        <span className="muted small">
          {known ? `${number(used)} of ${number(limit)}` : `up to ${number(limit)}`}
        </span>
      </div>
      <div className={`thread ${kind}`}>
        <i style={{ width: `${Math.round(share * 100)}%` }} />
      </div>
    </div>
  );
}
function Step({ done, title, text, link }) {
  return (
    <div className="check">
      <span
        className={`ic ${done ? 'y' : ''}`}
        style={done ? undefined : { background: 'var(--soft)', color: 'var(--mute)' }}
      >
        {done ? '✓' : ''}
      </span>
      <div style={{ flex: 1 }}>
        <b>{title}</b>
        <div className="small muted">{text}</div>
      </div>
      {link && !done ? (
        <a className="btn" href={link} target="_blank" rel="noopener noreferrer">
          Do it
        </a>
      ) : null}
    </div>
  );
}

// ---- the screens of Your store ----
const minutes = (since) => {
  const seconds = Math.max(0, Math.round((Date.now() - since) / 1000));
  return seconds < 60 ? `${seconds} seconds` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
};
function SettingUp({ progress }) {
  const stages = progress?.stages || [];
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((count) => count + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div>
      <div className="head">
        <div>
          <h1>Setting up your store</h1>
          <p className="lead">
            This can take a few minutes. The database is the slowest part. You can leave this page
            and come back: it keeps going.
          </p>
        </div>
      </div>
      <div className="card">
        <div className="row">
          <b>What is happening now</b>
          <span className="sp" />
          {progress?.since ? (
            <span className="pill info">{`Running for ${minutes(progress.since)}`}</span>
          ) : null}
        </div>
        <div style={{ marginTop: 6 }}>
          {stages.length ? (
            stages.map((stage) => (
              <div className="check" key={stage.label}>
                {stage.state === 'now' ? (
                  <span
                    style={{
                      width: 26,
                      height: 26,
                      display: 'grid',
                      placeItems: 'center',
                      flex: 'none',
                    }}
                  >
                    <span className="spin" />
                  </span>
                ) : (
                  <span
                    className={`ic ${stage.state === 'done' ? 'y' : ''}`}
                    style={
                      stage.state === 'done'
                        ? undefined
                        : { background: 'var(--soft)', color: 'var(--mute)' }
                    }
                  >
                    {stage.state === 'done' ? '✓' : ''}
                  </span>
                )}
                <div style={stage.state === 'next' ? { color: 'var(--mute)' } : undefined}>
                  <b>{stage.label}</b>
                </div>
              </div>
            ))
          ) : (
            <div className="check">
              <span className="spin" />
              <b>Starting</b>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Failed({ message }) {
  return (
    <div className="notice bad" style={{ marginBottom: 16 }}>
      <b>Your store could not be set up. </b>
      {message || 'Please try again.'} Nothing was charged.
    </div>
  );
}

function CreatePanel({ data, close, started }) {
  const [name, setName] = useState('');
  const [look, setLook] = useState(data.looks[0]?.id || 'general');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setError('');
    setBusy(true);
    try {
      const { job } = await api('POST', '/api/member/stores', { name, preset: look });
      close();
      started(job);
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  };
  return (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>Create your store</h2>
      </SideHead>
      <p
        className="muted"
        style={{ margin: '0 0 4px' }}
      >{`Free for ${data.plan.trialMonths} month.`}</p>
      <Field label="Store name">
        <input
          type="text"
          maxLength={40}
          placeholder="e.g. Ayesha Boutique"
          autoComplete="off"
          data-testid="member-name"
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <b>What do you sell?</b>
      {data.looks.map((item) => (
        <Radio
          key={item.id}
          name="look"
          value={item.id}
          title={item.name}
          desc={item.description}
          checked={item.id === look}
          onChange={() => setLook(item.id)}
        />
      ))}
      {error ? <div className="notice bad">{error}</div> : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close()}>
          Cancel
        </button>
        <button
          type="button"
          className="btn p"
          data-testid="member-go"
          disabled={busy}
          onClick={go}
        >
          Create your store
        </button>
      </div>
    </>
  );
}

function Empty({ data, started }) {
  const { plan } = data;
  const included = [
    [plan.maxProducts, 'products'],
    [plan.maxVariants, 'sizes or colours per product'],
    [plan.maxCategories, 'categories'],
    [plan.maxPromotions, 'promotions'],
  ];
  return (
    <div>
      <div className="head">
        <div>
          <h1>Make your online store</h1>
          <p className="lead">
            {`Free for ${plan.trialMonths} month. Orders, discounts and your own look are all included. Your store is ready in about a minute.`}
          </p>
        </div>
      </div>
      <div className="card">
        <b>Your free month includes</b>
        <div className="grid2" style={{ marginTop: 14 }}>
          {included.map(([amount, label]) => (
            <div key={label}>
              <div className="stat">{number(amount)}</div>
              <div className="muted">{label}</div>
            </div>
          ))}
        </div>
        <div className="row" style={{ marginTop: 18 }}>
          <button
            type="button"
            className="btn p"
            data-testid="member-create"
            onClick={() =>
              panel((close) => <CreatePanel data={data} close={close} started={started} />)
            }
          >
            Create your store
          </button>
        </div>
      </div>
    </div>
  );
}

function Unfinished({ data, shop, removed }) {
  const remove = async () => {
    const sure = await confirmBox(
      'Remove this and try again?',
      `This removes “${shop.name}”, which was never finished, and anything that was started for it. Then you can create your store again, with the same name or a new one.`,
      'Remove and try again',
      true,
    );
    if (!sure) return;
    try {
      const { job } = await api('POST', `/api/member/stores/${shop.slug}/remove`);
      toast('Removing…');
      for (;;) {
        await wait(2000);

        const progress = await api('GET', `/api/member/jobs/${job}`);
        if (progress.status !== 'running') {
          if (progress.status === 'failed') throw new Error(progress.message);
          break;
        }
      }
      await removed();
      toast('Removed. You can create your store again.');
    } catch (problem) {
      await failBox(problem);
    }
  };
  return (
    <div>
      <div className="head">
        <div>
          <h1>{shop.name}</h1>
          <p className="lead">This store was not finished.</p>
        </div>
      </div>
      <div className="card">
        <b>Your store did not finish setting up</b>
        <p className="muted" style={{ margin: '6px 0 14px' }}>
          {`It has no web address yet, so shoppers cannot visit it. Open Activity to see where it stopped. You can remove it and try again, or contact ${help(data)}.`}
        </p>
        <div className="row">
          <button type="button" className="btn p" data-testid="member-remove" onClick={remove}>
            Remove this and try again
          </button>
          <Link className="btn" to="/activity">
            See Activity
          </Link>
        </div>
      </div>
    </div>
  );
}

function StoreView({ data, redraw }) {
  const shop = data.stores[0];
  const { plan } = data;
  const used = shop.used || {};
  const left = shop.daysLeft;
  const total = shop.startedAt
    ? Math.max(1, (Date.parse(shop.endsAt) - Date.parse(shop.startedAt)) / DAY)
    : plan.trialMonths * 30;
  const ended = shop.endsAt && left <= 0;
  let tone = '';
  if (ended || left <= 3) tone = 'bad';
  else if (left <= 7) tone = 'soon';
  const link = shop.url;
  const message = `Visit my new online store: ${link}`;
  const steps = [
    [true, 'Your store is open', `Shoppers can visit it at ${link.replace(/^https?:\/\//, '')}.`],
    [
      (used.products ?? 0) > 0,
      'Add your first product',
      'Add a photo, a price and a short description.',
      `${shop.adminUrl}/products`,
    ],
    [
      (used.categories ?? 0) > 0,
      'Make a category',
      'Group products, for example “Dresses” or “Shoes”.',
      `${shop.adminUrl}/categories`,
    ],
    [
      (used.promotions ?? 0) > 0,
      'Create a discount',
      'A promotion brings shoppers back.',
      `${shop.adminUrl}/promotions`,
    ],
    [
      shared(),
      'Tell your first customers',
      'Send your store link to friends, family and your WhatsApp contacts.',
    ],
  ];
  const done = steps.filter(([ok]) => ok).length;
  return (
    <div>
      <div className="head">
        <div>
          <h1>{shop.name}</h1>
          <p className="lead">
            {shop.live ? 'Your store is open for shoppers.' : 'Your store is getting ready.'}
          </p>
        </div>
        <span className="sp" />
        {shop.url ? (
          <a className="btn" href={shop.url} target="_blank" rel="noopener noreferrer">
            Open your store
          </a>
        ) : null}
        {shop.adminUrl ? (
          <a className="btn p" href={shop.adminUrl} target="_blank" rel="noopener noreferrer">
            Open admin
          </a>
        ) : null}
      </div>
      {shop.endsAt ? (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="row">
            <div>
              <div className="stat">
                {Math.max(0, left)} <small>{left === 1 ? 'day left' : 'days left'}</small>
              </div>
              <div className="muted" style={{ marginTop: 6 }}>
                {ended
                  ? `Your free month ended on ${fmtDay(shop.endsAt)}.`
                  : `Your free month ends on ${fmtDay(shop.endsAt)}.`}
              </div>
            </div>
            <span className="sp" />
            <span className="pill gray">Free month</span>
          </div>
          <div className="big-thread">
            <div className={`thread ${tone}`}>
              <i
                style={{ width: `${Math.round(Math.min(1, Math.max(0, left) / total) * 100)}%` }}
              />
            </div>
          </div>
          <p className="muted" style={{ margin: '12px 0 0' }}>
            {ended
              ? `To keep your store, contact ${help(data)}.`
              : `Want to keep your store after the free month? Contact ${help(data)}.`}
          </p>
        </div>
      ) : null}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row">
          <b>Get your store ready</b>
          <span className="sp" />
          <span
            className={`pill ${done === steps.length ? 'ok' : 'gray'}`}
          >{`${done} of ${steps.length} done`}</span>
        </div>
        <div style={{ marginTop: 6 }}>
          {steps.map(([ok, title, text, to]) => (
            <Step key={title} done={ok} title={title} text={text} link={to} />
          ))}
        </div>
      </div>
      <div className="card" style={{ marginBottom: 16 }}>
        <b>Share your store</b>
        <p className="muted" style={{ margin: '6px 0 12px' }}>
          {link}
        </p>
        <div className="row">
          <button
            type="button"
            className="btn"
            onClick={async () => {
              await copyText(link);
              markShared();
              toast('Link copied.');
              redraw();
            }}
          >
            Copy link
          </button>
          <a
            className="btn"
            href={`https://wa.me/?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              markShared();
              setTimeout(redraw, 300);
            }}
          >
            Share on WhatsApp
          </a>
        </div>
      </div>
      <div className="card">
        <b>What you have used</b>
        <Meter label="Products" used={used.products} limit={plan.maxProducts} />
        <Meter label="Categories" used={used.categories} limit={plan.maxCategories} />
        <Meter label="Promotions" used={used.promotions} limit={plan.maxPromotions} />
        <p className="muted small" style={{ margin: '14px 0 0' }}>
          {`Each product can have up to ${number(plan.maxVariants)} sizes or colours. Need more? Contact ${help(data)}.`}
        </p>
      </div>
      <p className="muted small" style={{ marginTop: 14 }}>
        {`Your admin login was emailed to ${shop.adminEmail}.`}
      </p>
    </div>
  );
}

// ---- Activity ----
const MARK = { done: ['ok', 'Done'], running: ['info', 'Working'], problem: ['bad', 'Problem'] };
function Activity() {
  const [tasks, setTasks] = useState(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    let timer;
    api('GET', '/api/member/activity').then((out) => {
      if (!live) return;
      setTasks(out.tasks);
      if (out.tasks.some((task) => task.status === 'running'))
        timer = setTimeout(() => setRound((count) => count + 1), 4000);
    });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [round]);
  return (
    <div>
      <div className="head">
        <div>
          <h1>Activity</h1>
          <p className="lead">What we did for your account, newest first.</p>
        </div>
      </div>
      {tasks === null ? <span className="skel" /> : null}
      {tasks?.length
        ? tasks.map((task) => (
            <div className="card" style={{ marginBottom: 12 }} key={`${task.at}-${task.title}`}>
              <div className="row">
                <b>{task.title}</b>
                <span className="sp" />
                <span className={`pill ${MARK[task.status][0]}`}>{MARK[task.status][1]}</span>
              </div>
              <div className="muted small" style={{ margin: '4px 0 8px' }}>
                {`${task.at ? fmt(task.at) : ''}${
                  task.took != null
                    ? ` · took ${task.took < 90 ? `${task.took} seconds` : `${Math.round(task.took / 60)} minutes`}`
                    : ''
                }`}
              </div>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {task.steps.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          ))
        : null}
      {tasks && !tasks.length ? (
        <div className="empty">
          <h2>Nothing here yet</h2>
          <p>When you create your store, each step shows up here.</p>
        </div>
      ) : null}
    </div>
  );
}

// ---- following a set-up that is running (survives a reload: the server remembers it) ----
function Home({ data, reload }) {
  const [progress, setProgress] = useState(null);
  const [failure, setFailure] = useState('');
  const [job, setJob] = useState(data.settingUp || '');
  const [, redraw] = useState(0);
  const watching = useRef('');
  useEffect(() => {
    if (!job || watching.current === job) return undefined;
    watching.current = job;
    let live = true;
    (async () => {
      try {
        for (;;) {
          await wait(2000);
          if (!live) return;

          const now = await api('GET', `/api/member/jobs/${job}`);
          if (now.status !== 'running') {
            setFailure(now.status === 'failed' ? now.message || 'Please try again.' : '');
            break;
          }
          setProgress(now);
        }
      } catch (problem) {
        setFailure(problem.message);
      }
      if (!live) return;
      watching.current = '';
      setJob('');
      await reload();
    })();
    return () => {
      live = false;
      watching.current = '';
    };
  }, [job, reload]);
  if (job) return <SettingUp progress={progress} />;
  const shop = data.stores[0];
  return (
    <>
      {failure ? <Failed message={failure} /> : null}
      {!shop ? (
        <Empty
          data={data}
          started={(started) => {
            setFailure('');
            setJob(started);
          }}
        />
      ) : null}
      {shop && !shop.url ? (
        <Unfinished
          data={data}
          shop={shop}
          removed={async () => {
            setFailure('');
            await reload();
          }}
        />
      ) : null}
      {shop?.url ? <StoreView data={data} redraw={() => redraw((count) => count + 1)} /> : null}
    </>
  );
}

export default function Member() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const reload = async () => {
    try {
      setData(await api('GET', '/api/member'));
    } catch (problem) {
      setError(problem.message);
    }
  };
  useEffect(() => {
    reload();
  }, []);
  useEffect(() => {
    setOpen(false);
  }, [location]);
  useEffect(() => {
    document.body.classList.toggle('nav-open', open);
    return () => document.body.classList.remove('nav-open');
  }, [open]);
  const logo = (size) => (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="11.5" fill="#20244A" />
      <path d="M15 4.2a8 8 0 1 0 4.8 12.4A6.6 6.6 0 0 1 15 4.2z" fill="#F4D58D" />
    </svg>
  );
  let body = <span className="skel" />;
  if (error) body = <div className="notice bad">{error}</div>;
  else if (data)
    body = (
      <Routes>
        <Route path="activity" element={<Activity />} />
        <Route path="*" element={<Home data={data} reload={reload} />} />
      </Routes>
    );
  return (
    <>
      <TopBar />
      <header className="mbar" id="mbar">
        <button
          id="menuBtn"
          type="button"
          className="mbtn"
          aria-label="Open the menu"
          aria-expanded={open}
          aria-controls="aside"
          onClick={() => setOpen(!open)}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            width="22"
            height="22"
          >
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <span className="mtitle">{logo(24)} eStore Operations</span>
        <span />
      </header>
      <div id="scrim" role="presentation" onClick={() => setOpen(false)} />
      <div className="app">
        <aside id="aside">
          <div className="brand">
            {logo(30)} eStore Operations
            <button
              type="button"
              className="mclose"
              id="menuClose"
              aria-label="Close the menu"
              onClick={() => setOpen(false)}
            >
              ✕
            </button>
          </div>
          <nav className="nav" id="nav">
            <NavLink to="/" end className={({ isActive }) => (isActive ? 'on' : '')}>
              <Icon name="home" />
              Your store
            </NavLink>
            <NavLink to="/activity" className={({ isActive }) => (isActive ? 'on' : '')}>
              <Icon name="text" />
              Activity
            </NavLink>
          </nav>
          <ModeButton />
          <div className="ver" id="ver">
            {data?.email || ''} ·{' '}
            <a
              href="#"
              onClick={async (event) => {
                event.preventDefault();
                await fetch('/_auth/logout', { method: 'POST' });
                window.location.reload();
              }}
            >
              Sign out
            </a>
          </div>
        </aside>
        <main id="main">{body}</main>
      </div>
      <Host withTray={false} />
    </>
  );
}
