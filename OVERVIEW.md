Paseo's native sidebar lists workspaces, with your sessions tucked inside them. If you can't remember which workspace a session is in, you have to open them one by one to find it.

Session Sidebar lists your sessions directly in the sidebar, grouped by project:

- Open any session in one click, without digging through workspaces, or search by session title or project name.
- Sub-agents fold into the session that started them, so the list stays short as work branches out.
- See at a glance when a session, or any of its sub-agents, is running, waiting for permission, or has failed.

## How it works

Each row in the list is called a mainline, and sub-agents are folded under it. A session is a mainline when it has the label `paseo.main=1` or its title ends with `· 主` (Chinese for "main"). Every other session belongs to the nearest mainline in its parent chain, or to its top-most ancestor. When a sub-agent is running, waiting for permission, or has failed, its mainline shows that status.

## Setup

Requires Paseo 0.20.0 or later on desktop, web, iOS, or Android. After installing, open Settings > Sidebar > Sidebar view and choose Session Sidebar. The choice is saved per device.

## Capabilities

- Projects grouped as pinned, recent, and older, with five mainlines per project and "Show more" for the rest.
- Animated icons for running, needs-attention, and failed sessions. The top bar counts sessions that need attention (including failed ones) and sessions that are running; tap either count to show only those sessions.
- Search across project names, session titles, working directories, and host names.
- Host switching when more than one host is connected.
- View options: arrange by project or by time, and show workspaces.
- A "Not a Git repo" tag on projects whose folder is not a Git repository.

## Data and limits

The plugin runs only in the Paseo app. It reads sessions, workspaces, projects, and hosts through the Paseo plugin API and never sends data off your device. Preferences are stored on the device. Project colors are derived from the project name and may differ from the native sidebar. Background sessions and sessions in background workspaces are hidden.
