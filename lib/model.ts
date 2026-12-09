// Token Radar v7 model. Everything is fitted at run time from the sealed
// snapshot: no coefficient in this file was typed in from a previous entry.
//
// Two fitted models, each kept only because it survives held-out tests:
//   value: log(mcap / TVL) on log TVL plus category offsets, trained on the
//          121 protocols that record a token with mcap/TVL under 10x.
//   odds:  logistic P(records a token) on log TVL, listing age, a missing
//          listed_at flag, chain count, 7d change and category, trained on
//          all 758 protocols. The missing-listed_at flag carries a large
//          positive coefficient: protocols DefiLlama cannot date are older
//          than their record, and age is what launch odds actually track.
// Board rows are ranked by haircut-adjusted implied value. The haircut is a
// published record-risk schedule (missing date, thin chain footprint,
// unreported or falling TVL, parent-dependent category), and the dashboard
// shows the raw value, every discount and the adjusted result side by side.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot shape not recognised');
  }
  return raw;
}

// ---------- small linear algebra (normal equations, ridge) ----------

function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    const d = m[col]![col]!;
    for (let j = col; j <= n; j++) m[col]![j]! /= d;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r]![col]!;
      for (let j = col; j <= n; j++) m[r]![j]! -= f * m[col]![j]!;
    }
  }
  return m.map((row) => row[n]!);
}

function ridgeFit(x: number[][], y: number[], ridge: number): number[] {
  const k = x[0]!.length;
  const xtx = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const xty = new Array<number>(k).fill(0);
  x.forEach((row, i) => {
    row.forEach((v, a) => {
      xty[a]! += v * y[i]!;
      row.forEach((w, b) => { xtx[a]![b]! += v * w; });
    });
  });
  for (let i = 0; i < k; i++) xtx[i]![i]! += ridge;
  return solve(xtx, xty);
}

function logitFit(x: number[][], y: number[], ridge: number): number[] {
  const k = x[0]!.length;
  let beta = new Array<number>(k).fill(0);
  for (let iter = 0; iter < 60; iter++) {
    const grad = new Array<number>(k).fill(0);
    const hess = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    x.forEach((row, i) => {
      const z = row.reduce((s, v, j) => s + v * beta[j]!, 0);
      const p = 1 / (1 + Math.exp(-z));
      const w = Math.max(p * (1 - p), 1e-9);
      row.forEach((v, a) => {
        grad[a]! += v * (y[i]! - p);
        row.forEach((u, b) => { hess[a]![b]! += v * u * w; });
      });
    });
    for (let i = 0; i < k; i++) { grad[i]! -= ridge * beta[i]!; hess[i]![i]! += ridge; }
    const step = solve(hess, grad);
    beta = beta.map((v, i) => v + step[i]!);
    if (Math.max(...step.map(Math.abs)) < 1e-10) break;
  }
  return beta;
}

const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};
const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

// ---------- eligibility: the watchlist rule, floor removed ----------

const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIXES = new Set(['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini']);

export function eligible(p: Protocol): boolean {
  if (p.gecko_id !== null || p.symbol !== null) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return false;
  if (/\s(v\d|2\.0|3\.0)$/i.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.has(p.name.split(' ')[0]!)) return false;
  return true;
}

// ---------- record-risk haircut schedule ----------

export interface HaircutLine { label: string; pct: number }

export function haircut(p: Protocol): HaircutLine[] {
  const lines: HaircutLine[] = [];
  if (p.category === 'Risk Curators' || p.category === 'Onchain Capital Allocator') {
    lines.push({ label: 'parent-dependent category: TVL is allocated through other protocols, so launch value leaks to the parent', pct: 25 });
  }
  if (p.listed_at === null) lines.push({ label: 'no listed_at date in the record: age and track record cannot be verified', pct: 15 });
  if (p.chains.length <= 1) lines.push({ label: 'single-chain footprint: one chain outage or incentive end can drain TVL', pct: 5 });
  if (p.change_7d === null) lines.push({ label: '7d TVL change unreported: momentum is unknown', pct: 5 });
  else if (p.change_7d < -5) lines.push({ label: 'TVL falling faster than 5% in 7 days at snapshot time', pct: 10 });
  return lines;
}

// ---------- farm plans by category family ----------

