# PayHop — Build Plan (MultiHopper Build & Route Challenge)

Owner: Gema Rizky Utama (Gems) · X @Breecilla · Superteam
https://superteam.fun/earn/t/gemarizkyu
Listing: https://superteam.fun/earn/listing/multihopper-build-and-route-challenge-up-to-dollar50000-revenue-share-1/
Deadline: **12 Jan 2027 04:59 WIB** (~32 days from 11 Dec 2026) · 99 submissions

Human-only: Muse builds + prepares. Gema creates accounts/keys, joins
the Telegram, records the video, and submits on Superteam Earn himself.

## 1. Product choice — why payroll

Ideas listed by the sponsor include payroll, creator payouts, launch
distribution, stablecoin payments, OTC, treasury automation. Payroll was
chosen because:

- It is a **real, recurring need** (teams pay contributors every week/month),
  so repeat usage — a stated tie-breaker — is natural.
- It uses MultiHopper's **differentiating feature** (Multi-Send, up to 20
  recipients per transfer; scheduled/delayed delivery) instead of being a
  generic swap wrapper.
- It is **demonstrable without fake users**: a team lead can run a real
  payroll on devnet, and a real one on mainnet, with receipts.
- It fits Gema's existing network (bounty/agent communities pay
  contributors; hackathon teams split prizes) better than OTC/treasury
  products that need institutional users.

Product: **PayHop** — CSV payroll → quoted MultiHopper Multi-Send
transfers with configurable hops (3–10) and delivery delay (5 min–30 d),
plus a single-recipient scheduled send. Receipts + CSV export.

## 2. What is DONE (11 Dec 2026, this session)

- [x] Listing + campaign page + dev-docs read and verified (see README).
- [x] Repo skeleton: `server.mjs` (no-dep Node proxy, key never in browser),
      `lib/multihopper.mjs` (v1 client, keeper-first tx ordering),
      `lib/payroll.mjs` (CSV, BigInt amounts, batching, fee math),
      `lib/mock.mjs` (deterministic mock API), `public/` UI (Phantom
      signing via @solana/web3.js CDN, receipts, CSV export).
- [x] 15 tests passing (`npm test`): parsing, amounts, batching, fees,
      campaign economics, body builders, mock-server full flow.
- [x] Mock-mode smoke test via curl: config, estimate, UI serve.
- [x] Live API surface verified: devnet + mainnet return 401 MH_001
      without a key (i.e. endpoints exist and enforce auth).
- [x] Docs: README, this plan, SUBMIT-CHECKLIST.md.

## 3. Remaining work (in order)

### Phase A — Verify against the real devnet API (½–1 day, needs Gema)
1. Gema creates a devnet key (`mh_test_...`) in the MultiHopper dashboard.
2. Fund Phantom with devnet SOL; run a real 2-recipient payroll on devnet.
3. Fix whatever the real API returns differently from the docs
   (field names in `preparedTxs`, dispersion tx shape, error codes).
4. Record the devnet run (transfer IDs + Solscan devnet links) as evidence.

### Phase B — Deploy a live demo (½–1 day)
1. Deploy frontend + proxy (Vercel serverless or a small VPS; the proxy
   must hold the key server-side — GitHub Pages alone cannot do this).
2. Public demo in **mock mode** is acceptable for a first link; live
   devnet demo needs the key deployed as an env var.
3. Record the short demo video (screen recording, ≤ 3 min): CSV → quote →
   sign → delivery status → receipts. Video generation is unavailable;
   record the real screen.

### Phase C — Production onboarding (needs Gema + MultiHopper team)
1. Join the MultiHopper Builder Community (Telegram) + follow on X.
2. Confirm in the builder chat: (a) how a production integration is
   identified/attributed, (b) **the measurement-window conflict** —
   campaign page says 21 Oct–30 Nov 2026 (ended) vs Earn deadline
   12 Jan 2027, (c) whether the $5,000 guarantee needs $2M aggregate
   volume or not (listing draft terms vs campaign page disagree).
3. Complete production onboarding; get `mh_live_...` key + integration ID.

### Phase D — Real users & volume (the actual hard part, 2–4 weeks)
The prize gate is **$100,000 genuine mainnet volume** through PayHop.
That is not a coding problem; it is a distribution problem.
Realistic channels, in priority order:
1. **Dogfood it:** pay real people through PayHop — e.g. split a real
   prize/bounty payout, pay contributors for a real project. Even a
   $500–$2,000 real payroll is genuine usage evidence (not enough alone,
   but real).
2. **Bounty/agent communities Gema already belongs to:** offer PayHop as
   the payout tool for a community distribution (organisers already move
   this money; the pitch is receipts + scheduling + discretion).
3. **Small DAOs / hackathon teams:** prize splits and contributor pay.
4. **Content:** X thread + demo video showing a real payroll run; post in
   the builder community.
- Do NOT self-fund volume, cycle funds, or invent users: the listing
  explicitly excludes circular / prize-farming activity, and the review
  checks genuine usage. Getting caught = disqualification.

### Phase E — Submit (Gema, before 12 Jan 2027 04:59 WIB)
Live URL + video + repo + integration ID + tx evidence + volume summary.
Checklist in SUBMIT-CHECKLIST.md. **Do not submit before the MultiHopper
integration is live** (listing rule 3).

## 4. Go / no-go gates (decide honestly)

- **Gate 1 (this week): measurement window.** If MultiHopper confirms the
  qualifying window already ended 30 Nov 2026 and no new window applies
  to Earn entries, the prize is unreachable for a new product — STOP
  chasing the prize; keep PayHop only as a portfolio product + revenue
  share vehicle (0.25% still applies to any future volume).
- **Gate 2 (devnet verification):** if the real API differs materially
  from docs or devnet is unusable, reassess scope before mainnet work.
- **Gate 3 (volume, ~2 weeks in):** if no real distribution channel
  commits to routing payroll through PayHop, do not burn more weeks.
  A polished product + honest submission is still worth filing (traction
  judging means a no-volume entry won't win, but the repo/demo remain
  reusable for the OOBE MultiHopper side-track and future work).

## 5. Effort estimate

- Build to working product: done (~1 session).
- Real-API verification + fixes: 0.5–1 day.
- Deploy + demo video: 0.5–1 day.
- Production onboarding: 1–3 days (mostly waiting on the team).
- Distribution/volume: 2–4 weeks, open-ended, success not guaranteed.
- Submit package: ½ day.

## 6. Risks (verified, not hypothetical)

1. **Window already closed?** Campaign page: 21 Oct–30 Nov 2026.
   Earn deadline 12 Jan 2027. Needs team confirmation — top priority.
2. **Prize-terms contradiction:** $5,000 "guaranteed" vs conditional on
   $2M aggregate volume (listing draft terms). Confirm.
3. **99 submissions, top-3 only, volume-ranked.** A good product without
   $100k+ volume cannot win. Most entrants will also fail this gate.
4. **Fee drag on adoption:** 0.5% + hop/network/screening fees per
   transfer. For payroll this is a real cost vs a free direct transfer;
   the pitch must be scheduling + discretion + receipts, not "cheaper".
5. **Screening:** mainnet transfers are TRM-screened; flagged wallets
   lose the 0.002 SOL screening fee and the transfer is refused.
6. **No entry fee, but real money moves on mainnet.** Any mainnet test
   must use small amounts Gema explicitly approves.
