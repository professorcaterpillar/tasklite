# tasklite
A quick task tracking application with no frills and printable day sheets.  This all came about when I made a spreadsheet with far too much automation to take care of tracking tasks, then being unable to find something that could replace it.

Simple interface, supports mobile (ish), along with the main requirements I had:
- Recurring tasks
- Totalling the time estimate for each day
- Easily move due dates to other days
- High/Medium/Low/Info prioritization
- Quick entry via keyboard shortcuts:
    - `N` opens new task creation
    - `Ctrl+Enter` or `Cmd+Enter` runs the same form checks as Save Task
    - `tab` will get you through the new task UI pretty quickly

## Some things that are chosen simply for my workflow:
- Hitting the print button defaults to tomorrow as I usually build the task list the night before.
- The "Move Forward" button moves all non-completed tasks from the current day to tomorrow
- New tasks default to being due tomorrow
- "Info" level tasks do not count to the day's time total
- Sort order is Priority -> Time Estimate (High -> Low) -> Alphabetical
- The print sheet defaults to black and white

## Recurring tasks

- Drag a card or tap its arrows to move that occurrence. The arrows start
  from the day shown on the board, even for overdue work. Moving an occurrence
  back to its original date clears the exception. **Edit series** changes the
  shared task details and schedule. **Delete series** removes the entire series.
- Today includes all unfinished occurrences due before today. **Move Forward**
  sends each open occurrence to tomorrow once. If two overdue occurrences,
  today's occurrence and tomorrow's regular occurrence are all open, tomorrow
  shows four cards. Each counts toward planned time unless its priority is Info.
  Repeating the action with nothing left today makes no further changes.
- A moved card shows its original date. **Skip occurrence** leaves a reversible
  skipped card on its scheduled day, excluded from planned hours and printouts.
  Completion and skipping are independent of moving. Completing one of several
  cards on the same day leaves the others open.
- Recurring records keep their original start date and interval. The optional
  `deferredDates` map links each original date to its new date. `skippedDates`
  and `completedDates` refer to original dates. The server retains these for
  the lifetime of the series. Older versions may already have removed completion
  history beyond 1,000 days. Missing history can make old work appear overdue.

## Board and All Tasks

The left and right arrows change the first board date by one day. The seven
columns follow that date. **Today** returns to the current day. **Jump** lets
you choose a different start date. On a phone, swipe sideways between days
and scroll vertically inside a day. Tap the pencil to edit. The arrows inside
a card move that task or occurrence relative to its displayed day.

**All Tasks** includes one-time work (including completed tasks still on file)
and each recurring series' next open occurrence from today. It considers moved
dates and skips completed and skipped dates. The list sorts by due date, then
uses the board's usual ordering for ties. It works independently of the board's
starting date. Switching back to **Board** restores that starting date.

## Printing and keyboard access

**Print** opens on tomorrow. Choose today or tomorrow and use the options
independently or together. By default the sheet is monochrome and includes
completed and Info tasks. You can hide completed work, move Info tasks to a
separate page, or enable priority colors. Empty groups do not create extra
pages. For color, select a color printer or PDF and allow background graphics
in the browser's print settings. Skipped occurrences are always omitted.

Use **N** for a new task due tomorrow. **Ctrl+Enter** or **Cmd+Enter** saves
a valid editor form. Tab and Shift+Tab stay in the dialog. Escape cancels
the editor, Jump or Print and returns focus to the control that opened it.

## Development deployment

TaskLite is a shared, single-user board. Anyone who can reach the board
can read, change and delete all tasks. Compose publishes port 3000 on all
host IPv4 interfaces by default for use on a trusted, isolated LAN. On a host
with multiple networks, set `TASK_BIND_IP` to the home LAN address. Keep
port 3000 private and do not forward it from your router. Before allowing
access beyond your trusted network, put an authenticated HTTPS reverse proxy
in front of both the board and API and restrict direct access to the backend.

### Build and try it at home

Start with a fresh checkout so testing uses its own task files. Use GitHub's
**Code** button for an HTTPS clone URL if you don't use SSH.

```sh
git clone --branch main git@github.com:professorcaterpillar/tasklite.git task-tracker-home
cd task-tracker-home
```

