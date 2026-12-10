// PayHop — payroll & contributor payouts routed through MultiHopper.
// Pure logic: CSV parsing, validation, batching, fee/volume math.
// No network, no secrets. Tested in test/payroll.test.mjs.

export const SOL_MINT = 'So11111111111111111111111111111111111111112';
export const USDC_MAINNET_MINT = 'EpjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
// Commonly used devnet USDC mint (faucet token). Override via env/config if yours differs.
export const USDC_DEVNET_MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';

export const TOKENS = {
  SOL: { symbol: 'SOL', mint: SOL_MINT, decimals: 9 },
  USDC: { symbol: 'USDC', mint: USDC_MAINNET_MINT, decimals: 6, devnetMint: USDC_DEVNET_MINT },
};

// MultiHopper v1 caps a Multi-Send transfer at 20 destinations.
export const MAX_DESTINATIONS_V1 = 20;
// Hops range accepted by the API (3–10).
export const MIN_HOPS = 3;
export const MAX_HOPS = 10;
// arrivalSeconds range accepted by the API: 60s .. 30 days.
export const MIN_ARRIVAL_SECONDS = 60;
export const MAX_ARRIVAL_SECONDS = 2592000;

// Base58 alphabet (no 0, O, I, l). Solana addresses are 32–44 chars.
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function isValidSolanaAddress(addr) {
  return typeof addr === 'string' && BASE58.test(addr.trim());
}

export function toRaw(amountTokens, decimals) {
  // String-safe: avoid float error by scaling on the decimal string.
  const s = String(amountTokens).trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`Invalid amount: ${amountTokens}`);
  const [whole, frac = ''] = s.split('.');
  if (frac.length > decimals) throw new Error(`Amount ${amountTokens} exceeds ${decimals} decimals`);
  const scaled = whole + frac.padEnd(decimals, '0');
  const raw = BigInt(scaled.replace(/^0+(?=\d)/, '') || '0');
  if (raw <= 0n) throw new Error(`Amount must be > 0: ${amountTokens}`);
  return raw.toString();
}

export function fromRaw(raw, decimals) {
  const s = BigInt(raw).toString().padStart(decimals + 1, '0');
  const whole = s.slice(0, -decimals).replace(/^0+(?=\d)/, '') || '0';
  const frac = s.slice(-decimals).replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole;
}

/**
 * Parse a payroll CSV.
 * Accepted headers (case-insensitive, any order): name, wallet, amount.
 * Header row is optional — a row whose 2nd column is not a valid address
 * and whose 3rd column is not numeric is treated as a header and skipped.
 * Lines starting with # and blank lines are ignored.
 * Returns [{ name, wallet, amount, amountRaw }] with amount in token units.
 * Throws on the first problem, naming the line number.
 */
export function parsePayrollCsv(text, { decimals }) {
  const rows = [];
  const lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const rawLine = lines[i].trim();
    if (!rawLine || rawLine.startsWith('#')) continue;
    const cols = rawLine.split(',').map((c) => c.trim());
    if (cols.length < 2) throw new Error(`Line ${lineNo}: need at least wallet,amount`);
    // Header detection: wallet col not an address AND amount col not numeric.
    const walletCol = cols.length === 2 ? cols[0] : cols[1];
    const amountCol = cols[cols.length - 1];
    if (!isValidSolanaAddress(walletCol) && Number.isNaN(Number(amountCol))) continue;
    const name = cols.length >= 3 ? cols[0] : '';
    const wallet = cols.length >= 3 ? cols[1] : cols[0];
    const amount = cols.length >= 3 ? cols[2] : cols[1];
    if (!isValidSolanaAddress(wallet)) {
      throw new Error(`Line ${lineNo}: invalid Solana wallet address: ${wallet}`);
    }
    if (Number.isNaN(Number(amount)) || Number(amount) <= 0) {
      throw new Error(`Line ${lineNo}: invalid amount: ${amount}`);
    }
    rows.push({ name, wallet, amount: String(amount), amountRaw: toRaw(amount, decimals), lineNo });
  }
  if (rows.length === 0) throw new Error('No payroll rows found in CSV');
  const seen = new Set();
  for (const r of rows) {
    if (seen.has(r.wallet)) throw new Error(`Duplicate wallet ${r.wallet} (line ${r.lineNo})`);
    seen.add(r.wallet);
  }
  return rows;
}

/** Split rows into Multi-Send batches of at most MAX_DESTINATIONS_V1. */
export function batchRecipients(rows, maxPerBatch = MAX_DESTINATIONS_V1) {
  const batches = [];
  for (let i = 0; i < rows.length; i += maxPerBatch) {
    batches.push(rows.slice(i, i + maxPerBatch));
  }
  return batches;
}

/** Sum of amountRaw across rows, as a decimal string. */
export function totalRaw(rows) {
  return rows.reduce((acc, r) => (BigInt(acc) + BigInt(r.amountRaw)).toString(), '0');
}

/**
 * Fee math, matching MultiHopper pricing docs.
 * percentFeeBps 50 = 0.5% of principal (customer fee).
 * Integrator keeps half: 0.25% of full-fee volume.
 * Screening (v1): 0.002 SOL per screened wallet, paid at deploy.
 */
export function quoteFees({ amountRaw, decimals, percentFeeBps = 50, screenedWallets = 0 }) {
  const principal = BigInt(amountRaw);
  const feeRaw = (principal * BigInt(percentFeeBps)) / 10000n;
  const integratorRaw = feeRaw / 2n;
  const screeningLamports = BigInt(screenedWallets) * 2000000n; // 0.002 SOL each
  return {
    principalRaw: amountRaw,
    percentFeeRaw: feeRaw.toString(),
    percentFeeTokens: fromRaw(feeRaw.toString(), decimals),
    integratorRaw: integratorRaw.toString(),
    integratorTokens: fromRaw(integratorRaw.toString(), decimals),
    screeningLamports: screeningLamports.toString(),
    screeningSol: fromRaw(screeningLamports.toString(), 9),
  };
}

/**
 * Campaign economics for the Superteam listing.
 * qualifyingVolumeUsd -> { integratorRevenueUsd, customerFeesUsd, transfersAtAvgSize }
 */
export function campaignEconomics({ volumeUsd, avgTransferUsd = 1000 }) {
  const v = Number(volumeUsd);
  return {
    volumeUsd: v,
    customerFeesUsd: +(v * 0.005).toFixed(2), // 0.5%
    integratorRevenueUsd: +(v * 0.0025).toFixed(2), // 0.25%
    transfersNeeded: Math.ceil(v / avgTransferUsd),
    qualifiesForPrize: v >= 100000,
  };
}

export function validateRouteOptions({ hops, arrivalSeconds }) {
  if (!Number.isInteger(hops) || hops < MIN_HOPS || hops > MAX_HOPS) {
    throw new Error(`hops must be an integer ${MIN_HOPS}–${MAX_HOPS}`);
  }
  if (!Number.isInteger(arrivalSeconds) || arrivalSeconds < MIN_ARRIVAL_SECONDS || arrivalSeconds > MAX_ARRIVAL_SECONDS) {
    throw new Error(`arrivalSeconds must be ${MIN_ARRIVAL_SECONDS}–${MAX_ARRIVAL_SECONDS}`);
  }
}

export function sampleCsv() {
  return [
    'name,wallet,amount',
    'Alice,7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU,1.5',
    'Bob,DmN7y5o8KXkPZ2mQwErT4vBn6HjL9sF3gD1aC5eV8xRt,0.75',
    'Carol,9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVZRdeZ9f8a,2.0',
  ].join('\n');
}
