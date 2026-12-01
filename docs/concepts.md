---
title: How HQ is organized
description: Choose where to record a project, track a repository, or configure a shared provider connection.
---

# How HQ is organized

A **workspace** is the group of people who can work together in HQ. A **project** is the effort they maintain. For example, a project for a website can own its frontend repository, a deployment hook, and an uptime monitor. A project can also start empty.

## What each decision means

| In HQ | Use it to |
| --- | --- |
| Project | Group repositories and enrolled resources. Each has one owning project. |
| Importance | Give a project Standard, High, or Critical priority. An incident has its own severity. |
| Portfolio | Record whether listing the project is Undecided, Planned, Listed, or Excluded. Publishing the listing is a separate action. |
| Repository tracking | Classify a repository as Maintained or Watchlist. Its GitHub permissions are independent. |
| Expectation | Record what should be true and when to review it. Overview shows reviews when due. |
| Evidence | See what a source actually observed, when it checked, and which results it could read. |
| Activity | Follow changes and work reports attributed to a project, repository, or goal. |

## Connections own provider access

Provider connections and credentials belong to the workspace, so projects can share them. A discovered resource gets an owning project when you enroll it. Links to other repositories show where else it matters. Before changing a shared resource, check the full target and affected projects in the review. See [integration availability](integrations.md).

## Moving is different from regrouping

To regroup a repository in the same workspace, edit its project assignment. To [transfer a project to another workspace](project-transfers.md), an Owner in both workspaces must resolve dependencies and review the change in access.

## Local and hosted are the same product

[Local development](development.md) runs HQ with an isolated identity. [Local publishers](publishing.md) send checkout observations to a workspace. If a publisher goes offline, its observations age and the hosted dashboard stays available.