**Docker Compose on Linux.** Install Docker Engine with Compose v2 or later.
Run these commands as your regular user. The frontend and server build together.

```sh
mkdir -p ./data
TASK_UID="$(id -u)" TASK_GID="$(id -g)" docker compose up -d --build
docker compose ps
curl --fail http://127.0.0.1:3000/health
```

Open **http://127.0.0.1:3000** on the Docker host. On another computer,
use the **Docker host's LAN IPv4 address**, for example **http://192.168.1.50:3000**.
Use the address shown for that host in your router's device list. A browser
using 127.0.0.1 always connects to the computer running the browser.

### Updating an existing Compose instance for LAN access

From your existing checkout, update `docker-compose.yml`. Keep the same
`./data` directory and the same `TASK_UID` and `TASK_GID` values as before.
Recreate the container to apply the new port mapping. A restart alone keeps
the previous binding. For a port-only change, reuse your existing image:

```sh
docker compose up -d --force-recreate --no-build
docker compose ps
```

If you also updated the app code, replace `--no-build` with `--build`.

The optional `TASK_BIND_IP` controls which address Docker publishes on the host.
Set it in a local `.env` file next to `docker-compose.yml` before starting or
recreating the service.

| Setting | Access |
| --- | --- |
| Unset or `TASK_BIND_IP=0.0.0.0` | All host IPv4 interfaces, including loopback |
| `TASK_BIND_IP=192.168.1.50` | Only that host interface. Replace the example with the host's own LAN address and use that address on both machines. |
| `TASK_BIND_IP=127.0.0.1` | This computer only |

Confirm the intended address in `docker compose ps`. From the other computer,
visit `http://192.168.1.50:3000/health` using your host's address. Expect
`{"status":"ok"}`. If the check fails, verify the host address, check that
the devices can reach each other on TCP port 3000 and inspect
`docker compose logs --tail=50`. Run `docker compose down` to stop the test
instance. Tasks persist in `./data`.

### Running without Docker

**Direct Node build.** With Node.js 22 or newer, use this alternative in a
separate fresh checkout with port 3000 free. This also works without Docker.

```sh
npm ci
npm test
npm run build
npm start
```

Visit **http://127.0.0.1:3000** and stop the server with Ctrl+C. The Node
server creates `data/` as needed. Run only one server per data directory.

**Quick home test.** Press N, add a task, and check that its due date is
tomorrow. Add a daily task, switch to All Tasks, and check for one occurrence.
Use Jump to start on December 31 and advance one day. Check January 1, then
return to Today. Add an Info task for tomorrow and try the print options
with Save as PDF. Reload the page to check persistence.

### Container settings and health

Both Docker stages install from `package-lock.json` with `npm ci`. The runtime
omits development dependencies and runs as the image's `node` user (1000:1000).
Compose accepts optional `TASK_UID` and `TASK_GID` to match the owner of
`./data`. Use positive, non-root values. Create that directory before starting
Compose. The server needs to traverse the directory, read any existing files,
and create and rename files there. New files have mode 0600. Before upgrading
an existing development mount, back it up and check ownership of the directory,
primary file and backups. Compose refuses to create a missing bind directory.

For direct Node runs, `npm start` listens on `BIND_ADDRESS` (default
`127.0.0.1`) and `PORT` (default `3000`). The image listens on all container
interfaces so Compose can reach it through the published host port. The Compose
port mapping assumes internal port 3000.

`GET /health` returns HTTP 200 with `{ "status": "ok" }` when the web server
responds. It checks liveness only and never opens task files. Docker probes
every 30 seconds, allows five seconds per probe and marks the container
unhealthy after three consecutive failures following the startup grace period.

Run `npm run test:container` with a local development Docker engine to build
the image, check its health and verify task and backup writes as a non-root
user on a fresh tmpfs. The test uses an isolated container with no published
ports. It leaves the workspace data directory alone.

## Task storage and recovery

The server saves tasks in `data/tasks.json`. Each replacement keeps the previous file as
`tasks.json.bak.1` and rotates older copies through `.bak.2` and `.bak.3` in the same directory.
These versions share the same disk and can rotate several times during a bulk move.