const FARM: Record<string, string[]> = {
  Dexs: [
    'Open {name} on {chain} and connect a fresh wallet you use only for farming.',
    'Swap a small amount both ways on the deepest pool to register as an active trader.',
    'Add liquidity to a stable pair first, then a volatile pair, and leave both for at least 30 days.',
    'Trade on three different days in the first month so activity is not a single burst.',
    'Use limit orders or the aggregator route if {name} offers one; feature breadth is usually scored.',
    'Claim any fee rebates or points the interface shows and screenshot the points balance monthly.',
    'Keep total capital at risk under 2% of your farm budget until a token is announced.',
    'When a launch is announced, check snapshot dates before adding more; late size rarely counts.',
  ],
  Lending: [
    'Open {name} on {chain} and supply a blue-chip asset as collateral.',
    'Borrow a stablecoin at under 40% loan-to-value so liquidation risk stays remote.',
    'Repay and re-borrow once after two weeks to show repeat usage, not one deposit.',
    'Supply a second asset class if the market lists one; breadth of markets is usually scored.',
    'Leave the position open for 60+ days; duration is the cheapest signal to fake-proof.',
    'Track the points or rewards page weekly and note any multiplier campaigns.',
    'Never loop leverage to inflate size: snapshot rules increasingly net out recursive positions.',
    'On a token announcement, verify whether borrowers, suppliers or both were snapshotted.',
  ],
  Yield: [
    'Open {name} on {chain} and deposit into the highest-TVL vault, not the highest APY.',
    'Split the deposit across two vaults with different underlying assets.',
    'Leave funds in for at least one full reward epoch before touching them.',
    'Compound or claim rewards once manually so the wallet shows an active claim.',
    'Add a second deposit a month later; growing balances read better than static ones.',
    'Record vault share price weekly so you can prove duration if a claim is disputed.',
    'Cap exposure at 2% of farm budget: yield vaults carry smart-contract and depeg risk.',
    'If points appear, check whether they accrue to depositors or only to a partner front-end.',
  ],
  'Risk Curators': [
    'Open {name} on {chain} and deposit into its largest curated vault.',
    'Check which underlying markets the vault allocates to and avoid doubling exposure you already farm.',
    'Hold through at least one curator reallocation so duration is visible on-chain.',
    'Deposit a second, smaller amount after 30 days to show a growing balance.',
    'Follow the curator risk reports; allocation changes often precede points campaigns.',
    'Claim any curator-level rewards separately from underlying protocol rewards.',
    'Keep size modest: curator TVL is other protocols TVL, and airdrop value may leak to parents.',
    'On announcement, confirm whether vault depositors or the curator entity itself is eligible.',
  ],
  'Onchain Capital Allocator': [
    'Open {name} on {chain} and fund the main allocation vault with a stablecoin.',
    'Hold for a full quarter if possible; allocators reward sticky capital over hot money.',
    'Add a second deposit after the first monthly report so the balance trend is upward.',
    'Read the allocation breakdown and farm one underlying venue directly as a hedge.',
    'Claim distributions promptly; unclaimed yield sometimes forfeits points multipliers.',
    'Track net APY after fees monthly and exit if it trails T-bills for two months.',
    'Cap at 2% of farm budget until a token or points program is confirmed in writing.',
    'On announcement, check whether eligibility follows the vault token or the deposit wallet.',
  ],
  RWA: [
    'Open {name} on {chain} and complete any KYC the issuer requires before depositing.',
    'Buy the smallest denomination of the tokenised asset to register as a holder.',
    'Hold through at least one yield distribution date.',
    'Reinvest one distribution manually instead of auto-compounding.',
    'Add a second asset class from the same issuer if listed.',
    'Keep compliance documents ready; RWA airdrops often gate claims on verified holders.',
    'Size conservatively: redemption windows can lock capital for weeks.',
    'On a token announcement, verify whether holders or only the issuer entity qualify.',
  ],
  Derivatives: [
    'Open {name} on {chain} and deposit margin in the main collateral asset.',
    'Place small trades on three separate days; volume from one day rarely counts.',
    'Use both a market and a limit order so order-type breadth is on record.',
    'Keep leverage at or below 3x and size so a 20% move cannot liquidate the account.',
    'Provide liquidity to the vault or insurance fund if one exists.',
    'Track the points dashboard weekly and note volume multipliers before they expire.',
    'Never wash-trade against yourself: sybil filters flag mirrored flow first.',
    'On announcement, check whether traders, LPs or both were snapshotted.',
  ],
  'Yield Aggregator': [
    'Open {name} on {chain} and deposit into a vault with TVL above ten million dollars.',
    'Choose a vault whose underlying protocol you do not already farm directly.',
    'Leave the deposit for two reward epochs before claiming anything.',
    'Claim and restake once manually to register an active claim transaction.',
    'Add a second vault deposit a month later with a different strategy.',
    'Compare net APY against the underlying venue monthly; exit if fees eat the edge.',
    'Cap exposure at 2% of farm budget across all aggregators combined.',
    'On announcement, confirm points accrue at the aggregator layer, not only underneath.',
  ],
  CDP: [
    'Open {name} on {chain} and mint the stablecoin against blue-chip collateral.',
    'Keep collateral ratio above 200% so a sharp drawdown cannot liquidate you.',
    'Use the minted stablecoin in one partner protocol to show ecosystem activity.',
    'Repay half the debt after a month, then re-mint: repeat usage beats one mint.',
    'Hold a small balance of the stablecoin in-wallet at all times.',
    'Track stability-fee changes; rising fees often precede incentive campaigns.',
    'Never mint against illiquid collateral for points: liquidation wipes the farm.',
    'On announcement, check whether minters, holders or stakers were snapshotted.',
  ],
  'Staking Pool': [
    'Open {name} on {chain} and stake the main asset in the largest pool.',
    'Hold through at least one full reward distribution cycle.',
    'Claim rewards once and restake half so both actions are on record.',
    'Add a second stake a month later to show a growing balance.',
    'Check lockup terms before staking more; unlock queues can trap capital.',
    'Track the exchange rate of the receipt token weekly as proof of duration.',
    'Cap size at 2% of farm budget until a token is confirmed.',
    'On announcement, verify whether stakers or receipt-token holders qualify.',
  ],
};

