# Using MoveLint in a real repository

MoveLint asks what would match a **future edit to the renamed file** after the change lands. GitHub picks owners for the current pull request from the base branch. That makes it possible for a move to receive the expected review and still lose coverage for later edits.

## Browser preview

[Download the web app](https://github.com/jayantkjais/movelint/releases/download/v0.2.0/movelint-demo.html) and open `movelint-demo.html`. Choose the repository root in a browser with folder selection and Web Worker support. The operating system may call this step an upload. MoveLint keeps the files in this tab and makes no network request to check them. A page refresh or **Clear folder** discards the selection. Reopen the folder after editing it.

- Search for a path by name or enter the exact path. Use the arrow keys and Enter to accept a suggestion. A trailing slash identifies a directory. The destination is a new path, including the filename for a single file.
- The preview simulates the move in memory. A directory carries its nested instruction files. Matching checks each file individually and preserves guides with identical bytes. Choose a fresh destination. Merging directories, moving a CODEOWNERS or workflow file, and independent policy changes need a staged CLI check.
- Compare two locations to see which rules each one loses. Counts sum lost rules over all files, so one owner lost on three files counts three times. Select a location to inspect its evidence or download its report. HTML and JSON include every file. Markdown summarizes up to 50 files and 20 warnings.
- The file picker lists the working folder as presented by the browser. It may omit hidden files and links, or include untracked and ignored files. The checker excludes Git, Mercurial, Subversion, `node_modules`, `.DS_Store` and `._` metadata. It reads filenames and only the policy bodies selected for these paths. Check the inventory and both policy lists in the report.
- A missing rule is not proof that a file is unprotected. A folder without relevant policies produces a manual review warning. Partial visibility can still affect the result. Use the Git commands below before relying on an actual release.

The browser accepts up to 100,000 entries in the original selection, 128 path components per file, 16 million path characters in total, 500 moved source files, and 1,000 relevant policies totaling up to 8 MiB per destination. A worker runs the check with a 20-second timeout and caps the combined move records per report at four million serialized characters. It refuses oversized comparisons and paths with direction controls. Use the CLI for larger snapshots.

## Commands

Use Node.js 22 or newer and a Git checkout with the required objects. After cloning MoveLint, run `npm ci --omit=dev --ignore-scripts` in its directory. These examples assume the repository being checked is next to that directory.

```sh
node bin/movelint.mjs preview src/pay.ts app/pay.ts --repo ../shop --explain
node bin/movelint.mjs staged --repo ../shop --format markdown
node bin/movelint.mjs diff main feature/refunds --repo ../shop --format html > review.html
```

| Command | Before | After |
| --- | --- | --- |
| `demo` | Bundled payment service | Example move, optionally with `--repaired` |
| `preview OLD NEW` | `HEAD` or `--ref COMMIT` | Same policies, hypothetical file path |
| `staged` | `HEAD` | Regular Git index, including staged policy edits |
| `diff BASE HEAD` | First commit | Second commit |

Paths are case sensitive, relative to the repository root and separated by forward slashes. Quote spaces. For a filename beginning with a dash, put the options first and use `preview -- -old.ts new.ts`. Pass `--repo` to select a checkout. With no `--repo`, Git looks up the root from the working directory. Preview requires a tracked source and a free destination. For policy file moves, stage them so both snapshots include the right policies.

**Two-dot versus three-dot.** The diff compares the two endpoints directly. If the target branch advanced while your branch was open, compare from the common ancestor to isolate the branch.

```sh
base=$(git -C ../shop merge-base origin/main HEAD)
node bin/movelint.mjs diff "$base" HEAD --repo ../shop --explain
```

`--similarity 50` is the default. Git decides which additions and deletions form a rename. A larger number requires more matching content. Rewrites can disappear from the pairs, and two equally plausible matches can be paired differently. A mix of unpaired additions and deletions triggers review. Inspect the raw Git diff before lowering the threshold. Copy detection, untracked files, alternate Git indexes, submodule contents and bare repositories are outside the scope of this release.

## What each check means

### CODEOWNERS

MoveLint selects the first CODEOWNERS file found under `.github/`, at the root, then under `docs/`. A later matching line replaces earlier owners. A pattern by itself can clear the list. Account names use lowercase for comparison. Matching supports common root anchors, directory patterns, escaped spaces, `*`, `**` as a complete segment and `?`. Unsupported syntax produces warnings. The tool does not ask GitHub to validate accounts, repository access, teams or rulesets.

### GitHub Actions

The checker reads workflow files immediately inside `.github/workflows/` for `pull_request`, `pull_request_target` and branch `push` events. It evaluates literal `paths` or `paths-ignore` lists as if the file were the only change. It respects ordered exclusions, reinclusion, character ranges and the Actions meanings of `?` and `+`. A tags-only push trigger is skipped. The workflow path and event identify each check, so a workflow rename can appear as a loss and a gain.

This is a path comparison. Branch restrictions, event activity types, commit messages, other changed files, the 300-file limit, skipped jobs, repository settings and job-level expressions can change what actually runs. A workflow with no path filter covers the path even when its jobs do nothing. Invalid YAML, unsupported patterns and merge keys require manual review.

### Agent instructions

For each directory from the root to the file’s parent, MoveLint looks for a nonempty `AGENTS.override.md`, then `AGENTS.md`. It compares the resulting chains for tools started in those directories. Matching Git blob IDs identify identical instructions at a new path. A guide edited in place is marked for review. A chain over 32 KiB raises an advisory. Personal configuration, custom fallback files, agent-specific discovery and the meaning of the text are beyond this model. Check that the guide is still appropriate at its new location.

## Reading a report

| Exit | Meaning | Next step |
| --- | --- | --- |
| 0 | No detected loss, or no Git rename pair | Check that Git found the move you expected. |
| 1 | One or more previous rules disappeared | Inspect the lost and gained lists. Decide whether to carry the policy over. |
| 2 | Invalid arguments, unavailable objects or execution failure | Check the paths, revisions, index and local Git installation. |
| 3 | Incomplete evidence without a definite loss | Resolve warnings and review the affected files. |

Loss takes precedence over review. A new owner or job cannot cancel the loss of another. Run `--explain` with text for ownership lines, workflow decisions and guide chains. Markdown includes the selected ownership rules with this flag and shows up to 50 moves, losses first. HTML is a standalone, script-free report with expandable evidence. JSON contains the complete version 1 report, including warnings, counts, moves, both snapshots and unpaired counts when Git was queried.

MoveLint reads tracked policy blobs locally with Git. It does not run the workflows or interpret instruction text. Reports may contain private filenames, team names, owner email addresses and rule patterns. Review before sharing. Keep reports outside the source tree if they contain private details.

For predictable resource usage, paths are limited to 4,096 characters, patterns to 1,024, rename pairs to 5,000 and selected policy blobs to 32 MiB per snapshot. Large or incomplete repositories may need smaller comparisons. UTF-8 filenames and text policies are required. A non-regular policy file is skipped with a warning. The parser implements a subset of the published rules. Test unusual patterns on GitHub before relying on them.

## References

- [GitHub code owners](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners)
- [Workflow path filters](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onpushpull_requestpull_request_targetpathspaths-ignore)
- [Git rename detection](https://git-scm.com/docs/git-diff#Documentation/git-diff.txt--Mltngt)
- [How Codex discovers project instructions](https://developers.openai.com/codex/guides/agents-md/)