One Node process must own each data directory. Within that process, API reads,
writes and maintenance use the same queue. Each update reads the latest state,
checks the original task and completes the atomic replacement before the next
operation starts. Run one replica per directory.

Cleanup runs once on startup and every 24 hours after that. A completed one-time
task with a valid `completedOn` date expires when its completion date is more
than seven calendar days old in UTC. The browser records the completion day
as YYYY-MM-DD, including while offline. The server supplies it for a new
completion when omitted. Reopening clears the date. The next completion starts
a fresh retention period. Older completed records with no reliable completion
date are retained until explicitly deleted or reopened and completed again.
Recurring completion, skip and move history is retained for the series lifetime.

If the server cannot read or save the database, the tasks API returns HTTP 500.
If a backup exists and the primary file is missing, the server waits for recovery.
To restore a development database, stop the app, preserve a copy of the data directory,
inspect the backups, and copy the desired version to `tasks.json`. Check that the
server user can read the file and write to the directory before restarting.

## Browser synchronization

The board shows connection status and the number of pending changes. Each save
stores the task list and pending changes together in browser local storage
(`task_tracker_data`). This includes an empty list after deleting the last task.
The cache contains task details and notes. Clearing site data removes the cache
and any unsent work. Offline editing requires the app to be open or loadable.

When connectivity returns, the app sends pending changes in order before
refreshing the board. It also checks every 10 seconds. If the server reports
a storage error, select **Retry** after fixing the issue. If the browser
cannot save locally, keep the tab open until the local save succeeds.

If another device changed or deleted a task, compare the two versions.
Choosing the server version discards pending changes for that task. Keeping
the browser version can replace, restore or delete the task. The server checks
the displayed version again before applying that choice.

### Tasks API

- `GET /api/tasks` returns the current task array.
- `POST /api/tasks` accepts a new task with `base` set to `null`. For an edit,
  send the complete original task in `base` and the updated task with the same
  ID in `task`. A plain task object is treated as a create.
- `DELETE /api/tasks/:id` accepts JSON with the complete original task in `base`.

A valid create looks like this.

```json
{
  "base": null,
  "task": {
    "id": "stock_check",
    "name": "Stock check",
    "dueDate": "2032-02-29",
    "priority": "Medium",
    "timeEstimate": 0.25,
    "recurrence": "weekly",
    "recurrenceInterval": 2,
    "completedDates": []
  }
}
```

New browser tasks use 128 random bits from Web Crypto. Existing IDs stay intact
when editing. The API accepts IDs containing letters, digits, underscores and
hyphens. Provide a nonblank name, a real YYYY-MM-DD date, a priority of High,
Medium, Low or Info, and a nonnegative estimate in hours with at most two
decimal places. The server checks these fields on writes and reads older
records without a migration.

Optional recurrence rules are `none`, `daily`, `weekly`, `monthly`, `yearly`,
`weekdays`, `weekends`, `last_weekday` and `last_of_day`. An interval must be a
positive safe integer. Completion and skip histories contain unique calendar
dates with no overlap. Moved occurrences map original dates to destination dates.

An invalid submission returns HTTP 400 with an `error` message. When the
server rejects a queued draft, review the two copies before discarding
pending changes for that task. Other tasks stay in the queue.

For a completed one-time task, `completedOn` is the UTC calendar date
(`YYYY-MM-DD`). The API checks this date, preserves it on later edits, and
clears it on reopening. A malformed completion date returns HTTP 400.

Writes return `{ "success": true }` when saved or when retrying an already
applied change. A stale write returns HTTP 409 with the current task in
`current`, or `null` if it was deleted. Refresh older tabs after upgrading.

## Development and regression tests

Use Node.js 22 or newer and run `npm ci` to install project dependencies,
including jsdom for board interactions. Run `npm test` for the full suite and
`npm run build` for the production frontend build. Tests use temporary files,
an ephemeral loopback server, and simulated browser storage and events.

For my own reference later:
- To list docker images: `docker images`
- To save image to file: `docker save -o image.tar image:tag`
- To load image from file: `docker load -i image.tar`
