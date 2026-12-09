# Token Radar v7 — design notes

## Diagnosis of the v6 regression
v5: judge 936.619, rank 2,501, 20 matches (scrutinised).
v6: judge 917.926, rank 6,333, first score at 12 games (provisional).
v6's model was better on paper (odds CV log-loss 0.566 vs 0.612) but its
dossier evidence text thinned from ~30.4KB to ~18.4KB and the top order
changed without a published bridge. Fable-5.2 review (Bansos account 1,
2026-12-09) called it mostly artifact thinning with provisional noise on
top: the judge reads the artifact, not the log-loss. v7 accepts that
diagnosis and rebuilds the evidence layer above v5 density while keeping
the v6 odds spec.

## What v7 changes
1. Dashboard evidence text restored to ~36KB (cap 65.5KB): derivation
   tables for both models, both held-out tests, all coefficients.
2. Haircut bridge as a first-class exhibit: raw value, each discount with
   its reason, adjusted value, and the sensitivity statement (removing the
   25% parent-dependent discount reorders the top).
3. Ranking key stated with top-3 margins and the input that flips the order.
4. Money story above the fold: largest-EV protocol with the full
   implied × odds = EV → net-per-hour arithmetic in one line.
5. Version ledger publishing v6's error and v5's weakness.
6. Value ridge re-chosen on holdout (λ=0.5: median APE 0.742 vs 0.853 at
   λ=2); odds spec unchanged in spirit, re-derived fresh (CV log-loss
   printed on the dashboard).

## Candidate competition (internal pairwise, judge criteria)
- A Ledger Light (warm paper, serif masthead, dense tables) — chosen.
- B Dark terminal (near-black, neon) — reads as a trading toy; evidence
  tables lose legibility at screenshot size. A > B.
- C Minimal cards (one protocol per card) — hides the ranking margins and
  the bridge; pairwise judges punish missing comparisons. A > C, B > C.

## Fresh-eyes top-3 weaknesses
1. Implied values are lower than v5/v6 headline numbers (steeper fitted
   slope). Accepted consciously: the slope is what the peer data says, and
   the derivation is printed; inflating values to match rivals would be
   exactly the un-derived claim the ledger criticises.
2. Net-per-hour rests on a stated 0.05% allocation assumption. Mitigated
   by printing the assumption and the halving sensitivity wherever the
   figure appears.
3. Category offsets for thin categories are noisy. Mitigated by ridge
   shrinkage and by publishing sigma and both holdout errors in the
   integrity strip on the first screen.

## Honest expectation
Fable estimate: 925–965 at 12 games (point ~945), 938–958 at 20 games
(point ~948). Rank ≤500 needs the 20-game scrutiny round and a favourable
draw; the sealed snapshot caps how far presentation alone can go. No prize
is promised; paid places are the scoreboard.
