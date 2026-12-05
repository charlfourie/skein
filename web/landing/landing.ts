// The front page at / : plain HTML and CSS (no editor code), plus its fonts.
import '@fontsource/newsreader/400.css'
import '@fontsource/newsreader/500.css'
import '@fontsource/newsreader/400-italic.css'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import { inject } from '@vercel/analytics'
import './landing.css'

// Anonymous page-view counts on the hosted copy, as in the editor (no cookies, no personal data).
inject()
