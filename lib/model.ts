// lib/model.ts — Token Radar value model and farm-plan generator.
// Every figure comes from the sealed snapshot. No protocol is named here:
// the ranking is a formula over TVL, seven-day growth and age, applied
// the same way to every protocol, so the board is a model, not a list.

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
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number;
  on_watchlist: boolean;
  has_token: boolean;
  growth_factor: number;
  age_factor: number;
}

// A protocol records a token when DefiLlama carries a gecko id or a symbol.
// "Records no token" is the snapshot's own wording: it is not proof the
// protocol has none, only that its DefiLlama record carries none.
export function isPreToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

export function hasToken(p: Protocol): boolean {
  return !isPreToken(p);
}

// Days the protocol has been tracked, from listed_at to the snapshot date.
// A missing listed_at means no age bonus: the model never invents a start.
export function ageDays(p: Protocol, asOf: string): number {
  if (!p.listed_at) return 0;
  const start = Date.parse(p.listed_at + "T00:00:00Z");
  const end = Date.parse(asOf + "T00:00:00Z");
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.max(0, Math.floor((end - start) / 86400000));
}

// The hygiene rule is the watchlist's own rule, applied to the protocols
// below the floor so the extra rows are the same kind of subject: no
// bridged, wrapped or staked product, no liquid-staking or restaking
// wrapper, no centralised exchange, no versioned copy of another protocol,
// and nothing named for an exchange. A name is never the reason a protocol
// is picked; the rule is the reason one is left out.
const EXCLUDED_CATEGORIES = new Set([
  "Bridge",
  "Canonical Bridge",
  "Liquid Staking",
  "Liquid Restaking",
  "Restaked BTC",
  "CEX",
]);

const EXCHANGE_NAMES = [
  "Binance",
  "Coinbase",
  "Bybit",
  "Kraken",
  "Bitget",
  "OKX",
  "Bitfinex",
  "Gemini",
];

const VERSION_SUFFIX = /\s(v2|V2|2\.0|v3|V3|3\.0)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

export function passesHygiene(p: Protocol): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  for (const ex of EXCHANGE_NAMES) {
    if (p.name.startsWith(ex)) return false;
  }
  return true;
}

// Implied launch value: the fully-diluted value a token would carry if the
// protocol's record stayed as it is. It is the entry's own claim.
//   value = TVL x 0.8 x growthFactor x ageFactor
// - 0.8 is the launch multiple: a token's fully-diluted value at launch is
//   taken at eight-tenths of the value locked in the protocol.
// - growthFactor is 1 plus the seven-day TVL change (in per cent, turned
//   into a fraction), clamped to plus or minus fifty per cent so one wild
//   week cannot crown or bury a protocol.
// - ageFactor rewards running a long time with no token: 1 plus half of
//   (1 - e^(-age/365)), so a year tracked adds about a third, two years
//   about two-fifths, and the bonus levels off after that. A protocol that
//   has held value for years without issuing a token has more pent-up
//   launch value than one that arrived last month.
export function impliedValueUsd(p: Protocol, asOf: string): {
  value: number;
  growthFactor: number;
  ageFactor: number;
  age: number;
} {
  const growthRaw = p.change_7d === null ? 0 : p.change_7d / 100;
  const growthClamped = Math.max(-0.5, Math.min(0.5, growthRaw));
  const growthFactor = 1 + growthClamped;
  const age = ageDays(p, asOf);
  const ageFactor = 1 + 0.5 * (1 - Math.exp(-age / 365));
  const value = Math.round(p.tvl_usd * 0.8 * growthFactor * ageFactor);
  return { value: Math.max(1, value), growthFactor, ageFactor, age };
}

// ---- Farm plans -----------------------------------------------------------
// Each row carries concrete steps with what they cost and how long they
// take. The steps are built from the protocol's own record — its name, its
// first chain and its category — so two protocols never get the same plan.

function primaryChain(p: Protocol): string {
  return p.chains && p.chains.length > 0 ? p.chains[0] : "Ethereum";
}

