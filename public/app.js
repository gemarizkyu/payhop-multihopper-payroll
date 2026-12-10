// PayHop frontend — talks ONLY to this server's /api/* proxy (the MultiHopper
// API key never reaches the browser). Wallet signing via Phantom +
// @solana/web3.js (IIFE CDN, loaded on demand in live mode).
// In demo/mock mode the whole flow runs against the mock API with simulated
// signing — no wallet, no key, no real funds.

const $ = (id) => document.getElementById(id);
const SOL_MINT = 'So11111111111111111111111111111111111111112';
const USDC_MAINNET = 'EpjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const USDC_DEVNET = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';
const TOKENS = {
  SOL: { symbol: 'SOL', mint: SOL_MINT, decimals: 9 },
  USDC: { symbol: 'USDC', mint: USDC_MAINNET, decimals: 6, devnetMint: USDC_DEVNET },
};
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAX_DEST = 20;

let config = { env: 'devnet', mock: false, keyConfigured: false };
let walletPubkey = null;
let parsedRows = [];
let batches = [];
let receipts = [];
let mode = 'payroll';

function log(msg, cls = '') {
  const li = document.createElement('li');
  li.textContent = msg;
  if (cls) li.className = cls;
  $('log').appendChild(li);
}
function mockHeaders() {
  return $('mockToggle').checked ? { 'x-mh-mock': '1' } : {};
}
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...mockHeaders() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
function toRaw(amount, decimals) {
  const s = String(amount).trim();
  const [w, f = ''] = s.split('.');
  if (f.length > decimals) throw new Error(`Amount ${amount} exceeds ${decimals} decimals`);
  return BigInt((w + f.padEnd(decimals, '0')).replace(/^0+(?=\d)/, '') || '0').toString();
}
function parseCsv(text, decimals) {
  const rows = [];
  for (const [i, lineRaw] of text.split(/\r?\n/).entries()) {
    const line = lineRaw.trim();
    if (!line || line.startsWith('#')) continue;
    const cols = line.split(',').map((c) => c.trim());
    const wallet = cols.length >= 3 ? cols[1] : cols[0];
    const amount = cols[cols.length - 1];
    if (!BASE58.test(wallet) && Number.isNaN(Number(amount))) continue; // header
    if (!BASE58.test(wallet)) throw new Error(`Line ${i + 1}: invalid wallet ${wallet}`);
    if (Number.isNaN(Number(amount)) || Number(amount) <= 0) throw new Error(`Line ${i + 1}: invalid amount ${amount}`);
    rows.push({ name: cols.length >= 3 ? cols[0] : '', wallet, amount, amountRaw: toRaw(amount, decimals) });
  }
  if (!rows.length) throw new Error('No payroll rows found');
  const seen = new Set();
  for (const r of rows) {
    if (seen.has(r.wallet)) throw new Error(`Duplicate wallet ${r.wallet}`);
    seen.add(r.wallet);
  }
  return rows;
}
function token() {
  const t = { ...TOKENS[$('tokenSel').value] };
  if (t.symbol === 'USDC' && config.env === 'devnet') t.mint = t.devnetMint;
  return t;
}
function explorerUrl(sig) {
  const cluster = config.env === 'devnet' ? '?cluster=devnet' : '';
  return `https://solscan.io/tx/${sig}${cluster}`;
}

async function loadConfig() {
  try {
    config = await api('/api/config');
    $('configBar').textContent =
      `MultiHopper env: ${config.env} · API key: ${config.keyConfigured ? 'configured' : 'NOT configured'} · ` +
      `Mode: ${config.mock ? 'MOCK' : 'LIVE'}`;
    if (!config.keyConfigured) $('mockToggle').checked = true;
  } catch (e) {
    $('configBar').textContent = `Could not reach server: ${e.message}`;
  }
}

