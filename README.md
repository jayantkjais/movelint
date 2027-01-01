<p align="center">
  <a href="https://jayantkjais.github.io/movelint/"><img src="docs/brand/route.svg" alt="MoveLint" width="324"></a>
</p>
<p align="center">
  Preview a Git rename and see which CODEOWNERS reviewers, GitHub Actions checks and AGENTS.md guides would change.
</p>
<p align="center">
  <a href="https://jayantkjais.github.io/movelint/">Open the checker</a> · <a href="https://github.com/jayantkjais/movelint/releases/download/v0.2.1/movelint-demo.html">Download offline</a> ·
  <a href="#check-your-repository">CLI</a> ·
  <a href="#github-action">GitHub Action</a> ·
  <a href="docs/usage.md">Matching rules</a> ·
  <a href="https://github.com/jayantkjais/movelint/actions/workflows/tests.yml">Tests</a> ·
  <a href="LICENSE">MIT</a>
</p>

<p align="center">
  <a href="https://jayantkjais.github.io/movelint/"><picture>
    <source media="(max-width: 510px) and (prefers-color-scheme: dark)" srcset="docs/brand/example-phone-dark.png">
    <source media="(max-width: 510px)" srcset="docs/brand/example-phone-light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/example-dark.png">
    <img src="docs/brand/example-light.png" alt="Previewing a move into packages/refunds shows a different reviewer, a missing payments check and a lost directory guide." width="920">
  </picture></a>
</p>

[Run the sample move](https://jayantkjais.github.io/movelint/). In the built-in example, the new path for `refund.ts` no longer matches the `@payments` ownership rule, the payments workflow or the service’s agent guide. Select the crane to try a fix, then expand a row to see the matching rules.

## Compare two destinations

The screenshot below shows a different repository, `ferry-booking`. Its CODEOWNERS file assigns `services/tickets/refund.ts` to `@booking`. Moving the file to `packages/refunds/` loses that owner, a workflow and a guide. Moving it to `services/tickets/billing/` keeps all three.

**Try it with your own repository**

1. [Open MoveLint](https://jayantkjais.github.io/movelint/), select **Choose repository** and pick the root folder. If you use `.github`, check that its policies appear in the list.
2. Search for a file or folder. Enter the new path relative to the root. For a single file, include the filename.
3. Open **Compare another destination**, enter the alternative and select **Compare paths**.
4. Select either result to inspect the matching rules. Folder results list files with lost coverage first. On phones, **Edit paths** returns to the inputs without clearing the comparison.
5. Download the selected report as HTML, JSON or Markdown. Use HTML or JSON for complete results on larger moves.

<p align="center">
  <a href="https://jayantkjais.github.io/movelint/"><picture>
    <source media="(max-width: 510px) and (prefers-color-scheme: dark)" srcset="docs/brand/preview-phone-dark.png">
    <source media="(max-width: 510px)" srcset="docs/brand/preview-phone-light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/preview-dark.png">
    <img src="docs/brand/preview-light.png" alt="Two destinations for refund.ts. Moving to packages loses a reviewer, one workflow trigger and a guide. Keeping it in the ticket service preserves all three." width="920">
  </picture></a>
</p>

The browser indexes names and reads only selected policy files. It makes no edits or uploads. A folder may include untracked files and omit hidden entries. Review the [browser limits](docs/usage.md#browser-preview) and check the actual commit with the CLI.

## Try a rename

In the built-in payments example, `services/payments/refund.ts` moves to `packages/refunds/refund.ts`. The file contents stay the same. For the next edit, CODEOWNERS matches `@platform` instead of `@payments`.

Download [movelint-demo.html](https://github.com/jayantkjais/movelint/releases/download/v0.2.1/movelint-demo.html) and open it in your browser. The example works offline and uses the same matching code as the command line.

1. Choose **Tests folder**. Open **GitHub Actions** to see which exclusion matches.
2. Return to **New package**. Select the crane or turn on **Apply the sample fix**.
3. Open **Inspect or edit the sample rules**. Try your own path patterns and save the resulting HTML report.

The offline app also supports your own repository. To inspect staged changes and previous commits, use Git and Node.js 22 or newer.

### Run the same example in the terminal

```sh
git clone https://github.com/jayantkjais/movelint.git
cd movelint
npm ci --omit=dev --ignore-scripts
node bin/movelint.mjs demo
```

The sample deliberately exits with code 1 because it finds lost rules.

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
      - uses: jayantkjais/movelint@v0.2.1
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

Run `npm ci --ignore-scripts`, then `npm test`. Tests create temporary Git repositories and compare staged and committed moves. `npm run build` builds the app in `.pages/`. Open `.pages/movelint-demo.html` for the standalone version, or run `npm run test:web` with Chrome installed. `npm run previews` recreates the desktop and phone captures from a local fixture. The standalone file embeds the script, fonts and license notices. The hosted version uses the same build.

[Contributing](CONTRIBUTING.md) · [Report a mismatch](https://github.com/jayantkjais/movelint/issues/new) · [MIT license](LICENSE)
