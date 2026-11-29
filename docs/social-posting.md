# Weekly social posts

The weekly events announcement workflow posts to Facebook, Bluesky, and Discord. Posting to X is disabled.

| Platform | Required secrets                                 |
| -------- | ------------------------------------------------ |
| Facebook | `FACEBOOK_PAGE_ID`, `FACEBOOK_PAGE_ACCESS_TOKEN` |
| Bluesky  | `BLUESKY_HANDLE`, `BLUESKY_APP_PASSWORD`         |
| Discord  | `DISCORD_LOCAL_EVENTS_WEBHOOK_URL`               |

Use a Facebook Page access token that can publish posts to the Space Coast Devs Page. Create a dedicated Bluesky app password for `space-coast.dev`; do not use the account's primary password. An unconfigured Facebook or Bluesky step is skipped; a missing Discord webhook is reported as a failure when Discord is selected.

The workflow runs when a new weekly events MDX post is added to `main`, or manually through **Actions → Announce Weekly Events Post** by supplying its date and choosing a target. Choosing `all` posts to all three destinations. To avoid duplicates on a manual retry, select only the platform that needs it.
