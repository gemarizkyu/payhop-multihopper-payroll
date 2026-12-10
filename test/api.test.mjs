import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const PORT = 3457;
const BASE = `http://localhost:${PORT}`;
let proc;

before(async () => {
  proc = spawn('node', ['server.mjs'], {
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, PORT: String(PORT), MH_MOCK: '1' },
  });
  // Wait until the server answers.
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${BASE}/api/config`);
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('mock server did not start');
});

after(() => { proc?.kill(); });

async function call(path, opts) {
  const res = await fetch(`${BASE}${path}`, opts);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('mock-mode server', () => {
  it('serves config and UI', async () => {
    const { status, data } = await call('/api/config');
    assert.equal(status, 200);
    assert.equal(data.mock, true);
    const ui = await fetch(`${BASE}/`);
    assert.equal(ui.status, 200);
    assert.match(await ui.text(), /PayHop/);
  });

  it('runs the full transfer flow: estimate -> create -> prepare -> confirm -> get', async () => {
    const { data: q } = await call('/api/transfers/estimate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tokenMint: 'So11111111111111111111111111111111111111112', amountRaw: '1000000000', tokenDecimals: 9, hops: 5 }),
    });
    assert.equal(q.percentFeeBps, 50);

    const { status, data: t } = await call('/api/transfers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tokenMint: 'So11111111111111111111111111111111111111112',
        amountRaw: '4250000000', amountTokens: '4.25', tokenDecimals: 9, tokenSymbol: 'SOL',
        sourceOwner: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        destinations: [
          { wallet: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', amountRaw: '1500000000' },
          { wallet: 'DmN7y5o8KXkPZ2mQwErT4vBn6HjL9sF3gD1aC5eV8xRt', amountRaw: '2750000000' },
        ],
        hops: 5, arrivalSeconds: 86400, externalId: 'payhop-test',
      }),
    });
    assert.equal(status, 201);
    assert.equal(t.status, 'awaiting_signature');

    const { data: prep } = await call(`/api/transfers/${t.id}/prepare`, { method: 'POST' });
    assert.ok(prep.preparedTxs.keeperFundingTx, 'keeper funding tx present');
    assert.ok(prep.preparedTxs.dispersionInitTxs?.length, 'multi-dest dispersion txs present');

    const { data: confirmed } = await call(`/api/transfers/${t.id}/confirm-broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keeperFundingSignature: 'mock-sig-keeper' }),
    });
    assert.equal(confirmed.status, 'processing');

    const { data: fin } = await call(`/api/transfers/${t.id}`);
    assert.equal(fin.status, 'completed');
  });

  it('rejects unknown transfer ids', async () => {
    const { status } = await call('/api/transfers/999999');
    assert.equal(status, 404);
  });
});
