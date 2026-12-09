In Paseo, one task rarely stays in one agent. Agents spawn helpers, and hand off to a fresh agent when their context runs out. The native sidebar lists every one of them, so after a busy day you face a long list: you can't tell which rows belong to the same task, and it is easy to miss the one sub-agent quietly waiting for your approval.

Better Sidebar shows one row per task instead of one row per agent:

- **Less clutter**: sub-agents and hand-offs fold into the session that owns the task, called the mainline.
- **Nothing missed**: when any sub-agent is running, waiting for permission, or has failed, its mainline row shows it, and the top bar counts what needs you.
- **Easy to scan**: projects are grouped as pinned, recent, and older, and long lists stay collapsed.

## How it works

A session is a mainline when it has the label `paseo.main=1` or its title ends with `· 主`. Every other session belongs to the nearest mainline in its parent chain, or to its top-most ancestor. When a sub-agent is running, waiting for permission, or has failed, its mainline shows that status.

## Setup

Requires Paseo 0.20.0 or later on desktop, web, iOS, or Android. After installing, open Settings > Sidebar > Sidebar view and choose Better Sidebar. The choice is saved per device.

## Capabilities

- Projects grouped as pinned, recent, and older, with five mainlines per project and "Show more" for the rest.
- Running, needs-attention, and error states with animated icons, plus counts in the top bar.
- Search across project names, session titles, working directories, and host names.
- Host switching when more than one host is connected.
- View options: arrange by project or by time, show workspaces, show only active sessions.
- A "Not a Git repo" tag on projects whose folder is not a Git repository.

## Data and limits

The plugin runs only in the Paseo app. It reads agents, workspaces, projects, and hosts through the Paseo plugin API and sends no data anywhere. Preferences are stored on the device. Project colors are derived from the project name and may differ from the native sidebar. Sessions in background workspaces are hidden.
