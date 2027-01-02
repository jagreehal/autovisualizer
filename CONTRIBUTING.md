# Contributing

Thanks for helping. This page says how to set up a checkout, which checks a change has to pass, and what a pull request needs.

## Set up

You need Node 24 or later. pnpm comes through Corepack, at the version `package.json` names:

```bash
corepack enable
pnpm install
pnpm dev
```

`pnpm dev` serves the app at `http://localhost:3000`: the landing page, the playground at `/play` and the MCP endpoint at `/mcp`.

## Scripts

| Script | |
| --- | --- |
| `pnpm dev` | The app, on port 3000. |
| `pnpm build` | Builds the embed into `public/embed` and the docs site into `public/docs`, then the app. |
| `pnpm build:docs` | The docs site on its own, after `pnpm build:embed`. `pnpm dev` then serves it at `/docs/`. |
| `pnpm test` | Unit tests, with vitest. |
| `pnpm test:e2e` | End-to-end tests, with Playwright, against a production build. |
| `pnpm lint` | oxlint, with the project's own rules. |
| `pnpm format` | Formats `src`, `e2e` and the config files with oxfmt. |
| `pnpm check-types` | `tsc --noEmit`. Run `pnpm build` first: it reads the typings the build writes. |
| `pnpm size` | Checks the embed against its size budget. Run it after a build. |
| `pnpm reference` | Writes `docs/reference.md` from the element's manifest. Run it after `pnpm build:embed`. |
| `pnpm quality` | Everything CI runs, in order: build, types, lint, format check, unit tests, size, reference check, end-to-end tests. |

Run `pnpm quality` before you open a pull request.

## What a change needs

### A changeset

Every change needs a changeset. A check on each pull request fails without one.

```bash
pnpm changeset
```

Pick the bump and write one or two sentences for the changelog, in terms of what a user of the element, action or playground will notice.

### Lint rules

The lint rules are strict, and some are the project's own. They live in `tools/oxlint`, and `.oxlintrc.json` turns them on. When a rule fires, read its message: it says what to write instead.

### End-to-end tests

The end-to-end tests fail on any browser console error or uncaught page error, not only on a failed assertion. A test that provokes an error on purpose lists it in `e2e/fixtures.ts`. Keep that list narrow.

### SVG goldens

Exported SVGs are compared with recorded files in `e2e/goldens/<platform>`, where the platform is Node's `process.platform`: `linux`, `darwin`, `win32`. When a change alters an export on purpose, re-record them and review the diff before you commit:

```bash
UPDATE_GOLDENS=1 pnpm test:e2e
```

Goldens recorded on one platform are not compared on another, so CI checks the `linux` set.

### The reference page

`docs/reference.md` is generated. Do not edit it by hand: change the element's props or `src/elements/api.ts`, then run `pnpm build:embed && pnpm reference`. CI fails when the page is out of date.

The other pages in `docs/` are written by hand. The [docs site](https://auto-visualizer.vercel.app/docs/) is made from the same files, and draws each whole `html` example under its code. `site/` holds its look, its sidebar and the map on its first page: add a new page to the sidebar in `site/astro.config.mjs`.

## Browsers

The end-to-end suite runs in Chromium. `e2e/phone.spec.ts` uses a phone's screen size and touch.

CI also runs the element's lifecycle, landing page and phone tests in Firefox and WebKit, and reports them without blocking a merge. To run them yourself, install both browsers first:

```bash
pnpm exec playwright install firefox webkit
BROWSERS=all pnpm test:e2e --project=firefox --project=webkit
```

If Firefox stops with "Could not find profile folder" on macOS, give it a home of its own: `CFFIXED_USER_HOME=$(mktemp -d) BROWSERS=all pnpm test:e2e --project=firefox`.

## Where things are

| Path | |
| --- | --- |
| `src/elements` | The `<auto-visualizer>` element. The build reads its attributes and types from the props in `Statechart.tsx`, so declare them there. |
| `src/canvas` | Layout, drawing, themes and SVG export. `Canvas.tsx` is the chart; `StateNode.tsx` and `TransitionEdge.tsx` draw what is on it. |
| `src/machine` | Running a machine: the worker, the in-page engine, simulation. `graph.ts` reads its shape, and `reach.ts` where it can go. |
| `src/mermaid` | Mermaid state diagrams to machine code. |
| `src/app` | The playground. |
| `src/review` | The pull-request review and the CLI. `compare.ts` finds what changed, and `markdown.ts` writes the comment. |
| `src/mcp` | The MCP server and its view. |
| `e2e` | Playwright tests and goldens. |
| `skills` | Agent skills. |
| `docs` | The documentation. |
| `site` | The docs site: Astro Starlight, with the pages in `docs`. |

## Reporting a vulnerability

Do not open a public issue for a security problem. See [SECURITY.md](SECURITY.md).

## Licence

Contributions are made under the project's licence, Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
