# Demo projects and their coin matrices

Skein ships with three demos on the Welcome screen (**Try a demo**). The first two track the player's
money in one world variable, `Player.Coins`, with **Show in Play** switched on, so the live
amount sits at the top of the Play panel.

The two demos handle money in the two common ways:

- **The Coffee Order lets you try.** Every item is on the menu whatever you have. A condition
  after the choice checks the price: if you can pay, the reply spends the coins; if not, Pip
  says what it costs and what you've got, and a jump takes you back to choose again.
- **The Museum Heist locks.** A priced choice has a **Requires** of `Player.Coins >= price`.
  When the player can't afford it, Play still lists it, greyed out with a lock and the
  requirement it needs.

Either way each choice point has at least one free option, so a player is never left with
nothing to pick.

The tables below were produced by playing the exported demos through Skein's reference runtime.
Regenerate the demos with `npm run make:demos`.

## Pictures

All three demos show portraits and images (Phase 10). The art is original, drawn for the demos
as SVG in [`scripts/demo-art`](../scripts/demo-art) and rendered to small 256 px WebP files,
which `npm run make:demos` embeds in the demo files.

- **The Coffee Order:** Pip and You have portraits, shown on their lines, in Play and in
  the script view. Pip also has a picture of the café counter on her image strip.
- **The Museum Heist:** the whole crew, Madame Vex and Gustav have portraits. So do the
  blueprints, the Jade Monkey, the Grand Gallery and the getaway van, but Item and Location
  templates leave **Portraits on nodes** off, so theirs show in the explorer and on their
  sheets, never on lines. One picture, an early sketch of the van, isn't on any entity:
  Problems lists it as a note, so **Delete unused** has something to tidy.
