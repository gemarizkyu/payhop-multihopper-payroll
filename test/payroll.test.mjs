import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePayrollCsv, batchRecipients, totalRaw, toRaw, fromRaw,
  quoteFees, campaignEconomics, validateRouteOptions, sampleCsv,
  isValidSolanaAddress,
} from '../lib/payroll.mjs';
import { buildCreateBody, buildConfirmBody, orderPreparedTxs } from '../lib/multihopper.mjs';

const A = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const B = 'DmN7y5o8KXkPZ2mQwErT4vBn6HjL9sF3gD1aC5eV8xRt';
const C = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVZRdeZ9f8a';

describe('addresses', () => {
  it('accepts real-looking base58 addresses, rejects junk', () => {
    assert.equal(isValidSolanaAddress(A), true);
    assert.equal(isValidSolanaAddress('not an address'), false);
    assert.equal(isValidSolanaAddress('0OIl'), false);
  });
});

describe('amount conversion', () => {
  it('toRaw/fromRaw round-trip SOL (9 decimals)', () => {
    assert.equal(toRaw('1.5', 9), '1500000000');
    assert.equal(fromRaw('1500000000', 9), '1.5');
    assert.equal(toRaw('0.000000001', 9), '1');
  });
  it('rejects too many decimals and zero', () => {
    assert.throws(() => toRaw('1.1234567891', 9), /exceeds 9 decimals/);
    assert.throws(() => toRaw('0', 9), /must be > 0/);
  });
});

describe('CSV parsing', () => {
  it('parses the sample CSV', () => {
    const rows = parsePayrollCsv(sampleCsv(), { decimals: 9 });
    assert.equal(rows.length, 3);
    assert.equal(rows[0].name, 'Alice');
    assert.equal(rows[0].amountRaw, '1500000000');
    assert.equal(totalRaw(rows), '4250000000'); // 1.5 + 0.75 + 2.0
  });
  it('parses headerless 2-column CSV and ignores comments', () => {
    const rows = parsePayrollCsv(`# payroll\n${A},2\n${B},3.25`, { decimals: 6 });
    assert.equal(rows.length, 2);
    assert.equal(rows[1].amountRaw, '3250000');
  });
  it('rejects bad wallet, bad amount, duplicates', () => {
    assert.throws(() => parsePayrollCsv(`X,not-a-wallet,1`, { decimals: 9 }), /invalid Solana wallet/);
    assert.throws(() => parsePayrollCsv(`${A},abc`, { decimals: 9 }), /invalid amount/);
    assert.throws(() => parsePayrollCsv(`${A},1\n${A},2`, { decimals: 9 }), /Duplicate wallet/);
    assert.throws(() => parsePayrollCsv('name,wallet,amount', { decimals: 9 }), /No payroll rows/);
  });
  it('batches at 20 recipients', () => {
    const rows = Array.from({ length: 45 }, (_, i) => ({
      wallet: A, amount: '1', amountRaw: '1000000000', name: `P${i}`,
    }));
    const batches = batchRecipients(rows);
    assert.deepEqual(batches.map((b) => b.length), [20, 20, 5]);
  });
});

describe('fees & campaign economics', () => {
  it('0.5% fee, integrator keeps half (0.25%)', () => {
    const q = quoteFees({ amountRaw: '1000000000', decimals: 9, screenedWallets: 2 });
    assert.equal(q.percentFeeTokens, '0.005');
    assert.equal(q.integratorTokens, '0.0025');
    assert.equal(q.screeningSol, '0.004'); // 2 × 0.002 SOL
  });
  it('$100k volume is the prize threshold; revenue is 0.25%', () => {
    const e = campaignEconomics({ volumeUsd: 100000, avgTransferUsd: 1000 });
    assert.equal(e.integratorRevenueUsd, 250);
    assert.equal(e.customerFeesUsd, 500);
    assert.equal(e.transfersNeeded, 100);
    assert.equal(e.qualifiesForPrize, true);
    assert.equal(campaignEconomics({ volumeUsd: 99999 }).qualifiesForPrize, false);
  });
  it('route option validation', () => {
    assert.throws(() => validateRouteOptions({ hops: 2, arrivalSeconds: 300 }), /hops/);
    assert.throws(() => validateRouteOptions({ hops: 5, arrivalSeconds: 30 }), /arrivalSeconds/);
    validateRouteOptions({ hops: 5, arrivalSeconds: 86400 });
  });
});

describe('transfer body builders', () => {
  it('builds a Multi-Send create body with exact share sums', () => {
    const rows = parsePayrollCsv(sampleCsv(), { decimals: 9 });
    const body = buildCreateBody({
      token: { symbol: 'SOL', mint: 'So11111111111111111111111111111111111111112', decimals: 9 },
      sourceOwner: A, batch: rows, hops: 5, arrivalSeconds: 86400, externalId: 'payhop-test-1',
    });
    assert.equal(body.amountRaw, '4250000000');
    const sum = body.destinations.reduce((a, d) => (BigInt(a) + BigInt(d.amountRaw)).toString(), '0');
    assert.equal(sum, body.amountRaw);
    assert.equal(body.destinations.length, 3);
  });
  it('orders prepared txs keeper-first and groups confirm signatures', () => {
    const ordered = orderPreparedTxs({
      keeperFundingTx: 'k', routeInitTxs: ['r1', 'r2'],
      orchestratorInitTx: 'o', sessionInitTxs: ['s1'], dispersionInitTxs: ['d1'],
    });
    assert.deepEqual(ordered.map((t) => t.key),
      ['keeperFundingTx', 'routeInitTx', 'routeInitTx', 'orchestratorInitTx', 'sessionInitTx', 'dispersionInitTx']);
    const confirm = buildConfirmBody([
      { key: 'keeperFundingTx', signature: 'sk' },
      { key: 'routeInitTx', signature: 'sr1' },
      { key: 'routeInitTx', signature: 'sr2' },
    ]);
    assert.equal(confirm.keeperFundingSignature, 'sk');
    assert.deepEqual(confirm.routeInitSignatures, ['sr1', 'sr2']);
  });
});
