# Leisure Game — Project Log

**Repo:** KrisGunns/Leisure-game
**Stack:** HTML5 Canvas + vanilla JavaScript + CSS3, hosted on GitHub Pages, wrapped into an Android APK via WebIntoApp.
**Save system:** Browser `localStorage`, key `just_a_little_leisure_save_v2`. Tied to the site's origin, not to file structure — safe to refactor JS files without wiping player progress, as long as the key name and saved data shape don't change. Pets are saved as a **per-region array** (positional), not keyed by type — this matters because Region 4 can hold multiple bees of the same type. `loadGameProgress()` also still reads the older type-keyed format for backward compatibility with saves made before 2026-09-15.

> **Note to Claude (start of a new chat):** Read this file first for full context before touching code. It describes current architecture, features, and known non-bugs so you don't need to re-derive them from scratch. Update the "Changelog" section at the bottom of this file whenever you make a meaningful fix or change, and update "Current Features" / "File Architecture" if behavior or structure changes.

---

## File Architecture

The game was originally one `game.js` file; it's now split into 6 files that must be loaded via `<script>` tags **in this exact order** (plain scripts, not ES modules — they share one global scope on purpose):

```html
<script src="state.js"></script>
<script src="entities.js"></script>
<script src="world.js"></script>
<script src="backgrounds.js"></script>
<script src="christmas.js"></script>
<script src="input.js"></script>
<script src="ui.js"></script>
<script src="tutorial.js"></script>
<script src="account.js"></script>
<script src="fishing.js"></script>
<script src="updater.js"></script>
<script src="nutcracker.js"></script>
<script src="main.js"></script>
```

