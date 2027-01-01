# Bots and balancing

The current numbers are in [BALANCE.md](BALANCE.md), which `tools/balance.mjs` writes.

**Bots for both sides** (`js/gameplay/bots.js`) share one utility-based brain. For every legal action it estimates expected value from:
- hit chance (light included), resistances, armor, crits and kill bonuses;
- statuses and friendly fire;
- predicted surface chain reactions: oil fires, poison explosions, electrified pools, freezing, barrel blasts.

It also repositions with awareness of hazards and light. Player bots act through the same action API as human clients; enemies use it as their "smart" AI (`enemyBrain: 'basic'` keeps the simple chaser for comparison). Between fights the player bots behave like players: they spend attribute points, craft bombs and potions, equip better gear, carry a torch or drink Nightsight at night, and loot.

**Headless engine.** `new Game({ headless: true })` drops the clock entirely:
- movement is applied instantly, tile by tile, so surface effects still trigger;
- delayed effects (barrel chains, turn hand-offs) run from a queue immediately;
- `game.runCombat()` resolves a whole fight turn by turn.

This runs about **33 encounters/s on one core and ~73/s on 4 worker threads**, about 25× the old accelerated real-time loop.

**Balance harness** (`tools/balance.mjs`, with workers in `tools/balance-worker.mjs`):

```sh
node tools/balance.mjs --tune 12 --runs 12     # auto-tune, write js/data/levels.js, then report
node tools/balance.mjs --runs 12               # just evaluate → docs/BALANCE.md
```

It plays full Level I→III campaigns for party sizes 1–4 across 13 class mixes. Parties retry lost fights, as players do, and rest only at camps. Tuning works like this:
- Each encounter's `hpMul`/`dmgMul` moves toward a target first-try win rate; HP left after winning is used only once the win rate is on target.
- A per-party-size multiplier evens out sizes, normalised so the two kinds of knob don't drift.
- Step sizes adapt (halving on overshoot), because boss fights are cliff-like.

The report also switches one side's tactics off at a time — smart players vs the plain enemy AI, and players without item/surface tactics vs smart enemies — to show what each side's play contributes. See **[docs/BALANCE.md](BALANCE.md)** for the current numbers. The levels were retuned for the half-metre cell grid with elevation, outcrops and climbing. At the time of writing every encounter is within about 8 points of its target (The Warlord runs 8 under) and 82% of smart-vs-smart campaigns are completed. Without item and surface tactics, players complete only 35%.
