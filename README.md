# PayHop — Payroll payouts via MultiHopper

Payroll & contributor payouts on Solana, routed discreetly through
[MultiHopper](https://dev-docs.multihopper.com/quickstart). One CSV in,
scheduled multi-hop delivery out — up to 20 recipients per transfer.

Built for the **MultiHopper Build & Route Challenge** on
[Superteam Earn](https://superteam.fun/earn/listing/multihopper-build-and-route-challenge-up-to-dollar50000-revenue-share-1/)
(deadline **12 Jan 2027 04:59 WIB**).

## What it does

- **Multi-Send payroll (CSV):** paste or type `name,wallet,amount` rows.
  PayHop validates every address, converts amounts to raw units exactly
  (BigInt, no float error), splits into batches of ≤ 20 recipients, and
  creates one MultiHopper transfer per batch.
- **Single scheduled send:** one recipient, delivery in 5 min – 30 days.
- **Real MultiHopper v1 flow:** `estimate → create → prepare → sign
  (keeper-funding tx FIRST, confirm it, then the rest in order) →
  confirm-broadcast → poll status`. No step is skipped; the quote (0.5%
  fee, screening fee) is shown before any signing.
- **Receipts:** transfer IDs, statuses, Solscan links, exportable as CSV.
- **Non-custodial:** PayHop never holds funds or keys. Your wallet
  (Phantom) signs every transaction. The MultiHopper API key lives only
  in the server environment — it never reaches the browser.

## Verified listing facts (read 11 Dec 2026)

- Prize: **$5,000 guaranteed** (Earn fields: 1st $3,000 / 2nd $1,250 /
  3rd $750), growing to **$50,000 max** as total qualifying volume grows.
- **Revenue share: 0.25% of your own full-fee volume** ($2,500 per $1M),
  separate from the prize, uncapped, kept even if you don't win.
  Customers pay 0.5%; half goes to the integrator.
- **Qualification gate: ≥ $100,000 verified PRODUCTION (mainnet) volume
  per product, during the measurement window. Devnet volume does NOT
  count.** Circular / self-funded / prize-farming volume is excluded.
- Draft terms in the listing say the initial $5,000 award is conditional
  on $2M aggregate qualifying volume; the campaign page says the $5,000
  is guaranteed at any volume. **Unresolved contradiction — confirm with
  the MultiHopper team before counting on the prize.**
- **⚠️ Measurement-window conflict (unresolved):** the campaign page
  states the measurement period was **21 Oct – 30 Nov 2026** (already
  ended), while the Earn listing deadline is 12 Jan 2027. A product
  starting now may have NO qualifying window left. **This must be
  clarified with MultiHopper (builder Telegram) before investing in
  user acquisition.** See `PLAN.md`.
- Submit requires: live product URL + short demo video, repo/docs,
  registered integration identifier, verifiable transaction evidence,
  volume summary + genuine-use evidence. Gema submits himself on
  Superteam Earn (human-only) — see `SUBMIT-CHECKLIST.md`.

## Economics (so nobody is surprised)

| Volume | Customer fees (0.5%) | Your revenue (0.25%) |
|---|---|---|
| $100,000 (minimum to qualify) | $500 | $250 |
| $1,000,000 | $5,000 | $2,500 |

$100k volume ≈ 100 transfers of $1,000, or 1,000 transfers of $100.
Plus per-transfer costs: hop + network fees in SOL, and a screening fee
of 0.002 SOL per screened wallet on mainnet (non-refundable).

## Quick start

```bash
# Demo mode — no key, no wallet, no real funds. Full flow, simulated signing.
MH_MOCK=1 npm start        # http://localhost:3000  (tick "Demo mode" in the UI)

# Real devnet — needs a devnet API key (see below) + devnet SOL in Phantom.
MH_ENV=devnet MH_API_KEY=mh_test_... npm start

# Real mainnet — only after production onboarding with MultiHopper.
MH_ENV=mainnet MH_API_KEY=mh_live_... npm start
```

No dependencies. Node ≥ 20. Tests: `npm test` (15 tests, pure logic +
mock-server end-to-end flow).

## Getting a devnet API key (Gema does this — account creation)

1. Open the MultiHopper dashboard for devnet and create a key
   (`mh_test_...`). Keys are environment-specific and not interchangeable.
2. Copy `.env.example` to `.env`, set `MH_ENV=devnet` and `MH_API_KEY`.
3. Never commit `.env` or any key. Never paste a key into the browser UI.
4. Fund Phantom with **devnet SOL** (faucet) for test transfers.
5. For mainnet: complete **production onboarding** with MultiHopper first
   (the listing requires a registered integration identifier) — ask in
   the MultiHopper Builder Community (Telegram, linked from the listing).

## Architecture

```
browser (index.html + app.js)
   │  fetch /api/* only — no API key here
   ▼
server.mjs (Node, no deps) ── x-api-key ──► MultiHopper REST (devnet/mainnet)
   │  or MH_MOCK=1 ──► lib/mock.mjs (deterministic fake API)
   ▼
lib/multihopper.mjs   API client + tx ordering (keeper-first) + confirm grouping
lib/payroll.mjs       CSV parse/validate, batching, BigInt amounts, fee math
public/app.js         Phantom connect, quote, sign via @solana/web3.js, receipts
```

## Status & limits (honest)

- ✅ Working product: payroll CSV → quote → create → prepare → sign →
  confirm → status → receipts. Verified in mock mode + unit tests.
- ✅ Real API surface verified live: both `devnet.multihopper.com` and
  `multihopper.com` answer `401 MH_001` without a key (11 Dec 2026).
- ⏳ NOT yet verified against the real API: a live devnet transfer
  end-to-end (needs Gema's `mh_test_` key + devnet SOL).
- ⏳ NOT deployed publicly yet (Vercel/static + server proxy is the next
  step; the demo video needs a screen recording, not generation).
- ❌ NO real users / volume yet — and $100k of genuine mainnet volume is
  the actual prize gate. Building the product is the easy part; see
  `PLAN.md` for the distribution plan and the go/no-go gates.

## Privacy note (from MultiHopper docs)

Routing reduces simple origin→destination linkage; it does **not** erase
on-chain history or guarantee anonymity. Don't promise users otherwise.
