---
title: GitHub evidence
description: Review repository coverage, diagnose gaps, and configure read-only collection.
---

# GitHub evidence

Open **Settings > GitHub evidence** for the Coverage view. Each row identifies the repository, its explicit GitHub connection, accepted evidence and the latest refresh result. Search repository names or filter by connection, coverage state and lifecycle; archived repositories are excluded unless requested. Pagination bounds the displayed rows and their receipt-detail read, moving keyboard focus to the result summary when the page changes. The URL retains these choices through reload, receipt inspection and navigation between Coverage and Connections.

**Inspect** expands the individual checks and observation, acceptance and expiry times. Multiple connections retain separate results and next steps; one readable connection does not hide another connection's missing coverage. **Open refresh receipt** opens that source's exact latest run when available, or its refresh history when none is retained. **Edit connection** uses the existing revision-checked form. Viewers can inspect coverage and receipts, but only owners can edit settings.

Access or feature gaps include direct links to the affected repository's access or security settings on GitHub. **Review collector access on GitHub** offers fine-grained token, classic token, and GitHub App installation settings without assuming which credential caused a denied read. The same links appear with detailed evidence in repositories and refresh receipts. They open a new tab and remain available to HQ viewers; GitHub checks the signed-in account's permissions. After making changes on GitHub, return to HQ and refresh the connection to verify coverage. Opening a settings page does not change a coverage result or grant access.

## Choose authentication

Open the Authentication tab to use a deployment-owned [GitHub App](github-apps.md) through an explicit workspace grant. Apps are recommended; **Advanced: manual token** remains available for new and existing connections. Choose and save the credential reference deliberately, then inspect a new refresh receipt. A configured grant does not attest to provider permissions or scanner availability.

## Set up security alert access

From **Coverage**, choose **Set up alert access** on an affected repository, or select repositories from one GitHub account and start setup together. The guide keeps the selected repositories visible and checks whether you can prepare a grant. A deployment setup operator is required to prepare a new App grant. A workspace owner can review and accept a prepared grant or reuse an active collection-only grant for the exact selection.

On GitHub, install the evidence collection App for the selected repositories and review its read permissions. Back in HQ, check the installation, review the workspace grant, and save the proposed connection. **Refresh GitHub evidence** opens the results for that refresh, with a separate outcome for each scanner and repository. A successful App installation can still leave a scanner unread if the GitHub feature or its data is unavailable.

## Resolve access or feature gaps

The row names the unavailable checks. Open **Inspect** to see a remedy for each one. For a scanner, follow **Security settings on GitHub** and check that the named feature is available and enabled; code scanning also needs an analysis of the default branch. Then review the credential used by the connection. A fine-grained token or GitHub App needs the corresponding Dependabot alerts, Code scanning alerts or Secret scanning alerts read permission. The credential settings links are alternatives for different credential types, not a request to create every kind of credential. A generic denied read cannot determine whether the feature or credential is responsible.

After changing GitHub settings, choose **Refresh GitHub evidence** in the expanded connection details. Owners and operators can queue this read; viewers can inspect the result. The button explains unavailable configuration, active collection and cooldowns. A successful submission opens its exact receipt. If the response is interrupted, retry reuses the same request ID. The receipt and accepted checks establish whether the gap was resolved.

If a repository intentionally does not use a scanner, choose **Choose required scanners** and set that scanner to **Not required** under **Required GitHub security checks**, then save. Owners and operators can change these repository expectations. All scanners default to **Required**. Record the reason in the expectation note when useful. Restoring **Required** makes any remaining gap actionable again.

Scanner requirements control coverage warnings and the security expectation's required results. They do not enable features, grant permissions, change collection scope or rewrite evidence. Unread results stay visible with **Not required**, and observed findings still need attention. The original observation expiry, source configuration and repository identity must still qualify. The overall evidence health and a partial collection receipt can remain unknown or incomplete even after the chosen requirements are met.

## Interpret coverage

- **Coverage current** means the supported checks were read within their freshness window. It does not mean CI passed or there are no security findings. Open the repository for those results.
- **Required checks read** means the required checks were read, while another scanner explicitly marked **Not required** remains unread. This is a coverage decision, not proof of a clean scan.
- **Access or feature gaps** means some checks were unavailable. Inspect which checks were denied and review repository access, credential read permissions and feature availability. A denied read alone cannot identify the missing permission or prove that an upgrade is needed.
- **Collection error**, **Provider rate limited**, **Read limit reached** and **Evidence incomplete** describe different read failures or bounds. Inspect the receipt and its diagnostics; honor a reported provider cooldown before retrying.
- **Evidence stale** means the accepted observation expired. Review schedule eligibility, cooldown and receipt progress in the connection. Reloading the dashboard does not freshen it.
- **Awaiting evidence**, **Connection not configured**, **Collection disabled** and **Not collected** keep missing observations separate from missing credentials, deliberate disablement and absent enrollment. Choose or enable a connection only when collection is intended.

