// Entry point. Import order matters: install the browser bridge first, then
// load the editor.
import { inject } from '@vercel/analytics'
import './install'
import '../main'
import { startRecovery } from '../lib/recovery'
import { DEMOS } from '../demos'
import { openDemo } from '../lib/projectIO'

// Keep a recovery copy of unsaved changes in browser storage (never the project files).
startRecovery()

// /app/?demo=coffee-order (the front page's "Play a demo"): open that demo straight away,
// then tidy the address so a reload doesn't open it again over your work.
const demoId = new URLSearchParams(location.search).get('demo')
const demo = DEMOS.find((d) => d.id === demoId)
if (demoId) history.replaceState(null, '', location.pathname)
if (demo) void openDemo(demo)

// Anonymous page-view counts for the hosted web version (Vercel Web Analytics:
// no cookies, no personal data, nothing from your projects). Self-hosted copies
// report nothing unless their own Vercel project enables it.
inject()
