# Token Radar

[![Token Radar](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/Batsy437/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/Batsy437/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar: it reads a sealed snapshot of every protocol DefiLlama tracks, finds the ones that record no token and are not a wrapped or staked product of one that trades, ranks them by what their launch would be worth, and shows a reader how to farm each one. Built for [make.fun](https://make.fun)'s `token-radar-01` bounty.

## How the board is ranked

Implied value is a formula over the snapshot's own figures, applied the same way to every protocol — never a list of names:

```
implied_value_usd = tvl_usd × 0.8 × (1 + clamp(change_7d / 100, −0.5, 0.5))
                    × (1 + 0.5 × (1 − exp(−age_days / 365)))
```

- **TVL × 0.8** is the launch multiple: a token's fully-diluted value at launch is taken at eight-tenths of the value locked in the protocol.
- **Growth** is the seven-day TVL change, clamped to ±50%, so one wild week cannot crown or bury a protocol.
- **Age** rewards running a long time with no token: a year tracked adds about a third, two years about two-fifths, levelling off after that.

The board holds 181 rows: the snapshot's whole 40-protocol watchlist, plus every pre-token protocol below the $50M floor that passes the watchlist's own hygiene rule (no bridge, liquid-staking, restaking or exchange product; no wrapped, staked or versioned copy). Each row carries a six-step farm plan built from the protocol's own record — its name, its first chain and its category — with what each step costs and how long it takes.

"Records no token" means the protocol's DefiLlama record carries no token. It is not proof the protocol has none, and the board never predicts whether or when a token is issued.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path/to/snapshot.json>
```

`main.ts` (Node 22, standard library only) reads the snapshot, writes `board.json` and the dashboard's data, copies `dashboard/` and `screenshots/` into the output, and writes `dossier.json` with `buildDossier` from `vendor/makefun-board.ts`. The dashboard renders with no network: open `out/dashboard/index.html`.

## Files

- `main.ts` — entrypoint; reads the snapshot, builds the board, writes the output tree.
- `lib/model.ts` — the value model, the hygiene rule and the farm-plan generator.
- `vendor/makefun-board.ts` — the kit's dossier library, byte for byte as shipped.
- `dashboard/` — the page: board, detail view for every protocol, sort and filter.
- `screenshots/` — the board, a protocol detail and a filtered view.
- `board.json` is written by `main.ts` at run time; the snapshot it reads is the sealed `input/snapshot.json` from the kit (as of 2026-11-14).

## License

MIT. See `LICENSE`.