| File | Responsibility | Depends on |
|---|---|---|
| `state.js` | `inventory`, `character` (level/xp/**perkPoints/perks**), `gainPlayerXP()`, `showLevelUpToast()`, `getLevelRequirement()`, `getCharacterNextXP()`, `FORAGE_TIERS` + `getForageYield()` (pet forage yield table), `saveGameProgress()`, `loadGameProgress()`, core DOM label refs, **perk tree data + rules** (`PERK_TREE`, `getPerkStatus()`, `unlockPerk()`, `normalizeCharacterPerks()`, `getCharacterBonuses()`), **shop data** (`shopBuffs`, `SHOP_ITEMS`, `SELL_ITEMS`), `tickShopBuffs()`, buff multipliers (`getPetSpeedMultiplier()`/`getPetForageMultiplier()`/`getXPMultiplier()`) | none (loads first) |
| `entities.js` | `Player`, `Item`, `Flower`, `Pet` classes (all pet AI/state-machine logic lives in `Pet.update()`) | `state.js` |
| `world.js` | The `player` instance, `regionalItems` (food/water/flower/banana/egg pools per region), `petsByRegion` (pet roster per region), `region4Hive`, `createBee()`/`createBear()`/`createMonkey()` factories, `isJungleTierUnlocked()`/`areRegions1to3Tamed()`/`isRegionUnlocked()` (region-lock single source of truth), `spawnCoinPopup()`/`spawnRegionFX()` (floating visual effects), `resizeCanvas()`, `checkCollisions()`, `processSpawns()` | `state.js`, `entities.js` |
| `backgrounds.js` | Region 1-9 scenery (2026-10-18 (66), bedroom added in (67)): per-region builders paint the ground ONCE into a cached off-screen canvas (`getRegionBackground(n)`), `drawRegionBackground(n)` blits it each frame. Region 10 still draws itself in world.js. Loaded right after `world.js`. |
| `input.js` | Floating virtual joystick (appears under the touch, see 2026-09-20 (6)), GIVE/PLAY interact button (hold-to-feed with ramping `feedHoldCounter`, pointer-capture for reliability), whistle button (single-tap toggle or multi-pet picker), region selector (+ region-lock check), keyboard controls, `executeContinuousFeed()` | `state.js`, `entities.js`, `world.js` |
| `ui.js` | `updateUI()`, `renderMiniPet()`, pet Codex overlay, settings/dev panel, pet renaming, bag overlay, bee-purchase button, whistle-picker overlay (`showWhistlePicker()`/`hideWhistlePicker()`), consolidated MENU overlay (`handleOpenMenu()`/`handleCloseMenu()`), **Shop screen** (`renderShop()`, `buyShopItem()`, `sellShopItem()`), **Perk Tree screen** (`renderPerkTree()`, `renderPerkDetail()`) | `state.js`, `entities.js`, `world.js` |
| `main.js` | `gameLoop()` (render + update loop), startup sequence (`loadGameProgress()`, initial item spawns, `requestAnimationFrame` kickoff) | all of the above (loads last) |
| `account.js` | Settings menu (⚙️) + ☁️ Account: email/password sign-in and cloud save (2026-10-04 (57)). Loaded after `tutorial.js`. |
| `fishing.js` | Region 5 fishing mini-game + 🎣 FISH button (2026-11-03 (79)): `isNearWater()`, `updateFishingButton()`, `startFishing()`. Loaded after `account.js`, before `main.js`. |
| `christmas.js` | Christmas theme (2026-11-11 (83)): `isChristmas()`, `onThemeChanged()`, snow overlays, Region 9 tree/train/ornament/light painters, falling snow + blinking bulbs. Loaded after `backgrounds.js`. |
| `updater.js` | ⚙️ Settings > 🔄 Check for updates (testing) (83). Wraps `openSettingsMenu()`. |
| `nutcracker.js` | Nutcracker tamer: embedded sprite sheet + `PLAYER_MODELS.nutcracker` (83). |
| `tutorial.js` | Tutorial/Help (2026-10-04 (54)): `TUTORIAL_TIPS` text, `showTutorial()` pop-ups, `checkTutorialTriggers()`, the ❓ HELP screen. Loaded after `ui.js`. |

**Why this order works:** each file's *immediately-executing* top-level code (variable declarations, `new Pet(...)`, event listener registration) only references things defined in earlier-loaded files. Anything referenced "out of order" — like `state.js`'s `gainPlayerXP()` calling `ui.js`'s `updateUI()` — is inside a function body, which isn't actually run until later gameplay, by which point every file has finished loading.

**Known quirk (not a bug, don't "fix" without care):** `bagOverlay`, `openBagBtn`, `bagClose` in `ui.js` are used but never explicitly declared with `let`/`const`. They work via the browser's automatic "DOM id → global variable" behavior (elements with an `id` attribute become bare global identifiers in non-strict, non-module scripts). This breaks if the scripts are ever converted to ES modules or given `'use strict'`. Left as-is intentionally.

---

## Current Features

**Pet max level is 30 (see 2026-09-20 (7)); the older "Lv20" perk notes below describe the first tier of each perk.** **Regions:** 10 total, selected via a dropdown (Region 10 = Flower Garden, see 2026-10-04 (50)). **Regions 4–9 (and Cat / Bow Elephant / Bird / Bow Bear / Mud Pig / Bow Monkey / Miss Glider) are bought with gold in Shop → Unlockables — see 2026-09-20 (2); the per-region "locked behind…" notes below describe the OLD level-based rules and are superseded.**
- Regions 1–3: starter pets (dog + cat, two elephants, squirrel + chicken + bird), food/water item spawns.
- Region 3 also spawns collectible eggs (from chickens reaching level 20).
- Region 4: bee hive — locked until every pet in Regions 1–3 is level 2+. Bees forage flowers, carry honey back to the hive, and cost 10 coins to spawn (max 3 bees).
- Region 5: bears — locked behind the same Regions 1–3 requirement. 2 bears (the original male `Bear` and a smaller female `Bow Bear` — see 2026-09-18 (2)); both fish periodically for fish, identical stats/mechanics, purely a cosmetic variant.
- Region 6: **Pig Sty** — locked behind the same Regions 1–3 requirement (flagged as an assumption, not explicitly specified). 2 pigs (pink `Pig`, grey `Mud Pig`), spawns food/water like Regions 1-3. See "Pig specifics" below.
- Region 7: **Panda habitat** — locked behind the "jungle tier" condition: pets in Regions 1-3 must be Level 10+, **and** pets in Regions 4-6 must be Level 5+ (changed from the original "every pet in Regions 1-6 at Lv10+" — see 2026-09-17 (1)). Single source of truth is `isJungleTierUnlocked()` in `world.js` (renamed from `isRegion7Unlocked()` when Region 8 was added — see 2026-09-19 (1) — since it now gates two regions, not one). The player-facing locked-region alerts (`input.js`) deliberately describe only the *requirement*, never the region's identity/theme, so unlocking it stays a surprise.
- Region 8: **Monkey jungle** — locked behind the same `isJungleTierUnlocked()` condition as Region 7 (by design, per spec — see 2026-09-19 (1)). Jungle background: trees with hanging vines, brown color palette distinct from Region 7's bamboo forest. 2 brown monkeys forage a new resource, **bananas**, which only spawn in this region. See "Monkey specifics" below.
- Region 9: **Bedroom** — same `isJungleTierUnlocked()` condition as 7 and 8. Home of the two **sugar gliders** (`Sugar Glider`, `Miss Glider`, tamed at Lv1, carried around with TAKE/DROP, stamina-based abilities per region — see 2026-09-20 (1)). Not in `petsByRegion` — they live in `gliderPets`.
- Region 10: **Flower Garden** — bought in Shop → Unlockables for 1000🪙 (`region_10`). No pets, no item spawns. Twelve square plots in a raised bed, grown with soil + seeds + lots of water for hydrangeas; a watered, fully grown hydrangea gives +10% coins and +10% bee speed. Gliders can't be dropped here. Code: the `REGION 10` block in `world.js` (`gardenPlots`, `tickGarden()`, draw functions, action button), save field `gardenData`. See 2026-10-04 (50).

**New resource — bananas:** Region 8 only. Same manual-pickup pattern as food/water (1:1 XP with amount collected, same `manualGather` character bonus), own dedicated item pool/respawn queue (mirrors how Region 4 gets flowers instead of food/water), shown in the bag overlay.

**Pets:** dog, cat, elephant (×2 — plain + white-bow), squirrel, chicken, bird, bee, bear (×2 — male + female), pig, panda, monkey (×2). Each has its own AI state machine in `Pet.update()` (wander/idle/forage/whistled/etc., plus type-specific states like `digging`, `fishing`, `playing_*`, `schrodinger`, `mud_play`, `swinging`, the bird's excursion handling, and the panda's `bamboo_wait`/`full`/`abandoned`).

**Character progression:**
- Player has `level`/`xp`/`name` (editable, see Character screen below), separate from pet levels.
- Gains XP **1:1 with the amount of food/water/bananas actually collected** (post character-level multiplier) for walking over a drop on the map — e.g. collecting 3 water at once grants +3 XP, not a flat +1. Egg pickups and manually feeding a pet (holding the GIVE button) still grant a flat +1 XP per item/unit.
- Level-up shows a non-blocking on-screen toast (not a blocking `alert()` — see Changelog).
- **XP progress bar:** the LV./XP badge in the top HUD fills left-to-right with a light-blue gradient as XP approaches the next level (same visual language as a pet's forage-progress bar above its head — see 2026-09-18 (1)), driven by `character.xp / getCharacterNextXP(character.level)`, recalculated every `updateUI()` call.
- Character perks give pets passive bonuses to auto-foraged resource amounts (which perks are active is now the player's choice in the **Perk Tree**, see 2026-09-19 (7)), and manually-collected resources scale with `character.level * 0.10` (always on, not a perk). All of this is computed by a single shared function, `getCharacterBonuses(level)` in `state.js` — see the 2026-09-16 (6) changelog entry — so `entities.js`, `world.js`, and the Character screen can never disagree about what's actually in effect.
- **Character screen:** opened via the consolidated MENU overlay (☰ MENU button, top-left — see 2026-09-18 (3)), then the 🧑 CHAR button inside it. Shows the editable name, current level, the live % bonus totals from `getCharacterBonuses()`, and the full perk checklist (from `PERK_TREE` in `state.js`, listed by name, bottom-to-top / left-to-right) with the perks **unlocked in the Perk Tree** shown in green with a ✓. It never shows perk points.
- **Perk Tree** (🌳 PERK TREE in the MENU overlay — see 2026-09-19 (7)): a scrollable RPG skill tree of 16 named perks in 5 columns (Basic Resource / Glazed / Fishy Business / Riches / Bananas!); earn 1 perk point per character level and spend it on perks. No level requirements — a perk is locked only by the perk below it. See 2026-09-19 (8).

**Pet leveling:** each pet requires cumulative food/water (or a single resource — honey for bear, bananas for monkey) to level up, calculated via `getLevelRequirement()`. Pets level up either passively (auto-foraging map items) or via manual feeding (holding GIVE near a pet, which drains the player's food/water/honey/banana inventory as appropriate).

**Pet-specific mechanics:** most coin payouts below also spawn a floating "+N 🪙" popup above the pet that earned it (`spawnCoinPopup()` in `world.js` — see 2026-09-18 (1)), region-tagged so it only renders while the player is actually looking at that region (pets simulate in the background regardless of which region is on-screen).
- **Dog** (level 20): 10% chance per successful forage to enter a `digging` state — plays a dirt-particle animation, then awards 1 coin.
- **Cat** (Region 1): Level 15+: 10% chance per forage to double the food/water it just collected. Level 20+: 3% chance per forage — **only while the player is standing in Region 1** — to enter a "Schrödinger" state — frozen in place, flickering between two visual states — until the player approaches (within 70px) and presses PLAY, opening a Dead/Alive picker; correct guess pays 10 coins either way the box resolves and it returns to wandering.
- **Elephant** (level 20, Region 2 — either elephant): 10% chance to trigger a multi-step "tag" minigame (approach → retreat → wait for player to move → chase) rewarding 5 coins if caught.
- **Chicken** (level 20): 10% chance per forage to lay an egg on the map (Region 3 only) — raised from 5%, see 2026-09-20 (3).
- **Bird** (Region 3, level 20): 5% chance per successful forage to fly off to a random other region for 60s — filtered to regions the player has actually **unlocked** (see 2026-09-18 (1); it used to consider all of Regions 1-6 regardless of the player's actual progress). Forages there with a +20% food/water bonus if it's a food/water region, fishes (10% chance/sec) if it lands in Region 5, or gives every bee in Region 4 a temporary +20% speed boost for the visit. Returns home after 60s with +2 coins. Fly-away/landing visual effects play in whichever region the player is currently viewing at each end of the trip. See the 2026-09-16 (8) changelog entry for full mechanics and the save/load handling this required.
- **Bee**: forages flowers, carries honey (capacity scales with level: 1/2/3/5 at levels 1/5/10/20); time to forage a single flower also drops with level (5.0s base → 4.5s at Lv5 → 4.0s at Lv10 → 3.0s at Lv20 — travel speed to/from the hive is unaffected by level). Returns to hive to deposit, then goes idle. Up to 3 bees total per save (the starter bee + 2 purchasable "Worker Bee" hires at 10 coins each via the hive's spawn button); all bees — starter or purchased — are built through the same `createBee()` factory so they behave identically.
- **Bear** (tames at level 2, but doesn't start fishing until level 5) — Region 5, 2 of them: travels to a lake, fishes for ~20s per cycle, catches 1 fish per cycle (3 from level 10). Fishing cycle cooldown speeds up at level 10 and again at level 15. 10% chance of a double catch (up to 6 fish) at level 20. The second bear, `Bow Bear` (female), is a purely cosmetic variant added 2026-09-18 (2): same brown color, same base Exp/fishing mechanic/fishing yield (both driven by `type === 'bear'`, untouched by the variant), just a ~15% smaller model with a pink bow drawn above its ears (`isFemaleBear` flag in `entities.js`, set by `createBear()`'s `options.female`).
- **Pig** (either color): forages food/water like dog/squirrel/chicken (see `FORAGE_TIERS.pig` in `state.js`). Level 20+: 5% chance per successful forage to enter a 5-second mud-play state, awarding 2 coins (5% chance to double to 4 — the Codex's one-line perk summary was simplified to "+2 coins" per request, but the underlying 5%-double roll is unchanged). Level-1 XP requirement is 50 food / 30 water (not a 50/50 split — see `getLevelRequirement()`'s pig-specific branch).
- **Panda** (Region 7): see the 2026-09-16 (10) entry for the full "Bamboo Fever" minigame. Two timing bugs fixed 2026-09-18 (1): the `full` (sleep) state now only shows *after* the minigame ends, not during it; and the `abandoned` (Starve) flee state no longer gets pinned in a screen corner — it steers away from walls instead of just running straight away from the player.
- **Monkey** (Region 8, brown, 2 of them): tames at level 2 exactly like dog/squirrel/pig, then autonomously forages bananas (the same "forage fills the player's inventory, GIVE converts inventory → level" pattern every other food/water forager uses — see `FORAGE_TIERS.monkey` in `state.js`). Base Exp 50 bananas; forage yield +1/+2/+3/+4/+6 bananas per successful forage at Lv1/5/10/15/20. Level 20+: 5% chance per forage to swing on a nearby vine for 20s (own `swinging` state, distinct hanging pose in `draw()`), then pays out 5 coins.

**Other systems:**
- Joystick (touch) + WASD/arrow keys (desktop) movement, spacebar/E to feed.
- **GIVE button**: holding it feeds the nearest eligible pet(s) in range; uses `setPointerCapture()` (added 2026-09-18 (3)) so a touch drifting a few px off the button mid-hold no longer drops the hold early. Feed speed scales with *percentage* of the pet's remaining requirement rather than a flat unit count, so holding at max speed fills the progress bar in ~3 seconds regardless of whether the pet needs 20 units or 2,000.
- Whistle button: calls eligible pets (non-bee, level 2+) to the player. In a region with one eligible pet, one tap toggles Call/Return directly. In a region with more than one (currently Region 3: Squirrel + Chicken), tapping whistle opens a picker so you can call specific pets independently rather than all at once.
- **MENU button** (☰, top-left — see 2026-09-18 (3)): a full-screen orange overlay consolidating the old separate PETS/BAG/CHAR buttons into one entry point. The game keeps simulating behind it (nothing is paused), it's just visually/interactively blocked while the menu is up. Tapping PETS/BAG/CHAR inside it opens that screen layered on top of the menu; closing that screen reveals the menu again underneath rather than dropping straight back to gameplay.
- Pet Codex overlay: mini-canvas renders of each pet with their current stats. Clicking/tapping any revealed portrait opens a detail screen (name, level, current forage yield, full level-perk checklist with reached perks checked off).
- Settings/dev panel: add 50 food/water, add 500 gold, wipe save, insta-max a region's pets to level 20 (dev/testing tools).
- **Shop** (🛒 SHOP in the MENU overlay — see 2026-09-19 (6)): Buy tab (Cake 200🪙, Wisdom Potion 500🪙 — each a 3-minute timed buff) and Sell tab (eggs 1🪙 each, fish 2🪙 each, with Sell 1 / Sell all).
- Pet renaming via text inputs bound per pet slot.
- Bag overlay: shows "vault" resources (eggs, honey, fish, bananas) separately from the pinned food/water HUD — each row only once the player can get it (its region is bought, or they hold some); gold and diamonds are not listed (see 2026-10-04 (49)).
- Auto-save every 10 seconds, plus on most state-changing events (level-ups, pet levels, purchases).

---

## Changelog

### 2026-09-28 (38) — Regions 6-9 (Pig/Mud Pig, Panda, Monkey/Bow Monkey, Glider/Miss Glider): real art, single static image, moved off hand-drawn canvas shapes, all in one pass

**Changed, at the user's request** ("Perfect! Lets do all the rest of regions from 6 to
9, so I can do one big test to ensure everything works fine... Remember to flip any as
needed to ensure correct forward facing directional movement... Note that both male and
female Monkey can be the same size. Similarly both male and female gliders can be the
same size."):
- All 7 remaining hand-drawn pets converted in one pass: `pig` (pink Pig), `pigMud`
  (spotted Mud Pig), `panda`, `monkey` (plain Monkey), `monkeyBow` (Bow Monkey),
  `glider` (Sugar Glider), and `gliderBow` (Miss Glider) — the same conversion the bear
  went through last entry (hand-drawn canvas shapes in both `entities.js` and `ui.js`,
  replaced with `drawPetSprite()`/`PET_IMAGE_PATHS`, plus new `PET_SPRITES` fallback
  entries added for all 7 since none of them had ever used the letter-grid system
  before — same crash risk the bear's conversion caught, avoided from the start this
  time by adding the fallback entries up front rather than discovering the gap via a
  crash).
- Pig and Monkey and Glider each have TWO pets sharing one in-game `type` (`'pig'`,
  `'monkey'`, `'glider'`), told apart by a field the OLD hand-drawn code already used to
  pick colors/bows — `this.color` for the two pigs, `this.bowColor` for Bow Monkey and
  Miss Glider — so `Pet.draw()` now picks the sprite TYPE (`'pigMud'`, `'monkeyBow'`,
  `'gliderBow'`) the same way, with no new pet fields needed. Panda is the only pet of
  its type, so no branch was needed there.
- Every reference photo was checked against a green background before shipping. Six of
  the seven already faced RIGHT (this game's convention) and needed no mirroring at
  all. The two gliders' photos are a symmetric front-on flying pose (wings fully
  spread, facing the camera) rather than a side profile, so they don't have the usual
  strong left/right lean to mirror — used as-is.
- Monkey/Bow Monkey and Glider/Miss Glider are each sized the SAME height as their pair
  (36px and 32px respectively), at the user's explicit request this round — unlike the
  Region 5 bear pair, these two pairs don't scale differently from each other. Panda is
  sized taller (46px) than the other ground pets to read as visibly chunkier, matching
  its old hand-drawn proportions.
- The monkey's vine-swinging state still draws its own vine line in `Pet.draw()`
  (unrelated to which image is shown) and now also correctly flips to face its facing
  direction while swinging, which the old code never did. The glider's tree-resting
  clipped peek-out view (Region 9) is UNCHANGED — still the small procedural close-up
  via `drawGliderModel()`, since that's a distinct effect, not the main sprite.
- All 4 pets (pig, panda, monkey, glider) now correctly turn to face their direction of
  travel via `trackSpriteMotion()`, which none of their old hand-drawn code ever called
  — the same gap the bear had before its own conversion.
- Bumped `PET_ASSET_VERSION` 'v13' → 'v14'.
- Verified via the real-Chromium Playwright harness in two passes: once with no PNGs
  served at all (confirms the new fallback entries for all 7 sprite types don't crash),
  and once with the real PNGs served (confirms all 7 load with zero errors); a rendered
  screenshot confirms all 7 face right at `facing: 1` and correctly mirror to face left
  at `facing: -1` (including the two gliders' bows visibly swapping sides), and that
  monkey/monkeyBow and glider/gliderBow render at matching heights.
- Nothing to delete — this is the first real-image art for all 7; only the old
  hand-drawn canvas code (in both entities.js and ui.js) was removed.

---

### 2026-11-11 (82) — Completion now covers every other achievement

Completion gets a final level: complete ALL the other achievements (currently 9) for 10 💎, the same as the level before. Its goal follows `ACHIEVEMENT_DEFS.length - 1`, so a future achievement raises it automatically (state.js `COMPLETION_TIERS`). Completion stays at 9 levels: 5,5,5,5,10,10,10,10,10 💎.

---

### 2026-11-11 (81) — Flower variety + selling (Region 10), Master Gardener achievement, start-up stutter fix

**Flowers (world.js, state.js, tutorial.js, style.css):**
- New `FLOWER_TYPES` table (one row per type: `weight` = chance, `coins` / `diamonds` = sell value). Hydrangea (common, 40) 400🪙, Tulip (common, 25) 600🪙, Sunflower (uncommon, 15) 900🪙, Rose (rare, 10) 1💎, Orchid (epic, 6) 2💎, Golden Lily (legendary, 2) 5💎. Tune any row freely.
- A seed grows a RANDOM type, rolled in `fertilizeGardenPlot()` (`p.type`) and revealed when the plot reaches the bloom stage (seed / shoot look the same). All types give the same +10% coin / bee boost while watered. Saves from before this treat every planted flower as a hydrangea.
- New drawers `drawFlowerBloom()` (tulip, sunflower, rose, orchid, golden lily + the existing hydrangea), each with watered (vivid, swaying) and thirsty (pale, drooping) looks; rare ones twinkle.
- New **Pick (+reward)** button (`#plotPickBtn`, created in JS, sits above the Water/Fertilize button): appears for a fully grown flower that has been watered at full bloom at least once. Asks to confirm, pays coins (WITHOUT the garden boost, like shop sales) or diamonds, and returns the plot to hard clay (plot stays owned; soil + seed needed again). Picking removes that flower's bonus.
- Shop seed text updated ("mystery seed"); Region 10 tutorial gets a "Flower types & selling" page.
- **Master Gardener** achievement 🌸: pick each of the 6 types at least once (6 tiers: 1/1/2/3/4/5 💎). `gardenCollection` (picks per type) is saved. Achievements total is now 10. (Completion still tops out at 8 as specified.)

**Start-up stutter on the phone (main.js, backgrounds.js, world.js, entities.js, index.html):**
- Cause: the old `prewarmBackgrounds()` painted one region's cached background every 350 ms starting 1.2 s after launch. Each build takes ~25-30 ms on a PC (100+ ms on a phone) and blocks the game, so the game froze in bursts for several seconds. Android also fires resize events at launch, which throw the cached backgrounds away.
- Fix: a short "Loading…" cover (`#bootCover` in index.html). `bootSequence()` waits (max ~1.2 s) for the canvas size to stop changing, then `warmRegionBackgrounds()` paints every OWNED region's background (current region first, one per timer tick), then the cover fades and the game loop starts. In a 4x-throttled test the periodic 110-280 ms freezes after start-up are gone (only the covered ones remain).
- `resizeCanvas()` no longer re-assigns `canvas.width/height` when the size is unchanged (that re-allocated + cleared the canvas on every resize event).
- Frame pacing: the 60 fps throttle now has a 2 ms tolerance. Before, on a 60 Hz phone a frame arriving at 16.5 ms was skipped and the next ran 33 ms later (uneven, "stepping" movement).
- Pet images call `decode()` as soon as they load, so a big portrait isn't decoded on the main thread the first time it is drawn.
- Backgrounds of regions bought later (or after a rotation / resize) are still built the first time they're needed (one short hitch).

**Phone test advised:** launch the APK and watch the first ~10 seconds for stutter; check the button layout in Region 10 (Pick sits above Water/Fertilize) and the "Loading…" cover length.

---

### 2026-11-04 (80) — Six new achievements (Expansion, World Hunger Begone, Hydration!, Pet Master, Go Fish, Beekeeper) + Completion

**Added, at the user's request** (full tier/reward lists given). All driven by the existing `ACHIEVEMENT_DEFS` ladder system (state.js); rewards are tap-to-claim like Animal Tamer.
- **Expansion** 🗺️: regions 4-10 owned (7 tiers: 1/2/2/3/4/4/5 💎).
- **World Hunger Begone** 🍪 / **Hydration!** 💧: lifetime food / water, 18 tiers (100 … 1,000,000; 1 💎 each, 100k=2, 150k=3, 250k=4, 500k=5, 1M=10).
- **Pet Master** 👑: "N pets at Lv.L" (13 tiers, 1→25 💎; last tier = ALL Codex pets at Lv.50). Tiers can now carry their own `getCount()` and a `label` (shown in gold on the card); `getAchievementProgress` uses the current tier's count.
- **Go Fish** 🎣: fish caught in the fishing mini-game only (`gameStats.fishCaught`, incremented in fishing.js; bear/pet fish don't count). 7 tiers.
- **Beekeeper** 🍯: lifetime honey collected (7 tiers).
- **Completion** 🏅: number of OTHER achievements fully finished (every tier claimed); 8 tiers (5 💎 each, tiers 5-8 = 10 💎).
- `inventory.food/water/honey` are now accessor properties (like coins/diamonds): any increase adds to `gameStats.lifetimeFood/Water/Honey`; spending never lowers them; loading/wiping a save doesn't count. These totals and `fishCaught` are saved; older saves start at what the player holds now (fish-caught starts at 0). Wipe (ui.js dev reset) clears them.
- Achievements total is now 9 (Statistics "x/9").

Notes: the list ended with a second "Complete 3 Achievements" line — treated as a typo and ignored. "Complete N" means a whole achievement finished (all tiers claimed), the same rule Statistics already used.

---

### 2026-11-03 (79) — Solid scenery, no spawns on feeders/trees, fishing mini-game, panda "Full!" + new payout, Region 10 tap-only

**Changed, at the user's request** (long Region 3–10 list). 

**Walking / blocking (world.js `getRegionObstacles`, `resolvePlayerMove`, `unstickPlayer`; entities.js `Player.update`):**
- Solid now (feet-based collision, slide along edges): Region 3 big oak; Region 4 two trees; Region 5 lake water (walk around it, dock stays walkable); Region 8 all jungle trees; Region 9 both tree pots/canopies, desk, chair, beanbag/ball (bottom right) and basket (bottom left). Region 9's bed is NOT blocked.
- Trees come from the shared `getBackdropTrees(region)` list so the painted tree and its collision shape can never drift apart.
- Region 6: new `drawRegionForeground()` (backgrounds.js, called from main.js after the walkers) re-draws the bottom fence strip on top of the player/pets, so legs are hidden behind it.
- Region 10 is tap-only: the player is hidden and cannot move; tap a plot to select it, then use the Fertilize/Water/Buy buttons (input.js `gardenTap`, world.js `tapGardenAt`/`gardenSelected`).

**Spawning:** `isSpawnBlocked()` (world.js) — Item/Flower constructors re-roll up to 80 times. Nothing spawns on any feeder box (all regions) or on the trees/water/furniture above (banana seeding in Region 8 uses it too).

**Fishing (new `claude/fishing.js`, `#fishBtn` in index.html/style.css):** stand at the lake edge or beside / at the end of the dock in Region 5 and a 🎣 FISH button appears. Full-screen overlay with an ocean-blue bar, hook and fish; tap anywhere (or Space/E) to kick the hook up, gravity pulls it down. An algae-green zone surrounds the fish; keeping the hook inside for `FISHING_HOLD_SECONDS` (3) catches it (+1 🐟, +1 XP). Progress drains at half speed outside the zone; 40 s limit; "Give up" button. First use shows the new `mini_fishing` tutorial tip, then press FISH again. Tunables are the `FISHING_*` constants at the top of fishing.js.

**Panda (Bamboo Fever):** payout is now 1 🪙 per 3 bamboo (`BAMBOO_PER_COIN`, was 5); finishing with 20+ bamboo shows a "Full!" text above the panda's head that fades after 5 s (`fullTextUntil`, Panda draw in entities.js).

**Tutorial:** panda tip updated, `mini_fishing` added, Region 5 tip mentions fishing/lake, Region 10 tips say "tap a plot".

**Assumptions (tell me if wrong):** Region 3 "walk on top of it" read as a typo → blocked; Region 9 "basket or the ball" → both blocked; fishing reward 1 fish + 1 XP.

**Phone test advised:** tap feel of the fishing bar, collision sliding with the joystick, and tapping garden plots in Region 10.

---

### 2026-10-27 (78) — Sharper female elephant + female bear portraits (new image files)
- The two portraits the user sent are only **184x160 (elephantBow)** and **174x160 (bearFemale)** pixels, which is slightly BELOW the ~186 device pixels the Pets tile needs on a 3x phone, so the browser had to enlarge them (soft). Rebuilt both as **552x480 / 522x480** files: 3x Lanczos upscale (premultiplied alpha, so no dark fringes) + a mild unsharp mask. Drawn back down in the tile they have clean, crisp edges; it cannot add detail that isn't in the original art, so a genuinely higher-resolution original would still look best.
- New files to drop into the game folder (same names, overwrite): `assets/pets/elephantBow/portrait.png`, `assets/pets/bearFemale/portrait.png`.
- entities.js: `PET_ASSET_VERSION` `v15` → `v16` so phones/browsers re-download the changed images instead of using their cached copies.
- **Check:** 3x-density Chromium, old vs new file through the real `renderMiniPet()` — new one visibly crisper (fur edges, bow, face); no script errors. Other pets' portraits not touched (they were already sharp enough).

### 2026-10-26 (77) — Dog portrait faces the same way as the other pets
- ui.js `renderMiniPet()` dog branch: the Codex portrait is now drawn **mirrored** (`translate(70,0)` + `scale(-1,1)` around the `drawImage`), because `assets/pets/dog/portrait.png` faces left while every other pet's portrait faces right. Only the Codex tile changed; the in-world dog sprite and its facing are untouched. If the dog image file itself is ever re-exported facing right, remove the mirror.
- **Check:** 3x-density Chromium with a stand-in right-facing portrait — it now draws facing left in the tile, so the mirror is applied; no script errors.
- **Open:** female elephant (`elephantBow`) and female bear (`bearFemale`) portraits still look soft after entry 76. They use the exact same drawing path as the sharp ones, so the likely cause is the source `portrait.png` files being low-resolution (a ~70px image can't be made sharp on a 3x screen). The sandbox has no copies of the pet PNGs, so the user was asked to send those two files; the fix is to re-export them at roughly 300x300 or larger (no code change needed, bump `PET_ASSET_VERSION` in entities.js when replaced).

### 2026-10-24 (76) — Sharper pet portraits in MENU → PETS
- **Cause of the blur:** each portrait was painted onto a 70x70-pixel canvas that the browser then stretched to 70 CSS px — on a phone with a 2-3x pixel density that is a tiny bitmap blown up 2-3x. On top of that the art was scaled down with smoothing OFF (nearest-neighbour), which makes big source images look jagged/noisy.
- **ui.js `renderMiniPet()`:** the canvas backing store is now `70 x devicePixelRatio` (capped at 3x) with the context scaled to match (`setTransform`), so every existing drawing call (still written in 70x70 units) comes out at the screen's real resolution; CSS size is pinned at 70px. All 12 portrait draws now use `imageSmoothingEnabled = true` + `imageSmoothingQuality = 'high'` for a clean downscale. The locked "?" tile and the hand-drawn pets benefit too.
- **Check:** Chromium at 3x pixel density with a stand-in 800px portrait — canvas is 210x210 shown at 70px, edges and fine lines crisp, no script errors. The real pet PNGs weren't available in the sandbox, so please eyeball the Pets tab on the phone. If a pet still looks soft, its source PNG is probably small — tell me which one.
- Not changed: the pet detail pop-up and the in-world sprites.

### 2026-10-22 (75) — MENU tabs open full screen
- PETS, BAG, TAMERS, SHOP, PERK TREE, TASKS, ACHIEVEMENTS, STATISTICS and HELP were inset cards (50px/20px margins) inside the play area, so the orange MENU and the game bars showed around them. They now fill the **whole screen**, fully opaque (`#141414`), no border/rounding, with top/bottom padding that clears notches/gesture bar (`env(safe-area-inset-*)`). Closing a tab still returns to the MENU underneath.
- style.css: one override block at the END of the file ("MENU tabs open FULL SCREEN") sets `top/bottom/left/right: 0`, `border: none`, `border-radius: 0`, opaque background and safe-area padding for the nine overlays (the per-screen rules above it are untouched). `style.css?v=3.2`.
- index.html: the nine overlay elements were written inside `#canvasWrapper`, which stops at the top/bottom bars, so a tiny inline script just before `state.js` re-parents them to `#gameContainer` (ids unchanged, so ui.js lookups still work; they also no longer sit under the play area's touch handlers). Stacking: bars z-index 20, MENU 9000, tab screens 10000, Settings 15000, dialogs 20000.
- Not changed: REGIONS and MENU windows (already full screen), Settings/Account card (small centred popup by design).
- **Check:** 390x780 Chromium — all nine overlays measure 0,0 390x780 and render correctly (PETS CODEX, SHOP screenshots); no script errors. TASKS is locked until Regions 1-9 are owned, so its overlay was forced open for the measurement.

### 2026-10-21 (74) — Accounts: one device at a time + sign-out restarts from local data
- **Before:** an account could be signed in on several devices at once, each overwriting the other's cloud save every 5 min. **Now (account.js):** one signed-in device per account. The device holds a lock — `deviceId` + `lockAt` fields on the SAME Firestore doc `saves/{uid}` (no rules change needed; `deviceId` is a random id kept in localStorage `just_a_little_leisure_device_v1`, so the browser and the APK count as different devices). Writes use Firestore preconditions (`currentDocument.updateTime` / `exists=false`), so two devices can't both win the lock.
- **Second sign-in is refused:** after the password is accepted, `takeAccountLockOrCancel()` tries to take the lock; if another device holds a fresh one the session is thrown away and the message reads "This account is already signed in on another device. Sign out there first… (unlocks by itself in about N min if that device is off)". Create Account does the same.
- **Sign out (`accountSignOutAndReload`):** saves, uploads the latest progress, releases the lock, clears the session and **reloads the game, which starts from the progress kept on this device** (the local save is never removed). Offline: still signs out, and the lock frees itself after 12 min.
- **Lock upkeep:** every cloud write refreshes `lockAt`; the 5-min timer now also sends a heartbeat when the save is unchanged (≈12 writes/hour per active player — watch the free Firestore quota, 20k writes/day). Also runs when the app is hidden/shown (throttled to once per 60 s) and 4 s after start-up. A lock not refreshed for `LOCK_STALE_MS` (12 min: phone off / app killed) is treated as free.
- **Device that lost its session** (another device took a stale lock, then this one wakes up): `forceSignOut()` signs it out locally with a dialog; its local progress is kept and a later sign-in shows the usual USE CLOUD / keep-local choice.
- Cheating note: the lock is enforced by the client code only (Firestore rules can't see it); fine for a casual game, not tamper-proof.
- **Check:** Chromium with a mocked Firebase backend and two separate browser profiles — sign-up, second device refused (no session left), sign-out reload keeps local save + frees the lock, other device then signs in, first device refused again, stale-lock takeover, forced sign-out on the old device with dialog, heartbeat; no script errors. **Phone test recommended:** sign in on the APK, then try the browser on another device.

### 2026-10-20 (73) — Hold-to-feed is 3x faster (3s → 1s)
- input.js `getFeedFraction()`: share of a level's requirement given per 100ms tick while GIVE is held is now 3% (ticks 0-2), 7.5% (ticks 3-5), 14% (tick 6+), so a full level bar fills in **~1 second** instead of ~3 (was 1% / 2.5% / 4.67% at 0.5s / 1.5s). Verified: cumulative 101.5% by tick 10 (1.0s). Because it is still a fraction of the pet's own requirement, 1s holds at every level; overflow into further levels keeps the 14%/tick rate.
- Same function is shared by sugar gliders and the max-level hunger refill (`feedHunger`), so those also speed up. Feeder DEPOSIT (`getDepositFraction()` in world.js) is a separate ramp and is unchanged (it fills instantly when the player has enough anyway).
- Balance note: levelling is limited only by food/water supply now, not hold time. If late game feels too fast, tweak the three values in `getFeedFraction()`.

### 2026-10-20 (72) — Bottom bar lifted off the screen edge, bigger buttons
- style.css: new `:root` variables `--bar-h` (88px), `--bar-lift` (24px, space under the buttons) and `--bar-btn-h` (66px, was 52px) drive the bottom bar, its buttons and `#canvasWrapper`'s bottom edge, so the play area shrinks automatically. The bar's background still runs to the very bottom of the screen (the lift is bottom padding), so no game shows under it. To nudge the bar, change `--bar-lift` only. Button fonts raised (MENU/GIVE 18px, REGIONS 15px, WHISTLE 14px, others 17px), gap 8px, radius 14px.
- Fixed: the safe-area bottom padding added in 71 was being overridden by the later `padding: 0 8px` — now merged into one rule.
- Verified at 390x780: wrapper 60 → 668, bar 668 → 780, buttons 66px tall, no overlap. **Phone test recommended** (real gesture-bar clearance can't be judged in a browser).
- `style.css?v=3.1`.

### 2026-10-19 (71) — Android kit (Capacitor) + notch-safe bars
- New standalone **`jall-android-kit.zip`** (not part of the game): a Capacitor project that packages the game as a native Android app — no title bar, no pull-to-refresh, immersive fullscreen, portrait lock, no overscroll. Replaces WebIntoApp. Contents: `package.json`, `capacitor.config.json` (appId `com.jall.game`), `scripts/build-www.js` (copies `game/` to `www/`), `scripts/patch-android.js` (idempotent manifest/styles/MainActivity patch), `README.md`. Written WITHOUT a test build (npm registry unreachable in the sandbox) — if a step errors, fix the script.
- style.css: `#topBar`, `#bottomBar` and `#canvasWrapper` now add `env(safe-area-inset-top/bottom)` so the HUD clears camera cut-outs; zero in a normal browser (verified: wrapper still 60 → 712 at 390x780). `style.css?v=3.0`.
- Signing: keep one release key for every update or the saved game is lost on reinstall (save lives in the app's WebView storage).

### 2026-10-19 (70) — APK wrapper: stop the page itself from pulling to refresh

**Reported on a real phone** (APK built with WebIntoApp): the joystick misbehaves when dragging down, the screen acts like it is about to refresh, and the wrapper shows its own title bar ("JALL" + icon) above the game's top bar. Only the first part can be helped from game code: `html, body` now have `overscroll-behavior: none`, `-webkit-tap-highlight-color: transparent` and `-webkit-touch-callout: none` (style.css), `style.css?v=2.9`. The play area already had `touch-action: none`. **Not fixable from here:** the title bar and, most likely, the pull-to-refresh are the wrapper app's own native UI (a toolbar and a swipe-to-refresh layer around the WebView), so they need either a setting in the wrapper or a different packaging tool. Recommendation given to the user: Capacitor (bundles the game files, no native toolbar, no pull-to-refresh, true fullscreen), or PWABuilder / Trusted Web Activity if the hosted copy is kept (needs a manifest, service worker and a Digital Asset Links file served from the site's root). The in-game ☁️ Account cloud save can carry progress between the old and new APK.

### 2026-10-19 (69) — Deposit fills the feeder instantly

**Changed, at the user's request** (corrects entry 68's timed deposit). `depositFeederTick()` (world.js): if the player carries at least as much food as the feeder has room for, a single press fills it to the maximum at once. If the player is short, the food they have still goes in gradually while GIVE/DEPOSIT is held (the 1% / 3% / 6% per-tick ramp from entry 68), so a partial deposit is still possible. Toasts ("feeder is full", "no food") are unchanged.

### 2026-10-18 (68) — GIVE button deposits into feeders; three feeder-capacity upgrades in the shop

**Changed, at the user's request.**

- **No separate Deposit button any more** (the `#feederBtn` element, its CSS, its tap handler and `updateFeederButton()` are gone). Standing next to a feeder box (within 70px), the bottom bar's GIVE button reads **DEPOSIT** (ui.js label order: PLAY > COLLECT > DEPOSIT > GIVE; the blue aux GIVE shows it too while TAKE/DROP is busy). Holding it calls `depositFeederTick()` (world.js) from `executeContinuousFeed()` (input.js), which returns before the normal pet feeding — so next to a feeder GIVE deposits instead of feeding a pet; step away from the box to feed a pet by hand. The elephant's PLAY (`isElephantGameOn()`) and the cat's Schrödinger box keep priority.
- **Same hold-to-ramp feel as levelling a pet:** every 100ms tick moves a fraction of the feeder's capacity (1% for the first 0.5s, 3% to 1.5s, then 6%), limited by the room left and the food you carry. Measured in a browser: an empty feeder fills in ~2.65s at every size (500, 1000, 2000, 5000), so never over 3s. "Feeder is full" / "no food to deposit" toasts show only on the first tick of a hold; the game saves when the deposit finishes.
- **Feeder upgrades** (state.js `FEEDER_BASE_CAPACITY = 500`, `FEEDER_UPGRADES`, `feederUpgradeLevel`, `getFeederCapacity()`): Upgrade 1 500 -> 1000, Upgrade 2 1000 -> 2000, Upgrade 3 2000 -> 5000, for ALL feeder boxes. They are bought in order, once each, on the shop's **Buy** tab under the garden supplies (📦 rows; a later upgrade shows "🔒 Buy Feeder Upgrade N first"). **Prices are my placeholders — 1500 / 4000 / 10000 coins** (the user didn't give any; change `cost` in `FEEDER_UPGRADES`). They were NOT added to the balance simulator's shopping list, so the "everything bought by ~8-9h" figures are unchanged and don't include these.
- Saved as `feederUpgrade` (0-3, sanitised on load); stored feeder food is now clamped to the current capacity on load; a save wipe resets the level. The feeder's label and fill bar use `getFeederCapacity()`.
- Tutorial text (feeder tips) now says to hold GIVE / DEPOSIT and mentions the upgrades.

### 2026-10-18 (67) — Solid fences / tree line, honey count over the hive, Bedroom (Region 9) graphics overhaul

**Changed, at the user's request.**

- **Fences and tree line can't be walked through** (world.js `getWalkLimits(region)`, `clampFeetY`, `clampItemCentreY`, `getPetRegion`). Limits are on the walker's FEET (`y + size`), so the head can overlap the fence like a normal 3/4 view: Region 1 picket fence (feet >= 46), Region 3 wooden fence (>= 50), Region 5 tree line (>= 88), Region 6 fences at the top (>= 48) AND bottom (<= canvas height - 34). Applied to the player (`Player.update`), every pet and glider (main.js clamps after each update, and `pickNewWanderTarget` picks targets in front of the fence), and food/water spawns (`new Item(type, region)` keeps items reachable). Regions 2, 4, 7, 8, 9, 10 are unlimited as before. The value table is the one place to tune if the art is moved.
- **Region 4 honey count:** walking within ~140px of the beehive shows "🍯 N" (honey stored, whole number) above it, in the pet-label overlay (main.js). Collecting still happens with the bottom bar's COLLECT button (reach 65px).
- **Region 9 Bedroom repainted** (backgrounds.js `bgBuildBedroom`, cached like regions 1-8; main.js and the Regions-window preview now treat 9 like 1-8). Every position the gliders use still comes from `getBedroomLayout()` (world.js) — the two tree openings, bed and desk are exactly where they were. New art: plank floor with grain/knots/nails and window light, wallpaper with crown moulding and baseboard, a window with sky/clouds/sun, curtains with folds and a rod, a framed picture, a wall shelf with books and a plant, a floral rug, a bed with carved headboard, quilted blanket, pillows, teddy bear and slippers, a desk with lamp glow, laptop, notepad, steaming mug, cactus and a chair, glossy-white-pot artificial trees with a faux-wood trunk and a deep tree opening, plus a beanbag, toy basket and building blocks on the floor. `drawBedroomBackground()` in world.js is no longer called (kept only because `bedroomRoundRect` lives beside it).

### 2026-10-18 (66) — Background overhaul for Regions 1-8 (finer detail, no more big pixels)

**Changed, at the user's request.** Regions 9 (Bedroom) and 10 (Flower Garden) were left exactly as they were.

- **New file `backgrounds.js`** (script tag added after `world.js` in index.html). The old backgrounds were flat colour fills with a sparse grid of 4-12px flecks; they are replaced by hand-built scenes made of 1-2px grain: grass blades, speckled ground texture, tufts, clover, daisies, pebbles, shading, soft light pools and a gentle edge vignette.
- Each region is painted **once** into an off-screen canvas and just blitted every frame (about 0.02 ms), rebuilt only when the canvas size changes. A seeded random generator keeps every region looking identical each time. All 8 are pre-built in the background ~1.2 s after start-up (one every 350 ms) so nothing stutters later (a build takes ~35-70 ms on a desktop).
- **Region 1 Front Lawn:** mown-stripe lawn, white picket fence along the top, flowering bushes, flagstone path, daisies/dandelions. **Region 2 Safari:** sandy ground with wind ripples, cracked earth, dry grass tufts, rocks, a termite mound and three acacia trees. **Region 3 Backyard:** wooden plank fence, big oak, vegetable patch, tulip bed, stepping stones, tree stump with growth rings. **Region 4 Bee Yard:** wildflower meadow, lavender rows, apple trees and a proper wooden beehive on a stand (same position as before, `region4Hive`). **Region 5 Lake:** forest edge, an organic lake with sandy shore, reeds, lily pads, rocks, a wooden dock where the bear fishes, and twinkling water glints (the only per-frame animation). **Region 6 Pig Sty:** straw-covered dirt, wooden fences with posts, hay bales and a textured mud pit drawn from `getMudPatch()` (so the drawn pit is still the playable pit). **Region 7 Bamboo Forest:** moss ground, ferns, stone path, detailed segmented bamboo with leaves, light shafts. **Region 8 Jungle:** dark understory, ferns, monstera plants, buttress-root palm trees with hanging vines, a fallen log, mossy boulders, flowers, fireflies.
- Gameplay geometry is unchanged: hive position, mud-pit ellipse, feeder spot and the lake position the bear walks to are the same as before.
- `main.js`: the eight old `if (currentRegion === n)` background blocks are replaced by one `drawRegionBackground(currentRegion)` call (regions 9/10 branches untouched).
- **Regions window:** the cards for regions 1-8 now show a slice of the real cached background (`drawRegionPreview` in ui.js), so the preview always matches the game. Cards for 9/10 and the locked black cards are unchanged.

### 2026-10-18 (65) — Regions screen clean-up, tap-only buttons, no white border, edge-to-edge movement

**Changed, at the user's request.**

- **Regions window:** no emojis any more — the title is plain "REGIONS", cards read "Region N  <name>" (no pet icons, no 📍/🔒/🪙 in the tag; the big black-card lock stays as the locked marker, price text says "750 coins in the Shop"). New names: 1 Front Lawn, 2 Safari, 3 Backyard, 4 Bee Yard, 5 Lake, 6 Pig Sty (unchanged), 7 Bamboo Forest, 8 Jungle, 9 Bedroom, 10 Flower Garden. The previews no longer contain any pet / animal emojis — just the region scenery (Region 4's emoji flowers became drawn flowers).
- **Hive label removed:** the "Hive: N" box in the game area is gone (element, CSS and world.js code). Honey is collected with the bottom bar's COLLECT button only.
- **Bottom bar layout:** the main GIVE button is the same size as WHISTLE. The blue glider GIVE moved to sit between REGIONS and the main button; by default it is just a small 8px gap (invisible), and it widens into the blue button when a glider is in reach / carried (`.auxShown`, toggled in `updateUI`).
- **Tap-only buttons:** new `addTap(el, handler)` helper (state.js). It fires only when the finger/mouse goes down AND comes up on the same button without sliding more than 12px (or off a button). All 27 old `touchstart` + `mousedown` pairs in ui.js / input.js (menu, close buttons, shop, settings, bag, pickers, Buy Bee, feeder, garden action, regions, achievements/tasks lists...) use it. The GIVE / PLAY hold-to-feed buttons are unchanged (they are hold buttons), WHISTLE and the region cards already used `click`.
- **White border removed** from every region (main.js), and the player now walks right up to all four edges (Player padding 20 -> 0); pets wander to within 4px of the edges (was 40); food / water / flower spawns start 26px from the edge (was 40-50).
- **Tracked task:** plain text only (e.g. "Easter 0/60") in the top-left of the play area — no box, border or fill; a dark text-shadow keeps it readable.
- `style.css?v=2.8`.

### 2026-10-18 (64) — Bottom bar polish: no map icon, bigger text, colour per button

**Changed, at the user's request** (remove the map icon over REGIONS, less bland buttons, larger font, some colour).

- **REGIONS** is text only (🗺️ removed from the button; the Regions window header keeps its icon). The ☰ (three lines) over MENU was removed too — MENU is text only (the Menu window title keeps its icon).
- **Bottom bar buttons (style.css `.barBtn`):** larger bold text (button labels 12-17px, MENU/REGIONS/WHISTLE/GIVE), glossy gradients with a light rim and a thicker bottom edge that "presses" on tap. Colours: MENU purple, REGIONS teal, GIVE/PLAY/COLLECT/TAKE/DROP orange (biggest), blue glider-GIVE, WHISTLE green. `style.css?v=2.6`.
- Checked at 360x640 and 390x800, including the 5-button glider layout (TAKE + blue GIVE) — REGIONS / WHISTLE sizes were tuned so nothing clips.

### 2026-10-18 (63) — Bottom bar, Regions window, settings in the top bar

**Changed, at the user's request** (remove the region dropdown + icon from the top bar and put Settings there; add a bottom bar with Menu, Regions, Give and Whistle; Give also collects honey; the blue glider Give lives in the bar too; new Regions window with art previews, locked = black with a lock).

- **Top bar (index.html / style.css):** the 🗺️ region dropdown is gone; the ⚙️ Settings button now sits in that slot (no longer floating over the play area). `regionSelector` no longer exists in the page (the old guarded references in state.js / main.js are harmless no-ops).
- **Bottom bar (`#bottomBar`, 68px, mirrors the top bar):** ☰ MENU | 🗺️ REGIONS | GIVE | WHISTLE. The play area (`#canvasWrapper`) now sits between the two bars (top 60px, bottom 68px), so the canvas is a bit shorter; `resizeCanvas` / `rescaleWorld` keep pets and items in place. The main button is `#interactBtn` (orange): GIVE / PLAY / **COLLECT** / TAKE / DROP. The blue `#giveAuxBtn` (GIVE/PLAY while the main one is TAKE/DROP for a sugar glider) appears next to it in the bar. All button handlers/ids are unchanged, only their layout moved.
- **Honey:** near the Region 4 hive with honey stored (same 65px reach as before) the main button reads **COLLECT** and pressing it (or GIVE while holding) moves the hive's honey into the bag (`hiveHoneyInReach` / `collectHiveHoney`, world.js; called first thing in `executeContinuousFeed`, input.js). The old "tap the hive label" button is now an info line ("Hive: N — press COLLECT", not tappable).
- **Contextual buttons** (Buy Bee, Deposit food, garden Buy Plot / Fertilize / Water) still appear only when relevant, now floating just above the bottom bar on the right.
- **Regions window (`#regionsOverlay`, ui.js):** light-blue full-screen window like the MENU; one wide rectangular card per region (10), scrollable. Each owned region shows a small art preview (drawn in code, `drawRegionPreview`, using each region's own palette + its pets), its name and pets, and a "📍 HERE" badge on the current one; tapping travels there (`switchToRegion` in input.js — the old dropdown's logic, incl. closing pickers and resetting the whistle label) and closes the window. **Locked regions are plain black with a 🔒** and "Region N · price 🪙 in the Shop"; tapping one shows the usual locked toast.
- **Text:** the unlock tutorial now points to the REGIONS button, the how-to-play, hive and glider tips mention the bottom bar / COLLECT.
- **Check:** Chromium run at 390x800 and 360x640: bar layout, Regions window (owned / locked / current), switching to Region 4, COLLECT label + honey moved to the bag (12 -> bag), glider TAKE + blue GIVE layout. Art previews are code-drawn placeholders (emoji + shapes) — can be swapped for real images later.

### 2026-10-12 (62) — Shop prices x5 and slower character XP (balance pass)

**Changed, at the user's request** ("Everything is bought too quickly so we need to raise the prices accordingly. Also the perk tree should be completed after about 10 hours. The aim for everything to be bought should be after around 8-9 hours."). Targets found by sweeping the balance simulator (`balance/`, updated for Lv50 — see `BALANCE_SIMULATION.md`).

- **Shop prices x5 (state.js `UNLOCKABLES`, `BEE_COST`):** Bow Elephant 250, Region 4 300, Cat 500, Bird 500, Region 5 750, Bow Bear 500, Region 6 750, Mud Pig 500, Region 8 1,250, Bow Monkey 750, Region 7 1,500, Region 9 2,500, Miss Glider 1,750, Region 10 5,000; extra bees 150 each (was 30). The Region 4 description text updated to match; the hive button text reads `BEE_COST`.
- **`CHARACTER_XP_STEP` 3 -> 6** (state.js): the character now needs 100 + 600 per level, so the 31-perk Perk Tree (character Lv73) completes at about 10:00.
- **Simulated result (main player):** everything bought about 8:40 (casual about 9:10); Perk Tree about 10:00 (casual about 12:20); all pets Lv50 about 27:15 (bees are the long pole).
- **Not changed:** garden soil (200) / seed (300) and Cake / Wisdom Potion prices. Existing saves keep what they already own; only unbought items cost more, and saved characters keep their current level, the next levels just need more XP.
- **Balance tools:** `sim.js` updated for Lv50 and entry-61 mechanics; new `run1.js` (one playthrough, run in parallel) and `tune.js` (quick sweeps with `COST_MULT` / `XP_STEP` env vars); `report.js` now aggregates the runs.

### 2026-10-11 (61) — Amended Lv1-50 bonuses for Squirrel, Pig, Sparrow, Panda, Bee, Bear, Monkey, Sugar Glider

**Changed, at the user's request** ("I amended all the level and perk bonuses up to level 50. Recheck all the other levels too"). Source: the user's `Pet_Bonuses_Per_Level.xlsx`. Every pet, Lv1-50, was re-dumped from the game and diffed against the sheet by script.

- **Forage yields (state.js `FORAGE_TIERS`)** extended to Lv50 / amended: Squirrel (1/1, 2/1, 4/2, 5/2, 7/3, 8/3, 10/4, 11/4, 13/5, 14/5, 17/7), Pig, Sparrow, Panda, Monkey (bananas), Sugar Glider.
- **Perk chances (`PERK_CHANCES`)**: squirrelBoost 10/15/20/25%; birdFly, pigMud, monkeySwing 5/8/10/15%; pandaFever 5/8/10/12%; beeDoubleHoney 10/12/15/20%; beeDoubleExp 20/25/30%; bearDoubleFish 10/15/20%. New: `pigDoubleCoin` (25% @30, 30% @50 — replaces the old flat 5%/25% play-coin rule), `beeTripleExp` (20% @50, replaces double exp), `squirrelEgg` (5% @45).
- **Bee (`BEE_TIERS`)**: honey per trip follows the sheet's yield column (1,2,4,5,7,8,10,11,13,14,16); flower time 5.0/4.5/4.0/3.5/3.0/2.5s. Lv50: 20% triple exp instead of double (entities.js bee branch).
- **Bear**: fish per cycle 1/2/4/6/8/10 (`BEAR_FISH_TIERS`); fishing time Lv1 20s, Lv25 15s, Lv40 13s, Lv50 10s (`BEAR_FISHING_TIERS`, `getBearFishingSeconds`); wait between trips 70-90, 60-85, 50-80, 40-75 (Lv35), 30-70 (Lv45), 30-60 (Lv50).
- **Monkey**: vine swing now 10s (`MONKEY_SWING_SECONDS`, was 20s).
- **Sugar Glider**: max stamina 40/45/50/55/65/70/80/85/95/100/115; the +25% speed aura now starts at **Lv15** (was Lv10) (`GLIDER_SPEED_BOOST_MIN_LEVEL`, world.js).
- **Squirrel egg run (new, Lv45+)**: 5% per forage to run to the closest egg lying in its region (new `egg_run` state, entities.js; not whistle-able — added to `isPetBusy`). Collecting counts like the player's pickup: +1 egg, Easter task progress, +1 player XP. If the player grabs the egg first, the squirrel just resumes wandering.
- **ui.js** perk list rewritten to read the tables (bear text is now generated from the tiers).
- **Notes:** the sheet's bee "Honey capacity" text is stale vs its yield column — yield column used. Panda/Monkey/Glider Lv50 sheet rows omit the well-fed line; the game still gives it to every non-bee pet at Lv50.
- **Check:** all 12 pets Lv1-50 compared to the sheet by script (only the known bee text conflict differs); Chromium run with Lv50 pets in every region, no errors; squirrel egg run verified.

### 2026-10-08 (60) — Max pet level 30 → 50 + new Dog / Cat / Chicken / Elephant bonuses (from the amended spreadsheet)
- **`MAX_PET_LEVEL` = 50** (state.js). Hunger bar, feeder boxes, "Well fed" speed boost, the Codex "Level n/50" and the dev Insta-tame all follow it; the feeder tutorial text now reads the constant. Saves clamp to 50. Pets that were Lv30 now keep levelling (they lose the hunger bar until they reach 50 again).
- **Dog:** yield Lv30 8/8 (was 9/9), then 9 @35, 10 @40, 11 @45, 12 @50. Dig chance 10% @20 → 15% @30 → 20% @40 → 25% @50. NEW table `PERK_CHANCES.dogDoubleCoin`: double-coin dig 10% @30, 15% @40, 20% @50 (the dog no longer uses the shared 25% `PLAY_COIN_PERK_*` constant; the pig still does).
- **Cat:** yield 8 @35, 9 @40, 10 @45, 10 @50. Double-forage now 10% @20, 12% @30, 15% @40 (was 10% @15, 12% @25). Schrödinger now 3% @25, 4% @35, 5% @45, 6% @50 (was 3% @20, 4% @30).
- **Chicken:** yield rebalanced (nerfed): 2/1 @5, 2/2 @10, 3/2 @15, 3/3 @20, 4/3 @25, 5/5 @30, 6/5 @35, 6/6 @40, 7/6 @45, 8/7 @50. Egg chance 10% @20, 15% @35, 20% @45. Chain egg is now tiered (`CHAIN_EGG_TIERS` + `getChainEgg()`): +10% step / max +60% @30, +11% / +70% @40, +12% / +80% @50.
- **Elephant:** yield Lv30 7/12 (was 8/13), then 8/13 @35, 8/13 @40, 9/14 @45, 10/15 @50. "Catch me" chance 10% @20 → 12% @30. Catch-me payout 5 coins → 6 @45 (`ELEPHANT_PLAY_COIN_TIERS` + `getElephantPlayCoins()`).
- **Not yet amended (still their Lv30 values for Lv31-50):** Squirrel, Pig, Sparrow, Panda, Bee, Bear, Monkey, Sugar Glider. Their yields/perks stay flat after Lv30 until their 31-50 rows are supplied.
- **Check:** all four pets compared against the spreadsheet for every level 1-50 (yields) and every milestone (perks) — matched; Chromium run with Lv40/50 pets, no script errors.

### 2026-10-06 (59) — Soil bag = 1 use, well-fed max-level speed boost, pet-bonus spreadsheet
- **Bag of Soil** now gives **1** use (was 3): `SHOP_SUPPLIES` (state.js), its shop description, the inventory comment, and the Region 10 tutorial text ("1 use per bag"). Price (200🪙) unchanged.
- **Well-fed speed boost:** a max-level pet (not bees — no hunger) whose hunger bar is **50 or more** moves **10% faster**. `WELL_FED_MIN_HUNGER = 50` and `WELL_FED_SPEED_MULT = 1.10` (state.js) are applied in `Pet.effectiveSpeed` (entities.js), so it stacks with the Cake buff, squirrel boost etc. It changes movement speed only (not foraging/fishing timers). Each pet's Level Perks list shows it at the top level ("Well fed (hunger 50+): moves 10% faster").
- **Pet_Bonuses_Per_Level.xlsx** (deliverable, not part of the game): every pet's yield and bonuses per milestone level (1-30), generated from the game code, with a "How to use" sheet for adding levels 31-50. 2026-10-07: added a "Base EXP" sheet (Level-1 food/water/honey/bananas/flowers each pet needs, plus a level calculator using `getLevelRequirement()`'s `INT(base × L^1.2)` curve).

### 2026-10-04 (58) — Bug fixes: shop scroll, bear whistle, task lock, starving mini-games, task list
- **Shop keeps its scroll position:** `renderShop()` (ui.js) remembers `shopContent.scrollTop` (same tab only) and restores it after rebuilding, so buying an unlockable far down the list no longer jumps back to the top.
- **Bear can't be whistled while fishing:** `isPetBusy()` (state.js) now also counts `fishing_travel` and `fishing`; the bear can be whistled again once it's back to wandering.
- **Tasks stay locked until Regions 1-9 are owned:** `addTaskProgress()` now ignores progress while `areTasksUnlocked()` is false (before, only the screen was locked, so Easter could complete and pay diamonds in the background). The "New task" toast is also suppressed while locked. Diamonds already paid out before this fix are not taken back.
- **Starving pets no longer break mini-games:** `Pet.hungerStep()` (entities.js) only freezes a 0-hunger pet that is in a plain state (`HUNGER_FREEZE_STATES` in state.js: wander / idle / whistled / forage / travel). Mini-games and special actions (elephant tag, cat Schrödinger box, bamboo, vines, digging, mud, fishing...) keep running, so the elephant's PLAY button no longer sticks and the boxed cat's flicker no longer freezes upside down; the pet freezes once it's back to wandering and can then be fed with GIVE.
- **Tasks list:** a completed task is removed from the list — its slot now only reads "New task in 2h 59m". The countdown no longer shows seconds (hours + minutes, rounded up), and the list re-renders once a minute instead of every second.
- **Check:** Chromium — locked progress ignored, bear fishing busy, 0-hunger elephant (playing) and cat (box) keep running while a wandering one freezes, shop scroll held at 400 after a purchase, completed-task card shows only the countdown; no script errors.

### 2026-10-04 (57) — ⚙️ Settings menu: ☁️ Account (cloud save) + 🛠️ Developer (NEW FILE: account.js)
- The gear now opens a **Settings** menu with two buttons: **☁️ Account** and **🛠️ Developer**. Developer is the old dev console, still behind the code word (`openDeveloperPanel()` in ui.js; the gear's handler just calls `openSettingsMenu()`).
- **Account:** email + password **Create Account / Sign In / Forgot password**, then **Sync now**, **Load cloud save**, **Sign out**. Uses the Firebase Auth + Firestore **REST** APIs with plain `fetch` (no SDK, works in the APK). The save is the same JSON text as localStorage `SAVE_KEY`, stored at Firestore `saves/{uid}`. While signed in it auto-uploads ~every 5 minutes when changed (was 60 s; changed to stay inside the free Firestore write quota) and when the app is hidden. Signing in where a different local save exists asks which to keep (nothing is overwritten silently); loading the cloud save sets `saveDisabled`, writes it, and reloads. Session is kept in `just_a_little_leisure_account_v1`.
- **Needs one-time setup** or the Account screen says cloud saving isn't set up: in `account.js` fill `FIREBASE_API_KEY` and `FIREBASE_PROJECT_ID` (Firebase console → Authentication → enable Email/Password; Firestore → create database; rules: `match /saves/{uid} { allow read, write: if request.auth != null && request.auth.uid == uid; }`).
- Google sign-in is NOT included (Google blocks it inside Android WebViews without a native plugin).
- `showGameDialog` message now honours line breaks. Dev "Wipe Save" resets the local save only; a signed-in device will then upload the fresh game to the cloud.
- **Check:** Chromium with a mocked backend — menu, unconfigured message, create account → uploaded save, signed-in view, Developer code-word prompt; no script errors.

### 2026-10-04 (56) — Pet card: one perk line per level
- `getPetPerkDescriptions()` (ui.js) now merges every perk granted at the same level into a single `Lv.N:` entry (yield bump + chance/minigame perks joined as sentences; still driven by the same tables, so numbers can't drift). The bird's five separate Lv.20 visit-effect lines are compiled into one "While visiting: Regions … ; Region 4 – … " entry, and the glider's five Lv.1 "Dropped in Region…" lines into one. Checked in Chromium for all 12 pet types: no duplicate levels, no errors.

### 2026-10-04 (55) — Tutorial text trims + one-tap feeder deposit
- **Feeder deposit:** the Deposit Food button now tops the feeder up in ONE tap — it moves `min(room, bag food)` (all of the bag if it has less than the room). "Feeder is full" / "no food" toasts unchanged. `FEEDER_DEPOSIT_CHUNK` removed from `state.js`; supersedes the 100-per-tap wording in (52).
- **tutorial.js text:** Welcome 1/6 now "Fed pets level up and tamed pets help you gather resources automatically."; Welcome 5/6 loses its last sentence; Perk points ends at "permanent bonuses."; Hunger & feeder 2/2 drops "(it holds 500)" and the closing "Every region…" line; Region 4 now reads "Stand near the hive and tap the button to collect the 🍯 honey stored there." (Buy Bee / bears / sugar gliders text removed).

### 2026-10-04 (54) — Tutorial pop-ups + ❓ HELP screen (NEW FILE: tutorial.js)

- **New file `tutorial.js`** (loaded after `ui.js`, before `main.js` — **add it to the repo/APK**; `index.html` has the new `<script>` tag). Holds `TUTORIAL_TIPS` (all the text, one entry per guide, each with 1+ pages; numbers are read from the game's constants so they can't drift), the pop-up (`showTutorial(id)`), the state-based triggers (`checkTutorialTriggers()`) and the Help screen.
- **Pop-ups:** a dark overlay with a box (title, "Tip 2 of 5", text) that is closed with **OK**; multi-page guides show one box per page. Opening one lets go of the joystick / GIVE hold. Each guide shows **once** (`tutorialSeen`, saved as `tutorialSeen`).
- **When they appear:** *Welcome* (6 pages: the idea, controls, taming & levelling, unlocking pets/regions, feeder boxes, menu overview) on a brand-new game; *Perk points* on the first perk point; *Hunger and feeder boxes* (2 pages) when the first pet reaches Lv.30; **mini-games** — Elephant tag (when it walks over to play), Cat's Dead or Alive (when the cat freezes), Bamboo Fever (when the panda asks); a guide on buying **each region 4–10** (Region 9 = 2 pages on the gliders: Take/Drop, feeding, what they do per region, stamina, no drop in Region 10; Region 10 = 4 pages: bonus, getting started, growth costs/timing, withering).
- **❓ HELP** (new MENU button, bottom): `#helpOverlay` shows every guide already seen, page by page, with **◀ ▶** arrows and "3 / 12". Guides not yet unlocked stay hidden, with a "🔒 N more guides will appear…" note.
- **Existing saves** (no `tutorialSeen` field): the welcome is skipped and the guides for regions already owned are marked seen (`grandfatherTutorial()`); everything else shows when it first applies. Wipe save clears it, so a fresh game gets the welcome again.
- **Other files:** `state.js` (`tutorialSeen`, save/load), `ui.js` (region-purchase hook, cat/panda hooks, wipe), `entities.js` (elephant/cat hooks), `main.js` (welcome + trigger check), `index.html`, `style.css?v=2.4`.
- **Note:** the game keeps running behind a pop-up (the overlay blocks all touches); timers are real-clock so nothing is lost.
- **Check (Chromium):** new game shows 6 boxes closed one by one with OK; Help opens at 1/6, arrows move to 3/6; buying Region 9 queues 2 boxes and Region 10 queues 4; a Lv30 pet and a perk point trigger their guides; seen guides survive a reload; an old save gets no welcome. No script errors.

---

### 2026-10-04 (53) — Tasks locked until Regions 1–9 are unlocked; sell gold for diamonds

- **Tasks lock:** the MENU's TASKS button reads **🔒 TASKS** and shows a toast instead of opening until Regions 1–9 are all owned (`areTasksUnlocked()` in ui.js; Regions 4–9 are the shop unlockables, Region 10 is not required). The tracked-task box under MENU is hidden while locked. Task progress itself is untouched, so nothing is lost.
- **Shop → Sell → Gold:** a **Gold** row appears once you hold 1000+ 🪙. **Sell 1000** = 1 💎; **Sell max** = as many whole thousands as you have (`GOLD_PER_DIAMOND` in state.js, `sellGoldForDiamonds()` in ui.js). Diamonds gained this way count toward lifetime diamonds in Statistics, like any other diamond income. Selling gold is a spend, so the Region 10 coin bonus does not apply.
- **Check (Chromium):** with Regions 1–8 owned the button was locked and the overlay stayed closed; adding Region 9 unlocked it. 3500 🪙/2 💎 → Sell 1000 → 2500/3 → Sell max → 500/5. No script errors.

---

### 2026-10-04 (52) — Garden refill 1000 water; max-level pet hunger + feeder boxes

- **Garden:** refill cost per 10 minutes 3000 → **1000** (`GARDEN_REWATER_COST`, world.js). First bloom watering stays 8000.
- **Hunger (max-level pets only):** a pet at `MAX_PET_LEVEL` (30) has a hunger bar 0–100 that drops **1 point per 3 s** (constants `HUNGER_*` in state.js). It replaces the XP bar over the pet's head (green → orange → red). At **0** the pet stops where it is and does nothing until fed. **2 food = 1 point** (200 food fills the bar). Logic: `Pet.hungerStep()` (entities.js), run at the top of `update()`. **Bees have no hunger** (their region has no feeder); a bird away on an excursion and a glider being carried don't get hungry. Hunger is saved per pet (`hunger`, default 100 for older saves).
- **Feeding by hand:** GIVE on a max-level pet (or glider, `feedGliders()`) now refills hunger, at the usual hold-to-speed-up rate, 2 food per point (`feedHunger()` in input.js). This is also how a starving pet is revived.
- **Feeder boxes:** every region **except 4 and 10** (`FEEDER_REGIONS` = 1,2,3,5,6,7,8,9) has a wooden trough (Region 9: on the open floor; others top-centre) with a fill bar and a `🍖 n/500` label. Capacity `FEEDER_CAPACITY` = **500** food. Standing next to it shows a **Deposit Food (n/500)** button (`#feederBtn`) in the usual slot above WHISTLE; each tap moves food from the bag (see 55). Stored food is saved (`feeders`).
- **Pets use it:** when a max-level pet is at/below 50 hunger (`HUNGER_SEEK_BELOW`), the feeder has food and the pet is just wandering/idling, it walks to the feeder and eats (10 points/s, 2 food each) until full or the feeder runs dry. A starving pet can't walk, so it needs GIVE.
- Wipe save resets feeders and hunger. `style.css?v=2.3`.
- **Check:** real Chromium run — a Lv30 dog at 44 hunger walked to the feeder, ate to 73 (feeder 60 → 0), Deposit button showed and moved 100 food, a pet at 0 stayed perfectly still, GIVE restored 5 points for 10 food, hunger survives save/reload; no script errors.

---

### 2026-10-04 (51) — Garden tweaks: refill water 3000, bonus stacks per flower, shop sales + dev gold not boosted

- **Refill cost:** `GARDEN_REWATER_COST` 5000 → **3000** (world.js). The first bloom watering stays 8000. Shop row/changelog text above that says 5000 now means 3000.
- **Bonus stacks:** each fully grown flower in its watered state adds **+10% coins** and **+10% bee speed and forage speed** (`countWateredBlooms()`; `GARDEN_BOOST = 0.10` per flower). 12 watered flowers = +120%. The on-screen line shows the current total (e.g. "+30%").
- **Not boosted:** coins from **selling in the shop** and from the **dev +500 gold button** now go through `addCoinsUnboosted()` (state.js). Everything else that pays coins (pets, mini-games, tasks…) is still boosted. Both still count toward lifetime coins.
- **Check:** re-ran the vm test (refill 3000, 1 flower 100 -> 110 coins, 3 flowers 100 -> 130, sell 10 fish = exactly 20 coins, spending unboosted, save/load).

---

### 2026-10-04 (50) — NEW Region 10: Flower Garden (hydrangeas), soil + seeds in the Buy tab, plot buying, watering loop, +10% coin/bee bonus

**Shop:**
- **Unlockables:** `Region 10 — Flower Garden`, 1000🪙 (`UNLOCKABLES` in `state.js`; the Unlockables tab loop now runs to Region 10).
- **Buy tab:** new `SHOP_SUPPLIES` (state.js) — consumables, not timed buffs: **Bag of Soil** 200🪙 = **3 uses** (`inventory.soil` counts charges), **Flower Seed** 300🪙 = 1 (`inventory.seeds`). Rows show how many you have. `buyShopSupply()` in `ui.js`.
- **Bag:** two new rows (Soil (uses), Flower Seeds), shown once Region 10 is owned or you hold some. Both saved in `inventory`.

**Region 10 (world.js, `REGION 10` block):**
- **Background:** lawn with mown stripes, a hedge dotted with blossoms along the top, meadow flowers scattered around (deterministic, no flicker), stepping stones, and a raised wooden bed holding the plots.
- **12 plots** (3 x 4, sized from the canvas). Plot 1 is free with the region; the others are bought at the plot for `200 x plots-already-owned` (200, 400, 600 ... — any order). Locked plots show a 🔒.
- **Action button** `#plotActionBtn` (index.html / style.css), same slot as the Buy Bee button (directly above WHISTLE), shown only while standing at a plot: **Buy Plot (N🪙)** → **Fertilize** → **Water (N💧)**. A pink ring marks the plot you're at and a label above it shows its status and timer.
- **Fertilize** uses **1 soil charge AND 1 seed** (the seed is planted at the same time — the brief didn't say where the seed is used). The plot turns from hard clay to dark soil with a seed.
- **Growth loop** (constants at the top of the block, all easy to retune): seed — water **1000**, 2 min → shoot — water **3000**, 4 min → hydrangea — water **8000** the first time, lasts **10 min** (watered) → thirsty: **5000** water to refill, and it **dies after 1 minute** unwatered, which sends the plot back to hard clay (the plot itself stays yours). Water comes from the normal 💧 water in the HUD. Not enough water: toast saying how much is needed.
- **No death before the first bloom watering:** a seed / shoot / brand-new bloom waits for water indefinitely. Death only applies to a bloom that has already been watered once.
- **Models:** seed in soil, a shoot with two leaves, and a **hydrangea mophead** (rings of four-petal florets, broad leaves, four colour variants blue / violet / pink / sky). Watered = vivid, gently swaying; thirsty = pale and drooping. Timer bar under each plot (blue = time left watered / growing, red = time left before it withers) and a bouncing 💧 over any plot that needs water.
- **Notification box:** `showGardenToast()` (ui.js, its own element, 4.5s): "Your flowers need water!" whenever any plot starts needing water, and a warning when a flower has 30s left, plus a message when one withers. Shown from any region.
- **Bonuses** (superseded by 2026-10-04 (51) — now stacking): while **at least one** fully grown flower is in its watered state — **+10% coins from every payout** (the `inventory.coins` setter adds it to any positive change, so it covers every source, with a fractional carry so small payouts aren't lost; spending and loading a save are never boosted; the bonus coins also count toward lifetime coins) and **+10% bee movement speed** (`_regionSpeedMult` in main.js) **and +10% bee forage speed** (`getGardenBeeBoost()` in entities.js). It does **not** stack per flower. A small line at the top of the screen shows when it's active.
- **Gliders can't be dropped in Region 10** (`dropGlider()` blocks it with a toast; the glider stays in your arms).
- **Timers use the real clock** (`gliderRealDt`, clamped per frame), so they only advance while the game is open in the foreground — a closed or backgrounded app never kills a flower.

**Save / load:** new top-level `gardenData` (12 entries: owned, soil, stage, watered, timer, grace, matured) and `inventory.soil` / `inventory.seeds`. Older saves have none and load as a fresh garden; every field is validated. Wipe save resets the garden and supplies.

**Other:** `regionalItems[10]` / `petsByRegion[10]` exist (empty), the per-region update loops and the homeRegion tagging run to 10, option 10 is added to the dropdown from `main.js`, `style.css?v=2.2`. `ALL_REGIONS` (bird excursions) is deliberately unchanged — the bird has no effect in the garden.

**Verification:** `node --check` on all scripts; a vm logic test (39 checks: prices 1000/200/400, soil+seed use, water costs 1000/3000/8000/5000, stage timing at 119.75s vs 120s, no early death, death after exactly 60s, rewater inside the grace survives, boost on/off, 100 -> 110 coins, spending not boosted, save/load incl. mid-grace, old save loads); and the real page in Chromium at phone size (Fertilize took 1 soil + 1 seed and the button changed to Water 1000, no script errors).

---

### 2026-10-04 (49) — Pet labels simplified, Bag only lists what you can get, lifetime Statistics, active-only bonuses, perk % reduced
- **Pet labels (entities.js)**: the state tag over a pet's head ([FORAGE], [IDLE], [FISHING], [PLAYING], [TIRED], [TO TREE]...) is gone. The label is now just `Name Lv.N` (plus the ⚡ when a squirrel boost is running). The progress bar, 💤/😢 panda icons and the glider stamina bar are unchanged.
- **Bag (ui.js `updateUI()`)**: 🪙 gold and 💎 diamonds no longer appear in the Bag (they are in the Shop / Statistics). The other rows show only when the player can actually get the item: eggs once a chicken is Lv20+ (or eggs > 0), honey once Region 4 is bought, fish once Region 5 is bought, bananas once Region 8 is bought — or whenever the player already holds some. Done from JS (`setBagRowVisible()`), no index.html change.
- **Statistics (ui.js `renderStatsScreen()`)**: coins and diamonds are now **lifetime earned** totals, not current holdings. State: `gameStats.lifetimeCoins` / `lifetimeDiamonds` (saved as `lifetimeCoins` / `lifetimeDiamonds`). `inventory.coins` / `inventory.diamonds` are now getter/setter properties (state.js) so every existing `+=` call site counts gains automatically; spending never lowers the total, loading a save does not count as earning (`lifetimeTrackingPaused`). Older saves start at the amount currently held. Wipe Save resets both. Coins from selling items and the dev +500 gold button count as earned.
- **Statistics bonuses** list only active bonuses (above +0%); the whole Bonuses card is hidden if none are active. (Manual gather is +10% per character level, so it is always listed.)
- **Perk Tree values (state.js `PERK_TYPES`)**: Basic Resource 30% → **15%**, Glazed 25% → **10%**, Fishy Business 25% → **12%**, Riches 25% → **10%**, Bananas! 20% → **12%**. Costs unchanged. Perk ids unchanged, so saves keep their perks; the new values apply immediately (no refunds needed). The full tree now gives: food/water +90%, honey +30%, fish +24%, coin +40%, bananas +24%.
- **Not re-run**: the `balance/` simulation was not re-run for the lower perk values; the perk-tree/finish times in `balance/BALANCE_SIMULATION.md` assume the old percentages. The Tamers screen's bonus list is unchanged (it still lists all six bonuses, including 0%).
- **Files:** entities.js, state.js, ui.js, CHANGELOG.md.

### 2026-10-03 (48) — Sweep items 8–10 and the smaller items
- **8 Whistle (input.js, state.js)**: new `isPetBusy()`; pets that are digging, mud-playing, swinging, in the Schrödinger box, in Bamboo Fever / Starve or playing tag are skipped by the whistle (a "busy" toast shows if nobody else is eligible), so a coin payout, box or Starve penalty can't be thrown away.
- **9 Elephant tag (ui.js, entities.js)**: the PLAY button only shows in Region 2; the tag game ends (back to wander) when the player leaves Region 2 or after 60s.
- **10 Dialogs (ui.js)**: `confirm()` (wipe save) and `prompt()` (dev panel) replaced by an in-page `showGameDialog()`; the wipe dialog has Cancel / DELETE. No native dialogs are left.
- **Game speed (main.js)**: dt is now measured from the previous rendered frame. The old throttle left-over was counted twice on screens above 60Hz (10 real seconds counted as ~12.3s at 144Hz), so pet timers ran 1.2–1.5× fast. Pace on fast-refresh phones is now the real pace the balance simulation already assumed (no sim re-run needed).
- **Riches (entities.js, world.js, ui.js)**: the +coin perk now also applies to the elephant, bird, cat (Dead or Alive) and Bamboo Fever payouts.
- **Perk rounding (entities.js)**: Basic Resource, Glazed, Fishy Business and the coin perk use `roundStochastic` (average equals the true bonus) instead of `Math.round`, so they no longer do nothing at low yields. Manual gathering uses it too, so the Statistics/Character "manual gather +X%" is now the real average gain (it showed +40% at Lv4 but gave 0).
- **Eggs (state.js, entities.js)**: at most `MAX_EGGS_ON_MAP` (25) eggs lie in Region 3; laying pauses while full.
- **Resize (world.js)**: on resize/rotate, items, pets, gliders, bamboo and the player are rescaled to the new canvas size.
- **Glider buff (world.js)**: take/drop no longer resets the stamina drain timer, so drop-and-retake within 2s can't keep the buff for free.
- **Cleanup**: removed unused `spawnTimer` / `respawnQueue`; fixed the stale chain-egg comment (+10% per step, +60% max).
- Not changed (by design): the task cooldown still uses the device clock (nothing spends diamonds); the dev code word stays hardcoded.

### 2026-10-03 (47) — Sweep follow-up: blocking dialogs, save-key consistency
- **ui.js / input.js**: all `alert()` calls (name-change confirmations, locked-region message, hive-full / not-enough-coins messages) replaced by a non-blocking `showInfoToast()`. `alert()` froze the game loop and is dropped by some APK/WebView wrappers.
- **state.js**: `saveGameProgress` now writes with `SAVE_KEY` instead of a duplicated string literal, so wipe/backup/load can never drift from the save key.
- Re-ran the lint pass (no undefined globals or duplicate declarations outside the intentional dev-panel `prompt`) and re-reviewed input hold timers, frame-delta clamp and save/backup paths: no further defects found. The wipe `confirm()` is kept on purpose (destructive action).

### 2026-10-03 (46) — Sweep items 5, 6, 7, 11 (TAMERS rebuild, name safety, save validation, image retry)
- **TAMERS screen (ui.js)**: `updateCharacterScreen()` is called every frame while open; it now rebuilds the tamer cards, bonus list and perks list only when their change-signature differs (DOM mutations while idle: ~500/s → 0). Tamer cards are click-only (the `touchstart` handler is gone, so a scroll-swipe no longer switches the model).
- **Names (ui.js, index.html, state.js)**: pet/glider names in the Codex are passed through `escapeHtml`; all 18 name inputs have `maxlength="20"`; every rename handler clamps to `MAX_NAME_LENGTH` (20); loaded names are trimmed/clamped.
- **Save validation (state.js)**: new `cleanSavedName` / `cleanSavedNum`. Character level (1–1000), xp, perkPoints and name, inventory counts, pet and bird level (1–`MAX_PET_LEVEL`), foodEaten/waterEaten/honeyCarried/fishingTimer are validated on load; bad values fall back to defaults instead of NaN/negative/oversized.
- **Pet images (entities.js)**: a failed image is retried up to 3 times (5s/10s/15s); `onload` clears the failed flag. A pet whose image is still loading after 3s shows the fallback sprite instead of being invisible. The failure is logged once per image.

### 2026-10-03 (45) — Code sweep fixes 1-4: save/load can't lose progress, a frame error can't freeze the game, save when backgrounded

Found by a full code sweep (static lint, three file-by-file reviews, Chromium repro tests). Items 1-4 of that report:

**Fixed:**
1. **Task restore crashed on an invalid task entry (bug from entry 40).** If a saved task slot had an unknown/removed task id or a duplicate, `loadGameProgress()` threw a TypeError on `null.id` and everything after the tasks (current region, all pets, bird, gliders, purchases) was skipped — reproduced: dog back to Lv1, 0 unlocks. The task restore now simply skips bad/duplicate entries and fills the free slots with new random tasks (valid ones keep their progress and the tracked task).
2. **A failed load could be overwritten by the next autosave.**
   - Every part of the save (inventory, character, shop buffs, achievements+tasks, region, pets, gliders, purchases) is now restored in its own guard: one bad part is skipped and logged instead of aborting all the parts after it.
   - A saved `currentRegion` that isn't a real region (e.g. 12) is ignored (it used to throw).
   - Whenever any part fails, or the save isn't even valid JSON, the original raw save text is copied ONCE to `just_a_little_leisure_save_v2_backup` (`backupSaveOnce()`, state.js) before autosave can overwrite it; the first copy is kept. Wipe Save also deletes that backup. (There is no in-game restore button; the backup is for manual recovery.)
3. **One error inside a frame froze the game for good.** `gameLoop()` (main.js) now wraps the frame in try/catch/finally: the next frame is always scheduled, the canvas transform/alpha are reset, and errors are logged (first 10, then every 600th) so a bug that throws every frame can't flood the console. The frame body moved to `runGameFrame()` unchanged.
4. **Nothing saved when the app went to the background/closed.** The game now also saves on `visibilitychange` (page hidden) and `pagehide`, besides the 10-second timer and event saves. (Blocked while a wipe is in progress.)

**Verified (Chromium):** bogus/duplicate task slots load with the dog Lv9 and all 13 purchases intact; bad region falls back to Region 1 with progress intact; a section forced to throw still restores the later sections and creates the backup; corrupt JSON starts a fresh game and keeps the raw text in the backup; Wipe removes the backup; a throwing task tick and a throwing player update both leave the loop running; hiding the page and pagehide both write the save; the earlier stress run (all regions/screens) still has no errors.

**Not changed yet (from the same sweep):** TAMERS screen rebuilt every frame, unescaped pet names / no name length limit, unvalidated character/pet values in saves, whistle overwriting mini-game states, PLAY label outside Region 2, failed pet images never retried, game-loop over-count of dt (pet timers ~1.2-1.5x fast), and the smaller items.

**Files:** state.js, main.js, ui.js, CHANGELOG.md.

---

### 2026-10-01 (44) — Tamers perks show active bonuses only, wipe resets play time, pet-image loading hardened (elephant "old model")

**Fixed / changed:**
- **TAMERS → Perks** now lists only the bonuses that are ACTIVE: a type appears once its first perk is unlocked in the Perk Tree, and shows just the current combined % (e.g. `🍪💧 Basic Resource: +60% food & water gained from pets`), not "x of y%" and no locked entries. With nothing unlocked it says so. Heading now reads `Perks (active bonuses)`. (`updateCharacterScreen()`, ui.js; index.html heading.)
- **Wipe Save now resets STATISTICS game time** (and the rest of the new progress). Cause: the wipe only deleted the save key; the in-memory play time (and everything else) stayed, and the 10-second autosave / any task or claim could write it straight back before the reload. New `saveDisabled` flag (state.js) makes `saveGameProgress()` do nothing once a wipe starts, and the wipe also zeroes `gameStats`, achievement claims, diamonds, tasks (new random set), and the character (level/xp/perk points/perks).
- **Elephant / Bow Elephant "old model":** the real art is `assets/pets/elephant/elephant.png` and `assets/pets/elephantBow/elephantBow.png`; the old hand-drawn letter-grid sprite is only a fallback. I did not change any elephant art or code. The old model appears whenever the PNG isn't available yet or fails to load (missing/misnamed file, or a stale cached copy). Changes: (1) the fallback is now drawn ONLY after a load has actually FAILED — while a PNG is still downloading nothing is drawn, so there's no flash of the old model; (2) every pet image is preloaded at start-up (`preloadPetImages()`); (3) a failed load logs `Pet image failed to load (showing the old fallback model instead): <path>` to the browser console, so a missing file is easy to identify; (4) `PET_ASSET_VERSION` v14 → v15 to bypass stale cached copies. If the old model still shows, check that both elephant PNGs exist at those paths in the deployed site.
- Verified (Chromium): bonuses list for none / 3 perks; saved play time 5000 → null after wipe, 1s in memory after the reload; with a PNG present the plain elephant uses it, with one missing the bow falls back only after the failure and logs it; no JS errors.

**Files:** state.js, ui.js, entities.js, index.html, CHANGELOG.md.

---

### 2026-10-01 (43) — Character XP retuned so the full Perk Tree unlocks at ~10:00

**Changed:**
- `CHARACTER_XP_STEP` (state.js) 0.875 → **3**: XP per level is now `100 + 300 × (level − 1)` (100, 400, 700, 1,000 … 2,800 at Lv10, 5,800 at Lv20, 10,300 at Lv35, 21,700 at Lv73).
- Reason: the whole Perk Tree (31 perks) costs **72 points** = character Lv73 (1 point per level). In the simulation the character earns most XP in the first ~3 hours and then crawls, so the finishing time is very sensitive to the step: 2.6 → 5:06, 2.8 → 7:21, 2.9 → 8:41, 2.95 → 9:20, **3.0 → ~9:57** (all 5 seeds 9:56–10:01). A casual (half-pace) player does not finish the tree (29/31 perks at the ~12h end of the game).
- Side effects (sim, main pace): final character level ~74 (was ~150); manual pickups are worth fewer units, so gather-dependent pets finish later: Sugar Glider ~4:40 (was 3:36), Bear ~5:16, Monkey ~5:17, food/water pets by ~2:40; bees (~11:50) are still last. Everything bought ~2:27.
- `balance/` updated in the Project (new results, XP-version history table). Saves unaffected.

**Files:** state.js, CHANGELOG.md.

---

### 2026-09-30 (42) — Character XP slowed so the character ends the game at ~Lv150

**Changed:**
- `CHARACTER_XP_STEP` (state.js) 0.5 → **0.875**: XP per level is now `100 + 87.5 × (level − 1)` (100, 187, 275, 362 … 887 at Lv10, 1,762 at Lv20, 3,075 at Lv35, 8,762 at Lv100). Entry (41)'s +50 version let the simulated player reach ~Lv210 by the end; this lands at **~Lv150** (main pace; ~Lv134 casual). Sweep results: step 0.5→210, 0.8→158, 0.85→152, 0.875→150, 0.9→147, 1.0→139, 1.2→125.
- Balance sim re-run and `balance/` updated (everything done ~11:46, perk tree 31/31 at ~1:45, XP-version history table). Saves unaffected.

**Files:** state.js, CHANGELOG.md.

---

### 2026-09-30 (41) — Character XP curve fixed (was ~97 million XP at Lv35)

**Changed:**
- **`getCharacterNextXP()` (state.js) is now a straight line: `100 × (1 + 0.5 × (level − 1))`** = 100, 150, 200, 250 … 1,050 at Lv20, 1,800 at Lv35. Entry (40)'s compounding `100 × 1.5^(level−1)` was a wrong reading of "+50% per level": it needed 97,073,973 XP at Lv35 (reported from a real playthrough). New constants `CHARACTER_XP_BASE` (100) and `CHARACTER_XP_STEP` (0.5 = each level adds half the base). The ORIGINAL formula (until entry 39) was `100 × level^0.6` (151 at Lv2, 398 at Lv10, 603 at Lv20, 844 at Lv35); the new line starts almost identically and then keeps climbing instead of flattening.
- Saves are unaffected (only `character.level/xp` are stored); a character who was stuck on a huge requirement just needs the new, much smaller amount for the current level.
- **Balance simulation re-run** (`balance/` in the Project updated): everything done ~11:40, perk tree 31/31 at ~1:18, final character level ~210 (main) / ~183 (casual). Includes a table of the three XP versions.

**Files:** state.js, CHANGELOG.md.

---

### 2026-09-30 (40) — Balance pass (character XP, Bear exp, glider food, perk costs + 3 new perk rows), Schrodinger's Cat achievement, Tasks system

**Changed (balance):**
- **Character XP:** `getCharacterNextXP()` (state.js) is now `CHARACTER_XP_BASE (100) × CHARACTER_XP_GROWTH (1.5) ^ (level − 1)`: 100, 150, 225, 337, 506… Each level needs 50% more than the last (compounding). Old formula was `100 × level^0.6`. To rebalance, change the two constants.
- **Bear / Bow Bear base exp 15 → 10** (`baseMap.bear` in `getLevelRequirement`).
- **Sugar gliders (Glider + Miss Glider) now eat honey OR bananas, AND water.** `getLevelRequirement('glider', lvl)` returns `{ treats, water }` = 40 and 20 at Lv1 × Level^1.2 (was honey 40 + bananas 40 + water 20). "Treats eaten" = `honeyEaten + bananaEaten` (any mix; honey is used first, then bananas), so the save format is unchanged. Updated: `feedGliders()` (input.js), the glider progress bar (entities.js), the Codex "Next Req" line (`🍯/🍌 N 💧 N`, ui.js). Old saves whose stored honey+bananas already cover the new requirement level up on the next feed.
- **Perk costs:** Basic Resource 1, Glazed 3, Fishy Business 2, Riches 5, Bananas! 2 (`PERK_TYPES`).

**Added:**
- **3 new perk rows** (tiers 4, 5, 6 in `PERK_TREE_LAYOUT`; 31 perks total). Listed top-down as requested: TOP row = Glazed, Basic Resource, Bananas!, Glazed, Fishy Business; next = Fishy Business, Basic Resource, Glazed, Riches, Basic Resource; next = Basic Resource, Glazed, Fishy Business, Bananas!, Glazed. Each grows out of the perk directly below it (same column). New ids `<type>_c<col>t<tier>`; old ids untouched, so saves keep their perks.
- **Achievements are now data-driven** (`ACHIEVEMENT_DEFS`, `getAchievementProgress(id)`, `claimAchievementTier(id)` in state.js; the old `getAnimalTamerProgress`/`claimAnimalTamerTier` are gone). New achievement **🐱 Schrodinger's Cat**: correct guesses in the cat's Dead-or-Alive mini game (`recordCatGuessCorrect()`, count saved as `catGuessesCorrect`). Tiers goal/💎: 1/1, 3/2, 6/3, 10/5, 15/5, 20/5, 30/5, 45/10, 70/15 (`SCHRODINGER_TIERS`). Same tap-to-claim ladder as Animal Tamer. Statistics now reads `Achievements accomplished x/2`. Save: `achievements` is a map `{id:{claimed}}` (older saves only had animalTamer; the rest default to 0).
- **📋 TASKS** (MENU button + screen). 3 task slots; finishing a task **pays its diamonds automatically** and starts a real-time 3-hour cooldown for that slot (stored as a timestamp, so it keeps counting while the game is closed, clamped to ≤3h on load). The finished slot shows `Completed · +N 💎` and `New task in Xh Ym Zs`; when it ends, the slot gets a new random task not already held by another slot. Unfinished tasks never expire. Tasks (`TASK_DEFS`): Dead or Alive (correct cat guesses 2, +2💎), Playful Giants (elephant play catches 5, +1), Easter (collect eggs 8, +1), Panda Frenzy (bamboo collected in Bamboo Fever 60, +2), Get some rest (stamina restored by resting sugar gliders 100, +2). Hooks: `recordCatGuessCorrect()` (ui.js), `addTaskProgress()` in entities.js (elephant `playing_chase`, glider rest tick) and world.js (egg pickup, bamboo pickup). `tickTasks()` runs from `tickShopBuffs()`.
- **TRACK button** on each active task: shows that task in an outlined box under the MENU button (`#trackedTaskBox`, e.g. `Easter 3/8`); tap again (`TRACKING`) to untrack. Clears itself when the task completes. Only one task is tracked at a time.
- Save: `tasks: { slots:[{id,progress,readyAt}], tracked }`. Older saves start with 3 random tasks.

**Notes:**
- **`balance/` simulation re-run (2026-09-30)** against this version: `sim.js` now models the glider treat+water rule and loads `state.js` from `STATE_JS` or its own folder; `report.js` also reports perks unlocked and honey made; `BALANCE_SIMULATION.md` and `results.json` are regenerated. Headline: everything done ~11:52 (was 16:55), character level only ~21 (was ~815), perk tree reaches just 11/31 perks, gliders Lv30 ~6:40 (was ~16:15), monkeys ~8:00 (was ~3:00), bees (~11:50) are now the long pole.
- Interpretations: "increase by 50%" = compounding (×1.5 each level); "bananas or honey AND water" keeps the 40/20 base as a combined treat amount.

**Files:** state.js, input.js, entities.js, world.js, ui.js, index.html, style.css (`?v=2.1`), CHANGELOG.md.

**Verification:** Chromium at 390×780: XP 100/150/225/337/506; glider levels on bananas + water with 0 honey; perk tree has 31 perks, rows in the requested order, every `requires` resolves; task completes → +💎, cooldown countdown, tracker box shows/hides; cat achievement claimable and claimed; everything survives a reload; no JS errors.

---

### 2026-09-29 (39) — Achievement rewards are claimed by tapping, tier ladder hidden, diamonds in the Shop, Statistics achievements one-liner, TAMERS screen title

**Changed:**
- **TAMERS screen title:** the screen opened by the MENU's TAMERS button now reads `🧑 TAMERS` at the top too (was CHARACTER).
- **Animal Tamer rewards are no longer automatic.** `checkAchievements()` (which paid on its own from `updateUI()`) is replaced by `claimAnimalTamerTier()` (state.js). When the current tier's goal is reached, the Achievements screen shows it as a boxed, pulsing `1/1 — TAP TO CLAIM · 1 💎` button. Tapping it pays the diamonds and moves to the next tier; if that tier is already met too it shows as a claim box again (one tap per tier) until it reaches a tier that isn't complete yet, e.g. `5/7` with its progress bar. `getAnimalTamerProgress()` gained `claimable`. Delegated touch/mouse handler `handleAchievementClaim()` (ui.js); a tap can't claim two tiers.
- **Achievements screen** now shows only the current tier (the full 1/1…17/17 list is gone) and no longer shows the diamond total (that row and its CSS were removed). After the last tier it reads `17/17 ✓ Complete`.
- **Saves:** unchanged format. `claimed` still means tiers already paid, so nothing paid earlier is paid twice; older saves just find their earned tiers waiting to be claimed instead of being paid on load.
- **STATISTICS:** the "Achievements accomplished" section and its tier list are gone; there is now one line, `🏆 Achievements accomplished  0/1` (`1/1` once every Animal Tamer tier has been claimed). New `ACHIEVEMENT_TOTAL = 1` (state.js) — the tiers are levels of ONE achievement, so bump it when a second achievement is added.

**Added:**
- **SHOP:** a `💎 Your diamonds` row right under `🪙 Your gold` (`shopDiamondRow`, blue-tinted), kept live and part of the shop's redraw signature. Nothing can be bought with diamonds yet.

**Files:** state.js, ui.js, index.html, style.css (`?v=2.0`), CHANGELOG.md.

**Verification:** run in real Chromium at phone size: 1/1 does not pay by itself; the box appears; three taps in a row claim tiers 1, 3 and 5 (+1, +2, +4 = 7 💎) and stop at `6/7`; a stray tap pays nothing; the Shop row sits directly under gold and updates live; Statistics reads 0/1 with no tier list, then 1/1 after all nine tiers are claimed (66 💎 total); claimed tiers and diamonds survive a reload with nothing auto-paid; no JS errors. **Not tested:** on a real phone / the APK wrapper.

---

### 2026-09-29 (38) — Diamonds + Animal Tamer achievement, ACHIEVEMENTS and STATISTICS menu screens, CHAR button renamed TAMERS

**Added:**
- **💎 Diamonds:** new resource, `inventory.diamonds` (state.js), shown in the Bag (`bagDiamonds` row in index.html) and saved/loaded with the rest of the inventory (older saves load with 0). Nothing spends them yet.
- **Animal Tamer achievement:** `ANIMAL_TAMER_TIERS` (state.js) is a data table of `{goal, reward}` — 1/1 → 1💎, 3/3 → 2, 5/5 → 4, 7/7 → 6, 9/9 → 8, 11/11 → 10, 13/13 → 10, 15/15 → 10, 17/17 → 15 (66 in total). Only the current tier is shown, as N/goal; completing it pays out automatically (with a toast) and the next tier starts from the same count (1/1 → 1/3 → …). Checked from `updateUI()` via `checkAchievements()`. Saved as `achievements.animalTamer.claimed` (tiers already paid); the pet count itself is not saved, it is recounted every time so it can't drift. A save from before this update is paid, in one go, for every tier its pets have already earned.
- **What counts as "tamed":** the 17 pets the Pets Codex lists (`getCodexPets()`): the same rule as the Codex's TAMED label — wild pets at Lv2+, while the starter bee and both sugar gliders count as soon as their region is bought. Pets that aren't in the game yet (shop pet or region not bought) don't count, and bees bought at the hive don't add to the total.
- **Total time played:** `gameStats.playSeconds` (saved as `playSeconds`), ticked once per rendered frame inside `tickShopBuffs()` (same clamped real-clock method as the shop buffs, so it pauses while the app is backgrounded).
- **MENU → 🏆 ACHIEVEMENTS:** the Animal Tamer card with progress bar, reward, and the full ladder (✓ for paid tiers, highlight for the current one), plus the diamond total. New `renderAchievementsScreen()` (ui.js).
- **MENU → 📊 STATISTICS:** total game time played, pets tamed (x/17), character level, coins, diamonds, all the character bonuses (same numbers as the TAMERS screen, from `getCharacterBonuses()`), and the achievements accomplished (paid tiers). New `renderStatsScreen()` (ui.js). Both screens redraw only when what they show changes.

**Changed:**
- The MENU's `🧑 CHAR` button now reads `🧑 TAMERS` (same button id, `openCharacterBtn`, same screen; the screen's own title still says CHARACTER).
- The MENU now has 7 buttons, so `#menuButtonList` got a tighter gap and scrolls if the screen is short. style.css version bumped to `?v=1.9`.

**Files:** state.js, ui.js, index.html, style.css, CHANGELOG.md.

**Verification:** run in real Chromium at phone size (390×780): fresh load with no JS errors; tamed pets counted 0 → 1 → 3 → 5 (bee and glider counted on buying their regions, an unbought Lv5 cat not counted); rewards paid once each (1, 3, 7 diamonds running total); screens render; play time ticks; reload keeps diamonds/claimed/time; a save with the achievement data removed is paid retroactively; all 17 tamed pays the full 66 diamonds. **Not tested:** on a real phone / the APK wrapper.

---

### 2026-09-28 (37) — Lv30 25% double-coin perk for dig & mud play; bee double-exp moved to Lv20; Character perk list bulked by type

**Changed:**
- **Dog dig and pig mud play, Lv30:** both pay 2 coins (the dog has paid 2 since Lv25, the pig always) and now have a **25% chance to double the payout to 4**. No extra flat coins are added. One shared helper, `getPlayCoinPayout(baseCoins, level, baseDoubleChance)` (state.js, with `PLAY_COIN_PERK_LEVEL`/`_DOUBLE_CHANCE`), is called by the dog's `'digging'` payout and the pig's `'mud_play'` payout (entities.js), and both Pet Detail perk lists read the same constants (ui.js). Below Lv30 nothing changed: the dog pays 1 coin (2 from Lv25, no double chance) and the pig pays 2 with its old 5% double. The Riches perk still multiplies the final amount afterwards. Averages at Lv30 are 2.5 coins per dig / mud play.
- **Bee double flower exp:** `PERK_CHANCES.beeDoubleExp` was `[[30, 0.10]]`, now `[[20, 0.20]]` — a Lv20 perk with a 20% chance for a flower to count double toward the next level. The bee's Pet Detail line is generated from that table, so it now reads "Lv.20: 20% chance for a flower to give double exp" with no text edit. Bees already at Lv20-29 get the perk immediately; nothing is stored in saves.
- **Character screen perk list is bulked by type:** the tree has 16 nodes but only 5 types, so the list now shows one line per type instead of 16 near-identical ones — e.g. `🍪💧 Basic Resource (2/6): +60% of +180% food & water gained from pets`. The count is unlocked/total nodes of that type, the first % is what's unlocked now and the second is what the whole tree could give. New `getBulkedPerkGroups()` (ui.js) builds it from `PERK_TREE`/`PERK_TYPES`, so a new node or a retuned % updates the list by itself. A line is green as soon as one node of the type is unlocked and gets a ✓ once every node of the type is. The Perk Tree screen itself is unchanged.

**Verification:** every edit was applied by anchored find-and-replace and the three JS files pass a syntax check. **Not tested:** an in-browser run of the game.

---

### 2026-09-28 (36) — Fixed inverted movement re-introduced in bird/chicken/squirrel by entry 35

**Fixed:**
- Entry 35's resize re-rendered `bird.png`, `chicken.png`, and `squirrel.png` directly
  from their original PRE-MIRROR source photos at the new, bigger size — correctly
  mirroring `elephant.png`/`elephantBow.png` at the same time, but missing the mirror
  step for these three, undoing entry 33's fix and shipping them facing left again.
  Symptom: movement looked inverted, same as the dog's entry 31 bug. Caught by the user
  immediately after entry 35 shipped.
- Fixed by re-generating all three at the same (already-correct) sizes from entry 35 —
  bird 34px, chicken/squirrel 41px tall — this time with the horizontal mirror re-applied.
  Nothing else about them changed (no further size or crop changes).
- Bumped `PET_ASSET_VERSION` 'v11' → 'v12'.
- Verified via the real-Chromium Playwright harness: a rendered screenshot confirms all
  three face right at `facing: 1` and left at `facing: -1` again.

---

### 2026-09-28 (35) — Sized up bird/chicken/squirrel and both elephants ~20%

**Changed, at the user's request** ("Make the sparrow, chicken and squirrel models
slightly bigger, and make the elephant and bow elephant slightly bigger while keeping the
elephant bigger than the bow elephant. You can increase the size by approximately 20%."):
- Re-rendered `bird.png` (28px → 34px, +21%), `chicken.png` (34px → 41px, +21%), and
  `squirrel.png` (34px → 41px, +21%) tall, each from its ORIGINAL pre-downscale source
  photo (still on hand from entry 33) rather than re-scaling the already-shrunk game
  sprite, to avoid compounding resize quality loss.
- Re-rendered `elephant.png` (42px → 50px, +19%) and `elephantBow.png` (42px → 47px,
  +12%) the same way, from entry 32's original sources. Deliberately used different
  percentages rather than the same +20% for both, so the plain elephant stays visibly
  bigger than the bow elephant — matching the two variants' existing size relationship
  (equal before this change) the way the user asked to keep it.
- Portraits (Codex/detail-view images) untouched — only the five in-world sprites changed.
- Bumped `PET_ASSET_VERSION` 'v10' → 'v11'.
- Verified via the real-Chromium Playwright harness: all eight pet types (including dog,
  cat, and bee, to confirm nothing else regressed) still draw with zero errors at both
  facings, and the loaded image dimensions confirm the new sizes and that elephant (50px)
  is taller than elephantBow (47px).

---

### 2026-09-28 (34) — Bee (Region 4): real art, single static image, covers every bee

**Added, at the user's request** ("Do the same for region 4's bees. All the bees should
have this model."), from one reference photo:
- New `PET_IMAGE_PATHS.bee` in `entities.js`: `idle` and `walk` (its only movement
  animation) both point at `assets/pets/bee/bee.png` — same single-static-image approach
  as every pet so far this batch.
- Automatically covers every bee, not just the starter: the bee sprite branches on
  `this.type === 'bee'` in `Pet.draw()`, not on individual bee instances, so both the free
  starter bee and every purchased worker bee pick up this same art with zero additional
  wiring — exactly what "all the bees should have this model" asks for.
- Unlike every reference photo so far (dog, both elephants, squirrel, chicken, bird), this
  one already faced right, so no mirroring was needed — checked explicitly before
  wiring it in, given entry 31's earlier miss.
- `ui.js`'s Codex mini-portrait for the bee previously drew the tiny in-world idle sprite
  scaled up; brought it up to the same real-portrait treatment as every other pet.
- Verified via the real-Chromium Playwright harness: `idle`/`walk`, both facings, and the
  portrait all load and draw with zero errors; a rendered screenshot confirms the bee
  faces right at `facing: 1` and left at `facing: -1`, with its translucent wings intact
  at both.

---

### 2026-09-27 (33) — Squirrel, chicken, bird (Region 3): real art, single static image

**Added, at the user's request** ("Let's implement region 3's pets. See the reference
images for the chicken, squirrel and sparrow."), from three reference photos:
- New `PET_IMAGE_PATHS.squirrel` (`idle`/`scamper`), `.chicken` (`idle`/`walk`/`hop`), and
  `.bird` (`idle`/`fly`) in `entities.js` — same single-static-image approach as every
  pet done so far this batch (dog, cat, elephant/elephantBow): one file per pet covers
  every animation name its `Pet.draw()` branch asks for.
- All three source photos faced left, same as the dog and elephants before them; all
  three (plus their portraits) were mirrored up front to face right, matching this game's
  facing convention, before ever being wired in — no repeat of entry 31's mistake.
- Chose in-game heights by relative size rather than a fixed number: squirrel and chicken
  34px tall, bird 28px (smallest of the three, consistent with it being the smallest pet
  in the game already).
- `ui.js`'s Codex mini-portrait renderer for squirrel/chicken/bird previously just drew
  each one's tiny in-world idle sprite scaled up. Brought all three up to the same bigger
  real-portrait treatment as the dog/cat/elephants (falling back to the old scaled-up
  sprite only if the portrait image hasn't loaded yet).
- Bumped `PET_ASSET_VERSION` 'v8' → 'v9'.
- Verified via the real-Chromium Playwright harness: every animation name for all three
  pets, both facings, and all three portraits load and draw with zero errors (alongside
  every earlier pet's art, confirming nothing else regressed); a rendered screenshot
  confirms all three face right at `facing: 1` and left at `facing: -1`.

---

### 2026-09-27 (32) — Elephants (Region 2): real art, single static image, both variants

**Added, at the user's request** ("Let's do the same for region 2's elephants now.
Change their sprite images."), from two reference photos (plain elephant, and the same
model with a white bow for the Bow Elephant / Miss Glider variant):
- New `PET_IMAGE_PATHS.elephant` and `.elephantBow` in `entities.js`: `idle`, `walk`, and
  `jump` all point at one file per variant (`elephant.png` / `elephantBow.png`) — same
  single-static-image approach as the dog and cat (entries 29–30), applied here from the
  start. One pose covers standing still, ordinary wandering, AND the Lv20 "catch me" tag
  minigame's hop.
- Learned from entry 31's mistake before it could repeat: both source photos also faced
  left, so both were mirrored up front (along with their portraits) to match this game's
  facing convention, rather than shipping backwards-facing elephants and needing a
  follow-up fix.
- Skipped the "strip large trapped white blobs" cleanup step from the dog/cat cutout
  pipeline for these two images — checked first, and unlike the dog (background bleed
  between the legs), the elephant's stance doesn't create any enclosed background
  pockets, and blindly applying that step would have eaten the bow elephant's white bow
  (a large, legitimate white shape) as if it were background bleed.
- `ui.js`'s Codex mini-portrait renderer for elephants previously just drew the tiny
  in-world idle sprite scaled up. Brought both elephant variants up to the same bigger
  real-portrait treatment the dog and cat already have (falling back to the old scaled-up
  sprite only if the portrait image hasn't loaded yet).
- Verified via the real-Chromium Playwright harness: `idle`/`walk`/`jump` for both
  `elephant` and `elephantBow`, both facings, and both portraits all load and draw with
  zero errors; a rendered screenshot confirms both variants face right at `facing: 1` and
  left at `facing: -1`, and that the bow survives the cutout intact.

---

### 2026-09-27 (31) — Dog: fixed inverted movement direction

**Fixed:**
- **The dog appeared to walk backwards** — moving right while its sprite still faced
  left, and vice versa. Root cause: `drawPetSprite()`'s facing convention (unchanged,
  correct, and shared by every other pet) is that a pet's base art must face RIGHT,
  since it only mirrors the image (`ctx.scale(-1, 1)`) when `facing < 0` and draws it
  as-is otherwise — see `this.facing = dx > 0 ? 1 : -1` in `Pet.trackSpriteMotion()`
  wiring `facing` directly to real movement direction. `dog.png` (entry 29) was cut from
  a reference photo where the dog happened to face left, so "facing right" was drawing
  it unflipped-but-backwards and "facing left" was flipping it into actually facing
  right — the exact inverse of correct. Fixed by mirroring `dog.png` itself (a plain
  horizontal flip, no game logic touched, since changing the flip logic in
  `drawPetSprite()` would have broken every other pet's already-correct art instead).
  `portrait.png` untouched (a portrait has no movement direction). Bumped
  `PET_ASSET_VERSION` 'v6' → 'v7'.
- Verified with a real-Chromium Playwright screenshot comparing `facing: 1` and
  `facing: -1` side by side — dog now faces right when `facing` is 1 (unflipped) and
  left when `facing` is -1 (mirrored), matching every other pet's convention.

---

### 2026-09-27 (30) — Cat: real art, single static image (same approach as the dog)

**Added, at the user's request** ("Let's do the same for the cat in region 1. See the
image to use."):
- The cat now has real art instead of the hand-drawn letter-grid fallback, using the same
  single-static-image approach as the dog (entry 29) from the start — no animated sheet
  attempt first, given how that went for the dog.
- New `PET_IMAGE_PATHS.cat` in `entities.js`: `walk` and `sleep` both point at
  `assets/pets/cat/cat.png`, plus a `portrait` entry for `assets/pets/cat/portrait.png`.
  Same cutout pipeline as the dog's static image (border-flood-fill background removal +
  large-blob white-background stripping, tuned to clear the trapped background between
  legs/tail without eating the eye highlights), downscaled to 40px tall with Lanczos
  resampling.
- `ui.js`'s Codex mini-portrait renderer previously drew the cat's *tiny in-world walk
  sprite* scaled up for its Codex entry (`drawPetSprite(mctx, 'cat', 'walk', 1, ...)`),
  unlike the dog which already had a dedicated bigger portrait treatment. Brought the cat
  up to the same treatment: draws the new real portrait image scaled to fit the 70x70
  Codex box, falling back to the old scaled-up sprite only if the image hasn't loaded yet.
- No changes needed to the cat's flip-by-`facing` movement or its Schrodinger's-box
  upside-down flip (`ctx.rotate(Math.PI)` in `Pet.draw()`'s cat branch) — both already
  operate on whatever image `drawPetSprite()` is given, real or hand-drawn.
- Verified via the real-Chromium Playwright harness: both `walk` and `sleep`, both
  facings, and the portrait all load and draw with zero errors, alongside a re-check that
  the dog's art from entries 27–29 is unaffected.

---

### 2026-09-26 (29) — Dog: dropped multi-frame animation entirely, now a single static image

**Changed, at the user's explicit request** ("let's go ahead and try to implement just
the dog with this fixed PNG image"), after entry 28's fix still left the animated sheet
approach feeling fragile:
- The dog's sit/walk/dig sprites are no longer separate multi-frame arrays. All three now
  point at one file, `assets/pets/dog/dog.png`, cut out from a new single reference
  image the user provided (clean cutout: border-flood-fill background removal +
  large-connected-component white-blob stripping to clear the trapped background between
  the legs, without eating the eye highlights — tuned min-blob-size up from the sheet
  pipeline's value since this source image is much higher-resolution). Downscaled to
  46px tall with Lanczos resampling (smoother than the pixel-art-style nearest-neighbor
  resize used for the old sprite-sheet crops, which suits this image's painted/shaded
  style better).
- `PET_IMAGE_PATHS.dog.sit` / `.walk` / `.dig` are each now a single-element array. No
  other code changed: `getPetImage()` already re-derives `index % paths.length`, so the
  existing `Math.floor(...) % 6` / `% 4` frame-selection math in `Pet.draw()`'s dog branch
  harmlessly always resolves to index 0 now rather than needing to be ripped out — and
  the existing horizontal-flip-by-`facing` logic in `drawPetSprite()` still does all the
  work of making the dog look correct walking left vs. right. The dig dirt-particle burst
  effect is a separate overlay unrelated to which sprite image is drawn, so digging still
  visibly reads as digging.
- `portrait.png` is a separate, higher-res (160px tall) export of the same source image,
  for the Codex/detail view.
- Deleted: `sit_0.png`...`sit_3.png`, `walk_0.png`...`walk_5.png`, `dig_0.png`...`dig_5.png`
  (the entire 5th-sheet frame set from entries 27–28) — nothing references them anymore.
- Bumped `PET_ASSET_VERSION` 'v5' → 'v6'.
- Verified via the real-Chromium Playwright harness: both facings draw without error for
  all three animation names across a range of frame indices, and every index correctly
  resolves to the same 45×46 image.

---

### 2026-09-26 (28) — Dog: fixed a size-jitter bug in the 5th sheet's art ("isn't the same dog")

**Fixed:**
- **The 5th-sheet dog art (entry 27, below) had every frame of each animation independently forced to the same fixed pixel height during resizing** (e.g. every idle frame → exactly 48px tall, every dig frame → exactly 40px tall), regardless of that frame's actual cropped artwork height. Reported by the user from a screen recording of the live site: "it isn't transitioning smoothly... some of the images are not the same size and makes it appear as if it isn't the same dog." Confirmed by inspecting the pre-resize crop heights: idle frames ranged 212–249px (the "head down/curled" pose is legitimately ~15% shorter than the alert poses) and dig frames ranged 204–244px (growing as the hole gets progressively deeper/wider — by design). Forcing all of them to one identical height inverted this: the naturally-shorter curled idle pose got scaled up *more* than the taller poses, and the dig hole's intended growth was flattened away — both read as the dog's size flickering between frames.
- **Fix:** each animation (sit/walk/dig) now computes ONE scale factor — target height ÷ the average of that animation's own frames' natural pre-resize heights — and applies it uniformly to every frame in that animation, instead of resizing each frame independently to a fixed height. This keeps real, intended pose-driven size differences (curled idle frame stays a bit smaller; the dig hole/dog silhouette grows across the 6 frames) while removing the frame-to-frame jitter. Regenerated all 16 dog PNGs (sit_0–3, walk_0–5, dig_0–5) and portrait.png this way, re-checked bottom-anchored ground-line alignment on all three animations (still flush, no hover), and re-ran the real-Chromium Playwright load/draw test (0 errors, no fallback-after-successful-load, correct frame counts) against the corrected files. Bumped `PET_ASSET_VERSION` 'v4' → 'v5' so the new bytes aren't served from a stale cache under the unchanged filenames.
- **Lesson for future sheets:** when resizing frames of an animation to a target in-game height, derive one scale factor per animation (from the average/representative raw height) and apply it to every frame uniformly — never resize each frame independently to an identical fixed height, since real poses in a good sheet aren't all the same raw size on purpose.

---

### 2026-09-26 (27) — Dog: full art replacement (5th sheet) — first one to pass the motion check on walk, idle, AND dig

**User asked to redo walk/idle/dig entirely from a new sheet, explicitly removing all old dog art rather than layering on another patch.** This 5th reference sheet is a different model than every previous one (plain gray/black collar + square tag, vs. the earlier blue collar + round tag), and — unlike every attempt in (24)/(25)/(26) — it passes the same direct-visual-motion check on all three animations:

- **Walk (6 frames):** zoomed into just the leg region across all 6 frames — legs are genuinely at a different point in the stride in every one (previous 4- and 6-frame attempts all had the legs frozen in an identical position despite sometimes-convincing-looking pixel-diff percentages).
- **Idle (4 frames):** genuine pose variety — open-mouth/panting, eyes-closed, head-down/curled, alert — not a wag specifically, but real per-frame motion, and framed so it's actually visible (previous idle attempts were either near-duplicate poses or front-facing in a way that hid the tail entirely).
- **Dig (6 frames):** the hole visibly deepens and widens across the sequence with the paw in a different position each frame — a clear improvement even over the working 4-frame dig set from (25).

**Extraction pipeline note:** this dog's collar/tag is genuinely gray (unlike the earlier blue-collar dog, whose design had *no* gray in its palette at all). The gray-motion-blur-mark stripper built in (24)/(25) for that earlier dog was blindly reused at first and ate holes straight through this dog's collar band, since it treats any near-gray pixel as a stray artifact. Caught it by test-compositing against a colored background (same technique that caught the enclosed-background-blob bug in (25)) before shipping, and fixed it by dropping that stripping pass for this sheet entirely — it was never confirmed necessary here in the first place, only carried over by habit from the previous model. Lesson: a cleanup step built to fix one sheet's specific defect shouldn't be applied unconditionally to a different sheet with a different palette.

**`entities.js`:** replaced `PET_IMAGE_PATHS.dog.sit` (2→4 frames), `.walk` (2→6 frames), and `.dig` (4→6 frames) entirely; updated `Pet.draw()`'s dog-branch modulos to `%4`/`%6`/`%6` respectively; bumped `PET_ASSET_VERSION` to `'v4'` (see (26) for why this matters — new content under reused filenames needs the cache-buster bumped every time); rewrote the `PET_IMAGE_PATHS.dog` and top-of-file comments to explain the full replacement and flag the new collar/tag style so a future pass doesn't mistake it for a mismatch bug.

**`assets/pets/dog/`:** every file replaced — `sit_0..3.png`, `walk_0..5.png`, `dig_0..5.png`. No leftover files from the previous batch to clean up (the old set topped out at `sit_1`/`walk_1`/`dig_3`, so the new, larger set overwrote all of them). **`portrait.png` also replaced** — this sheet has no dedicated portrait pose, so it's an upscaled copy of the new `sit_0` frame, kept on the same model as everything else rather than reusing the old (mismatched-collar) portrait. `README.txt` rewritten to describe the full swap and flag the different collar style for anyone comparing old screenshots.

**Verification:** background removal + trim (zero bottom margin, per the standing hover-bug fix) and cropping re-checked against a colored test background for all 16 frames; ground-line composite confirmed no hover on any of the three animations after resizing to their in-game heights (48px idle, 40px walk/dig); real-Chromium test loading the actual shipped files, driving all 17 image entries (6 walk + 4 sit + 6 dig + portrait) over 200 animation frames with zero fallback-after-success, plus an explicit over-range test calling `drawPetSprite` at indices 0-7 against arrays of length 4/6 to confirm the wrap-safety fix from (23) still holds for these new, larger arrays. **Not tested:** an actual browser/Playwright run of the *deployed* site (only the local files were tested) — worth a quick look once these replace the current ones in the user's repo, ideally after a hard refresh given the caching history in (26).

---

### 2026-09-26 (26) — Dog: fixed a real "flickers between old and new art" bug (asset caching), tested a 4th sheet (still static)

**User report: "the dog's model is flickering between the old model and the new model."** Took this seriously as a possible real code bug rather than assuming it was another static-frame sheet issue, and tested it directly rather than guessing: loaded the actual shipped `entities.js` + `assets/pets/dog/` files in a real headless Chromium (Playwright) and drove `getPetImage()` for every dog animation (walk/sit/dig/portrait) across 300 animation frames (~5 seconds), checking whether any of them ever returned `null` (triggering the old hand-drawn fallback) *after* having already loaded successfully once. Result: none did — once a real image finishes loading, this code never falls back again. So the flicker isn't in `drawPetSprite()`/`getPetImage()`'s loading logic.

**Most likely real cause: browser/CDN image caching.** `sit_0.png`, `walk_0.png`, and friends have had their *contents* replaced multiple times today (pilot → 6/4-frame batch → 2/2 revert → dig added) while keeping the exact same filenames. Browsers and GitHub Pages' CDN cache image files by URL, so after a re-deploy, different visitors (or the same visitor on different loads) can end up with a mix of freshly-fetched and still-cached-from-before bytes for the same filename — which looks exactly like flickering between old and new art across page loads/visits, without there being anything wrong in the animation code itself.

**Fix: cache-busting.** Added `PET_ASSET_VERSION` (currently `'v3'`) in `entities.js`, appended as `?v=v3` on every dog asset path in `PET_IMAGE_PATHS.dog`. This doesn't change which file is requested (GitHub Pages ignores the query string and serves the same PNG), but it changes the *URL*, which forces browsers/CDNs to treat it as a new resource and fetch fresh bytes instead of reusing a stale cached copy. Going forward: **any time an existing dog PNG's content changes without renaming the file, bump `PET_ASSET_VERSION`** (e.g. `'v3'` → `'v4'`) so every visitor is guaranteed to get the new version immediately rather than whatever their browser happened to cache before.

**Also tried a 4th reference sheet** (4-frame WALK CYCLE, 4-frame IDLE, 4-frame DIGGING CYCLE) the user sent alongside this report, in case newer/fewer frames would finally show real motion. Same result as (24) and (25): zoomed directly into the leg region across all 4 walk frames — frozen in the same position again, no visible stride change. The 4-frame IDLE is the same front-facing framing as (25)'s idle sheet, so even a genuine wag wouldn't be visible in it (tail hidden behind the body). **Walk and sit are unchanged from (24) — still the proven 2-frame pair.** The new sheet's digging cycle looks comparable in quality to the one already shipped in (25) (paw motion + growing dirt pile, genuinely animated) but wasn't swapped in since there's no indication anything is wrong with the current one — the user's report was specifically that digging *is* correctly showing the new model, just walk/idle look wrong.

**Verification:** `node --check` on `entities.js`; real-Chromium test (described above) confirming all 9 dog image entries (walk×2, sit×2, dig×4, portrait×1) resolve their versioned URLs correctly against the actual files on disk and load successfully with zero post-load fallback across 300 frames.

**Next step for the user:** after deploying this, a hard refresh (or a private/incognito window) on the live site should confirm the flicker is gone. If it somehow persists after that, it would point away from caching and back toward something environment-specific worth screen-recording to pin down.

---

### 2026-09-26 (25) — Dog: a THIRD sheet's walk/idle frames also turned out static; added a real 4-frame digging cycle instead

**User tried a fresh reference sheet after (24), with a new 6-frame WALK CYCLE, 4-frame IDLE, and (new) a 4-frame DIGGING CYCLE.** Same diagnostic approach as (24): pixel-diffed consecutive frames, then — importantly — zoomed directly into the leg region rather than trusting the diff percentage alone. That mattered this time: the raw percentages looked *convincing* (20-34% between walk frames, higher than some of the numbers in (24)), but a side-by-side crop of just the legs showed every one of the 6 walk frames has the legs in the exact same position — the diff was coming from JPEG compression noise and shading, not motion. Confirms the lesson from (24): a pixel-diff percentage on its own isn't a reliable animation test, especially on a JPEG source; only a direct visual check of the part that's supposed to move is. The 4-frame IDLE row has the same issue, and additionally is a front-facing pose, so even if the poses did differ, the tail (what actually wags) isn't visible from that angle at all. **Walk and sit stay on the (24) revert — 2 frames each, unchanged.**

**The new DIGGING CYCLE panel, however, is genuinely animated** — paw position visibly changes frame to frame (reaching down → digging → flicking dirt), and the dirt pile grows across the sequence. Built a 4-frame real-image `dig` animation from it, replacing the old hand-drawn "scratching" pose (which never had matching reference art). Ran into a new artifact type while cropping: an enclosed light-gray/white smudge under the dog's belly in every frame, sitting in the gap between the front and back legs — invisible against a white canvas (which is why it wasn't obvious at first), but showed up clearly once test-composited against a colored background. Root cause: this gap is *fully enclosed* by the dog's own outline, so the plain border-flood-fill background remover (used for every asset so far) can never reach it — flood fill only clears background pixels connected to the image's outer edge. Fixed with a second, independent pass: label all connected clusters of near-white opaque pixels anywhere in the image (not just ones touching the border), and only clear the *large* clusters (the enclosed smudge, at ~1000+ px) — small clusters (5-15px, real eye-highlight dots) are left alone so they don't get wiped out along with it. This is a more general fix than the WAG panel's gray-motion-dash fix in (24), since it catches enclosed background bleed regardless of which body part encloses it, not just tail-area streaks.

**`entities.js`:** added `PET_IMAGE_PATHS.dog.dig` (4 entries), changed `Pet.draw()`'s dig frame index from `% 2` to `% 4`, updated the top-of-file comment and the `PET_IMAGE_PATHS.dog` comment to cover dig and to flag the pixel-diff-percentage-alone pitfall for future reference. The in-game dirt-particle burst (`Pet.digParticles`, a physics overlay independent of which sprite frame is drawn) needed **no changes** — confirmed it's fully decoupled from the base sprite, so it fires exactly as before regardless of which image is showing underneath it.

**`assets/pets/dog/`:** added `dig_0.png` through `dig_3.png` (40px-tall, matching the walk sprite's sizing convention, flush to the feet per the established hover-bug fix). `sit_0/1.png`, `walk_0/1.png`, `portrait.png` unchanged from (24). `README.txt` updated to list the new files and explain both the walk/idle re-rejection and the new enclosed-background-blob fix.

**Verification:** re-ran the pixel-level gray/white artifact scan on all 4 dig source crops post-cleanup (small single-digit-per-cluster residuals only, consistent with normal edge anti-aliasing, not a leftover blob); resized frames re-composited against a shared ground line to confirm no hover bug; re-ran the Node `vm`-context tests, extended to cover `PET_IMAGE_PATHS.dog.dig`, `getPetImage`/`getPetSprite` wrapping through indices 0-7 against the real 4-frame array and letter-grid fallback, and `drawPetSprite` for all 4 dig frames in both facings — all passing. **Not tested:** a real browser/Playwright run.

**Reiterating the guidance from (24), since a third attempt hit the same wall:** more frames only help when each one is a visibly different pose — check by eye, not just by a diff percentage, since JPEG noise can make static frames look deceptively "different" in the numbers. For a walk cycle: legs at clearly different points in the stride. For a wag: clearly different tail angles, and the tail needs to be visible in the framing at all (a front-facing idle pose can't show a tail wag no matter how many frames it has).

---

### 2026-09-26 (24) — Dog: reverted the 6/4-frame batch back to 2/2 — the extra frames were near-duplicate poses, not real motion

**User report: "the walk motion is not animated" and "the idle wag feels like two separate frames."** Both turned out to be correct, and neither is a bug in the game's code — it's a source-art issue in the second reference sheet used for the 2026-09-25 (23) batch. Diagnosed before touching anything: pixel-diffed every consecutive frame pair in that sheet's 6-frame WALK CYCLE and 4-frame IDLE rows (percentage of pixels that actually change between frames, at both raw sheet resolution and the final in-game size), and directly compared cropped leg/tail regions at high zoom. Result: the 6 walk frames' leg positions are frozen or near-identical across all six (16-28% diff, and visually the legs simply don't move), and the 4 idle frames are cosmetically the same pose (subtle mouth/tongue difference only, not a wag). Ruled out the resize step as the cause by re-testing with LANCZOS/NEAREST/BOX filters side by side — no material difference, confirming the flatness is baked into the source sheet, not lost in downscaling. For comparison, the *original* sheet's own 2-frame WALK CYCLE and 2-frame WAG panels — the ones used before 2026-09-25 (23) — measure 35% and 40.6% diff respectively: genuinely large, deliberate per-frame motion.

**Fix: reverted to 2 walk frames + 2 sit(wag) frames**, re-extracted directly from the original sheet's WALK CYCLE and WAG panels (not simply restoring the very first pilot's files, since those predate the bottom-margin/hover fix and this WAG panel hadn't been used before). New wrinkle found while re-cropping: the WAG panel's own tail-motion linework includes light-gray "motion blur" dashes near the tail that aren't pure white, so the white-background flood-fill didn't catch them, leaving stray specks. Fixed with a color-based cleanup pass instead of the connected-component approach tried first (which missed a mark touching the tail's own silhouette): this dog's declared reference palette has no gray in it at all, so any near-grayscale pixel left after background removal is safe to treat as an artifact and strip. Re-verified afterward with a stricter check (excluding near-black outline and near-white fur pixels, which can look "gray-ish" under a loose threshold) — only single-digit stray pixels remained per frame, consistent with normal anti-aliasing, not a leftover dash.

**`entities.js`:** `PET_IMAGE_PATHS.dog.sit`/`.walk` back to 2-entry arrays; `Pet.draw()`'s dog branch walk/sit indices back to `% 2`/`% 2` (from `% 6`/`% 4`); updated the top-of-file animation comment and the `PET_IMAGE_PATHS` comments to explain why, so a future pass doesn't reintroduce the same regression by assuming "more frames = smoother" without checking the source art first.

**`assets/pets/dog/`:** removed `sit_2.png`, `sit_3.png`, `walk_2.png`-`walk_5.png`; replaced `sit_0/1.png` and `walk_0/1.png` with the newly re-extracted, hover-bug-free, motion-mark-cleaned versions (48px-tall sit/wag pair, 40px-tall walk pair, matching the established sizing convention). `portrait.png` unchanged. `README.txt` updated to describe the 2/2 file list.

**Verification:** pixel-level gray-artifact scan on all 4 new source crops (raised to 0 false-positive stray marks after excluding outline/fur tones); resized frames re-composited against a shared ground line to confirm the earlier hover-bug fix (0 bottom margin) still holds at the final resize. Re-ran the Node `vm`-context tests confirming `getPetImage`/`getPetSprite`/`drawPetSprite` behave correctly with the reverted 2-entry arrays and `%2` modulo, and that the letter-grid fallback still wraps safely. **Not tested:** a real browser/Playwright run — worth a quick look once these PNGs replace the current ones in the user's repo.

**Guidance for a future sheet, if the user wants a genuinely smoother multi-frame cycle later:** each extra frame needs to show a visibly different pose, not just a redraw of the same one — for a walk cycle, each frame's legs should be at a different point in the stride (front-extended, midpoint/passing, back-extended, etc.); for a wag, each frame needs a clearly different tail angle, ideally spanning from one extreme swing to the other with a frame or two in between. More frames only smooth things out when there's real motion to interpolate between; frames that are cosmetically the same pose just add cost without helping.

---

### 2026-09-25 (23) — Dog: 6-frame walk + 4-frame idle from a new sheet, and fixed the pilot's "hovering" bug

**The pilot worked — this replaces its first (2-frame/2-frame) sit and walk images with fuller cycles from a second reference sheet the user sent, for smoother animation, and fixes a real bug the user spotted:** the pilot's dog looked like it was hovering just above the ground.

**Root cause, confirmed before fixing anything:** the crop/trim step that turned each reference-sheet pose into a game-ready PNG (see 2026-09-25 (22)) added a uniform 4px margin on *every* side of the trimmed bounding box, bottom included. `drawPetSprite()` anchors a sprite by its own bottom edge, so those few px of transparent padding *under* the dog's feet became a visible gap between the feet and the ground shadow — a hover, exactly as described. Checked directly: the old `sit_0.png`'s opaque content stopped 4px short of the image's own bottom edge. Fixed by changing the crop/trim helper to take separate margins per side, with the bottom margin now 0 — every new sprite's last opaque row is its last row, period. Verified by compositing all 10 new frames against a single ground line: every one touches it with no gap.

**New crop batch, same reference-sheet-to-game-asset pipeline as the pilot, one new wrinkle worth recording:** the first couple of frames cropped from each row (leftmost/rightmost) came out with a stray 1px-tall column of gray pixels running the full image height — not caught by the white-background flood-fill because it wasn't white. Traced to the reference sheet's own thin outer grid-line, included because those particular crop boxes happened to land right at the sheet's border. Fixed by insetting every raw crop by 5px on all sides before background removal, which cheaply guarantees no sheet-border contamination regardless of exactly where a given frame sits in the sheet, rather than special-casing the two affected frames.

**`entities.js`: `PET_IMAGE_PATHS.dog.walk` grew from 2 to 6 entries, `.sit` from 2 to 4.** More importantly, this surfaced a real latent bug in the frame-wrapping design from the pilot: `Pet.draw()`'s dog branch computes the walk index as `... % 4` and sit as `... % 2`, both hardcoded to the *old* real-image counts. Bumped both to `% 6` and `% 4` to actually use every new frame — but that alone would've made the letter-grid *fallback* (still only 4 walk / 2 sit frames) crash the instant it was actually needed (assets not yet deployed, mid-load, a 404), since `PET_SPRITES.dog.walk[5]` or `.sit[3]` is `undefined` and `rows[0].length` on `undefined` throws. Fixed properly rather than papering over it: `getPetSprite()` now wraps the requested index against *its own* array's length (`index % frames.length`) instead of trusting the caller's range — so the fallback safely cycles its shorter frame set no matter what index a caller (present or future) asks for. This is a general fix, not dog-specific, so it protects every future pet that ends up in the same fewer-real-frames-than-letter-grid-once-had position.

**Verification:** `node --check` on `entities.js`. Re-ran both Node `vm`-context fallback tests from the pilot: an unloaded-`Image` stub run driving `drawPetSprite` through every index 0-5 (walk) and 0-3 (sit) — confirming the new `getPetSprite` wrap prevents the out-of-range crash the new modulo would otherwise cause against the still-shorter letter-grid arrays — and confirmed no throw. Visually verified all 10 new cropped/cleaned/resized frames individually and composited against a shared ground line (screenshot-style check, not just a background-color composite this time, specifically to confirm the hover fix). **Not tested:** an actual browser/Playwright run, or the real deploy — as before, worth confirming in the user's actual repo once the new PNGs replace the old ones in `assets/pets/dog/`.

---

### 2026-09-25 (22) — New art pipeline: real cropped reference images, dog converted as the pilot (assets/ folder, not embedded)

**New architecture, in addition to the existing letter-grid pixel art — not a replacement for it.** Following a discussion with the user about getting sprites to look "exactly like" their reference sheets rather than hand-drawn approximations, and a follow-up about avoiding the size/caching cost of embedding images as base64 in the JS files: pet art can now optionally come from real PNG files living in an `assets/pets/<type>/` folder alongside `index.html`, instead of always being painted from a `PET_SPRITES` letter-grid. The dog is the pilot for this — first full conversion, to prove out the pipeline before doing the rest of the roster.

**How a reference sheet becomes a game-ready sprite:** crop the individual pose out of the sheet, flood-fill the white background to real transparency from every border pixel inward (verified clean — no white halo at the cut edges), auto-trim to the opaque bounding box with a small margin, then downscale once with a high-quality filter to the target in-game size. This is a one-time offline process (this session, done in the sandbox with PIL) — the output is a handful of small transparent PNGs, not something computed at runtime.

**`entities.js`: new `PET_IMAGE_PATHS` registry + `getPetImage()`, and `drawPetSprite()` now checks it first.** `PET_IMAGE_PATHS[type][anim]` is an array of relative paths (e.g. `assets/pets/dog/walk_0.png`); `getPetImage()` lazily creates an `Image` for each path (cached by path), and returns it only once `img.complete && img.naturalWidth > 0` — otherwise `null`. `drawPetSprite()` is now `getPetImage(...) || getPetSprite(...)`: if a real image is registered and loaded, it's used; otherwise this is exactly the old letter-grid draw, unchanged. This means: (1) a pet/animation with no entry in `PET_IMAGE_PATHS` behaves identically to before, (2) a registered image that hasn't finished loading yet (or 404s because the user hasn't deployed the `assets/` folder yet) falls back to the letter-grid art with no error and no blank pet, and (3) a frame index past a real-image entry's own (usually shorter) array length wraps via `% length` — so dog's `walk`, called with a 4-frame-cycle index by `Pet.draw()`, naturally cycles the 2 real images A-B-A-B without that calling code needing to change.

**Dog specifically:** `sit` and `walk` now point at real images (`sit_0/1.png`, `walk_0/1.png`, cropped from the user's WAG and WALK CYCLE panels); the letter-grid `PET_SPRITES.dog.sit`/`.walk` data is kept as-is, now serving purely as the fallback. `dig` has no matching pose on the reference sheet, so it's untouched, still letter-grid-only — confirmed this falls back correctly (`getPetImage('dog','dig',0)` returns `null`, `drawPetSprite` uses the old art) rather than silently breaking. The Codex/detail-screen portrait (`ui.js`, `renderMiniPet()`) now uses a separate, larger `portrait.png` (from the sheet's big IDLE panel) instead of the in-world sit sprite — drawn by hand-fitting it into the 70×70 canvas (`Math.min` scale-to-fit, bottom-aligned) since it doesn't follow the 36px in-world sprite box convention, with the same loaded-image-or-fallback safety check.

**Delivered as files to place in the repo, not embedded in the JS.** As discussed with the user: real files avoid the ~33% size inflation of base64-encoding, and — the bigger win — let the browser cache each image independently, so an unrelated future edit to `entities.js` (gameplay logic, another pet's sprite, anything) no longer forces a re-download of art that hasn't changed. Shipped `assets/pets/dog/{sit_0,sit_1,walk_0,walk_1,portrait}.png` (5-6 KB each for the in-world sprites, 30 KB for the portrait) plus a short README in that folder covering exactly where it needs to sit in the repo (root level, next to `index.html`) and confirming the no-assets-yet fallback behavior.

**Verification:** `node --check` on `entities.js` and `ui.js`. Loaded all 5 non-main JS files together in a Node `vm` context twice — once with a stub `Image` that never completes (simulating assets not yet deployed / still loading) confirming `drawPetSprite` falls back to the letter-grid art with no throw for `sit`, `walk`, and `dig`; once with a stub `Image` that completes immediately, confirming `getPetImage('dog','walk',2)` correctly wraps to the same path as index 0 (the A-B-A-B cycling). Visually verified every cropped/cleaned sprite (composited on a colored background to catch any white-halo edges) and the final resized set together at actual in-game scale. **Not tested:** an actual browser/Playwright run, and — this one matters more than usual given the new `assets/` dependency — confirming the images actually load correctly once the user deploys the folder to their real GitHub Pages repo.

**Next:** pending the user's confirmation that the dog pilot looks right in their actual browser/repo, the same crop → clean → resize → register pipeline extends to the rest of the roster, provided a reference sheet exists for each one already in this conversation (or a new one, for any pet that needs it).

---

### 2026-09-25 (21) — Sparrow redesign: cleaner idle (3/4-view, single eye) + fixed fly cycle, from a new reference sheet

**Reworked `PET_SPRITES.bird` from scratch, per the user's feedback that the previous pixel-art version looked "packed" and worse than the old raw-shape placeholder.** The user attached a new, higher-quality reference sheet (IDLE / JUMP / FLAP / FLY CYCLE, richer 4-tone palette: black, dark gray, light gray, plus gold beak and brown legs) and asked for the idle redone cleaner and the fly cycle rebuilt from it, jump/flap ignored again (same scope as last time).

**`idle` is a different pose now, not just a recolor.** The old version was front-facing with two symmetric eyes and a wing that either overlapped the head or (in early drafts this session) floated off to the side looking like a separate blob — several iterations were needed to get this right; overlapping ellipses without deliberate anchoring kept reading as disconnected shapes or a messy ring. Landed on: a 3/4-view pose with a single eye (matching how the reference sheet actually draws it, and sidestepping the symmetric-eye problem entirely), and a wing built to visibly overlap and emerge from the body's back (drawn on top of the body's upper silhouette rather than floating beside it) so the two read as one connected bird. Also fixed the blink frame, which previously only cleared the pupil and left stray corner pixels from the eye ellipse showing — it now blacks out the full eye bounding box.

**`fly` (4 frames) rebuilt from the new sheet's FLY CYCLE row** — wing positions: raised-high, raised-back, swept-tucked against the body, and full downstroke — same side-profile, distance-driven frame-advance as before (`_spriteStep`/`PET_STEP_PIXELS`).

**Palette:** redefined the bird's existing `K`/`J`/`X` letters in place (body black, shade gray, beak gold) to the new sheet's sampled hex values — safe since nothing but the bird ever used them — and added two new letters, `L` (light-gray highlight) and `I` (leg brown), since the new design needed a third feather tone and a beak/leg color distinction the old version didn't have. Canvas width grew from 22 to 24 columns to fit the new proportions; height stays 20, so the bottom-center anchor (`PET_SPRITE_BOTTOM`) is unaffected.

**Verification:** `node --check` on `entities.js`. Loaded `PET_SPRITES.bird` via Node's `vm` module and confirmed every frame (both idle, all four fly) is 20×24 with no unmapped palette characters, and that `PET_SPRITES.bee` (untouched this round) still checks out too. Rendered every frame from the live file's actual `PET_SPRITE_PALETTE` values — the idle pose reads as a single connected bird with a clearly separated head/eye/beak and a wing that emerges from the back rather than floating, and the fly cycle shows a clean 4-stage flap progression. **Not tested:** an actual browser/Playwright run (unavailable in this session).

**Flagged, not yet actioned:** the user also said the bee sprite doesn't look pleasing, but gave no new reference sheet or specific direction for it (unlike the bird, which got both this session and last). Left the current bee sprite as-is pending either a reference sheet or confirmation to apply the same clean-connected-silhouette approach worked out here.

---

### 2026-09-25 (20) — Fixed the "Tamers" section: index.html/ui.js had drifted apart

**Root cause found: `ui.js` and `index.html` had gone out of sync with each other.** The user's actual `index.html` (confirmed via a fresh upload) has a `characterTamersSection` — a `🎭 Tamers` heading over an empty `characterTamersList` container, meant to be filled entirely in JS with both selectable character models. The `ui.js`/`index.html` pair I'd been working from instead had an older single-preview-plus-toggle-button design (`characterModelRow` / `characterModelPreview` / `btnSwitchCharacterModel`) — elements that don't exist in the user's real page. Since every DOM lookup in that old code was through an `if (element)` guard, `getElementById()` returning `null` for the missing IDs was silently swallowed rather than throwing — so the "Tamers" heading (static HTML) rendered fine while everything meant to go under it quietly never did. This is why the character/bonuses/perks sections worked (confirmed in the previous session's testing) while this one row stayed empty — there was no crash to find.

**Fixed by replacing the dead code with logic that actually targets `characterTamersList`.** In `updateCharacterScreen()` (`ui.js`), the old model-preview block is replaced with a loop over `PLAYER_MODELS` (`entities.js`) that builds one card per model into `characterTamersList`: a 48×48 idle-pose preview (`getPlayerSprite`) plus a label ("Girl"/"Boy"), the currently-selected model's card visually marked (see CSS below). Tapping a non-selected card sets `character.model` and, immediately, `player.model` (no reload — next frame draws the other sprite set), saves, and re-renders the list so the highlight moves. The old standalone `btnSwitchCharacterModel` click-listener block (now unreachable — nothing in the real page has that ID) was removed; per-card click/touchstart handlers replace it.

**Added the CSS the cards needed** (`style.css`), since the old file had none for this: `.tamerCard` (clickable, bordered box), `.tamerCardSelected` (gold border + glow, same visual language as `.perkNodeUnlocked`), `.tamerCanvasView` (pixelated 48×48 preview), `.tamerLabel`.

**Synced my working copy of `index.html` to the user's real one** (previously stale from the original upload) so future edits don't drift again. While doing that, cross-checked every `getElementById()` call across all six JS files against the real `index.html`'s actual `id` attributes — the only mismatch found was this one; the 8 others that looked "missing" (`levelUpToast`, `whistlePicker`, etc.) are all elements built dynamically in JS with `.id = '...'`, not page-declared, which is the existing, working pattern for toasts/pickers.

**Verification:** `node --check` on `ui.js`. Loaded all 5 non-main JS files together in a Node `vm` context with a DOM stub, called `updateCharacterScreen()`, and confirmed — via a stub that actually tracks appended children (the previous session's stub discarded them) — that it now builds exactly 2 cards into `characterTamersList`, labeled "Girl" and "Boy", with "Girl" (the default `character.model`) carrying the `tamerCardSelected` class and "Boy" not. **Not tested:** an actual browser/Playwright run (unavailable in this session) — worth confirming the tap-to-switch interaction and that the save round-trips `character.model` correctly in a real browser before considering this fully closed.

---

### 2026-09-25 (19) — Region 4 Bee real pixel-art sprites (idle + walk, no jump/flap — covers every worker bee too)

**Region 4's Bee now uses real pixel-art sprites, replacing the raw canvas-shape placeholder** (a plain yellow ellipse + two strokes for stripes + two translucent wing ellipses), following the same `PET_SPRITES`/`drawPetSprite()` architecture as every other converted pet, built from the user's attached reference sprite sheet:

- **`PET_SPRITES.bee`**: `idle` (2 frames, blink — front-facing, striped abdomen, raised wing, waving arm) and `walk` (4-frame side-profile wing-flap cycle, built from the sheet's WALK CYCLE row). Per the user's instruction ("ignore the jump and flap for this one, similar to the sparrow"), the sheet's JUMP/FLAP-equivalent poses were not implemented at all — just the two animations, same scope as the bird after last session's hop removal.
- Applied the eye-symmetry lesson from the bird fix up front this time: both eyes in `idle` are identical 2×2 blocks at mirrored positions, with the highlight glint as a separate pixel above each eye rather than cutting into one of them.
- **Covers every bee, not just the starter.** `Pet.draw()` branches on `this.type === 'bee'`, and `createBee()` (`world.js`) builds every purchased worker bee with that same type — so this one sprite swap applies to the free starter bee and all purchased worker bees (the hive's `HIVE_MAX_BEES` slots) automatically, with no per-instance changes needed. Confirmed by reading `createBee()` and the Region 4 shop's bee-purchase path: neither sets anything that would make a purchased bee render differently from the starter.
- Added 3 new palette letters (`Z` body gold, `V` head/stripes near-black, `U` legs/stinger/antennae brown) — no collisions with any existing letter (the reference sheet's actual gold and near-black were close enough to the existing elephant-pink `Y` and bird-black `K` to require fresh letters rather than reuse). Reuses `w` (white, wings) and `e` (eye) exactly as-is.
- Replaced the old raw-shape drawing in `Pet.draw()`'s bee branch and the matching duplicate in `ui.js`'s `renderMiniPet()` (Codex portrait, now `idle` frame 0) with `drawPetSprite()` calls.

**Verification:** `node --check` on `entities.js` and `ui.js`. Loaded `PET_SPRITES.bee` via Node's `vm` module and confirmed both idle frames and all four walk frames are 20×22 with no unmapped palette characters. Rendered every frame from the live file's actual `PET_SPRITE_PALETTE` values and visually confirmed both eyes show clearly and symmetrically in idle, and the walk cycle reads as a small flying bee with a visible wing-flap progression across all 4 frames. **Not tested:** an actual browser/Playwright run (unavailable in this session) — worth confirming a purchased second/third worker bee in Region 4 renders identically to the starter.

---

### 2026-09-25 (18) — Bird: removed the hop animation; fixed a one-eyed-looking idle pose

**Removed `hop` from `PET_SPRITES.bird` entirely, per the user's request.** Last session's bird sprite work had reused the chicken's "periodic 2/10 bout" pattern for the reference sheet's JUMP/FLAP poses; the user asked for it gone, so `PET_SPRITES.bird` is back down to just `idle` and `fly` — the two animations actually asked for originally ("instead of a walk cycle, he should have a fly cycle"). Deleted the `hop` frame array, the `_birdHopRollAt`/`_birdHopping` bout-timer logic in `Pet.draw()`'s bird branch (now a plain walking-or-not check like the dog/squirrel), and the now-stale mentions of it in the top-of-file animation comment and last session's own inline comments.

**Bird idle looked one-eyed — fixed, both eyes now identical and symmetric.** The bug: the left eye was drawn as a 3×3 rounded ellipse with a white glint pixel punched into it, while the right eye was a plain 2×2 black square with no glint — two different shapes and sizes on a front-facing, otherwise-symmetric face, so the smaller/plainer right eye read as much fainter than the left (looking like only one eye was really there). Rebuilt both eyes as identical 2×2 black squares at mirrored positions, and moved the glint to a single highlight pixel sitting just above-left of *each* eye (outside the black square, not eating into it), so both sides are now the same size and shape. Also fixed the `idle` blink frame (frame 1), which turned out to be a no-op — it repainted the eye's already-black bottom row with the same near-black eye color, so nothing visibly changed between frames 0 and 1; it now blacks out each eye's *top* row (matching the head color) so a genuine thin closed-eye line shows on both sides. The side-profile `fly` frames were unaffected — those only ever show one eye, correctly, since it's a side view.

**Verification:** `node --check` on `entities.js`. Confirmed via Node's `vm` module that `PET_SPRITES.bird` now has exactly two keys (`idle`, `fly`) with no `hop`, and that both idle frames are still 20×22 with no unmapped palette characters. Rendered both idle frames from the live file's actual `PET_SPRITE_PALETTE` values and visually confirmed both eyes now show clearly and symmetrically, including in the blink frame. **Not tested:** an actual browser/Playwright run (unavailable in this session).

---

### 2026-09-25 (17) — Squirrel scamper tail fix; Region 3 Bird/Sparrow real pixel-art sprites + fly cycle

**Squirrel's scamper tail was reading as sitting on top of its head, now clearly behind it.** In `PET_SPRITES.squirrel.scamper` (added last session), the tail arch was positioned at columns 9-18, overlapping the head/ear at columns 15-21 in rows 0-7 — since both use the same dark-brown outline color (`F`), the overlap made the tail look fused to/sitting on the head instead of trailing behind the body. Moved the tail arch to columns 1-11 in all 4 scamper frames — well clear of the head — so it now reads as a distinct poof at the back, the way it does in `idle` (which was never affected; its tail was already positioned clear of the head). `idle` frames untouched.

**Region 3's Bird (Sparrow) now uses real pixel-art sprites, replacing the raw canvas-shape placeholder** (a static body + sine-wave idle bob, with no distinct movement animation at all), following the same `PET_SPRITES`/`drawPetSprite()` architecture as the other Region 1-3 pets, built from the user's attached reference sprite sheet:

- **`PET_SPRITES.bird`**: `idle` (2 frames, blink), `fly` (4-frame side-profile wing-flap cycle — built from the sheet's FLY CYCLE row), and `hop` (2 frames pairing the sheet's JUMP and FLAP poses, same construction as the chicken's `hop`).
- Per the user's instruction ("instead of a walk cycle, he should have a fly cycle"), `Pet.draw()`'s bird branch now plays `fly` while moving — driven by `_spriteStep`/`PET_STEP_PIXELS`, the same distance-based frame-advance every other animated pet uses — instead of the old always-on idle bob, and `idle` while standing still. The old per-frame `Math.sin()` bob is gone; the flap cycle itself now carries the motion.
- **Assumption, flagged for the user to override if unwanted:** since the reference sheet includes JUMP and FLAP poses the same way the chicken's did, and the bird otherwise had no use for them, `hop` was wired in with the identical periodic-bout mechanic as the chicken's (2/10 roll every 1.2-2s of movement, swaps in for a stretch instead of `fly`, purely cosmetic) rather than left unused. The user's instructions this time only mentioned the fly-cycle swap, not jump/flap usage — easy to remove or change the odds on if that wasn't wanted.
- Added 3 new palette letters (`K` black body, `J` dark-gray shade, `X` gold beak/legs) — no collisions with any existing letter. Reuses `w` (white) for the small eye-glint highlight and `e` (black) for the eye, both already exact matches.
- Replaced the old raw-shape drawing in `Pet.draw()`'s bird branch and the matching duplicate in `ui.js`'s `renderMiniPet()` (Codex portrait, now `idle` frame 0 like every other converted pet) with `drawPetSprite()` calls. `this.color` (`'#1c1c1c'`, set in `world.js`) is untouched on the `Pet` class but no longer read for bird, same as squirrel/chicken/dog/elephant before it. The Lv20 bird-excursion mechanic (flying off to visit another region, `excursionActive`/`excursionTimer`) is unchanged — it's a state/timer system with no rendering hook of its own, so it automatically picks up the new fly/idle sprites wherever the bird currently is.

**Verification:** `node --check` on `entities.js` and `ui.js`. Loaded `PET_SPRITES` via Node's `vm` module and confirmed every squirrel `scamper` frame is still 20×24 and every new bird frame is 20×22, with no unmapped palette characters. Rendered every frame (squirrel scamper ×4, bird idle/fly/hop) to PNG using the live `PET_SPRITE_PALETTE` hex values, and visually confirmed: the squirrel's tail now sits clearly behind it in all 4 scamper frames, and the bird reads clearly as a small black sparrow across idle/fly/hop with a visible wing-flap progression across fly's 4 frames. **Not tested:** an actual browser/Playwright run (unavailable in this session).

---

### 2026-09-25 (16) — Bow Elephant centering fix; Region 3 Squirrel & Chicken real pixel-art sprites

**Bow Elephant's bow was 2 columns off-center, now centered on the head.** The white bow (two wings + dark knot) in `PET_SPRITES.elephantBow`'s `idle` and `jump` frames was shifted right of the head's actual centerline (ear tips at columns 3-5/18-20, center ~11.5; the bow's wings sat centered at ~13.5). Shifted the bow characters left by 2 columns in all 4 affected frames (idle × 2, jump × 2) so its center now lines up with the head's. `walk` frames were unaffected (built separately last session, already close to centered on that side-profile pose) — left as-is.

**Region 3's Squirrel and Chicken now use real pixel-art sprites, replacing the original raw canvas-shape placeholders**, following the same `PET_SPRITES`/`drawPetSprite()` architecture as the dog/cat/elephant, built from the user's two attached reference sprite sheets:

- **Squirrel** (`PET_SPRITES.squirrel`): `idle` (2 frames — sitting upright holding an acorn, ear-twitch on frame 1) and `scamper` (4-frame leaping side-profile cycle, legs alternating). Per the user's guidance, scamper is the *only* movement animation — no separate walk cycle — swapped in by `Pet.draw()` whenever `trackSpriteMotion()` reports movement; idle otherwise. The reference sheet's other sections (walk cycle, Nut Bash / Happy Dance / Peek-a-boo) were not implemented, matching what was asked for.
- **Chicken** (`PET_SPRITES.chicken`): `idle` (2 frames, blink), `walk` (4-frame side-profile leg cycle), and `hop` (2 frames pairing the reference sheet's JUMP and FLAP poses). Per the user's guidance, `Pet.draw()` uses `idle`/`walk` as the two main animations, but while moving, a bout timer rerolls every 1.2-2s: a 2/10 roll switches to `hop` for that stretch instead of `walk`, then re-rolls. This is purely cosmetic (no effect on movement speed, forage timing, or saved state).
- Added 11 new palette letters to `PET_SPRITE_PALETTE` (`B/F/C/N/m` for the squirrel's fur/shade/cream/acorn/nose, `W/A/O/R/P` for the chicken's white/shade/beak-feet/comb/blush), chosen to avoid colliding with any existing dog/cat/elephant letter (e.g. squirrel's dark brown couldn't reuse `D`, already dog's paw-shade; chicken's shade gray couldn't reuse `S`, already elephant's). Both new sets reuse the existing `e` (black eye) rather than adding a duplicate.
- Replaced the old raw-shape drawing in `Pet.draw()`'s squirrel/chicken branches, and the matching duplicate in `ui.js`'s `renderMiniPet()` (Codex portraits, both now `idle` frame 0 like the dog/elephant portraits) with `drawPetSprite()` calls. The old code read `pet.color`/`this.color` (`'#d35400'` squirrel, `'#ffffff'` chicken) to pick shading — that field is untouched on the `Pet` class (still used by bee/monkey/bear/etc., which haven't been converted to sprite art yet) but is no longer read for these two types, same as when dog/elephant made this switch.

**Verification:** `node --check` on `entities.js` and `ui.js`. Loaded `PET_SPRITES` via Node's `vm` module and confirmed every new squirrel frame is 20×24 and every new chicken frame is 20×22, with no unmapped palette characters. Rendered every frame (idle/scamper/walk/hop, both pets) to PNG using the actual `PET_SPRITE_PALETTE` hex values pulled from the live file, and visually confirmed: the bow now sits centered, the squirrel reads clearly in both poses with alternating legs across scamper's 4 frames, and the chicken reads clearly across idle/walk/hop with alternating legs across walk's 4 frames. **Not tested:** an actual browser/Playwright run (unavailable in this session).

---

### 2026-09-24 (15) — Region 2 elephants: real side-profile walk cycle from user-supplied sprite sheets

**Both Region 2 elephants now animate legs while moving, matching the dog/cat.** Since the 2026-09-22 (12) pixel-art pass, the elephants only had front-facing `idle` (sway/blink) and `jump` (hop) frame sets — ordinary movement reused `jump`, so the elephant hopped in place rather than walking, and its legs never moved. Added a new `walk` animation (4 frames) to both `PET_SPRITES.elephant` and `PET_SPRITES.elephantBow` in `entities.js`: a side-profile pose (ear/head/trunk/tail fixed, only the four legs swing between frames, same contact/passing/contact/passing structure as the dog and cat walk cycles) built from the user's attached reference sprite sheets (`HAPPY FEMALE ELEPHANT WITH BOW` / `HAPPY MALE ELEPHANT`, walk-cycle rows). `elephantBow`'s walk frames bake the white bow onto the head the same way its `idle`/`jump` frames already do.

**`Pet.draw()`'s elephant branch (entities.js) now branches three ways instead of two:** `jump` is reserved for the Lv20 "catch me" tag minigame (`playing_approach`/`playing_retreat`/`playing_chase`) so that chase still reads as an excited hop; ordinary wandering/foraging movement now plays `walk`, driven by `_spriteStep`/`PET_STEP_PIXELS` — the same distance-based frame-advance the dog and cat already use — instead of the time-based `jump` hop; standing still still plays `idle`. No changes to `drawPetSprite()`, `PET_SPRITE_PALETTE` (the walk frames reuse existing letters only), the Codex portrait (`ui.js`, still `idle` frame 0), or any non-elephant code.

**Verification:** `node --check` on `entities.js`. Loaded the file's `PET_SPRITES` object directly in Node (`vm` module) and confirmed every `elephant`/`elephantBow` frame — `idle`, the new `walk`, and `jump` — is 20 rows × 24 columns, matching the existing frames exactly. Rendered every frame to PNG (palette-letter → pixel mapping) to visually confirm the walk cycle reads as a walking elephant with alternating legs, for both the plain and bow variants. **Not tested:** an actual browser/Playwright run (unavailable in this session).

---

### 2026-09-23 (14) — Lv10 glider speed boost; hive capacity 3→5, flower cap 5→12

**Sugar gliders: new Lv10 perk.** A Lv10+ glider now speeds up every pet in whatever region it's currently dropped in by +25% (`GLIDER_SPEED_BOOST_MIN_LEVEL`/`GLIDER_SPEED_BOOST_PER_GLIDER`, `getGliderSpeedBoost()` — world.js). Unlike its existing region-specific buffs (`getGliderBuff()` — honey/fishing-speed/forage-yield, limited to Regions 4/5/8), this one works in *any* region the glider is sitting in — foraging in 1/2/3/6/7, draining stamina for its usual buff in 4/5/8, or resting at home in 9 — and stacks per qualifying glider the same way `getGliderBuff()` does. Folded into the same `_regionSpeedMult` the squirrel's and bird's boosts already use (main.js's per-frame stamping), so it's one multiplication alongside those, not a separate system. Added to the glider's Pet Detail description.

**Hive capacity 3 → 5** (so 1 free + 4 purchasable, was 1 free + 2 purchasable): new `HIVE_MAX_BEES` constant (state.js) replaces four separate hardcoded `3`s that had to already agree with each other — the buy-button's capacity lock and its alert text, the button's show/hide-on-approach toggle, and the auto-hide-on-purchase check (ui.js/world.js) — plus the Region 4 shop listing's own description text.

**Region 4 flower cap 5 → 12**, so there's enough for a now-5-bee hive to all find one — `processSpawns()`'s Region 4 branch (world.js), same refill-timer model as everywhere else, just a bigger number.

**Verification:** `node --check` on every edited file; loaded state.js+entities.js+world.js together in Node (stubbed DOM) and called `getGliderSpeedBoost()` directly against a simulated glider — confirmed it returns 1.25 for a Lv10+, active (not held, stamina > 0) glider, and correctly falls back to 1 when the glider is under Lv10, out of stamina, or held. Confirmed `HIVE_MAX_BEES` reads as 5 everywhere. **Not tested:** an actual browser/Playwright run (unavailable in this session).

---

### 2026-09-22 (13) — Squirrel/dog/pig/chicken/bear fixes; full sparrow (bird) excursion rework; shop heading cleanup

**Squirrel speed boost (Lv20+ perk):** a proc while the region is already boosted now **refreshes** `SQUIRREL_BOOST_SECONDS` (10s) back to full instead of being silently ignored — back-to-back procs keep a region boosted longer, but the boost itself still never stacks past `SQUIRREL_BOOST_MULT` (1.5x). `startRegionSpeedBoost()` (world.js).

**Dog's dig perk:** two real bugs — the Lv25 "+2 coins" behavior the description implied never actually existed in code (dig always paid a flat 1 coin), and Lv30 only raised the chance from 10% to 15% (not a double). Both fixed: new `DOG_DIG_BONUS_COIN_LEVEL`/`DOG_DIG_BONUS_COIN_AMOUNT` (state.js) make a Lv25+ dig actually pay 2 coins (`Pet.update()`'s `'digging'` payout, entities.js); `PERK_CHANCES.dogDig`'s Lv30 tier is now 0.20 (a true double of Lv20's 0.10). The Pet Detail description (`getPetPerkDescriptions`, ui.js) is rewritten by hand (not the usual `addChance` helper) so the Lv25 coin line sits between the two chance tiers in level order, and every number in it is read from those same constants.

**Shop → Unlockables:** removed the "Region 1 starts with Dog / Region 2 starts with Elephant / Region 3 starts with Squirrel & Chicken" heading text — headings for Regions 1-3 now just read "Region N". (The pet boxes under those headings were already Cat / Bow Elephant / Bird — no data change needed there.)

**Pig:** its floating state label read `[MUD_PLAY]` (raw `state.toUpperCase()`, underscore and all) — added a proper case so it now reads `[MUD PLAY]`, matching every other bracketed label. Its mud-play perk could previously trigger anywhere in Region 6; it's now gated to actually standing in the mud patch. Added a shared `getMudPatch()`/`isInMudPatch()` (world.js) — main.js's decorative mud-pit drawing and the pig's mud-play check (entities.js) both read the *same* ellipse now, so the playable area can never drift from what's drawn.

**Chicken's chain egg:** `CHAIN_EGG_STEP` 0.05→0.10, `CHAIN_EGG_MAX` 0.50→0.60 (state.js) — chain now starts at +10% and climbs +10% per egg in a row, capping at +60%. The description text already reads these constants, so it updated automatically.

**Bear's fishing:** the wait-before-a-trip timer's level-based ranges (70-90s → 60-85s at Lv10 → 50-80s at Lv15) and the fixed 20s active-fishing duration were hardcoded inline with no description to match. Extracted into `BEAR_FISHING_ACTION_SECONDS`/`BEAR_WAIT_TIERS`/`getBearWaitRange()` (state.js), used by both `setNextFishingCooldown()` (entities.js, same numbers as before — this was a refactor, not a balance change) and a rewritten bear Pet Detail description that now states the actual wait ranges and the Lv10/Lv15 reductions.

**Floating joystick vs. other buttons — investigated, no bug found.** Read through the joystick's touch handling (input.js) and the GIVE/whistle buttons' own listeners: the joystick tracks its own touch by identifier, only ever activates on a touchstart whose target is the play area itself (`isJoystickSurface()` — a touch starting on a button never reaches it), and the joystick's on-screen container has `pointer-events: none` (style.css) so even if it visually overlaps a button while being dragged, a second finger tapping that button hit-tests straight through to the button, not the joystick. This looks like it was already specifically hardened for holding GIVE while moving. **Not verified in an actual browser** (none available in this session) — worth a quick real-device check, but nothing in the code points to a bug.

**Sparrow (bird) excursion — effects rewritten from scratch.** Previously: away from home it foraged food/water regions at a flat +20%, rolled a 10%-per-second chance to catch its own fish while visiting Region 5, and gave Region 4's bees a one-time +20% speed mutation reverted on return. Replaced with a single live-multiplier system, `birdExcursionRegion` + `BIRD_VISIT_*` (world.js), read directly wherever it applies (nothing to apply/revert, so it can't get out of sync):
- **Regions 1, 2, 6, 7:** forages exactly like it would at home — its own yield plus the player's normal bonuses, no special excursion bonus any more — and every pet already in the region (bird included) moves **+25%** faster (`BIRD_VISIT_PET_SPEED_MULT`), folded into the same `_regionSpeedMult` the squirrel's boost uses (main.js's per-frame stamping).
- **Region 4:** bees move **+50%** faster (`BIRD_VISIT_BEE_SPEED_MULT`, also via `_regionSpeedMult`) and each hive deposit banks **+25%** more honey (`BIRD_VISIT_HONEY_GAIN_MULT`, stacks with the sugar-glider honey buff — `Pet.update()`'s bee-return branch, entities.js).
- **Region 5:** the bear's catch per cycle is **+25%** (`BIRD_VISIT_FISH_YIELD_MULT`) and its whole fishing cycle — both the wait-before-a-trip timer and the active-fishing timer — runs **+50%** faster (`BIRD_VISIT_FISH_SPEED_MULT`, stacks with the sugar-glider fishing buff).
- **Region 8:** monkeys move **+25%** faster (same `_regionSpeedMult` mechanism as 1/2/6/7).
- **Region 9:** sugar gliders' stamina regenerates **2x** as fast while resting (`BIRD_VISIT_GLIDER_STAMINA_MULT` multiplies `restTimer`'s fill rate, not the per-tick amount, so it's still +1 stamina per tick, just twice as often).

`ALL_REGIONS` (the excursion's destination pool) now spans all 9 regions instead of stopping at 6 — the bird can fly to any unlocked region except its own home (Region 3). The Pet Detail description (ui.js) lists all five effects, every number read from the `BIRD_VISIT_*` constants above.

**Verification:** `node --check` on every edited file; loaded `state.js`+`entities.js`+`world.js` together in Node (stubbed DOM) and exercised every new/changed function directly — `ALL_REGIONS`, all five `getBirdVisit*()` boost getters (confirmed each only fires for its own region and returns the right multiplier), the squirrel boost refresh, the dog/chicken/bear constants, and `getMudPatch()`/`isInMudPatch()` (confirmed the canvas-center point is inside the ellipse and a far corner isn't) — all matched expectations. **Not tested:** an actual browser/Playwright run (unavailable in this session) — the usual caveat applies, especially for the joystick finding above.

---

### 2026-09-22 (12) — Region 2 elephants redrawn as pixel-art sprites; selectable male player character

**Changed:** the Region 2 **Elephant** and **Bow Elephant** are no longer built from rectangles; they use the same `PET_SPRITES` letter-map pixel art as the dog and cat, modelled on the two reference sheets (big rounded ears, a hanging/curling trunk, pink cheeks and cream toenails; the Bow Elephant's white bow is baked into its own frame set rather than drawn as a separate overlay).
- **Where it lives:** `entities.js` — `PET_SPRITE_PALETTE` gained 6 letters (`G/H/S/Y/T/Q`, elephant grays/pink/cream/bow-shadow); `PET_SPRITES.elephant` and `PET_SPRITES.elephantBow` each have `idle` (2 frames — a gentle trunk sway/blink) and `jump` (2 frames — trunk raised, a happy hop). `Pet.draw()`'s elephant branch now calls `drawPetSprite()`: `idle` while standing still, `jump` while wandering/foraging **and** during the whole Lv20 "catch me" tag minigame (`playing_approach`/`playing_retreat`/`playing_chase`), so the elephant visibly perks up for the whole minigame rather than just moving a static rectangle around.
- **Removed:** the old `drawElephantBow()` overlay function (and its two call sites) — no longer needed now the bow is just part of `elephantBow`'s frame data, the same way the dog's collar or the cat's stripes are baked into theirs. `bowColor` on the pet still just toggles which sprite set is used; since the only elephant ever created with a bow uses `'#ffffff'` (`world.js`), the actual color value was never read even by the old overlay, so nothing behavioral changes.
- **Codex:** `renderMiniPet()` (`ui.js`) draws the same sprites (idle frame 0), replacing its own separate copy of the old rectangle art.
- Not used from the sheets: the sitting/heart and second "wave" expressive poses (no matching behaviour in the game yet) — same trade-off already made for the player's and pets' unused reference poses.

**New: selectable player character model.** The CHAR window has a new **Character** row (small live preview + a switch button) letting the player pick between the original girl and a new chibi boy — brown messy hair, blue t-shirt, dark pants, white shoes — built from the human reference sheet at the same 16×24, `PLAYER_SPRITE_SCALE`-2 pixel-art format as the girl.
- **Where it lives:** `entities.js` — `PLAYER_PALETTE`/`PLAYER_FRAMES` are renamed `PLAYER_PALETTE_FEMALE`/`PLAYER_FRAMES_FEMALE` (unchanged content) with new `PLAYER_PALETTE_MALE`/`PLAYER_FRAMES_MALE` siblings; `PLAYER_MODELS` maps a model name to its palette+frames. `getPlayerSprite(kind, index, model)` now takes the model (cache keyed per-model, so both sets stay cached side by side) and `Player` gets a `this.model` field (`'female'`/`'male'`) that `draw()` passes through. Male has its own **idle** (2 frames, blink) and **walk** (4-frame stride cycle) — no run/jump/dance poses are wired up, matching the girl's existing scope.
- **Switch button:** `index.html` adds a `characterModelRow` (48×48 canvas preview + `btnSwitchCharacterModel`) inside `characterOverlay`, between the name row and the bonuses section. `ui.js`'s `updateCharacterScreen()` redraws the preview and button label from `character.model`; clicking it flips `character.model`, sets `player.model` immediately (no reload — next frame just draws the other sprite), and saves.
- **Save data:** `state.js`'s `character` object gains `model: 'female'`. `loadGameProgress()` backfills `model` for saves made before this change (defaults to `'female'`) and syncs `player.model` from the restored value, the same way it already backfills `character.name`.

**Verification:** `node --check` on every edited file (`entities.js`, `ui.js`, `state.js`); every new pixel-art frame rendered and visually inspected outside the game (own small Python/PIL preview script matching `PET_SPRITE_PALETTE`/`PLAYER_PALETTE_MALE`) before being transcribed into the letter-map format; manual read-through of the script load order (`state.js` → `entities.js` → `world.js` → `input.js` → `ui.js` → `main.js`) confirming `player` exists by the time `loadGameProgress()`'s model-sync line runs. **Not tested:** an actual browser/Playwright run (not available in this session) — worth a quick in-browser check of both elephants, the switch button, and a save/reload before shipping.

---

### 2026-09-20 (11) — Dog and Cat redrawn as pixel-art sprites (same style as the player)

**Changed:** the Region 1 **Dog (golden retriever)** and **Cat (orange tabby)** are no longer built from rectangles; they use the same letter-map pixel art as the player, modelled on the two reference sheets (golden coat with a cream chest and floppy ear, blue collar + bow, pink tongue; orange tabby with darker stripes, cream muzzle/belly, pink ears and a long striped tail).
- **Where it lives:** `entities.js`, above `class Player`: `PET_SPRITE_PALETTE`, `PET_SPRITES` (frames per type/animation), `getPetSprite()` (offscreen-canvas cache), `drawPetSprite(ctx, type, anim, frame, boxX, boxY, facing)` (works on any 2D context; anchors the sprite by its bottom-centre inside the pet's 36 px box, adds a soft ground shadow, mirrors for `facing < 0`). This is deliberately generic: the remaining pets will be added the same way (frames + a `drawPetSprite` call).
- **Animations:** *Dog* — 4-frame **walk**, **sit** (front-facing with a wagging tail, 2 frames; also the Codex portrait), **dig** (scratching with a front paw, 2 frames; the existing dirt particles are unchanged). *Cat* — 4-frame **walk**; whenever it is standing still it is **asleep** (curled loaf, closed eyes, "zzz", 2 frames — so a wild cat that isn't moving yet naps); while frozen in the Schrödinger box it stands (the existing upside-down flip and purple ring are unchanged).
- **Motion needs nothing from the AI code:** `Pet.trackSpriteMotion()` derives "walking", the facing direction and the walk-cycle position from how far the pet moved since it was last drawn (jumps over 20 px — the pet moved while its region was off screen — are ignored; a 150 ms hold stops one-frame pauses flickering). Pets now face the way they walk (they always faced right before). The sprites are slightly larger than the old blocks (48 × 34 px walking, 34 × 38 sitting, 44 × 28 asleep), still inside/around the same 36 px box, so nothing that uses the box (feeding range, labels, pickups) changed.
- **Codex:** `renderMiniPet()` (`ui.js`) uses the same sprites (dog sitting, cat standing).
- Not used from the sheets: the run, jump/attack, wag-while-standing and trick poses (no matching behaviour in the game yet).

**Verification:** Playwright: dog sit/walk-right/walk-left/dig, cat sleep/walk-right/walk-left, the Schrödinger cat and both Codex portraits captured and inspected; facing flips when moving left; no console errors; earlier suites re-run. **Not tested:** a physical phone screen.

---

### 2026-09-20 (10) — Relaxed player face; bird trip 30 s; squirrel boost 10 s

**Player face (fix to 2026-09-20 (9)):** the closed-eye arcs sat right against the hair with heavy bangs directly above them, which read as angry brows. The forehead is now open (the fringe is one row, with two rows of skin under it), the face is one pixel wider on each side so the soft ∩ eyes sit clear of the hair, and the eye colour is a gentler dark brown (`PLAYER_PALETTE.E`). The walk frames got the same open forehead. Same file/place as before (`PLAYER_FRAMES`, `entities.js`).

**Bird trip:** the Lv20+ bird's visit to another region now lasts **30 real seconds** (was 60) — one constant, `BIRD_EXCURSION_SECONDS` (`state.js`), used where the trip starts. (Region 5's fish are still 10% per second, so about 3 fish per visit now instead of 6; everything else about the trip is unchanged.)

**Squirrel boost:** now **10 real seconds** (`SQUIRREL_BOOST_SECONDS`, was 5). A proc during a running boost is still ignored, so it still can't be chained; the Pet Detail text reads the constant ("for 10s").

**Verification:** Playwright: bird trip measured 30.1 s and the bird came home; squirrel boost 10.04 s with the re-proc still ignored; the new face inspected in-game. **Not tested:** a physical phone screen.

---

### 2026-09-20 (9) — New player character: chibi girl in a white sundress (from the reference sprite sheet)

**Changed:** the player is no longer a plain rectangle; it is a pixel-art girl modelled on the uploaded sheet — long black hair with side bangs, two blue hair clips, pink cheeks, a happy face, a white sleeveless sundress with a flared skirt, and tan sandals. Colours follow the sheet's palette (white / black / peach / blue / brown).
- **Sprite data lives in code** (`entities.js`, just above `class Player`): `PLAYER_FRAMES` (16 × 24 letter maps), `PLAYER_PALETTE` (letter → colour) and `getPlayerSprite()` (renders each frame once into an offscreen canvas, so drawing is one `drawImage`). To retouch the art, edit a letter or a palette colour — nothing else needs to change. No new files or images.
- **Animations:** *idle* = front-facing, eyes closed in a smile, waving (2 poses, `PLAYER_WAVE_SECONDS`); *walk* = 3/4 view, 4-frame cycle (stride / pass / stride / pass, with a 1-pixel body bob on the passing frames), **mirrored when walking left**. The walk cycle advances by distance walked (`PLAYER_STEP_PIXELS`), so the feet stay in step with the ground and stop when the player is held against a wall (animation uses the position after edge-clamping). Player gained `facing`, `moving`, `stepDistance`, `idleTime`.
- **Size:** drawn at 2× pixel scale = **32 × 48 px** (was a 32 × 32 block), centred on the hitbox with a soft ground shadow so the white dress reads on light ground (checked on grass, Region 2 sand and the Region 9 bed). **The hitbox is unchanged** (`player.size = 32`), so pickup range, feeding range, the hive and every other distance check behave exactly as before.
- **Carried sugar glider** now rides beside the player on the side they face (`Player.getHeldGliderPosition()`, used by `drawHeldGlider()` and `dropGlider()`), instead of the old fixed offset that would have covered the face.
- The sheet's **Jump** and **Dance** poses are not used (nothing in the game triggers them yet); they'd slot in as extra `PLAYER_FRAMES` entries.

**Verification:** Playwright: idle wave, walk-right and walk-left frames captured in-game and inspected; hitbox size unchanged; held glider positioned on both sides and dropped next to the player; character checked in Regions 1, 2 and 9; no console errors. **Not tested:** a real phone screen.

---

### 2026-09-20 (8) — Squirrel speed boost: 5 real seconds, and it can no longer be chained

**Changed:** `SQUIRREL_BOOST_SECONDS` (`state.js`) is now **5** (was 30), still real-clock seconds. And `startRegionSpeedBoost()` (`world.js`) now **ignores a proc while a boost is already running** — before, a re-proc refreshed the timer, which let a squirrel keep a region boosted continuously. Now every boost ends before another can start (the squirrel's next successful proc after it expires begins a new one). The Pet Detail guide text reads the constant, so it says "for 5s" automatically. Superseded: the 30 s / "re-procs refresh the timer" wording in 2026-09-20 (7).

**Verification:** Playwright: a boost lasts 5.05 real seconds; a proc 2 s into a boost leaves the timer untouched (3.00 → 3.00); a Lv30 squirrel (15%) over 60 real seconds started 3 boosts and the region was boosted about 19% of the time.

---

### 2026-09-20 (7) — Bird fixes, max pet level 30 (+ new Lv25/Lv30 perks), crisp pet labels, "Bow Monkey"

**Bird excursion fixes** (from the review): (1) the hive's bee cap/naming/Buy-Bee button counted the visiting bird as a bee — new `countHiveBees()` (`world.js`) is used by the cap check, the worker number and the button visibility; (2) the bird no longer gives *itself* the +20% bee-speed boost (the boost/revert loops now only touch `type === 'bee'`); (3) the excursion's +20% forage bonus uses `roundStochastic`, so it averages exactly +20% (a plain round made Lv20's 4/3 into 5/4 = +25%/+33%; at home the yield is unchanged); (4) the 60 s trip and Region 5's once-a-second fish rolls run on the real clock (`gliderRealDt`) instead of the over-counting loop `dt`; (5) the bird's Region 5 fish now get the Fishy Business pet-fish perk like the bears' (`roundStochastic(petFishBonus)`).

**Max pet level is now 30.** `MAX_PET_LEVEL` (`state.js`) replaces every hard-coded 20 (feeding stops, progress bars, Codex "x/30", dev insta-max, glider save validation). The `Level^1.2` requirement curve is unchanged. The **`[MAX]` tag next to a maxed pet's name is gone** (over the head and in Pet Detail); the Codex still says "Next Req: MAX".

**New tiers (all data-driven):** `FORAGE_TIERS` gained Lv25/Lv30 rows (and the changed Lv10/15/20 values) for dog, cat, elephant (both), squirrel, chicken, bird, pig, panda, monkey and glider exactly as specified; `GLIDER_STAMINA_TIERS` adds 75 (Lv25) and 85 (Lv30); `BEE_TIERS` (capacity / seconds per flower, replaces the inline `if` ladders) is 1/5.0, 2/4.5, 3/4.0, **4/4.0 (Lv15)**, **5/3.5 (Lv20, was 3.0)**, 6/3.5, 7/3.0; `BEAR_FISH_TIERS` is Lv5 1, **Lv10 2**, Lv20 3, Lv25 3, Lv30 3. **`PERK_CHANCES` + `getPerkChance(key, level)`** holds every special-perk chance by level (dog dig 10→15%, cat double 10→12% at Lv25, cat Schrödinger 3→4%, elephant play 10%, squirrel boost 10→15%, chicken egg 10%, bird fly 5→8%, pig mud 5→8%, panda fever 5→8%, monkey swing 5→8%, bee double honey 10→12%, bee double flower exp 10% at Lv30, bear double fish 10→15%). The code that rolls a perk and the Pet Detail level guide both read these tables, so the guide text is generated and can't drift from the game; the guide now also lists the squirrel's perks (it had none).

**New mechanics:**
- **Squirrel Lv20+ speed boost:** each forage rolls `squirrelBoost`; on a hit every pet *currently in the squirrel's region* moves +50% faster (`SQUIRREL_BOOST_MULT`) for 30 real seconds (`SQUIRREL_BOOST_SECONDS`). Re-procs refresh the timer (no stacking). `regionSpeedBoosts` / `getRegionSpeedBoost()` in `world.js`; `main.js` stamps each pet's `_regionSpeedMult` before updating it and `Pet.effectiveSpeed` multiplies it in (so the visiting bird follows the region it is IN, and gliders dropped in Region 3 are boosted). Boosted pets show a ⚡ after their label. Not saved.
- **Chicken Lv30 "chain egg":** base egg chance stays 10%. After a forage lays an egg, the *next* forage has +5% (15%); every further egg in a row adds another +5% (cap +50%, i.e. 60% total); a forage with no egg resets the bonus to 0 (`chainEggBonus`, constants `CHAIN_EGG_*`). Not saved.
- Bee Lv30 double flower exp: a flower counts as 2 toward the next level (an overshoot carries into the next level instead of being lost).

**Crisp pet text.** The name/level/state label (and the glider's stamina number) is no longer drawn on the game canvas, which the browser stretches to the screen's pixel density and whose pet positions are fractional — both blurred the glyphs. `Pet.draw()` now queues it (`drawPetText`, `world.js`) and `main.js` flushes the queue onto `#labelCanvas`, a transparent overlay backed at the device pixel ratio (max 3×), each string snapped to a whole device pixel with a dark outline. `index.html` (+`#labelCanvas`), `style.css?v=1.8`. Everything else is unchanged.

**Rename:** the second monkey's default name "Coco" → **"Bow Monkey"**; saves that still carry the old default name are migrated on load (a name the player chose is left alone).

**Behaviour notes / assumptions to confirm:** the squirrel boost length (30 s) wasn't specified; the chain-egg wording was ambiguous, so it is implemented as above (no separate "additional egg" beyond the boosted chance); bear **Lv10 drops from 3 to 2 fish** per cycle (as written) and Lv25 (3) equals Lv20; existing pets above their old cap keep their levels.

**Verification:** Playwright: every tier row against the spec (all levels listed), every perk chance at Lv29/30 by sampling 20 000 forages, bee capacity/forage time/double honey/double exp, bear fish per cycle incl. double catch, feeding stops at Lv30, chain-egg progression/cap/reset deterministically, squirrel boost scope/expiry/label/bird/glider handling, all five bird fixes (hive cap with the bird visiting, no self-boost, +20% average, ~1.00× real-time timer), rename migration, old-save migration and earlier suites re-run; label sharpness compared before/after at 3× pixel density. **Not tested:** a real Android WebView / physical high-DPI screen.

---

### 2026-09-20 (6) — Floating joystick: appears wherever the player touches and holds

**Changed:** the joystick is no longer a fixed circle in the bottom-left. It is **hidden** until a finger goes down on the game field; it then appears **centred under that finger** and works from that spot (drag away from it to move, the handle is clamped to the same 35 px radius and 10 px dead-zone as before) until the finger lifts, when it disappears again. It can be started anywhere on the play area, including the spot the old joystick used to occupy.
- `input.js`: `touchstart`/`touchmove` now listen on the play area (`#canvasWrapper`, `joyArea`) instead of the joystick element. `isJoystickSurface()` only accepts a touch whose target is the bare field (`#gameCanvas` / the wrapper), so a touch that lands on **GIVE/TAKE, the aux GIVE, whistle, buy-bee, hive honey, MENU, settings or a mini-game picker is left to that control** and no joystick appears under it. `placeJoystickAt()` positions the base (relative to the wrapper); `resetJoystick()` now also hides it.
- Everything about tracking a specific finger is unchanged: the joystick follows its own touch by `identifier`, so holding GIVE with a second finger while walking still works, and `touchend`/`touchcancel`/`blur`/`visibilitychange` still release it (no stuck-direction bug).
- `style.css`: `#joystickContainer` is `display: none` by default (input.js toggles it to `flex`) and `pointer-events: none` so it can't swallow touches; `#canvasWrapper` gets `touch-action: none`. (The old rule also had a later `display: flex` that silently overrode the new `none` — removed.) `main.js` no longer forces the joystick visible at startup. `style.css?v=1.7`.
- A long press on the field no longer opens the browser/WebView context menu (`contextmenu` is suppressed on the play area).
- Touch only, as before; desktop keeps the keyboard controls.

**Verification:** Playwright with real touch events (CDP): hidden at start; appears exactly under the finger (also at a screen edge and in the old bottom-left spot) with no movement until dragged; right/up/down drags set the right directions and the player actually moves; a second finger pressing GIVE while the joystick finger stays down works and feeding stops when all fingers lift; touching GIVE or whistle does not show it; `touchend` and `touchcancel` both hide it and clear all inputs. **Not tested:** a real Android WebView.

---

### 2026-09-20 (5) — Eggs on the map now survive a page refresh

**Fixed:** eggs laid by a Lv20 chicken lived only in memory (`regionalItems[3].eggs`), so every refresh wiped them. They are now part of the save and stay on the map until the player walks over them.
- `saveGameProgress()` writes a new top-level **`eggsOnMap`** (array of `{x, y}`); `loadGameProgress()` restores it, skipping any malformed entry. Saves from before this have no `eggsOnMap` and just start with none. Picking an egg up already saved; laying one now saves immediately too, so a refresh before the next 10 s autosave can't lose it.
- Positions are raw pixels, so `checkCollisions()` (`world.js`) pulls any egg outside the current canvas back inside while the player is in Region 3 — otherwise a save loaded on a smaller screen could leave an egg the player can never reach.

**Also fixed (same symptom, different cause):** the egg was added to `regionalItems[currentRegion]` — the region the *player* was viewing — not the chicken's region. Pets keep foraging in the background, so an egg laid while the player was in any other region went into that region's list, where nothing ever draws or collects it (lost). It now always goes to the chicken's own region (`this.homeRegion`, Region 3).

**Verification:** Playwright: eggs survive a reload at the same positions; picking one up removes it permanently (and keeps the inventory count) across a reload; an egg laid while the player is in Region 1 lands in Region 3 (none in Region 1) and survives an immediate reload; an old save with no `eggsOnMap` loads cleanly; corrupt entries are skipped and an out-of-bounds egg is pulled inside.

---

### 2026-09-20 (4) — Shop Sell tab only lists eggs / fish you actually have

**Changed:** the Sell tab used to always show Eggs and Fish, even at 0. `renderShop()` (`ui.js`) now filters `SELL_ITEMS` to the ones with an owned count above 0, so each row appears only while the player has some (and disappears when they sell the last one). With nothing to sell, a short note ("Nothing to sell yet.", `.shopEmptyNote` in `style.css`) replaces the list so the tab doesn't look broken. The shop's redraw signature already included the egg/fish counts, so rows appear/vanish live without reopening the shop. New `SELL_ITEMS` rows get this behaviour automatically.

**Verification:** Playwright: 0/0 → note only; eggs only → Eggs; both → both; fish only → Fish; selling all fish → note again (coins credited); Buy tab unchanged.

---

### 2026-09-20 (3) — Chicken egg chance 5% → 10%

**Changed:** a Lv20 chicken now lays an egg on **10%** of its forages (was 5%). One line in `Pet.update()` (`entities.js`, the chicken forage branch: `Math.random() < 0.10`), plus the matching perk text in the Pet Detail screen (`getPetPerkDescriptions`, `ui.js`). Nothing else uses this number (eggs still sell for 1 🪙 each).

**Verification:** `node --check`; Playwright: a Lv20 chicken foraging 20,000 times laid eggs on ~10.4% of forages (2,079 of 20,000), and the Pet Detail perk line reads 10%.

---

### 2026-09-20 (2) — Regions & extra pets are now bought in the shop ("Unlockables" tab)

**Changed — how regions unlock.** Pet levels no longer unlock anything. The game starts with **Regions 1–3** and only **Dog / Elephant / Squirrel + Chicken**; every other region and pet is bought with gold coins:

| Item | Cost | Notes |
|---|---|---|
| Cat (Region 1) | 100 | wild at Lv1 like the others |
| Bow Elephant (Region 2) | 50 | |
| Bird (Region 3) | 100 | |
| **Region 4** | 60 | comes with the first Bee; the other two are bought at the hive for **30** each (was 10) |
| **Region 5** | 150 | comes with the Bear (Lv1, still needs Lv2 to tame); Bow Bear 100 |
| **Region 6** | 150 | comes with the Pig; Mud Pig 100 |
| **Region 7** | 300 | comes with the Panda |
| **Region 8** | 250 | comes with the Monkey; Bow Monkey (the green-bowed "Coco") 150 |
| **Region 9** | 500 | comes with the Sugar Glider (tamed at Lv1); Miss Glider 350 |

**How it works:**
- `state.js`: `UNLOCKABLES` (the data table, same idea as `SHOP_ITEMS`), `unlockedIds` (owned ids), `isUnlockOwned()`, `isRegionOwned()`, `isPetAvailable(pet)`, `getUnlockableBlockReason()`, `buyUnlockable(id)`, `BEE_COST = 30`. Saved as a top-level **`unlocks`** array of ids.
- **Regions:** `isRegionUnlocked(r)` (`world.js`) is now "Regions 1–3, or `region_N` owned". `areRegions1to3Tamed()` / `isJungleTierUnlocked()` are **gone** (every caller — main loop, region dropdown, codex, bird excursion picker — already went through `isRegionUnlocked` or was switched to it). The dropdown's locked message now names the price and points to the shop.
- **Shop-only pets** carry a `shopId` (tagged in `world.js`: cat, Bow Elephant, bird, Bow Bear, Mud Pig, Bow Monkey, Miss Glider). They **stay in their arrays** (so every positional save format and Codex slot is unchanged) but while unowned `Pet.update()`/`Pet.draw()` return immediately, and feeding, the whistle, the elephant/cat button checks, dev insta-tame, glider Take and glider feeding all skip them. Pets that come with a region (Bee, Bear, Pig, Panda, Monkey, Sugar Glider) have no `shopId`: owning the region is enough.
- **Shop → Unlockables tab** (third tab; `shopTabUnlockables`): grouped by region; Regions 1–3 get a heading naming their starting pets, Regions 4–9 are rows themselves with their extra pet indented under them. Each row shows the price (and how many coins short), or **Owned** (green outline, disabled button) once bought. A pet whose region isn't owned yet shows "🔒 Unlock Region N first" and can't be bought (nothing would show it) — `buyUnlockable` enforces this too, not just the disabled button.
- **Codex:** unowned shop pets show a mystery card "LOCKED · 🛒 In the Shop: 🪙N" (only once their region is owned — before that the existing plain LOCKED card shows) and can't be renamed.
- **Bees:** cost 30 (`BEE_COST`; button label, alert text and the charge all use it). The first bee is the region's starter bee (it already existed in `petsByRegion[4]`), so buying Region 4 needs no spawn; the 3-bee cap is unchanged.

**Existing saves are grandfathered** (a save with no `unlocks` list): on load, `legacyRegionUnlocked()` (the old level rules, kept in `state.js` for this only) decides which regions the player had already earned; they get those regions plus every shop pet in them / in Regions 1–3. Nothing they had is lost or has to be re-bought; what they hadn't earned they now buy. New saves always have `unlocks`, so this runs once.

**Codex, Regions 4–9 (follow-up fix):** the LOCKED cards for pets in a region you haven't bought used to say "Next Req: ???" instead of where to get them. They now show the price like the shop-only pets in Regions 1–3: a pet that comes with the region shows `🛒 Region N: 🪙cost`; a separately sold pet (Bow Bear, Mud Pig, Bow Monkey, Miss Glider) shows `🛒 Region N: 🪙cost + 🪙petcost`. Once the region is bought, those extra pets switch to the normal `🛒 In the Shop: 🪙cost` card.

**Dev tools:** insta-tame skips unowned pets; "wipe save" also clears purchases.

**Verification:** Playwright: fresh game shows only the four starters and 4–9 locked (alert text/price); unowned pets frozen, not fed, not takeable; every price against the spec; can't buy below price, can't rebuy, can't buy a pet before its region; Region 4/5/9 purchases bring their starter pet(s); bees cost 30 and are refused at 29; Miss Glider needs buying before she can be taken; save→reload keeps purchases and resumes in a bought region; an unowned saved region falls back to Region 1; three old-format saves (jungle-unlocked / regions 4–6 only / nothing) migrate as described with coins and levels intact; Codex cards; earlier glider/buff regression tests still pass. **Not tested:** Android WebView, and a very long shop list on a small phone beyond the 390×844 screenshot.

---

### 2026-09-20 (1) — New region: Region 9 (Bedroom) + New pets: Sugar Glider & Miss Glider (Take/Drop, stamina)

**Added — Region 9 (Bedroom):**
- Shown as "Region 9" in the dropdown (added from `main.js`, like 6–8). **Unlock mirrors Regions 7 & 8** — `isRegionUnlocked(9)` shares the `isJungleTierUnlocked()` branch (`world.js`), the dropdown gate in `input.js` includes 9, and the codex cards use the same `jungleTierUnlocked` flag.
- Background art: `drawBedroomBackground()` in `world.js` — wooden floor, striped back wall with window/curtains/picture, a rug, a **bed**, a **desk** (laptop, lamp, notepad, mug) with a chair, and **two small artificial trees** (glossy white pots, faux-wood trunk with an **opening**, smooth layered-sphere canopy). Furniture is scenery only (no collision).
- `getBedroomLayout()` / `getBedroomTrees()` (`world.js`) derive every position from the canvas size, and the **same numbers** drive the art and the gliders' behaviour (a glider always climbs into the opening that is drawn). Each tree exposes `hollowX/hollowY/hollowRX/hollowRY`.
- `regionalItems[9]` exists but is empty (Region 9 has no spawns).

**Added — Sugar Glider & Miss Glider (`type: 'glider'`):**
- Created by `createGlider(label, x, y, options)` (`world.js`; `options.bowColor` = Miss Glider's small red bow). **Tamed at Lv1** — they use their own AI, `Pet.updateGlider()` (`entities.js`), and never go through the generic "level < 2 = wild" path.
- **Model:** one shared `drawGliderModel(ctx, x, y, { bowColor, sleeping })` in `entities.js` (front-facing, gliding membrane spread, forehead stripe, big eyes/ears, bushy tail). Called from `Pet.draw()` **and** `renderMiniPet()` (same "one shared function" idea as `drawElephantBow`).
- **Leveling:** fed **honey + bananas + water**; Base Exp 40 / 40 / 20 at Lv1, each scaled by the usual `Level^1.2`. `getLevelRequirement('glider', lvl)` returns `{ honey, bananas, water }` (the only pet whose requirement is an object). New pet fields `honeyEaten` / `bananaEaten` (+ existing `waterEaten`). Feeding: `feedGliders()` in `input.js`, called from `executeContinuousFeed()`; same ramping speed via the new shared `getFeedFraction()`. +1 player XP per unit, like everything else.
- **Forage yield** (`FORAGE_TIERS.glider`): Lv1 +2/+2, Lv5 +3/+3, Lv10 +4/+4, Lv15 +5/+5, Lv20 +7/+7 food/water. Character food/water bonus applies.
- **Stamina** (`GLIDER_STAMINA_TIERS` + `getGliderMaxStamina()` in `state.js`): 40 / 45 / 50 / 55 / 70 at Lv1 / 5 / 10 / 15 / 20. Bar + number drawn under the glider. On a level-up the current stamina is **not** changed (only clamped down to the max), so a full glider reads e.g. 40/45 after Lv5.

**Take / Drop:**
- Within `GLIDER_TAKE_RANGE` (80px, same as feeding) the main button reads **TAKE**; while carrying, **DROP**. A single tap, not hold-to-feed. `getGliderButtonMode()` (`world.js`) labels it in `updateUI()`; `handleGliderButton()` (`input.js`) acts on it. Keyboard: E/Space does the same.
- **Auxiliary GIVE/PLAY button** (`#giveAuxBtn`, `index.html` + `style.css`, `style.css?v=1.5`): appears beside the main button only while it is TAKE/DROP, and carries the normal GIVE/PLAY behaviour (via the shared `startGiveHold()`), because otherwise gliders couldn't be fed and other pets / the cat & elephant games would be unreachable while a glider is near or carried. Keyboard: F.
- A carried glider rides on the player (`drawHeldGlider()`), and is **inactive**: no foraging, buffs, drain or resting. A glider **resting inside a tree can't be taken** (it comes out by itself when full).

**Glider behaviour by region — only while stamina > 0 and the glider is dropped there:**
- **Regions 1, 2, 3, 6, 7** (`GLIDER_FORAGE_REGIONS`): forages food and water. **1 stamina per object**, strictly, regardless of yield/perks.
- **Region 4:** bees' honey deposit ×(1 + 0.5 per glider) — `getGliderBuff(4)` in the bee's deposit code, with `roundStochastic` so the average is exactly +50% even at 1-honey loads. **Region 5:** bear fishing timers (action + cooldown between trips) tick ×(1 + 0.25 per glider). **Region 8:** monkey forage yield ×(1 + 0.5 per glider). Each costs **1 stamina per 2 s** (`GLIDER_DRAIN_REGIONS`, `GLIDER_DRAIN_SECONDS`). **Several gliders in one region stack** (the cap is one line in `getGliderBuff()`).
- **Region 8 note:** the generic code passes *bananas* in the "food" slot there, so gliders are deliberately excluded from foraging in 8 (they'd have eaten bananas as food).
- **Region 9:** stamina < max → walks to the nearest **free** tree opening (each holds one glider; `findFreeBedroomTree()`), state **`[RESTING]`**, drawn asleep inside the hollow, **+1 stamina per 2 s**; when full it climbs out and roams, waiting to be taken. Out of stamina elsewhere: shows `[TIRED]` and just roams.
- **Timers use the real wall clock** (`tickGliderClock()` / `gliderRealDt` in `world.js`, ticked in `gameLoop()`), not `dt` — same reasoning as the shop buffs (the loop's `dt` over-counts on some devices), so "every 2 seconds" is 2 real seconds.

**Architecture decision — gliders are NOT in `petsByRegion`.** They live in `gliderPets` (`world.js`; index 0 = Sugar Glider, 1 = Miss Glider) and carry `regionNow` (where they are) and `held`. `main.js` updates/draws each one in its `regionNow`, with that region's items. Reasons: they move between regions, and being in `petsByRegion` would have broken (a) the region-unlock checks (a Lv1 glider dropped in Region 1 would re-lock Regions 4–8), (b) the bee cap / worker numbering, (c) the positional save format. `petsByRegion[9]` is an empty array. Excluded from the whistle for the same reason.

**Saves:** new top-level `gliderData` (per glider: label, level, honeyEaten, bananaEaten, waterEaten, stamina, region, held). Old saves without it load with defaults. Every field is validated on load. Timers/tree reservations aren't resumed.

**Codex / Detail / Dev:** two new codex cards (`viewGlider1/2`, `infoGlider1/2`, `renameBoxGlider1/2`, `inputGlider1/2`, `btnRenameGlider1/2`; renaming via `bindGliderRename()`), showing TAMED at Lv1, the honey/banana/water requirement and stamina. Pet Detail lists the per-region abilities and stamina milestones. Dev "insta-max" and "wipe save" cover gliders.

**Fixed (pre-existing):** after a reload, the region dropdown showed "Region 1" while the game resumed in Region 6–8 (the save loaded before those options were added). `main.js` now syncs the dropdown after adding the options.

**Verification:** `node --check` on all files; Playwright headless-Chromium runs: resting ticks exactly +1 per 2.0 s, both gliders pick different trees, resting glider can't be taken; Take/Drop labels and flow; held glider frozen; a Lv1 glider in Region 1 doesn't affect unlocks; forage in Regions 1/2/3/6/7 = stamina spent equals objects taken, +2 each; no forage at 0 stamina; no banana foraging in Region 8; drain −3 per 6.3 s in 4/5/8; bee ×1.49, monkey ×1.50, bear ×1.25 (and ×1 at 0 stamina); level-up consumes exactly 40/40/20; save→reload round trip incl. held; bedroom checked at 360×640, 390×844, 450×900. **Not tested:** Android WebView, multi-touch feeding on both buttons.

---

### 2026-09-19 (10) — Second elephant in Region 2 (white bow); elephant water yields retuned

**Added:**
- **"Bow Elephant"** — a second elephant in Region 2 with a **white bow on its head**. It is a normal `type: 'elephant'` pet, so everything is shared with the original by construction: taming requirements (`getLevelRequirement('elephant', …)`), forage yields (`FORAGE_TIERS.elephant`), the Lv20 "catch me" tag mini-game (+5 coins), feeding, whistling, dev insta-tame. The only difference is cosmetic: the bow.
    - `createElephant(label, x, y, options)` in `world.js` (same pattern as `createBear`/`createMonkey`; `options.bowColor` sets the bow). `petsByRegion[2]` is now `[createElephant('Elephant'), createElephant('Bow Elephant', 90, 320, { bowColor: '#ffffff' })]`. The original stays at **index 0** (codex, renaming and saves are positional) and is initialised exactly as before (verified field-by-field against a plain `new Pet('elephant', …)`); the new one starts ≥160px away so feeding one never feeds both. Default name "Bow Elephant" (renameable once tamed, like every pet); hidden as "???" in the codex until tamed.
    - **The bow** is drawn by one shared `drawElephantBow(ctx, x, y, color)` in `entities.js`, called from `Pet.draw()` **and** from `renderMiniPet()` in `ui.js` (the codex keeps its own separate copy of every pet model, so a bow added to only one place would have been missing from the other). Two triangular loops + a knot like the monkey's/bear's bows, a little larger, with a thin grey outline so white stays readable on Region 2's sandy background. The `bowColor` field (previously monkey-only) is now shared by monkey and elephant.
    - **Codex:** new entry (`viewElephant2` / `infoElephant2` / `renameBoxElephant2` / `inputElephant2` / `btnRenameElephant2`, following the `viewBear2`/`viewMonkey2` naming). The elephant block of `updateCodexData()` became a two-slot loop like the bears'; the original elephant's text is unchanged. Rename bound via `bindPetRename('btnRenameElephant2', 'inputElephant2', 2, 1)`.
    - **Saves:** the per-region positional format already handles a second pet; an old save with only one stored elephant loads with the original's progress intact and the Bow Elephant fresh (Lv1, wild).

**Changed — elephant water yields (both elephants; `FORAGE_TIERS.elephant` in `state.js`):** Lv5 **+4**, Lv10 **+5**, Lv15 **+6**, Lv20 **+9** water per pickup (was +3 / +4 / — / +7). Level 1–4 water stays +2. **Food is unchanged at every level** (compared against the original file for levels 1–30). Lv15 didn't exist as a tier for elephants before, so it is a **new row** `[15, 3, 6]` (its food stays 3, what it already was at Lv15); as a result the pet-detail popup now lists a Lv15 milestone ("+3 food / +6 water") for elephants. Yields still go through the Basic Resource perk (e.g. Lv20 water: round(9 × 1.3) = 12).

**Fixed:** the **PLAY / GIVE button label** only looked at `petsByRegion[2][0]`, so if only the new elephant started its tag game the button would have kept saying GIVE. `updateUI()` now checks every elephant in Region 2. (`executeContinuousFeed()` in `input.js` already looped over all pets, so pressing the button worked for both; if both elephants happen to be waiting at once, one PLAY press starts both games and each pays +5 on its own catch.)

**Consequence you should know about — region unlocks now include the new elephant.** The unlock rules (`areRegions1to3Tamed()`, `isJungleTierUnlocked()` in `world.js`) require **every pet** in Regions 1–3 to be tamed (Lv2+, and Lv10+ for the jungle regions 7–8), exactly as they already do for e.g. the Bow Bear and Coco. So the Bow Elephant must now be tamed before Regions 4–6 open (and reach Lv10 for 7–8). Unlocks are recomputed live rather than remembered, so **an existing save that had already unlocked Regions 4–8 will find them locked again** until the new elephant is tamed. Because pets in a locked region are neither updated nor drawn, a save made while standing in such a region would have resumed in an empty, frozen area, so `loadGameProgress()` now falls back to Region 1 if the saved region is locked (checked after pet levels are restored; Regions 1–3 are always unlocked). To exempt the Bow Elephant from the unlock rules instead, skip it in those two loops (e.g. a flag on the pet).

**Known/unchanged:** a pre-`petsByRegion` legacy save (keyed by pet type) can't tell two same-type pets apart, so it would apply the one elephant's progress to both; same existing limitation as the two bears/pigs/monkeys, irrelevant for any save made since the array format.

**Verification:** `node --check` on all touched files; Playwright end-to-end run against the real game, 56 assertions: yield tables vs the *original uploaded* file (elephant = the new tiers, all other pets byte-identical; food identical for levels 1–30; water = 2/4/5/6/9 at every level 1–30), the real forage AI for both elephants at 18 level/boundary combinations, Basic Resource still applying, the original elephant initialised identically to before, requirement curve identical to the original file for Lv1–20, taming both through the real feed function (each costs 15 food + 19 water, and feeding one never affects the other), pixel checks that the white bow is drawn in-world and in the codex (and absent on the original) and stays inside the portrait, codex entries/rename/persistence, the pet-detail perk list, the PLAY-label fix in every state combination, both elephants able to start the Lv20 game and paying +5, save/reload independence, an old single-elephant save, the unlock thresholds (Lv2 / Lv9 / Lv10 boundaries) and the locked-region fallback on load (saved in Regions 5 and 7, locked vs unlocked, and Region 2), and dev insta-tame. Prior suites re-run with no regressions (shop/timed buffs 72, perk tree 96, original-bonus equivalence). Zero JS errors.

---

### 2026-09-19 (9) — Fix: monkey bananas no longer get the food & water bonus

**Fixed:** the monkey's banana gain (`entities.js`, the `'monkey'` branch of `Pet.update()`) was multiplied by `petFoodWaterBonus`, i.e. the **Basic Resource** perk (and, before the Perk Tree, the old automatic food & water milestones). That was inherited from the original code, not something the Perk Tree introduced, and I built Bananas! on top of it instead of questioning it. Bananas aren't food or water, so they now ignore that bonus entirely.
- The monkey's gain is now simply `roundStochastic(baseYield * petBananaBonus)`: **exactly the base yield with no perk** (1/2/3/4/6 by level), and on average base x 1.2 with **Bananas!** (the random rounding is kept so +20% still works at these tiny yields; see 2026-09-19 (8)). `roundStochastic()` returns the input unchanged when it's already a whole number, so players without the perk see no randomness at all.
- **Behaviour change to be aware of:** anyone who had food & water perks and a tamed monkey will see their bananas per forage drop back to the base yield. All other pets are unchanged and still use the Basic Resource bonus. Manual banana pickup never had it (still level-based only, +10% per character level).
- The only two places bananas are gained are the monkey forage and manual pickup (`world.js`); the vine-swing pays coins. Both were checked.

**Verification:** `node --check`; the Playwright perk suite (now 96 assertions) runs the real monkey AI thousands of times per case: with Basic Resource x2 + Glazed + Fishy Business and **no** Bananas!, bananas per forage are exactly 1 / 3 / 6; with Bananas! plus Basic Resource they average 1.2 / 3.6 / 7.2 (identical to Bananas! alone); a new regression check confirms a dog's food gain *still* gets Basic Resource (base -> round(base x 1.3), a real increase). The 72-assertion shop/timed-buff suite and the original-bonus equivalence script were re-run: no regressions.

---

### 2026-09-19 (8) — Perk Tree v2: named perks, prices, no level requirements, 5 columns, Bananas!

**Changed:**
- **Perks have names instead of "Lv.N".** Food & water gain = **Basic Resource**, honey = **Glazed**, fish = **Fishy Business**, coin = **Riches**, and a new banana perk = **Bananas!**. Names appear in the detail panel, the Character screen's checklist and the aria-labels.
- **All level requirements removed.** A perk is now locked *only* if the perk directly below it (`requires`) isn't unlocked; otherwise it just needs the points. `getPerkStatus()` lost its `needsLevel` state (statuses: `unlocked` / `locked` / `needsPoints` / `available`) and no perk has a `level` field any more. Character level still matters in exactly one way: it's where perk points come from (1 per level).
- **The "Lv.N" chip under each node icon is gone** (markup, CSS, and every "Lv." string on the tree screen). Nodes are icon-only; tap one to see its name, effect, cost and status. Locked-perk hint now reads "Unlock the <name> perk below it first"; an unaffordable one reads "Need N more perk points" (shown on the tree only, so the "points only visible on the tree" rule still holds).
- **New prices:** Basic Resource **5**, Glazed **10**, Fishy Business **8**, Riches **20**, Bananas! **6**. Prices/effects live once per perk *type* in `PERK_TYPES` (`state.js`); tree positions live in `PERK_TREE_LAYOUT`, and `PERK_TREE` is the two merged. Changing a price is a one-word edit, and a single node can still override its type's values. The whole tree costs 148 points (49 earned by Lv.50), so points are now genuinely scarce and the choices matter.
- **Layout: two new columns, five total** (`PERK_TREE_COLS = 5`, now defined in `state.js`, no longer in `ui.js`). The root (Basic Resource) is still alone on its row at the bottom centre and everything grows from it. Left, bottom-to-top: **Basic Resource, Bananas!, Riches**. Right: **Basic Resource, Glazed, Bananas!**. The three original branches sit in the middle unchanged (Glazed/Riches/Fishy Business; Basic Resource/Glazed/Basic Resource; Fishy Business/Basic Resource/Riches). 16 perks, 15 connectors.
- **Node sizing/spacing:** nodes are squares one column wide minus a gap (`--perk-node-size`, `aspect-ratio: 1`), so they fit any column count (≈45px on a 360px phone, ≈51px on 390px); the two-emoji icon (🍪💧) is drawn smaller; row spacing 118→100px (no chip to make room for); the scroll area got 8px side padding so the outer columns' selection ring and ✓/🔒 badges aren't clipped.

**Added:**
- **Bananas! effect (+20% bananas gained from pets):** new `petBanana` bonus in `getCharacterBonuses()`, applied to the monkey's forage in `entities.js`. *(Superseded by entry (9): at the time the monkey's bananas also received the food & water bonus, so this stacked on top of it; that has since been removed.)* Because monkey yields are tiny (1/2/3/4/6 per forage) and the game uses plain `Math.round`, a flat +20% would do nothing at low yields (`1 × 1.2` rounds back to 1); so this bonus uses the new `roundStochastic()` (`state.js`): the extra is `yield × 0.2` rounded *randomly* so the average is exactly +20% (a 1-banana forage gets a bonus banana 20% of the time). **Manual banana pickup is not affected** (same as every other perk, which apply to pets; it keeps its own +10%-per-level bonus). To include manual pickup, multiply `getCharacterBonuses(...).petBanana` into `bananaGained` in `world.js`.
- Character screen "Active Bonuses" gained a 🍌 Pet banana gain line.

**Saves (migration):**
- Perk ids changed from `lv5`…`lv50` to `<type>_c<col>t<tier>` (e.g. `basicResource_c2t0`). `LEGACY_PERK_IDS` maps the ten old ids to their new equivalents on load, so anything already unlocked in the previous version stays unlocked (`normalizeCharacterPerks()` renames before validating).
- **Perk points and unlocked perks are kept exactly as saved**, so a perk bought at the old price (1 point) is not re-charged at the new price; only future purchases use the new costs. Saves from before the perk tree still get `level - 1` points and no perks. Never rename or reuse a perk id: they're stored in saves (add new ids instead).

**Verification:** `node --check` on all touched files; Playwright end-to-end run against the real game, 95 assertions: all five names/costs/effects and per-name counts, no `level` field on any perk, no "Lv." text anywhere on the tree screen or Character perk list, the exact column orders you specified, root alone on row 0 and centred, 5 aligned columns / 15 connectors / nodes square, non-overlapping and inside the panel (with room for badges), the no-level-gate rules (a Lv.1 character can take the root and climb any chain; unlocking one column opens only that column), exact price deductions, the 4/5, 9/10 and 7/8-point boundaries, all bonus totals (full tree: food&water 2.8, honey 1.75, fish 1.5, coin 1.75, banana 1.4), the **monkey AI run 6,000 times per case** (baseline exactly 1/3/6 bananas; Bananas! alone averages 1.2/3.6/7.2; manual pickup unchanged), UI flow (cost/"Need N more" messages, live refresh, unlock, Character screen), save/reload, first-version-save upgrade (incl. all ten old ids → ten distinct new perks), tampered/garbage saves, wheel and real touch-drag scrolling on 360×640 (including a drag that starts on a node), a runtime-added tier-4 perk, and tall-screen bottom alignment. The prior 72-assertion shop/timed-buff suite was re-run with no regressions, and a script confirmed that the ten original perks (after rename + id mapping) reproduce the *original* uploaded `getCharacterBonuses()` exactly at every level 1–60, so no existing perk's effect changed. Zero JS errors.

---

### 2026-09-19 (7) — Perk Tree: choose-your-own character perks, 1 perk point per level

**Added:**
- **🌳 PERK TREE button** in the MENU overlay (below SHOP) opening `#perkTreeOverlay`, a bottom-up RPG skill tree:
    - **Layout:** the **Lv.5 perk is the root, alone on the bottom row**; **three branches extend upward** from it. Tier 1 = Lv.10 / Lv.15 / Lv.20 (left / centre / right), then every other perk continues straight up those same three columns: tier 2 = Lv.25 / 30 / 35, tier 3 = Lv.40 / 45 / 50. Connector lines are gold where both ends are unlocked, light where a branch is open, dotted where it's out of reach. Node styles: gold = unlocked (✓), pulsing green = can be unlocked right now, grey outline = prerequisites done but level/points short, dark + 🔒 = a prerequisite perk isn't unlocked yet.
    - **Perk points are shown only on this screen, at the very top** (a fixed row under the title, so it never scrolls away). Not shown in the HUD, Character screen, bag, level-up toast or on the menu button (per spec).
    - **Scrollable like the pets codex** (own vertical scroll, momentum on iOS, `overscroll-behavior: contain`). Opens scrolled to the bottom (the root). The tree is sized from data, and when it's shorter than the panel it sits at the bottom (`margin-top: auto`), so **adding perks for levels past 50 is just appending rows to `PERK_TREE`** (`tier` = row, `col` = branch, `requires` = parent ids) — no UI changes needed.
    - **Tap a node** to select it; a detail panel pinned under the tree shows the perk, why it's locked (which prerequisite / what level) and an **Unlock · 1 pt** button — the button is what spends the point. Nodes use `click` (not touchstart) so a finger that starts on a node can still scroll the tree; verified with real touch drags.
- **Perk points:** `character.perkPoints` — **+1 for every character level gained**, awarded in the single place character level changes (`gainPlayerXP()`, so multi-level jumps award one per level). Perks: `character.perks` = array of unlocked ids. Both live on `character`, so they're saved in the existing `characterData` — no new save key.
- **Unlock rules** (`getPerkStatus()` / `unlockPerk()` in `state.js`, re-validated on every call so the UI is never the only guard): a perk needs (1) all `requires` perks unlocked, (2) **character level ≥ the perk's level** — each node keeps the level milestone it used to unlock automatically at, and (3) `cost` points (all currently 1; `cost` is per-perk data). Unlocked perks are permanent (no respec).

**Changed:**
- **Character perks are no longer automatic.** `getCharacterBonuses(level)` (same signature, same 4 callers in `entities.js`/`world.js`/`ui.js`) now sums the effects of the *unlocked* perks instead of checking level thresholds. `manualGather` (+10% per level) is not a perk and stays level-driven. `CHARACTER_LEVEL_PERKS` was replaced by `PERK_TREE` (each node carries its effect: `stat` + `add`, so data and behaviour can't drift). Effects/numbers are unchanged from the old milestones (+30% food & water at Lv5/15/35/45, +25% honey at Lv10/30, +25% fish at Lv20/40, +25% coin at Lv25/50; the Lv5/15/35/45 perk text now consistently says "from pets").
- **Character screen:** the checklist ("Perks (unlocked in the Perk Tree)") now marks perks green + ✓ when unlocked, not when the level is merely reached.
- `style.css` cache-buster `?v=1.3`; Shop's panel/header/points-row styles are now shared with the tree via grouped selectors.

**Existing saves (migration):** a save with no `character.perks` (anything from before this feature) gets **`level - 1` perk points and no perks unlocked** — i.e. the old automatic bonuses are gone until the player spends points in the tree (they always have enough points to re-take everything their level had qualified for). This deliberately follows "the user chooses" rather than auto-unlocking; if you'd rather grandfather existing players, auto-unlock every perk with `level <= character.level` inside the legacy branch of `normalizeCharacterPerks()` (and deduct the cost). On every load the stored data is sanity-checked: unknown/duplicate ids dropped, perks whose prerequisite isn't unlocked dropped, negative/garbage/fractional point values → 0/floored.

**Design calls worth knowing about (all easy to change):**
- *Level gate kept.* Perks require both the point and their original level (the "Lv.N perk" naming). Dropping the gate = delete the `needsLevel` line in `getPerkStatus()`.
- *Branch assignment is round-robin by level* (10→left, 15→centre, 20→right, 25→left, …), which keeps rows aligned with rising levels; branches therefore mix perk types (e.g. the left branch is honey → coin → fish). Re-theming a branch = change `col`/`requires` on the rows in `PERK_TREE`.
- Because 1 point is earned per level and there are only 10 perks costing 1 each, points won't be scarce yet; that's expected to change as perks/costs are added past Lv.50.

**Verification:** `node --check` on all touched files. **Equivalence proof:** a script loaded the *original* uploaded `getCharacterBonuses()` and the new tree-driven one and compared all five bonus values at every level 1–60 with every reached perk unlocked — identical, so no perk's numbers changed. Playwright (headless Chromium) end-to-end run against the real game: 77 assertions covering menu button, 10 nodes/4 rows/root alone/three aligned columns/9 connector lines, points at the top and nowhere else, point award per level incl. multi-level jumps, every gating rule (locked / level / points / double-unlock / unknown id / branch independence), bonuses applied and matching old totals, full click flow (select → detail → Unlock → point spent → styles update), Character screen sync, live refresh on level-up while open, save/reload, legacy-save migration and tampered/garbage saves, wheel **and real touch-drag scrolling** (including a drag that starts on a node — scrolls, doesn't select; control-tested against the pets codex), a runtime-added tier-4 perk growing the tree, tall-screen bottom alignment, and all 5 menu buttons fitting a 360×640 phone; plus the prior 72-assertion shop/timed-buff suite re-run with no regressions. Zero JS errors. (Harness note: Chromium's `Input.synthesizeScrollGesture` doesn't scroll anything in this headless setup even for the existing codex, so touch tests use raw `Input.dispatchTouchEvent` drags instead.)

---

### 2026-09-19 (6) — Shop (Buy/Sell), timed Cake + Wisdom Potion buffs, dev "+500 gold"

**Added:**
- **Dev panel: 🪙 +500 GOLD** (`devAddGold`) — adds 500 to `inventory.coins`, stacks per click.
- **🛒 SHOP button** in the MENU overlay (below CHAR) opening a new `#shopOverlay` (same dark-panel style/z-index as Bag/Codex/Character, so it layers over the menu and closing it returns to the menu). Shows current gold and two tabs:
    - **Buy**: `Cake` (200🪙) — all pets +50% movement speed **and** foraging speed. `Wisdom Potion` (500🪙) — character gains +50% XP. **Each lasts 3 minutes** (`duration: 180` in `SHOP_ITEMS`). While a buff is running its row shows a live "⏳ m:ss left" countdown and a green "Active" button; it **can't be re-bought until it expires** (no stacking/refreshing, so no accidental double-spend). When it ends a "<item> has worn off" toast appears (`showBuffExpiredToast()`) and the Buy button returns. Unaffordable items are disabled and show "need N more".
    - **Sell**: eggs (1🪙) and fish (2🪙) from the bag, each with **Sell 1** / **Sell all**, disabled at 0 stock. Sale price is flat — the character's "+% coin gained" perk deliberately does *not* apply to sales.
- Shop rows are built from data tables in `state.js` (`SHOP_ITEMS`, `SELL_ITEMS`), so a new item is one new row.
- `shopBuffs` (seconds remaining per buff, 0 = inactive) is saved/loaded as `stateMatrix.shopBuffs`. Remaining time is preserved across reloads and does **not** drain while the app is closed. Older saves without the key (incl. an interim build that stored permanent `shopPurchases` booleans, now ignored) load as "nothing active"; stored values are validated and capped at the item's duration. Dev "Wipe save" also clears it.

**How the buffs are applied (single source of truth = the three `get...Multiplier()` functions in `state.js`, which read the live timer so they switch off the instant a buff expires):**
- **Pet speed:** `Pet` gained an `effectiveSpeed` getter (`speed * getPetSpeedMultiplier()`); every movement read inside `Pet.update()` now uses it. `this.speed` itself stays the raw base value on purpose — the factories in `world.js` assign it absolutely, and the bird's Lv20 perk does `bee.speed *= 1.20` / `/= 1.20`; baking the Cake into `speed` would have corrupted one or the other. New pets (bought bees, save/load reconstruction) pick the buff up automatically. The player's own speed is untouched.
- **Foraging speed** (all sped up by 1.5x, so end-to-end gather throughput is +50% when combined with speed): bee time-at-flower ticks at `dt * 1.5`; land pets' rest pause after each forage is divided by 1.5; **bear fishing** (active-fishing timer and the cooldown between trips) ticks at `dt * 1.5`. Bear fishing was included because it's the bear's only gathering mechanic — flag if you'd rather it be excluded. Not affected: idle pauses unrelated to foraging, bird's 60s excursion, mini-game timers (mud-play, digging, Bamboo Fever, etc.).
- **XP:** `gainPlayerXP()` multiplies by `getXPMultiplier()`. `character.xp` may now hold fractions (a "+1" grant becomes 1.5) because rounding per-grant would erase the bonus on the common 1-XP grants; every display (`state.js` x2, `ui.js` `updateUI()`) uses `Math.floor()`. The XP bar and level-up loop use the exact value.

**Buff timer uses the wall clock, NOT the game loop's `dt` (important):** `tickShopBuffs()` (called once per frame from `gameLoop()` in `main.js`) measures its own `performance.now()` delta, clamped to 0.25s so a backgrounded/frozen app pauses the buff instead of draining it. Reason: **pre-existing quirk in `gameLoop()`** — it computes `dt` from the full elapsed time and then sets `lastTime = timestamp - (elapsed % frameInterval)`, which re-adds the leftover sub-frame remainder on the next frame, so game-time `dt` over-counts (measured 5.81s of summed `dt` in 3.0 real seconds in headless Chromium; a `lastTime = timestamp` variant measured 3.02s). Using that `dt` would have made "3 minutes" last well under 3 real minutes. The loop itself was intentionally **left unchanged** (fixing it would slow every pet timer/speed on affected devices); if you ever want it fixed, it's a one-line change plus a re-balance pass.

**UI notes:** the countdown text is updated in place once per frame (`updateShopTimers()`); the shop's DOM is only rebuilt when something structural changes (gold/eggs/fish, or a buff starting/ending), because rebuilding buttons every second would swallow taps. In-list buttons use `click` (not touchstart) so scrolling from a button works. `style.css` cache-buster bumped to `?v=1.2`.

**Verification:** `node --check` on all touched files, plus a Playwright (headless Chromium, phone viewport) end-to-end run against the real game: 72 assertions covering dev gold, menu -> shop navigation, buy/active-countdown/unaffordable/boundary (exactly 500)/no re-buy while active/expiry + toast/re-buy after expiry, real-time accuracy (4.00s real = 4.00s of buff) and freeze clamping, sell 1 / sell all / zero-stock, live refresh, XP (1->1.5, no rounding loss, fractional level-up carry, floored HUD), measured pet speed (80 -> 120 px/s), bee/bear timers, land-pet rest range, composition with the bird's speed boost, save/load round-trip of remaining time, legacy/corrupted save values, and menu layering. Zero JS errors. Caught and fixed during visual review: "Fishs" pluralization bug and menu text ghosting through the panel.

---

### 2026-09-19 (5) — New region: Region 8 (Monkey jungle) + New pet: Monkey (×2) + New resource: Banana

**Added:**
- **Region 8**, shown as "Region 8" in the dropdown, a jungle habitat (new background art in `main.js`: deep-green canopy-shadowed ground, five trees with three hanging vines each, brown trunks/green canopies — visually distinct from Region 7's bamboo forest). Locked behind the exact same condition as Region 7 (per spec) — see the `isJungleTierUnlocked()` rename below.
- **New resource: banana.** Spawns only in Region 8 (own dedicated pool/respawn-queue entry/10s top-up, mirroring how Region 4 gets flowers instead of food/water — `regionalItems[8].bananas`, `FOOD_WATER_REGIONS` deliberately does **not** include 8). New yellow-crescent visual in `Item.draw()`. Manual pickup is 1:1 XP with the amount collected, same `manualGather` character bonus as food/water (`world.js`'s `checkCollisions()`). Tracked in `inventory.bananas`, shown in the bag overlay (`bagBananas`), fully wired into save/load.
- **New pet: Monkey**, brown, 2 per save (`Monkey` + `Coco`) via a new `createMonkey()` factory (`world.js`). Tames at level 2 exactly like dog/squirrel/chicken/pig, then autonomously forages bananas — same "forage fills the player's inventory, GIVE converts inventory → level" pattern every other food/water forager already uses, so the existing generic nearest-item forage-targeting code in `Pet.update()` needed zero changes; Region 8's banana pool is fed into the pet-update loop's "food" slot specifically for Region 8 (`main.js`), letting monkeys reuse that code path unmodified. GIVE-button feeding consumes `inventory.bananas` one at a time via a new `pet.type === 'monkey'` branch in `executeContinuousFeed()` (`input.js`), same shape as how bear consumes honey.
- **Base Exp 50 bananas** (`baseMap.monkey = 50` in `getLevelRequirement()`, `state.js` — level-1 requirement lands exactly on 50 since `Math.pow(1, 1.2) === 1`). Single-resource pet (no food/water split), same bucket as bee/bear.
- **Forage yield** (`FORAGE_TIERS.monkey`): +1 banana base → +2 (Lv5) → +3 (Lv10) → +4 (Lv15) → +6 (Lv20), matching the spec exactly at every level boundary. The tier table's unused "water" slot is always 0, kept only for shape-compatibility with `getForageYield()`.
- **Lv20 perk — vine swinging:** 5% chance per successful forage to enter a new `swinging` state for 20s (own hanging-from-a-vine pose in `draw()` — both arms up gripping a vine drawn above it — vs. the normal resting pose), then pays out 5 coins via the existing `spawnCoinPopup()` system once the timer runs out.
- Codex: two new entries (`viewMonkey1`/`viewMonkey2`, `infoMonkey1`/`infoMonkey2`, `renameBoxMonkey1`/`renameBoxMonkey2` in `index.html`) mirroring the existing bear1/bear2 two-slot pattern — single-resource "🍌 X Bananas" requirement text, gated behind the same jungle-tier lock as the panda, `?/20`/`???` until tamed.

**Changed:**
- **`isRegion7Unlocked()` renamed to `isJungleTierUnlocked()`** (`world.js`) since it now gates two regions, not one — Region 7 and Region 8 share the exact same unlock condition by design (pets in Regions 1-3 at Lv10+, pets in Regions 4-6 at Lv5+). All call sites updated (`main.js`, `input.js`, `ui.js`); `isRegionUnlocked(r)` extended to route both `r === 7` and `r === 8` through it.
- Region loop bounds extended from `<= 7` to `<= 8` everywhere a region range was hardcoded (`main.js`'s render/update loop, `world.js`'s `homeRegion`-backfill loop and `processSpawns()`'s top-up loop).
- `ALL_REGIONS` (the bird's Lv20 excursion target list) deliberately still stops at 6 — Region 8 is excluded for the same reason Region 7 already was (gated behind a much higher unlock condition than the bird's own Lv20 requirement).
- Region 8 dropdown option and 3 starting bananas added via the same "build it in JS, no HTML edit needed" approach already used for Regions 6/7 (`main.js`, end of startup sequence).

**Verification:** `node --check` on every touched file, an HTML tag-balance parser pass on `index.html`, and a script that cross-referenced every `getElementById()` call across all JS files against `index.html`'s actual `id` attributes to confirm no Monkey-related lookup was left dangling.

---

### 2026-09-19 (4) — New pet: Bow Bear (female, Region 5)

**Added:**
- Second bear in Region 5, **Bow Bear** — same brown color, same `type: 'bear'` (so base Exp requirement, fishing start/cooldown/yield are all automatically identical to the original bear with zero extra code, since every bear mechanic is driven purely by `type === 'bear'`), a model scaled to ~85% size, and a pink bow (two triangles + a knot) drawn above its ears. New `isFemaleBear` flag on `Pet`, set via `createBear()`'s new `options.female` param (`world.js`); scale/bow rendering lives entirely in `entities.js`'s `draw()` and mirrored in `ui.js`'s `renderMiniPet()` for the Codex thumbnail.
- Codex split from one BEAR card into **BEAR 1 / BEAR 2** entries (`index.html`), mirroring the existing two-pig pattern in `ui.js`'s `updateCodexData()`. Rename bindings updated to match (`btnRenameBear1`/`btnRenameBear2`).
- Every pet is now tagged with a `homeRegion` at creation (`world.js`), used for gating things that must only happen/show while the player is looking at that pet's region.

**Verified:** positional per-region-array save/load (already generic, same mechanism that already handles the two pigs) needed **no changes** to persist the second bear — confirmed by trace rather than by adding redundant code.

---

### 2026-09-19 (3) — Consolidated PETS/BAG/CHAR into one MENU button

**Changed:**
- Replaced the three separate top-left buttons (🐾 PETS, 🎒 BAG, 🧑 CHAR) with a single **☰ MENU** button in PETS' old spot. Opens a new full-screen `#menuOverlay` (orange gradient background, sized to the entire `gameContainer` — covers the topBar too, not just the canvas) containing the same three buttons, unchanged element ids, so their existing `handleOpenCodex`/`handleOpenBag`/`handleOpenCharacter` logic needed **zero changes** — only their DOM location moved.
- The game loop keeps running behind the menu (pets keep foraging, timers keep ticking) — it's a purely visual/interactive block, not a pause. Opening PETS/BAG/CHAR from inside the menu layers that screen on top (`z-index: 10000` vs. the menu's `9000`); closing it reveals the menu again underneath rather than dropping straight back to gameplay, since the menu is never actually hidden while a sub-screen is open.
- New `handleOpenMenu()`/`handleCloseMenu()` in `ui.js`, bound the same `touchstart`/`mousedown` way as every other overlay button.

---

### 2026-09-19 (2) — Character XP progress bar, pet coin-reward popups, GIVE button reliability + feed speed

**Added:**
- **Character XP bar:** the LV./XP badge in the top HUD now fills left-to-right with a light-blue gradient as XP approaches the next level — same visual language as the progress bar already drawn above a pet's head. New `.charXPBarFill`/`.charBadgeContent` layered divs (`index.html`/`style.css`), width recalculated every `updateUI()` call (`ui.js`) from `character.xp / getCharacterNextXP(character.level)`.
- **Coin-reward popups:** a floating "+N 🪙" now appears above a pet right after it pays out coins — dog's dig (+1), elephant's tag catch (+5), pig's mud-play (+2/+4), bird's excursion return (+2), cat's correct Schrödinger guess (+10), panda's Bamboo Fever payout (variable). New `spawnCoinPopup()`/`updateCoinPopups()`/`drawCoinPopups()` in `world.js`, following the exact same one-shot/region-tagged pattern as the existing `spawnRegionFX()` — necessary because a pet's coin event can fire while the player is looking at a completely different region (pets simulate in the background), so popups only render once the player is actually looking at the region they belong to.

**Fixed:**
- **GIVE button intermittently not registering / stopping mid-hold.** Root cause: the button listened for `pointerleave` to end a hold, but on touch, ordinary finger micro-movement during a hold (still very much on the screen) fires a real `pointerleave` the instant it crosses the button's edge — read as "the player let go." Fixed by calling `setPointerCapture(e.pointerId)` on `pointerdown` (`input.js`), which keeps all subsequent events targeted at the button regardless of where the finger drifts; added a `lostpointercapture` listener as a fallback safety net.
- **Feed speed didn't scale with a pet's actual requirement.** Was a flat 1→3→8→25 units/tick ramp regardless of how much a pet's current level actually needed, so a high-level pet needing hundreds of food/water took noticeably longer to fill than a low one needing a handful. Replaced with **percentage-of-remaining-requirement** tiers (~1% → 2.5% → 4.7% per 100ms tick, at the same 0.5s/1.5s/3s hold thresholds as before) in `executeContinuousFeed()`, so holding at max speed fills the progress bar in ~3 seconds regardless of the pet's actual requirement size.

---

### 2026-09-19 (1) — Bug-fix batch: mini-game pickers following region switches, panda Bamboo Fever timing, panda flee-state corner-pinning, bird excursions to locked regions

**Fixed:**
- **Schrödinger/Bamboo Fever pickers stayed on screen and followed the player to other regions.** Both are fixed-position DOM overlays, not tied to the canvas — nothing was hiding them on a region switch (only the whistle picker already was). Added `hideSchrodingerPicker()`/`hideBambooFeverPicker()` calls to `input.js`'s region-select handler. Bamboo Fever's picker, unlike Schrödinger's, opens automatically with no proximity-based re-open once dismissed, so also reset any panda caught in `bamboo_wait` back to `wander` on switch-away — otherwise it would be stuck frozen forever with no way to resume the choice.
- **Panda's `full` (sleep) state showed *during* the Bamboo Fever minigame instead of after it finished.** Reordered: choosing Play now resumes normal wander/forage for the panda while the 30s round plays out; `world.js`'s `updateBambooFever()` sets `state = 'full'` (with the 💤 overlay) only once the round actually ends, via a `bambooFever.panda` reference stored when the round starts. Added a guard against a second Bamboo Fever re-triggering mid-round, now that the panda forages normally (and could otherwise re-roll the 5% chance) during it.
- **Panda's `abandoned` (Starve) flee state got pinned in a screen corner instead of continuing to evade.** "Directly away from the player" naturally funnels it into whichever corner happens to be opposite the player's position, and once both axes hit the wall it has nowhere left to go even as the player keeps closing the distance. Added a wall-repulsion term to the flee vector so it steers off/along edges instead of parking in one spot.
- **Bird's Lv20 excursion perk could fly to a region the player hadn't actually unlocked** (e.g. Region 6 before taming Regions 1-3) — it only checked its own Lv20 requirement, not the player's actual unlock progress. Filtered its destination-choice list through the (newly shared) `isRegionUnlocked()`.

**Changed:**
- New shared `isRegionUnlocked(r)`/`areRegions1to3Tamed()` helpers in `world.js`, replacing duplicated unlock-check logic that had drifted into three separate places (`main.js`'s render loop, `ui.js`'s Codex lock display) — same "single source of truth" pattern as `isRegion7Unlocked()`/`getCharacterBonuses()`.

**Verification:** `node --check` on every touched file, manual trace of the region-switch handler confirming both pickers and the panda's state reset correctly.

---

### 2026-09-17 (1) — Bug-fix batch: Schrödinger region gate, locked-region spoilers, Codex mystery state, resource XP ratio, Region 7 requirement, bee/bear state labels, cat/bear perk levels & copy

**Fixed:**
- **Cat's Schrödinger roll ignored the player's location.** The 3% Lv20 chance was rolling regardless of which region the player was actually standing in — inconsistent with the panda's Bamboo Fever, which correctly only rolls while the player is in Region 7. Added the same `currentRegion === 1` guard (the cat lives in Region 1) so the box can only open while the player is there to see it.
- **Locked-region alerts leaked the destination's theme.** The Region 7 alert said "...to unlock the Panda's habitat," naming the pet/theme before the player had ever unlocked it. Reworded both `input.js` alerts (Region 7 and the shared Region 4-6 one) to state only the numeric requirement and say "this region," never the region's identity.
- **Codex showed real level/requirement numbers for untamed starter pets.** Dog, cat, bird, elephant, squirrel, and chicken (the six pets that live in Regions 1-3) showed `Level: 1/20` and their real next-level food/water cost even while still `WILD` (untamed) — spoiling info that should stay hidden, and inconsistent with how bee/bear/pig/panda already show `?/20` / `???` while locked. All six now show `?/20` and `???` until Level 2+, matching the others.
- **Manual resource pickup always granted a flat +1 XP**, regardless of how much food/water the pickup actually granted (character-level bonuses can push a single pickup above 1). Changed `world.js`'s food/water collision handlers to call `gainPlayerXP()` with the actual post-multiplier amount collected, so a 3-water pickup grants +3 XP, not +1. (Egg pickups and per-unit feeding XP are unaffected — those were already 1:1 with a real unit each.)

**Changed:**
- **Region 7 unlock requirement reworked**: was "every pet in Regions 1-6 at Level 10+"; now **pets in Regions 1-3 must be Level 10+, and pets in Regions 4-6 must be Level 5+** — a deliberately lighter bar for the bee/bear/pig tier. Factored into a single new shared function, `isRegion7Unlocked()` in `world.js`, replacing three previously-separate (and now old-requirement) copies of this check in `main.js` (render/update gating), `input.js` (region-select gate + alert), and `ui.js` (Codex lock display) — same "single source of truth" pattern already used for `getCharacterBonuses()`.
- **Bee state label cleanup**: the on-map tag under a bee's name showed the raw internal state name — `[TRAVEL]` while flying to a flower, `[RETURN_HIVE]` while flying back to deposit honey. Both now display `[FORAGE]`, since from the player's perspective both legs are just "the bee is out foraging." Applies to all bees (starter + purchased), since it's handled once in the shared `Pet.draw()` label logic rather than per-instance.
- **Bear state label cleanup**: same idea — `[FISHING_TRAVEL]` (walking to the lake) now displays `[FISHING]`, matching the label already shown once it arrives and starts actually fishing.
- **Cat's double-yield perk moved from "always active" to Level 15+.** The 10% chance to double a forage's food/water was rolling from level 1 onward with no gate at all; it's now correctly gated behind `this.level >= 15`, and the Codex perk list entry moved from `Lv.1` to `Lv.15` to match.
- **Bear perks renumbered and fishing now actually gated to match:**
    - Lv.5 (was Lv.2 / effectively "as soon as tamed"): fishing itself doesn't start until now — below Lv.5 the bear is tame and wanders normally but never queues a fishing trip. Catches 1 fish per cycle.
    - Lv.10 (was Lv.3): fishing cycle cooldown speeds up; catch also increases to 3 fish per cycle (this fish-count threshold was already Lv.10 in the underlying code — only the cooldown-speedup level number moved to match it).
    - Lv.15 (was Lv.5): fishing cycle cooldown speeds up further.
    - Lv.20 (unchanged): 10% chance of a double catch (up to 6 fish).
    - The Codex's Fishing yield line now states the actual numbers ("catches 1 fish per cycle... 3 from level 10... 10% chance of a double catch" at 20) instead of the vague "faster at higher levels."
- **Perk-list copy simplified/corrected per request**, no mechanic change unless noted above:
    - Bird Lv.20: shortened to "5% chance per forage to fly off to a random region" (full mechanic — the +20% regional bonus, the Region 4/5 special cases, the +2 coin return — is unchanged and still documented above and in the 2026-09-16 (8) entry, just no longer spelled out in the short Codex perk line).
    - Pig Lv.20 (both colors): shortened to "5% chance per forage to play in mud +2 coins." The underlying 5%-chance-to-double-to-4 roll is **unchanged in code** — only the short Codex summary was trimmed.
    - Cat Lv.20: reworded to "3% chance per forage to enter Schrödinger's state" (was a longer sentence spelling out the Dead/Alive picker and coin payout).
    - Bee: Lv.5/10/20 perk lines now also call out that time-to-forage-a-flower drops at each of those levels (5.0s → 4.5s → 4.0s → 3.0s) alongside the existing honey-capacity increases. Travel speed to the flower and back to the hive is constant regardless of level, so that part was deliberately *not* claimed as reduced.

**Verification method:** `node --check` on every touched file (`entities.js`, `world.js`, `main.js`, `input.js`, `ui.js`), and a manual trace confirming `main.js`/`input.js`/`ui.js` all now call the same `isRegion7Unlocked()` rather than keeping their own copies of the threshold logic.

---

### 2026-09-16 (10) — New region: Region 7 (Panda habitat) + New pet: Panda + "Bamboo Fever" minigame

**Added:**
- **Region 7**, shown as "Region 7" in the dropdown, a bamboo/tree habitat (new background art in `main.js`: forest-green ground, six bamboo groves, and a row of trees reusing Region 5's tree-drawing style). Seeded with food/water spawns like Regions 1/2/3/6 (`FOOD_WATER_REGIONS` now includes 7).
- **New pet: Panda**, tames at level 2 and forages autonomously exactly like every other food/water-region pet — no new state-machine plumbing needed for that part.
- **Forage tiers** (`FORAGE_TIERS.panda`): +3/+2 base → +4/+3 (Lv5) → +5/+4 (Lv10) → +6/+5 (Lv15) → +8/+6 (Lv20), matching the spec exactly at every boundary. Level-1 requirement is 60 food / 60 water (`baseMap.panda = 120`, split 50/50).
- **New, stricter region-lock condition:** Region 7 requires **every pet across Regions 1-6** (not just Regions 1-3) to be **Level 10+** — separate from, and in addition to, the existing Regions-1-3-tamed gate that Regions 4-6 already use. Enforced in three places that all needed updating: `input.js` (the dropdown's `change` handler — blocks the switch with an explanatory alert), `main.js` (the pet update/draw loop — Region 7's pets simply don't animate until unlocked, mirroring how 4-6 already freeze if 1-3 aren't tamed), and `ui.js` (the Codex card shows a `???`/LOCKED placeholder, same visual treatment as the pigs before Region 6 unlocks).
- **Lv20 perk — "Bamboo Fever":** 5% chance per successful forage, but **only rolls while the player is standing in Region 7** (per spec — the chance itself is gated on the player's location, not just the event's visibility). Opens a Play/Starve picker (same dynamically-built pattern as the whistle/Schrödinger pickers) and freezes the panda (`bamboo_wait` state) until answered:
    - **Play:** starts a 30-second bamboo-collection round (`startBambooFever()` in `world.js`) — 10 bamboo stalks spawn on the map, replenished as collected so there's always something to chase; a small on-canvas HUD shows the running count and countdown. Every 5 collected pays 1 coin, calculated once at the end (`Math.floor(collected / 5)`), with a result toast. The panda itself enters a `full` state for 20 seconds in parallel — asleep, motionless, 💤 above its head.
    - **Starve:** panda enters an `abandoned` state for 30 seconds — 😢 above its head, continuously moves away from the player's current position (clamped to stay on-canvas) so it's always "running away" the closer the player gets, exactly as described.
- New panda sprite (white body, black ears/eye-patches/legs) — full-size (with the 💤/😢 state overlays) and Codex mini-portrait versions.
- New Codex card, perk description, and rename binding, following the existing per-pet pattern.

**Scope decisions worth flagging:**
- The bird's Lv20 excursion perk (2026-09-16 (8)) does **not** treat Region 7 as a valid random destination — it's gated behind a much higher unlock condition than the bird itself needs, so letting it wander in there before the player has actually unlocked the panda's habitat would be a strange inconsistency. `ALL_REGIONS` (the bird's candidate list) was deliberately left at `[1,2,3,4,5,6]`.
- Like the bird's excursion state and the cat's Schrödinger state before it, the panda's `bamboo_wait`/`full`/`abandoned` states and the live Bamboo Fever round (`bambooFever` in `world.js`) are **not persisted** — a reload mid-event simply resets the panda to `wander` and clears any in-progress round. This is consistent with how pet `state` has never been part of the save format for *any* pet (it already always resets to the constructor default on load), so this isn't a new category of simplification, just confirming the panda doesn't need special-casing here.

**Verification method:** `node --check` on every touched file, `index.html` div-balance and ID-existence checks, and a manual trace confirming the three separate Region 7 lock-condition checks (`input.js`/`main.js`/`ui.js`) all use the identical "every pet in Regions 1-6 at Lv10+" logic so they can't disagree about whether the region is actually unlocked.

---

### 2026-09-16 (9) — Polish pass: button sizing, cat defaults, spacing, Schrödinger gate, perk checkmarks

**Fixed:**
- **Cat's Schrödinger state had no level gate at all** (same class of bug as the pig mud-play fix in 2026-09-16 (5)) — could trigger starting at level 1 instead of level 20. Added the `this.level >= 20 &&` check, and corrected the Codex perk description from `level: 1` to `level: 20` to match.

**Changed:**
- 🧑 CHARACTER button label shortened to "🧑 CHAR" so its width matches 🎒 BAG (the overlay's own header still reads "CHARACTER" in full).
- Cat's default name changed from "Tabby" to "Cat".
- Squirrel/chicken default spacing in Region 3 now mirrors the pigs' pattern exactly — both at the same y with a 150px x-gap (130/280) — instead of the previous 60px gap (200/260). Bird's fixed spawn point (140, 280) was already clear of both at the old spacing and remains clear at the new one (200px y-gap between the bird and squirrel/chicken's row).
- Removed the ✓ checkmark from both the pet perk checklist (`showPetDetail()`) and the new Character screen's perk checklist — the green highlight color alone now signifies a reached milestone, per feedback that the two signals were redundant.

**Verification method:** `node --check` on all touched files, `index.html` div-balance check, and a `grep` confirming zero remaining ✓/✔ characters in `ui.js`.

---

### 2026-09-16 (8) — New pet: Bird (Region 3) + regional excursion mechanic

**Added:**
- **New pet: Bird**, Region 3 alongside the squirrel and chicken, spawned 60–90px clear of both (no sprite overlap). Tames at level 2 and forages food/water autonomously exactly like every other Regions 1–3 pet — no new state-machine plumbing needed for that part, same as the cat.
- **Forage tiers** (`FORAGE_TIERS.bird` in `state.js`): +1/+1 base, +2/+1 at Lv5, +2/+2 at Lv10, +3/+2 at Lv15, +4/+3 at Lv20 — matches the spec exactly at every boundary. Level-1 requirement is 25 food / 25 water (`baseMap.bird = 50` in `getLevelRequirement()`, split 50/50 — same trick used for the cat's 20/20).
- **Lv20 perk — regional excursion:** 5% chance per successful forage (checked only while at home, so it can't retrigger mid-trip) to fly to a random region other than its home (Region 3) for 60 seconds:
    - **Food/water regions (1, 2, 6):** forages normally there with a +20% bonus on top of the usual character-level bonus (stacks multiplicatively).
    - **Region 5 (bear's lake):** doesn't forage — instead rolls a 10% fish-catch chance **every whole second** it's present (accumulator-based so it can't skip rolls on a slow frame), for the full 60s. Not capped — can catch more than one fish per trip.
    - **Region 4 (hive):** applies a one-time +20% speed boost to every bee currently in the region for the duration of the visit (tracked per-bee via a `_birdBoosted` flag so it can't be double-applied or under-reverted), reverted the instant the bird leaves.
    - Always returns home after 60s with **+2 coins**, regardless of which region it visited.
- **Visual effects:** a small expanding/fading "poof" burst (`spawnRegionFX()`/`updateRegionFX()`/`drawRegionFX()`, new in `world.js`) fires at both ends of *every* leg of the trip — depart-burst wherever the bird just vanished from, arrive-burst wherever it just appeared — but only actually renders if the player is currently looking at that specific region. This means: proc while standing in Region 3 → you see it fly away; proc while standing in whatever region it randomly picked → you see it land; same pair plays symmetrically on the way back 60s later. Effects are a generic per-region list, not attached to the bird object (it isn't "in" a region at the exact instant a burst fires), drawn every frame alongside the pet loop in `main.js`.
- **How the "physically visiting another region" trick works:** the bird is spliced out of `petsByRegion[3]` and pushed into `petsByRegion[targetRegion]` for the duration, then spliced back on return. This isn't a special case — it's exactly how `main.js`'s existing per-region update/draw loop already expects pets to be organized, so the bird correctly forages using that region's actual food/water pools and is only drawn when the player is actually viewing wherever it currently, physically, is.
- **New pet-only sprite:** small round black body, dark wing, orange beak, pointed tail, subtle idle bob. Full-size and Codex mini-portrait versions added.
- **New Codex card** (`viewBird`/`infoBird`/`renameBoxBird` in `index.html`) — shows `(away)` next to its TAMED status while on an excursion. Rename button uses a dedicated handler (not the generic `bindPetRename()`) since it may not be sitting in its default array slot while away.

**Save/load — the one genuinely tricky part of this feature:**
- Every other pet lives at a fixed `[region][index]` slot forever. The bird doesn't — it's temporarily elsewhere for up to 60s at a time, which matters if an autosave (every 10s) lands mid-trip. Handled by giving the bird a **permanent reference** (`birdPet` in `world.js`, independent of which array currently holds it) and saving/restoring it **separately** from the normal per-region arrays rather than trying to make the positional save format account for a pet that moves: `saveGameProgress()` filters any `type === 'bird'` entry out of every region's array and writes a standalone `stateMatrix.birdData` (label/level/foodEaten/waterEaten only); `loadGameProgress()` applies that directly to the always-present default bird object.
- **Deliberate simplification:** an in-progress excursion (which region, remaining timer, any live bee-speed boost) is **not** resumed across a reload — the bird always comes back home at rest, `excursionActive: false`. Given a 60-second window, the odds of a reload landing mid-trip are low, and correctly resuming (including re-finding and re-verifying which bees still have a boost flag that's actually theirs) added meaningfully more risk than the feature's value justified. Flagging this explicitly in case a future request wants true resume-on-load.
- One more small correctness fix that fell out of this: a bird that teleports between regions mid-frame (inside its own `update()` call) would otherwise flash for exactly one frame at its new region's coordinates while the canvas is still showing the region it just left, because `main.js`'s draw call for that frame was already dispatched based on the pre-teleport region. Added a `_justTeleported` one-shot flag, checked at the top of `draw()`, to skip that single frame cleanly.

**Verification method:** manual trace of the state machine (confirmed the array-splice-during-forEach doesn't skip sibling pets, since the bird is always pushed to — and therefore spliced from — the *end* of whichever array it's in) plus `node --check` on every touched file and an `index.html` div-balance/ID-existence pass. No automated test harness was built for this round (none of this session's turns have used one) — noting this plainly since the pre-2026-09-16-session entries below describe a `vm`-based harness that hasn't been maintained or re-run since.

---

### 2026-09-16 (7) — New screen: Character (name, level, live bonuses, perk checklist)

**Added:**
- **🧑 CHARACTER button**, positioned directly beneath 🎒 BAG. Opens a new full-screen overlay (`characterOverlay` in `index.html`, styled to match the existing Codex/Bag overlays) showing:
    - **Editable name** — `character.name` (new field, defaults to `'Player'`; existing saves without it get backfilled on load) via the same rename-input-plus-button pattern already used for pets.
    - **Current level.**
    - **Live active bonuses** — food/water, honey, fish, and coin % gained from pets, plus the manual-gather %, read straight from `getCharacterBonuses(character.level)`.
    - **Full Lv5–50 perk checklist** (`CHARACTER_LEVEL_PERKS`, new in `state.js`) with already-reached milestones shown in green with a ✓ — same visual treatment as a pet's perk checklist in `showPetDetail()`.
- Screen refreshes live while open (guarded by a visibility check inside the already-every-frame `updateUI()` from the cat feature), so leveling up mid-session with it open updates immediately.

**Changed (refactor, no behavior change):**
- **Extracted the character-level bonus formulas into a single shared function**, `getCharacterBonuses(level)` in `state.js`, returning `{ petFoodWater, petHoney, petFish, coin, manualGather }`. `entities.js` (pet foraging bonuses) and `world.js` (manual pickup multiplier) were both duplicating this logic inline — now both call the shared function instead. This was done specifically so the new Character screen's displayed numbers are structurally guaranteed to match what's actually applied in gameplay, rather than being a second copy of the thresholds that could silently drift out of sync after a future balance change.
- Verified byte-for-byte equivalent output before/after the refactor at every threshold level (1, 4, 5, 14, 15, 24, 25, 29, 30, 34, 35, 39, 40, 44, 45, 49, 50).

---

### 2026-09-16 (6) — New pet: Cat (Region 1)

**Added:**
- **New pet: Cat**, Region 1 alongside the dog, spawned 150px clear (dog at x=110, cat at x=260, both y=220). Tames at level 2, forages food/water autonomously — same generic wander/forage pipeline every other land pet uses.
- **Forage tiers** (`FORAGE_TIERS.cat`): +1/+1 base → +2/+2 (Lv5) → +3/+3 (Lv10) → +4/+4 (Lv15) → +5/+5 (Lv20). Level-1 requirement is 20 food / 20 water (`baseMap.cat = 40`, split 50/50).
- **10% chance per forage to double** whatever food/water was just granted (applied after the character-level bonus, so e.g. a Lv20 cat's +5 water becomes +10 on a double).
- **3% chance per forage to enter a "Schrödinger" state** — freezes in place, alternates between two visual states (upright / flipped-upside-down via a canvas rotation, plus a purple glow ring) until the player approaches within 70px, at which point the interact button switches from GIVE to PLAY. Pressing it opens a Dead/Alive picker (built dynamically, same technique as the whistle picker); the outcome is randomized 50/50 the instant the box is entered (not when guessed). Correct guess: +10 coins and a result toast. Either way, the box resolves and the cat returns to wandering.
- **`updateUI()` now runs every single frame** (previously only after discrete events like feeding) — needed so the PLAY button appears/disappears in real time as the player walks toward/away from a boxed cat, rather than lagging until the next unrelated event. Confirmed cheap enough (a handful of `textContent` writes) to not be a performance concern, but flagging the change since it's a new "hot path" addition.
- New sprite (orange body, dark stripes, triangular ears) — full-size and Codex mini-portrait versions.
- New Codex card, perk descriptions, and rename binding, following the existing per-pet pattern exactly.

**Verification method:** `node --check` on every touched file, `index.html` div-balance and ID-existence checks, and a manual trace confirming the PLAY-button proximity check only fires while `currentRegion === 1` (so it can't falsely trigger from another region).

---

### 2026-09-16 (5) — Pig mud-play was missing its Lv20 gate

**Fixed:**
- **Pig's mud-play trigger had no level requirement at all** — `if (Math.random() < 0.05) { this.state = 'mud_play'; ... }` could fire starting at level 1, contradicting both the intended design (confirmed by the person) and the pattern every other rare-bonus-state pet uses (dog's digging, chicken's egg-laying — both explicitly gated at `level >= 20`). Added the missing `this.level >= 20 &&` check.
- Updated the pig's mud-play line in the Codex perk checklist (`getPetPerkDescriptions()`) from `level: 1` to `level: 20` to match, so the in-game description isn't contradicted by the actual behavior.

**Consulted, no change made (per explicit request):** whether confining mud-play to only trigger while the pig is standing inside the *visual* mud patch (currently purely decorative — mud-play can trigger anywhere in the region) would look good. Traced the actual fill colors: the mud patch (`#5c4326`/`#3e2f1c`) is very close in hue/luminance to the splash particles' own colors (`#6b4226`/`#3e2723`), so confining it there would likely make the effect harder to see, not easier, without also brightening the particle palette. Left the roam area exactly as-is per the person's decision.

---

### 2026-09-16 (4) — Touch input: joystick multitouch + Codex portrait scroll-vs-tap

**Fixed:**
- **Joystick would jump toward the GIVE button (or stop responding) whenever both were held at once.** Root cause: the joystick's `touchmove` handler blindly read `e.touches[0]` on every move, assuming that index always referred to its own finger — with a second touch down elsewhere (GIVE), `touches[0]` can be *that* touch instead, so the handle would visibly drag toward wherever GIVE was. Fixed by tracking the joystick's own touch via its `identifier` (captured on `touchstart`, matched explicitly on every subsequent `touchmove`/`touchend`/`touchcancel`) instead of assuming array position.
- **Joystick could get stuck pushing a direction indefinitely after lifting the finger, specifically in the APK build (WebIntoApp wrapper).** There was no `touchcancel` listener at all — only `touchend`. WebView wrappers commonly fire `touchcancel` instead of `touchend` when a touch is interrupted, so the direction flags never got reset. Added `touchcancel` handling, plus `blur`/`document.visibilitychange` listeners as a last-resort safety net (mirroring the pattern the GIVE button's hold-timer already used) so the joystick can't get stuck even if no touch-ending event ever arrives at all.
- **Pets Codex portrait would instantly open the detail popup the moment you touched it to start scrolling the list**, because it opened on raw `touchstart`. Replaced with real tap-vs-scroll detection: tracks finger position/time from `touchstart`, and only opens the popup on `touchend` if the finger stayed within ~10px and released within ~500ms (a genuine tap); anything that moves further is left alone to scroll normally.
- Added `touch-action: none` to `#interactBtn` in `style.css` so the browser/WebView can't intercept that touch as a page-gesture candidate, for the same multitouch-stability reasons as the joystick's existing `touch-action: none`.

**Verification method:** manual trace of the touch event sequence for the specific reported repro (hold GIVE, then touch joystick) confirming the identifier-based lookup returns the correct touch regardless of array order; `node --check` on all touched files.

---

### 2026-09-16 (3) — Region 6 Pig Sty Codex cards, restored 1%→10% level-bonus amendment, honey/fish bonus never applied

**Added:**
- The 2 pig Codex cards (`viewPig1`/`viewPig2` + info/rename boxes) that the 2026-09-16 Pig Sty entry below had flagged as the one remaining manual `index.html` step — added once the file was actually provided.

**Fixed:**
- **The person's earlier amendment to the character-level bonus system (multiplier per level: 1% → 10%) had only partially carried over into the files provided this session.** Cross-referenced against the full 10-milestone spec (Lv5/15/35/45 +30% food&water, Lv10/30 +25% honey, Lv20/40 +25% fish, Lv25/50 +25% coin) and found the actual code only had 4 of the 10 milestones, at the old lower percentages (5%/10% food-water, 3% honey, 3% fish, 1% coin) — rewrote the block to the full cumulative-stacking table. Separately, `world.js`'s manual-pickup multiplier was still literally `character.level * 0.01` — bumped to `0.10` to match "1% to 10%".
- **Real bug found while fixing the above, unrelated to the amendment itself: `petHoneyBonus` and `petFishBonus` were computed every tick but never actually multiplied into the honey/fish grants** — `inventory.honey += dropCount;` and `inventory.fish += fishCaught;` used the raw values, silently ignoring both bonus variables entirely. Fixed both lines to apply their respective bonus multiplier. This means the Lv10/20/30/40 honey/fish perks had never actually done anything until this fix, regardless of the 1%-vs-10% question.

**Verification method:** `node --check` on both touched files; manually recomputed the cumulative bonus at every milestone level (5, 10, 15, 20, 25, 30, 35, 40, 45, 50) against the spec table.

---

### 2026-09-16 (2) — Bear honey feeding granted no XP

**Fixed:**
- **Feeding the bear honey manually didn't grant character XP.** In `executeContinuousFeed()` (`input.js`), every other pet's manual-feed branch calls `gainPlayerXP(1)` once per resource unit actually given (matching pickup's 1:1 ratio). The bear branch was different: `gainPlayerXP(1)` was nested inside the "did this feed cause a level-up" check, so XP was only granted on the rare tick where a honey unit happened to be the one that crossed the level threshold — not per honey unit fed. Since a bear needs 30+ honey to level up at low levels, this made bear-feeding XP feel completely broken in normal play. Moved `gainPlayerXP(1)` out of the level-up conditional so it fires every time a honey unit is actually consumed, exactly matching the food/water branch's structure.

**Audited (per request) — confirmed sound, no changes needed:**
- All 6 XP-granting call sites (egg/food/water pickup in `world.js`; bear/food/water manual feed in `input.js`) now grant exactly `gainPlayerXP(1)` per resource unit, unconditionally, with zero coupling to any multiplier.
- `manualFoodMultiplier`/`manualWaterMultiplier` (`1 + character.level * 0.01`, in `checkCollisions()`) only scale the *inventory amount* gained per pickup — they've never touched the XP grant, which stays flat 1:1 per pickup event regardless of level.
- The auto-forage multipliers (`petFoodWaterBonus`, `petHoneyBonus`, `petFishBonus`, `coinBonus` — computed from `character.level` at the top of `Pet.update()`) only scale resource/coin amounts for *passive* pet foraging. `gainPlayerXP` is never called from `Pet.update()` at all — auto-forage has never granted player XP, by design (only manual pickup and manual feeding do), so there was no bonus/XP interaction to be unsound there.

**Verification method:** New permanent vm-harness test: feeds the bear a single honey unit (well below its level-up threshold) and confirms XP increases by exactly 1 immediately, repeats 3x to confirm it's not a one-off, and confirms honey consumption still matches 1:1. All 42 tests across the full suite pass, no regressions.

---

### 2026-09-16 — Pet Detail overlay + Region 6: Pig Sty

**Added — Pet Detail overlay (request: click a Codex portrait for details):**
- Clicking/tapping any revealed pet portrait in the Codex now opens a detail screen showing the pet's name, level, current foraging yield (or honey capacity / fishing for bee/bear), and a full level-perk checklist with perks the pet has already reached shown in green with a ✓.
- New in `ui.js`: `showPetDetail(pet)` / `hidePetDetail()` (built dynamically in JS, same technique as the whistle picker) and `getPetPerkDescriptions(type)`, which derives the numeric yield milestones straight from `FORAGE_TIERS` (so it can never drift out of sync with the real numbers) and appends the non-numeric perks (digging, egg-laying, play minigame, mud-play, honey capacity, fishing speed) by hand.
- Click/tap handlers are wired inside `renderMiniPet()` and rebuilt on every render call — deliberately not bound once-and-cached, because the same element ID can render a locked placeholder object first and the real pet object later, and a stale closure would keep pointing at the placeholder.
- **Works immediately for all 6 existing pets with zero HTML changes** — the portraits already exist in `index.html`; this just adds a listener to them.

**Added — Region 6: Pig Sty:**
- New region with 2 pigs (pink `Pig`, grey `Mud Pig`), spawning food/water the same way Regions 1-3 do. Locked behind the same "tame all Regions 1-3 pets to level 2+" requirement as Regions 4-5 (not explicitly specified either way — flagged in case a different unlock condition is wanted).
- **Leveling:** 50 food / 30 water required at level 1 (an intentional 62.5%/37.5% split, not the usual 50/50 or elephant's 45/55 — added as a `pig`-specific case in `getLevelRequirement()` in `state.js`), scaling up with the same level^1.2 curve as every other pet.
- **Forage yield tiers** (`FORAGE_TIERS.pig` in `state.js`): +2/+2 base, +3/+2 at Lv5, +4/+3 at Lv10, +5/+4 at Lv15, +7/+6 at Lv20 — exactly as specified, verified against the table at every boundary level.
- **Autonomous foraging** once tamed (level 2+) required zero new state-machine code — pigs reuse the exact same generic wander/forage/whistled pipeline every other land pet already uses, just with their own entry in the forage-yield chain.
- **Mud-play minigame:** 5% chance per successful forage to enter a 5-second `mud_play` state (mirrors the dog-digging architecture exactly — mud splash particles spawn during the countdown via a new `mudParticles` array, coins awarded exactly once at the end): 2 coins, with a 5% chance to double to 4.
- **Spawn positioning:** the two pigs start 150px apart (their sprite size is 36px, so more than 2x clearance) — verified untamed pets (level < 2) don't move *at all* until tamed (existing `if (this.level < 2) return;` gate in `Pet.update()`), so this spacing guarantees zero overlap before taming with no new collision-avoidance code needed.
- New `createPig()` factory in `world.js`, following the same "one factory, used everywhere a pig is created" pattern as `createBee()`/`createBear()`.
- Full-size and mini-portrait pig sprites added (pink/grey via the same "accent color" trick the squirrel sprite already uses for its two color variants).
- Region 6 pig-sty background (straw ground, fence posts, muddy pit) added to `main.js`'s per-region draw block.
- **Region 6 dropdown option is injected via JS** in `main.js`'s startup sequence (only if not already present) — consistent with this project's "build it in JS, don't require an HTML edit" pattern. **No `index.html` change needed to reach the region.**
- `processSpawns()`'s food/water refill logic was generalized from a hardcoded `r <= 3` range to a `FOOD_WATER_REGIONS = [1, 2, 3, 6]` array, so future regions with food/water don't need another hardcoded range edit.
- Save/load required **zero pig-specific code** — the per-region array save format (from the 2026-09-15 bee fix) already generically covers any region, and since pigs are a fixed 2-per-region (not purchasable/variable like bees), they don't need the "reconstruct extras beyond the default slots" logic either. Verified directly: saved a leveled/renamed pig, reloaded, confirmed it round-tripped correctly.
- **One HTML addition is still needed** (optional, gameplay works without it): the pig *Codex cards* — portrait canvas + info box + rename input — need 2 new elements in `index.html`, since the existing Codex is built around fixed per-species element IDs (`viewDog`, `infoDog`, etc.) rather than being fully data-driven. A copy-pasteable snippet is in `PIG_CODEX_HTML.md`. Until added, pigs simply don't appear in the Codex grid (safe no-op — `updateCodexData()`'s pig block checks for the elements before writing to them).

**Verification method:** vm-harness tests added for: forage yield at every tier boundary (1, 4, 5, 9, 10, 14, 15, 19, 20, 25) matching the spec exactly; level-1 requirement is exactly 50/30; the two pigs spawn >2x their size apart with different colors; an untamed pig's position is provably unchanged after 50 update ticks; a tamed pig's mud-play session ends with the state back to `wander`, awards either 2 or 4 coins, and finishes with zero leftover particles; the Region 6 dropdown option exists after boot without any HTML; clicking a mini-portrait opens the detail overlay with the correct name and level; and a full save→reload round-trip of pig level/label. All passing, alongside every prior round's tests (no regressions).

---

### 2026-09-15 (3) — Per-pet whistle picker

**Added:**
- **Whistle button now lets you choose which pet to call when a region has more than one eligible pet.** Previously `whistleBtn` toggled every non-bee, level-2+ pet in the current region at once. Region 3 (Squirrel + Chicken) is the only region with this today, but the fix is written generically so it applies automatically to any future region with 2+ pets. Behavior:
    - **1 eligible pet in the region:** unchanged — one tap toggles Call/Return directly, button text flips between `WHISTLE`/`RETURN` as before.
    - **2+ eligible pets:** tapping `WHISTLE` opens a small picker overlay listing each eligible pet by name with its own Call/Return button, so you can call just the squirrel, just the chicken, or both independently. A Close button dismisses it; switching regions also auto-hides it.
- New functions: `showWhistlePicker(pets)` / `hideWhistlePicker()` in `ui.js`. Built dynamically in JS (same technique as `showLevelUpToast()` in `state.js`) rather than declared in `index.html` — **no HTML changes needed** for this feature.
- `input.js`'s whistle click handler now filters to `eligiblePets` (non-bee, level ≥ 2) first, then branches on `eligiblePets.length` to decide direct-toggle vs. picker.

**Verified:** vm-harness test confirms clicking whistle in Region 3 does *not* call both pets at once, that tapping one pet's picker button doesn't affect the other, that both can be independently called, that the picker is hidden on region switch, and that single-pet regions (dog, bear) are unaffected — no regressions on the existing behavior.

---

### 2026-09-15 (2) — Bee capacity/hive bug, bear whistle, save-format redesign, forage tier table

**Fixed:**
- **Purchased bees never capped out or dropped honey at the hive.** Root cause: `Pet`'s constructor never initialized `honeyCarried`, so it only existed on the one hand-built starter bee — every bought bee had `honeyCarried === undefined`, and `undefined >= maxCapacity` is always `false`, so bought bees never entered the `return_hive` state. Fixed by giving `Pet` proper defaults (`honeyCarried`, `targetFlower`, `fishingTimer`, `fishingActionTimer`) in the constructor itself, and adding a shared `createBee()` factory in `world.js` so every bee — starter or purchased — is built identically. Also gave `Pet` a real `setNextFishingCooldown()` method and a `createBear()` factory (previously the bear's cooldown was a one-off function property hand-attached only to the single hardcoded bear instance).
- **Bear ignored the whistle button.** `input.js` explicitly excluded `bear` (alongside `bee`) from whistle handling, and the bear's AI block in `entities.js` had no `whistled`-state case at all — even if whistled, it would fall through to normal wander/fishing logic. Removed the exclusion and added a `whistled` handler to the bear block, placed before the fishing-timer countdown so being called back pauses the fishing cycle rather than getting overridden by it. Bee stays excluded (it has its own hive-return autonomy and already no-ops gracefully on `whistled`).
- **Bees vanishing / merging into each other on refresh.** `saveGameProgress()` stored pets in an object keyed by `pet.type` — since every bee shares type `'bee'`, each bee saved overwrote the previous one under the same key, so only the last bee processed actually got saved. On load, the sole surviving default bee took on whichever bee's stats were saved last (visually: "the main bee disappears, a worker bee stays" — it's actually the same object, relabeled), and any bees beyond the one hardcoded default were never recreated at all, since `petsByRegion[4]` is a fixed literal reset on every page load. Redesigned save/load to store pets as a **per-region array** (positional), and load now recreates any purchased pets beyond the default slots via `createBee()`. A legacy read-path was kept for saves made before this fix, so existing dog/elephant/squirrel/chicken/bear progress isn't lost — bee data from before this fix couldn't be recovered, since it was already corrupted by the type-key collision.
- **`bagOverlay` / `openBagBtn` / `bagClose` / `spawnBeeBtn`** in `ui.js` are now explicit `const document.getElementById(...)` declarations instead of relying on the browser's implicit "elements with an `id` become global variables" behavior.

**Changed:**
- **Forage yield tiers converted to a lookup table.** The repeated `if (level >= 20) ... else if (level >= 10) ...` chains for dog/elephant/squirrel/chicken forage amounts (~70 lines) became a `FORAGE_TIERS` table + `getForageYield(type, level)` helper in `state.js`. To raise the level cap or tune balance, add/edit a row in the table — no conditional restructuring needed. Perk logic that isn't just a food/water number (dog digging chance, chicken egg-laying) stays as its own `if (this.level >= X)` check in `Pet.update()`, since a table row can't express "10% chance to trigger a different state."

**Verification method:** Since this round touched save data and cross-pet interactions, I built a lightweight browser-DOM stub using Node's built-in `vm` module (no external dependencies — network access wasn't available to install a real headless-browser package) and ran the actual 6 game files through it, simulating: buying 2 worker bees, a bee filling up and flying home to drop off honey, whistling the bear, saving, simulating a full page refresh, and loading — 19 assertions, all passing, including one confirming a save made in the *old* format still loads correctly. I also brute-force-compared `getForageYield()` against the original if/else logic at every tier boundary (levels 1, 4, 5, 9, 10, 19, 20, 25) to confirm byte-identical output.

---

### 2026-09-15 — Level-up freeze fix + code cleanup + file split

**Fixed:**
- **Blocking `alert()` on character level-up** was the root cause of two reported symptoms: (1) resources draining without granting XP, and (2) pets appearing to "auto-consume" resources with no player input. `alert()` freezes the JS thread and steals touch focus; if the player was mid-hold on the GIVE button when it fired, the button's `pointerup` event was often lost, leaving the feed-hold `setInterval` running indefinitely, while `gainPlayerXP()`'s `isLevelingUp` guard silently dropped XP during the freeze. Replaced with a non-blocking on-screen toast (`showLevelUpToast()`) and removed the XP-dropping guard.
- Added safety-net event listeners (`pointerup`/`pointercancel` on `document`, `blur`, `visibilitychange`) so the feed-hold interval can never get stuck regardless of how the release event is lost.
- **Dog digging awarded 2 coins instead of 1**, and its dirt-particle animation never rendered — the payout block was gated on `stateTimer <= 0`, which made its own internal "spawn particles while timer > 0" check permanently unreachable. Restructured so particles play during the countdown and the coin is awarded exactly once at the end.
- **`updateUI()`** had a misplaced closing brace that nested the character level/XP display update inside the `interactBtn` existence check — harmless today (the button always exists) but fragile. Fixed.
- Removed dead code: `Pet.giveResources()` and `handleInteract()` were both completely unreferenced (confirmed via full-repo search) — `executeContinuousFeed()` is the actual, correct feeding implementation. Kept, unused, `giveResources()` never granted XP, so it was a landmine for reintroducing the original bug if anything ever called it.
- Removed two copy-paste duplicate blocks: an empty duplicate `fishing_travel` state check (bear), and a duplicated elephant "approach → retreat" transition block in `executeContinuousFeed()`.
- Removed a no-op loop in `checkCollisions()` (Region 4 flower proximity check that did nothing).

**Changed:**
- Split the single `game.js` (2300 lines) into 6 files by responsibility — see File Architecture above. Verified via diff that the split reproduces the original file exactly (whitespace only difference), and that each file plus the full concatenation pass `node --check`.

**Not changed (flagged for later, intentionally left alone):**
- The dog/elephant/squirrel/chicken foraging code has a repetitive `if level >= 20/10/5/else` pattern (~70 lines) that could collapse into a lookup table. Correct as-is, just verbose — deferred to avoid bundling a risky refactor into a bug-fix pass.
- The `bagOverlay`/`openBagBtn`/`bagClose` implicit-global quirk described above.
- The region-lock alert (`"Region locked!..."`) still uses blocking `alert()`. Lower risk than the level-up one since it's a single click, not a held interaction, but worth revisiting for consistency.

---

### 2026-11-11 (83) — Update button, bone-font menu, Shop tabs, Christmas theme, Nutcracker tamer, Bag grid

**Changed, at the user's request:**
- **Settings > 🔄 Check for updates (testing)** (`updater.js`): fetches every file index.html loads (plus the font) and compares the browser's cached copy with what the site serves now. If any differ it lists them and **Update now** refreshes the cache and reloads (save untouched). In the Android app it just explains that updates come with a new APK. `account.js` was not edited: updater.js wraps `openSettingsMenu()`.
- **Emojis removed** from achievement names (cards + toast) and from all menu buttons. Menu words use the new bone-shaped font **JallBone** (`JallBone.ttf`, generated here, because Bonezkul/web fonts could not be downloaded) via `.boneLabel` (outline text + gradient fill). Colours: Menu white/grey, Pets light brown, Bag crimson, Tamers light blue, Shop grey, Perk Tree green, Tasks black, Achievements gold, Statistics blue/yellow/green/red, Help red. Bottom-bar buttons stay white with the same font. In-window headers (e.g. "PETS") still have their emoji.
- **Shop > Unlockables** now has sub-tabs **Regions / Pets / Themes / Tamers** (`shopSubTab`). New diamond purchases: theme **Christmas** (1 💎) and tamer **Nutcracker** (1 💎). Saved as `stateMatrix.extraUnlocks` + `activeTheme` (reset by the dev wipe).
- **Bag** items are now a grid of square tiles; a **Themes** section appears once a theme is owned (Classic + owned themes, tap to equip).
- **Christmas theme** (`christmas.js`): snow on the ground + falling snow in every region except 9 (incl. garden R10); Region 9: sugar-glider trees become Christmas trees with ornaments/star/gifts, a toy train replaces the beanbag (same footprint, so collision is unchanged), blinking light string, hanging ornaments, wreath, stockings. Background caches are cleared when the theme changes.
- **Nutcracker tamer** (`nutcracker.js`): 4 idle + 4 walk frames from the supplied sheet, selectable on the Tamers screen once bought. `Player.draw` now supports image-based models of any size.

**Tested** (Playwright 390x780): menu/bar fonts, shop tabs, buying both items, bag grid + equip, themed R1/R6/R9/R10, Nutcracker select/idle/walk frames, save/load, updater (no-change / changed / update-now).

**Phone test advised:** loading cover & bottom-bar font fit, Nutcracker size, snow performance on a low-end phone.

**Follow-up (83b), at the user's request:** the emojis in the window titles (Bag, Tamers, Shop, Perk Tree, Achievements, Statistics, Help, Tasks, Pets Codex) were removed too. All titles, plus REGIONS, now use the bone font (`.boneLabel.winTitle`, 34px) in the same colours as their menu buttons (Pets brown, Bag crimson, Tamers light blue, Shop grey, Perk Tree green, Tasks black with a light outline so it shows on the dark window, Achievements gold, Statistics multicolour, Help red, Regions cyan). Files: `index.html`, `style.css`.

**Follow-up (83c), at the user's request:** (1) `.boneLabel` outline was a `-webkit-text-stroke` (miter joins on the font's overlapping contours = jagged on phones); now a ring of 48 `text-shadow` offsets in `em` units (smooth, scales with size), with `text-shadow:none` on the `::after` fill layer. (2) Bone font sizes cut ~15% (buttons 30→25px, MENU 44→37, window titles 34→29). (3) **Pets button was unreachable**: `#menuButtonList` used `justify-content:center`, which pushes the first items above the scroll area when the list is taller than the screen; now `flex-start` (+ slightly smaller button padding). (4) Tasks colour lightened (grey gradient). Files: `style.css`, `index.html` (`style.css?v=3.6`).

### 2026-11-11 (84) — Frozen lake, snow placement, pixel-art Nutcracker

**Changed, at the user's request:**
- **Region 5 under the Christmas theme:** the lake is frozen (`christmasFreezeLake()`: ice gradient, cracks, shine, snowy rim; the dock stays visible) and the water obstacle is removed in `getRegionObstacles()` (world.js) when `isChristmas()`, so the player can walk across it. Fishing is unchanged.
- **Snow placement** (`christmas.js`): ground patches are now small and flat, and are only placed on open ground (`christmasPatchOk`: not in the back fence band y<78, not inside tree/other obstacle shapes). Regions 3, 4, 8 get snow caps clipped to the tree crowns plus a small drift at each trunk foot. No drifts along the top edge any more.
- **Nutcracker redrawn as a 16x24 pixel sprite** in the same format as the boy and girl (`PLAYER_PALETTE_NUTCRACKER` / `PLAYER_FRAMES_NUTCRACKER` in `nutcracker.js`; 2 idle frames incl. a blink, 4 walk frames, shared walk cycle). **To revert to the image-sheet version set `NUTCRACKER_PIXEL = false`** at the top of `nutcracker.js` (the sheet code is untouched).

Files: `world.js`, `claude/christmas.js`, `claude/backgrounds.js`, `claude/nutcracker.js`, `CHANGELOG.md`.

### 2026-11-11 (85) — Bottom-bar buttons + top bar

**Changed, at the user's request:** bottom-bar labels now have the same smooth em-sized text-shadow outline as the menu (no more jagged 1.5px offsets); all bar buttons use 15-16px, and 7+ letter labels on the main action button (DEPOSIT / COLLECT) get `.longLabel` (13px, toggled in `updateUI()`), so DEPOSIT fits. Top bar: the 🍪/💧 emojis before Food/Water were removed, and it is now a 3-column grid (resources left, level badge exactly centred, settings right). Files: `style.css` (`?v=3.7`), `index.html`, `ui.js`.

### 2026-11-14 (86) — Bottom bar with five buttons

When the blue GIVE button appears beside TAKE / DROP (sugar gliders, Region 9) the bar now gets class `fiveButtons` (set in `updateUI()`), and `style.css` shrinks the lettering to 11.5px (10.5px for 7+ letter labels) so REGIONS / WHISTLE fit. Files: `ui.js`, `style.css` (`?v=3.8`), `index.html`.

### 2026-11-20 (87) — Wisdom Potion +200%

`getXPMultiplier()` (state.js) is now x3 while the Wisdom Potion is active (was x1.5); shop text reads "Increases the exp the character gains by 200% (triple)". Price (500) and duration (3 min) unchanged. Note: this speeds up character levels / the Perk Tree for anyone who uses the potion; the balance simulation does not model the potion, so its numbers are unaffected. File: `state.js`.


### 2026-11-20 (88) — Pet level cap simulation, pixel Region 10, helper Drone

**Simulation only (not in the game):** pets capped at the player's level. All pets Lv50: 27:12 -> 37:55 (active, no flowers), 19:37 -> 30:09 (12 flowers); casual 27:43 -> 46:50 / 20:07 -> 39:09. Details in `balance/LEVEL_CAP_SIMULATION.md`; `sim2.js`/`run2.js` take `CAP=1`.

**Region 10 redo:** the garden ground is now a cached pixel-style background (`bgBuildGarden` in `backgrounds.js`, registered as region 10; speckled lawn, blades, clover, meadow flowers, flagstones, leafy hedge, plank-framed bed with corner posts) like regions 1-9. `main.js` blits it with `drawRegionBackground(10)` (the Christmas overlay is applied by the cache) and still draws the 12 live plots per frame. The old per-frame `drawGardenBackground()` in `world.js` is now unused.

**Drone (new `drone.js`):** left-side DRONE button (appears once any pet reaches Lv50, saved). Tap = 5 minutes of flight (placeholder: `DRONE_AD_HOOK()` is where the rewarded ad goes later); button shows the countdown. The drone works through regions 1,2,3,5,6,7,8,9,10 in turn, even off-screen: fills feeder boxes from the player's food (up to capacity), collects Region 3 eggs (egg + 1 XP + Easter task, like the player), waters thirsty (matured, unwatered) blooms from the player's water. Drawn as a pixel sprite when it is in the region you are viewing. Time left is saved (`stateMatrix.drone`). Hooks: `tickShopBuffs` -> `tickDrone`, `main.js` -> `drawDrone`. Files: `drone.js`, `index.html`, `style.css` (`?v=3.9`), `state.js`, `main.js`, `backgrounds.js`.

### 2026-11-20 (89) — Top-left HUD: smaller drone icon + buff icons

The drone button is now just a small pixel icon (no "DRONE" word; the 5:00 countdown shows under it only while flying). It lives in a new top-left stack `#leftHud` that moves down automatically under the tracked-task text when a task is tracked. Running shop buffs (Cake, Wisdom Potion) show in the same stack as icon + time only (`updateLeftHud()` in `drone.js`). The shop no longer shows the countdown for those buffs (it says "Active"). Files: `drone.js`, `index.html`, `style.css` (`?v=4.0`), `ui.js`.

### 2026-11-20 (90) — Drone timer fix, garden bonus Region 10 only, achievement popup, perktree.js, faster levelling

- **Drone countdown stuck:** the button's refresh ran at the END of `tickDrone()`, which returns early while the drone idles/waits, so the label froze for stretches. The refresh now runs right after the timer ticks (`drone.js`).
- **Garden bonus line:** the "🌸 Garden bonus" text is only drawn in Region 10 now (`main.js`).
- **Achievement popup:** `tickAchievementReady()` (state.js, called from `tickShopBuffs`) checks about once a second and shows the existing blue toast ("🏆 <title> level N reached! +X 💎 waiting") the first time a tier becomes claimable. Non-blocking, fades after ~3 s. Tiers already waiting when the game loads are not re-announced. Claiming is still manual.
- **Perk tree in its own file:** `perktree.js` (loads before `state.js`; script tag added to `index.html`) holds `PERK_TYPES`, `PERK_TREE_LAYOUT`, `PERK_TREE`, `PERK_BY_ID`, with an edit guide at the top. Nothing else changed in how perks work. `balance/sim2.js` now reads it too.
- **Faster levelling:** `CHARACTER_XP_STEP` 6 -> 4 (Lv20 needs ~72k XP instead of ~104k). Simulated level at 2 h: casual L16 -> L19, active L18 -> L22. Whole-game time is unchanged (~27 h) because pets, not character level, set it.

Files: `perktree.js` (new), `state.js`, `index.html`, `main.js`, `claude/drone.js`, `balance/sim2.js`, `CHANGELOG.md`.

### 2026-11-20 (91) — Drone marker on the Regions screen

While the drone is flying, the Regions screen shows its small pixel icon in the top-right corner of the card of the region it is in (while travelling: the region it is heading to). `updateRegionsDroneBadge()` (`drone.js`) refreshes it 4x a second, also while the window is open; `buildRegionsWindow()` (`ui.js`) tags cards with `data-region`. CSS `.regionDrone` (`style.css`, now `?v=4.1`). Files: `drone.js`, `ui.js`, `style.css`, `index.html`, `CHANGELOG.md`.

### 2026-11-22 (92) — Unlock effects

New `unlockfx.js` (script tag in `index.html`, after `drone.js`): `playUnlockFx({icon,title,sub,big})` = gold flash + pixel confetti/sparkle burst + pop-in "UNLOCKED!" banner (~2.4 s; small version ~1.5 s with the banner higher up). Never blocks input, sits above every menu screen, queues when several unlocks happen together. Hooked into: regions and shop pets (`buyUnlockable`), themes and tamers (`buyShopExtra`), perks (`unlockPerk`, small), feeder upgrades (`buyFeederUpgrade`, small), and the Drone unlock (`droneCheckUnlock`, replaces its old toast). Files: `unlockfx.js` (new), `state.js`, `ui.js`, `claude/drone.js`, `index.html`, `CHANGELOG.md`.

### 2026-11-22 (93) — Settings: Wipe local data

New `wipe.js` (loaded after `account.js`; `account.js` itself is unchanged): it wraps `openSettingsMenu()` and adds a red "🗑️ Wipe local data" button under Account / Developer. After a confirm dialog it deletes this device's save and its safety copy and reloads into a brand-new game. The cloud save is never deleted or overwritten. If the player is signed in, the device is signed out locally first and its one-device lock is released (lock fields only, no save data is sent), because otherwise the fresh game's autosave would overwrite the cloud save. Afterwards the player signs in again and loads the cloud save as normal (Account -> sign in -> USE CLOUD; with no local save it loads automatically). Not signed in: the dialog warns that nothing can be recovered. Files: `wipe.js` (new), `index.html`, `CHANGELOG.md`.

### 2026-11-28 (94) — Account deletion, Android back button, privacy policy + delete-account pages

**Added**
- **Settings > ❌ Delete account & cloud data** (signed-in players only, in `wipe.js`): asks for the password again, signs in fresh to prove it, deletes the Firestore document `saves/{uid}`, then the Firebase login (`accounts:delete`), then signs out locally and reloads. The save on this device is kept. Wrong password / no internet changes nothing (error toast). Order is save first, login second.
- **Settings > 📄 Privacy policy** button opens `PRIVACY_POLICY_URL` (top of `wipe.js`, assumed `https://krisgunns.github.io/Leisure-game/privacy.html`).
- **`backbutton.js`** (new, loads after `unlockfx.js`): Android BACK closes the top-most open dialog/screen first; the tutorial pop-up swallows BACK (OK closes it); fishing gives up the line; with nothing open the first press shows "Press back again to exit" and a second within 2.5 s saves and exits. Uses the Capacitor App plugin if installed (`@capacitor/app`), otherwise a history trap. `window.jallHandleBack()` exists for testing.
- **`privacy.html`** and **`delete-account.html`** (new static pages; placeholders for name/email/date must be filled in).

**Verified:** Playwright with mocked Firebase calls (right password: sign-in, DELETE doc, delete login, signed out; wrong password: nothing deleted) and back-button stack order. Not tested against real Firebase.
**Phone test advisable:** back button and account deletion (use a throwaway account).
**Files:** `wipe.js`, `backbutton.js`, `privacy.html`, `delete-account.html`, `index.html` (one script tag), `ROADMAP.md`, `CHANGELOG.md`.

### 2026-11-28 (95) — In-game privacy policy, sign-out restores the phone's own save

**Added**
- **`policy.js`** (new): a full-screen Privacy Policy shown on first launch. ACCEPT stays locked ("Scroll to the end to accept") until the player scrolls to the bottom; acceptance is remembered (`POLICY_KEY`, bump `POLICY_VERSION` to ask everyone again). **Settings > 📄 Privacy policy** now opens the same screen in read-only mode (Close button). BACK is ignored on the first-run screen and closes the review screen. Fill the three constants at the top (`POLICY_CONTACT`, `POLICY_DEVELOPER`, `POLICY_DATE`) and keep the text in sync with `privacy.html`.
- **`guestsave.js`** (new, after `wipe.js`): fixes save duplication. Signing in / creating an account first stashes the save kept on the phone; every sign-out (Sign out button, lost session to another device, Delete account) puts that stash back and reloads, so an account's progress no longer stays on the phone to be linked to another email. A failed sign-in discards the stash. Wipe local data clears the stash. Accounts signed in before this update have no stash, so their first sign-out behaves as before (local save kept).
- Lost-session sign-out now reloads the game (after OK, or after 20 s) so the restored save is actually loaded.
- Delete account text now says the device returns to its pre-sign-in save.

**Known limit:** the phone's own (guest) save can still be uploaded into an account when it is first linked, so one guest save can seed one account, then be linked to another later. Fully closing that needs the guest save to be cleared on first link (say if wanted).
**Verified:** Playwright (policy lock/unlock/accept, BACK behaviour, guest stash/restore/fail/legacy). **Phone test advisable:** sign in, play, sign out; the phone should show its pre-sign-in progress; then sign into a second email and check it does not receive account 1's progress.
**Files:** `policy.js`, `guestsave.js`, `wipe.js`, `backbutton.js`, `index.html`, `ROADMAP.md`, `CHANGELOG.md`.
