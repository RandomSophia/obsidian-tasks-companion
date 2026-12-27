"use strict";

const { ItemView, Modal, Notice, Plugin, SuggestModal, MarkdownView } = require("obsidian");
const {
    localToday,
    addDays,
    addMonths,
    isoWeek,
    shiftIsoWeek,
    isoMonth,
    formatDuration,
    parseDuration,
} = require("./time");
const {
    composeTask,
    insertTask,
    taskSectionHeadings,
    isEligibleTaskFile,
    parseTaskLine,
    setEstimate,
    addActualDuration,
    ensureTaskIdsInText,
    excludedTaskLines,
    updateTaskScheduleLine,
    reorderCompletedTasksInText,
} = require("./tasks");
const { scanNoteTasks } = require("./stats");
const { renderTaskSummary } = require("./summary-renderer");
const { VIEW_TYPE_TASK_CALENDAR, installTaskCalendar, renderTaskCalendar, refreshTaskCalendars } = require("./calendar-view");
const { DEFAULT_SETTINGS, normalizeFolderList, TasksCompanionSettingTab } = require("./settings");
const { NewTaskModal } = require("./task-form");
const { installRecurrence } = require("./recurrence");
const { pickerLanguage } = require("./picker-language");
const showPicker = require("./schedule-picker");

function timerSeconds(timer) {
    return Math.max(60, Math.round((timer.stoppedAt - timer.startedAt) / 60000) * 60);
}

class TextPromptModal extends (Modal || class {}) {
    constructor(app, { title, placeholder, initialValue = "", submitLabel, onSubmit }) {
        super(app);
        this.options = { title, placeholder, initialValue, submitLabel, onSubmit };
    }

    onOpen() {
        const { t, translateError } = pickerLanguage();
        const { title, placeholder, initialValue, submitLabel = t("保存"), onSubmit } = this.options;
        this.titleEl.setText(title);
        const form = this.contentEl.createEl("form", { cls: "tc-prompt-form" });
        const input = form.createEl("input", {
            type: "text",
            placeholder: placeholder || "",
            cls: "tc-prompt-input",
        });
        input.value = initialValue;
        const actions = form.createDiv({ cls: "tc-prompt-actions" });
        const cancel = actions.createEl("button", { text: t("取消"), attr: { type: "button" } });
        const submit = actions.createEl("button", { text: submitLabel, cls: "mod-cta", attr: { type: "submit" } });
        cancel.addEventListener("click", () => this.close());
        form.addEventListener("submit", async event => {
            event.preventDefault();
            submit.disabled = true;
            try {
                await onSubmit(input.value.trim());
                this.close();
            } catch (error) {
                new Notice(translateError(error.message));
                submit.disabled = false;
            }
        });
        input.focus();
        input.select();
    }

    onClose() {
        this.contentEl.empty();
    }
}

class SchedulePickerModal extends (SuggestModal || class {}) {
    constructor(app, options, onChoose) {
        super(app);
        this.options = options;
        this.onChoose = onChoose;
        this.setPlaceholder(pickerLanguage().t("选择日期或计划周期"));
    }

    getSuggestions(query) {
        const q = query.trim().toLowerCase();
        if (!q) return this.options;
        return this.options.filter(item => `${item.label} ${item.detail}`.toLowerCase().includes(q));
    }

    renderSuggestion(item, el) {
        el.createDiv({ text: item.label });
        if (item.detail) el.createEl("small", { text: item.detail, cls: "tc-suggest-detail" });
    }

    onChooseSuggestion(item) {
        void Promise.resolve(this.onChoose(item)).catch(error => new Notice(pickerLanguage().translateError(error.message)));
    }
}

class NoteSummaryModal extends (Modal || class {}) {
    constructor(app, title, tasks, features) {
        super(app);
        this.summaryTitle = title;
        this.features = features;
        this.tasks = tasks;
    }

