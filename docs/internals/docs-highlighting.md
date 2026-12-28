# Code highlighting in the docs

Code blocks in `/docs/*` and `/developer/*` are plain text in the page. The
font, Geist Mono Highlight, colors them. It needs no script and adds no elements
to the page.

The `.docs-code` rule in `apps/lynvo/app/typeset.css` sets the theme with
`"THME"`, the weight of each token with `"DPTH"`, and the light or dark palette
with `font-palette`. Blocks marked `text` use theme 0, which has no colors.

The font file is 837 KB because it contains the highlighting model. A browser
downloads it only when a page shows a code block, and shows the system monospace
font until then. Never preload it or add it to the service worker.

The colors are approximate. The font can mistake a word for a keyword.

The font comes from <https://geist-mono-highlight.vercel.app>. Its licenses are
next to it in `apps/lynvo/app/assets/fonts`.