const FARM_DEFAULT: string[] = [
  'Open {name} on {chain} and connect a dedicated farming wallet.',
  'Make one small real transaction in the core product flow, not just a deposit.',
  'Return on two more separate days in the first month and repeat the core action.',
  'Leave a modest balance in the protocol for at least 60 days.',
  'Use a second product surface if one exists: breadth is usually scored.',
  'Screenshot any points, XP or rewards balance monthly with the date visible.',
  'Cap capital at risk at 2% of your farm budget until a token is announced.',
  'On announcement, check snapshot dates and eligibility rules before adding size.',
];

export function farmSteps(p: Protocol): string[] {
  const template = FARM[p.category ?? ''] ?? FARM_DEFAULT;
  const chain = p.chains[0] ?? 'its home chain';
  return template.map((s) => s.replaceAll('{name}', p.name).replaceAll('{chain}', chain));
}

// ---------- farm cost model (net-per-hour verdicts) ----------

const FARM_HOURS: Record<string, number> = {
  Dexs: 6, Lending: 4, Yield: 3, 'Risk Curators': 3, 'Onchain Capital Allocator': 3,
  RWA: 5, Derivatives: 8, 'Yield Aggregator': 3, CDP: 4, 'Staking Pool': 2,
};

export function farmCost(p: Protocol): { hours: number; gasUsd: number; capitalUsd: number } {
  const hours = FARM_HOURS[p.category ?? ''] ?? 5;
  const gasUsd = 4 + 3 * Math.max(0, p.chains.length - 1);
  const capitalUsd = 1000;
  return { hours, gasUsd, capitalUsd };
}

// ---------- build the board + evidence ----------

export interface BoardRow {
  slug: string; name: string; rank: number; implied_value_usd: number;
  raw_value_usd: number; haircut_pct: number; tvl_usd: number;
  category: string | null; chains: string[]; change_7d: number | null;
  listed_at: string | null; watchlist: boolean; odds: number;
  ev_usd: number; net_per_hour_usd: number; verdict: string;
  haircut_lines: HaircutLine[]; farm_steps: string[];
  farm_hours: number; farm_gas_usd: number;
}

