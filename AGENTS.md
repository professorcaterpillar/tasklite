# Development Rules

- This environment is for development and testing only.
- Never modify production systems or databases.
- Never disclose credentials, tokens, or SSH private keys.
- Create feature branches for development work.
- Do not push commits without explicit approval.
- Do not modify host networking or firewall settings.
- Do not install system packages without approval.
- Do not delete Docker volumes without approval.
- Test changes before presenting them for review.
- Document new API endpoints and configuration changes.

## Starting a new chat

1. Read these rules, `README.md` (workflows, setup and API) and the requested
   section of `recommendations.md`. Check for more specific instructions in
   the directories you will edit. The checklist records previous work.
   Reproduce the issue against the current code before choosing a fix.
2. Run `git status -sb --untracked-files=all` and `git log -1 --oneline`.
   Preserve user changes. Continue the right branch for ongoing work. For new
   work, start from the intended base, normally an up-to-date `main`, and run
   `git switch -c feature/short-description` with a meaningful branch name.
3. Read the relevant code and tests. Keep changes scoped to the request.
   Mark requested checklist items complete as you verify them. Leave deferred
   work alone. Update README for workflow, API, build or configuration changes.
4. Test the original failure, implement the change and confirm the fix. Add
   regression coverage for a new behavior or a bug the suite missed.

### Keep real tasks safe

- Use a fresh directory with synthetic tasks and **a fresh browser profile**
  or isolated browser context. Never mount or inspect the user's task files
  for tests. The server runs cleanup at startup, and a browser can replay
  pending edits when it reconnects. A different checkout on the same port
  still shares an origin with a previous instance.
- Run only one server per data directory. `npm start` uses `data/` **beside
  server.js**. Changing the shell's working directory or `PORT` alone does not
  isolate storage. Keep `data/`, backups, `.env`, credentials, browser state,
  dependencies, builds and screenshots out of Git. Use the browser's private
  test context for reloads and offline tests. Never clear a user's site data.
- If a port is occupied, leave the existing service alone. Never aim Vite, a
  test, a second browser or a cleanup run at an unknown server. Stop only
  listeners and containers created for your test. Request the narrow access
  needed for restricted Git metadata, loopback listeners, or development Docker.
  Report any blocked checks and state what you could verify independently.

## Install, test and build

Use the repository root, Node.js 22+ and npm. The container uses Node 22.
Use `npm ci` on a fresh checkout or after dependency changes. It replaces
`node_modules/`. Keep `package.json` and `package-lock.json` in sync. Use
`npm ci --offline` only when the dependencies are cached.

```sh
npm ci
npm test
npm run build
git diff --check
```

For code changes, run focused tests during development, then the full suite
and production build before review. `npm test` runs Node's built-in test runner.
Check the exit code, failures, skips and test count. The tests intentionally
simulate malformed JSON, access errors and full disks. Expect storage error
messages during these tests. Check the named assertions and final summary.
`npm run build` must produce `dist/index.html` and compiled assets. There is
no separate lint script. For documentation alone, check commands, links,
paths and whitespace. Verify any build or test instructions you change.

### Choose focused checks

| Area | Command | What to verify |
| --- | --- | --- |
| Editor, board and keyboard | `node --test test/board.test.mjs` | React Strict Mode in jsdom, date movement, dialogs, validation, deletion, print options |
| Recurrence | `node --test test/recurrence.test.mjs` | Stable occurrence identity, overdue work, movement, completions, month ends, leap years and custom intervals |
| Dates and task views | `node --test test/views.test.mjs` | Seven distinct columns, sorting, planned hours, next open occurrence and print groups |
| Offline and multi-tab sync | `node --test test/sync.test.mjs` | Pending writes, partial retries, stale reads, conflicts, IDs and rollover |
| API and storage | `node --test test/storage.test.js` | Validation, conflicts, cleanup, write faults, atomic saves, recovery and concurrency |
| Image and runtime | `npm run test:container` | Actual Docker build, non-root user, health, assets, persistence and backups on fresh tmpfs |

To target one case, use `node --test --test-name-pattern="rollover" test/sync.test.mjs`.
For date changes, run both suites in different time zones, including DST.

```sh
TZ=America/Chicago node --test test/recurrence.test.mjs test/views.test.mjs
TZ=Pacific/Auckland node --test test/recurrence.test.mjs test/views.test.mjs
```

### Local build and live testing

Use an empty, disposable development checkout for these commands. To reproduce
a committed revision in a fresh directory on Linux, first verify that Git tracks
no task files or secrets. From the repository root in a separate shell:

```sh
demo="$(mktemp -d)"
git archive HEAD | tar -x -C "$demo"
cd "$demo"
npm ci
npm run build
npm start
```

`git archive HEAD` excludes uncommitted changes. To test a staged snapshot,
substitute `git checkout-index --all --prefix="$demo/"` for the archive line
after reviewing the staged files. Include new sources and tests.

- Express serves the build at `http://127.0.0.1:3000`. From another terminal,
  check `curl --fail http://127.0.0.1:3000/health` for `{"status":"ok"}`
  and `curl --fail http://127.0.0.1:3000/api/tasks` for `[]` on first use.
  Health tests liveness only. Create, edit and reload a synthetic task to
  check persistence. Stop with Ctrl+C. Rebuild after frontend edits.
