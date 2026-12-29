# TaskLite recommendations

Check each item after verifying the behavior described. Use synthetic tasks and a disposable data directory for persistence tests.

## High priority

### Follow-up review · storage and sync

- [ ] Prevent oversized edits from blocking every later save. A task with 60,000 ASCII characters in Notes saved successfully, but renaming it returned HTTP 413 because the request includes both versions. Verify accepted tasks remain editable and users can recover a rejected draft and sync unrelated changes without clearing browser storage.
- [ ] Prevent stale completion dates from deleting active work when changing recurrence. A daily series carrying an old one-time completion appeared open, but switching back to None restored the old completion and cleanup removed the task. Test the full conversion from a completed one-time task through a series and back, including cleanup after seven days.

### Protect task data

- [x] Distinguish a missing database from an unreadable or malformed file. Block writes after a read failure and verify the original bytes survive a subsequent save. See [task-store.js](task-store.js#L5).
- [x] Write to a temporary file in the same directory and atomically replace the database. Interrupt a save and verify the previous file remains readable.
- [x] Rotate backups and test restoring a previous version.
- [x] Return an HTTP error when persistence fails. Simulate a failed write for both POST and DELETE and check the response. See [server.js](server.js#L71).
- [x] Check HTTP status and network errors on every mutation, including rollover. Show failed changes and allow retry without losing the edit. See [taskApi.mjs](src/taskApi.mjs#L1).

### Keep browser and server data consistent

- [x] Show connection status and pending changes. Queue offline edits and reconcile them on reconnect before replacing browser state. Verify creates, edits and deletions survive a refresh and reconnection. See [useTasks.js](src/useTasks.js#L15).
- [x] Persist an empty offline list. Delete the last task and reload offline to verify it stays deleted.
- [x] Protect pending changes from delayed polling responses. Test a refresh that starts before a save and returns afterward.
- [x] Detect conflicting updates from two tabs or devices. Verify a stale edit cannot silently overwrite a newer completion or restore a deleted task.

### Preserve recurring work

- [x] Support moving one occurrence and explicitly editing the whole series. Verify drag, mobile arrows and Move Forward preserve future dates when postponing a single occurrence. See [App.jsx](src/App.jsx#L23).
- [x] Define how multiple overdue occurrences and tasks already scheduled tomorrow should carry forward. Verify the resulting task count and distinguish deferred, skipped and completed occurrences.
- [x] Fix overdue projection for long intervals. Verify a task repeating every 30 days remains visible on days 22 through 29 if unfinished. See [recurrence.mjs](src/recurrence.mjs#L63).
- [x] Align completion retention with projection so completed occurrences stay completed for intervals exceeding 1,000 days. See [server.js](server.js#L13).

### Regression tests

- [x] Add a repeatable test command (`npm test`) covering persistence failures, offline recovery, concurrent edits and recurrence movement. Include month ends, leap years, daylight saving changes and custom intervals.

## Medium priority

### Follow-up review · dates and recurrence

- [ ] Add fully customizable recurrence like iOS, including repeat intervals, multiple weekdays, patterns such as the second Tuesday of each month, and optional end dates or occurrence counts.
- [ ] Explain how schedule edits affect moved occurrences before saving. Start a daily series on January 1, move January 2 to January 8, then switch to weekly. January 8 shows two cards even though January 2 no longer fits the rule. Let users deliberately keep or remove affected moves without losing unrelated history.
- [ ] Apply the same rollover to one-time tasks whether the API caller omits `recurrence` or sends `none`. With the field omitted, yesterday’s open task appeared under Today on the board but retained yesterday’s date in All Tasks. Verify one update on refresh and none on the next poll.

### Task editing and validation

- [x] Validate task IDs, names, dates, priorities, estimates, recurrence rules, intervals and completion history on the server. Reject invalid submissions before writing and verify existing records still load.
- [x] Use collision-resistant IDs for new tasks and clones. Preserve existing IDs and test simultaneous creation. Move Forward keeps the original series ID and records moved dates without creating clones.
- [x] Route Ctrl/Cmd+Enter through native form validation. Verify required fields and numeric constraints match Save Task. See [TaskEditor.jsx](src/components/TaskEditor.jsx#L47).
- [x] Add confirmation or undo for deletion and make the scope of recurring series deletion explicit.
- [x] Compute bulk changes outside the React state updater and remove the timed save delay. Verified one immediate write per changed series under Strict Mode, with one entry per open occurrence and no duplicates. See [App.jsx](src/App.jsx#L23).
- [x] Save only tasks whose dates changed during rollover. Verify tasks already due today receive no extra writes. See [taskSync.mjs](src/taskSync.mjs#L99).

### Storage and deployment

- [x] Run cleanup on a controlled schedule and avoid scanning the database on static asset requests. See [server.js](server.js#L13).
- [x] Track completion dates for one-time tasks and define retention for older records. Verify a task completed today with an old due date survives cleanup.
- [x] Reduce synchronous file operations and serialize updates if introducing asynchronous writes. Verify concurrent saves preserve both changes.
- [x] Commit a dependency lockfile and use reproducible installs in both Docker stages.
- [x] Add a `.dockerignore` excluding data, Git metadata, dependencies and build output. Verify the image builds with those exclusions.
- [x] Run the container as a non-root user and verify write access to a disposable data mount.
- [x] Add a health check that avoids triggering database cleanup.
- [x] Document trusted-network deployment and add access controls before expanding access. Document new endpoints and configuration changes in the README.

### Maintainability and navigation

- [x] Extract date, recurrence and sorting functions, task API calls and synchronization logic. Verify behavior against the regression tests. See [dates](src/dates.mjs), [recurrence](src/recurrence.mjs), [task views](src/taskViews.mjs), [API calls](src/taskApi.mjs) and [sync](src/taskSync.mjs).
- [x] Split the board, day columns, cards, editor and print sheet into components. Verify keyboard entry, sorting, Info exclusion from totals and tomorrow defaults.
- [x] Add previous and next arrows to the board and verify navigation across month and year boundaries.
- [x] Add an All Tasks view sorted by due date. Show only the next occurrence of each recurring series.

## Normal priority

- [x] Add a print option to place Info tasks on a separate page.
- [x] Add a print option to hide completed tasks.
- [x] Support optional color printing and retain the monochrome default.
- [x] Associate labels with inputs, name icon buttons and verify keyboard focus in dialogs.
- [x] Verify mobile scrolling, editing and date movement on narrow screens. Checked in Chromium with touch input at 320–414 CSS pixels.

## Requested board and print changes

### Board and header

- [ ] Remove individual day scrollbars. Scroll the whole page vertically and keep day headers visible above their columns. Check a busy week on desktop and preserve horizontal swiping between days on phones.
- [ ] Move the pending count out of the strip above the header. Integrate it with the existing header controls using the same styling. Keep offline status and Retry easy to find.

### Printed day sheet

- [ ] Enlarge the Done checkboxes so they are easy to mark by hand. Check their size and alignment on paper at actual print scale.
- [ ] Size Notes to its contents. When notes are empty, keep the column about as narrow as Priority or Hours. Expand it to keep notes on one line when possible. Give full task names priority and wrap notes when space runs short.
- [ ] With **Print in color** enabled, shade the entire row red for High, yellow for Medium and green for Low. Leave Info rows unshaded, including on a separate Info sheet. Preserve the monochrome default.
- [ ] Make the outer table border equally thick and continuous on all four sides for a clean wall display. Check corners and page breaks on single-page and multipage sheets in PDF and on paper.

## Future consideration

- [ ] Evaluate SQLite if storage volume or concurrent use grows. Check migration and restore behavior using a disposable copy of representative JSON data.
