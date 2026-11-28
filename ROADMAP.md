# JALL — Roadmap & Play Store release checklist
Last updated 2026-11-28 (entry 95). Back button confirmed working in the browser; APK not yet tested. Planning notes only: nothing here is implemented unless the CHANGELOG says so.

## 1. Outstanding before a full Play Store release

**Owner's known items**
- Pet + tamer animation testing (may become a design overhaul; we adapt).
- Rewarded ads (see section 2) — SDK + consent + the drone hook (`DRONE_AD_HOOK()` in `drone.js`).
- A real use for diamonds (section 3) — currently earned from achievements/tasks, spent only on the Christmas theme + Nutcracker tamer.
- Phone tests for entries 89-93 (HUD/drone icon, achievement popup, Regions drone marker, unlock effects, wipe-local-data): **DONE, all working (2026-11-28).**
- **Pending phone tests (entry 94):** Android BACK button (closes screens one at a time; "press back again to exit"; fishing gives up the line) and Delete account with a throwaway account (cloud save + login really disappear; can create the same email again).
- **Pending phone tests (entry 95):** first-run policy screen (locked until scrolled, accept, never shown again) and sign-out restoring the pre-sign-in local save.
- Needs the owner (also fill the 3 constants at the top of `policy.js`): fill the `[YOUR NAME]` / `[YOUR CONTACT EMAIL]` / `[DATE]` placeholders in `privacy.html` and `delete-account.html`; confirm they are published at https://krisgunns.github.io/Leisure-game/ (that URL is an assumption from the repo name).

