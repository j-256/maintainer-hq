---
title: Dependency maintenance
description: Inspect npm overrides, propose cleanup and compare Dependabot schedules.
---

# Dependency maintenance

Open **Dependencies** to find an enrolled repository, then **Inspect repository** to verify its npm overrides. To compare update times across repositories, open [Schedules](#dependabot-schedules). Workspace and project lists read saved summaries. Only a repository inspection or explicit schedule refresh contacts the provider.

## Use the dashboard

Select the GitHub source and inspection target. HQ reads the pinned commit, policy, manifests and lockfiles with the source's Contents read access. Look at the commit, inspection time and coverage before acting. Missing enrollment, missing policy and incomplete reads mean different things. Select a diagnostic to see the selector, expected and actual versions, and affected parent path.

**Include upstream releases from public npm** sends up to four parent package names to the public registry. Leave it off for private names. A published fix is a reason to inspect installed parents. Cleanup requires evidence that they have adopted it. For more parents, use the [local checker](#run-the-checks).

### Inspect an upstream-update PR

Enter the open PR number under **Inspection target**, choose **Select target**, then inspect. HQ supports PRs with the same enrolled head and base repository. Private PRs also need Pull requests read access. One candidate per source/repository shares the five-minute read window. Its evidence stays separate from the fleet's default-branch summary. A cleanup PR based on this inspection targets the update PR's head branch.

### Inspect repository credential coverage

Call `repository_credential_coverage` with the workspace and up to 50 unique IDs from `repositories_list`. Workspace readers can check configured, disabled, invalid or unavailable collection sources and write-enabled, read-only, expired or key-unavailable maintenance credentials. Zero counts mean no matching enrollment or active credential. Both sections report `grant: "not_verified"`. This metadata read neither tests GitHub permissions nor decrypts tokens. Inaccessible IDs fail the selection. [Command schemas](commands.md#discover-exact-inputs).

### Configure repository write access

An Owner opens **Manage write access > Add provider access**. Choose the exact repository allowlist, cutoff at or before token expiry, and whether reviewed writes are enabled. Review scope, then enter a dedicated fine-grained GitHub token with Contents and Pull requests write through the private-input form. Collection, Secrets and repository maintenance use separate credentials. **Verify read access** checks metadata readability. Before rotating or retiring access, inspect affected reviews and reconcile unsettled operations.

### Submit and recover a change

1. From a fresh complete inspection, select a renewal or unused-override cleanup. Renewal needs a reason, owner and deadline within 30 days. Cleanup requires an unused override and no unresolved lockfile or vulnerability failures.
2. Select an eligible writer, or **Prepare review only**. Inspect the before/after values, target branch and commit. The actor-bound review expires after five minutes. **Create pull request** records intent and rechecks identities, file digests, base head and authority.
3. Inspect the PR diff and CI on GitHub before merging into the reviewed destination. HQ creates a new branch and PR. Renewal edits the policy. Cleanup also removes the exact unused selector from one manifest and keeps the advisory regression record. The lockfile stays untouched. Inspect the destination again after merge.

If interrupted, **Reload saved outcome** reads HQ's journal. **Check GitHub outcome** lets the original submitter with unchanged authority check the original branch, commit and PR without repeating a write. Keep a partial or uncertain operation until reconciled. A branch without a PR needs deliberate GitHub recovery. Reconfirming the same review returns its original operation. A PR receipt establishes neither merge nor deployment.

Use `dependencies_list`, `repository_dependencies`, `dependency_write_access`, the `dependency_change_*` commands, `dependency_operations_list`, `dependency_operation_get` and `dependency_operation_reconcile`. Credential setup uses `provider_credential_*` reviews and private input, purpose `repositories`, kind `github-repositories`. [Command schemas](commands.md).

## Dependabot schedules

Open **Dependencies > Schedules**. Select an assignment in **Week** for details and PR history, or a day for its hourly view. Focus or hover a block for its ecosystems, directories, branches, groups, and timezone. **Other schedules** lists unknown times, unavailable repositories, and starts outside the window.

**Schedule options** lets you reload saved data, refresh enrolled repositories within the shared budget, stop unsent reads, or load more repositories. Overlaps show fresh, loaded schedules with the same nominal UTC start minute. Stale or missing schedules can hide conflicts.

**Move a schedule**

| Input | Action |
| --- | --- |
| Pointer | Drag in 15-minute increments. Drop a weekly block on a weekday to change its day. |
| Keyboard | Space grabs the block. Left/Right changes time. Alt+Left/Right changes day. Enter saves the draft. Escape cancels. |
| Form | Press Enter on an ungrabbed block. Use the form for unknown times and complex cron expressions. |

**Review and submit**

1. Check the time in your display timezone. HQ preserves the source timezone and rejects ambiguous or nonexistent local times. **Save draft** keeps changes in this tab.
2. An Operator can group edits for one repository into an expiring review. Check every affected ecosystem, directory, and before/after mapping.
3. Select scoped **Repository write access**, then **Create pull request**. Without a writer, prepare a review only. Changes to the base or file require a fresh review.
4. If interrupted, reopen **PR history** or the review URL. **Check GitHub outcome** reads the original branch and PR. After merge, reinspect the default branch.

**Read the timeline.** **Focus view** expands it. Escape exits. Daily means weekdays. Weekly defaults to Monday, timezone defaults to UTC, and GitHub assigns omitted times. The timeline projects supported intervals and cron expressions within a bounded window and flags unsupported or dense expressions. [GitHub schedule reference](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#schedule).

**File eligibility.** HQ needs one of `.github/dependabot.yml` or `.github/dependabot.yaml`. Both files, malformed YAML, duplicate keys, aliases, anchors, merges, or unsafe shared ownership block editing. Flow mappings and unfamiliar fields stay read-only. Edits preserve unrelated settings and comments.

**CLI and MCP.** Use `dependabot_schedules`, `repository_dependabot`, `dependabot_change_*`, `dependabot_operations_list`, `dependabot_operation_get`, and `dependabot_operation_reconcile`. [Schedule recovery](release.md#dependabot-schedule-recovery).

## Run the checks

From the HQ checkout, install locked dependencies and check the repository policy offline. Add the last command only to disclose the declared parent names to public npm.

```bash
npm ci
npm run check:dependencies
npm run --silent dependencies:report -- --upstream
```

Use `--root /path/to/repository` for another checkout, `--policy` for a relative policy path, or `--json` for a bounded report. Exit status is 0 for pass, 1 for runtime or requested upstream-read failure, 2 for invalid input and 4 for lifecycle violations.

## Repository-owned policy

Commit `.maintainer-hq/dependencies.json` with `schemaVersion: 1` and a `manifests` array. Each entry names its relative manifest `path` and `overrides`. Each override needs these fields.

| Fields | What to record |
| --- | --- |
| `id`, `lifecycle` | Stable repository-wide identity and `active` or `removed`. |
| `parent`, `package`, `requested`, `replacement` | Exact parent-scoped dependency selector and replacement. [npm overrides](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#overrides). |
| `advisory`, `vulnerable` | GitHub advisory ID and affected semver range. |
| `reason`, `owner`, `removeWhen` | Why the override exists, who reviews it and the specific removal condition. |
| `reviewedAt`, `reviewBy` | UTC timestamps at most 30 days apart for an active override. |

## Interpret the result

| Result | Action |
| --- | --- |
| Mitigated | The inspected lockfile resolves unaffected versions for the matching override. Review by the deadline. |
| Vulnerable | A locked copy still matches the affected range. Repair it and recheck. |
| Review due | Review and renew or remove the active override. Expiry leaves it in place. |
| Unused | No installed parent requests the overridden version. Remove the selector, mark its policy record `removed`, regenerate the lockfile and verify. |
| Invalid | Repair the diagnostic's input or coverage problem before drawing a conclusion. |
| Resolved | Keep the removed record to catch a later vulnerable resolution. |

## Scope and evidence limits

The checker covers declared manifest/npm v3 lockfile pairs, including hoisted and nested parents and development dependencies. Workspace links, aliases, arbitrary override nesting, non-semver requests, custom registries and other managers are unsupported. Symlinks and escaping paths are rejected. Stop concurrent input writers for a consistent local report. Evidence describes the lockfile at inspection time. Use CI, provider records or runtime checks to verify those separate outcomes.

| Hosted operation | Limits |
| --- | --- |
| Inspect | 1 MiB per file, 4 MiB decoded total, 12,000 tree entries, 20 GitHub calls, four public npm parents, five-minute cache/read window. Larger inputs can be checked locally within the CLI's own limits. |
| Submit | Ten new operations per workspace per five minutes, 1,000 retained dependency operations. Capacity stops new submissions. Each attempt has a one-minute lease, up to 20 evidence reads and six operation requests with six-second deadlines. |
| Reconcile | One provider check per operation per minute. |

**Inspection details** shows the reference, provider request counts and elapsed time. Use the reference with `hq.dependencies.inspected` or `hq.dependencies.operation` diagnostics. Logs exclude raw files, tokens, review reasons and provider bodies. [Platform limits](cloudflare-capacity.md#cloudflare-free-plan-compatibility).

## Hosted recovery

Test a private isolated restore before applying `0033_dependencies.sql` (inspection cache), `0034_repository_credentials.sql` (write purpose) and `0035_dependency_candidates.sql` (PR cache). Preserve original timestamps, membership, pending reviews, operation journal and the independent encryption keyring. Recover uncertain submissions using the original operation. Preserve purpose-aware readers and reconciliation during code rollback. [Dependency recovery](release.md#dependency-maintenance-recovery).

## Automation

For HQ's own dependency updates, see the [maintenance workflow](dependency-mitigations.md#automation) and these toolchain overrides.

- <span id="hqs-sharp-mitigation"></span>[Sharp native decoders](dependency-mitigations.md#hqs-sharp-mitigation)
- <span id="cloudflare-toolchain-parsing"></span>[Miniflare and the Workers test adapter](dependency-mitigations.md#cloudflare-toolchain-parsing)
- <span id="documentation-selector-parsing"></span>[Documentation CSS selector parser](dependency-mitigations.md#documentation-selector-parsing)
