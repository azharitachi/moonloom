# Console: from plain scripts to React (1.24.0)

The Console page used to be `console/ui/index.html` plus numbered global scripts. It is now a React app in `web/src/console/`, built by `npm run build:console` into `console/ui/dist` (two pages: `console.html` and `member.html`, the small page a free account sees). The server picks the page by who is signed in.

Kept the same on purpose: the CSS, element ids and classes, `data-testid`s, hash links (emailed links still work), the one-time `#key` sign-in, step-up codes, approvals for sales partners, idle sign-out. `/sign/<token>` pages are still rendered by the server.

| Old script | Now |
| --- | --- |
| 09-overview | `pages/Overview.jsx` |
| store page and tabs | `pages/OneStore.jsx`, `pages/store/*Tab.jsx` (Subscription redesigned) |
| side by side | `pages/SideBySide.jsx` |
| add a store | `pages/AddStore.jsx` |
| setup, billing, commissions | `pages/Setup.jsx`, `Billing.jsx`, `Commissions.jsx` |
| contracts and handovers | `pages/Contracts.jsx`, `flows/contractFlows.jsx`, `flows/flowPanels.jsx` |
| people, access, agreements, sign-ups | `pages/People.jsx`, `Access.jsx`, `Agreements.jsx`, `Signups.jsx` |
| approvals, activity, caches | `pages/Approvals.jsx`, `Activity.jsx`, `Caches.jsx` |
| free-account page (18-member) | `member/Member.jsx`, entry `memberMain.jsx` |
| palette, panels, dialogs, toasts | `ui/*` |

`npm run e2e:console` (75 checks) covers every screen; a free account has its own section.
