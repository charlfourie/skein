# Changelog

What's new in Skein, newest first. Dates are when the work landed on `main`.

## Unreleased

### Fixed
- Text you were still typing is no longer lost when you save with Ctrl+S, select something
  else, open Export or Play, or close the project with the cursor still in the field. A
  comment you haven't sent and a scene you pasted are kept too.

## 2026-12-21 · 0.11.1 · Skein on a phone

Read, play and edit a story on your phone. No format change: projects open in 0.11.0 and
0.11.1 alike.

### Added
- **A phone layout.** On a narrow screen the editor shows one pane at a time, with tabs
  along the bottom for the explorer, the flow, Play and details, instead of squeezing three
  columns side by side. Select a node for **Edit**, **Add next**, **Delete** and **More**;
  **+** adds one. Swiping pans even when it starts on a node: only a selected node moves.
  Big flows open on their first start node at a readable size. **Back to flow** at the top of a node's details returns to the canvas.

### Changed
- On touch screens, buttons that used to appear on hover are always there, and text fields
  no longer make iPhones zoom in.

### Fixed
- The Welcome screen no longer runs off the side of a phone.

## 2026-12-06 · 0.11.0 · Phase 11a: translating in Skein

Translate a story inside Skein, see where every translation stands, and play it in any
language. Project format 10 (see [VERSIONING.md](docs/VERSIONING.md)): older projects open
unchanged, but a project saved by 0.11 won't open in 0.10. Files for translators who work
outside Skein, and translations in the game export, follow in 11b.

### Added
- **Languages and translations, in the project format.** A project now has a source
  language (English unless you say otherwise) and can list languages it's translated into.
  Translations are kept per language: in a project folder, one file each in
  `translations/` (`translations/en-GB.json`), so translators and writers rarely edit the
  same file. Each translation is filed under its line's ID (or `Pip.name` for a
  character's name) and remembers the source it was made from, so a line edited after
  translating shows as outdated. Text properties can be marked translatable. The editor
  for all this comes next. Older projects open unchanged.
- **Languages in the project settings.** Select the project to set the language it's
  written in and add the languages it's translated into (any language tag, with common
  ones suggested and their names shown). Each language shows how many texts are final.
  Removing a language takes its translations with it, after asking; undo brings both back.
- **Translatable text properties.** A text or long-text property in a template has a
  **Translatable** switch, for things players read (a biography, an item description).
  Off by default.
- **Hubs have line IDs.** A hub's label can be a menu title in the game, so it gets an
  ID like a line (shown in the inspector when the hub has a label) and is translated
  with the rest. The game export carries it as `line` on the hub, and both runtimes
  return it as the choice's line ID.
- **A language switch.** Once there's a language to translate into, pick it above the
  flow: the canvas shows lines, hub labels and choices in it (untranslated ones dimmed in
  the source language, drafts and outdated ones marked), and the inspector and script
  view edit the translation with the source above it, read-only. Placeholders are chips
  you can click to insert, with a warning when a translation drops or adds one. **Mark
  final** and **Back to draft** set where a translation stands.
- **The Languages page** (at the bottom of the explorer): every text to translate in one
  table, a tab per language. Progress at the top (final, drafts, outdated, words left to
  translate), filters (to translate, draft, outdated, final; by flow; by character; find
  text or ID), editing in place, and Mark final for one text or a selection. The source
  language's tab is for **proofreading**: edit the text in place and mark it proofread;
  editing it later un-marks it.
- **Play in a language.** Play follows the language switch: lines, choices, hub labels,
  names and Translatable properties in that language, placeholders filled in after
  translating, untranslated texts in the source. Switching mid-play keeps your place.
  Voice preview picks a voice that speaks the language when the character's doesn't, and
  the Languages page has a ▶ on every row.
- **The pseudo-language.** *Pseudo-language (a test)* in the switch accents every text and
  makes it about 40% longer, placeholders untouched, to find hard-coded text and boxes too
  small before any translation exists.
- **Character limits.** A flow can set the most characters a line or choice may have, and
  a line its own. Lengths show against the limit; translations over it are flagged.