$('connectBtn').onclick = async () => {
  try {
    const sol = window.solana;
    if (!sol?.isPhantom) throw new Error('Phantom wallet not found — install it or use demo mode.');
    const res = await sol.connect();
    walletPubkey = res.publicKey.toString();
    $('walletLabel').textContent = `Connected: ${walletPubkey}`;
    $('sendBtn').disabled = false;
    log(`Wallet connected: ${walletPubkey}`, 'ok');
  } catch (e) { log(`Wallet connect failed: ${e.message}`, 'err'); }
};

$('mockToggle').onchange = () => {
  $('sendBtn').disabled = !$('mockToggle').checked && !walletPubkey;
  log($('mockToggle').checked ? 'Demo mode ON — mock API, simulated signing.' : 'Demo mode OFF — live MultiHopper API.');
};
$('tabPayroll').onclick = () => { mode = 'payroll'; $('tabPayroll').classList.add('active'); $('tabSingle').classList.remove('active'); $('payrollPane').hidden = false; $('singlePane').hidden = true; };
$('tabSingle').onclick = () => { mode = 'single'; $('tabSingle').classList.add('active'); $('tabPayroll').classList.remove('active'); $('singlePane').hidden = false; $('payrollPane').hidden = true; };

$('sampleBtn').onclick = () => {
  $('csvInput').value = [
    'name,wallet,amount',
    'Alice,7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU,1.5',
    'Bob,DmN7y5o8KXkPZ2mQwErT4vBn6HjL9sF3gD1aC5eV8xRt,0.75',
    'Carol,9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVZRdeZ9f8a,2.0',
  ].join('\n');
  $('parseBtn').click();
};

$('parseBtn').onclick = () => {
  try {
    parsedRows = parseCsv($('csvInput').value, token().decimals);
    batches = [];
    for (let i = 0; i < parsedRows.length; i += MAX_DEST) batches.push(parsedRows.slice(i, i + MAX_DEST));
    const total = parsedRows.reduce((a, r) => a + Number(r.amount), 0);
    $('parseOut').textContent = `${parsedRows.length} recipients · ${batches.length} batch(es) · total ${total} ${token().symbol}`;
    const tb = $('previewTable').querySelector('tbody');
    tb.innerHTML = parsedRows.map((r, i) =>
      `<tr><td>${i + 1}</td><td>${r.name || '—'}</td><td>${r.wallet}</td><td>${r.amount}</td><td>${r.amountRaw}</td></tr>`).join('');
    $('previewTable').hidden = false;
    log(`Parsed ${parsedRows.length} recipients in ${batches.length} batch(es).`, 'ok');
  } catch (e) { $('parseOut').textContent = e.message; log(e.message, 'err'); }
};

function currentPlan() {
  const t = token();
  const hops = Number($('hopsInput').value);
  const arrivalSeconds = Number($('delaySel').value);
  if (!Number.isInteger(hops) || hops < 3 || hops > 10) throw new Error('Hops must be 3–10');
  if (mode === 'single') {
    const wallet = $('singleWallet').value.trim();
    const amount = $('singleAmount').value.trim();
    if (!BASE58.test(wallet)) throw new Error('Invalid recipient wallet');
    if (!amount || Number(amount) <= 0) throw new Error('Invalid amount');
    return { single: true, t, hops, arrivalSeconds, rows: [{ name: '', wallet, amount, amountRaw: toRaw(amount, t.decimals) }] };
  }
  if (!parsedRows.length) throw new Error('Validate a payroll CSV first');
  return { single: false, t, hops, arrivalSeconds, rows: parsedRows };
}

