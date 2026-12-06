# Skein architecture and file format

How Skein is built, what a project file looks like, and why it merges cleanly in git.
For using the editor, see the [user guide](GUIDE.md).

## Code layout

```
src/
  shared/        Pure TypeScript: no DOM, no Node, so it runs in the browser, in Node tools and in tests
    schema.ts      File format (zod): the single source of truth for the JSON shape
    serialize.ts   Canonical, deterministic JSON writer
    parse.ts       Load pipeline: conflict-marker check → JSON → migrate → validate → repair
    projectFiles.ts  Project folders: split a project into files, put it back together
    lineIds.ts     Line IDs for voice-over and translation
    comments.ts    Comment threads on nodes
    values.ts      Property value semantics: defaults, type checks, conversions
    mutations.ts   Cascading changes that keep references consistent (deletes, type changes)
    validate.ts    Live warnings and errors (technical names, ranges, flows, missing references)
    nodes.ts       Flow node types, handles, and the connection rules
    flowAnalysis.ts  Orphans, dead ends, open branches and loop detection (deterministic DFS)
    technicalName.ts  Identifier generation and uniqueness
    expr/syntax.ts     State language: tokenizer and parser (conditions and actions)
    expr/check.ts      Name resolution, type checking, suggestions → bound tree
    expr/runtime.ts    Reference semantics: evaluate, execute, advance time, run rules
    expr/sites.ts      Every expression in a project, and rename-following
    expr/usage.ts      Where each piece of state is used
    expr/template.ts   Variables inside lines ({Player.Coins})
    search.ts      Project-wide search, and replace plans that refuse to break expressions
    problems.ts    Every error, warning, note and failing test, for the Problems panel
    media.ts       The media library: file names from content hashes, base64, unused images
    entityMedia.ts Portraits and images on entities: attach, focus, reorder, which to show
    clipboard.ts   Copy and paste of nodes as JSON (new ids, names matched across projects)
    quickEntry.ts  Quick line entry: next line, choice beside, speakers, free-space placement
    script.ts      A flow read as a script (reading order, branches), and its printable page
    screenplay.ts  Reading a pasted scene (NAME: text, cues, > choices) and adding it as lines
    play/explore.ts    Path explorer: every sequence of choices and dice through a flow
    play/storyTests.ts Story tests: scenarios, recorded routes, every-path checks
    export/            Game export: format types, builder, reference runtime, the media an export names
    factory.ts     Constructors for new projects, flows and folders
    bridge.ts      The typed `window.api` contract: picking, reading and writing files
  node/          File access for the command-line tools (export, test:story)
    storage.ts     Atomic writes (temp file + fsync + rename, with Windows lock retries)
    projectStorage.ts  Reading and writing project folders on disk
  renderer/      The editor (React)
    web/browserApi.ts       The bridge in the browser: File System Access, uploads and downloads, Recent, shortcuts
    web/main.tsx            Entry point: installs the bridge, then starts the editor
    store/projectStore.ts   Zustand store: immutable project snapshots, undo/redo history, UI state
    store/ops.ts            Every edit to the document, each one undoable step
    store/flowOps.ts        Canvas edits: add/move/connect/delete nodes, auto-layout
    components/flow/        The canvas: custom nodes, animated edges, connection line
    components/state/       World variables, relationships, time & rules documents
    components/defs/        Shared definition cards and the live-checked expression field
    lib/projectIO.ts        New / Open / Save / Save As / Reload flows
    lib/recovery.ts         Recovery copies of unsaved changes (IndexedDB), and restoring them
    lib/imageImport.ts      Dropped and pasted files → media entries (scaled down for single files)
    lib/mediaUrls.ts        Object URLs for showing images, cached by hash, released on close
    components/script/      Script view and the Paste a scene preview
    components/search/, problems/  The Search and Problems tabs of the left panel
    components/             Shell, NavTree, Workspace (React Flow), Inspector, Welcome
```

**Data flow.** The editor holds the project in a Zustand store. On save it hands the
project object to the bridge, which splits it into files (or one file) with the
canonical serializer and writes them. On open, the bridge reads the file or folder and
the editor runs it through `parseProject` / `parseProjectFiles`. Serialization lives in
exactly one place, so every save is canonical no matter how the in-memory object was
built.

