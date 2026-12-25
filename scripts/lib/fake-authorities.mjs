// A stand-in for the PRA, SRB and KPRA servers, for tests. It runs the same checks as the practice authority in the app
// (api/shared/services/authority/mock.js) behind real HTTP, so the connector's own network code is exercised. It is not any authority.
import { createServer } from 'node:http';
import { handle } from '../../api/shared/services/authority/mock.js';

export const EXPECT = {
  pra: { pos: '4455', secret: 'pra-token-1', username: '' },
  srb: { pos: '674', secret: 'srb-pass', username: 'srb-user' },
  kpra: { pos: 'K9001', secret: 'kpra-key', username: '' },
};

export async function startFake() {
  const seenSet = new Set();
  const log = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const item of req) chunks.push(item);
    const [, code, kind] = req.url.split('/');
    let body = {};
    try {
      body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
    } catch {
      res.writeHead(400).end('{}');
      return;
    }
    log.push({ code, kind, body, headers: req.headers });
    const key = (value) =>
      value.USIN || value.invoiceId || value.invoice_no || value.credit_note_no;
    const out = await handle(
      code,
      kind,
      { headers: req.headers, body },
      async (user) => seenSet.has(`${code}:${user}`),
      EXPECT[code],
    );
    const accepted =
      out.json?.Code === '100' ||
      out.json?.resCode === '00' ||
      (code === 'kpra' && [200, 201].includes(out.status));
    if (accepted) seenSet.add(`${code}:${key(body)}`);
    res.writeHead(out.status, { 'content-type': 'application/json' }).end(JSON.stringify(out.json));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    log,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
