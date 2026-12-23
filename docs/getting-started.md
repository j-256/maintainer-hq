---
title: Getting started
description: Sign in to your workspace and create your first project, with or without a GitHub repository.
---

# Getting started

You'll need your installation's dashboard URL and an **Owner** or **Operator** role to create a project. Viewers can follow along by opening an existing project.

## Choose your workspace

1. Open the dashboard and sign in. Use the account the owner invited and accept any pending invitation.
2. Select the workspace in the sidebar. On a small screen, open **Menu** first.

**No workspace listed?** Ask the owner for an invitation. HQ does not send an invitation email. If you're setting up a new installation, follow [first-owner setup](access.md#first-owner-setup).

## Bring in your GitHub repositories

As a workspace owner, choose **Overview > Connect GitHub**. Enter the account name, choose a connection, and [review the discovered repositories](fleet-enrollment.md#import-a-github-account). HQ can create the projects and start monitoring active repositories in one import. Check the enrolled count on **Overview** and open **Coverage gaps** while the first results arrive.

## Add a project and its repository

1. Open **Projects** and choose **Create project**.
2. Name the project and optionally add a description. **Importance** sets its priority in HQ.
3. To include an existing GitHub repository, select **Enroll a repository with this project** and enter its `owner/repository` name. You can also add one later.
4. Choose **Create project** or **Create project and repository**. Open the project in **Projects** to see what you saved.

<span id="add-evidence-deliberately"></span>

To collect CI and security results for an enrolled repository, ask a workspace owner to [connect GitHub](github.md).

<span id="use-hq-day-to-day"></span>
<span id="set-your-display-preferences"></span>

Next time you sign in, open [Overview](overview.md) for failures and gaps in coverage. You can [set your preferred time zone](preferences.md) to read those results in local time.
