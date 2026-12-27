# Tasks Companion

[中文说明](README.zh-CN.md) · [Install](#installation)

**Plan by week or month. Track time your way.**

![Create a task for this week, make it repeat, then check it off. The next week appears in the same Markdown note.](docs/demo.gif)

Run **New task** and choose **This week**. To repeat, run **Plan or schedule current task** on that line and choose **Repeat → Weekly**. The interface automatically follows Obsidian's language (English and Chinese). No Tasks plugin or external timer is required. Turn off **Time features** in settings to hide estimates, manual logs and the built-in stopwatch.

[New task form](docs/new-task.png)

## Using Tasks alongside this plugin

Tested on Obsidian 1.16.2 with Tasks 8.7.0, including editing, checkbox completion and completion in a Tasks query. Choose one recurrence per task. Tasks handles 🔁 and this plugin handles 🔂. With recurrence enabled, a uniquely identified new Tasks occurrence next to the completed task drops copied actual time. Aligned week and month plans follow the advanced date.

## Task Syntax

```markdown
- [ ] Draft project outline 🗓️ 2026-W52 ⏱️ 1h30m [45m] 🆔 k9m2 ⏳ 2026-12-27
```

- `🗓️ 2026-W52` / `🗓️ 2026-12` / `🗓️ someday`: Plan period (week, month, day, or someday).
- `⏱️ 1h30m`: Time estimate.
- `[45m]` (or `[actual:45m]` when no estimate is set): Logged actual duration stored directly in plain Markdown.
- `🆔 k9m2`: Short collision-free task ID for estimated tasks.

Companion fields (`🗓️`, `⏱️`, actual duration) are automatically placed before native Obsidian Tasks fields (`⏳`, `📅`, `🔁`, `✅`, etc.) so both plugins interoperate cleanly.

## Planning a task

Use **New task** to choose the current note or search by path, then pick a heading or the end of the note. Choose a week or month in Plan and add a specific date in Schedule when ready. Estimates and timers are optional.

Run **Plan or schedule current task** on a task line or click 📆 in the calendar to reschedule, estimate, or move a task and its children under another heading in the same note. Open the **Repeat** tab to preview and save a weekly, monthly or custom interval.

## Recurrence and optional controls

For example, a fortnightly task uses `🔂 every 2 weeks` (Chinese rules such as `🔂 每2周` are also supported). Checking it off leaves its history and actual time intact. A new occurrence follows its subtasks and carries the estimate forward without copying the old ID, due date or scheduled day. Paused, cancelled, ambiguous and native 🔁 tasks are skipped. Only completions observed while enabled trigger new occurrences. There is no historical backfill.

In settings (**Features**), switch off **Time features** for planning without time controls. Existing Markdown records remain intact. Estimates, manual logging, the built-in timer, heading moves and recurrence also have separate switches. Stop and resolve any pending timer before disabling it.

## Features

- **Quick planning & scheduling**: Assign Today, Tomorrow, This/Next Week, This/Next Month, or Someday to the task under the cursor, with one-step undo.
- **Built-in time estimation & logging**: Set time estimates, log manual durations, or start/stop a live status-bar timer directly on any task.
- **Note-level task & time summaries**:
  - Run **Show note task summary** to inspect progress, estimated vs. actual time, and per-task ratios for the active note.
  - Embed a live ```` ```tasks-summary ```` code block in any note (leave empty for the current note, or specify a folder/note path on the first line).
- **Task calendar**: Browse scheduled (`⏳`) and planned (`🗓️`) tasks by Day, Week, or Month, star (`⭐`) monthly tasks to pin them to the top, and jump directly to any task line.
- **Task housekeeping**: Generate unique IDs for estimated tasks and move completed/cancelled tasks (along with their indented subtasks) to the bottom of each list.

## Commands

- **New task**
- **Open task calendar**
- **Plan or schedule current task**
- **Quick schedule list**
- **Undo last task schedule change**
- **Set time estimate on current task**
- **Log actual time on current task**
- **Start or stop timer on current task**
- **Clear pending timer after manual recovery** — Verify the logged duration first, then type `CLEAR` to discard the pending entry.
- **Ensure task IDs for estimated tasks in current note**
- **Move completed and cancelled tasks to bottom**
- **Show note task summary**

## Timer recovery

Elapsed time includes time while the app is closed and rounds to the nearest minute, with a one-minute minimum. Active or pending timers store the task line, note path and timestamps in local plugin data.json. Keep this file private.

Stopping scans vault Markdown notes for a unique task ID. Without an ID, only a unique description in the original note can match. Assign an ID before moving or rewriting a task. If a conflict occurs the duration stops increasing. Fix the conflict and stop again to retry, or log manually and clear the pending entry after checking the result.

Summaries count task lines, exclude cancelled tasks and distinguish missing logs from zero. They do not read an external ledger.

## Installation

### Manual installation

If using the plugin ZIP from Releases, extract it into `.obsidian/plugins/` so the entry point is `tasks-companion/main.js`. Reload and enable the plugin. Alternatively, install individual files as follows.

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest release.
2. Copy them into `<your-vault>/.obsidian/plugins/tasks-companion/`.
3. Reload Obsidian and enable **Tasks Companion** under **Settings → Community plugins**.

### Build from source

No external build packages are required (Node.js 18+):

```bash
node build.cjs
node tests/run.cjs
```

## Reporting a problem

Open an issue with your OS, Obsidian and plugin versions, steps and expected result. Use a fictional note instead of private content.

## License

[MIT](LICENSE)
