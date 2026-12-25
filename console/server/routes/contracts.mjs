// Routes: the agreement sales partners sign, and store contracts.
import { actorStore } from '../lib/actor.mjs';
import { listCustomers, loadSettings } from '../../../scripts/lib/customers.mjs';
import * as bill from '../lib/invoices.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import * as db from '../../../scripts/lib/db.mjs';
import * as team from '../../../scripts/lib/team.mjs';
import * as td from '../lib/teamdata.mjs';
import * as ct from '../lib/contracts.mjs';
import * as esign from '../lib/esign.mjs';
import * as newstore from '../lib/newstore.mjs';
import { handoverBoxesOf } from '../lib/storeflow.mjs';
import { AN_ADMIN, OWNER, emailing, partnerOf, seen, unknownStore } from '../access.mjs';
import { cache } from '../tasks.mjs';
import { Denied, NOT_HANDLED } from '../errors.mjs';

// The agreement sales partners sign, and store contracts.
export async function contractRoutes({ method, path, body, query, m: match }) {
  const me = actorStore.getStore() || { email: OWNER, role: 'owner' };
  const isApprover = team.isApprover(me.role);
  if (method === 'GET' && path === '/api/agreements') {
    const ag = td.agreement();
    return {
      agreement: { title: ag.title, text: ag.text, version: ag.version, custom: ag.custom },
      defaultAgreement: team.DEFAULT_AGREEMENT,
      company: loadSettings().bill_business || '',
      consents: td
        .consents()
        .map(({ text, ...item }) => ({ ...item, current: item.hash === ag.hash })),
    };
  }
  if (method === 'PUT' && path === '/api/agreements') {
    const ag = td.saveAgreement(body);
    return {
      agreement: { title: ag.title, text: ag.text, version: ag.version, custom: ag.custom },
    };
  }
  let ac;
  if (method === 'GET' && (ac = match(/^\/api\/agreements\/([a-f0-9]+)$/))) {
    const item = td.consents().find((entry) => entry.id === ac[1]);
    if (!item) throw new UserError('Unknown record.');
    return { consent: item, document: team.consentDocument(item) };
  }
  // ---- store contracts: signed by every owner and admin and by the sales partner who brought the store ----
  if (path.startsWith('/api/contracts')) {
    const list = await td.signers();
    const company = loadSettings().bill_business || 'eStore Operations Inc.';
    const currentVisible = await seen();
    const sales = new Set(
      (await td.members()).filter((item) => item.role === 'manager').map((item) => item.email),
    );
    // who brought the store in, as this person may see it (the owner is named "An admin" to anyone else)
    const shownBroughtBy = ({ kind, email }) => ({
      kind,
      name: email ? currentVisible.name(email) : '',
    });
    const heldList = newstore.waiting(); // stores waiting for this contract, or being set up because of it
    const held = new Set(heldList.map((item) => item.slug));
    const building = new Set(heldList.filter((item) => item.started).map((item) => item.slug));
    const stores = new Set([...listCustomers().map((item) => item.slug), ...held]); // stores that exist or are about to
    const visible = new Set([
      ...currentVisible.customers.map((customer) => customer.slug), // stores this person may see
      ...(isApprover
        ? [...held].filter((slug) => ct.circleAllows(ct.get(slug), me.email, me.role))
        : []),
    ]);
    const unpaidInvoices = bill.listInvoices().filter((item) => item.status === 'sent');
    // who has been emailed their link, and when (names shown the way this person may see them)
    const stampOf = (customer) => `${customer.hash}:${customer.createdAt}`;
    const emailedView = (slug, kind, waiting, hash) =>
      waiting
        .map((email) => ({
          who: currentVisible.name(email),
          email: isApprover ? email : '',
          at: esign.lastSent(kind, email, slug)?.sentAt || '',
          again: esign.nextSendAt(kind, email, slug, hash), // the earliest time it may be sent again
        }))
        .filter((entry) => entry.at);
    // the change of sales partner that is waiting for signatures
    const handoverView = (item) => {
      const { handover } = item;
      if (!handover) return null;
      const hp = ct.handoverProgress(item, list);
      const fromLeft = !!handover.from && !sales.has(handover.from);
      return {
        from: currentVisible.name(handover.from),
        fromEmail: handover.from, // the person who gives the store up: the notice is emailed to them
        to: currentVisible.name(handover.to),
        note: handover.note,
        createdAt: handover.createdAt,
        signatures: handover.signatures.map((signature) => ({
          email: currentVisible.name(signature.email),
          name: signature.name,
          at: signature.at,
        })),
        waitingFor: hp.waitingFor.map(currentVisible.name),
        emailed: emailedView(
          item.slug,
          'handover',
          hp.waitingFor,
          `${handover.hash}:${handover.id}`,
        ),
        needed: hp.need.length,
        canSign: hp.waitingFor.includes(me.email.toLowerCase()),
        emailedMe:
          emailedView(
            item.slug,
            'handover',
            [me.email.toLowerCase()],
            `${handover.hash}:${handover.id}`,
          )[0]?.again || '',
        fromHasLeft: fromLeft,
        proof: handover.proof
          ? {
              by: currentVisible.name(handover.proof.by),
              at: handover.proof.at,
              receivedOn: handover.proof.receivedOn,
              fileName: handover.proof.fileName,
              text: isApprover ? handover.proof.text : undefined,
            }
          : null,
        emailReady: bill.emailReady(),
        emailedAt: ct.emailedAt(item),
        canEmailAt: ct.nextEmailAt(item),
        notice: handover.text,
        subject: `Change of sales partner for ${item.store}`,
      };
    };
    // emails the signing link to each person; one failure does not stop the others. Returns what happened, in plain words.
    const sendLinks = async (kind, slug, emails) => {
      const out = { sent: 0, problems: [] };
      for (const email of emails) {
        try {
          await esign.send({ kind, email, slug, by: me.email, origin: me.origin });
          out.sent += 1;
        } catch (error) {
          out.problems.push(`${currentVisible.name(email)}: ${error.message}`);
        }
      }
      return out;
    };
    // everyone who has to sign, signed or not, in the order they are needed: the true picture of who is done and who is pending
    const peopleView = (customer, progress) =>
      progress.need.map((email) => {
        const signature = customer.signatures.find((entry) => entry.email === email);
        const sent = esign.lastSent('contract', email, customer.slug);
        return {
          who: currentVisible.name(email),
          email: isApprover ? email : '',
          signed: !!signature,
          at: signature?.at || '',
          emailedAt: signature ? '' : sent?.sentAt || '',
          again: signature
            ? ''
            : esign.nextSendAt('contract', email, customer.slug, stampOf(customer)),
        };
      });
    // only the admin the store belongs to (or the owner) may invite another admin to it
    const canInvite = (customer) =>
      Array.isArray(customer.circle) &&
      !customer.endedAt &&
      (me.role === 'owner' || customer.holder === me.email.toLowerCase());
    const view = (customer, full = false) => {
      const progress = ct.progress(customer, list);
      const st = ct.standing(customer, {
        exists: stores.has(customer.slug),
        notBuilt: held.has(customer.slug)
          ? building.has(customer.slug)
            ? 'building'
            : 'waiting'
          : '',
        status: cache.get(customer.slug)?.value || db.get('status', customer.slug) || null,
        unpaid: unpaidInvoices.some((unpaidInvoice) => unpaidInvoice.slug === customer.slug),
      });
      return {
        locked: ct.isLocked(customer, list),
        waitingSetup: held.has(customer.slug) && !building.has(customer.slug), // built when everyone has signed
        settingUp: building.has(customer.slug),
        inForce: st.inForce,
        notInForceBecause: st.reason,
        endedAt: customer.endedAt || '',
        slug: customer.slug,
        store: customer.store,
        // what the company spends on the store is for owners and admins only
        terms:
          customer.terms && isApprover
            ? customer.terms
            : customer.terms && { ...customer.terms, cost: 0 },
        partner: customer.partner,
        broughtBy: shownBroughtBy(ct.broughtBy(customer)),
        title: customer.title,
        version: customer.version,
        custom: !!customer.custom,
        canInvite: canInvite(customer),
        admins: isApprover && Array.isArray(customer.circle) ? customer.circle : null, // admins of a store an admin brought in
        createdAt: customer.createdAt,
        signatures: customer.signatures.map(({ hash, ...who }) => ({
          ...who,
          email: currentVisible.name(who.email),
          name: currentVisible.name(who.email) === who.email ? who.name : AN_ADMIN,
        })),
        waitingFor: progress.waitingFor.map(currentVisible.name),
        emailed: emailedView(customer.slug, 'contract', progress.waitingFor, stampOf(customer)),
        people: peopleView(customer, progress),
        needed: progress.need.length,
        complete: !progress.waitingFor.length,
        canSign: progress.waitingFor.includes(me.email.toLowerCase()), // still has to sign: may ask for the signing email
        mySignature:
          customer.signatures.find((signature) => signature.email === me.email.toLowerCase())?.at ||
          '',
        myNextEmailAt: esign.nextSendAt('contract', me.email, customer.slug, stampOf(customer)), // '' if never emailed
        emailReady: bill.emailReady(),
        previous: customer.previous.length,
        handover: handoverView(customer),
        handovers: (customer.handovers || []).map((handover) => ({
          from: currentVisible.name(handover.from),
          to: currentVisible.name(handover.to),
          at: handover.completedAt,
          proof: !!handover.proof,
        })),
        ...(full ? { text: customer.text, document: ct.document(customer, list) } : {}),
      };
    };
    // an admin sees every contract they may see; a sales partner sees the contracts of their own stores, and one that hands a store to them
    const mine = (customer) =>
      isApprover
        ? visible.has(customer.slug)
        : stores.has(customer.slug) &&
          (customer.partner === me.email || customer.handover?.to === me.email);
    if (method === 'GET' && path === '/api/contracts') {
      const have = new Set(ct.all().map((item) => item.slug));
      const template = ct.template();
      return {
        contracts: ct
          .all()
          .filter(mine)
          .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
          .map((item) => view(item)),
        missing: isApprover
          ? currentVisible.customers
              .filter(
                (customer) =>
                  !have.has(customer.slug) && !currentVisible.ownerStores.has(customer.slug),
              ) // a store the owner set up needs no contract
              .map((customer) => ({
                slug: customer.slug,
                name: customer.name,
                partner: sales.has(customer.createdBy) ? customer.createdBy : '',
                broughtBy: shownBroughtBy(
                  sales.has(customer.createdBy)
                    ? { kind: 'partner', email: customer.createdBy }
                    : customer.createdByRole === 'admin'
                      ? { kind: 'admin', email: customer.createdBy }
                      : { kind: 'company', email: '' },
                ),
              }))
          : [],
        ...(isApprover
          ? {
              template: {
                title: template.title,
                text: template.text,
                version: template.version,
                custom: template.custom,
                default: ct.DEFAULT_CONTRACT,
                currency: loadSettings().bill_currency || 'Rs.',
                limits: ct.TERMS_LIMITS,
              },
            }
          : {}),
      };
    }
    if (method === 'PUT' && path === '/api/contracts/template') {
      if (!isApprover) throw new Denied('Only an admin can edit the contract.');
      const saveTemplate = ct.saveTemplate(body);
      return {
        template: {
          title: saveTemplate.title,
          text: saveTemplate.text,
          version: saveTemplate.version,
          custom: saveTemplate.custom,
        },
      };
    }
    // says what is wrong with the details typed in the form, before anything is made
    if (method === 'POST' && path === '/api/contracts/check-terms') {
      if (!isApprover) throw new Denied('Only an admin can make a contract.');
      return { terms: ct.cleanTerms(body, { currency: loadSettings().bill_currency || 'Rs.' }) };
    }
    let cm;
    if (
      (cm = match(
        /^\/api\/contracts\/([a-z0-9-]+)(?:\/(create|sign|send|handover|handover-sign|handover-send|handover-proof|handover-cancel|handover-email|cancel-setup|handover-workflow))?$/,
      ))
    ) {
      const [, slug, act] = cm;
      const cur = ct.get(slug);
      if (method === 'GET' && !act) {
        if (!cur || !mine(cur)) throw new UserError('There is no contract for this store yet.');
        return { contract: view(cur, true) };
      }
      // the road of a change of sales partner (the one waiting, or a finished one by its number), for the flow chart
      if (method === 'GET' && act === 'handover-workflow') {
        if (!cur || !mine(cur)) throw new UserError('There is no contract for this store yet.');
        const which = query?.get?.('done');
        const finished =
          which === null || which === undefined ? null : (cur.handovers || [])[Number(which)];
        const shown = finished || cur.handover;
        if (!shown) throw new UserError('There is no handover for this store.');
        const progress = ct.handoverProgress({ ...cur, handover: shown }, list);
        const signatures = new Map(
          shown.signatures.map((signature) => [signature.email, signature]),
        );
        const person = (email) => {
          const signature = signatures.get(email);
          return {
            who: currentVisible.name(email),
            signed: !!signature,
            at: signature?.at || '',
            emailedAt: signature ? '' : esign.lastSent('handover', email, slug)?.sentAt || '',
          };
        };
        const from = shown.from || '';
        const others = (finished ? [...signatures.keys()] : progress.need).filter(
          (email) => email !== from && email !== shown.to,
        );
        return {
          store: cur.store,
          boxes: handoverBoxesOf({
            store: cur.store,
            by: currentVisible.name(shown.createdBy),
            at: shown.createdAt,
            note: shown.note,
            completedAt: finished?.completedAt || '',
            from: from ? { ...person(from), left: !sales.has(from) } : null,
            proof: shown.proof
              ? {
                  by: currentVisible.name(shown.proof.by),
                  at: shown.proof.at,
                  receivedOn: shown.proof.receivedOn,
                  fileName: shown.proof.fileName,
                }
              : null,
            to: person(shown.to),
            admins: others.map(person),
          }),
        };
      }
      if (method === 'POST' && act === 'cancel-setup') {
        const request = newstore.waitingFor(slug);
        if (!request || request.started || !mine(cur || { slug, partner: request.by.email }))
          throw new UserError('This store is not waiting for its contract.');
        if (!isApprover && request.by.email !== me.email)
          throw new Denied('Only an admin or the person who asked for the store can withdraw it.');
        newstore.cancel(slug);
        return { cancelled: true };
      }
      if (method === 'POST' && act === 'create') {
        if (!isApprover) throw new Denied('Only an admin can make a contract.');
        const rec = currentVisible.customers.find((customer) => customer.slug === slug);
        if (!rec) throw unknownStore();
        if (currentVisible.ownerStores.has(slug))
          throw new UserError('This store needs no contract.');
        if (cur && !body.replace) throw new UserError('This store already has a contract.');
        if (cur?.handover)
          throw new UserError('A handover is waiting for this store. Finish or cancel it first.');
        if (cur && ct.isLocked(cur, list))
          throw new UserError(
            'Everyone has signed this contract, so it cannot be changed or replaced, not even by an admin. It stays in force while the store exists, is switched on and has no unpaid invoice.',
          );
        const partner =
          body.partner !== undefined
            ? String(body.partner).toLowerCase()
            : rec.createdByRole === 'manager' || sales.has(rec.createdBy)
              ? rec.createdBy
              : ''; // only a sales partner who brought the store signs it, not an admin
        if (
          partner &&
          !(await td.members()).some((item) => item.email === partner && item.role === 'manager')
        )
          throw new UserError('The sales partner is not on the list of sales partners.');
        // a store that already belongs to a sales partner changes hands only through a handover that they agree to
        const holder = cur ? cur.partner : partnerOf(rec, sales);
        if (holder && partner !== holder)
          throw new UserError(
            `This store belongs to ${currentVisible.name(holder)}. To give it to someone else, use "Hand over to another sales partner": they have to agree.`,
          );
        // wording written for this one store (title and text given), or the default wording
        const own = body.text !== undefined || body.title !== undefined;
        // a new contract takes the details typed in the form; replacing one keeps the details it already has
        const terms =
          body.terms || !cur?.terms
            ? ct.cleanTerms(body.terms, { currency: loadSettings().bill_currency || 'Rs.' })
            : cur.terms;
        const next = ct.build({
          store: rec.name,
          terms,
          slug,
          partner,
          company,
          circle: cur?.circle || null, // a new wording keeps the same admins
          holder: cur?.holder || '',
          ...(own
            ? { tpl: { ...ct.cleanContract(body), version: ct.template().version }, custom: true }
            : {}),
        });
        if (cur)
          next.previous = [
            ...cur.previous,
            {
              version: cur.version,
              hash: cur.hash,
              createdAt: cur.createdAt,
              signatures: cur.signatures,
              title: cur.title,
            },
          ];
        const created = ct.save(next);
        const waiting = ct.progress(created, list).waitingFor;
        return {
          contract: view(created, true),
          emailing: await sendLinks('contract', slug, waiting),
        };
      }
      if (act?.startsWith('handover')) {
        if (!cur || !mine(cur)) throw new UserError('There is no contract for this store yet.');
        if (method !== 'POST') throw new UserError('Unknown request.');
        const need = () => {
          if (!isApprover) throw new Denied('Only an admin can do this.');
        };
        if (act === 'handover') {
          need();
          const to = String(body.to || '').toLowerCase();
          if (!(await td.members()).some((item) => item.email === to && item.role === 'manager'))
            throw new UserError('The new sales partner is not on the list of sales partners.');
          const proposed = ct.save(
            ct.proposeHandover(cur, { to, note: body.note, by: me.email, company }),
          );
          const waiting = ct.handoverProgress(proposed, list).waitingFor;
          return {
            contract: view(proposed, true),
            emailing: await sendLinks('handover', slug, waiting),
          };
        }
        if (act === 'handover-send') {
          if (!cur.handover) throw new UserError('There is no handover waiting for this store.');
          const waiting = ct.handoverProgress(cur, list).waitingFor;
          const targets =
            isApprover && body.all ? waiting : waiting.filter((email) => email === me.email);
          if (!targets.length) throw new UserError('You are not waiting to sign this handover.');
          const mailed = await sendLinks('handover', slug, targets);
          if (!mailed.sent) throw new UserError(mailed.problems.join(' '));
          return { contract: view(cur, true), emailing: mailed };
        }
        if (act === 'handover-sign')
          throw new UserError(
            'Handovers are signed from the email we send you. Ask for the email and open its link.',
          );
        if (act === 'handover-email') {
          need();
          const { handover } = cur;
          if (!handover) throw new UserError('There is no handover waiting for this store.');
          if (!handover.from) throw new UserError('This store has no sales partner to email.');
          if (!ct.canEmail(cur))
            throw new UserError(
              `The notice was already emailed at ${ct.emailedAt(cur)}. It can be sent again after ${ct.nextEmailAt(cur)}.`,
            );
          if (emailing.has(slug)) throw new UserError('The email is being sent.');
          emailing.add(slug);
          try {
            await esign.send({
              kind: 'handover',
              email: handover.from,
              slug,
              by: me.email,
              origin: me.origin,
            });
            return {
              contract: view(
                ct.save(ct.markEmailed(cur, { to: handover.from, by: me.email })),
                true,
              ),
            };
          } finally {
            emailing.delete(slug);
          }
        }
        if (act === 'handover-cancel') {
          need();
          return { contract: view(ct.save(ct.cancelHandover(cur)), true) };
        }
        if (act === 'handover-proof') {
          need();
          const gone = !!cur.handover?.from && !sales.has(cur.handover.from);
          return {
            contract: view(
              ct.save(
                ct.attachProof(cur, list, {
                  by: me.email,
                  text: body.text,
                  receivedOn: body.receivedOn,
                  fileName: body.fileName,
                  fromHasLeft: gone,
                }),
              ),
              true,
            ),
          };
        }
        return {
          contract: view(
            ct.save(
              ct.signHandover(cur, list, {
                email: me.email,
                name: body.name,
                ip: me.ip,
                agent: me.agent,
              }),
            ),
            true,
          ),
        };
      }
      if (method === 'POST' && act === 'sign')
        throw new UserError(
          'Contracts are signed from the email we send you, not here. Press "Email me the contract" and open the link in the email.',
        );
      if (method === 'POST' && act === 'send') {
        if (!cur || !stores.has(slug) || !mine(cur))
          throw new UserError('There is no contract for this store yet.');
        const waiting = ct.progress(cur, list).waitingFor;
        const one = String(body.to || '').toLowerCase();
        const targets = !isApprover
          ? waiting.filter((email) => email === me.email)
          : one
            ? waiting.filter((email) => email === one)
            : body.all
              ? waiting
              : waiting.filter((email) => email === me.email);
        if (!targets.length)
          throw new UserError(
            one ? 'That person has already signed.' : 'You are not waiting to sign this contract.',
          );
        const mailed = await sendLinks('contract', slug, targets);
        if (!mailed.sent) throw new UserError(mailed.problems.join(' '));
        return { contract: view(cur, true), emailing: mailed };
      }
    }
  }
  return NOT_HANDLED;
}
