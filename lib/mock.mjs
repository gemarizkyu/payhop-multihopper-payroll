// Deterministic mock of the MultiHopper v1 API for local demo/testing.
// Used when MH_MOCK=1 (or the client sends x-mh-mock: 1) so the full
// PayHop flow — quote, create, prepare, confirm, status — can be exercised
// with NO api key, NO wallet and NO real funds. Mock transfers never touch
// any chain; their ids/signatures are clearly fake (prefix "mock").

let nextId = 1000;
const transfers = new Map();

function fakeTx() {
  // Not a real transaction — just base64 bytes the UI treats as opaque.
  return Buffer.from(`mock-tx-${Math.random().toString(36).slice(2)}`).toString('base64');
}

export function mockEstimate(input) {
  const amountRaw = BigInt(input.amountRaw || '0');
  const feeRaw = (amountRaw * 50n) / 10000n;
  return {
    tier: 'standard',
    percentFeeBps: 50,
    totalFlatFeeLamports: 42000,
    percentFeeRaw: feeRaw.toString(),
    usdEquivalent: null,
    mock: true,
  };
}

export function mockCreate(input) {
  const id = nextId++;
  const transfer = {
    id,
    status: 'awaiting_signature',
    externalId: input.externalId || null,
    tokenMint: input.tokenMint,
    amountRaw: input.amountRaw,
    recipientWallet: input.recipientWallet || null,
    destinations: input.destinations || null,
    hops: input.hops,
    arrivalSeconds: input.arrivalSeconds,
    createdAt: new Date().toISOString(),
    mock: true,
  };
  transfers.set(id, transfer);
  return transfer;
}

export function mockPrepare(id) {
  const transfer = transfers.get(Number(id));
  if (!transfer) throw Object.assign(new Error('transfer not found'), { status: 404, code: 'MH_404' });
  const isMulti = Array.isArray(transfer.destinations);
  return {
    transfer,
    preparedTxs: {
      keeperFundingTx: fakeTx(),
      routeInitTxs: [fakeTx()],
      orchestratorInitTx: fakeTx(),
      sessionInitTxs: [fakeTx(), fakeTx()],
      ...(isMulti ? { dispersionInitTxs: [fakeTx()] } : {}),
      recentBlockhash: 'mockBlockhash111111111111111111111111111',
      lastValidBlockHeight: 1,
    },
    mock: true,
  };
}

export function mockConfirm(id, signatures) {
  const transfer = transfers.get(Number(id));
  if (!transfer) throw Object.assign(new Error('transfer not found'), { status: 404, code: 'MH_404' });
  transfer.status = 'processing';
  transfer.signatures = signatures;
  transfer.mockSignatures = Object.values(signatures)
    .flat()
    .map((_, i) => `mock-sig-${id}-${i}`);
  return { ...transfer, mock: true };
}

export function mockGet(id) {
  const transfer = transfers.get(Number(id));
  if (!transfer) throw Object.assign(new Error('transfer not found'), { status: 404, code: 'MH_404' });
  // Advance mock lifecycle on each poll so the UI can show progress.
  if (transfer.status === 'processing') transfer.status = 'completed';
  return { ...transfer, mock: true };
}

export function mockUsage() {
  return { volumeUsd: 0, transfers: transfers.size, mock: true, note: 'Mock mode — no real volume.' };
}

export function resetMock() {
  transfers.clear();
  nextId = 1000;
}
