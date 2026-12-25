// The Console's own tuning file, console/console.config.json: how often the page asks for news. Read again on every page load,
// so an edit shows after a reload. A missing file, a bad number or an unknown name falls back to the default.
import { readFileSync } from 'node:fs';

const FILE = new URL('../console.config.json', import.meta.url);
const MIN_MS = 1000;

export const POLLING_DEFAULTS = {
  jobStatus: 5000, // a running task (log tray, store generator)
  storeLog: 5000, // the log panel of a store running on this computer
  approvals: 8000, // the approvals list
  contracts: 20000, // the contracts list
  contractPanel: 15000, // an open contract, waiting for a signature
  indexStatus: 20000, // search index building
  sessionCheck: 15000, // is the sign-in still valid
};

export const pollingConfig = () => {
  let given = {};
  try {
    given = JSON.parse(readFileSync(FILE, 'utf8')).polling || {};
  } catch {
    // no file or not valid JSON: the defaults
  }
  return Object.fromEntries(
    Object.entries(POLLING_DEFAULTS).map(([name, fallback]) => {
      const value = Number(given[name]);
      return [name, Number.isFinite(value) && value >= MIN_MS ? Math.round(value) : fallback];
    }),
  );
};