$('quoteBtn').onclick = async () => {
  try {
    const plan = currentPlan();
    const lines = [];
    for (let b = 0; b < batches.length || (plan.single && b === 0); b++) {
      const rows = plan.single ? plan.rows : batches[b];
      const amountRaw = rows.reduce((a, r) => (BigInt(a) + BigInt(r.amountRaw)).toString(), '0');
      const q = await api('/api/transfers/estimate', {
        method: 'POST',
        body: { tokenMint: plan.t.mint, amountRaw, tokenDecimals: plan.t.decimals, hops: plan.hops },
      });
      const fee = BigInt(q.percentFeeRaw || '0');
      const feeTokens = Number(fee) / 10 ** plan.t.decimals;
      lines.push(`Batch ${b + 1}: ${rows.length} recipient(s), principal ${rows.reduce((a, r) => a + Number(r.amount), 0)} ${plan.t.symbol} · ` +
        `0.5% fee ≈ ${feeTokens} ${plan.t.symbol} · tier ${q.tier || '?'} · screening ≈ 0.002 SOL/wallet (mainnet)`);
      if (plan.single) break;
    }
    $('quoteOut').textContent = lines.join('\n');
    log('Quote received.', 'ok');
  } catch (e) { $('quoteOut').textContent = e.message; log(e.message, 'err'); }
};

function loadWeb3() {
  return new Promise((resolve, reject) => {
    if (window.solanaWeb3) return resolve(window.solanaWeb3);
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@solana/web3.js@1.98.0/lib/index.iife.min.js';
    s.onload = () => resolve(window.solanaWeb3);
    s.onerror = () => reject(new Error('Failed to load @solana/web3.js from CDN'));
    document.head.appendChild(s);
  });
}

async function signAllLive(orderedTxs) {
  const web3 = await loadWeb3();
  const signed = [];
  for (const tx of orderedTxs) {
    const bytes = Uint8Array.from(atob(tx.base64), (c) => c.charCodeAt(0));
    let versioned;
    try { versioned = web3.VersionedTransaction.deserialize(bytes); }
    catch { versioned = web3.Transaction.from(bytes); }
    const signedTx = await window.solana.signTransaction(versioned);
    const sig = await (async () => {
      const conn = new web3.Connection(
        config.env === 'devnet' ? 'https://api.devnet.solana.com' : 'https://api.mainnet-beta.solana.com', 'confirmed');
      return web3.sendRawTransaction(signedTx.serialize(), { skipPreflight: false });
    })();
    signed.push({ key: tx.key, signature: sig });
    log(`Broadcast ${tx.key}: ${sig}`, 'ok');
  }
  return signed;
}

