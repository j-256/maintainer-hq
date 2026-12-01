---
title: Date and time preferences
description: Display dates and times in your preferred format and time zone across workspaces.
---

# Date and time preferences

Open **Settings > Date and time**, choose a date format, clock, and time zone, then check the preview and select **Save**. Your choices follow your account across devices and workspaces.

| Time zone | What you'll see |
| --- | --- |
| Local (default) | Each device's detected zone. Check the label if a time looks wrong. |
| UTC | A fixed reference across locations and seasons. |
| Named zone | Times in that location, including daylight-saving changes. |

The default format is `yyyy-MM-dd` with a 24-hour clock. Changing the display leaves schedules, expiry times, and calendar-only due dates intact. For an ambiguous time around a clock change, the Activity timestamp tooltip shows the exact UTC instant.

## Account scope and shared commands

Any workspace member can change their own preferences. Use `preferences_get` to read them and `preferences_update` to send the complete preference object with its saved revision. Both require an authorized workspace. Updates need `read` and `preferences:write`. [Inspect command inputs](commands.md).

```json
{
  "workspaceId": "example-workspace",
  "revision": 0,
  "preferences": {
    "dateFormat": "yyyy-MM-dd",
    "clockFormat": "24h",
    "timeZone": "local"
  }
}
```

Revision zero creates the record. If a save conflicts or the response is lost, read the saved choices before retrying. Your draft remains available after a failed save.

## Storage and recovery

Apply the preferences migration before deployment. Include D1's `user_preferences` in backups and retain its records and revisions through application rollbacks. When recovering an identity, explicitly decide whether to transfer its preferences. Session loading adds one indexed read. Formatting happens on the client. [Capacity and logging](cloudflare-capacity.md#cloudflare-free-plan-compatibility).
