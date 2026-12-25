// Every half hour, asks Cloudflare about customer domains that are still waiting for their DNS record. When one starts to work
// the store is switched to it and the customer is emailed. Quiet while nothing changes: only the switch shows in Activity.
import { activateOwnDomain, readOwnDomain, waiting } from '../../../scripts/lib/ops/ownDomain.mjs';
import { forget, launch } from '../tasks.mjs';

export async function checkWaiting() {
  for (const rec of waiting()) {
    try {
      const result = await readOwnDomain(rec);
      if (result.justLive)
        launch(
          `Switch ${rec.name} to ${result.state.host}`,
          async (log) => {
            await activateOwnDomain({ ...rec, ownDomain: result.state }, log);
            forget(rec.slug);
          },
          rec.slug,
        );
    } catch {
      /* Cloudflare or the store was busy or unreachable: the next round tries again */
    }
  }
}
export const watchOwnDomains = (every = 30 * 60 * 1000) => setInterval(checkWaiting, every).unref();
