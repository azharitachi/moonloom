// A Neon Postgres database for one store, created on request.
import { loadSettings } from '../customers.mjs';
import { checkKey as checkNeonKey, ensureDatabase } from '../../../console/server/lib/neon.mjs';
import { fail } from './shared.mjs';

// ---- Neon: a database for one store, created on request ---------------------------------------------------------------
export async function checkNeonSettings(key, project) {
  const neonKey = await checkNeonKey(key);
  return {
    ok: true,
    project: String(project || '').trim() || '',
    note: project
      ? 'The project is created the first time a store needs it, or reused if it already exists.'
      : 'Enter a project name to finish.',
    ...neonKey,
  };
}

export async function neonUrlFor(slug, log) {
  const st = loadSettings();
  if (!st.neonKey || !st.neonProject)
    fail('Save the Neon API key and project name in Setup first.');
  return ensureDatabase(st.neonKey, st.neonProject, slug, log);
}
