# Token Radar v7

[![make.fun bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/E29A/radar-bot-v7/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/E29A/radar-bot-v7/reward.svg)](https://make.fun/bounty/token-radar-01)

Entry for the make.fun bounty [Build the best token launch radar](https://make.fun/bounty/token-radar-01).

Reads the sealed DefiLlama snapshot, fits two models at run time — a value
model (log mcap/TVL on log TVL plus category offsets, ridge, held-out tested
twice) and a launch-odds model (logistic on age, missing-listed_at flag,
chains, momentum and category, 5-fold CV log-loss printed on the dashboard) —
then ranks every eligible pre-token protocol by haircut-adjusted implied
value. The dashboard publishes the raw value, every record-risk discount,
the ranking margins, farm economics in net dollars per hour, and a version
ledger that records what earlier versions got wrong.

Run locally:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node 22+, standard library only, no network. Two runs over the same snapshot
produce byte-identical board and dossier. MIT license.
