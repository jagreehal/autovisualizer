# Review machine changes in pull requests

How to set up the GitHub Action, what it posts, and how to run the same review from the command line.

## Add the action

Add the action, and every pull request that touches an XState machine gets one comment, kept up to date:

- a walkthrough table: each changed machine, with its states and transitions before → after
- checks: removed states and transitions, states nothing can enter any more, changed behaviour, transition functions whose target it can't read, and files it couldn't run
- a statechart of each change, which GitHub draws from Mermaid. Added states are green, removed ones red and dashed, and unreachable ones amber. Added and removed transitions start with `+` and `−`. A `diff` lists it all
- with `app-url`, a link that opens the change, before and after, as a chart to step through

```yaml
permissions:
  contents: read
  pull-requests: write
steps:
  - uses: actions/checkout@v7
  - uses: actions/setup-node@v7
    with: { node-version: 24 }
  - uses: jagreehal/autovisualizer@v0.15.0
    with:
      path: src/machines            # optional pathspecs
      fail-on-regression: true      # optional: fail when a machine lost a state or transition
```

It compares the pull request with the commit it branched from, so changes that landed on the base branch since then stay out of the review. It finds machines in TypeScript or JavaScript that call `createMachine`, `setup().createMachine`, `setupEffect().createMachine` or `machineFromJSON`, and in MachineJSON files (`machineToJSON` output, or any `.json` with `states`). Removed states or transitions, and states that became unreachable, make the merge risk high. Changed behaviour, a state that moved, was renamed or changed kind, a target it can't read, or a file it couldn't run, makes it moderate.

Changed behaviour is what a machine does differently with the same states and transitions:

- a condition: `payment --FAIL--> declined: when context.attempts >= 2 → when context.attempts >= 5`
- a timer: `choosing --after--> idle: after 60000ms → after 30000ms`
- what is invoked, or runs on entry or exit: `sending invokes: store → persist`

Anything else that was rewritten, such as the context a transition sets, is listed without saying how: `payment --FAIL-->: its definition changed`. Comments, formatting and descriptions don't count. Nor does code in the files a machine imports.

Changed behaviour never fails the job.

A state with its own `id` that moved to another parent, or was renamed, is reported as that (`address: moved from checkout to the top level`) and drawn at both places. When a machine in a file can't be built, the report names the file with XState's reason, and still covers the machines before it.

The review runs the machine files, the same as your tests do. Imports other than `xstate`, `@xstate/effect` and `effect` get stand-ins, so a machine can import its own actions and helpers. Use the `pull_request` trigger. The action refuses `pull_request_target`, which would run a fork's code with a write token.

## What else it does

- **Warnings on the changed files.** In the pull request's Files tab, each changed machine file gets a `::warning` annotation for removed states, removed transitions, states that are no longer reachable, changed behaviour and targets that can no longer be read.
- **No comment when no machine changed.** When a change touches no machine, the action posts no comment. If it commented earlier on that pull request, it deletes that comment.
- **A prebuilt CLI.** Used at a release tag (`@v0.12.0`), or pinned to the commit that tag is on, the action installs that release's review CLI from npm. At a branch or any other commit it builds the CLI from its own source instead, which takes longer, so you always run the code you named.
- **A job summary.** The report is also written to the job summary, so a fork's pull request, whose token can't comment, still has it.

## Inputs

| Input | Default | |
| --- | --- | --- |
| `path` | `''` | Git pathspec(s) to review, space separated. Empty reviews the whole change. |
| `base` | `''` | Ref to compare against. Defaults to the PR base, or the previous commit on push. |
| `head` | `''` | Ref holding the change. Defaults to the PR head, or HEAD on push. |
| `comment` | `'true'` | Post (and keep updating) one review comment on the pull request. |
| `fail-on-regression` | `'false'` | Fail the job when merge risk is high (a machine lost a state or transition, or a state became unreachable). |
| `diagrams` | `'open'` | Statecharts in the comment: open (expanded) or collapsed. |
| `app-url` | `''` | An Autovisualizer deployment, such as `https://auto-visualizer.vercel.app`. Adds a link to each changed machine that opens the change, before and after, to step through. The machines travel in the part of the link that browsers don't send to the server. A machine too large for a 10,000-character link gets none. |
| `cli` | `''` | Command that runs the review. Empty uses the CLI from npm at a release tag or its commit, and builds it from this action's source anywhere else. |
| `render` | `''` | Markdown files whose statecharts to draw, space separated. Set it to render and commit SVG images instead of reviewing. See [READMEs and pull requests](readme-and-prs.md). |
| `github-token` | `${{ github.token }}` | Token used to post the comment. |

## Outputs

| Output | |
| --- | --- |
| `risk` | Merge risk: low, moderate or high. |
| `report` | Path of the markdown report. |
| `changed` | How many machines the change added, removed or altered, plus files that could not be read. 0 when the change touches no machine. |

The outputs are set by a review. A `render` run sets none.

```yaml
- uses: jagreehal/autovisualizer@v0.15.0
  id: statecharts
- if: steps.statecharts.outputs.changed != '0'
  run: echo "Merge risk is ${{ steps.statecharts.outputs.risk }}"
```

## The command line

The review CLI is the package's bin, so it runs with `npx` in any repository. It needs Node 24 or later.

```bash
npx autovisualizer review --base origin/main
npx autovisualizer render README.md        # needs @playwright/test, see below
npx autovisualizer mermaid diagram.mmd -o machine.ts
```

### `review`

```bash
npx autovisualizer review [pathspec...] --base origin/main [--head HEAD]
```

Prints the review of the change between `--base` and `--head`. The word `review` is optional.

| Option | Default | |
| --- | --- | --- |
| `pathspec...` | the whole change | Git pathspecs to review. |
| `--base <ref>` | `HEAD` | Ref to compare against. |
| `--head <ref>` | | Ref holding the change. |
| `--format`, `-f` | `markdown` | `markdown` or `json`. JSON carries the report, the risk and the markdown together. |
| `--output`, `-o` | | Write to this file. Without it, the report goes to stdout. |
| `--diagrams` | `open` | `open` or `collapsed`. |
| `--app-url <url>` | | Adds a link to each changed machine that opens the change. |
| `--fail-on-regression` | off | Exit with code 1 when the merge risk is high. |

### `render`

```bash
npx autovisualizer render README.md docs/guide.md [--embed public/embed]
```

Draws the statecharts the Markdown files link to as SVG images, and prints `wrote <path>` for each file it wrote. It exits with code 1 when a chart could not be drawn. `--embed` names the folder that holds `embed.js`. It defaults to the one in the package.

`render` draws in a browser, which it starts through `@playwright/test`. The package does not install that for you, so install both in your project and run it from there:

```bash
npm install --save-dev autovisualizer @playwright/test
npx autovisualizer render README.md
```

It uses Chrome when the machine has it, and Playwright's own Chromium otherwise (`npx playwright install chromium`).

### `mermaid`

```bash
npx autovisualizer mermaid diagram.mmd [-o machine.ts]
```

Converts a Mermaid state diagram to an XState machine module. It reads stdin when no file is given, and writes to stdout without `-o`. See [Mermaid diagrams](embed.md#mermaid-diagrams).