$('sendBtn').onclick = async () => {
  try {
    const plan = currentPlan();
    const mockMode = $('mockToggle').checked;
    if (!mockMode && !walletPubkey) throw new Error('Connect a wallet first (or enable demo mode).');
    const sourceOwner = mockMode ? 'MockWallet11111111111111111111111111111111' : walletPubkey;
    const list = plan.single ? [plan.rows] : batches;
    for (let b = 0; b < list.length; b++) {
      const rows = list[b];
      const amountRaw = rows.reduce((a, r) => (BigInt(a) + BigInt(r.amountRaw)).toString(), '0');
      const body = plan.single
        ? { tokenMint: plan.t.mint, amountRaw, amountTokens: rows[0].amount, tokenDecimals: plan.t.decimals, tokenSymbol: plan.t.symbol, sourceOwner, recipientWallet: rows[0].wallet, hops: plan.hops, arrivalSeconds: plan.arrivalSeconds, externalId: `payhop-${Date.now()}-${b}` }
        : { tokenMint: plan.t.mint, amountRaw, amountTokens: rows.reduce((a, r) => a + Number(r.amount), 0).toString(), tokenDecimals: plan.t.decimals, tokenSymbol: plan.t.symbol, sourceOwner, destinations: rows.map((r) => ({ wallet: r.wallet, amountRaw: r.amountRaw })), hops: plan.hops, arrivalSeconds: plan.arrivalSeconds, externalId: `payhop-${Date.now()}-${b}` };
      log(`Batch ${b + 1}/${list.length}: creating transfer (${rows.length} recipient(s))…`);
      const transfer = await api('/api/transfers', { method: 'POST', body });
      log(`Created transfer #${transfer.id} (${transfer.status}).`, 'ok');
      const prep = await api(`/api/transfers/${transfer.id}/prepare`, { method: 'POST' });
      const ptx = prep.preparedTxs;
      const ordered = [];
      if (ptx.keeperFundingTx) ordered.push({ key: 'keeperFundingTx', base64: ptx.keeperFundingTx });
      for (const x of ptx.routeInitTxs || []) ordered.push({ key: 'routeInitTx', base64: x });
      if (ptx.orchestratorInitTx) ordered.push({ key: 'orchestratorInitTx', base64: ptx.orchestratorInitTx });
      for (const x of ptx.sessionInitTxs || []) ordered.push({ key: 'sessionInitTx', base64: x });
      for (const x of ptx.dispersionInitTxs || []) ordered.push({ key: 'dispersionInitTx', base64: x });
      let signed;
      if (mockMode) {
        signed = ordered.map((tx, i) => ({ key: tx.key, signature: `mock-sig-${transfer.id}-${i}` }));
        log(`Demo mode: simulated signing of ${ordered.length} tx(s).`, 'ok');
      } else {
        // Keeper funding FIRST, confirm it immediately, then the rest in order.
        const keeper = ordered.find((t) => t.key === 'keeperFundingTx');
        const rest = ordered.filter((t) => t.key !== 'keeperFundingTx');
        const signedKeeper = await signAllLive(keeper ? [keeper] : []);
        await api(`/api/transfers/${transfer.id}/confirm-broadcast`, {
          method: 'POST',
          body: { keeperFundingSignature: signedKeeper[0]?.signature },
        });
        log('Keeper funding confirmed.', 'ok');
        signed = [...signedKeeper, ...(await signAllLive(rest))];
      }
      const grouped = {};
      for (const s of signed) (grouped[s.key] ||= []).push(s.signature);
      const confirmBody = {};
      if (grouped.routeInitTx) confirmBody.routeInitSignatures = grouped.routeInitTx;
      if (grouped.orchestratorInitTx) confirmBody.orchestratorInitSignature = grouped.orchestratorInitTx[0];
      if (grouped.sessionInitTx) confirmBody.sessionInitSignatures = grouped.sessionInitTx;
      if (grouped.keeperFundingTx) confirmBody.keeperFundingSignature = grouped.keeperFundingTx[0];
      if (grouped.dispersionInitTx) confirmBody.dispersionInitSignatures = grouped.dispersionInitTx;
      const confirmed = await api(`/api/transfers/${transfer.id}/confirm-broadcast`, { method: 'POST', body: confirmBody });
      log(`Batch ${b + 1} confirmed — status: ${confirmed.status}.`, 'ok');
      const final = await api(`/api/transfers/${transfer.id}`);
      receipts.push({ batch: b + 1, id: transfer.id, status: final.status, recipients: rows.length, total: rows.reduce((a, r) => a + Number(r.amount), 0) + ' ' + plan.t.symbol, sig: signed[0]?.signature || '' });
      renderReceipts();
    }
    log('All batches submitted.', 'ok');
  } catch (e) { log(`Send failed: ${e.message}`, 'err'); }
};

function renderReceipts() {
  const tb = $('receiptTable').querySelector('tbody');
  tb.innerHTML = receipts.map((r) =>
    `<tr><td>${r.batch}</td><td>${r.id}</td><td>${r.status}</td><td>${r.recipients}</td><td>${r.total}</td>` +
    `<td>${r.sig ? `<a href="${explorerUrl(r.sig)}" target="_blank" rel="noopener">Solscan</a>` : '—'}</td></tr>`).join('');
  $('exportBtn').disabled = false;
}
$('exportBtn').onclick = () => {
  const csv = ['batch,transferId,status,recipients,total,firstSignature',
    ...receipts.map((r) => `${r.batch},${r.id},${r.status},${r.recipients},"${r.total}",${r.sig}`)].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'payhop-receipts.csv';
  a.click();
};

loadConfig();