- **A third demo: The Lantern Road**, a short original gamebook. Pick a skill, then carry
  a warning to Greyford Tower before dawn. It shows what the other two don't: dice (a hit
  chance each round of a fight, a d6 to wade the river), one Combat flow played from every
  fight with Play flow, chapters that hand off to each other, `Visits` at a campfire,
  frames around each scene, and a UK English translation part-way done (final, draft,
  outdated and untranslated lines, a Translatable Bio, a character limit). Four endings;
  Explore from the first chapter walks the whole book. On the Welcome screen and the front
  page.
- **The demos are written in US English** (`en-US`), ready for a UK English translation.

## 2026-12-06 · 0.10.2 · Demo fix

### Fixed
- **The Coffee Order:** your first order could start with "And one of those ginger
  biscuits." Now each order checks whether Pip has asked "Anything else?" yet (the line is
  tagged `AnythingElse`): the first order is said plainly, and only later ones start with "And".

## 2026-12-06 · 0.10.1 · Voice preview and review notes

No format changes: projects and exports are the same as 0.10.0.

### Added
- **Voice preview.** Hear lines read aloud with your browser's own voices. Each
  character's sheet has a **Voice preview** section (pick a voice, its speed and pitch, and
  hear a sample), and the project's settings have one for narration. In Play, the speaker
  button reads each line as it appears, and every line has a button to hear it once; the
  script view has the same button on each line. Voices differ between computers and
  browsers, so these choices are kept on this computer, never in the project.
- **Review notes come back as comments.** In the export dialog's **Script for review**
  tab, **Import notes…** reads the notes spreadsheet a reviewer downloaded from their
  review script and adds each note as a comment on the line it was written beside, in one
  step you can undo. Notes find their line even if it moved to another flow; notes already
  there are skipped, and any whose line was deleted are listed before you import. The
  notes spreadsheet gains a Node ID column so notes on stage directions find their place too.
- **A link preview.** Links to skein.charl.space now show a preview image and description
  when shared on Discord and elsewhere.

## 2026-12-05 · 0.10.0 · Phase 10: pictures, counts and review scripts

Project format 9; the export stays at version 5, so games don't need a new runtime (see
[VERSIONING.md](docs/VERSIONING.md)). Projects saved by this version can't be opened by
0.9.x; opening an older project offers a backup first, as before. Voice preview, the last
Phase 10 item, follows in a small update; recorded voice is parked for later.

### Added
- **A script for review.** The export dialog (Ctrl+E) has a second tab, **Script for
  review**: the whole story (or just the open flow) as one web page to read away from
  Skein, for a table read, an actor, an editor or a translator. The word counts come first,
  then every flow as the script view reads it. Choose whether to show line IDs and logic,
  pick out one character for an actor's copy, and add a notes column. Notes typed on the
  page stay in that browser and **Download notes (.csv)** saves them by line ID, ready to
  send back; or print it and write on the paper. The page needs nothing else to work.
- **A front page.** skein.charl.space now opens on a short page saying what Skein is,
  with screenshots, a code sample and the two demos. The editor moves to `/app/`
  (`/app/?demo=coffee-order` opens a demo straight away). Projects, Recent and recovery
  copies are unaffected: they belong to the site, not the page.
- **Story time on or off.** A **Story time** switch in the project's settings. Off,
  nothing takes time, rules don't run, `Time` can't be used in expressions (Problems says
  so if a line still does), no rules are exported, and the editor hides everything about
  time: the Time & rules page, the clock and time in Play and Start state, and the time
  settings on nodes. Settings and rules are kept for when it's turned back on. New
  projects start with it off; existing projects keep it on (`state.time.enabled`, part of
  format 9). The Coffee Order demo now shows a project without time.
- **Word and line counts.** The project inspector has a **Words** section: lines, words
  in lines, choice words, and roughly how long it all takes to read aloud, then each
  character's share (click one to open them) and **Download counts (.csv)**, a row per
  flow and character for scheduling recording or translation. Each flow's inspector, each
  entity's inspector and sheet, and the script view show their own counts. A placeholder
  like `{Player.Coins}` counts as one word, as it's read aloud.
- **Portraits and images on entities.** Every entity sheet has a portrait slot and a strip
  of images for concept art and references. Drop images on them, paste one into a
  selected slot, or browse for files (PNG, JPEG, WebP or GIF). Drag inside the portrait to
  choose what stays in view when it's cropped; the image itself is never cropped. Give
  strip images captions, drag them into order, or swap one into the portrait. In a single
  `.skein.json` new images are scaled down to 1024 px and saved as WebP to keep the file
  small. Duplicating an entity keeps its pictures.