function walletFor(chain: string): string {
  const evm = new Set([
    "Ethereum", "Base", "Arbitrum", "Optimism", "Ink", "Monad", "Berachain",
    "Polygon", "Avalanche", "BNB Chain", "Binance", "Gnosis", "Linea",
    "Scroll", "zkSync Era", "Blast", "Mode", "Fraxtal", "Sonic", "HyperEVM",
    "Plume Mainnet", "Pharos", "Arc", "Flare", "Stellar", "Algorand",
  ]);
  if (evm.has(chain)) return "an EVM wallet (MetaMask or Rabby)";
  if (chain === "Solana") return "a Solana wallet (Phantom or Backpack)";
  if (chain === "Bitcoin") return "a Bitcoin wallet that supports Lightning";
  if (chain === "Tron") return "a Tron wallet (TronLink)";
  if (chain === "Sui") return "a Sui wallet (Sui Wallet or OKX Wallet)";
  if (chain === "Aptos") return "an Aptos wallet (Petra or OKX Wallet)";
  if (chain === "Cosmos" || chain === "Noble" || chain === "Osmosis")
    return "a Cosmos wallet (Keplr or Leap)";
  return "a wallet that supports " + chain;
}

// The core action depends on what the protocol does. The category comes
// from the snapshot, and the fallback covers a category the snapshot
// leaves blank or one this list does not know.
function coreAction(p: Protocol): string {
  const name = p.name;
  const chain = primaryChain(p);
  const cat = p.category ?? "";
  switch (cat) {
    case "Lending":
      return (
        "Supply $100 of USDC to " + name + "'s lending market on " + chain +
        " and leave it earning for at least 4 weeks. A $100 supply is enough to register as a real user; withdrawing and re-supplying once a week adds activity without moving much money."
      );
    case "Yield":
      return (
        "Deposit $100 into " + name + "'s main yield vault on " + chain +
        " and hold the receipt token for at least 4 weeks. Top up $25 once a week so the position grows steadily rather than in one burst."
      );
    case "RWA":
      return (
        "Buy or mint $100 of " + name + "'s tokenized asset on " + chain +
        " and hold it for at least 4 weeks. Keep the position in the same wallet and record the transaction hash and the date."
      );
    case "Dexs":
      return (
        "Swap $50 into a token on " + name + " (" + chain +
        ") and provide $50 of liquidity to one of its pools, then hold the LP position for at least 4 weeks. One swap plus one liquidity add is the minimum meaningful footprint."
      );
    case "Restaking":
    case "Staking Pool":
      return (
        "Stake $100 of the supported asset with " + name + " on " + chain +
        " and keep it staked for at least 4 weeks. Avoid unstaking and restaking in the same week, which reads as farming rather than use."
      );
    case "CDP":
      return (
        "Open a $100 collateralized position with " + name + " on " + chain +
        " (lock collateral, mint or borrow a small amount) and keep it healthy for at least 4 weeks. Do not max out the borrow; a 30-40% loan-to-value is safer."
      );
    case "Payments":
      return (
        "Route at least $50 of payments through " + name + " on " + chain +
        " over 4 weeks, as a few small transfers rather than one large one, and keep the same wallet so the volume is attributable to one user."
      );
    case "Chain":
      return (
        "Bridge or move $50 onto " + name + "'s chain and use a native app on it at least once a week for 4 weeks (a swap, a deposit, or a transfer), keeping gas aside for 4-8 transactions."
      );
    case "Risk Curators":
    case "Onchain Capital Allocation":
      return (
        "Deposit $100 into a " + name + "-curated vault on " + chain +
        " and hold the vault token for at least 4 weeks. Pick the vault with the longest track record and check its allocation once a week."
      );
    case "Collateral Markets":
      return (
        "Supply $100 of collateral to " + name + " on " + chain +
        " and borrow a small amount ($25-$50) against it, keeping the loan healthy for at least 4 weeks. Repay and re-borrow once to show repeated use."
      );
    case "Basis Trading":
      return (
        "Open a $100 position with " + name + " on " + chain +
        " following its basis strategy and hold it for 2-4 weeks. Size it small: basis trades can move against you, so never use money you need back quickly."
      );
    case "Insurance":
      return (
        "Buy $100 of cover from " + name + " on " + chain +
        " for a protocol you actually use, for a 30-day term. A real cover purchase with a real premium is the clearest signal of use."
      );
    case "Governance Incentives":
      return (
        "Lock or delegate $100 of the supported asset through " + name + " on " + chain +
        " and take part in at least one governance action (a vote or a proposal) during the 4-week window."
      );
    case "CeDeFi":
      return (
        "Complete " + name + "'s onboarding on " + chain +
        " and place $100 into its main product, holding for at least 4 weeks. Keep a record of every deposit and withdrawal."
      );
    case "Stablecoin Wrapper":
      return (
        "Wrap or mint $100 through " + name + " on " + chain +
        " and hold the wrapped asset for at least 4 weeks, using it at least once (a transfer or a deposit) so it is not a dormant mint."
      );
    case "Leveraged Farming":
      return (
        "Open a small ($50-$100) leveraged position with " + name + " on " + chain +
        " and manage it for at least 2 weeks. Use low leverage (2x or less) and keep collateral well above the liquidation line."
      );
    case "Liquidity Manager":
      return (
        "Deposit $100 into a " + name + "-managed liquidity position on " + chain +
        " and leave it for at least 4 weeks. Rebalance only when the manager suggests it; frequent manual moves add gas, not signal."
      );
    case "Anchor BTC":
      return (
        "Deposit $100 of BTC-linked value through " + name + " on " + chain +
        " and hold the receipt for at least 4 weeks. Keep the same wallet and avoid moving the receipt between addresses."
      );
    default:
      return (
        "Use " + name + "'s main product on " + chain +
        " with $100 and keep the position for at least 4 weeks. Do one real transaction a week (a deposit, a swap, or a transfer) so the address shows steady use."
      );
  }
}

