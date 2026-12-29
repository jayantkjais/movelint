<p align="center">
  <a href="#try-the-move"><img src="docs/brand/route.svg" alt="MoveLint" width="340"></a>
</p>
<p align="center">
  <strong>Which rules stop applying when you move a file?</strong><br>
  Compare CODEOWNERS, GitHub Actions path filters and AGENTS.md instructions across Git renames.
</p>
<p align="center">
  <a href="#try-the-move">Try a rename</a> &nbsp;·&nbsp;
  <a href="#check-your-repository">CLI</a> &nbsp;·&nbsp;
  <a href="#github-action">GitHub Action</a> &nbsp;·&nbsp;
  <a href="docs/usage.md">Matching rules</a> &nbsp;·&nbsp;
  <a href="https://github.com/jayantkjais/movelint/releases">Releases</a>
</p>
<p align="center">
  <a href="https://github.com/jayantkjais/movelint/actions/workflows/tests.yml"><img src="https://github.com/jayantkjais/movelint/actions/workflows/tests.yml/badge.svg" alt="Tests"></a>
  <a href="package.json"><img alt="Node.js 22 or newer" src="https://img.shields.io/badge/Node.js-22%2B-3145cf"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-225b49"></a>
</p>

A team moves `refund.ts` into a new package. The file is identical. The next time someone edits it, GitHub requests a different reviewer, the payments workflow misses the change, and the package has no local instructions for coding agents.

MoveLint reads both Git snapshots and shows which rules changed. It can also preview a destination before you move the file.

<p align="center">
  <a href="#try-the-move"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/example-dark.png">
    <img src="docs/brand/example-light.png" alt="The refund.ts move loses the payments owner, payment workflow and directory guide. Extending the rules and relocating the guide restores coverage." width="920">
  </picture></a>
</p>

## Try the move

Use Git and Node.js 22 or later. The sample runs without access to your repository.

```sh
git clone https://github.com/jayantkjais/movelint.git
cd movelint
npm ci --omit=dev --ignore-scripts
node bin/movelint.mjs demo
```

The sample deliberately exits with code 1.

```text
LOSS  services/payments/refund.ts → packages/refunds/refund.ts
  - code owner  @payments
  + code owner  @platform
  - workflow  .github/workflows/payments.yml @ pull_request
  - guide  services/payments/AGENTS.md
1 move · 1 with losses · 0 to review · 0 clear
```

Run `node bin/movelint.mjs demo --repaired`. The new path now matches the payments team and workflow, and the checker recognizes the unchanged guide in its new location. [See the exact rules](src/demo.mjs).

## Check your repository

In these examples, `../shop` is an existing checkout next to MoveLint. Paths inside that repository start at its root.

```sh
# Before moving the file
node bin/movelint.mjs preview services/payments/refund.ts packages/refunds/refund.ts --repo ../shop --explain

# After staging the move and any policy changes
node bin/movelint.mjs staged --repo ../shop --format html > review.html

# Compare two commits or branches without switching branches
node bin/movelint.mjs diff main feature/refunds --repo ../shop --format json
```

Open `review.html` locally to expand the matching rules. The report works offline. Review filenames, owner names and rule patterns before sharing it. Guide contents stay out of the report.

| What to check | How a move can change it | Where to look |
| --- | --- | --- |
| Ownership | A general rule replaces a specialist team. | Last matching CODEOWNERS line, including empty overrides |
| CI | A workflow includes the old path or excludes the new one. | Event name and matching `paths` or `paths-ignore` entry |
| Instructions | A directory guide disappears, moves or changes. | Parent chain of `AGENTS.md` and `AGENTS.override.md` files |

Exit codes are **0** for no detected loss, **1** for loss, **2** for invalid input or a failed check, and **3** when a person needs to review uncertain results. Inspect the rename count. Git can treat a rewrite as a deletion and a new file.

## GitHub Action

This example adds a [job summary](action.yml) to a pull request workflow. It needs read access to repository contents. The shell steps use Bash on Linux. Pin third-party actions to a reviewed commit in production.

```yaml
name: Check file moves
on: pull_request
permissions:
  contents: read
jobs:
  moves:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
        with:
          ref: ${{ github.event.pull_request.head.sha }}
          fetch-depth: 0
          persist-credentials: false
      - uses: jayantkjais/movelint@v0.1.0
        with:
          base: ${{ github.event.pull_request.base.sha }}
          head: ${{ github.event.pull_request.head.sha }}
          fail-on: loss
```

Choose `review` to fail on uncertainty as well as loss, or `never` for a report without a policy gate. Invalid inputs still fail. Use the `status` output to read `ok`, `loss` or `review`. Both commits must be available locally. See the [merge-base example](docs/usage.md#commands) if the target branch has advanced.

## What the result means

MoveLint estimates what matches **a future edit to this one file**. GitHub uses the base branch to choose reviewers for the current pull request. Team permissions, workflow branch conditions, job expressions and personal agent settings need separate checks. Other changes can also trigger a workflow.

The checker reads local Git data and parses workflow YAML. It never runs the repository’s jobs. It reports unsupported rules for review. See [syntax, resource limits and the output format](docs/usage.md).

## Development

Run `npm ci --ignore-scripts`, then `npm test`. Tests create temporary Git repositories and compare staged and committed moves. `npm run build` builds the interactive example in `.pages/`. Open `.pages/index.html` directly or run `node scripts/smoke.mjs` with Chrome installed.

[Contributing](CONTRIBUTING.md) · [Report a mismatch](https://github.com/jayantkjais/movelint/issues/new) · [MIT license](LICENSE)