**Security and privacy.** Skein is a static web page: no server receives anything you
write. It can only read or write files and folders you picked in the browser's own
picker (or picked in an earlier visit, via Recent), and the browser asks before it
writes. The build ships a strict Content-Security-Policy, and the page warns before the
tab closes with unsaved changes. Recovery copies of unsaved work stay in the browser's own
storage on that computer (IndexedDB), are never uploaded, and are deleted on save.

## Project folders

A project is saved as a folder, `<Name>.skein/`, holding `project.json` (everything
except flows) and `flows/<name>.<id>.json` (one flow each, with its comments and the
story tests for it). In memory it's the same `Project` either way: only
`projectFiles.ts` knows about files. Each file is written by the canonical serializer
below, only when its contents changed, atomically, with `project.json` last.
Renaming a flow renames its file; deleting a flow deletes it. The watcher follows the
whole folder and tells its own saves from anyone else's by a hash of every file.

Loading checks each file separately, so a leftover conflict marker or a JSON error is
reported with the file's name. A flow file copied by mistake (the same flow twice) is
left out, and the repair report says which file to delete. A single `.skein.json` holds
exactly the same object in one file.

**Translations** (format 10) go in `translations/<language>.json`, one file per
language (`translations/en-GB.json`), so a translator and a writer rarely touch the same
file. Each holds `entries` keyed by line ID (`ORDER_3f9a2c`, `ORDER_3f9a2c_M` for a
choice) or by entity text (`Pip.name`, `Pip.Bio`): the translated `text`, its `state`
(`draft` or `final`) and `source`, a short hash of the source text it was made from. A
translation whose source has changed since is *outdated*; that's worked out when
needed (`translationStatus` in `src/shared/translations.ts`), never stored. The source
language's file records proofreading the same way, without `text`. A single
`.skein.json` keeps the same entries under `translations`.