    onOpen() {
        this.titleEl.setText(pickerLanguage().t("任务统计"));
        this.modalEl.addClass("tc-summary-modal");
        renderTaskSummary(this.contentEl, { title: this.summaryTitle, tasks: this.tasks, app: this.app, features: this.features });
    }

    onClose() {
        this.contentEl.empty();
    }
}

module.exports = class TasksCompanionPlugin extends Plugin {
    async onload() {
        const { t, zh } = pickerLanguage();
        this.alive = true;
        this.settings = { ...DEFAULT_SETTINGS };
        this.lastScheduleChange = null;
        this.activeTimer = null;
        this.timerInterval = null;
        this.statusBarEl = null;

        try {
            const saved = await this.loadData();
            if (!this.alive) return;
            this.settings = {
                ...DEFAULT_SETTINGS,
                ...saved,
                includeFolders: normalizeFolderList(saved?.includeFolders),
                excludeFolders: normalizeFolderList(saved?.excludeFolders),
            };
        } catch {
            if (!this.alive) return;
        }

        this.optionalCommands = [];
        this.summaryViews = new Map();
        if (this.app.workspace.onLayoutReady && this.app.vault.on) {
            installRecurrence(this, error => {
                console.error(error);
                new Notice(pickerLanguage().t("任务续期失败，请检查原任务。"));
            });
        }
        const stored = this.settings.timer;
        if (stored && typeof stored.path === "string" && typeof stored.originalLine === "string" &&
            Number.isFinite(stored.startedAt) && parseTaskLine(stored.originalLine).isTask) {
            this.activeTimer = stored;
            this.settings.timeFeatures = this.settings.builtInTimer = true;
            this.startTicker();
        }
        if (this.app.vault.on && this.registerEvent) {
            this.registerEvent(this.app.vault.on("rename", (file, old) => {
                const timer = this.activeTimer;
                if (!timer || !(timer.path === old || timer.path.startsWith(old + "/"))) return;
                timer.path = file.path + timer.path.slice(old.length);
                void this.saveSettings().catch(() => new Notice(pickerLanguage().t("无法保存新的计时器路径。")));
            }));
        }
        if (this.addSettingTab) {
            this.addSettingTab(new TasksCompanionSettingTab(this.app, this));
        }

        if (this.registerView) {
            installTaskCalendar(this, ItemView, VIEW_TYPE_TASK_CALENDAR);
            if (this.app.vault.on) {
                for (const event of ["modify", "delete", "rename", "create"]) {
                    this.registerEvent(this.app.vault.on(event, () => this.queueTaskCalendarRefresh()));
                }
            }
        }

        if (this.addStatusBarItem) {
            this.statusBarEl = this.addStatusBarItem();
            this.statusBarEl.addClass("tc-timer-status");
            this.statusBarEl.addEventListener("click", () => {
                if (this.activeTimer) void this.stopTimer();
            });
            this.updateTimerStatusBar();
        }

        if (this.registerMarkdownCodeBlockProcessor) {
            this.registerMarkdownCodeBlockProcessor("tasks-summary", async (source, el, ctx) => {
                const target = source.trim();
                const files = this.resolveSummaryFiles(target, ctx.sourcePath);
                const collected = [];
                for (const file of files) {
                    const text = await this.noteText(file);
                    collected.push(...scanNoteTasks(text, file.path));
                }
                const title = target ? `${pickerLanguage().t("任务统计")} · ${target}` : "";
                const redraw = () => renderTaskSummary(el, { title, tasks: collected, app: this.app, features: this.features() });
                redraw();
                this.summaryViews.set(el, redraw);
                for (const view of this.summaryViews.keys()) {
                    if (view !== el && !view.isConnected) this.summaryViews.delete(view);
                }
            });
        }

        const create = () => new NewTaskModal(this.app, this).open();
        this.addCommand({ id: "new-task", name: t("新建任务"), callback: create });
        this.addRibbonIcon?.("list-plus", t("新建任务"), create);
        this.addCommand({
            id: "quick-schedule",
            name: t("快速安排列表"),
            editorCheckCallback: (checking, editor, view) => {
                const line = editor.getCursor().line;
                if (!view.file || !this.canWrite(view.file.path) || !scanNoteTasks(editor.getValue()).some(r => r.lineIndex === line && !r.completed && !r.cancelled && !r.monthlyPlan)) return false;
                if (!checking) this.openSchedulePicker(editor, view.file, line);
                return true;
            },
        });
        this.addRibbonIcon?.("calendar-days", t("打开任务日历"), () => void this.openTaskCalendar());

        this.addCommand({
            id: "open-task-calendar",
            name: t("打开任务日历"),
            callback: () => void this.openTaskCalendar(),
        });

        this.addCommand({
            id: "schedule-current-task",
            name: t("规划或安排当前任务"),
            editorCheckCallback: (checking, editor, view) => {
                const lineIndex = editor.getCursor().line;
                if (excludedTaskLines(editor.getValue().split(/\r?\n/u))[lineIndex]) return false;
                const line = editor.getLine(lineIndex);
                const row = parseTaskLine(line);
                if (!view?.file || !this.canWrite(view.file.path) || !row.isTask || row.completed || row.cancelled) return false;
                if (!checking) void this.openPlanPicker(null, { path: view.file.path, lineIndex, line });
                return true;
            },
        });

        this.addCommand({
            id: "undo-last-schedule",
            name: t("撤销上一次任务安排"),
            callback: () => void this.undoLastSchedule().catch(error => new Notice(pickerLanguage().translateError(error.message))),
        });

        this.featureCommand("estimates", {
            id: "set-estimate",
            name: t("设置当前任务预估用时"),
            editorCheckCallback: (checking, editor) => {
                const lineIndex = editor.getCursor().line;
                if (excludedTaskLines(editor.getValue().split(/\r?\n/u))[lineIndex]) return false;
                const parsed = parseTaskLine(editor.getLine(lineIndex));
                if (!parsed.isTask) return false;
                if (!checking) {
                    const lang = pickerLanguage();
                    const snapshot = editor.getValue();
                    new TextPromptModal(this.app, {
                        title: lang.t("预计时间"),
                        placeholder: lang.t("例如 30m、1h30m（留空可清除）"),
                        initialValue: parsed.estimate || "",
                        submitLabel: lang.t("应用"),
                        onSubmit: value => {
                            if (editor.getValue() !== snapshot) throw Error(lang.t("笔记内容已变化，请重新运行命令。"));
                            const current = editor.getLine(lineIndex);
                            const next = setEstimate(current, value);
                            editor.setLine(lineIndex, next);
                        },
                    }).open();
                }
                return true;
            },
        });

        this.featureCommand("manual", {
            id: "log-actual-time",
            name: t("记录当前任务实际用时"),
            editorCheckCallback: (checking, editor) => {
                const lineIndex = editor.getCursor().line;
                if (excludedTaskLines(editor.getValue().split(/\r?\n/u))[lineIndex]) return false;
                if (!parseTaskLine(editor.getLine(lineIndex)).isTask) return false;
                if (!checking) {
                    const lang = pickerLanguage();
                    const snapshot = editor.getValue();
                    new TextPromptModal(this.app, {
                        title: lang.t("实际用时"),
                        placeholder: lang.t("要累加的时长，例如 25m 或 1h15m"),
                        submitLabel: lang.t("添加用时"),
                        onSubmit: value => {
                            const seconds = parseDuration(value);
                            if (!seconds || seconds <= 0) {
                                throw new Error(lang.t("请输入正数时长，例如 25m 或 1h15m。"));
                            }
                            if (editor.getValue() !== snapshot) throw Error(lang.t("笔记内容已变化，请重新运行命令。"));
                            const current = editor.getLine(lineIndex);
                            editor.setLine(lineIndex, addActualDuration(current, seconds));
                            const dur = formatDuration(seconds);
                            new Notice(lang.zh ? `已记录实际用时 ${dur}。` : `Logged ${dur} on task.`);
                        },
                    }).open();
                }
                return true;
            },
        });

        this.featureCommand("timer", {
            id: "toggle-task-timer",
            name: t("开始或停止当前任务计时"),
            callback: () => void this.toggleTimer(),
        });

        this.featureCommand("timer", {
            id: "clear-pending-timer",
            name: t("手动补记后清除待处理计时"),
            checkCallback: checking => {
                const timer = this.activeTimer;
                if (!timer?.stoppedAt || this.stopping) return false;
                if (!checking) {
                    const lang = pickerLanguage();
                    const duration = formatDuration(timerSeconds(timer));
                    new TextPromptModal(this.app, {
                        title: lang.zh
                            ? `清除前请核实「${timer.description}」的 ${duration}`
                            : `Check ${duration} on "${timer.description}" before clearing`,
                        placeholder: lang.t("手动记录后输入 CLEAR 以清除"),
                        submitLabel: lang.t("清除待处理计时"),
                        onSubmit: async value => {
                            if (value !== "CLEAR" || this.activeTimer !== timer || this.stopping) {
                                throw Error(lang.t("待处理计时未清除。"));
                            }
                            this.stopping = true;
                            try {
                                await this.saveData({ ...this.settings, timer: null });
                                this.activeTimer = null;
                                this.updateTimerStatusBar();
                            } finally { this.stopping = false; }
                        },
                    }).open();
                }
                return true;
            },
        });

        this.featureCommand("estimates", {
            id: "ensure-task-ids",
            name: t("为当前笔记估时任务补齐 ID"),
            editorCallback: async (editor, view) => {
                const lang = pickerLanguage();
                const existingIds = await this.collectExistingTaskIds();
                const current = editor.getValue();
                const result = ensureTaskIdsInText(current, {
                    existingIds,
                    length: this.settings.taskIdLength,
                });
                if (!result.generated.length) {
                    new Notice(lang.t("当前笔记所有估时任务都已有 ID。"));
                    return;
                }
                editor.setValue(result.text);
                const name = view?.file?.basename || lang.t("笔记");
                new Notice(lang.zh
                    ? `已为「${name}」补齐 ${result.generated.length} 个任务 ID。`
                    : `Added ${result.generated.length} task ID(s) in ${name}.`);
            },
        });

        this.addCommand({
            id: "reorder-completed-tasks",
            name: t("将已完成和已取消任务移到底部"),
            editorCallback: editor => {
                const lang = pickerLanguage();
                const current = editor.getValue();
                const result = reorderCompletedTasksInText(current);
                if (!result.moved) {
                    new Notice(lang.t("任务顺序已经整齐。"));
                    return;
                }
                editor.setValue(result.text);
                new Notice(lang.zh
                    ? `已将 ${result.moved} 条已完成或已取消任务移到底部。`
                    : `Moved ${result.moved} completed/cancelled task(s) to the bottom.`);
            },
        });

        this.addCommand({
            id: "show-note-summary",
            name: t("查看当前笔记任务统计"),
            checkCallback: checking => {
                const view = this.app.workspace.getActiveViewOfType?.(MarkdownView);
                if (!view?.file) return false;
                if (!checking) {
                    void this.app.vault.cachedRead(view.file).then(text => {
                        const tasks = scanNoteTasks(text, view.file.path);
                        new NoteSummaryModal(this.app, view.file.basename, tasks, this.features()).open();
                    });
                }
                return true;
            },
        });
    }

    features() {
        const s = this.settings;
        const timer = s.timeFeatures && s.builtInTimer;
        const manual = s.timeFeatures && s.manualLog;
        return { timer, manual, actual: timer || manual, estimates: s.timeFeatures && s.estimates };
    }

    featureCommand(feature, command) {
        this.optionalCommands.push({ feature, command, enabled: false });
        this.syncFeatures();
    }

    syncFeatures() {
        const flags = this.features();
        for (const item of this.optionalCommands) {
            if (item.enabled === flags[item.feature]) continue;
            if (flags[item.feature]) this.addCommand({ ...item.command });
            else this.removeCommand(item.command.id);
            item.enabled = flags[item.feature];
        }
        this.updateTimerStatusBar();
        for (const [view, redraw] of this.summaryViews) {
            if (view.isConnected) redraw();
            else this.summaryViews.delete(view);
        }
    }

    async setFeature(key, value) {
        if (!value && this.activeTimer && ["timeFeatures", "builtInTimer"].includes(key)) {
            throw Error(pickerLanguage().t("请先停止计时并处理待保存记录，再关闭计时器。"));
        }
        const previous = this.settings[key];
        this.settings[key] = value;
        this.closePicker?.();
        this.syncFeatures();
        try { await this.saveSettings(); }
        catch (error) { this.settings[key] = previous; this.syncFeatures(); throw error; }
        if (key === "recurrence") this.recurrenceReady = this.resetRecurrence?.();
    }

    async saveSettings() {
        const data = { ...this.settings, timer: this.activeTimer ? { ...this.activeTimer } : null };
        this.saveQueue = (this.saveQueue ?? Promise.resolve()).catch(() => {}).then(() => this.saveData(data));
        await this.saveQueue;
    }

    resolveSummaryFiles(target, sourcePath) {
        const all = this.app.vault.getMarkdownFiles();
        if (!target) {
            const current = this.app.vault.getAbstractFileByPath(sourcePath);
            return current ? [current] : [];
        }
        const clean = target.replace(/^\/+|\/+$/gu, "");
        const exact = this.app.vault.getAbstractFileByPath(clean.endsWith(".md") ? clean : clean + ".md");
        if (exact && !exact.children) return [exact];
        return all.filter(file => file.path.startsWith(clean + "/") && isEligibleTaskFile(file.path, this.settings));
    }

    async collectVaultTasks() {
        const files = this.app.vault
            .getMarkdownFiles()
            .filter(file => isEligibleTaskFile(file.path, this.settings));
        const all = [];
        for (const file of files) {
            const text = await this.noteText(file);
            all.push(...scanNoteTasks(text, file.path));
        }
        return all;
    }

    async collectExistingTaskIds() {
        const ids = new Set();
        for (const file of this.app.vault.getMarkdownFiles()) {
            const text = await this.noteText(file);
            for (const match of text.matchAll(/🆔\s*([A-Za-z0-9_-]+)/gu)) ids.add(match[1]);
        }
        return ids;
    }

    todayKey() { return localToday(); }
    canWrite(path) { return isEligibleTaskFile(path, this.settings); }
    sections(text) { return taskSectionHeadings(text.split(/\r?\n/u)).headings; }
    showNotice(message) { new Notice(message); }

    noteEditor(file) {
        // Multiple leaves may show the same file. The active editor can have
        // changes that Obsidian has not yet propagated to the other leaves.
        const active = this.app.workspace.activeEditor;
        if (active?.file === file && active.editor && active.getMode?.() !== "preview") return active.editor;
        return this.app.workspace.getLeavesOfType("markdown").map(leaf => leaf.view)
            .find(view => view.file === file && view.getMode?.() === "source")?.editor;
    }

    async noteText(file) {
        return this.noteEditor(file)?.getValue() ?? await this.app.vault.cachedRead(file);
    }

    async changeNote(file, change, sourceEditor) {
        if (!this.canWrite(file.path) || this.app.vault.getAbstractFileByPath(file.path) !== file) {
            throw Error(pickerLanguage().t("笔记已移动、删除或不在可写范围。"));
        }
        const editor = sourceEditor && this.app.workspace.getLeavesOfType("markdown").some(
            leaf => leaf.view.file === file && leaf.view.editor === sourceEditor && leaf.view.getMode?.() === "source"
        ) ? sourceEditor : this.noteEditor(file);
        if (editor) {
            const before = editor.getValue();
            const after = change(before);
            if (after !== before) {
                let from = 0;
                let tail = 0;
                while (from < before.length && before[from] === after[from]) from++;
                while (tail < Math.min(before.length, after.length) - from && before.at(-1 - tail) === after.at(-1 - tail)) tail++;
                editor.replaceRange(after.slice(from, after.length - tail), editor.offsetToPos(from), editor.offsetToPos(before.length - tail));
            }
        } else await this.app.vault.process(file, change);
        this.queueTaskCalendarRefresh();
    }

    async createTask(file, values) {
        const lang = pickerLanguage();
        const line = composeTask(values, localToday());
        await this.changeNote(file, text => insertTask(text, line, values.heading));
        new Notice(lang.zh ? `已添加到 ${file.basename}` : `Added to ${file.basename}`);
    }

    async planSourceRows() {
        const rows = await this.collectVaultTasks();
        this.planSourceRowsSnapshot = rows;
        return rows.map(row => ({ ...row, line: row.rawLine }));
    }

    renderTaskCalendar(container, state) { return renderTaskCalendar(this, container, state); }

    queueTaskCalendarRefresh() {
        if (!this.taskCalendarRenderers?.size) return;
        clearTimeout(this.calendarTimer);
        this.calendarTimer = setTimeout(() => refreshTaskCalendars(this), 160);
    }

    async openCalendarTaskSource(row) {
        const file = this.app.vault.getAbstractFileByPath(row.path);
        if (!file) throw Error(pickerLanguage().t("找不到来源笔记"));
        await this.app.workspace.getLeaf(false).openFile(file, { eState: { line: row.lineIndex } });
    }

    async openPlanPicker(token, row) {
        const lang = pickerLanguage();
        try {
            const file = this.app.vault.getAbstractFileByPath(row.path);
            if (!file || !this.canWrite(file.path)) throw Error(lang.t("请检查任务来源和目录设置。"));
            const text = await this.noteText(file);
            const live = scanNoteTasks(text, file.path).find(item => item.lineIndex === row.lineIndex && item.rawLine === row.line);
            if (!live || live.completed || live.cancelled) throw Error(lang.t("任务已变化或已结束。"));
            if (live.dependsOn) await this.planSourceRows();
            if (!this.alive) return;
            showPicker.call(this, token, { ...live, line: live.rawLine, headings: this.sections(text) });
        } catch (error) {
            new Notice(lang.translateError(error.message));
            console.error(error);
        }
    }

    openSchedulePicker(editor, file, lineIndex) {
        const { t } = pickerLanguage();
        const today = localToday();
        const tomorrow = addDays(today, 1);
        const thisWeek = isoWeek(today).value;
        const nextWeek = shiftIsoWeek(today, 1);
        const thisMonth = isoMonth(today);
        const nextMonth = isoMonth(addMonths(today, 1));
        const originalLine = editor.getLine(lineIndex);

        const options = [
            { label: t("安排：今天"), detail: `⏳ ${today}`, field: "scheduled", value: today },
            { label: t("安排：明天"), detail: `⏳ ${tomorrow}`, field: "scheduled", value: tomorrow },
            { label: t("计划：本周"), detail: `🗓️ ${thisWeek}`, field: "plan", value: thisWeek },
            { label: t("计划：下周"), detail: `🗓️ ${nextWeek}`, field: "plan", value: nextWeek },
            { label: t("计划：本月"), detail: `🗓️ ${thisMonth}`, field: "plan", value: thisMonth },
            { label: t("计划：下月"), detail: `🗓️ ${nextMonth}`, field: "plan", value: nextMonth },
            { label: t("计划：以后"), detail: "🗓️ someday", field: "plan", value: "someday" },
            { label: t("清除具体日期"), detail: t("移除 ⏳"), field: "scheduled", value: "" },
            { label: t("清除计划周期"), detail: t("移除 🗓️"), field: "plan", value: "" },
        ];

        new SchedulePickerModal(this.app, options, choice => {
            const current = editor.getValue();
            const result = updateTaskScheduleLine(current, {
                lineIndex,
                originalLine,
                field: choice.field,
                selectedValue: choice.value,
            });
            editor.setLine(result.lineIndex, result.line);
            this.lastScheduleChange = {
                path: file.path,
                lineIndex: result.lineIndex,
                originalLine,
                updatedLine: result.line,
            };
        }).open();
    }

    async undoLastSchedule() {
        const { t } = pickerLanguage();
        const change = this.lastScheduleChange;
        if (!change) {
            new Notice(t("没有可撤销的最近安排修改。"));
            return;
        }
        const file = this.app.vault.getAbstractFileByPath(change.path);
        if (!file) {
            this.lastScheduleChange = null;
            new Notice(t("任务所在笔记已不存在。"));
            return;
        }
        await this.changeNote(file, content => {
            const eol = content.includes("\r\n") ? "\r\n" : "\n";
            const lines = content.split(/\r?\n/u);
            if (lines[change.lineIndex] !== change.updatedLine) {
                throw new Error(t("任务行在安排后已变化，无法安全撤销。"));
            }
            lines[change.lineIndex] = change.originalLine;
            return lines.join(eol);
        });
        this.lastScheduleChange = null;
        new Notice(t("已恢复上一次任务安排。"));
    }

    async toggleTimer() {
        if (!this.features().timer) return;
        if (this.stopping) return;
        if (this.activeTimer) {
            await this.stopTimer();
            return;
        }
        const { t, zh } = pickerLanguage();
        const view = this.app.workspace.getActiveViewOfType?.(MarkdownView);
        const editor = view?.editor;
        const file = view?.file;
        if (!editor || !file || !this.canWrite(file.path)) {
            new Notice(t("请打开 Markdown 笔记并将光标放在任务行上以开始计时。"));
            return;
        }
        const lineIndex = editor.getCursor().line;
        const rawLine = editor.getLine(lineIndex);
        const parsed = parseTaskLine(rawLine);
        if (!parsed.isTask || !scanNoteTasks(editor.getValue()).some(row => row.lineIndex === lineIndex)) {
            new Notice(t("请将光标放在 Markdown 任务行上以开始计时。"));
            return;
        }
        if (!parsed.id && scanNoteTasks(editor.getValue()).filter(row => row.description === parsed.description).length !== 1) {
            new Notice(t("多条任务有相同描述，请先添加唯一任务 ID。"));
            return;
        }
        this.activeTimer = {
            path: file.path,
            lineIndex,
            originalLine: rawLine,
            description: parsed.description || t("任务"),
            startedAt: Date.now(),
        };
        this.startTicker();
        this.updateTimerStatusBar();
        try { await this.saveSettings(); }
        catch { new Notice(t("计时器仅在内存中运行，请检查插件存储。")); }
        if (this.activeTimer && !this.activeTimer.stoppedAt) {
            new Notice(zh ? `已开始计时：「${this.activeTimer.description}」。` : `Started timer for "${this.activeTimer.description}".`);
        }
    }

    startTicker() {
        if (typeof window !== "undefined" && !this.activeTimer?.stoppedAt && this.timerInterval === null) {
            this.timerInterval = window.setInterval(() => this.updateTimerStatusBar(), 15000);
        }
    }

    async stopTimer() {
        if (this.stopping || !this.activeTimer) return;
        this.stopping = true;
        const lang = pickerLanguage();
        const { t, zh } = lang;
        const timer = this.activeTimer;
        timer.stoppedAt ??= Date.now();
        if (this.timerInterval !== null && typeof window !== "undefined") {
            window.clearInterval(this.timerInterval);
            this.timerInterval = null;
        }
        this.updateTimerStatusBar();
        const elapsed = timerSeconds(timer);
        try {
            await this.saveSettings();
            const vault = this.app.vault;
            const original = parseTaskLine(timer.originalLine);
            const matches = text => scanNoteTasks(text).filter(row => original.id
                ? row.id === original.id
                : row.description === original.description && (row.description || row.rawLine === timer.originalLine));
            let file = vault.getAbstractFileByPath(timer.path);
            if (original.id) {
                // A unique ID survives edits, completion and movement across notes.
                const hits = [];
                for (const candidate of vault.getMarkdownFiles()) {
                    const text = await this.noteText(candidate);
                    if (!text.includes(original.id)) continue;
                    for (const row of matches(text)) hits.push(candidate);
                    if (hits.length > 1) throw Error(t("任务 ID 重复。"));
                }
                file = hits[0];
            }
            if (!file) throw Error(t("找不到任务。"));
            const rows = matches(await this.noteText(file));
            if (rows.length !== 1) throw Error(t("任务缺失或存在歧义。"));
            const before = rows[0].rawLine;
            // Persist the intended write first. A restart after the note was
            // saved must never append a second interval.
            if (!timer.write) {
                timer.write = { before, after: addActualDuration(before, elapsed) };
                await this.saveSettings();
            }
            const { before: expected, after } = timer.write;
            await this.changeNote(file, content => {
                const current = matches(content);
                if (current.length !== 1) throw Error(t("停止计时期间任务已变化。"));
                const row = current[0];
                if (row.rawLine === after) return content;
                if (row.rawLine !== expected || after !== addActualDuration(expected, elapsed)) {
                    throw Error(t("任务已变化，重试前请先核对实际用时。"));
                }
                const lines = content.split("\n");
                lines[row.lineIndex] = after + (lines[row.lineIndex].endsWith("\r") ? "\r" : "");
                return lines.join("\n");
            });
            this.activeTimer = null;
            this.updateTimerStatusBar();
            await this.saveSettings();
            const dur = formatDuration(elapsed);
            new Notice(zh ? `已为「${timer.description}」记录 ${dur}。` : `Logged ${dur} on "${timer.description}".`);
        } catch (error) {
            const dur = formatDuration(elapsed);
            const msg = lang.translateError(error.message);
            new Notice(this.activeTimer
                ? (zh ? `待保存 ${dur}：${msg} 修复后再次停止计时即可重试。` : `Pending ${dur}. ${msg} Fix and stop again to retry.`)
                : t("用时已记录，但未能清除已保存的计时器，请检查插件存储。"));
        } finally {
            this.stopping = false;
        }
    }

    updateTimerStatusBar() {
        if (!this.statusBarEl) return;
        this.statusBarEl.hidden = !this.features().timer || !this.activeTimer || !this.settings.showStatusBarTimer;
        if (this.statusBarEl.hidden) {
            this.statusBarEl.setText("");
            return;
        }
        const elapsed = this.activeTimer.stoppedAt
            ? timerSeconds(this.activeTimer)
            : Math.max(0, Math.floor((Date.now() - this.activeTimer.startedAt) / 1000));
        const prefix = this.activeTimer.stoppedAt ? pickerLanguage().t("待保存 · ") : "";
        const label = prefix + this.activeTimer.description.slice(0, 24);
        this.statusBarEl.setText(`⏱ ${label} (${formatDuration(elapsed, { compact: true })})`);
    }

    async openTaskCalendar() {
        let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_TASK_CALENDAR)[0];
        if (!leaf) {
            leaf = this.app.workspace.getLeaf(true);
            await leaf.setViewState({ type: VIEW_TYPE_TASK_CALENDAR, active: true });
        }
        await this.app.workspace.revealLeaf(leaf);
    }

    onunload() {
        this.alive = false;
        clearTimeout(this.calendarTimer);
        this.closePicker?.();
        if (this.timerInterval !== null && typeof window !== "undefined") {
            window.clearInterval(this.timerInterval);
            this.timerInterval = null;
        }
    }
};
