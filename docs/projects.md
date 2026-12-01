---
title: Projects
description: Create a project, prioritize it and group its repositories.
---

# Projects

Open **Projects** to create an effort, change its priorities, or organize repositories. Every repository belongs to one project. A project can have several repositories or none. The workspace determines membership and integration access.

## Organize an effort

Choose **Create project**, enter its name and description, and set its priorities. **Importance** (Standard, High, Critical) affects attention ordering. **Portfolio** (Undecided, Planned, Listed, Excluded) records a visibility decision. Exclusion requires a reason. An optional HTTPS listing URL and UTC review date help you revisit the decision. Listed records your decision without publishing or verifying a page.

Select **Enroll a repository with this project** to create both records together. If either fails, neither is created. To link an existing repository, use **Manage repositories** and review its assignment in the repository editor. Archiving a project changes its HQ lifecycle only. For a different workspace, use [Move to workspace](project-transfers.md).

## Organize repositories together

1. Choose **Organize repositories**. Search or include archived records. **Select this page** selects visible rows. **Select all matches** requires the complete result to fit the 50-repository limit. Selections persist across filters.
2. Open **Choose projects**. Keep or change individual assignments, create targets, or **Group all into one project**. Each repository needs one destination. New projects start with Standard importance and Undecided Portfolio.
3. Under **Project priorities**, edit each target once. **Review organization** shows before/after priorities and assignments for the complete selection. Priority changes also affect repositories outside the selection that share a target project.
4. Choose **Apply organization** to save the batch together. Unchanged assignments retain their revision. Repository expectations, provider settings and direct resource links retain their values. Activity records both sides of a reassignment.

A stale review preserves your choices. Go **Back to choices**, select **Use latest repository and project versions**, then review again. If Apply was interrupted, use **Check saved receipt** or **Retry same review**. Keep the original `organizationReview` URL. A missing receipt can mean Apply is still running. Closing the dialog does not cancel it.

## Metadata commands

Use `projects_list`, `project_get`, `project_create` (optional `firstRepository`) and `project_update` (expected revision). For grouping, use `projects_organize_plan`, `projects_organize_review` and `projects_organize_apply`. Reads require live workspace read access. Owners and operators with metadata-edit access can save. Organization reviews bind the actor, credential, exact choices and revisions, and expire. Conflicts reject the entire batch. [Command schemas](commands.md).

## Operator workspace

Filter Projects by lifecycle or Portfolio and sort by Importance. Open a project for its linked repositories, [Releases](releases.md), Dependencies, Hooks, Monitoring, Secrets and Activity. **Releases** defaults to an active repository with a configured GitHub source when available. Archived repositories remain selectable. Overdue Portfolio reviews appear once in Overview, even for repository-free projects.

## Association boundaries

Each enrolled hook, monitoring target and Secrets resource needs a primary project. Additional repository links can make the same resource relevant elsewhere. Before changing it, check the repositories inside and outside the project. A connection label alone assigns no resources.

Use `project_resources` to page through direct and repository-derived associations without provider calls. `resource_project` reads the assignment and `resource_project_save` saves it against the association, connection and project revisions. Disabled connections remain labeled. A discovered resource may await enrollment. Project-filtered Activity retains the project at the time of the event. Use `activity_add` with the project ID as `resourceId` for a repository-free project's notes.

## Recovery

Export privately and test an isolated restore before migrations. `0022_projects.sql` requires unique project IDs across workspaces. `0023_project_resources.sql` preserves hook links and adds event-time attribution without guessing historical links. `0036_project_containment.sql` rejects projectless repositories and saved associations. Assign orphans in their own workspace, then rerun. Keep compatible writers, stable IDs, links, receipts and journal together. [Project recovery](release.md#project-recovery) and [containment recovery](release.md#project-containment-recovery).

`PROJECT_ORGANIZATION_LIMITS` allows 50 repositories and 50 targets, 60 KiB of input, 256 KiB of review data and ten pending plans per actor. Review storage, association changes and journal triggers consume database writes. [Resource costs](cloudflare-capacity.md#cloudflare-free-plan-compatibility).
