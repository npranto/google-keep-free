# Google Keep Free

A fast, personal notes app inspired by Google Keep. An individual owner captures short notes quickly, organizes them with pins, colors and labels, and finds them again later. Desktop gets a Keep-like grid; mobile gets a simple single column. See the [project brief](docs/product/PROJECT_BRIEF.md) for the full problem statement and non-goals.

**Status: foundation shipped.** Authentication, the database connection, and the signed-in app shell with an empty Notes view are live at https://gfk.lol. The note features below are **planned**, not yet working.

## MVP capabilities

- Sign up and log in (shipped)
- Create and edit notes (title and body) with autosave
- Pin, archive, trash, restore, and permanently delete notes
- Assign a color and labels to notes
- Search notes
- Responsive grid on desktop, single column on mobile, with accessibility built in from the start

Out of scope for the MVP: realtime collaboration, sharing, reminders, image uploads, rich text, and offline sync.

## Tech stack

Current:

- Next.js 16 (App Router), React 19, TypeScript
- Tailwind CSS 4 and shadcn/ui (Radix, class-variance-authority, lucide-react, sonner)
- Clerk for authentication
- Neon Postgres accessed through Drizzle (the connection only; tables arrive with the first note ticket)
- Deployment on Vercel

Planned (per the architecture docs):

- Server Components for reads and Server Actions for writes, in a single full-stack Next.js app with no separate backend

See the [system architecture](docs/architecture/system.md), [ADR 0001](docs/adr/0001-single-full-stack-nextjs-app-on-vercel-and-neon.md), and [ADR 0002](docs/adr/0002-clerk-for-authentication.md) for the reasoning.

## Getting started

Prerequisites:

- Node.js 20.9.0 or newer (required by Next.js 16); 20.19.0 or newer to run `npm test` (required by Vitest's Vite)
- npm (this repo uses `package-lock.json`)

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

Available scripts:

| Script                     | Purpose                          |
| -------------------------- | -------------------------------- |
| `npm run dev`              | Start the development server     |
| `npm run build`            | Check the database, then build   |
| `npm run start`            | Serve the production build       |
| `npm run lint`             | Run ESLint                       |
| `npm run typecheck`        | Run the TypeScript compiler      |
| `npm run format`           | Format code with Prettier        |
| `npm run format:check`     | Check formatting                 |
| `npm test`                 | Run unit tests (Vitest)          |
| `npm run test:integration` | Run integration tests (real DB)  |
| `npm run e2e`              | Run E2E smoke tests (Playwright) |

Copy [`.env.example`](.env.example) to `.env.local` and fill it in: a Neon `DATABASE_URL` and the Clerk publishable and secret keys from your Clerk application. [`lib/env.ts`](lib/env.ts) validates them with Zod and fails fast on a missing or malformed value. Signed-out visitors to `/` are redirected to `/sign-in`.

## Project structure

```
app/          Next.js App Router: root layout, global styles, favicon, the (app) route group,
              the Clerk sign-in and sign-up routes, and the public pages
components/   Shared components; shell/ holds the app shell (TopBar, Sidebar, AppShell),
              notes/ holds note-related components (EmptyState), ui/ holds shadcn/ui primitives
e2e/          Playwright E2E smoke tests
lib/          Shared modules: auth/ (the signed-in Owner), db/ (the Drizzle client for Neon),
              the Zod-validated env module, and the cn class-name helper
docs/         Product, architecture, design, ADR, and agent docs (source of truth)
SPEC.md       The MVP implementation spec (the tickets are GitHub issues)
```

## Releases

Every merge to `main` gets a version, a `vX.Y.Z` tag, and a GitHub release, created by the [Release workflow](.github/workflows/release.yml). The pull request title picks the bump (markers are case-insensitive):

| PR title                                  | 0.1.0 becomes |
| ----------------------------------------- | :-----------: |
| `Fix sign-in redirect` (or `[PATCH] ...`) |     0.1.1     |
| `[MINOR] Archive a note`                  |     0.2.0     |
| `[MAJOR] Remove the v1 notes API`         |     1.0.0     |

Each pull request carries the version it releases as: `package.json` and `package-lock.json` hold it, in a `chore(release): vX.Y.Z` commit, worked out from the newest tag and the title's marker. The tagged commit therefore contains its own version. If a merge did not carry the bump, the Release run still tags a version worked out from the title, and its summary says `package.json` is behind. If several pull requests merge between versions, the largest bump wins.

To put production back on an earlier version, run **Actions > Rollback > Run workflow**. Leave `version` empty to go back one version, or enter a tag such as `v0.1.0`. Turn on `dry_run` first to see which version and deployment it would use. It needs the repository secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`. Rollback moves production only: revert the bad pull request afterwards.

## Documentation

- [docs/product](docs/product/PROJECT_BRIEF.md) - project brief: scope, journey, non-goals
- [docs/architecture](docs/architecture/system.md) - system design, plus [data model](docs/architecture/data-model.md) and [flows](docs/architecture/flows.md)
- [docs/design](docs/design/ui-spec.md) - UI spec and [wireframes](docs/design/wireframes.md)
- [docs/adr](docs/adr/0001-single-full-stack-nextjs-app-on-vercel-and-neon.md) - architecture decision records
- [CONTEXT.md](CONTEXT.md) - domain vocabulary (Owner, Note, Label, and so on)

## Roadmap

The MVP is broken into tickets tracked as [GitHub issues](https://github.com/npranto/google-keep-free/issues), with sub-issues for the breakdown and native blocking links for the order, and a [project board](https://github.com/users/npranto/projects/7) for progress. Start with [SPEC.md](SPEC.md), then browse the issues. Ticket 01, the application foundation including the Vercel deploy, has shipped. Planned but not yet built: the note features listed above.
