Paseo's native sidebar lists workspaces, and your sessions sit inside them. To find a session you have to remember which workspace it is in, then open workspaces one by one.

Better Sidebar lists your sessions directly, grouped by project:

- No digging through workspaces: the session is right there, one tap opens it, and you can search session titles.
- One row per task: helpers an agent starts, and new agents that pick up a long chat, fold into that row, so the list doesn't keep growing.
- That row shows whether the task is running or waiting for you to approve something.

## How it works

The row a task shows as is called its mainline. A session is a mainline when it has the label `paseo.main=1` or its title ends with `· 主`. Every other session belongs to the nearest mainline in its parent chain, or to its top-most ancestor. When a sub-agent is running, waiting for permission, or has failed, its mainline shows that status.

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