**Play Console / policy (verify each against the current Google Play policy pages before submitting)**
1. Developer account + identity verification. If it is a *personal* account created recently, Google has required a **closed test (about 12+ testers for 14 days)** before production access — start this early, it is a fixed-length wait.
2. **Android App Bundle (.aab)**, signed; **keep the upload keystore backed up** (losing it = trouble). Use Play App Signing.
3. **Target API level** must meet the current minimum (Capacitor/Android Studio update). Re-check every year.
4. **Privacy policy URL**: **DRAFTED (entry 94, `privacy.html`)** - fill placeholders, publish, paste URL in Play Console; have it re-read when ads are added (section 4 of the policy is a placeholder). Not legal advice.
5. **Data safety form** — declare email (account), device/advertising IDs (ads SDK), game progress (cloud save).
6. **Account deletion:** **BUILT (entry 94)** - Settings > Delete account & cloud data (password re-check, deletes `saves/{uid}` + Firebase user) and web page `delete-account.html`. Still to do: paste the page URL into Play Console > App content > Data deletion, and phone-test it once.
7. **Content rating questionnaire (IARC)** and **target audience**. **Decided: target audience 13+** (not under-13, so no Families policy). Answer the IARC questionnaire honestly (cartoon pets, no violence/gambling/user chat) and mark ads as present once they exist.
8. **Ads consent:** UMP / consent form for EEA/UK, ad-content rating filter, "contains ads" label.
9. Store listing: 512x512 icon, 1024x500 feature graphic, 2-8 phone screenshots (consider a 7" tablet set), short + full description, category, contact email.
10. Adaptive launcher icon + splash screen, app name, versionCode/versionName process.

**Technical hardening**
- **Firestore security rules:** only the signed-in owner may read/write their own `saves/{uid}` (confirm in the Firebase console); restrict the Web API key (Android package + allowed APIs).
- ~~Back button~~ **BUILT (entry 94, `backbutton.js`)**; for it to exit cleanly the APK needs the Capacitor App plugin (`npm i @capacitor/app && npx cap sync`). Still open: pause/resume handling, orientation lock, safe-area/notch check on several phones.
- Performance + memory on a low-end Android (no device available: use Android Studio emulator with a low-spec profile, Play Console pre-launch report / Firebase Test Lab, and Chrome DevTools CPU throttling; watch Android vitals after a closed test) (cached region backgrounds, confetti, many pets) and battery use.
- Offline behaviour of cloud save (already tolerant; test airplane mode).
- Crash/error reporting (Firebase Crashlytics or similar) so post-launch problems are visible.
- Save integrity: saves are plain JSON in localStorage. Fine for a casual single-player game; **not safe for any competitive/leaderboard mode** (see section 5).
- Audio: the game has no sound/music. Not required, but a small SFX set (unlock, level-up, coin) would help store reviews/retention.
- Delete/hide the dev console code word from the release build (or make it debug-only) and remove the "Check for updates (testing)" updater button.
- Uninstall/clear-data warning: players without an account lose progress; consider a first-run nudge to create an account.
- Final balance pass after the XP change (entry 90) and after any diamond-priced content.

## 2. Ads (store for later — not to be implemented yet)
All rewarded (player opts in), via one wrapper `showRewardedAd(placement, onReward)` so the SDK (AdMob) is swapped in one place. Placeholder behaviour until then: grant the reward immediately, as `DRONE_AD_HOOK()` does.

| Placement | Reward | Notes |
|---|---|---|
| Drone (exists as placeholder) | Drone flies 5 min | Hook already in `drone.js` |
| Honey boost | e.g. hive honey x2 / bees +50% for 5-10 min | Honey is the hardest resource, matches earlier plan |
| Pet speed boost | Cake-style +50% pet speed/foraging for 3-5 min | Reuse the Cake buff plumbing (`shopBuffs`, top-left chips) |
| Panda Bamboo Fever | Watch to double the coin payout | Offer on the result toast; show the "x2" button for ~5 s |
| Daily ad video | 10 💎 once per day | Real-clock `lastDailyAt` in the save; reset by calendar day, store server-time if possible |

Guard rails: per-placement cooldowns (so ads can't be farmed), a daily cap, never block gameplay with interstitials, show the reward the ad will give *before* the ad plays, and reward only inside the SDK's "earned reward" callback. Daily 10 💎 is a meaningful source: re-check the diamond economy (section 3).

## 3. Diamonds — sinks to consider
Current sources: achievements, tasks, **gold -> diamonds at 1000:1 (Shop > Sell)**, future daily ad / possibly purchases.
Current sinks: Christmas theme (1 💎), Nutcracker tamer (1 💎).

Ideas: **premium pets (below)**, pet/tamer **skins** (only once the animation direction is settled), more themes (one per season/event), **drone upgrades** (longer flight, faster, carries more, also picks honey), garden plots/auto-water, extra feeder tiers, buff bundles (Cake/Wisdom Potion for 💎), name change / cosmetic name colours, Blitz entry tickets (section 5).

**Economy flag:** because gold sells for diamonds at 1000:1, a "diamond-only" 500 💎 pet is really a 500,000-gold pet. Decide: (a) keep it (diamonds are just a gold-gated currency), (b) remove/raise the gold->diamond rate and make diamonds only come from achievements, tasks, ads (and optionally real money), or (c) let premium pets be bought only with diamonds that cannot be bought with gold. If real-money diamond packs are ever sold, option (b)/(c) is required and Google Play Billing must be used.

## 4. Premium (diamond) pets — suggestions
Design rules so they feel worth 100-500 💎: (1) arrive **already tamed**; (2) a **unique mechanic** no existing pet has, not just bigger numbers; (3) a **visible, animated** signature moment; (4) a modest **passive that helps the whole zoo**; (5) their own XP/level track (e.g. 25 levels, a clear final upgrade) so they stay interesting; (6) tier by power: Rare 100 / Epic 200 / Legendary 500. Put them in a new **"Sanctuary" region (Region 11)** or let them live in any region.

| Pet | Tier / cost | Signature ability |
|---|---|---|
| **Capybara** | Rare, 100 💎 | "Zen": every pet in its region moves/forages +10% faster (stacks with the squirrel's boost only partly). Calm, passive, cute. |
| **Snapping Turtle** | Epic, 200 💎 | Lives at the Region 5 lake. Slow, but every ~60 s "snaps" a big catch (fish x several, bonus chance of a golden fish for coins); armoured: never hungry-freezes. Works with the bear's fishing. |
| **Wolverine** | Epic, 200 💎 | Coin hoarder. Digs like the dog but unearths stashes (large coins, small chance of a seed/soil bag); "Rage" every few minutes: 20 s where it moves 2x and doubles its payouts. |
| **Honey Badger** | Legendary, 500 💎 | "Fearless raider": raids the Region 4 hive on a timer and returns extra honey (bees are unharmed), immune to starvation, and when *any* pet's hunger hits 0 in its region it "bullies" the feeder open once. Honey is the scarce resource, so this is the headline premium pet. |
| **Black Panther** | Legendary, 500 💎 | "Night Hunt": roams every region (like the bird) and every ~2 min leaps on prey for coins + a rare drop (egg/fish/banana/honey in bulk). Tiny, **capped** chance of 1 💎 (e.g. max 3 per day) so diamonds can never be farmed past a ceiling. |
| *(extra)* **Kitsune Fox** | Legendary, 500 💎 | Spirit orbs: after each forage a small chance to turn the item into a random other resource; unlocks a unique 9-tail visual at max level. |

Balance notes: give each a level curve costing a mix of resources (feeds the economy rather than bypassing it); simulate with `balance/` before pricing; avoid anything that makes *other* pets obsolete or that generates diamonds without a cap.
Art note: they need the final animation style, so decide the pet-animation direction first.

## 5. Longevity: "Blitz" weekly race mode (post-release)
Idea: a separate fast-forward ruleset (e.g. 24-hour or 2-hour sprint) where players race to hit a goal (all pets to level X, reach N coins...) and are ranked weekly; rewards diamonds/gold/exclusive cosmetic.
Requirements to think about when the time comes (hold until the main game has real players and feedback):
- **Server-side authority/validation** — a client-side localStorage save can be edited, so a ranked mode needs server checks or at least plausibility checks and a leaderboard in Firestore/Cloud Functions.
- A **fresh isolated save slot** for each Blitz run (never touches the main save).
- Fixed seed/ruleset per week so everyone races the same thing; a clock based on server time.
- Fairness vs. ads/boosts/diamond purchases (probably disable them in ranked or give everyone the same).
- Needs sign-in; reuse the existing Firebase account.
- Moderation/anti-cheat, name filter, season rewards, and cost (Firestore reads/writes at scale).
Decision gate: only after launch metrics (retention, completion time) and player feedback.

## 6. Suggested order
1. Phone-test entries 89-93 -> fix findings.
2. Finalise animation direction (pets + tamers).
3. Compliance work: privacy policy, **account deletion**, Firestore rules, data safety, content rating/audience.
4. Start the closed test early (fixed 14-day wait).
5. Diamond economy decision (gold->diamond question), then wrapper `showRewardedAd()` + placeholders for the 4 new ad slots.
6. Premium pets + skins (after animation), Sanctuary region.
7. Store listing assets, release build, production.
8. Post-release: ads live, daily reward, Blitz.