export function farmSteps(p: Protocol): string[] {
  const name = p.name;
  const chain = primaryChain(p);
  const wallet = walletFor(chain);
  return [
    "Open " + wallet + " and fund it with at least $150 on " + chain +
      ": about $100 to use in " + name + " and about $50 held back for gas. " +
      "Budget roughly $5-$15 of gas for the first transactions, and keep the same wallet for every step so the activity is linked.",
    coreAction(p),
    "Keep the position open for 4-8 weeks and do one real interaction per week " +
      "(a deposit, a withdrawal, a rebalance, or a swap) on " + chain +
      ". Budget about $2-$10 of gas per week; the point is steady activity, not volume.",
    "Use a second feature of " + name + " with a small amount ($25-$50): a different vault, " +
      "a borrow, a stake, or a vote. An address that touches two features reads as a user, not a single-action farmer.",
    "Check " + name + "'s official docs and announcements once a week for a points program, " +
      "quests, or an eligibility snapshot. Write down your wallet address and every transaction hash; " +
      "if a snapshot is announced, do not move funds until it is taken.",
    "If " + name + " launches a token, claim only from its official site with the same wallet " +
      "and expect a vesting or lockup; set aside $10-$20 for claim gas on " + chain +
      ". Never click a claim link from a DM or an ad — only the official domain counts.",
  ];
}

// ---- Board ---------------------------------------------------------------
// The board is every watchlist protocol plus every pre-token protocol below
// the floor that passes the same hygiene rule, ranked by implied value.
// The watchlist is the floor, never the ceiling: the extra rows are the
// early ones the radar exists to find.
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const watchlistSet = new Set(snapshot.watchlist);
  const chosen: Protocol[] = [];
  for (const slug of snapshot.watchlist) {
    const p = bySlug.get(slug);
    if (p) chosen.push(p);
  }
  const below = snapshot.protocols
    .filter(
      (p) =>
        p.tvl_usd < snapshot.floor_usd &&
        isPreToken(p) &&
        passesHygiene(p) &&
        !watchlistSet.has(p.slug),
    )
    .sort((a, b) => b.tvl_usd - a.tvl_usd);
  for (const p of below) chosen.push(p);

  const scored = chosen.map((p) => {
    const m = impliedValueUsd(p, snapshot.as_of);
    return { p, ...m };
  });
  scored.sort((a, b) => b.value - a.value || b.p.tvl_usd - a.p.tvl_usd);

  return scored.map((s, i) => ({
    slug: s.p.slug,
    name: s.p.name,
    rank: i + 1,
    implied_value_usd: s.value,
    farm_steps: farmSteps(s.p),
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    age_days: s.age,
    on_watchlist: watchlistSet.has(s.p.slug),
    has_token: hasToken(s.p),
    growth_factor: Math.round(s.growthFactor * 10000) / 10000,
    age_factor: Math.round(s.ageFactor * 10000) / 10000,
  }));
}