- **The Lantern Road:** Wren, Captain Maren, Old Tamsin and Brannoc have portraits, shown
  on their lines. The two foes have portraits too, in the explorer and on their sheets (the
  fight's lines are narration, so no portrait shows on them).

## The Coffee Order (simple)

You start with **5 coins**. After each order Pip asks "Anything else?" (and tells you how many
coins you have left, with `{Player.Coins}` in the line) and the flow loops back to the menu,
so you can keep buying until the coins run out.

**First order, then "And…".** Each choice on the menu leads to a condition, `Seen.AnythingElse`:
Pip's "Anything else?" line carries the tag `AnythingElse`, so once she's asked it you say
"And one of those ginger biscuits." Your first order is said plainly: "One of those ginger
biscuits, please." The choice's text and settings sit on the connection from the menu, so
a choice can lead to a condition as well as a line.

**Ordering something you can't afford.** Each priced item goes through a condition,
`Player.Coins >= price`. On **true**, Pip serves it and her line's effects spend the coins. On
**false**, Pip tells you the price and how many coins you have (nothing is spent) and a jump
takes you back to the menu. Her "too dear" line is tagged (`FlatWhiteTooDear`,
`CocoaTooDear`, `BiscuitTooDear`), and the item requires `not Seen.<tag>`, so once she's told
you, it leaves the menu: your coins only go down, so asking again couldn't change her answer.
Water is free but **Only once**. Together these mean every path through the café reaches an
ending (Explore confirms it: 2,670 paths, every node reached).

**Menu, by coins in your pocket**

| Coins | Flat white (4) | Hot chocolate (3) | Ginger biscuit (1) | Just water (free, once) | That's everything |
| --- | --- | --- | --- | --- | --- |
| 5 | served | served | served | ✓ | ✓ |
| 4 | served | served | served | ✓ | ✓ |
| 3 | "too dear" | served | served | ✓ | ✓ |
| 2 | "too dear" | "too dear" | served | ✓ | ✓ |
| 1 | "too dear" | "too dear" | served | ✓ | ✓ |
| 0 | "too dear" | "too dear" | "too dear" | ✓ | ✓ |

**Leaving** ("That's everything"): a condition checks `Player.Coins >= 1`.

| Coins left | What happens | Ending |
| --- | --- | --- |
| 3 or more | The tip jar: **Drop a coin in the jar (1)**, **Drop in a handful (3)** or **Not today** | "You're a star…", "Three whole coins? Free refills for life." or "Enjoy! See you tomorrow." |
| 1 or 2 | The same three; a handful gets "That's sweet, but you've only got 1. A coin's plenty, honestly." and back to the jar (where the handful is now gone) | "You're a star…" or "Enjoy! See you tomorrow." |
| 0 | No tip offered | "Pockets empty? Come back tomorrow…" |

Example spends from 5 coins: flat white + biscuit (0 left, no tip); hot chocolate + biscuit +
tip (0 left); three biscuits + tip (1 left); a biscuit + a handful in the jar (1 left).

## The Midnight Museum Heist (advanced)

The crew starts with **5 coins**. `Heist.Alarm` is also shown in Play.

**Priced choices**

| Where | Choice | Cost | Requires | Effect |
| --- | --- | --- | --- | --- |
| 1 · The Plan | Buy Juni a coffee | 1 | Coins ≥ 1, Juni's trust < 2 | Juni trusts you more, so the bluff in The Heist works |
| 1 · The Plan | Buy cat treats | 2 | Coins ≥ 2, no treats yet | Unlocks "Roll a cat treat" in The Heist |
| 2 · The Heist | Slip Gustav a bribe | 4 | Coins ≥ 4 | Silent; Gustav trusts you, which unlocks the Robin Hood ending |
| 3 · The Getaway | Pay the car wash | 2 | Coins ≥ 2 (only when the sirens start) | Guaranteed escape: the Hidden in Plain Suds ending |

Free options at every step: tiptoe past Biscuit, bluff Gustav, floor it with Bruno.

**What you can afford in The Heist, by what you bought in The Plan**

| Bought in The Plan | Coins left | Bribe (4) | Cat treat | Tiptoe | Bluff |
| --- | --- | --- | --- | --- | --- |
| Nothing extra | 5 | ✓ | 🔒 no treats | ✓ | ✓ (fails: alarm) |
| Coffee | 4 | ✓ | 🔒 no treats | ✓ | ✓ (works) |
| Cat treats | 3 | 🔒 | ✓ | ✓ | ✓ (fails: alarm) |
| Coffee and cat treats | 2 | 🔒 | ✓ | ✓ | ✓ (works) |

The 4-coin bribe and the 2-coin treats can't both be bought from 5 coins: that's the
budget decision the demo is built around.

**Endings**

| Ending | How you get there |
| --- | --- |
| Clean Getaway | Quiet heist (alarm under 3), then hand the monkey to Madame Vex (+50 coins) |
| Robin Hood | Quiet heist where Gustav trusts you (bribe or a successful bluff), then return the monkey |
| Hidden in Plain Suds | Sirens, and 2+ coins left to pay the car wash |
| Close Shave | Sirens, floor it, and Bruno's nerve is 4+ (a pep talk in The Plan) |
| Caught | Sirens, floor it, and Bruno's nerve is under 4 |

## The Lantern Road (a gamebook)

An original, short gamebook in the spirit of the choose-your-path books with a die and a
stat sheet. You are Wren, a lantern-bearer of the Watch, carrying a letter to Greyford
Tower: if the beacon isn't lit by dawn, the valley wakes to the Hollow-born. Play
**1 · The Forest**; jumps hand off to **2 · The Ford** and **3 · The Watchtower**.

What it shows that the other demos don't:

- **A skill chosen at the start.** Tracking, Healing, Stealth, Sixth Sense or Swordcraft
  sets a switch (`Skill.Tracking`…) that later choices require.
- **Dice.** Each round of a fight is a Condition node with `chance(50)`, or `chance(70)`
  with Swordcraft. Wading the river is `Road.Footing = roll(1, 6)`, then `Road.Footing >= 3`.
  Play rolls from a seed; Explore tries every outcome and weighs the endings by their odds.
- **One fight, written once.** **Combat** (under Shared scenes) is played from every fight
  by a **Play flow** node. Just before it, an instruction sets `Combat.Foe` (a reference to
  a Foe entity, which `{Combat.Foe}` in a line shows by name) and `Combat.FoeHits`.
  *Raise the lantern high* requires `not Seen.LanternFlare`: it works once in the whole
  journey, whichever fight you spend it in.
- **Chapters that hand off.** A jump with a flow as its target carries on at that flow's
  start, so Play and Explore follow the whole book from the first chapter.
- **Visits.** The campfire hub is tagged `Campfire`; what you find there depends on
  `Visits.Campfire` (0, 1, or 2 and more).
- **Frames.** Each chapter's scenes (*The Captain's orders*, *The fallen oak*, *The
  campfire*…) are boxed and labelled.
- **A translation in progress.** Written in US English, translated into British English:
  four texts final (including Brannoc's Bio, a Translatable property), one draft, one
  outdated (translated from an earlier wording of Wren's promise), the rest not yet. *2 ·
  The Ford* has a 160-character limit.

**Endings** (Explore from 1 · The Forest: 6,799 paths, every one ending)

| Ending | How you get there | Share |
| --- | --- | --- |
| The beacon burns | Reach the gate in time and get in: the Captain's letter, Tamsin's password (take the ferry) or Stealth | 37% |
| Locked out | Reach the gate in time with no way in (the river took the letter, and you waded) | 30% |
| The lantern goes out | Endurance reaches 0: a lost fight, or a fall in the river when already hurt | 19% |
| A grey dawn | Lose time twice on the way: the bramble without Stealth, a rest, a long story for Tamsin | 14% |

Shares count every choice as equally likely and dice by their odds.

**Ways across the ford**

| Way | Needs | Cost |
| --- | --- | --- |
| Pay with a herb | A herb (Healing starts with one; the deer trail gives one) | The herb. Tamsin tells you the tower password on the way |
| Tell her a story | You took the old road (`Seen.OldRoad`) | 1 delay. Tamsin tells you the password |
| Wade across | Nothing | Roll 1–6: on 1 or 2 the river takes 3 Endurance and the letter |
