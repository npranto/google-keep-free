# Issue tracker: GitHub

Issues for this repo live as GitHub issues in `npranto/google-keep-free`. Use the `gh` CLI for all operations. The product spec is [`SPEC.md`](../../SPEC.md) at the repo root.

The first 69 tickets (the MVP foundation, notes, and the planned features) were migrated from local markdown files in 2026-12. Their titles keep the old local ID as a prefix (`03.03.02: Edit a Note in a dialog`), so a search for `03.03.02` finds them. New tickets get no ID prefix: the GitHub number is the ID, and the sub-issue tree is the hierarchy. Migrated issues show the migration time as their created and closed dates; the original close date is in a comment on each closed issue.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies. Add `--parent <N>` to make it a sub-issue.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,labels` with `--label` and `--state` filters.
- **Sub-issues (parent and child)**: `gh issue create --parent <parent> ...`, or `gh issue edit <parent> --add-sub-issue <child>` afterwards. An umbrella ticket is a parent whose work lives in its sub-issues; it carries the `umbrella` label.
- **Blocking**: GitHub's native issue dependencies. Add an edge with `gh api --method POST repos/npranto/google-keep-free/issues/<blocked>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the numeric database id (`gh api repos/npranto/google-keep-free/issues/<n> --jq .id`), not the `#number`. A ticket is unblocked when every blocker is closed.
- **Comment**: `gh issue comment <number> --body "..."`
- **Labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: `gh issue close <number> --reason completed --comment "..."`. Use `--reason "not planned"` for work that is dropped. Prefer closing over deleting: `gh issue delete` is permanent.
- **Decisions** go in the issue body under a `## Decisions` heading, before the comments, not in a separate file. Conversation history is the issue's comments.

Infer the repo from `git remote -v`; `gh` does this automatically inside a clone.

## Labels

- `lane: standard` and `lane: quick`: the workflow lane the ticket was classed into.
- `umbrella`: a parent ticket; its sub-issues carry the work.
- `post-mvp`: picked up after the MVP tickets, or optional polish.
- The five triage roles are in [triage-labels.md](triage-labels.md).

## Progress board

Progress is tracked on the [Google Keep Free project board](https://github.com/users/npranto/projects/7), linked to this repo. Its Status column is Todo, In Progress, Done. Closing an issue moves it to Done by itself. New issues are not added to the board automatically: add them with `gh project item-add 7 --owner npranto --url <issue-url>`, or turn on the project's "Auto-add to project" workflow in the board settings.

## Pull requests as a triage surface

**PRs as a request surface: no.**

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view 42` and fall back to `gh issue view 42`. PRs #1 to #82 predate the issues; issues start at #83.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: native issue dependencies, as above.
- **Frontier query**: list the map's open children, drop any with an open blocker or an assignee; first in map order wins.
- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.
