# Contributing

Lynvo is a small live product built with a tight scope and a clear direction.

That said, it is also opinionated by necessity. Review capacity—not code volume—is the bottleneck. Reviewing a pull request takes more effort than opening one in almost every case.

If you are looking for a casual first project to land feature PRs in, look elsewhere. Drive-by feature PRs are usually closed quickly.

So who should contribute? People who use Lynvo and hit a specific bug, reliability failure, or measurable performance regression that has not been fixed yet.

Things we are explicitly NOT interested in (and are likely to close without review):

- Unrequested new features or scope expansion
- Large PRs (especially 1,000+ line diffs)
- UI or architecture overhauls
- New authentication methods or unrequested Source integrations
- Opinionated rewrites or bundled unrelated changes

If you want something from that list, open an issue first to discuss the problem before writing code.

## The best way to help

Help keep the issue tracker clean:

- **Duplicates.** Comment with a link to the original issue or PR.
- **Fixed bugs.** If an open issue no longer happens on the latest release, say so and name the release tag.
- **Strong bug reports.** Minimal repro steps, a reproducible URL (required for broken-link issues), exact error text, and redacted Request IDs help more than a speculative PR.

Search open issues and PRs before starting. Adding a `+1` or fresh reproduction details to an existing issue or PR is always better than opening a duplicate.

## Rules for a PR

These rules apply to every external pull request, drafts included. Following them does not guarantee review or merge.

### Fix a bug (or link an accepted issue)

A PR should fix a concrete bug—broken behavior, a regression, stale sync/retry state, or a real performance problem. A change to product behavior or scope is a feature, even if called a fix, and needs an accepted issue first.

Small fixes for obvious bugs need no prior issue. For larger fixes, link the issue that documents the problem.

### One problem per PR

Fix one underlying problem, including every change that fix needs across browser app, Worker, contracts, tests, and docs. Refactors, cleanups, and second fixes belong in separate PRs.

### Show that it works

Explain how you reproduced the problem, list the exact verification commands you ran, and state what you observed. "Tests pass" alone is not evidence.

- Attach before/after screenshots (or a short video for motion or timing changes) when helpful or requested by a maintainer.
- Upload media directly to the PR on GitHub—never commit PR-only screenshots or recordings to the repo.

## Be realistic

Opening a PR creates no obligation on our side. We may close it, ignore it, ask you to shrink it, or reimplement the fix differently later. If you are fine with that, proceed.

## Setup

See the [development runbook](docs/operations/00_development.md#first-checkout) for local setup, `.dev.vars`, commands, and quality gates.
