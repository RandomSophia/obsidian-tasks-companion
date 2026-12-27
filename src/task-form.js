"use strict";
const { Modal, Notice, setIcon } = require("obsidian");
const { pickerLanguage } = require("./picker-language");

const ESTIMATE_ITEMS = [
    "15m",
    "30m",
    "45m",
    "1h",
    "1h30m",
    "2h",
    "3h",
    "4h",
    "5h",
].map(value => ({ id: value, label: value, value }));

function inputCompositionGuard(input) {
    let composing = false;
    let endedAt = -Infinity;
    const time = event => (Number.isFinite(event.timeStamp) ? event.timeStamp : Date.now());
    input.addEventListener("compositionstart", () => { composing = true; endedAt = -Infinity; });
    input.addEventListener("compositionend", event => { composing = false; endedAt = time(event); });
    input.addEventListener("keyup", () => { endedAt = -Infinity; });
    return {
        get composing() { return composing; },
        ignores(event) {
            // Some macOS IMEs send compositionend before the Enter keydown.
            // Keyup releases that confirmation key; a later clean Enter submits.
            return composing || event.isComposing || event.keyCode === 229
                || (event.key === "Enter" && time(event) - endedAt >= 0 && time(event) - endedAt < 50);
        },
    };
}

function bindCommittedEnter(input, submit) {
    const composition = inputCompositionGuard(input);
    input.addEventListener("keydown", event => {
        if (event.key !== "Enter" || event.defaultPrevented) return;
        if (composition.ignores(event)) { event.stopPropagation?.(); return; }
        if (event.repeat) return;
        event.preventDefault();
        event.stopPropagation?.();
        return submit();
    });
    return composition;
}

class NewTaskModal extends Modal {
    constructor(app, plugin) {
        super(app);
        this.plugin = plugin;
        this.current = app.workspace.getActiveFile();
    }