- For hot reload, leave the disposable API running and in a second terminal
  in that same checkout run `npm run dev -- --host 127.0.0.1 --strictPort`.
  Verify `http://127.0.0.1:5173/api/tasks` reaches the same test server.
  Vite proxies `/api` to `http://localhost:3000`. Check `/health` on Express.
  Restart Express after backend edits.
- If 3000 is busy, use `PORT=3100 BIND_ADDRESS=127.0.0.1 npm start` on an
  unused port. For Vite, point the proxy in the **disposable copy only** at
  `http://127.0.0.1:3100`. Do this before opening the board. Use `--port 5174`
  if Vite's port is occupied. Never commit a temporary port change.

For an end-to-end check, use the built server above or a server from
`createApp` with an explicit temporary data directory and static build path.
Check that `/` loads the actual board and a bundled JS asset loads. Create a
synthetic task, verify POST and GET, change its name and date, then reload.
Open a second clean context to confirm persistence independent of the first
tab's cache. Use a loopback-only development address and disposable files.
Stop the server after the check. A mocked browser API is useful for UI tests,
but record it separately from this end-to-end result.

## Code map and regression procedures

- `src/App.jsx` coordinates actions. `src/components/` contains the board and
  day columns, cards, toolbar, editor, dialogs, sync prompts and printing.
  `src/index.css` holds responsive and print styles. React runs in Strict Mode.
  Keep writes, ID generation and timers out of React state updaters.
- `src/dates.mjs`, `src/recurrence.mjs` and `src/taskViews.mjs` handle calendar
  arithmetic, projections, sorting, hours and print filtering. Use calendar
  dates for schedules and UTC dates for one-time completion retention.
- `src/taskApi.mjs` handles HTTP, `src/taskSync.mjs` owns durable browser state
  and the queue, and `src/useTasks.js` handles refresh and synchronization.
- `server.js` serves Express, Vite output and cleanup. `task-validation.js`
  validates writes. `task-store.js` serializes read/compare/replace operations.
  The app uses JSON files. See README for the task schema and conflict protocol.

### Running browser checks

Use real rendering for changes to controls, layouts and printed sheets.
The checked-in board suite uses jsdom. It cannot verify scrolling, touch
gestures or PDF pagination. For headless verification, use available browser
tools or a temporary Playwright/Chromium harness outside this repo. Avoid
adding browser tooling to the lockfile for a one-off check.

- Use a fresh context with `isMobile` and `hasTouch` for phone widths and a
  second desktop context (e.g. 1440×900). Record JavaScript errors. With
  Chromium, use touch gestures or the DevTools Protocol's
  `Input.dispatchTouchEvent` to exercise both axes. Check that the intended
  scroll region moved and the page width still fits the viewport.
- To test print output, intercept `window.print` in the test page, exercise
  the real print options, then use print media and `page.pdf` with
  `printBackground: true`. Check pages and rendered text, including a task
  only on the Info sheet. Save any evidence outside the checkout.

### Board, editor, print and mobile

1. Press **N** outside inputs. Check tomorrow's default date and name focus.
   Try an empty or whitespace-only name, missing date, negative hours and a
   fractional repeat interval. Save, Ctrl+Enter and Cmd+Enter should all
   reject invalid input and save valid input once. Edit a task without changing
   its ID. Cancel deletion and keep the draft, then confirm on a test item.
   Check the whole-series warning for recurring deletion.
2. Use Tab and Shift+Tab through the editor, Jump and Print. Check associated
   labels, icon button names, visible focus, focus cycling, Escape and return
   to the opener. Verify typing N in a field doesn't create another editor.
3. Check Today, Jump, cancel and board arrows over Dec 31, leap day and month
   ends. Expect seven consecutive days. Confirm open tasks before completed
   tasks, then priority, longest estimate first and name. Info and skipped
   occurrences contribute zero hours. All Tasks sorts by due date, shows
   one-time work and just the next open occurrence of each series, including
   moved dates and work outside the visible week.
4. Drag a series occurrence, move it again with arrows and return it to its
   scheduled date. Verify the original anchor and future dates. Try completing,
   reopening, skipping and restoring one occurrence. Move Forward with two
   overdue cards plus today's open card and tomorrow's regular card. Expect
   four distinct cards tomorrow, one update per affected series and no new
   changes on a second click. Check long intervals, DST, leap years, weekends,
   month-end clamping and older completions.
5. Print tomorrow with open work, completed work and Info. Expect monochrome
   by default. Check Today, each option alone and all together in print preview
   or PDF. Verify priority colors, a page break before Info, no blank extra
   group when only Info is present, no skipped rows and correct completed
   filtering. Use long notes and enough rows to check overflow and page breaks.
6. Check desktop and touch widths of 320, 360, 390 and 414 CSS pixels. Swipe
   horizontally between days and scroll vertically within a busy day. Open,
   edit and save a card, move it a day and confirm its destination after reload.
   Check for clipped actions, page-width overflow and browser console errors.
   Report browser emulation separately from physical-device testing.