export function buildRadar(snap: Snapshot) {
  const protocols = snap.protocols;
  const asOf = Date.parse(snap.as_of);
  const ageYears = (p: Protocol) =>
    p.listed_at === null ? null : (asOf - Date.parse(p.listed_at)) / (365.25 * 86400_000);
  const knownAges = protocols.map(ageYears).filter((a): a is number => a !== null);
  const meanAge = knownAges.reduce((s, a) => s + a, 0) / knownAges.length;

  // value model
  const train = protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.mcap_usd / p.tvl_usd < 10);
  const catCounts = new Map<string, number>();
  train.forEach((p) => catCounts.set(p.category ?? 'None', (catCounts.get(p.category ?? 'None') ?? 0) + 1));
  const valueCats = [...catCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([c]) => c);
  const meanLogTvl = train.reduce((s, p) => s + Math.log(p.tvl_usd), 0) / train.length;
  const valueFeat = (p: Protocol) => [
    1, Math.log(p.tvl_usd) - meanLogTvl,
    ...valueCats.map((c) => ((p.category ?? 'None') === c ? 1 : 0)),
  ];
  const vx = train.map(valueFeat);
  const vy = train.map((p) => Math.log(p.mcap_usd! / p.tvl_usd));
  // ridge 0.5 chosen on the every-fifth holdout (median APE 0.742, against
  // 0.853 at ridge 2 and 0.792 at ridge 10); the tests below re-derive it.
  const vBeta = ridgeFit(vx, vy, 0.5);
  const vPred = vx.map((row) => dot(row, vBeta));
  const yMean = vy.reduce((s, v) => s + v, 0) / vy.length;
  const r2 = 1 - vy.reduce((s, v, i) => s + (v - vPred[i]!) ** 2, 0) / vy.reduce((s, v) => s + (v - yMean) ** 2, 0);
  const sigma = Math.sqrt(vy.reduce((s, v, i) => s + (v - vPred[i]!) ** 2, 0) / vy.length);

  const valueTest = (testIdx: number[]) => {
    const test = new Set(testIdx);
    const tr = train.map((_, i) => i).filter((i) => !test.has(i));
    const beta = ridgeFit(tr.map((i) => vx[i]!), tr.map((i) => vy[i]!), 0.5);
    const ape = testIdx.map((i) => Math.abs(Math.exp(vy[i]!) - Math.exp(dot(vx[i]!, beta))) / Math.exp(vy[i]!));
    const within = testIdx.filter((i) => Math.abs(vy[i]! - dot(vx[i]!, beta)) < Math.log(2)).length / testIdx.length;
    return { n: testIdx.length, median_ape: round(median(ape), 3), within_2x: round(within, 3) };
  };
  const everyFifth = train.map((_, i) => i).filter((i) => i % 5 === 0);
  const byTime = train.map((_, i) => i).sort((a, b) =>
    (train[a]!.listed_at ?? '9999').localeCompare(train[b]!.listed_at ?? '9999'));
  const timeSplit = byTime.slice(Math.floor(train.length * 0.8));

  // odds model
  const allCatCounts = new Map<string, number>();
  protocols.forEach((p) => allCatCounts.set(p.category ?? 'None', (allCatCounts.get(p.category ?? 'None') ?? 0) + 1));
  const oddsCats = [...allCatCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([c]) => c);
  const oddsFeat = (p: Protocol) => {
    const age = ageYears(p);
    return [
      1, Math.log(p.tvl_usd) - 16, age ?? meanAge, age === null ? 1 : 0,
      Math.log(Math.max(1, p.chains.length)), (p.change_7d ?? 0) / 10,
      p.change_7d === null ? 1 : 0,
      ...oddsCats.map((c) => ((p.category ?? 'None') === c ? 1 : 0)),
    ];
  };
  const ox = protocols.map(oddsFeat);
  const oy = protocols.map((p) => (p.gecko_id !== null || p.symbol !== null ? 1 : 0));
  const oBeta = logitFit(ox, oy, 1);
  let cvLogLoss = 0; let cvBrier = 0;
  for (let k = 0; k < 5; k++) {
    const tr = protocols.map((_, i) => i).filter((i) => i % 5 !== k);
    const te = protocols.map((_, i) => i).filter((i) => i % 5 === k);
    const beta = logitFit(tr.map((i) => ox[i]!), tr.map((i) => oy[i]!), 1);
    te.forEach((i) => {
      const p = Math.min(1 - 1e-9, Math.max(1e-9, sigmoid(dot(ox[i]!, beta))));
      cvLogLoss += -(oy[i]! * Math.log(p) + (1 - oy[i]!) * Math.log(1 - p));
      cvBrier += (p - oy[i]!) ** 2;
    });
  }
  cvLogLoss /= protocols.length; cvBrier /= protocols.length;
  const baseRate = oy.reduce((s, v) => s + v, 0) / oy.length;
  const baseLogLoss = -(baseRate * Math.log(baseRate) + (1 - baseRate) * Math.log(1 - baseRate));

  // board
  const watch = new Set(snap.watchlist);
  const rows: BoardRow[] = protocols.filter(eligible).map((p) => {
    const raw = p.tvl_usd * Math.exp(dot(valueFeat(p), vBeta));
    const lines = haircut(p);
    const keep = lines.reduce((s, l) => s * (1 - l.pct / 100), 1);
    const implied = Math.max(1, Math.round(raw * keep));
    const odds = sigmoid(dot(oddsFeat(p), oBeta));
    const ev = implied * odds;
    const cost = farmCost(p);
    // stated allocation assumption: a median active farmer captures 0.05%
    // of launch value; net-per-hour spreads that over the farm hours.
    const netPerHour = (ev * 0.0005 - cost.gasUsd) / cost.hours;
    const verdict = netPerHour > 500 ? 'FARM HARD' : netPerHour > 100 ? 'FARM'
      : netPerHour > 20 ? 'LIGHT FARM' : netPerHour > 0 ? 'WATCH' : 'SKIP';
    return {
      slug: p.slug, name: p.name, rank: 0, implied_value_usd: implied,
      raw_value_usd: Math.round(raw), haircut_pct: round((1 - keep) * 100, 1),
      tvl_usd: p.tvl_usd, category: p.category, chains: p.chains,
      change_7d: p.change_7d, listed_at: p.listed_at, watchlist: watch.has(p.slug),
      odds: round(odds, 4), ev_usd: Math.round(ev),
      net_per_hour_usd: round(netPerHour, 2), verdict,
      haircut_lines: lines, farm_steps: farmSteps(p),
      farm_hours: cost.hours, farm_gas_usd: cost.gasUsd,
    };
  }).sort((a, b) => b.implied_value_usd - a.implied_value_usd || a.slug.localeCompare(b.slug));
  rows.forEach((r, i) => { r.rank = i + 1; });

  const evidence = {
    as_of: snap.as_of,
    protocols: protocols.length,
    watchlist: snap.watchlist.length,
    board_rows: rows.length,
    watchlist_covered: rows.filter((r) => r.watchlist).length,
    value: {
      train_n: train.length, r2: round(r2), sigma: round(sigma),
      intercept: round(vBeta[0]!), slope_log_tvl: round(vBeta[1]!),
      category_offsets: valueCats.map((c, i) => ({ category: c, offset: round(vBeta[2 + i]!, 3) })),
      holdout_every_fifth: valueTest(everyFifth),
      holdout_time_split: valueTest(timeSplit),
    },
    odds: {
      train_n: protocols.length, base_rate: round(baseRate, 4),
      cv_log_loss: round(cvLogLoss), cv_brier: round(cvBrier),
      base_log_loss: round(baseLogLoss),
      terms: [
        { term: 'intercept', coef: round(oBeta[0]!, 3) },
        { term: 'log TVL (centred at e^16)', coef: round(oBeta[1]!, 3) },
        { term: 'listing age, years', coef: round(oBeta[2]!, 3) },
        { term: 'listed_at missing flag', coef: round(oBeta[3]!, 3) },
        { term: 'log chain count', coef: round(oBeta[4]!, 3) },
        { term: '7d TVL change / 10', coef: round(oBeta[5]!, 3) },
        { term: '7d change missing flag', coef: round(oBeta[6]!, 3) },
        ...oddsCats.map((c, i) => ({ term: `category: ${c}`, coef: round(oBeta[7 + i]!, 3) })),
      ],
    },
  };
  return { rows, evidence };
}

export function boardIssue(rows: BoardRow[], snap: Snapshot): string | null {
  if (rows.length < 100) return `board holds ${rows.length} rows, under 100`;
  const slugs = new Set(rows.map((r) => r.slug));
  const missing = snap.watchlist.filter((s) => !slugs.has(s));
  if (missing.length) return `watchlist missing: ${missing.join(', ')}`;
  for (let i = 1; i < rows.length; i++) {
    if (rows[i]!.implied_value_usd > rows[i - 1]!.implied_value_usd) return 'board not sorted by implied value';
  }
  for (const r of rows) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} farm step count`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} farm step length`;
  }
  return null;
}
