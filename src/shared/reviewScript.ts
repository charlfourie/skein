/**
 * The review script: the whole story as one self-contained web page, for
 * reading away from Skein (a table read, a director, a translator, an editor
 * with a pen). Flows read top to bottom like the script view, with the
 * project's word counts up front, optional line IDs and logic, one character
 * picked out for an actor, and a notes column.
 *
 * Notes can be written by hand on a printout, or typed into the page itself:
 * the page keeps them in that browser and downloads them as a .csv keyed by
 * line ID, ready to send back. The page needs nothing from Skein or the
 * internet to work.
 */
import { choiceRequiresOf, choiceTextOf } from './choices'
import { countProject, formatCount, readAloud } from './counts'
import { dataString, isEndNode } from './nodes'
import type { Flow, Project } from './schema'
import { directionText, endingNumbers, gotoText, lineParts, scriptOf, whenText } from './script'

export interface ReviewOptions {
  /** Which flows, in this order. Absent: every flow, in explorer order. */
  flowIds?: string[]
  /** Show each line's ID (for voice and translation). */
  lineIds: boolean
  /** Show requirements, effects and checks (designers want them; actors don't). */
  logic: boolean
  /** Pick out one character's lines (an actor's copy). Null: everyone alike. */
  characterId: string | null
  /** A column to write notes in, typed on screen or by hand on paper. */
  notes: boolean
  /** When the script was made, shown on the cover ("5 December 2026"). */
  date: string
  /** Typed notes (kept in the browser, downloadable). Off for a page that's only printed. Default on. */
  typedNotes?: boolean
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Flows in explorer order: folders don't change the order within the list, so sort by order, then name. */
export function reviewFlows(project: Project): Flow[] {
  return Object.values(project.flows).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
}

export function reviewScriptHtml(project: Project, opts: ReviewOptions): string {
  const counts = countProject(project)
  const flows = (opts.flowIds ?? reviewFlows(project).map((f) => f.id)).map((id) => project.flows[id]).filter((f): f is Flow => Boolean(f))
  const focus = opts.characterId ? project.entities[opts.characterId] : undefined
  const name = (id: string | null) => (id ? (project.entities[id]?.name ?? 'Unknown') : 'Narration')
  const typed = opts.notes && opts.typedNotes !== false

  // ---- Cover: what this is, and how much of it there is.
  const scope = flows.length === Object.keys(project.flows).length ? null : flows
  const total = scope
    ? scope.reduce(
        (t, f) => {
          const c = counts.byFlow.get(f.id)
          return { lines: t.lines + (c?.lines ?? 0), words: t.words + (c?.words ?? 0), choiceWords: t.choiceWords + (c?.choiceWords ?? 0) }
        },
        { lines: 0, words: 0, choiceWords: 0 }
      )
    : counts.total
  const speakers = new Map<string | null, { lines: number; words: number }>()
  for (const f of flows) {
    for (const [id, t] of counts.byFlowSpeaker.get(f.id) ?? []) {
      const s = speakers.get(id) ?? { lines: 0, words: 0 }
      s.lines += t.lines
      s.words += t.words
      speakers.set(id, s)
    }
  }
  const speakerRows = [...speakers.entries()]
    .sort((a, b) => b[1].words - a[1].words || (a[0] === null ? 1 : -1))
    .map(
      ([id, t]) =>
        `<tr${focus && id === focus.id ? ' class="mine"' : ''}><td>${esc(name(id))}</td><td>${formatCount(t.lines)}</td><td>${formatCount(t.words)}</td><td>${readAloud(t.words)}</td></tr>`
    )
    .join('')
  const contents = flows
    .map((f) => {
      const c = counts.byFlow.get(f.id)
      return `<li><a href="#flow-${esc(f.id)}">${esc(f.name)}</a> <span>${formatCount(c?.lines ?? 0)} lines, ${formatCount(c?.words ?? 0)} words</span></li>`
    })
    .join('')

  const cover = `<header class="cover">
<h1>${esc(project.meta.name)}</h1>
${project.meta.description ? `<p class="desc">${esc(project.meta.description)}</p>` : ''}
<p class="meta">Review script${focus ? ` for ${esc(focus.name)}` : ''}, made ${esc(opts.date)}${scope ? `. ${scope.length} of ${Object.keys(project.flows).length} flows.` : '.'}</p>
<dl class="totals">
<div><dt>Lines</dt><dd>${formatCount(total.lines)}</dd></div>
<div><dt>Words in lines</dt><dd>${formatCount(total.words)}</dd></div>
<div><dt>Choice words</dt><dd>${formatCount(total.choiceWords)}</dd></div>
<div><dt>Read aloud</dt><dd>${readAloud(total.words)}</dd></div>
</dl>
${speakerRows ? `<table class="who-table"><thead><tr><th>Character</th><th>Lines</th><th>Words</th><th>Read aloud</th></tr></thead><tbody>${speakerRows}</tbody></table>` : ''}
${flows.length > 1 ? `<h2 class="toc-title">Flows</h2><ol class="toc">${contents}</ol>` : ''}
${typed ? `<p class="how no-print">Type notes in the right-hand column. They stay in this browser, and <b>Download notes</b> saves them as a spreadsheet to send back. Or print this page and write on it.</p>` : ''}
</header>`

  // ---- Each flow, as the script view reads it.
  const sections = flows.map((flow) => {
    const items = scriptOf(flow)
    const endings = endingNumbers(flow, items)
    const rows = items.map((item) => {
      const pad = item.depth ? ` style="--depth:${Math.min(item.depth, 8)}"` : ''
      const node = 'nodeId' in item ? flow.nodes[item.nodeId] : undefined
      const branch = 'branch' in item ? item.branch : undefined
      const edge = branch ? flow.edges[branch.edgeId] : undefined
      const mark = branch ? `<span class="n">${branch.kind === 'choice' ? `${branch.index + 1}.` : 'or'}</span> ` : ''
      const picked = edge && branch?.kind === 'choice' && choiceTextOf(edge) ? `<span class="picked">picked as “${esc(choiceTextOf(edge))}”</span>` : ''
      const logic = (parts: Array<[string, string]>) =>
        opts.logic
          ? parts
              .filter(([, v]) => v.trim())
              .map(([k, v]) => `<span class="logic">${k} <code>${esc(v)}</code></span>`)
              .join('')
          : ''
      const nodeKey = node?.id
      const note = (key: string | null) =>
        !opts.notes
          ? ''
          : !key
            ? '<div class="note-blank"></div>'
            : `<div class="note"${opts.typedNotes !== false ? ` contenteditable="true" data-key="${esc(key)}" data-node="${esc(nodeKey ?? '')}" aria-label="Note"` : ''}></div>`

      switch (item.kind) {
        case 'start':
          return `<div class="row"><div class="cell"><h3>Start ${item.index + 1}</h3></div>${note(null)}</div>`
        case 'unreached':
          return `<div class="row"><div class="cell"><h3>Not reached from a start</h3></div>${note(null)}</div>`
        case 'line': {
          const { speaker, text } = lineParts(project, node!)
          const speakerId = typeof node!.data.speakerId === 'string' ? node!.data.speakerId : null
          const lineId = dataString(node!, 'lineId')
          const n = endings.size > 1 ? endings.get(node!.id) : undefined
          const end = isEndNode(node!) ? ` <span class="end">END${n ? ` ${n}` : ''}</span>` : ''
          const mine = focus ? (speakerId === focus.id ? ' mine' : ' cue') : ''
          const key = `${lineId || node!.id}`
          return `<div class="row line${mine}" data-line="${esc(lineId)}" data-who="${esc(speaker ?? 'Narration')}"><div class="cell"${pad}>
${mark}<span class="who">${esc(speaker ?? 'Narration')}</span>${picked}${opts.lineIds && lineId ? `<span class="id">${esc(lineId)}</span>` : ''}
<p class="say">${esc(text) || '<em>(no text)</em>'}${end}</p>
${logic([
  ['needs', edge ? choiceRequiresOf(edge) : ''],
  ['needs', dataString(node!, 'requires')],
  ['then', dataString(node!, 'effects')]
])}</div>${note(key)}</div>`
        }
        case 'direction':
          // An instruction is pure logic (its text is the actions): only shown with logic on.
          if (node!.type === 'instruction' && !opts.logic) return ''
          return `<div class="row"><div class="cell dir"${pad}>${mark}(${esc(directionText(project, node!))})${picked}${logic([['needs', dataString(node!, 'requires')], ['then', dataString(node!, 'effects')]])}</div>${note(`${node!.id}`)}</div>`
        case 'condition':
          return opts.logic
            ? `<div class="row"><div class="cell dir"${pad}>${mark}Check <code>${esc(dataString(node!, 'expression') || '(no condition)')}</code></div>${note(null)}</div>`
            : `<div class="row"><div class="cell dir"${pad}>${mark}(It depends)</div>${note(null)}</div>`
        case 'when':
          return `<div class="row"><div class="cell when"${pad}>${whenText(item.outcome)}</div>${note(null)}</div>`
        case 'goto':
          return `<div class="row"><div class="cell dir"${pad}>${mark}${esc(gotoText(project, flow, item))}</div>${note(null)}</div>`
      }
    })
    const c = counts.byFlow.get(flow.id)
    return `<section class="flow" id="flow-${esc(flow.id)}" data-flow="${esc(flow.name)}">
<h2>${esc(flow.name)}</h2>
<p class="flow-meta">${formatCount(c?.lines ?? 0)} lines, ${formatCount(c?.words ?? 0)} words, ${readAloud(c?.words ?? 0)} read aloud</p>
${opts.notes ? '<div class="row head"><div class="cell"></div><div class="note-head">Notes</div></div>' : ''}
${rows.join('\n')}
</section>`
  })

  const title = `${project.meta.name}: review script${focus ? ` (${focus.name})` : ''}`
  const storeKey = `skein-review:${project.meta.id}:${opts.date}`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Skein">
<title>${esc(title)}</title>
<style>
:root{--ink:#1c2133;--soft:#5c6378;--rule:#d5d9e4;--mark:#5b5fd6;--paper:#fff}
*{box-sizing:border-box}
body{margin:0;background:#eef0f5;color:var(--ink);font:11.5pt/1.5 Georgia,"Iowan Old Style","Times New Roman",serif}
main{max-width:58rem;margin:2rem auto;padding:2.5rem 3rem;background:var(--paper);box-shadow:0 1px 3px rgb(0 0 0/.08)}
h1{font-size:22pt;font-weight:normal;margin:0}
h2{font-size:15pt;font-weight:normal;margin:0}
.desc{color:var(--soft);margin:.6em 0 0;max-width:40em}
.meta{color:var(--soft);font:9.5pt/1.4 system-ui,sans-serif;margin:1em 0 0}
.totals{display:flex;flex-wrap:wrap;gap:.6rem 2.2rem;margin:1.6em 0 0;padding:0}
.totals div{margin:0}.totals dt{font:9pt system-ui,sans-serif;color:var(--soft)}.totals dd{margin:0;font-size:15pt}
.who-table{border-collapse:collapse;margin:1.6em 0 0;font:10pt system-ui,sans-serif;min-width:24rem}
.who-table th{text-align:left;font-weight:600;color:var(--soft);border-bottom:1px solid var(--rule);padding:.3em 1.4em .3em 0}
.who-table td{padding:.3em 1.4em .3em 0;border-bottom:1px solid #eef0f4}.who-table td+td,.who-table th+th{text-align:right}
.who-table tr.mine td{font-weight:600;color:var(--mark)}
.toc-title{margin-top:1.8em;font-size:12pt}
.toc{margin:.5em 0 0;padding-left:1.3em;font-size:11pt}.toc span{color:var(--soft);font:9pt system-ui,sans-serif;margin-left:.4em}
.toc a{color:inherit}
.how{margin:1.6em 0 0;font:9.5pt/1.5 system-ui,sans-serif;color:var(--soft);max-width:44em}
.flow{margin-top:3rem;break-before:page}
.flow-meta{color:var(--soft);font:9pt system-ui,sans-serif;margin:.3em 0 1.2em}
.row{display:grid;grid-template-columns:${opts.notes ? 'minmax(0,1fr) 15rem' : 'minmax(0,1fr)'};gap:1.2rem;break-inside:avoid}
.row.head{margin-bottom:.2rem}
.note-head{font:600 8.5pt system-ui,sans-serif;color:var(--soft)}
.cell{padding:.45em 0 .45em calc(var(--depth,0) * 1.6em)}
.line .cell{padding-top:.6em;padding-bottom:.6em}
.who{font:600 8.5pt/1.2 system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:var(--mark)}
.id{margin-left:.6em;font:8pt ui-monospace,Menlo,Consolas,monospace;color:var(--soft)}
.picked{margin-left:.6em;font-style:italic;color:#8a6a10;font-size:9.5pt}
.say{margin:.15em 0 0;white-space:pre-wrap}
.n{font:600 9pt system-ui,sans-serif;color:var(--soft);margin-right:.2em}
.dir{color:var(--soft);font-style:italic}
.when{font:600 8.5pt system-ui,sans-serif;text-transform:uppercase;color:var(--soft);padding-top:.8em}
.logic{display:block;font:9pt system-ui,sans-serif;color:var(--soft);margin-top:.2em}
code{font:8.5pt ui-monospace,Menlo,Consolas,monospace;color:#3b4160}
.end{font:600 8pt system-ui,sans-serif;border:1px solid var(--soft);color:var(--soft);padding:0 .3em;margin-left:.4em;border-radius:3px}
.line.mine .cell{border-left:3px solid var(--mark);padding-left:calc(var(--depth,0) * 1.6em + .7em)}
.line.mine .say{font-weight:bold}
.line.cue .say{color:var(--soft)}
.note{align-self:stretch;margin:.35em 0;border:1px solid #e3e6ee;border-radius:4px;min-height:2.4em;padding:.35em .5em;font:10pt/1.45 system-ui,sans-serif;outline:none;white-space:pre-wrap;cursor:text}
.note:hover{border-color:var(--rule)}
.note:focus{border-color:var(--mark);background:#f7f7ff}
.bar{position:fixed;right:1rem;bottom:1rem;z-index:1;display:flex;gap:.6rem;align-items:center;padding:.5rem .6rem .5rem .9rem;background:#fff;border:1px solid var(--rule);border-radius:10px;box-shadow:0 8px 24px -12px rgb(0 0 0/.35)}
.bar button{font:600 9.5pt system-ui,sans-serif;padding:.45em .9em;border-radius:6px;border:1px solid var(--rule);background:#fff;color:var(--ink);cursor:pointer}
.bar button.primary{background:var(--ink);color:#fff;border-color:var(--ink)}
.bar .saved{font:9pt system-ui,sans-serif;color:var(--soft);align-self:center}
@media (max-width:720px){main{padding:1.5rem 1.2rem;margin:0}.row{grid-template-columns:minmax(0,1fr)}.note-head{display:none}}
@media print{body{background:none}main{box-shadow:none;margin:0;max-width:none;padding:0}.no-print,.bar{display:none}.note{border:0;border-bottom:1px solid #999;border-radius:0;background:none;min-height:3em}.flow{margin-top:0}}
</style>
</head>
<body>
${typed ? `<div class="bar no-print"><span class="saved" id="saved"></span><button type="button" id="print">Print</button><button type="button" class="primary" id="download">Download notes (.csv)</button></div>` : ''}
<main>
${cover}
${sections.join('\n')}
</main>
${typed ? notesScript(storeKey, project.meta.name) : ''}
</body>
</html>
`
}

/** Notes typed on the page: kept in this browser, downloaded as a CSV keyed by line ID. */
function notesScript(storeKey: string, projectName: string): string {
  const file = `${projectName.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Skein'} review notes.csv`
  return `<script>
(function () {
  var KEY = ${JSON.stringify(storeKey)};
  var notes = document.querySelectorAll('.note[data-key]');
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  notes.forEach(function (n) { if (saved[n.dataset.key]) n.textContent = saved[n.dataset.key]; });
  var label = document.getElementById('saved');
  var count = function () { return Object.keys(saved).filter(function (k) { return saved[k]; }).length; };
  var show = function () { var c = count(); label.textContent = c ? c + (c === 1 ? ' note' : ' notes') + ', kept in this browser' : ''; };
  show();
  document.addEventListener('input', function (e) {
    var n = e.target.closest && e.target.closest('.note[data-key]');
    if (!n) return;
    saved[n.dataset.key] = n.innerText.trim();
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (err) {}
    show();
  });
  var cell = function (v) { v = String(v == null ? '' : v); return /[",\\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  document.getElementById('download').addEventListener('click', function () {
    var rows = [['Flow', 'Line ID', 'Character', 'Line', 'Note', 'Node ID']];
    notes.forEach(function (n) {
      var text = n.innerText.trim();
      if (!text) return;
      var row = n.closest('.row');
      var say = row.querySelector('.say');
      rows.push([row.closest('.flow').dataset.flow || '', row.dataset.line || '', row.dataset.who || '', say ? say.innerText.trim() : row.querySelector('.cell').innerText.trim(), text, n.dataset.node || '']);
    });
    if (rows.length === 1) { alert('No notes yet: type in the right-hand column first.'); return; }
    var blob = new Blob([rows.map(function (r) { return r.map(cell).join(','); }).join('\\n') + '\\n'], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = ${JSON.stringify(file)};
    document.body.appendChild(a); a.click(); a.remove();
  });
  document.getElementById('print').addEventListener('click', function () { window.print(); });
})();
</script>`
}
