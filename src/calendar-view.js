"use strict";

const {
    calendarTaskGroups,
    shiftCalendarDate,
    shiftCalendarMonth,
    startOfIsoWeek,
    endOfIsoWeek,
} = require("./calendar");
const { pickerLanguage } = require("./picker-language");

const WEEKDAYS_ZH = ["一", "二", "三", "四", "五", "六", "日"];
const WEEKDAYS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TASK_COLOR_COUNT = 7;

function taskColorIndex(row) {
    const key = `${row.path ?? ""}\u0000${row.id ?? row.taskId ?? row.description ?? ""}`;
    let hash = 0;
    for (let index = 0; index < key.length; index += 1) {
        hash = (Math.imul(hash, 31) + key.charCodeAt(index)) >>> 0;
    }
    return hash % TASK_COLOR_COUNT;
}

function nextTaskColorIndex(row, list) {
    const count = list.children.length;
    if (count === 0) return taskColorIndex(row);
    const firstColor = Number(list.children[0]?.dataset?.color);
    return Number.isInteger(firstColor)
        ? (firstColor + count) % TASK_COLOR_COUNT
        : taskColorIndex(row);
}

function localToday() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function dateParts(value) {
    const [year, month, day] = String(value).split("-").map(Number);
    return { year, month, day };
}