- **Portraits wherever characters appear.** A speaker's portrait shows in the header of
  their dialogue nodes, beside the current line in Play (and small in the transcript),
  and by their name in the script view. Entities show it in the explorer in place of the
  template icon. Each template has a **Portraits on nodes** switch (on by default for the
  person icons), and the canvas toolbar has a toggle to hide portraits in dense flows.
- **Image checks in Problems.** An entity whose image file is missing (say, left out of a
  commit) gets a warning that takes you to it. Very large images get a warning too: any
  image over 2 MB in a project folder, or more than 5 MB of images inside a single
  `.skein.json`. Images no entity uses are listed as notes, which don't count towards the
  problem badge, and **Delete unused** removes them in one undoable step; in a project
  folder their files are deleted from `media/` on the next save. Problems has a new filter
  for notes.
- **Pictures in the game export.** Each entity names its `portrait` and `images` by path
  (`media/pip-smiling.3f9a2c71.webp`). Turn on **Include media** when exporting to get the
  files too: Chrome, Edge and Arc write the export with a `media/` folder beside it;
  Firefox and Safari download a `.zip` of both. From the command line, `npm run export`
  takes `--include-media`. Like tags these are optional extras, so the export format stays
  at version 5 and older runtimes keep working. The C# runtime adds `SkeinEntity.Portrait`
  and `SkeinEntity.Images`, checked by the conformance kit.
- **Pictures in the demos.** Both demos come with original portraits (Pip and You; the
  heist crew, Vex and Gustav) and pictures of items and places, and the Things to try
  lists point them out. The heist also carries one unused sketch, so Problems' **Delete
  unused** has something to tidy.
- **Docs for pictures.** The user guide has a *Portraits and images* section, and
  ARCHITECTURE, WEB and EXPORT cover how images are stored, shown and exported.
- **A media library, in the project format.** Projects can now hold images for
  portraits and images on entities. In a project folder
  each image is a file in `media/`, named after its content, so the same image is stored
  once and two people adding images never clash. A single `.skein.json` keeps them
  inside the file. Skein never deletes an image file, and a project whose image file is
  missing still opens. Format 8 projects open unchanged.

## 2026-11-28 · 0.9.1 · Tester feedback

Project format 8 and export format 5 (see [VERSIONING.md](docs/VERSIONING.md)). Exports
only need a version 5 runtime when they use the new hub behaviour below.

