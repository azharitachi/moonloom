// Sends a request to the group of routes that answers it.
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import { setupRoutes } from './setup.mjs';
import { activityRoutes } from './activity.mjs';
import { teamRoutes } from './team.mjs';
import { contractRoutes } from './contracts.mjs';
import { inviteRoutes } from './invites.mjs';
import { approvalRoutes } from './approvals.mjs';
import { billingRoutes } from './billing.mjs';
import { storeRoutes } from './stores.mjs';
import { cacheRoutes } from './caches.mjs';
import { NOT_HANDLED } from '../errors.mjs';

const ROUTE_GROUPS = [
  setupRoutes,
  activityRoutes,
  teamRoutes,
  contractRoutes,
  inviteRoutes,
  approvalRoutes,
  billingRoutes,
  storeRoutes,
  cacheRoutes,
];

export async function handle(method, path, body, query) {
  const request = { method, path, body, query, m: (re) => path.match(re) };
  for (const routes of ROUTE_GROUPS) {
    const answer = await routes(request);
    if (answer !== NOT_HANDLED) return answer;
  }
  throw new UserError('Not found.');
}