function formatDay(value, includeYear = false, lang = pickerLanguage()) {
    const { year, month, day } = dateParts(value);
    if (lang.zh) return includeYear ? `${year}年${month}月${day}日` : `${month}/${day}`;
    const opts = includeYear
        ? { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }
        : { month: "short", day: "numeric", timeZone: "UTC" };
    return new Intl.DateTimeFormat(lang.locale, opts).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

function formatPeriod(mode, anchor, lang = pickerLanguage()) {
    if (mode === "day") return formatDay(anchor, true, lang);
    if (mode === "month") {
        const { year, month } = dateParts(anchor);
        if (lang.zh) return `${year}年${month}月`;
        return new Intl.DateTimeFormat(lang.locale, { month: "long", year: "numeric", timeZone: "UTC" })
            .format(new Date(Date.UTC(year, month - 1, 1, 12)));
    }
    const start = startOfIsoWeek(anchor);
    const end = endOfIsoWeek(anchor);
    const a = dateParts(start);
    const b = dateParts(end);
    if (lang.zh) {
        return a.year === b.year
            ? `${a.year}年 ${a.month}月${a.day}日 — ${b.month}月${b.day}日`
            : `${formatDay(start, true, lang)} — ${formatDay(end, true, lang)}`;
    }
    return a.year === b.year
        ? `${formatDay(start, false, lang)} – ${formatDay(end, true, lang)}`
        : `${formatDay(start, true, lang)} – ${formatDay(end, true, lang)}`;
}

function arrangeAriaLabel(lang, description) {
    const title = description || lang.t("未命名任务");
    return lang.zh ? `安排任务：${title}` : `Schedule task: ${title}`;
}

function element(tag, className, text = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

function button(label, className, onClick, ariaLabel = label) {
    const node = element("button", className, label);
    node.type = "button";
    node.setAttribute("aria-label", ariaLabel);
    node.addEventListener("click", onClick);
    return node;
}

function renderFailure(container, error) {
    const lang = pickerLanguage();
    container.replaceChildren();
    const detail = lang.translateError(error.message);
    const message = element("p", "tc-calendar-error", lang.zh ? `日历暂时无法读取：${detail}` : `Could not load calendar: ${detail}`);
    container.appendChild(message);
}

const PIN_PREFIX = /^(\s*[-*+]\s+\[[^\]]\]\s*)(⭐\s+)?/u;
function hasVisiblePriority(row) {
    return Boolean(PIN_PREFIX.exec(String(row.line ?? ""))?.[2]);
}

function monthPriorityContext(month) {
    return {
        isPinned: row => row.plan === month && !row.completed && !row.cancelled && hasVisiblePriority(row),
    };
}

async function toggleMonthPriority(plugin, row, month) {
    if (plugin.monthPrioritySaving) return;
    plugin.monthPrioritySaving = true;
    const lang = pickerLanguage();
    try {
        const rows = await plugin.planSourceRows();
        const matches = rows.filter(candidate => candidate.path === row.path && candidate.lineIndex === row.lineIndex && candidate.line === row.line);
        if (matches.length !== 1 || row.plan !== month || row.completed || row.cancelled) {
            throw new Error(lang.t("任务内容或位置已变化，请刷新后重试。"));
        }
        const current = matches[0];
        const pinned = hasVisiblePriority(current);
        const file = plugin.app.vault.getAbstractFileByPath(current.path);
        if (!file) throw new Error(lang.t("找不到任务来源文件。"));
        await plugin.changeNote(file, content => {
            const lines = String(content).split(/(\r\n|\n)/u);
            const index = current.lineIndex;
            const position = index * 2;
            if (!Number.isInteger(index) || index < 0 || lines[position] !== current.line) {
                throw new Error(lang.t("任务内容或位置已变化，请刷新后重试。"));
            }
            if (!PIN_PREFIX.test(lines[position])) throw new Error(lang.t("无法识别任务格式。"));
            lines[position] = lines[position].replace(PIN_PREFIX, (_match, prefix) => prefix + (pinned ? "" : "⭐ "));
            return lines.join("");
        });
        plugin.planSourceCache?.delete(current.path);
        refreshTaskCalendars(plugin);
    } catch (error) {
        const msg = lang.translateError(error.message);
        plugin.showNotice(lang.zh ? `置顶未保存：${msg}` : `Could not save pin: ${msg}`);
    } finally {
        plugin.monthPrioritySaving = false;
    }
}

function priorityButton(plugin, row, priority, lang) {
    if (!priority || row.completed || row.cancelled || row.plan !== priority.month) return null;
    const pinned = priority.context.isPinned(row);
    const title = row.description || lang.t("未命名任务");
    const label = lang.zh
        ? `${pinned ? "取消置顶" : "置顶"}：${title}`
        : `${pinned ? "Unpin" : "Pin"}: ${title}`;
    const node = button(pinned ? "★" : "☆", "tc-calendar-pin", () => toggleMonthPriority(plugin, row, priority.month), label);
    node.title = label;
    node.setAttribute("aria-pressed", String(pinned));
    return node;
}

function appendTask(plugin, parent, row, kind, compact = false, priority = null, lang = pickerLanguage()) {
    const task = element("div", `tc-calendar-task${row.completed ? " is-completed" : ""}${compact ? " is-compact" : ""}`);
    task.dataset.kind = kind;
    task.dataset.color = String(nextTaskColorIndex(row, parent));
    const displayName = row.description || lang.t("未命名任务");
    task.title = `${displayName}\n${row.path}`;
    const openError = error => plugin.showNotice(
        lang.zh ? `打开原任务失败：${lang.translateError(error.message)}` : `Could not open task: ${lang.translateError(error.message)}`
    );
    const title = button(
        displayName,
        "tc-calendar-task-title",
        () => plugin.openCalendarTaskSource(row).catch(openError),
        lang.zh ? `打开原任务：${displayName}` : `Open source task: ${displayName}`,
    );
    const action = button(
        "📆",
        "tc-task-schedule tc-calendar-task-arrange",
        () => plugin.openPlanPicker(action, row),
        arrangeAriaLabel(lang, displayName),
    );
    action.title = lang.t("安排到某天、某周或某月");
    task.appendChild(title);
    const pin = priorityButton(plugin, row, priority, lang);
    if (pin) { task.classList.add("has-pin"); task.appendChild(pin); }
    task.appendChild(action);
    if (kind === "planned-day") task.dataset.label = lang.t("计划日");
    parent.appendChild(task);
}

function appendDay(plugin, grid, date, rows, mode, anchor, priority, lang) {
    const day = element("section", `tc-calendar-day${mode === "month" && date.slice(0, 7) !== anchor.slice(0, 7) ? " is-outside" : ""}${date === localToday() ? " is-today" : ""}`);
    const weekdayIndex = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
    day.dataset.weekday = String(weekdayIndex);
    const head = element("header", "tc-calendar-day-head");
    const weekdays = lang.zh ? WEEKDAYS_ZH : WEEKDAYS_EN;
    const weekday = mode === "day" && date === localToday() ? lang.t("今天") : weekdays[weekdayIndex];
    head.appendChild(element("span", "tc-calendar-weekday", weekday));
    head.appendChild(element("span", "tc-calendar-day-number", mode === "month" ? String(dateParts(date).day) : formatDay(date, false, lang)));
    const tasks = element("div", "tc-calendar-day-tasks");
    const entries = rows.byDate.get(date) ?? [];
    head.appendChild(element("span", "tc-calendar-day-count", entries.length ? String(entries.length) : ""));
    if (entries.length) {
        for (const row of entries) appendTask(plugin, tasks, row, row.calendarKind, mode === "month", priority, lang);
    } else if (mode !== "month") {
        tasks.appendChild(element("span", "tc-calendar-empty-day", lang.t("空")));
    }
    day.append(head, tasks);
    grid.appendChild(day);
}

function appendPendingGroup(plugin, parent, title, rows, kind, priority = null, lang = pickerLanguage()) {
    const section = element("section", `tc-calendar-pending-group tc-calendar-pending-${kind}`);
    const head = element("header", "tc-calendar-pending-head");
    head.appendChild(element("h3", "", title));
    head.appendChild(element("span", "tc-calendar-pending-count", String(rows.length)));
    section.appendChild(head);
    if (!rows.length) {
        section.appendChild(element("p", "tc-calendar-empty-pending", lang.t("这里暂时没有待定日期的任务")));
    } else {
        const list = element("div", "tc-calendar-pending-list");
        for (const row of rows) {
            const item = element("div", "tc-calendar-pending-item");
            item.dataset.color = String(nextTaskColorIndex(row, list));
            const displayName = row.description || lang.t("未命名任务");
            const openError = error => plugin.showNotice(
                lang.zh ? `打开原任务失败：${lang.translateError(error.message)}` : `Could not open task: ${lang.translateError(error.message)}`
            );
            const titleBtn = button(
                displayName,
                "tc-calendar-pending-title",
                () => plugin.openCalendarTaskSource(row).catch(openError),
                lang.zh ? `打开原任务：${displayName}` : `Open source task: ${displayName}`,
            );
            const meta = element("span", "tc-calendar-pending-meta", row.plan || lang.t("未归类"));
            const action = button(
                lang.t("📆 安排"),
                "tc-calendar-pending-arrange",
                () => plugin.openPlanPicker(action, row),
                arrangeAriaLabel(lang, displayName),
            );
            item.append(titleBtn, meta);
            const pin = priorityButton(plugin, row, priority, lang);
            if (pin) { item.classList.add("has-pin"); item.appendChild(pin); }
            item.appendChild(action);
            list.appendChild(item);
        }
        section.appendChild(list);
    }
    parent.appendChild(section);
}

async function renderTaskCalendar(plugin, container, state) {
    const lang = pickerLanguage();
    const { t, zh } = lang;
    const version = (state.renderVersion ?? 0) + 1;
    state.renderVersion = version;
    const sourceRows = await plugin.planSourceRows();
    if (!container.isConnected || state.renderVersion !== version) return;
    const rows = calendarTaskGroups(sourceRows, state);
    const month = state.anchor.slice(0, 7);
    const priority = state.mode === "month" || state.mode === "day"
        ? { month, context: monthPriorityContext(month) }
        : null;
    if (priority) {
        const order = (a, b) => Number(priority.context.isPinned(b)) - Number(priority.context.isPinned(a));
        rows.pending.sort(order);
        rows.pendingMonth.sort(order);
        for (const entries of rows.byDate.values()) entries.sort(order);
    }
    const root = element("div", "tc-calendar");
    root.dataset.mode = state.mode;

    const toolbar = element("div", "tc-calendar-toolbar");
    const modeTabs = element("div", "tc-calendar-modes");
    for (const [mode, label] of [["day", t("日")], ["week", t("周")], ["month", t("月")]]) {
        const tab = button(label, `tc-calendar-mode${state.mode === mode ? " is-active" : ""}`, () => {
            state.mode = mode;
            plugin.renderTaskCalendar(container, state).catch(error => renderFailure(container, error));
        }, zh ? `${label}视图` : `${label} view`);
        tab.setAttribute("aria-pressed", String(state.mode === mode));
        modeTabs.appendChild(tab);
    }
    const navigation = element("div", "tc-calendar-navigation");
    navigation.appendChild(button("‹", "tc-calendar-nav-button", () => {
        state.anchor = state.mode === "day" ? shiftCalendarDate(state.anchor, -1)
            : state.mode === "week" ? shiftCalendarDate(state.anchor, -7) : shiftCalendarMonth(state.anchor, -1);
        plugin.renderTaskCalendar(container, state).catch(error => renderFailure(container, error));
    }, t("上一天／周／月")));
    navigation.appendChild(element("strong", "tc-calendar-period", formatPeriod(state.mode, state.anchor, lang)));
    navigation.appendChild(button("›", "tc-calendar-nav-button", () => {
        state.anchor = state.mode === "day" ? shiftCalendarDate(state.anchor, 1)
            : state.mode === "week" ? shiftCalendarDate(state.anchor, 7) : shiftCalendarMonth(state.anchor, 1);
        plugin.renderTaskCalendar(container, state).catch(error => renderFailure(container, error));
    }, t("下一天／周／月")));
    toolbar.append(
        modeTabs,
        navigation,
        button(t("今天"), "tc-calendar-today", () => {
            state.anchor = localToday();
            plugin.renderTaskCalendar(container, state).catch(error => renderFailure(container, error));
        }),
    );
    root.appendChild(toolbar);

    const grid = element("div", `tc-calendar-grid tc-calendar-grid-${state.mode}`);
    if (state.mode === "week" || state.mode === "month") {
        grid.setAttribute("aria-label", state.mode === "week" ? t("周一到周日，每天一列") : t("月份，每周一到周日七列"));
    }
    rows.dateKeys.forEach(date => appendDay(plugin, grid, date, rows, state.mode, state.anchor, priority, lang));
    root.appendChild(grid);

    const summaryCount = rows.dateKeys.reduce((count, date) => count + (rows.byDate.get(date)?.length ?? 0), 0);
    const summaryText = zh
        ? `${summaryCount} 项已排到具体日期`
        : `${summaryCount} ${summaryCount === 1 ? "task" : "tasks"} scheduled on specific dates`;
    root.appendChild(element("p", "tc-calendar-summary", summaryText));
    const pending = element("div", "tc-calendar-pending");
    if (state.mode === "day") {
        appendPendingGroup(plugin, pending, t("所在周的待定周计划"), rows.pendingWeek, "week", null, lang);
        appendPendingGroup(plugin, pending, t("所在月的待定月计划"), rows.pendingMonth, "month", priority, lang);
    } else {
        appendPendingGroup(plugin, pending, state.mode === "week" ? t("周计划待安排") : t("月计划待安排"), rows.pending, state.mode, priority, lang);
    }
    root.appendChild(pending);
    container.replaceChildren(root);
    const undo = plugin.lastScheduleUndo;
    if (undo?.calendarBlock === container && Date.now() <= undo.shortcutExpiresAt) {
        const focusLabel = arrangeAriaLabel(lang, undo.description);
        const focusTarget = [...root.querySelectorAll("button")].find(node => node.getAttribute("aria-label") === focusLabel)
            || root.querySelector(".tc-calendar-today");
        if (focusTarget) {
            undo.focusTarget = focusTarget;
            focusTarget.focus({ preventScroll: true });
        }
    }
}

function installTaskCalendar(plugin, ItemView, viewType) {
    plugin.taskCalendarRenderers = new Set();
    class TaskCalendarWorkspaceView extends ItemView {
        constructor(leaf) {
            super(leaf);
            this.calendarState = null;
            this.calendarRenderer = null;
        }

        getViewType() { return viewType; }
        getDisplayText() { return pickerLanguage().t("任务日历"); }
        getIcon() { return "calendar-days"; }

        async onOpen() {
            this.containerEl.addClass("tc-calendar-workspace-view");
            this.contentEl.addClass("tc-calendar-workspace-content");
            this.calendarState = { mode: plugin.settings.defaultCalendarMode || "week", anchor: localToday(), renderVersion: 0 };
            const container = this.contentEl;
            const render = () => plugin.renderTaskCalendar(container, this.calendarState);
            render.container = container;
            this.calendarRenderer = render;
            plugin.taskCalendarRenderers.add(render);
            try {
                await render();
            } catch (error) {
                renderFailure(container, error);
            }
        }

        async onClose() {
            if (this.calendarRenderer) plugin.taskCalendarRenderers.delete(this.calendarRenderer);
            this.calendarRenderer = null;
            this.calendarState = null;
        }
    }

    plugin.registerView(viewType, leaf => new TaskCalendarWorkspaceView(leaf));
    plugin.registerMarkdownCodeBlockProcessor("task-calendar", (_source, container) => {
        container.classList.add("tc-calendar-block");
        const state = { mode: plugin.settings.defaultCalendarMode || "week", anchor: localToday(), renderVersion: 0 };
        const render = () => plugin.renderTaskCalendar(container, state);
        render.container = container;
        plugin.taskCalendarRenderers.add(render);
        plugin.register(() => plugin.taskCalendarRenderers.delete(render));
        render().catch(error => renderFailure(container, error));
    });
}

function refreshTaskCalendars(plugin) {
    for (const render of plugin.taskCalendarRenderers ?? []) {
        if (!render.container?.isConnected) {
            plugin.taskCalendarRenderers.delete(render);
            continue;
        }
        render().catch(error => console.error("Tasks Companion: could not refresh the task calendar", error));
    }
}

module.exports = {
    VIEW_TYPE_TASK_CALENDAR: "tasks-companion-calendar",
    installTaskCalendar,
    monthPriorityContext,
    refreshTaskCalendars,
    renderTaskCalendar,
    toggleMonthPriority,
};