### Added
- **Tags for entities.** Define a tag once (name, colour, note) and put it on any entity
  from its sheet. Tags have their own section in the explorer: open one to see every
  entity that carries it, or use its funnel to show only those entities. Tag names are
  searchable and checked for clashes, and the export lists each entity's tags by technical
  name (the C# runtime adds `Tags` and `HasTag`). Tags are part of project format 8.
- **A backup before an upgrade.** Opening a project saved by an older Skein offers to
  download a copy of it as it was, since saving upgrades the format and older versions
  can't open the result.
- **Feedback, in the status bar.** Opens a new GitHub issue with your Skein version filled
  in. Nothing from your project is sent.
- **Things to try, in the demos.** Opening a demo shows a short checklist beside the
  canvas: what to play, what to break, where to look. Tick items off or close it.
- **A warning for Only once on a hub.** It closes the hub itself, so a loop back to it ends
  the conversation. The warning says so and points to the choice's own Only once.
- **Select everything before or after a node, and align a selection.** Right-click a node:
  **Select everything after** / **before** picks every node the story can reach from it, or
  that leads to it. With several selected, **Align** lines up left, centre, right, top,
  middle or bottom, or spreads them evenly.
- **Right-click to copy and paste.** Right-click a node for Copy, Cut, Paste, Duplicate
  and Delete, or empty canvas for **Paste here** (at that spot). Same clipboard as
  Ctrl/⌘+C and V, so you can mix the two.
- **Used in logic, on every entity.** An entity's sheet lists every condition, effect,
  requirement, line and rule that reads or changes its state or relationships, so items
  and locations are indexed like characters' lines. A template's page lists its entities,
  each a link, instead of just a count.
- **Download a play-through as a log.** The page button in Play saves it as a
  `.log.txt`: every line, pick, roll, state change and time passing, then what changed
  overall. Saved routes show a pencil on hover, as a reminder that their names can be edited.
- **Step back and skip in Play.** **Backspace** (or the ↶ button) undoes the last step,
  as far back as the start, with values, time and dice exactly as they were.
  **Shift+Enter** (or ⏭) continues through lines with one way on and stops at the next
  real choice.
- **Each choice has its own text, Only once and Requires.** Choices now belong to the
  connection, not the line they lead to: select the line or hub that offers them and edit
  each one under **Choices, in order**. The same line can be offered with different words
  from different places, and "only once" and requirements apply to that one choice. The
  line shows what it's **Chosen as**, and connections on the canvas show each choice's
  text, `1×` for once-only and a lock for a requirement. Search and replace, renames,
  checks and line IDs all cover choices.
- **Hubs fall back when their choices run out.** Hubs have a second output, **none
  left**, followed once none of their choices is available (every once-only choice used,
  or every requirement false). Leave it unconnected and the path ends, as before.
- **Start at, in Play.** A flow with more than one start node gets a picker at the top of
  the Play tab: **Automatic** begins where the game would, or pick any start node to play
  from there. Story tests still begin where the game does.

### Changed
- **Choice text moved onto connections.** Opening an older project moves each line's
  choice text onto every choice that leads to it, so nothing changes in how it plays. The
  first choice into a line keeps the line's `_M` ID, so recorded voice lines and
  translations still match; any further ones get `_M2`, `_M3`. A line no choice leads
  into keeps its old choice text, shown in its inspector.
- **A hub with several choices keeps asking.** It used to skip its menu when only one
  choice was left and go straight there, so the player was sent to "Leave" without
  choosing it. It now shows the menu while any choice is left. A hub with a single
  connection still passes straight through. This changes how affected stories play, so
  those exports need a version 5 runtime (the C# runtime is updated).
- **The inspector only shows State fields that make sense for the node.** Condition nodes
  no longer offer Requires or Effects (a condition is already a check, so changes belong in
  an instruction), and instruction nodes no longer offer a separate Effects (the instruction
  is where changes go). Projects that already use them keep showing them, with a note to
  move them, so nothing is hidden.

### Fixed
- **Unity and C#: a hub's menu with one choice left shows as a menu.** `IsChoice` was false
  for it, so the Unity dialogue box showed a bare Continue button with no choice text.
- **Pip no longer sells the "last" biscuit five times.** Her line in the Coffee Order demo
  now reads "Fresh from the jar." The demos also ship in the current format, with choice
  text on the choices.
- **The Play panel closes again.** Opening it from the status bar's test count and then
  switching tabs (Play, Explore, Start state, or **Record a play-through**) left the panel
  stuck on screen: the close button and the **Playing** toggle stopped it playing but
  didn't remove it until you left the canvas.
- **Save as test** no longer gets squeezed when the note beside it is long.
- **Backspace during Play no longer deletes a node.** After picking a choice, focus left
  the Play panel, so Backspace reached the canvas and deleted the node Play had selected.
  The panel now keeps the keyboard.

## 2026-11-12 · 0.9.0 · Phase 9: writer's workflow

### Added
- **Quick line entry.** Select a line and press **Enter**: the next line appears below,
  connected, spoken by whoever spoke before, with the cursor in its text. **Ctrl/⌘+Enter**
  adds another choice beside it, **Alt+↑/↓** changes the speaker, **Esc** goes back to the
  canvas. New lines never land on other nodes; a line that led straight on gets the new one
  in between.
- **Script view.** Switch any flow between **Canvas** and **Script**: the flow as a reader
  follows it, choices numbered and indented, loops and jumps shown as where the story goes
  back to. Rewrite lines, change speakers, add lines and reorder choices there; **Print**
  makes a screenplay-style page.
- **Paste a scene.** Paste text like `PIP: Morning!`, screenplay cues, `> choices` and
  `(directions)` onto the canvas (or **Paste a scene…** in the script view). A preview
  matches each name to an entity, a new character or narration, then adds the lines,
  connected, in one undo step.
- **Copy, cut and paste nodes** (Ctrl/⌘+C, X, V), with their connections and frames, into
  another flow, project or tab. Speakers and flows are matched by name; anything that
  can't be is reported.
- **Search and replace** across the project (Ctrl/⌘+F): lines, choice text, conditions,
  effects, notes, comments and names, with match case, whole word, regular expressions and
  filters. Replace all previews every change and refuses ones that would break logic.
- **Problems panel:** every error, warning and failing story test in one list, grouped by
  flow, next to Search. The status bar counts open it.
- **Unsaved changes are kept** in browser storage (never the project files) while you
  work. After a crash or a closed tab, the Welcome screen offers them back: Restore puts
  them over the saved project as one undoable step.
- **Keyboard shortcuts sheet:** press **?** (or the keyboard icon in the status bar).
- **Starts and endings stand out.** Start nodes have a green halo and ending nodes a blue
  one, and the END badge is coloured and numbered in reading order (END 1, END 2…), so you
  can see at a glance how many outcomes a flow has. The script view and printout number
  them too.
- **The Coffee Order demo lets you try to overspend.** Every item stays on the menu; a
  condition checks the price, and if you're short Pip tells you what it costs and what you
  have, then you choose again. The tip jar now offers a single coin or a handful (3), with
  the same check. New story tests cover both. (The Museum Heist still shows locked choices.)
- The Coffee Order demo no longer opens with an example comment thread, so it starts with
  nothing to attend to.

### Changed
- In a line's text in the inspector, **Enter** now adds the next line; **Shift+Enter** is a
  line break.
- Deleting the last line of a scene hands its **end** mark back to the line before it
  (when nothing else follows that line), so no dead end appears.
- The export dialog shares the app's dialog frame (Escape closes it from any field).

### Fixed
- The inspector (and the flow area) could go blank and stay blank when the selection
  changed twice in quick succession, such as adding a line and deleting it straight away.
- Story test messages wrote large path counts two ways ("1953 of 2,670"); both now use
  separators.
- A new connection on an output whose connections had no stored order (older or
  hand-written projects) now comes last, as it should, instead of first.

## 2026-11-12

### Changed
- Skein's home is now **[skein.charl.space](https://skein.charl.space)**. The old
  address keeps working, but browsers keep Recent projects and folder permissions per
  address, so they start fresh on the new one: reopen your project once from there.
- **New roadmap order.** Four phases come before Unity: the writer's workflow (search,
  a Problems panel, copy and paste, autosave, quick line entry, a script view), media and
  voice (portraits, audio by line ID, word counts, printable scripts, browser voice
  preview), localisation, and structure and navigation (nested flows, location maps,
  favourites, back-references, a light theme). Unity is now Phase 13; Godot,
  extensibility and Unreal follow.

## 2026-11-11 · 0.8.0 · Phase 8: format foundations

### Added
- **Project folders.** A project saves as `<Name>.skein/`, with `project.json` and one
  file per flow in `flows/` (each carrying its comments and story tests), so people
  editing different flows never touch the same file. Chrome, Edge and Arc open and save
  folders; Firefox and Safari keep using single files.
- **Line IDs** on every line (`ORDER_3f9a2c`, and `…_M` for choice text), for voice-over
  and translation. Stable through edits, moves and flow renames, and merge-safe. Shown
  with a copy button in the inspector; set a flow's prefix in its inspector.
- **Variables inside lines:** `You've got {Player.Coins} left.` Checked as you type,
  followed through renames, filled in by Play and by every runtime.
- **Comments on nodes:** threads, replies, resolve and reopen, a badge on commented
  nodes and an **open comments** chip that visits each one. Signed with a name kept on
  your computer; never exported.
- **Export v4:** dialogue `vars` (and `line` / `menuLine` IDs, which don't raise the
  version). Runtimes expose `lineId` on lines and choices.
- **[docs/VERSIONING.md](docs/VERSIONING.md):** what the editor, project and export
  versions each promise.
- **JSON Schemas** for projects, flow files and exports in [`schemas/`](schemas),
  generated from the code and checked by the tests.
- **[Conformance kit](runtimes/conformance):** committed fixtures any runtime port can
  run, now covering line IDs and variables in lines. CI runs it against the C# runtime.
- The status bar shows the editor version (0.8.0) and project format.
- `npm run export` and `npm run test:story` accept a project folder.
- The status bar shows the open project's folder or file name.

### Changed
- **Skein is a web app only.** The Electron desktop app is gone, and no desktop app is
  planned: the editor runs in the browser, hosted or as your own copy (`npm run dev` /
  `npm run build`). Your projects stay files on your own disk. In Chrome, Edge and Arc,
  **Open** picks a project folder; **Open a file…** (Ctrl+Shift+O) opens a single
  `.skein.json`. The roadmap's desktop-installer phase is dropped, and later phases move
  up one.
- **Project format v7.** Older projects open as before; saving a single-file project
  offers to convert it to a folder (the old file is kept).
- The C# runtime reads export v4 and fills placeholders exactly like the reference.

## 2026-11-11 · Phase 7: scenarios and story tests

### Added
- **Scenarios:** save a start state under a name and share it through the
  project file. Load, update or delete them in **Start state**.
- **Story tests** that re-run after every edit. **Save as test** in Play keeps a
  play-through (its choices, its dice and where it stops) with checks such as
  `Player.Coins == 1`; **Check every path** makes sure every path ends, every node
  is reached, given endings are reachable and conditions hold at every ending.
  Failures say why in plain words, with Show and Replay. See [docs/PLAY.md](docs/PLAY.md).
- The status bar shows how the tests are doing, and the Play panel has a **Tests** tab.
- `npm run test:story -- story.skein.json` runs a project's tests in a build
  pipeline (exits with 1 when one needs attention).
- Both demos come with scenarios and tests.

### Changed
- **Project format v6** adds optional `scenarios` and `tests` sections. Older
  projects open as before and only change when you add one.
- Deleting a flow deletes its tests too (the confirmation says how many).
- `npm run make:demos` produces the same ids every time, so regenerating a demo
  only changes what actually changed.
- The roadmap has a new order (Unity first, format foundations before more
  runtimes) and states plainly that Skein has no cloud and no sign-in.

## 2026-11-11

### Added
- **Try a demo** on the Welcome screen: *The Coffee Order* (simple) and *The Midnight
  Museum Heist* (advanced). Demos open as unsaved copies, so the originals stay intact.
  Regenerate them with `npm run make:demos`.
- **Home** button at the top left to return to the Welcome screen.
- **Show in Play** for world variables: pins the live value to the top of the Play panel,
  like a game HUD. The export marks these variables with `hud: true`.
- Both demos track a coin budget. Choices you can't afford show as locked with what they
  need, and [docs/DEMOS.md](docs/DEMOS.md) lists the full choice matrix.
- Anonymous visit counts on the hosted web version (Vercel Web Analytics: no cookies,
  no project data). The desktop app sends nothing.
- Continuous integration: type-check, tests and the web build run on every push.

### Fixed
- Closing a project (Home or ✕) crashed the web app instead of returning to the
  Welcome screen.
- Play state (open panel, play-through, test values) no longer carries over from one
  project to the next.
- Flows open fitted to the canvas, instead of sometimes at 15% zoom in a corner.

### Changed
- **Licensed:** the editor under Apache 2.0, and the runtimes that ship inside games
  under MIT. Stories and exports made with Skein belong to their authors.
- The README is now a getting-started guide. The full reference moved to
  [docs/GUIDE.md](docs/GUIDE.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 2026-11-10

### Added
- **Play panel:** play any flow as the game would, **explore every path**, and set a
  start state to test from.
- **Time that passes by itself:** a minute clock, activities that take time, and spoken
  lines that take as long as they take to say.
- **Dice:** `chance()` and `roll()`, seeded in Play and weighted by their odds in Explore.
- **Seen checks:** node tags with `Seen.Tag` and `Visits.Tag`, **Only once** choices, and
  rules scoped to one flow (export v2).
- `advance until`, and a warning when `advance to` would skip a whole day.
- **Meters:** numbers that go both up and down are flagged until they have a range;
  Explore shows how far they swing.
- **Play flow** nodes for reusable scenes, and jumps that hand off to another flow.
- **Frames** to group nodes into labelled scenes; long expressions now wrap cleanly.
- Explicit choice order and start priority (project format v5).
- **C# runtime** (Unity, Godot .NET, .NET) and **Unity components**.
- **Web build**, deployed on Vercel.

## 2026-11-10 · Phases 1 to 5

The first version on GitHub, bringing together the five phases of the editor:

1. The storage engine and workspace
2. Templates and entities
3. The flowchart editor
4. World variables, character state, relationships, time and rules, with a checked
   expression language
5. Game-engine export, with a reference runtime