The latest refresh can contain a queued item that has not been attempted. Its queue time is not a successful read or fresh evidence. An older accepted result remains visible independently, and its original expiry still applies. Receipts from earlier source settings or repository names are explicitly historical; evidence under an earlier repository name does not establish coverage for the renamed record. A source's **Last complete collection** clock advances only when every selected repository is fully collected, so it may be older than accepted results from runs with access gaps.

Refresh details have their own failure and Retry state. Accepted evidence from the workspace view remains visible if that read fails, with any retained receipt details identified as an earlier successful read. Choosing one connection or narrowing the repository search can resolve an oversized selection. No coverage read contacts GitHub or requests broader provider permissions.

## Manage connections

To discover or reconcile repository enrollment using an existing source's read authority, open **Repositories > Review enrollment**. [Fleet enrollment](fleet-enrollment.md) checks either the HQ inventory or a selected owner catalog without importing all accessible repositories. Discovery and collection membership are separate choices; an unavailable read does not propose a deletion.

Choose **Connect GitHub** to name the connection, select enrolled repositories and an available server-side credential reference, and set the refresh and freshness intervals. **Configure later** saves an unconfigured source without claiming evidence. The **Connections** view contains settings, schedule and refresh controls; expand a connection's repository scope or choose **View coverage** to inspect its selected repositories. Owners manage settings; owners and operators can refresh or cancel collection; viewers can inspect status and receipts. None of these controls writes to GitHub.

**Repositories to read** lists HQ enrollment metadata, which can retain archived history for a repository removed from GitHub. Unchecked archived entries are hidden unless **Include archived repositories** is selected. Selected archived entries remain visible with an **archived in HQ** label so an owner can remove them deliberately. Filtering does not alter saved collection scope or delete history. For a removed repository still marked active in HQ, review enrollment or archive its metadata and remove it from the connection; an unavailable provider read alone is not proof of deletion.

**Refresh GitHub** queues durable work and opens its receipt. **Refresh history** shows per-repository progress, attempts, minimized evidence, and unavailable or incomplete categories. Closing the view does not cancel work. Cancellation stops pending work and prevents an in-flight result from being accepted, while retaining completed evidence. A failed or interrupted request can be inspected through history; agents must reuse the same refresh ID when retrying an ambiguous submission.

Opening history in Settings records the selected source and receipt in the page URL. Share that URL only with someone who should have workspace access; the link itself grants none. A linked older receipt can be opened even when it is outside the latest history page, until retention removes it. New [GitHub Activity events](activity.md#github-refresh-events) offer an inline receipt view that preserves the journal's filters and historical position. **Refresh receipt** reads the saved progress again without queuing another collection.

The hosted collector resumes queued work and schedules due sources through a Cron handler. Refresh eligibility is not a completion deadline: bounded work, rate limits, and backlog can delay collection, and expired evidence stays visibly stale. The loopback preview does not run a hosted scheduler or provision GitHub credentials. Production deployment and credential provisioning require their own approval.

The shared commands include `github_coverage`, `github_credentials_list`, `github_source_get`, `github_source_enroll`, `github_source_update`, `github_refresh`, `github_refresh_get`, `github_refreshes_list`, and `github_refresh_cancel`. Read their schemas with the CLI or MCP tool discovery. `github_coverage` accepts bounded explicit repository IDs and an optional connection ID, returning saved coverage and latest-run item metadata in the requested repository order. It requires workspace read authority and accepts no pagination cursor, provider URL or credential value. Source enrollment uses a stable source ID; updates and refreshes bind to the saved source revision. A refresh receipt is bound to its requesting actor, source, revision, and stable refresh ID. See the [GitHub evidence contract](github-evidence.md) for credential custody, recovery, limits, and deployment prerequisites.

Each `github_coverage` repository result includes bounded `managementLinks` with an ID, label, `href`, and repository or credential scope. Browser, CLI, and MCP clients receive the same fixed GitHub destinations for unavailable checks. Historical evidence for a previous repository name does not select remediation links for its replacement identity.

The same result includes normalized `securityRequirements`, a `required` flag on each check, and bounded `remediation` entries containing the unavailable check key, label and guidance. A repository with only deliberately unrequired gaps uses `requirements_met`. Set `expectations.githubSecurity` through the revision-checked `repository_update` command, using `required` or `not_required` for each of `dependabot`, `codeScanning` and `secretScanning`. Omitting the map from an update preserves an existing choice; send an explicit all-required map to restore the defaults. Existing bulk expectation presets preserve scanner choices and do not edit them.
