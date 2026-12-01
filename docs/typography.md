---
title: Interface typography
description: Maintain readable type, controls, and supporting text across themes and screens.
---

# Interface typography

Use the `--hq-text-*` roles in `src/workspace.css` so text scales with the browser's root font preference.

| Role | Size | Use |
| --- | --- | --- |
| Caption | 0.75rem | Eyebrows, compact status labels, event timestamps |
| Metadata | 0.8125rem | Attribution, secondary facts, identifiers |
| Supporting copy | 0.875rem | Field help, detail descriptions, form labels |
| Interface copy | 0.9375rem | Activity descriptions, navigation, ordinary controls |
| Body | 1rem | Default text, item titles, mobile text inputs |
| Section heading | 1.125rem | Goal objectives and section headings |

In `src/index.css`, Tailwind's `text-xs`, `text-sm`, and `text-base` map to metadata, interface, and body text for shared controls. Use Geist Sans for reading and Geist Mono for short identifiers and timestamps.

Keep Activity titles and descriptions the same size on desktop and mobile. Wrap identifiers and goal text, stack narrow form rows, and allow navigation to scroll. Verify full text, line height, visible focus, keyboard dialogs, both themes, and an enlarged root font.

## Status and visual hierarchy

Pair a readable label and icon with a semantic color. Use green for success, red for failure, amber for warnings and overdue checks, blue for information or activity, and neutral for unknown, disabled, or unobserved states. Use the shared `--hq-success`, `--hq-danger`, `--hq-warning`, and `--hq-info` theme families.

Choose the status from the evidence and its freshness. For example, successful collection can reveal failed CI. Use an informational label for collection, show the CI outcome separately, and withdraw success when its evidence expires.

Give dialogs a concise description, recognizable section icons, and a visible action footer. Keep primary fields and operational warnings visible; place optional context, explanatory help, and diagnostic timings in labeled disclosures. Show a short summary of saved optional settings in the closed section. Collapsing a section preserves its draft, and validation opens any section containing an invalid field before focusing the first error. Keep consequential review details available before approval.
