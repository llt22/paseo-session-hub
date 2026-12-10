# Session Sidebar

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Paseo](https://img.shields.io/badge/Paseo-%3E%3D0.20.0-6366F1.svg)](https://paseo.sh)

English | [简体中文](README.zh-CN.md)

![Session Sidebar](assets/screenshot-en.png)

[Paseo](https://paseo.sh)'s native sidebar lists workspaces, with your sessions tucked inside them. If you can't remember which workspace a session is in, you have to open them one by one to find it.

Session Sidebar lists your sessions directly in the sidebar, grouped by project:

- Open any session in one click, without digging through workspaces, or search by session title or project name.
- Sub-agents fold into the session that started them, so the list stays short as work branches out.
- See at a glance when a session, or any of its sub-agents, is running, waiting for permission, or has failed.

## How sessions are grouped

Each row in the list is called a mainline, and sub-agents are folded under it. The rules:

- A session is a mainline when it has the label `paseo.main=1`, or its title ends with `· 主` (Chinese for "main").
- Any other session belongs to the nearest mainline above it in its parent chain, or to its top-most ancestor when there is none.

To mark a session as a mainline yourself:

```bash
paseo agent update <agent-id> --label paseo.main=1
```

## Features

**Status that bubbles up**
- Running: a spinning loader. Needs attention (permission request and similar): an amber bell that swings twice, then rests. Error: the same bell in red. Idle: a faint dot.
- When a sub-agent is waiting for permission, has failed, or is running, its mainline shows that status. Ordering and times use the latest activity in the whole subtree.
- The top bar counts sessions that need attention (including failed ones) and sessions that are running, with the same icons. Each count is a button: tap "needs attention" or "running" to show only those sessions, and tap it again to show all.

**Organized by project**
- Projects are grouped as **Pinned → Recent → Older** (Older is collapsed). Recent holds active projects and the project you are in, plus up to six other recently used projects.
- Each project shows five mainlines; the rest sit behind "Show more". Active rows and the current row always show.
- Projects whose folder is not a Git repository carry a small "Not a Git repo" tag.
- When you open a sub-agent, its mainline is highlighted and its project expands.
- Long session titles wrap to at most two lines.

**Find things fast**
- Search matches project names, session titles, working directories, and host names.
- Switch between hosts when more than one is connected, with status on each host.
- View options: arrange by project or by time, and show workspaces.

**Workspaces (off by default)**
- Turn on "Show workspaces" to group sessions under each workspace inside a project. Worktrees show a branch icon. Tap a workspace title to open it and start a new session there.

**Actions**
- Tap a row to open the session in Paseo.
- Open the project menu (shown on hover on desktop, always shown on touch screens) to create a workspace or pin the project.

## Install

```bash
paseo plugin install https://github.com/llt22/paseo-session-hub.git
```

1. Requires Paseo `>= 0.20.0`.
2. Open **Settings → Sidebar → Sidebar view** and choose **Session Sidebar**. The choice is per device, so pick it once on desktop and once on mobile.

## Privacy and limits

- The plugin runs only in the Paseo app. It reads sessions, workspaces, projects, and hosts through the Paseo plugin API and never sends data off your device.
- Preferences (host, arrangement, pins, collapsed projects, workspace toggle) are stored on the device.
- Project colors are derived from the project name, so they may differ from the native sidebar.
- Background sessions and sessions in background workspaces are hidden.

## Development

```bash
bun install
bun run typecheck                 # type check
paseo plugin reload session-hub   # reload after edits
paseo plugin logs session-hub     # view logs
```

```text
client/
  mainline-sidebar-view.tsx   main view: data subscriptions, tiers, top bar, menus
  domain/                     pure functions: mainline detection, topology, buckets, time
  components/                 rows, project sections, status icons, host switcher, menus
  theme.ts  i18n.ts  prefs.ts  clock.ts
shared/settings.ts            device preferences schema
index.client.tsx              entry: registers the sidebar view
```

Screenshots use made-up projects and sessions. Regenerate them by opening `assets/screenshot-source/index.html?lang=en` (or `?lang=zh`) in Chrome at 1280×800, 2× scale.

The UI uses only React Native primitives and components from `@getpaseo/plugin/client/ui`; it does not touch the DOM. The plugin ID stays `session-hub` so existing installs and preferences keep working.

## License

[MIT](LICENSE)
