---
title: Review fleet enrollment
description: Enroll GitHub repositories or reconcile renamed, transferred and archived records.
---

# Review fleet enrollment

As a workspace owner, open **Overview > Connect GitHub** to bring in a GitHub user or organization. **Repositories > Import from GitHub** opens the same workflow. You can start with an empty workspace.

## Import a GitHub account

1. Enter the GitHub account name and choose a **Connection**. The same credential can appear twice because you can reuse a connection or create a separate one with the same access.

   | Choice | What happens |
   | --- | --- |
   | Use an existing connection | Check the saved name, selected repository count, and credential. **Discover repositories** leaves the connection unchanged. |
   | Create a connection with saved access | Reuse a configured token or an accepted GitHub App grant. **Discover repositories** saves an empty, disabled connection you can resume after an interruption. This gives you no additional GitHub access. |
   | Set up new access | Choose **Use an existing GitHub App or register one** to start a new setup. Even workspace owners need a separate [deployment setup permit](github-app-reference.md#deployment-settings) for this step. |

2. For new access, choose **Continue with GitHub**. If HQ cannot verify your permit, ask the deployment operator to enable setup and choose **Check access again**, or [request and accept a grant](github-apps.md) and use saved access.

   - Select an **Evidence collection App**. To bring in an unregistered App, open **Manage GitHub access > Manage deployment Apps > Import existing App** and follow [protected import](github-apps.md#protected-import-and-recovery). To create one, choose **Register a collection App**.
   - If the App is already installed, choose **Check GitHub installation**. Otherwise, follow **Install on GitHub**, choose repositories, then check the installation in HQ. To adjust access, choose **Manage installation on GitHub** and check again.
   - Choose **Review workspace grant**. The App may have write access on GitHub. This grant allows read-only collection. Verify every repository name, including private repositories, before **Accept and discover repositories**.

3. Check the visible count and any conflicts. An App returns only its accepted grant. Manual credentials return the owner's repositories visible to that credential. If the list looks short, check private repository access. HQ rejects incomplete pages. New repositories start selected. Existing records keep their project, tracking, expectations, and collection settings unless you explicitly select a name, archive, or collection change.
4. Open **Customize projects, tracking, and monitoring** to change defaults across new repositories, then adjust individual rows. Search and filters keep selections on other rows. By default each new repository gets its own project. A name collision adds a numeric suffix. Active repositories start monitored, forks use Watchlist, and archived repositories and their new projects stay inactive. To bring existing active records into this source too, use the **Monitor** action for existing repositories.
5. Choose **Future repositories** below the list. **Prepare review** shows the exact projects, records, source membership, and follow-up setting. Review them before **Apply reviewed changes**. The import is atomic. Closing before Apply leaves any accepted grant and empty source in place. Applying changes only HQ. Changes to collection membership or collected names cancel outstanding refreshes for the affected source.
6. **Import complete** shows how many projects and repositories HQ added. **Refresh evidence now** requests the first collection if you have operations access. **Open Overview** shows enrollment and monitoring counts alongside the work queue. Missing evidence remains a coverage gap until collection succeeds.

| Future repositories | What HQ does |
| --- | --- |
| Check daily and let me review changes | The default. Follow the dated coverage link on Overview to review missing or changed repositories. |
| Automatically enroll newly visible repositories | With a manual collection credential, opt in to adding future identities with HQ defaults. HQ skips previously visible exclusions, keeps existing configuration, and stops automatic additions on identity conflicts or lost visibility. |
| Only check when I ask | Save coverage without scheduling another account check. This leaves normal evidence collection unchanged. |

Use **Schedule > Stop daily checks** on Overview to pause discovery and automatic enrollment, even if GitHub access fails. This keeps existing evidence collection in place. Daily checks require [scheduled collection](release.md#fleet-discovery-recovery). One source follows one account. Use separate sources to follow several owners. Checks use the approving owner's live authority and the reviewed source revision. Changed access or settings require a fresh review. Even an all-repositories App installation has a fixed workspace grant. New repositories outside that grant require another operator-approved grant and import. An unseen repository might be transferred, removed, or inaccessible. HQ never deletes it automatically. Use **Review enrollment** to check known identities across owners.

## Review individual pages

Use **Review enrollment** from **Overview** or **Repositories** for smaller batches, named projects, or existing repository changes.

## Choose what to check

Select an enabled, configured GitHub source, choose a scope and press **Check GitHub**.

| Scope | What it checks |
| --- | --- |
| Changes to HQ repositories | Enrolled workspace records, including repositories outside scheduled collection. |
| Owner or organization catalog | Repositories visible to the source credential for the exact GitHub owner you enter. |

Page through the results and check observation time and coverage. Closing the dialog on Overview leaves a dated summary of the last checked page until you leave the view. Use **Review enrollment** again to check and select rows. Missing, forbidden or incomplete reads cannot establish deletion or archive state. A provider cooldown shows when to retry.

## Select and review

1. Select verified rows across pages, then **Configure repositories**. Conflicting identities need manual resolution. For each new repository, choose the owning project and tracking classification. New records require CI and security by default. Hooks and monitoring start unmanaged.
2. Select collection membership separately. New repositories stay outside collection unless selected. To remove the last member, disable the source and edit its scope under **Settings > GitHub evidence**.
3. Choose **Prepare review** to verify selected identities again. Inspect exact names, archive state and collection changes, then **Apply reviewed changes**. The batch saves together. A membership change or collected rename invalidates the source's old queued work. Removed members keep their historical observations. Archiving alone leaves collection enabled.

## Identity and stale reviews

HQ uses GitHub node identity to follow verified renames and transfers. A first lookup records the identity observed then. A reused name, contradictory identity or duplicate record needs a decision. Reviews expire from the oldest verification. If source, repository, project, identity or access changes, return to choices, adopt the updated versions, and prepare again. Replace or remove missing selections.

## Recover an interrupted request

For an account import, keep the `accountReview` URL and use **Recover review**. For a page review, keep the `fleetReview` URL with the same workspace, identity and credential. The original tab retains validated inputs for an interrupted preparation. After an uncertain Apply, use **Check saved review**, then retry only the same review and fingerprint if necessary. A missing receipt may mean the request is still running. Repeating a committed Apply returns its original receipt.

## Shared commands and bounds

Use `fleet_sources` for connections and `fleet_account_status` for dated counts. Use `fleet_account_pause` with the source and policy revision to stop daily checks. Pass a workspace, source, source revision, and owner to `fleet_account_scan`. Include its owner, scan ID, policy revision, and selected mode in `account` on `fleet_reconciliation_plan`. Set `newProject` on a new row instead of supplying an existing project ID and revision. For page discovery use `fleet_discover`. Both workflows use `fleet_reconciliation_review` and `fleet_reconciliation_apply`. Discovery needs live workspace read and admin authority. Applying also needs metadata-write authority. [Command schemas](commands.md).

Page discovery and page reviews cover up to 25 repositories. Account discovery combines up to four pages into one review of up to 100 repositories within the source limit. For larger catalogs, use page discovery or smaller grants and multiple sources. Page verification uses up to two GraphQL queries. Account review checks the complete catalog fingerprint. Discovery has a 25-second provider deadline. Each source retains one five-minute cache with its original observation time. Cursors bind to the source revision and scope. Cache changes share the credential budget and provider cooldown with Work and Releases. Saved review size, pending reviews and cleanup are bounded. [Resource costs](cloudflare-capacity.md#cloudflare-free-plan-compatibility).

Before deploying the migration, test a private restore that preserves identity bindings, receipt history and workspace-move cleanup. [Fleet discovery recovery](release.md#fleet-discovery-recovery).
