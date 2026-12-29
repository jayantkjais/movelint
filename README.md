<p align="center">
  <a href="#try-a-rename"><img src="docs/brand/route.svg" alt="MoveLint" width="324"></a>
</p>
<p align="center">
  <strong>Will the right team still review this file after you move it?</strong><br>
  Follow CODEOWNERS, GitHub Actions path filters and AGENTS.md through a Git rename.
</p>
<p align="center">
  <a href="https://github.com/jayantkjais/movelint/releases/download/v0.1.0/movelint-demo.html">Download the demo</a> ·
  <a href="#check-your-repository">CLI</a> ·
  <a href="#github-action">GitHub Action</a> ·
  <a href="docs/usage.md">Matching rules</a> ·
  <a href="https://github.com/jayantkjais/movelint/actions/workflows/tests.yml">Tests</a> ·
  <a href="LICENSE">MIT</a>
</p>

<p align="center">
  <a href="#try-a-rename"><picture>
    <source media="(max-width: 510px) and (prefers-color-scheme: dark)" srcset="docs/brand/example-phone-dark.png">
    <source media="(max-width: 510px)" srcset="docs/brand/example-phone-light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/example-dark.png">
    <img src="docs/brand/example-light.png" alt="Previewing a move into packages/refunds shows a different reviewer, a missing payments check and a lost directory guide." width="920">
  </picture></a>
</p>

## Try a rename

Move `refund.ts` into a new package. The code stays the same. On the next edit, GitHub would ask the platform team for review, the payments workflow would miss the file and the local agent guide would no longer apply.

Open [movelint-demo.html](https://github.com/jayantkjais/movelint/releases/download/v0.1.0/movelint-demo.html) in your browser. The example works offline and uses the same matching code as the command line.

1. Choose **Tests folder**. Open **GitHub Actions** to see which exclusion matches.
2. Return to **New package**. Select the crane or turn on **Apply the sample fix**.
3. Open **Inspect or edit the sample rules**. Try your own path patterns and save the resulting HTML report.

The browser works on a sample repository. To check real files, use the CLI with Git and Node.js 22 or newer.

### Run the same example in the terminal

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

| Check | Evidence in the report |
| --- | --- |
| CODEOWNERS | The last matching line on each side, including empty overrides |
| GitHub Actions | Event name and matching `paths` or `paths-ignore` entry |
| Agent instructions | The directory chain of `AGENTS.md` and `AGENTS.override.md` files |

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

Run `npm ci --ignore-scripts`, then `npm test`. Tests create temporary Git repositories and compare staged and committed moves. `npm run build` builds the interactive example in `.pages/`. Open `.pages/movelint-demo.html` for the standalone version, or run `node scripts/smoke.mjs` with Chrome installed. The standalone file embeds the script, fonts and license notices. The hosted version uses the same build.

[Contributing](CONTRIBUTING.md) · [Report a mismatch](https://github.com/jayantkjais/movelint/issues/new) · [MIT license](LICENSE)
