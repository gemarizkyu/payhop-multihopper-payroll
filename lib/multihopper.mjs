// MultiHopper REST client (v1 API, per dev-docs.multihopper.com/quickstart).
// Base URLs differ per environment; API keys are NOT interchangeable.
//   devnet: https://devnet.multihopper.com  (mh_test_... keys)
//   mainnet: https://multihopper.com        (mh_live_... keys)
// Flow: estimate -> create -> prepare -> sign+broadcast (keeperFundingTx
// FIRST, confirm it, then the rest in order) -> confirm-broadcast -> poll get.

export const ENVIRONMENTS = {
  devnet: { baseUrl: 'https://devnet.multihopper.com', keyPrefix: 'mh_test_' },
  mainnet: { baseUrl: 'https://multihopper.com', keyPrefix: 'mh_live_' },
};

export class MultiHopperError extends Error {
  constructor(message, { code, status, requestId } = {}) {
    super(message);
    this.name = 'MultiHopperError';
    this.code = code;
    this.status = status;
    this.requestId = requestId;
  }
}

export function resolveEnv(envName) {
  const env = ENVIRONMENTS[envName];
  if (!env) throw new Error(`Unknown MultiHopper environment: ${envName} (devnet|mainnet)`);
  return env;
}

export function checkApiKey(apiKey, envName) {
  const { keyPrefix } = resolveEnv(envName);
  if (!apiKey || !apiKey.startsWith(keyPrefix)) {
    throw new Error(`API key for ${envName} must start with ${keyPrefix}`);
  }
}

export async function mhFetch({ baseUrl, apiKey, path, method = 'GET', body, fetchImpl = fetch }) {
  const res = await fetchImpl(`${baseUrl}/api/v1${path}`, {
    method,
    headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = data?.error || {};
    throw new MultiHopperError(err.message || `MultiHopper request failed (${res.status})`, {
      code: err.code,
      status: res.status,
      requestId: err.requestId,
    });
  }
  return data;
}

export const estimateFees = (cfg, input) =>
  mhFetch({ ...cfg, path: '/transfers/estimate', method: 'POST', body: input });

export const createTransfer = (cfg, input) =>
  mhFetch({ ...cfg, path: '/transfers', method: 'POST', body: input });

export const prepareTransfer = (cfg, transferId) =>
  mhFetch({ ...cfg, path: `/transfers/${transferId}/prepare`, method: 'POST' });

export const confirmBroadcast = (cfg, transferId, signatures) =>
  mhFetch({ ...cfg, path: `/transfers/${transferId}/confirm-broadcast`, method: 'POST', body: signatures });

export const getTransfer = (cfg, transferId) =>
  mhFetch({ ...cfg, path: `/transfers/${transferId}` });

export const listTransfers = (cfg, query = '') =>
  mhFetch({ ...cfg, path: `/transfers${query}` });

export const getUsage = (cfg) => mhFetch({ ...cfg, path: '/usage' });

/** Build a v1 create-transfer body for a Multi-Send payroll batch. */
export function buildCreateBody({ token, sourceOwner, batch, hops, arrivalSeconds, externalId }) {
  const amountRaw = batch.reduce((a, r) => (BigInt(a) + BigInt(r.amountRaw)).toString(), '0');
  return {
    tokenMint: token.mint,
    amountRaw,
    amountTokens: batch
      .reduce((a, r) => a + Number(r.amount), 0)
      .toString(),
    tokenDecimals: token.decimals,
    tokenSymbol: token.symbol,
    sourceOwner,
    destinations: batch.map((r) => ({ wallet: r.wallet, amountRaw: r.amountRaw })),
    hops,
    arrivalSeconds,
    externalId,
  };
}

/** Build a v1 create-transfer body for a single-recipient scheduled send. */
export function buildSingleCreateBody({ token, sourceOwner, recipientWallet, amount, amountRaw, hops, arrivalSeconds, externalId }) {
  return {
    tokenMint: token.mint,
    amountRaw,
    amountTokens: String(amount),
    tokenDecimals: token.decimals,
    tokenSymbol: token.symbol,
    sourceOwner,
    recipientWallet,
    hops,
    arrivalSeconds,
    externalId,
  };
}

/**
 * Order prepared transactions for broadcast, per the quickstart:
 * keeperFundingTx FIRST (and confirm it immediately), then routeInit,
 * orchestratorInit, sessionInit, dispersionInit (multi-destination).
 * Returns [{ key, base64 }] in broadcast order.
 */
export function orderPreparedTxs(preparedTxs) {
  const ordered = [];
  if (preparedTxs.keeperFundingTx) ordered.push({ key: 'keeperFundingTx', base64: preparedTxs.keeperFundingTx });
  for (const b64 of preparedTxs.routeInitTxs || []) ordered.push({ key: 'routeInitTx', base64: b64 });
  if (preparedTxs.orchestratorInitTx) ordered.push({ key: 'orchestratorInitTx', base64: preparedTxs.orchestratorInitTx });
  for (const b64 of preparedTxs.sessionInitTxs || []) ordered.push({ key: 'sessionInitTx', base64: b64 });
  for (const b64 of preparedTxs.dispersionInitTxs || []) ordered.push({ key: 'dispersionInitTx', base64: b64 });
  return ordered;
}

/** Group signed results back into the confirm-broadcast payload shape. */
export function buildConfirmBody(signedByKey) {
  const pick = (key) => signedByKey.filter((s) => s.key === key).map((s) => s.signature);
  const first = (key) => pick(key)[0];
  const body = {};
  if (pick('routeInitTx').length) body.routeInitSignatures = pick('routeInitTx');
  if (first('orchestratorInitTx')) body.orchestratorInitSignature = first('orchestratorInitTx');
  if (pick('sessionInitTx').length) body.sessionInitSignatures = pick('sessionInitTx');
  if (first('keeperFundingTx')) body.keeperFundingSignature = first('keeperFundingTx');
  if (pick('dispersionInitTx').length) body.dispersionInitSignatures = pick('dispersionInitTx');
  return body;
}