**Images** (format 9) go in `media/<name>.<hash>.<ext>`, where the hash is the start of
the image's sha-256. The same image added twice is one file, two people adding
different images never clash, and renaming an image in Skein never renames its file. A
media file that's already on disk is never rewritten, and Skein never deletes one on its
own. **Delete unused** in Problems takes unused entries out of the project and hands their
file names to the next save (`planWrite`'s `pruneMedia`), which deletes exactly those
files, and only if nothing uses them by then. If an image's file is missing (it
wasn't committed, say), the project still opens and that image shows as missing. In a
single `.skein.json` the bytes are kept inside the media entry, as base64. In memory
they always are, so undo, recovery and copy and paste need nothing special.

## The project file

```jsonc
{
  "entities": {
    "<uuid>": {
      "folderId": null, "id": "<uuid>", "name": "Keeper", "order": 0,
      "technicalName": "Keeper",
      "templateId": "<template uuid>",
      "values": { "<property uuid>": 61 },   // only values set on this entity
      "relations": { "<relationship uuid>": { "<other entity uuid>": -1 } },  // starting values, one-way
      "portraitId": "<media uuid>", "portraitFocus": { "x": 0.5, "y": 0.3 },  // v9, optional
      "imageIds": ["<media uuid>"]                                          // v9, optional, in order
    }
  },
  "flows": {
    "<uuid>": {
      "edges": { "<uuid>": { "id", "source", "target", "sourceHandle", "targetHandle", "order" } },   // order: choice order on that output
      "folderId": "<uuid> | null",
      "id": "<uuid>",
      "name": "Arrival",
      "nodes": { "<uuid>": { "data": { "speakerId", "text", "lineId": "ARRIVAL_3f9a2c", "isStart", "startOrder" }, "id", "position": { "x", "y" }, "type": "dialogue" } },
      "linePrefix": "ARRIVAL",   // v7, optional: start of new lines' IDs
      "comments": { "<uuid>": { "id", "nodeId", "parentId"?, "author": "Sam", "text", "createdAt": "<ISO date>", "resolved"? } },   // v7
      "order": 0
    }
  },
  "folders": { "<uuid>": { "id", "name", "order", "parentId", "section" } },
  "media": {   // v9, optional: images used by the project
    "<uuid>": {
      "id", "name": "Pip, smiling", "kind": "image", "type": "image/webp", "width": 512, "height": 512,
      "file": "media/pip-smiling.3f9a2c71.webp",   // where the bytes are, in a project folder
      "hash": "<sha-256, hex>",
      "data": "<base64>"                           // the bytes, in a single .skein.json only
    }
  },
  "format": "skein.project",
  "meta": { "createdAt", "description", "id", "name" },
  "scenarios": {   // v6, optional: named starting states for testing
    "<uuid>": { "id", "name": "Only 1 coin", "order": 0, "setup": "Player.Coins = 1", "day": 2, "phaseId": "<uuid>", "seed": 42 }
  },
  "schemaVersion": 9,
  "state": {
    "relationships": { "<uuid>": { "fromTemplateId", "toTemplateId", "technicalName": "Trust", "type": "number", "min": -5, "max": 5 } },
    "rules": { "<uuid>": { "trigger": "phase", "phaseId": "<night>", "forEachTemplateId": "<character>", "condition": "", "effects": "self.Energy -= 1" } },
    "time": { "phases": { "<uuid>": { "label": "Dawn", "order": 0, "technicalName": "Dawn" } }, "startDay": 1, "startPhaseId": "<uuid>" },
    "variables": { "<uuid>": { "namespace": "World", "technicalName": "StormRaging", "type": "boolean", "defaultValue": true } }
  },
  "tests": {   // v6, optional: story tests (see docs/PLAY.md)
    "<uuid>": {
      "id", "name", "order", "flowId": "<uuid>", "scenarioId": "<uuid> | null", "kind": "play",
      "route": [{ "choose": "<node uuid>" }, { "dice": 0 }],   // play: in order, so an array
      "stopsAt": "<node uuid>", "ends": true,
      "checks": "Player.Coins == 1"                               // conditions, one per line
    },
    "<uuid>": { "...": "", "kind": "explore", "allEnd": true, "allReached": true, "reach": ["<node uuid>"], "checks": "" }
  },
  "templates": {   // properties may carry "mutable": true (changes during play)
    "<uuid>": {
      "color": "#818cf8", "description": "", "folderId": null, "icon": "user",
      "id": "<uuid>", "name": "Character", "order": 0, "technicalName": "Character",
      "properties": {
        "<uuid>": {
          "description": "", "id": "<uuid>", "name": "Age", "order": 0,
          "technicalName": "Age", "type": "number",
          "min": 0, "max": 150, "integer": true            // type-specific, only when set
        }
      }
    }
  }
}
```

### Why it merges cleanly

- **One file per flow** (in a project folder), so work on different flows never
  touches the same file.
- **Every collection is a dictionary keyed by UUID**, never an array. Two people
  adding nodes add lines in different places; nobody renumbers anything.
- **Keys are sorted at every depth.** The output is two-space indented, with LF
  line endings and a trailing newline. Saving an unchanged project is
  byte-for-byte identical.
- **Entity values are keyed by property id and only stored when set.** Renaming a
  property touches one line, and changing a template default doesn't rewrite every entity.
- **Node positions are whole pixels**, and node data only stores fields that are set.
- **Hierarchy is by reference** (`parentId`, `folderId`), not nesting. Moving an
  item into a folder changes one line.
- **No volatile data in the file.** There are no "last saved" timestamps,
  viewport/zoom, selection, panel sizes or expanded folders. Those live in the
  app's local storage per machine.
- **Unknown fields are preserved.** A file touched by a newer build doesn't lose
  data when an older build re-saves it. Files from a newer schema version are
  refused with a clear message rather than being mangled.

### When a merge goes wrong

On open, Skein:

- detects leftover git conflict markers and tells you the line number;
- reports JSON syntax errors with line and column;
- validates the structure and names the offending path.

It also repairs referential damage a hand-merge can cause, and lists each fix:

- dictionary keys that don't match their `id`;
- folders whose parent is missing;
- folder loops;
- items in deleted folders;
- connections to deleted nodes.

The repaired project opens marked unsaved, so the next save writes the fix.

While a project is open, Skein watches the file. If it changes on disk, for
example after a `git pull`, a banner offers **Reload from disk** or **Keep my
version**.

### Recommended git setup

Add to the repository that holds your `.skein.json` files:

```gitattributes
*.skein.json text eol=lf
*.skein/media/** binary
```

Image files are binary, so git can't merge two different edits to the same one. Because
each file is named after its content, that only happens if two people commit different
bytes under the same name, which in practice means never.
