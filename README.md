# Better Sidebar

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Paseo](https://img.shields.io/badge/Paseo-%3E%3D0.20.0-6366F1.svg)](https://paseo.sh)

English | [简体中文](README.zh-CN.md)

![Better Sidebar](assets/screenshot-en.png)

A sidebar view for [Paseo](https://paseo.sh). One task rarely stays in one agent. Agents spawn helpers, and hand off to a fresh agent when their context runs out. The native sidebar lists every one of them, so after a busy day you face a long list: you can't tell which rows belong to the same task, and it is easy to miss the one sub-agent quietly waiting for your approval.

Better Sidebar shows one row per task instead of one row per agent:

- **Less clutter**: sub-agents and hand-offs fold into the session that owns the task, called the mainline.
- **Nothing missed**: when any sub-agent is running, waiting for permission, or has failed, its mainline row shows it, and the top bar counts what needs you.
- **Easy to scan**: projects are grouped as pinned, recent, and older, and long lists stay collapsed.

## What is a mainline

Better Sidebar decides which session owns a task like this:

- A session is a mainline when it has the label `paseo.main=1`, or its title ends with `· 主`.
- Any other session belongs to the nearest mainline above it in its parent chain, or to its top-most ancestor when there is none.

To mark a session as a mainline yourself:

```bash
paseo agent update <agent-id> --label paseo.main=1
```

## Features

**Status that bubbles up**
- Running: a spinning loader. Needs you (permission request or other attention): an amber bell that swings twice, then rests. Error: the same bell in red. Idle: a faint dot.
- When a sub-agent is waiting for permission, has failed, or is running, its mainline shows that status. Ordering and times use the latest activity in the whole subtree.
- The top bar counts sessions that need you and sessions that are running, with the same icons. One tap filters to just those.

**Organized by project**
- Projects are grouped as **Pinned → Recent → Older** (Older is collapsed). Recent holds active projects, the project you are in, and the six most recently used.
- Each project shows five mainlines; the rest sit behind "Show more". Active rows and the current row always show.
- Projects whose folder is not a Git repository carry a small "Not a Git repo" tag.
- When you open a sub-agent, its mainline is highlighted and its project expands.
- Session titles wrap instead of being cut off.

**Find things fast**
- Search matches project names, session titles, working directories, and host names.
- Switch between hosts when more than one is connected, with status on each host.
- View options: arrange by project or by time, show workspaces, and show only running and needs-attention sessions.

**Workspaces (off by default)**
- Turn on "Show workspaces" to group sessions under each workspace inside a project. Worktrees show a branch icon. Tap a workspace title to open it and start a new session there.

**Actions**
- Tap a row to open the session in Paseo.
- The project menu (hover, or long-press on touch screens) creates a workspace or pins the project.

## Install

```bash
paseo plugin install https://github.com/llt22/paseo-session-hub.git
```

1. Requires Paseo `>= 0.20.0`.
2. Open **Settings → Sidebar → Sidebar view** and choose **Better Sidebar**. The choice is per device, so pick it once on desktop and once on mobile.

## Privacy and limits

- The plugin runs only in the Paseo app. It reads agents, workspaces, projects, and hosts through the Paseo plugin API and sends nothing anywhere.
- Preferences (host, arrangement, pins, collapsed projects, workspace toggle) are stored on the device.
- Project colors are derived from the project name, so they may differ from the native sidebar.
- Sessions in background workspaces are hidden.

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
