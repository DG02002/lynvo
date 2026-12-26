# Code highlighting in the docs

Code blocks in `/docs/*` and `/developer/*` are plain text in the page.
`gpu-lexer` finds the tokens on the GPU, and the browser colors them with the
CSS Custom Highlight API. This adds no elements to the page. Shiki was removed
because it added thousands of elements and five packages.

The library loads only when a page shows a code block. The home page and the
library must never load it, and `pnpm --filter @lynvo/app audit:build` fails if
they do.

A browser without WebGPU or custom highlights shows the same code without
colors. That is intended. Blocks marked `text` are never colored.

The code is in
`apps/lynvo/app/features/site/docs/code-highlighter.ts`, and the colors are the
`::highlight(tok-*)` rules in `apps/lynvo/app/typeset.css`.
