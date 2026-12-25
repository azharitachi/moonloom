// Neon (hosted Postgres): one project the operator names in Setup, one database per store inside it.
// Needs a Neon API key (Neon console -> Account settings -> API keys).
import { UserError } from '../../../scripts/lib/subscription-core.mjs';

const API = process.env.NEON_API_BASE || 'https://console.neon.tech/api/v2'; // the override is for tests
const fail = (match) => {
  throw new UserError(match);
};

export const cleanProject = (text) =>
  String(text || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 64);
const dbNameFor = (slug) =>
  String(slug)
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'store';

async function neon(key, method, path, body) {
  let res;
  let json = {};
  try {
    res = await fetch(API + path, {
      method,
      headers: {
        authorization: `Bearer ${key}`,
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    json = await res.json().catch(() => ({}));
  } catch (error) {
    fail(
      `Could not reach Neon (${String(error.message).split('\n')[0]}). Check this computer's internet connection.`,
    );
  }
  if (!res.ok) {
    const msg = json?.message || `HTTP ${res.status}`;
    if (res.status === 401 || res.status === 403)
      fail(
        `Neon did not accept the API key (${msg}). Make a new key in Neon (Account settings → API keys) and save it in Setup.`,
      );
    const error = new UserError(`Neon said: ${msg}`);
    error.status = res.status;
    throw error;
  }
  return json;
}

export async function checkKey(key) {
  if (!key) fail('Save the Neon API key first.');
  const currentNeon = await neon(key, 'GET', '/projects?limit=1');
  return { ok: true, projects: (currentNeon.projects || []).length };
}

// Finds the project by its exact name, or creates it. Returns { projectId, branchId, role, created }.
async function ensureProject(key, name, log = () => {}) {
  name = cleanProject(name);
  if (!name) fail('Enter the Neon project name in Setup first.');
  let created = false;
  let project;
  const found = await neon(key, 'GET', `/projects?search=${encodeURIComponent(name)}&limit=100`);
  project = (found.projects || []).find((currentProject) => currentProject.name === name);
  if (!project) {
    log(`Creating the Neon project "${name}"…`);
    project = (await neon(key, 'POST', '/projects', { project: { name } })).project;
    created = true;
  }
  const branches = (await neon(key, 'GET', `/projects/${project.id}/branches`)).branches || [];
  const branch =
    branches.find((currentBranch) => currentBranch.default || currentBranch.primary) || branches[0];
  if (!branch) fail('The Neon project has no branch.');
  const roles =
    (await neon(key, 'GET', `/projects/${project.id}/branches/${branch.id}/roles`)).roles || [];
  const role = (
    roles.find((currentRole) => !currentRole.protected && currentRole.name === 'neondb_owner') ||
    roles.find((currentRole) => !currentRole.protected) ||
    roles[0]
  )?.name;
  if (!role) fail('The Neon project has no database user.');
  return { projectId: project.id, branchId: branch.id, role, created };
}

// A database named after the store, inside the project. An existing one with that name is reused (a retry). Returns { url, created, name }.
export async function ensureDatabase(key, projectName, slug, log = () => {}) {
  const project = await ensureProject(key, projectName, log);
  const name = dbNameFor(slug);
  const base = `/projects/${project.projectId}/branches/${project.branchId}/databases`;
  const have = ((await neon(key, 'GET', base)).databases || []).some(
    (database) => database.name === name,
  );
  if (!have) {
    log(`Creating the database "${name}" in Neon…`);
    await neon(key, 'POST', base, { database: { name, owner_name: project.role } });
  } else log(`Using the existing Neon database "${name}".`);
  const params = new URLSearchParams({
    branch_id: project.branchId,
    database_name: name,
    role_name: project.role,
    pooled: 'true',
  });
  const url = (await neon(key, 'GET', `/projects/${project.projectId}/connection_uri?${params}`))
    .uri;
  if (!url) fail('Neon did not return a connection string.');
  return { url, created: !have, name, projectId: project.projectId, branchId: project.branchId };
}

export async function removeDatabase(key, projectName, slug) {
  const project = await ensureProject(key, projectName);
  await neon(
    key,
    'DELETE',
    `/projects/${project.projectId}/branches/${project.branchId}/databases/${dbNameFor(slug)}`,
  );
}

// Where a store's data lives in Neon, so the Console can say which branch to restore by hand. Read-only.
export async function locateBranch(key, projectId) {
  const branches = (await neon(key, 'GET', `/projects/${projectId}/branches`)).branches || [];
  const place = branches.find((branch) => branch.default || branch.primary) || branches[0];
  return place
    ? { branchId: place.id, branchName: place.name || '' }
    : { branchId: '', branchName: '' };
}