    onOpen() {
        const { t, zh, locale, translateError } = pickerLanguage();
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass("tasks-companion-new-task");

        contentEl.createEl("h2", { text: t("新建任务") });
        const modes = contentEl.createDiv({ cls: "tasks-companion-form-field tasks-companion-field-kind" });
        modes.createEl("label", { text: t("添加到") });
        const tabs = modes.createDiv({ cls: "tasks-companion-kind-switch" });
        const here = tabs.createEl("button", { text: t("当前笔记") });
        const other = tabs.createEl("button", { text: t("其他笔记") });
        const taskLabel = contentEl.createDiv({ cls: "tasks-companion-form-field" });
        taskLabel.addClass("tasks-companion-field-task");
        taskLabel.createEl("label", { text: t("任务内容") });
        const task = taskLabel.createEl("input", { type: "text" });
        task.type = "text";
        task.placeholder = t("一步可完成的事");

        const projectLinkRow = contentEl.createDiv({ cls: "tasks-companion-form-field" });
        projectLinkRow.addClass("tasks-companion-field-project");
        projectLinkRow.createEl("label", { text: t("目标笔记") });
        const projectSearch = projectLinkRow.createEl("input", { type: "text", placeholder: t("搜索笔记名或路径") });
        const projectSuggestions = projectLinkRow.createDiv({ cls: "tasks-companion-project-suggestions" });
        const projectListId = `tasks-companion-project-list-${Date.now()}`;
        projectSuggestions.id = projectListId;
        projectSuggestions.setAttribute("role", "listbox");
        projectSearch.setAttribute("role", "combobox");
        projectSearch.setAttribute("aria-autocomplete", "list");
        projectSearch.setAttribute("aria-controls", projectListId);
        projectSearch.setAttribute("aria-expanded", "false");
        projectSuggestions.style.display = "none";

        const destinationRow = contentEl.createDiv({ cls: "tasks-companion-form-field" });
        destinationRow.addClass("tasks-companion-field-destination");
        const destinationLabel = destinationRow.createEl("label", { text: t("放到哪里") });
        const destination = destinationRow.createEl("select");

        const dates = contentEl.createDiv({ cls: "tasks-companion-form-grid tasks-companion-plan-date-fields" });
        const planRow = dates.createDiv({ cls: "tasks-companion-time-card tasks-companion-plan-card" });
        planRow.createEl("label", { text: "Plan" });
        const planQuickChoices = planRow.createDiv({ cls: "tasks-companion-time-quick-choices", attr: { role: "group", "aria-label": t("Plan 快捷选项") } });
        const planDetails = planRow.createDiv({ cls: "tasks-companion-time-details" });
        const plan = planRow.createEl("select", { cls: "tasks-companion-plan-value" });
        plan.setAttribute("aria-label", t("当前 Plan 周期"));
        for (const item of [
            { value: "", label: t("不设置") },
            { value: "本周", label: t("本周") },
            { value: "本月", label: t("本月") },
            { value: "下周", label: t("下周") },
            { value: "两周后", label: t("两周后") },
            { value: "下月", label: t("下月") },
            { value: "Someday", label: t("Someday") },
        ]) {
            const option = plan.createEl("option", { text: item.label });
            option.value = item.value;
        }

        const planMoreToggle = planRow.createEl("button", {
            text: t("更多周期　›"),
            cls: "tasks-companion-time-detail-toggle",
            attr: { type: "button", "aria-expanded": "false" },
        });
        planDetails.style.display = "none";
        const planQuickButtonByValue = new Map();
        const updatePlanQuickButtons = () => {
            for (const [value, button] of planQuickButtonByValue) {
                const selected = plan.value === value;
                button.classList.toggle("is-selected", selected);
                button.setAttribute("aria-pressed", String(selected));
            }
        };
        for (const value of ["本周", "本月"]) {
            const button = planQuickChoices.createEl("button", { text: t(value), attr: { type: "button", "aria-pressed": "false" } });
            planQuickButtonByValue.set(value, button);
            button.addEventListener("click", () => {
                plan.value = plan.value === value ? "" : value;
                updatePlanQuickButtons();
            });
        }
        const planMoreChoices = planDetails.createDiv({ cls: "tasks-companion-plan-more-choices" });
        for (const value of ["下周", "两周后", "下月", "Someday"]) {
            const button = planMoreChoices.createEl("button", { text: t(value), attr: { type: "button", "aria-pressed": "false" } });
            planQuickButtonByValue.set(value, button);
            button.addEventListener("click", () => {
                plan.value = plan.value === value ? "" : value;
                updatePlanQuickButtons();
            });
        }
        const planSpecific = planDetails.createDiv({ cls: "tasks-companion-plan-specific" });
        const specificWeek = planSpecific.createEl("input", { type: "week", attr: { "aria-label": t("选择具体周") } });
        const specificMonth = planSpecific.createEl("input", { type: "month", attr: { "aria-label": t("选择具体月") } });
        const setSpecificPlan = value => {
            if (!value) return;
            const option = plan.createEl("option", { text: value });
            option.value = value;
            plan.value = value;
            updatePlanQuickButtons();
        };
        specificWeek.addEventListener("change", () => setSpecificPlan(specificWeek.value));
        specificMonth.addEventListener("change", () => setSpecificPlan(specificMonth.value));
        planMoreToggle.addEventListener("click", () => {
            const expanded = planDetails.style.display === "none";
            planDetails.style.display = expanded ? "" : "none";
            planMoreToggle.setAttribute("aria-expanded", String(expanded));
            planMoreToggle.textContent = expanded ? t("收起周期　⌃") : t("更多周期　›");
            if (expanded) planMoreChoices.querySelector("button")?.focus();
        });
        plan.addEventListener("change", updatePlanQuickButtons);

        const scheduleRow = dates.createDiv({ cls: "tasks-companion-time-card tasks-companion-schedule-card" });
        scheduleRow.createEl("label", { text: "Schedule" });
        const scheduleQuickChoices = scheduleRow.createDiv({ cls: "tasks-companion-time-quick-choices", attr: { role: "group", "aria-label": t("Schedule 快捷选项") } });
        const scheduleDetails = scheduleRow.createDiv({ cls: "tasks-companion-time-details" });
        scheduleDetails.style.display = "none";
        const scheduleControl = scheduleDetails.createDiv({ cls: "tasks-companion-date-control tasks-companion-schedule-date-control" });
        const scheduled = scheduleControl.createEl("input", { type: "date" });
        scheduled.setAttribute("aria-label", t("Schedule 选择其他日期"));
        const scheduleClear = scheduleControl.createEl("button", { text: t("清除"), attr: { type: "button", title: t("清除安排日期") } });
        scheduleClear.addEventListener("click", () => {
            scheduled.value = "";
            scheduleDetails.style.display = "none";
            schedulePicker.setAttribute("aria-expanded", "false");
            updateScheduleQuickButtons();
            schedulePicker.focus();
        });
        const localDateKey = date => [
            date.getFullYear(),
            String(date.getMonth() + 1).padStart(2, "0"),
            String(date.getDate()).padStart(2, "0"),
        ].join("-");
        const shiftDateKey = (dateKey, days) => {
            const [year, month, day] = dateKey.split("-").map(Number);
            const date = new Date(year, month - 1, day);
            date.setDate(date.getDate() + days);
            return localDateKey(date);
        };
        const todayKey = this.plugin.todayKey();
        const scheduleQuickButtonByValue = new Map();
        const updateScheduleQuickButtons = () => {
            for (const [value, button] of scheduleQuickButtonByValue) {
                const selected = scheduled.value === value;
                button.classList.toggle("is-selected", selected);
                button.setAttribute("aria-pressed", String(selected));
            }
        };
        for (const [label, value] of [[t("今天"), todayKey], [t("明天"), shiftDateKey(todayKey, 1)]]) {
            const button = scheduleQuickChoices.createEl("button", { text: label, attr: { type: "button", "aria-pressed": "false" } });
            scheduleQuickButtonByValue.set(value, button);
            button.addEventListener("click", () => {
                scheduled.value = value;
                updateScheduleQuickButtons();
            });
        }
        const schedulePicker = scheduleQuickChoices.createEl("button", {
            cls: "tasks-companion-schedule-picker",
            attr: { type: "button", title: t("选择其他日期"), "aria-label": t("Schedule 选择其他日期"), "aria-expanded": "false" },
        });
        setIcon?.(schedulePicker, "calendar-days");
        const scheduleCalendar = scheduleRow.createDiv({ cls: "tasks-companion-schedule-calendar", attr: { role: "dialog", "aria-label": t("选择 Schedule 日期") } });
        scheduleCalendar.hidden = true;
        const calendarHeader = scheduleCalendar.createDiv({ cls: "tasks-companion-schedule-calendar-head" });
        const makeCalendarButton = (parent, label, icon) => {
            const button = parent.createEl("button", { attr: { type: "button", title: label, "aria-label": label } });
            setIcon?.(button, icon);
            return button;
        };
        const previousScheduleMonth = makeCalendarButton(calendarHeader, t("上个月"), "chevron-left");
        const scheduleMonthLabel = calendarHeader.createEl("strong");
        const nextScheduleMonth = makeCalendarButton(calendarHeader, t("下个月"), "chevron-right");
        const weekdays = scheduleCalendar.createDiv({ cls: "tasks-companion-schedule-calendar-weekdays" });
        for (const label of (zh ? ["一", "二", "三", "四", "五", "六", "日"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"])) {
            weekdays.createSpan({ text: label });
        }
        const scheduleDays = scheduleCalendar.createDiv({ cls: "tasks-companion-schedule-calendar-days" });
        const calendarFooter = scheduleCalendar.createDiv({ cls: "tasks-companion-schedule-calendar-footer" });
        const clearCalendarDate = calendarFooter.createEl("button", { text: t("清除"), attr: { type: "button", "aria-label": t("清除 Schedule 日期") } });
        const chooseToday = calendarFooter.createEl("button", { text: t("今天"), attr: { type: "button", "aria-label": t("选择今天") } });
        let schedulePickerMonth = todayKey.slice(0, 7);
        const scheduleMonthShift = (key, delta) => {
            const [year, month] = key.split("-").map(Number);
            const date = new Date(year, month - 1 + delta, 1);
            return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
        };
        const scheduleMonthTitle = key => {
            const [year, month] = key.split("-").map(Number);
            if (zh) return `${year}年${month}月`;
            return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" })
                .format(new Date(Date.UTC(year, month - 1, 1, 12)));
        };
        const closeScheduleCalendar = () => {
            scheduleCalendar.hidden = true;
            schedulePicker.setAttribute("aria-expanded", "false");
        };
        const renderScheduleCalendar = () => {
            const [year, month] = schedulePickerMonth.split("-").map(Number);
            const first = new Date(year, month - 1, 1);
            const offset = (first.getDay() + 6) % 7;
            scheduleMonthLabel.textContent = scheduleMonthTitle(schedulePickerMonth);
            scheduleDays.empty();
            for (let index = 0; index < 42; index += 1) {
                const date = new Date(year, month - 1, index - offset + 1);
                const dateKey = localDateKey(date);
                const outside = date.getMonth() !== month - 1;
                const button = scheduleDays.createEl("button", {
                    text: String(date.getDate()),
                    cls: `${outside ? "is-outside " : ""}${dateKey === todayKey ? "is-today " : ""}${dateKey === scheduled.value ? "is-selected" : ""}`,
                    attr: { type: "button", "aria-label": dateKey, "aria-pressed": String(dateKey === scheduled.value) },
                });
                if (dateKey === todayKey) button.setAttribute("aria-current", "date");
                button.addEventListener("click", () => {
                    scheduled.value = dateKey;
                    schedulePickerMonth = dateKey.slice(0, 7);
                    updateScheduleQuickButtons();
                    closeScheduleCalendar();
                });
            }
        };
        const openScheduleCalendar = () => {
            scheduleDetails.style.display = "";
            schedulePicker.setAttribute("aria-expanded", "true");
            schedulePickerMonth = scheduled.value ? scheduled.value.slice(0, 7) : todayKey.slice(0, 7);
            renderScheduleCalendar();
            scheduleCalendar.hidden = false;
            scheduleCalendar.classList.remove("is-above");
            const rowBounds = scheduleRow.getBoundingClientRect();
            const panel = scheduleRow.closest(".tasks-companion-new-task");
            const panelBounds = panel?.getBoundingClientRect();
            const visibleTop = Math.max(0, panelBounds?.top ?? 0);
            const visibleBottom = Math.min(window.innerHeight, panelBounds?.bottom ?? window.innerHeight);
            const spaceAbove = rowBounds.top - visibleTop - 8;
            const spaceBelow = visibleBottom - rowBounds.bottom - 8;
            if (spaceAbove > spaceBelow && spaceAbove > 0) {
                scheduleCalendar.classList.add("is-above");
            }
        };
        previousScheduleMonth.addEventListener("click", () => { schedulePickerMonth = scheduleMonthShift(schedulePickerMonth, -1); renderScheduleCalendar(); });
        nextScheduleMonth.addEventListener("click", () => { schedulePickerMonth = scheduleMonthShift(schedulePickerMonth, 1); renderScheduleCalendar(); });
        clearCalendarDate.addEventListener("click", () => { scheduled.value = ""; updateScheduleQuickButtons(); closeScheduleCalendar(); });
        chooseToday.addEventListener("click", () => { scheduled.value = todayKey; updateScheduleQuickButtons(); closeScheduleCalendar(); });
        schedulePicker.addEventListener("click", openScheduleCalendar);
        const openFromDateInput = event => { event.preventDefault(); scheduled.focus(); openScheduleCalendar(); };
        scheduled.addEventListener("pointerdown", openFromDateInput);
        scheduled.addEventListener("click", event => event.preventDefault());
        scheduled.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openScheduleCalendar(); }
            if (event.key === "Escape") closeScheduleCalendar();
        });
        const dismissScheduleCalendar = event => {
            if (!scheduleCalendar.hidden && !scheduleRow.contains(event.target)) closeScheduleCalendar();
        };
        document.addEventListener("pointerdown", dismissScheduleCalendar);
        this.scheduleCalendarCleanup = () => document.removeEventListener("pointerdown", dismissScheduleCalendar);
        scheduled.addEventListener("change", updateScheduleQuickButtons);

