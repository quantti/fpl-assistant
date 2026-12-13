---
title: FPL Minutes Facts and the 60-Minute Rule
kind: reference
valid_from: 2026-09-20
---

# FPL Minutes Facts and the 60-Minute Rule

The ranking tools order players by expected FPL points adjusted for observed playing time.
A player who typically makes a brief appearance does not get credit for playing a full match.

## What the official 60-minute boundary means

The official FPL boundary is **at least 60 minutes**, excluding stoppage time.

| Minutes in one fixture | Appearance points | GK/DEF clean-sheet eligibility |
| --- | --- | --- |
| 0 | 0 | No |
| 1–59 | 1 | No |
| 60+ | 2 | Yes, if no goal was conceded while on the pitch, subject to the red-card exception |

- Reaching 60 earns the second appearance point and can unlock clean-sheet points: four for a
  goalkeeper or defender and one for a midfielder. A forward receives none.
- A player substituted after reaching 60 keeps an earned clean sheet if the team later concedes.
  A player sent off remains affected by later team concessions.
- Defensive contribution is separate: defenders need 10 CBIT actions and midfielders/forwards 12
  CBIRT actions for two points. It has no 60-minute eligibility rule.

These are scoring facts, not a request to calculate a personal appearance probability from a
small historical sample.

## The ranking-tools policy

Primary pick lists and generated-squad XIs require fresh availability and complete current-season,
current-club evidence. That protects against stale captures, mismatched identity or club,
pending/missing records and contradictory data. A squad starter also needs at least one 60-minute
outing in the latest five recorded current-club fixtures and a usable points projection.

A pick row can note an under-60 result, including a known zero, from those five observations. The
note does not impose a separate penalty. Do not infer why the player had fewer minutes or report
historical rates as calibrated probabilities for the next match.

## How to explain a recommendation

Explain the displayed xPts components. The appearance rate and the 60-minute rate drive appearance
points; the latter also weights fixture-specific clean-sheet points. Attack uses xG and xA per
recorded fixture from a season sample of at least 180 minutes, not per 90. Factor in defensive
contribution and the club's editable fixtures. Realised points do not change the order.

Availability news remains relevant: do not recommend a player marked doubtful, injured, suspended
or otherwise unavailable as though they were fit. A fit status still does not guarantee a start.
If a low-minutes fact is shown, relay it plainly beside the expected-points case rather than
rewriting the rank or claiming certainty about the next lineup.

## Season changes and incomplete data

Previous-season attacking output can inform expected points, but it is reduced when current
playing time is lower. It cannot certify a current role. A missing or incoherent current-season
record is unjudged rather than evidence of
poor football. Do not fill a list with an unavailable or unjudged player merely because an old
season was strong.

## Sources and related guidance

- [Official FPL rules](https://fantasy.premierleague.com/en/help/rules), checked 20 September
  2026: appearance points, 60-minute clean-sheet eligibility, substitutions and defensive
  contributions.
- Related corpus guidance: `strategy-defence-and-clean-sheets.md`,
  `strategy-differentials.md`, `captain-selection-and-triple-captain.md` and
  `strategy-deadline-and-team-news.md`.