### API, sync and storage

- For HTTP tests, follow `test/storage.test.js`: pass a fresh temp directory
  to `createApp`, listen on `127.0.0.1` port 0, wait for the listener, then
  close it and clean up only that fixture. Test GET, create, edit, retry and
  DELETE with the original `base`. Confirm 400 for invalid input, 409 with
  `current` for stale changes (null for deletion), and 500 for failed storage.
  Verify the original bytes survive invalid writes and failed replacements.
- Simulate unreadable and malformed files, disk-full and interrupted renames
  using mocks. Verify no partial primary file, stray temporary files or false
  success. Rotate three backups and restore an earlier version in the fixture.
  Overlap two independent writes and cleanup. Check both edits survive and
  competing writes to the same version yield one conflict.
- Verify startup and daily cleanup, including a very old due date completed
  today, the seven-day cutoff, reopening and legacy missing dates. Recurrence
  history survives. Assets, API reads and health probes must not run cleanup.
- Load the app before disconnecting. Simulate network loss locally in the test
  browser or mock fetch. Create, edit and delete, including the last task.
  Refresh with the app available. Confirm the pending count and empty list
  persist. Reconnect and verify ordered replay, retry from the first failed
  request, no duplicate IDs and a fresh server list before concluding.
- In two tabs or independent browser contexts, hold an edit while another
  client completes or deletes the task. Test both conflict choices and a new
  edit during resolution. Check stale polls, partial failures, storage errors,
  simultaneous creates and rollover. No stale resurrection, skipped queued
  writes or redundant writes to tasks already due today.

### Docker and LAN

```sh
docker compose config --quiet
npm run test:container
```

Use an authorized development Docker engine and a clean build context.
`scripts/test-container.sh` builds both stages and runs the image with no
network, no host ports and a fresh tmpfs at `/app/data`. It waits for Docker
health, runs `scripts/check-runtime.cjs` and stops only its own test container.
The runtime check requires an **empty disposable directory**. Never point it
at a live server. Verify a positive UID, assets, health, create/edit/readback,
file ownership and the previous backup. Keep the lockfile, `.dockerignore`,
both Dockerfile COPY lists and the runtime dependencies aligned.

For Compose or LAN changes check the mapped port without dumping environment
values or secrets. The following reads only port information. It does not
start a service. In a clean copy with no overrides expect 0.0.0.0:3000 by
default, then loopback and the example LAN address. The target stays 3000/tcp.

```sh
docker compose config --format json | node -pe 'Object.values(JSON.parse(require("fs").readFileSync(0)).services)[0].ports'
```

Repeat with `TASK_BIND_IP=127.0.0.1` and `TASK_BIND_IP=192.168.1.50` before
`docker compose`. For a live Compose test use a fresh checkout on an approved
Linux development host, with port 3000 and the fixed container name free.
Check the Docker context first. Use an ordinary, non-root account. Run these
steps together in the same shell, stopping if any prerequisite fails:

```sh
mkdir ./data
export TASK_UID="$(id -u)" TASK_GID="$(id -g)" TASK_BIND_IP=127.0.0.1
docker compose up -d --build
docker compose ps
curl --fail http://127.0.0.1:3000/health
# After the checks, stop only this disposable project.
docker compose down
```

Wait for startup before checking health. Verify synthetic writes, a backup,
and that writes survive a test container restart. Compose mounts `./data`
at `/app/data`. The directory must already exist and be writable by the
configured UID/GID. Never run this sequence against a preexisting deployment.
The isolated smoke test does not prove host publication or LAN connectivity.

The single shared board has no authentication. For an explicitly authorized
isolated LAN test, set `TASK_BIND_IP` to the test host's own LAN address.
A port mapping change requires `docker compose up -d --force-recreate`.
Check `docker compose ps` and open `http://<host-LAN-IP>:3000/health` and
the board on another authorized device. Loopback on that device refers to
itself. Do not change host firewall rules, expose a router port or broaden
an existing deployment. Separate Node's `BIND_ADDRESS` (loopback by default),
the image listener (all container interfaces), and the health probe (container
loopback) from the host port that Compose publishes.

## Finish and hand off

- Run `git diff --check`, `git status -sb --untracked-files=all`, and review
  the diff including new files. After staging, use `git diff --cached --check`
  and `git diff --cached --stat`. Exclude unrelated work and local artifacts.
- Report what changed, branch and commit status, commands and results, and any
  unverified behavior or blocker. Update README and this guide when procedures
  change. Future chats should be able to reproduce checks without prior chat logs.
- Commit, merge and push only within the current user's authorization. Previous
  approval for another feature does not extend to a new one. For an approved
  release, verify the target branch and remote, prefer a fast-forward merge
  when possible, push without force, then verify that `git ls-remote origin refs/heads/main` matches `git rev-parse main` and check `git status -sb`.
  GitHub's `ssh -T -o BatchMode=yes git@github.com` may exit 1 with a successful
  authentication message because it does not provide shell access. If blocked,
  check access without printing keys, credentials or verbose SSH logs.