        const dueRow = contentEl.createDiv({ cls: "tasks-companion-due-row" });
        dueRow.createEl("label", { text: t("Due · 截止"), attr: { "aria-label": t("Due 截止日期") } });
        const due = dueRow.createEl("input", { type: "date" });
        due.setAttribute("aria-label", t("Due 截止日期"));
        const dueClear = dueRow.createEl("button", { text: t("清除"), attr: { type: "button", title: t("清除截止日期") } });
        dueClear.style.display = "none";
        due.addEventListener("change", () => { dueClear.style.display = due.value ? "" : "none"; });
        dueClear.addEventListener("click", () => {
            due.value = "";
            dueClear.style.display = "none";
        });

        const estimateRow = contentEl.createDiv({ cls: "tasks-companion-form-field" });
        estimateRow.createEl("label", { text: t("预计时间（可选）") });
        const estimate = estimateRow.createEl("select");
        estimate.addClass("tasks-companion-estimate-select");
        const estimateItems = [
            { value: "", label: t("不设置") },
            ...ESTIMATE_ITEMS.map(item => ({ value: item.value, label: item.value })),
            { value: "custom", label: t("自定义…") },
        ];
        for (const item of estimateItems) {
            const option = estimate.createEl("option", { text: item.label });
            option.value = item.value;
        }
        const estimateButtons = estimateRow.createDiv({ cls: "tasks-companion-estimate-presets", attr: { role: "group", "aria-label": t("选择预计时间") } });
        const estimateButtonByValue = new Map();
        const updateEstimateButtons = () => {
            for (const [value, button] of estimateButtonByValue) {
                const selected = value === estimate.value;
                button.classList.toggle("is-selected", selected);
                button.setAttribute("aria-pressed", String(selected));
            }
        };
        for (const item of estimateItems) {
            const button = estimateButtons.createEl("button", { text: item.label, attr: { type: "button", "aria-pressed": "false" } });
            button.dataset.value = item.value;
            estimateButtonByValue.set(item.value, button);
            button.addEventListener("click", () => {
                estimate.value = item.value;
                updateEstimateButtons();
                setDisplay(customEstimate, item.value === "custom" ? "" : "none");
                if (item.value === "custom") customEstimate.focus();
            });
        }
        const customEstimate = estimateRow.createEl("input", { type: "text", placeholder: t("自定义，例如 1h30m") });
        const setDisplay = (element, value) => {
            if (!element.style) element.style = {};
            element.style.display = value;
        };
        setDisplay(customEstimate, "none");
        if (!this.plugin.features().estimates) estimateRow.remove();
        let target;
        let index = -1;
        let generation = 0;
        const hide = () => {
            projectSuggestions.empty();
            projectSuggestions.style.display = "none";
            projectSearch.setAttribute("aria-expanded", "false");
            projectSearch.removeAttribute("aria-activedescendant");
            index = -1;
        };
        const choose = async file => {
            const request = ++generation;
            target = null;
            hide();
            destination.empty();
            destination.disabled = true;
            destination.add(new Option(t("笔记末尾"), ""));
            if (!file) return;
            projectSearch.value = file.path;
            try {
                const headings = this.plugin.sections(await this.plugin.noteText(file));
                if (request !== generation) return;
                for (const h of headings) {
                    destination.add(new Option("#".repeat(h.level) + " " + h.title, JSON.stringify(h)));
                }
                destination.disabled = false;
                target = file;
            } catch (error) { new Notice(translateError(error.message)); }
        };
        const switchMode = current => {
            for (const tab of [here, other]) {
                const active = tab === (current ? here : other);
                tab.classList.toggle("is-selected", active);
                tab.setAttribute("aria-pressed", String(active));
            }
            projectLinkRow.style.display = current ? "none" : "";
            destinationLabel.textContent = current && this.current?.basename
                ? `${t("放到哪里")} · ${this.current.basename}`
                : t("放到哪里");
            projectSearch.value = "";
            choose(current ? this.current : null);
            if (!current) projectSearch.focus();
        };
        const search = () => {
            const query = projectSearch.value.trim().toLowerCase();
            choose(null);
            const files = this.app.vault.getMarkdownFiles()
                .filter(f => this.plugin.canWrite(f.path) && f.path.toLowerCase().includes(query))
                .sort((a, b) => a.path.localeCompare(b.path)).slice(0, 30);
            for (const [i, file] of files.entries()) {
                const button = projectSuggestions.createEl("button", { text: file.path, attr: { type: "button", role: "option" } });
                button.id = projectListId + "-" + i;
                button.onclick = () => choose(file);
            }
            if (!files.length) projectSuggestions.createEl("small", { text: t("没有匹配的笔记") });
            projectSuggestions.style.display = "";
            projectSearch.setAttribute("aria-expanded", "true");
        };
        projectSearch.oninput = search;
        projectSearch.onfocus = () => { if (!target) search(); };
        projectSearch.onkeydown = event => {
            if (event.isComposing) return;
            const rows = [...projectSuggestions.querySelectorAll("button")];
            if (!rows.length || !["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            if (event.key === "Escape") return hide();
            if (event.key === "Enter") return rows[Math.max(index, 0)].click();
            index = (index + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
            rows.forEach((b, i) => b.classList.toggle("is-active", i === index));
            rows[index].scrollIntoView({ block: "nearest" });
            projectSearch.setAttribute("aria-activedescendant", rows[index].id);
        };
        here.disabled = !this.current || !this.plugin.canWrite(this.current.path);
        here.onclick = () => switchMode(true);
        other.onclick = () => switchMode(false);
        switchMode(!here.disabled);
        const actions = contentEl.createDiv({ cls: "tasks-companion-modal-actions" });
        actions.createEl("button", { text: t("取消") }).onclick = () => this.close();
        const submit = actions.createEl("button", { text: t("创建"), cls: "mod-cta" });
        const accept = async () => {
            if (submit.disabled) return;
            if (!task.value.trim()) { task.focus(); return new Notice(t("请填写任务内容。")); }
            if (!target) return new Notice(t("请选择目标笔记。"));
            submit.disabled = true;
            try {
                await this.plugin.createTask(target, {
                    description: task.value.trim(),
                    heading: destination.value && JSON.parse(destination.value),
                    plan: plan.value,
                    scheduled: scheduled.value,
                    due: due.value,
                    estimate: estimate.value === "custom" ? customEstimate.value.trim() : estimate.value,
                });
                this.close();
            } catch (error) {
                submit.disabled = false;
                const msg = translateError(error.message);
                new Notice(zh ? `创建任务失败：${msg}` : `Could not create task: ${msg}`);
            }
        };
        submit.addEventListener("click", accept);
        bindCommittedEnter(task, accept);
        task.focus();
    }

    onClose() {
        this.scheduleCalendarCleanup?.();
        this.scheduleCalendarCleanup = null;
        this.contentEl.empty();
    }
}

module.exports = { NewTaskModal, bindCommittedEnter };
