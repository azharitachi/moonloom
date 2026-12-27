// Routes: one running task, and everything done to a single store.
import { findCustomer, updateCustomer } from '../../../scripts/lib/customers.mjs';
import { actorStore } from '../lib/actor.mjs';
import * as ops from '../../../scripts/lib/ops/index.mjs';
import * as local from '../lib/local.mjs';
import * as gen from '../../../scripts/gen/run.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import * as ct from '../lib/contracts.mjs';
import { WHOLE } from '../lib/joblocks.mjs';
import { forget, jobs, launch, publicRec, statusOf } from '../tasks.mjs';
import { nudged, seen, unknownStore } from '../access.mjs';
import { NOT_HANDLED } from '../errors.mjs';

// One task, and everything done to one store.
export async function storeRoutes({ method, path, body, query, m: match }) {
  let result;
  if ((result = match(/^\/api\/jobs\/([a-f0-9]+)$/)) && method === 'GET') {
    const innerIndex = jobs.get(result[1]);
    if (!innerIndex) throw new UserError('Unknown task.');
    const from = Number(query.get('from') || 0);
    return {
      id: innerIndex.id,
      title: innerIndex.title,
      status: innerIndex.status,
      lines: innerIndex.lines.slice(from),
      next: innerIndex.lines.length,
      result: innerIndex.result,
      error: innerIndex.error,
    };
  }
  if ((result = match(/^\/api\/customers\/([a-z0-9-]+)(?:\/([a-z-]+))?$/))) {
    if (!(await seen()).customers.some((customer) => customer.slug === result[1]))
      throw unknownStore();
    const rec = await findCustomer(result[1]);
    const act = result[2];
    const startJob = (title, fn) => launch(title, fn, rec.slug); // one task per store at a time
    if (method === 'GET' && !act)
      return {
        customer: publicRec(rec),
        status: await statusOf(rec, query.get('fresh') === '1'),
        support: {
          name: rec.support_name,
          email: rec.support_email,
          phone: rec.support_phone,
          whatsapp: rec.support_whatsapp,
          hours: rec.support_hours,
        },
      };
    if (method === 'POST' && act === 'preview')
      return ops.changeSubscription(rec, body.action, { ...body, dry: true });
    if (method === 'GET' && act === 'history') return { history: await ops.history(rec) };
    if (method === 'POST' && act === 'update')
      return {
        job: startJob(`Update ${rec.name}`, async (log) => {
          const deploy = await ops.deploy(rec, log);
          forget(rec.slug);
          return deploy;
        }),
      };
    if (method === 'POST' && act === 'rollback')
      return {
        job: startJob(`Roll back ${rec.name}`, async (log) => {
          const rollback = await ops.rollback(rec, { database: !!body.database }, log);
          forget(rec.slug);
          return rollback;
        }),
      };
    if (method === 'POST' && act === 'copy-photos')
      return {
        job: startJob(`Copy photos of ${rec.name} to live storage`, (log) =>
          ops.recopyMedia(rec, log),
        ),
      };
    if (method === 'POST' && act === 'database')
      return { job: startJob(`Update database of ${rec.name}`, (log) => ops.migrate(rec, log)) };
    if (method === 'POST' && act === 'generator') return gen.describe(rec, ops, body);
    if (method === 'POST' && act === 'generate')
      return {
        job: startJob(`Make test data in ${rec.name}`, async (log) => {
          const generator = await gen.runGenerator(rec, body, log, { ops, local });
          forget(rec.slug);
          return generator;
        }),
      };
    if (method === 'POST' && act === 'reset-password')
      return {
        job: startJob(`Reset admin password of ${rec.name}`, (log) =>
          ops.resetAdminPassword(rec, log, body.email || ''),
        ),
      };
    if (method === 'POST' && ['extend', 'set', 'expire', 'support'].includes(act)) {
      return {
        job: startJob(
          `${{ extend: 'Renew', set: 'Set end date of', expire: 'Switch off', support: 'Save support contact of' }[act]} ${rec.name}`,
          async (log) => {
            const changeSubscription = await ops.changeSubscription(rec, act, body, log);
            forget(rec.slug);
            return changeSubscription;
          },
        ),
      };
    }
    if (method === 'POST' && act === 'limits')
      return {
        job: startJob(`Save limits of ${rec.name}`, async (log) => {
          const changeLimits = await ops.changeLimits(rec, body, log);
          forget(rec.slug);
          return changeLimits;
        }),
      };
    if (method === 'POST' && act === 'integrations')
      return {
        job: startJob(`Couriers and payments of ${rec.name}`, async (log) => {
          const changeIntegrations = await ops.changeIntegrations(rec, body, log);
          forget(rec.slug);
          return changeIntegrations;
        }),
      };
    if (method === 'POST' && act === 'inbox')
      return {
        job: startJob(`Messages of ${rec.name}`, async (log) => {
          const changeInbox = await ops.changeInbox(rec, body, log);
          forget(rec.slug);
          return changeInbox;
        }),
      };
    if (method === 'POST' && act === 'slots')
      return {
        job: startJob(`Time slots of ${rec.name}`, async (log) => {
          const changeSlots = await ops.changeSlots(rec, body, log);
          forget(rec.slug);
          return changeSlots;
        }),
      };
    if (method === 'POST' && act === 'whatsapp')
      return {
        job: startJob(`WhatsApp of ${rec.name}`, async (log) => {
          const changeWhatsapp = await ops.changeWhatsapp(rec, body, log);
          forget(rec.slug);
          return changeWhatsapp;
        }),
      };
    if (method === 'POST' && act === 'open-admin') {
      // a one-time sign-in to this store's admin; the page opens the store with the code in the address "#" part
      const who = actorStore.getStore()?.email || 'Console';
      return ops.openAsAdmin(rec, who);
    }
    if (method === 'POST' && act === 'restaurant')
      return {
        job: startJob(`Restaurant type of ${rec.name}`, async (log) => {
          const changeRestaurant = await ops.changeRestaurant(rec, body, log);
          forget(rec.slug);
          return changeRestaurant;
        }),
      };
    if (method === 'POST' && act === 'appointments')
      return {
        job: startJob(`Appointments of ${rec.name}`, async (log) => {
          const changeAppointments = await ops.changeAppointments(rec, body, log);
          forget(rec.slug);
          return changeAppointments;
        }),
      };
    if (method === 'POST' && act === 'rx')
      return {
        job: startJob(`Prescriptions of ${rec.name}`, async (log) => {
          const changeRx = await ops.changeRx(rec, body, log);
          forget(rec.slug);
          return changeRx;
        }),
      };
    if (method === 'POST' && act === 'pos')
      return {
        job: startJob(`Till of ${rec.name}`, async (log) => {
          const changePos = await ops.changePos(rec, body, log);
          forget(rec.slug);
          return changePos;
        }),
      };
    if (method === 'POST' && act === 'team')
      return {
        job: startJob(`Team of ${rec.name}`, async (log) => {
          const changeTeam = await ops.changeTeam(rec, body, log);
          forget(rec.slug);
          return changeTeam;
        }),
      };
    if (method === 'POST' && act === 'tax')
      return {
        job: startJob(`Sales tax of ${rec.name}`, async (log) => {
          const changeTax = await ops.changeTax(rec, body, log);
          forget(rec.slug);
          return changeTax;
        }),
      };
    if (method === 'POST' && act === 'fbr')
      return {
        job: startJob(`FBR invoicing of ${rec.name}`, async (log) => {
          const changeFbr = await ops.changeFbr(rec, body, log);
          forget(rec.slug);
          return changeFbr;
        }),
      };
    if (method === 'POST' && act === 'warehouses')
      return {
        job: startJob(`Warehouses of ${rec.name}`, async (log) => {
          const changeWarehouses = await ops.changeWarehouses(rec, body, log);
          forget(rec.slug);
          return changeWarehouses;
        }),
      };
    if (method === 'POST' && act === 'branches')
      return {
        job: startJob(`Branches of ${rec.name}`, async (log) => {
          const changeBranches = await ops.changeBranches(rec, body, log);
          forget(rec.slug);
          return changeBranches;
        }),
      };
    if (method === 'GET' && act === 'delete-plan') return ops.deletePlan(rec);
    if (method === 'POST' && act === 'delete') {
      if (
        String(body.confirm || '')
          .trim()
          .toLowerCase() !== rec.name.toLowerCase()
      )
        throw new UserError('Type the store name exactly to confirm.');
      return {
        job: startJob(`Delete ${rec.name}`, async (log) => {
          local.stopLocal(rec.slug);
          await new Promise((resolve) => setTimeout(resolve, 800));
          const deleteStore = await ops.deleteStore(rec, log, { force: !!body.force });
          forget(rec.slug);
          const kept = ct.get(rec.slug); // the contract stays on record, but it is over
          if (kept && !kept.endedAt) ct.save(ct.end(kept, 'The store was deleted.'));
          return deleteStore;
        }),
      };
    }
    if (method === 'POST' && act === 'start')
      return {
        job: startJob(`Start ${rec.name} on this computer`, (log) => local.startLocal(rec, log)),
      };
    if (method === 'POST' && act === 'stop') {
      local.stopLocal(rec.slug);
      return { ok: true };
    }
    if (method === 'GET' && act === 'env') return ops.envView(rec);
    if (method === 'GET' && act === 'index-status') {
      const indexStatus = await ops.indexStatus(rec);
      // while it is not built, ask the shop (at most every 20 seconds) to carry on building
      if (
        indexStatus.on &&
        indexStatus.state !== 'ready' &&
        Date.now() - (nudged.get(rec.slug) || 0) > 20000
      ) {
        nudged.set(rec.slug, Date.now());
        ops.nudgeIndex(rec).catch(() => {});
      }
      return indexStatus;
    }
    if (method === 'POST' && act === 'env') {
      const targets = body.all ? (await seen()).customers : [rec];
      return {
        job: launch(
          `Save settings of ${body.all ? 'all stores' : rec.name}`,
          async (log) => {
            for (const target of targets) {
              if (body.all) log(`── ${target.name}`);
              try {
                await ops.changeEnv(target, body.changes, log);
                if (local.isRunning(target.slug)) {
                  log('Restarting so it uses the new settings…');
                  local.stopLocal(target.slug);
                  await new Promise((resolve) => setTimeout(resolve, 800));
                  await local.startLocal(target, log);
                }
              } catch (error) {
                if (!body.all) throw error;
                log(`✗ ${target.name}: ${String(error.message).split('\n')[0]}`);
              }
            }
          },
          body.all ? WHOLE : rec.slug,
        ),
      };
    }
    if (method === 'POST' && act === 'go-live')
      return {
        job: startJob(`Make ${rec.name} live`, async (log) => {
          local.stopLocal(rec.slug);
          const goLive = await ops.goLive(rec, log, {
            to: body.to,
            databaseUrl: body.databaseUrl,
            neon: !!body.neon,
          });
          forget(rec.slug);
          return goLive;
        }),
      };
    if (method === 'GET' && act === 'local-log') return { lines: local.logOf(rec.slug) };
    if (method === 'POST' && act === 'address-setup')
      return {
        job: startJob(`Own address for ${rec.name}`, async (log) => {
          const setupAddress = await ops.setupAddress(rec, log, { sub: body.sub });
          forget(rec.slug);
          return setupAddress;
        }),
      };
    if (method === 'GET' && act === 'own-domain') return { steps: ops.ownDomainSteps(rec) };
    if (method === 'POST' && act === 'own-domain')
      return {
        job: startJob(`Own domain for ${rec.name}`, async (log) => {
          const added = await ops.requestOwnDomain(rec, body.host, log);
          forget(rec.slug);
          return added;
        }),
      };
    if (method === 'POST' && act === 'own-domain-check')
      return {
        job: startJob(`Check the domain of ${rec.name}`, async (log) => {
          const checked = await ops.checkOwnDomain(rec, log);
          forget(rec.slug);
          return { live: checked.live };
        }),
      };
    if (method === 'POST' && act === 'own-domain-email') return { sent: await ops.emailSteps(rec) };
    if (method === 'POST' && act === 'own-domain-remove')
      return {
        job: startJob(`Remove the domain of ${rec.name}`, async (log) => {
          const removed = await ops.removeOwnDomain(rec, log);
          forget(rec.slug);
          return removed;
        }),
      };
    if (method === 'GET' && act === 'marketing') return ops.marketing(rec);
    if (method === 'POST' && act === 'marketing-invoice')
      return ops.sendMarketingInvoice(rec, body.id);
    if (method === 'POST' && act === 'marketing-paid')
      return ops.marketingPaid(rec, body.id, { method: body.method });
    if (method === 'POST' && act === 'marketing-started') return ops.marketingStarted(rec, body.id);
    if (method === 'POST' && act === 'marketing-finished')
      return ops.marketingFinished(rec, body.id, body);
    if (method === 'POST' && act === 'images-setup')
      return {
        job: startJob(`Photo address for ${rec.name}`, async (log) => {
          const setupImages = await ops.setupImages(rec, log, { off: !!body.off });
          forget(rec.slug);
          return setupImages;
        }),
      };
    if (method === 'PUT' && act === 'address') {
      updateCustomer(rec.slug, {
        url: String(body.url || '')
          .trim()
          .replace(/\/+$/, ''),
      });
      return { ok: true };
    }
  }
  return NOT_HANDLED;
}
