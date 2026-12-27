# Tasks Companion

[中文说明](README.zh-CN.md) · [Installation](#installation)

Plan Obsidian tasks by week or month, repeat them on weekly or monthly cycles, and record estimates and actual time in plain Markdown, with a dedicated task form, schedule panel, and calendar view.

Obsidian Tasks schedules tasks onto specific dates, whereas many tasks belong to a week or month first and repeat at that granularity; it also lacks built-in time estimates and duration tracking. Tasks Companion addresses those two gaps while working either standalone or alongside Obsidian Tasks. The interface follows Obsidian's language automatically (English and Chinese).

![Create a task for this week, make it repeat weekly, and check it off so the next week appears right in the same note.](docs/demo.gif)

## Interface

### New task form

Create a task in the current note or another note under a chosen heading, assign a week/month plan or specific date, and set an optional time estimate.

![New task form](docs/new-task.png)

### Schedule panel

Open from any task line (or click 📆 in the calendar) to edit its plan period, scheduled date, recurrence rule, time estimate, or heading placement in one panel.

![Plan and schedule panel](docs/schedule-picker.png)

### Task calendar

Browse scheduled (`⏳`) and planned (`🗓️`) tasks by Day, Week, or Month, star (`⭐`) monthly tasks to pin them to the top, and click any item to jump to its source line.

![Task calendar view](docs/calendar-view.png)

## Features

- **Day / Week / Month / Someday planning**: Assign tasks to Today, Tomorrow, This/Next Week, This/Next Month, or Someday, with one-step undo for schedule changes.
- **Weekly and monthly recurrence (`🔂`)**: Repeat every week, every N weeks, on a specific week of the month, or annually. Completing a task preserves its history and logged time and inserts the next occurrence below its subtasks with the estimate carried forward.
- **Time estimation and tracking (optional)**:
  - Set time estimates (`⏱️ 1h30m`), log actual duration manually, or use the built-in status-bar timer to write elapsed time (`[45m]`) directly to the task line.
  - Task IDs (`🆔`) and plain-text duration fields were originally designed to pair with external day-level time trackers such as aTimeLogger. If you use a different timer app, you can open a GitHub issue or adapt the source for your setup.
  - To use planning features only, turn off **Time features** in **Settings → Tasks Companion** to hide all time controls while leaving existing Markdown records intact.
- **Note and folder summaries**: Run **Show note task summary** or embed a ```` ```tasks-summary ```` code block (leave empty for the current note, or specify a note or folder path on the first line) to view completion progress and estimated vs. actual time.
- **Task list housekeeping**: Generate unique IDs for estimated tasks, move tasks with subtasks under another heading in the same note, and move completed or cancelled tasks (with indented subtasks) to the bottom of each list.

## Markdown syntax

```markdown
- [ ] Draft project outline 🗓️ 2026-W52 ⏱️ 1h30m [45m] 🆔 k9m2 ⏳ 2026-12-27
```

- `🗓️ 2026-W52` / `🗓️ 2026-12` / `🗓️ someday`: Plan period (week, month, day, or someday).
- `⏱️ 1h30m`: Optional time estimate.
- `[45m]`: Logged actual time in plain text (`[actual:45m]` when no estimate is set).
- `🆔 k9m2`: Short unique ID for estimated tasks.
- `🔂 every 2 weeks`: Recurrence rule (Chinese rules such as `🔂 每2周` are also supported).

Companion fields are placed before native Obsidian Tasks fields (`⏳`, `📅`, `🔁`, `✅`, etc.) to avoid parsing conflicts.

## Quick start

1. Run **New task**, pick the current note or another note, and choose **This week** or **This month** under Plan.
2. Place the cursor on any task line and run **Plan or schedule current task** to update the period, date, repeat rule, estimate, or heading.
3. Run **Open task calendar** to view tasks by Day, Week, or Month.
4. Optionally run **Start or stop timer on current task** to time a task from the status bar, or disable **Time features** in settings if you do not need time tracking.

## Commands

- **New task**: Create a task in the current note or another note under a chosen heading.
- **Open task calendar**: Open the Day, Week, or Month task calendar view.
- **Plan or schedule current task**: Open the schedule panel for period, date, recurrence, estimate, or heading move.
- **Quick schedule list**: Assign a plan period or date from a command picker.
- **Undo last task schedule change**: Revert the most recent schedule change.
- **Set time estimate on current task**: Add or edit the time estimate (`⏱️`).
- **Log actual time on current task**: Manually add logged duration (`[...]`).
- **Start or stop timer on current task**: Start or stop the status-bar timer.
- **Clear pending timer after manual recovery**: After verifying and logging time manually, type `CLEAR` to discard a pending timer entry.
- **Ensure task IDs for estimated tasks in current note**: Add unique `🆔` markers to estimated tasks.
- **Move completed and cancelled tasks to bottom**: Move completed and cancelled tasks (with subtasks) to the bottom of each list.
- **Show note task summary**: Display task progress and estimated vs. actual time for the current note.

## Notes

### Using alongside Obsidian Tasks

- Works standalone without installing Obsidian Tasks.
- Verified with Obsidian 1.16.2 and Tasks 8.7.0 (editing, direct check-off, and completion inside Tasks query blocks).
- Use one recurrence syntax per task: `🔁` is handled by Tasks, `🔂` by Tasks Companion.
- When recurrence is enabled and Tasks creates a new occurrence next to a completed task, Tasks Companion clears the copied actual time and updates aligned week/month plans to follow the shifted date.
- Recurrence reacts only to completions observed while the plugin is enabled (no historical backfill), and skips paused, cancelled, ambiguous, and native `🔁` tasks.

### Feature toggles

In **Settings → Tasks Companion → Features**, **Time features** can be toggled as a group, and estimates, manual logging, the built-in timer, heading moves, and recurrence each have individual switches. Stop and resolve any running or pending timer before disabling the built-in timer.

### Timer recovery and summaries

- The built-in timer tracks wall-clock elapsed time (including while Obsidian is closed) and rounds to the nearest minute (1-minute minimum).
- Active or pending timer entries (task line, note path, timestamps) are stored locally in the plugin's `data.json`. Do not share that file publicly.
- Stopping the timer matches by unique `🆔` across the vault, or by unique task description in the original note when no ID is present. Add an ID before moving or rewriting a timed task. On conflict, elapsed time stops increasing and stays pending; resolve the conflict and stop again, or log manually and clear the pending entry.
- Summaries count Markdown task lines directly (without reading an external ledger), exclude cancelled tasks, and distinguish unlogged tasks from `0m`.

## Installation

### Manual installation

- **From ZIP**: Download `tasks-companion-<version>.zip` from [Releases](https://github.com/RandomSophia/obsidian-tasks-companion/releases), extract it into `<your-vault>/.obsidian/plugins/` so `tasks-companion/main.js` exists, then reload Obsidian and enable **Tasks Companion** in **Settings → Community plugins**.
- **Individual files**: Download `main.js`, `manifest.json`, and `styles.css` from the latest release and place them in `<your-vault>/.obsidian/plugins/tasks-companion/`.

### Build from source

Requires Node.js 18+ (no external packages needed):

```bash
node build.cjs
node tests/run.cjs
```

## Issues

Open an issue with your OS, Obsidian version, plugin version, steps to reproduce, and expected result (or feature requests for other timer integrations). Use sample text instead of private notes.

## License

[MIT](LICENSE)
