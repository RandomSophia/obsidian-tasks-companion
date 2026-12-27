"use strict";
const { Notice, TFile } = require("obsidian");
const {
    excludedTaskLines,
    parseTaskLine,
    setEstimate,
    setMonthlyPlan,
    planRuleParts,
    formatPlanRule,
    planForCycle,
    nextRecurringPlan,
    preserveCycleOrigin,
    taskDependencyState,
    moveTaskToCategoryInText,
    updateTaskScheduleLineIfUnchanged,
    planStartDate,
    resolvePlanChoice,
} = require("./tasks");
const { bindCommittedEnter } = require("./task-form");
const { pickerLanguage } = require("./picker-language");

function planAnchorDate(plan) {
    const value = String(plan ?? "");
    if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) return value;
    if (/^\d{4}-\d{2}$/u.test(value)) return `${value}-01`;
    const match = value.match(/^(\d{4})-W(\d{2})$/u);
    if (!match) return new Date().toISOString().slice(0, 10);
    const jan4 = new Date(Date.UTC(Number(match[1]), 0, 4, 12));
    jan4.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + (Number(match[2]) - 1) * 7);
    return jan4.toISOString().slice(0, 10);
}

function isoWeekForDate(value) {
    const date = new Date(`${String(value).slice(0, 10)}T12:00:00Z`);
    if (!Number.isFinite(date.getTime())) return "";
    date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
    const year = date.getUTCFullYear();
    const jan4 = new Date(Date.UTC(year, 0, 4, 12));
    const start = jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 86400000;
    const week = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - start) / 604800000) + 1;
    return `${year}-W${String(week).padStart(2, "0")}`;
}

module.exports = function openPlanPicker(token, sourceRow) {
    const { t, locale, zh, monthName, formatRepeatCaption, translateError } = pickerLanguage();
    this.closePicker?.();
    const focusTarget = token?.isConnected ? token : document.activeElement;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const weeklyPlan = /^\d{4}-W\d{2}$/u.test(String(sourceRow.plan ?? ""));
    const monthly = /^\d{4}-\d{2}$/u.test(sourceRow.plan || "");
    const anchorDate = monthly ? sourceRow.plan + "-01" : sourceRow.scheduled || (weeklyPlan ? planAnchorDate(sourceRow.plan) : today);
    const currentMode = monthly ? "month" : "week";
    let mode = currentMode;
    let visibleYear = Number(anchorDate.slice(0, 4));
    let visibleMonth = Number(anchorDate.slice(5, 7));
    const overlay = document.createElement("div");
    overlay.className = "tc-plan-picker-overlay";
    const dialog = document.createElement("section");
    dialog.className = "tc-plan-picker-dialog tc-plan-picker-compact";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", t("安排任务"));
    dialog.tabIndex = -1;
    const sidebar = document.createElement("aside");
    sidebar.className = "tc-plan-picker-sidebar";
    const heading = document.createElement("h2");
    heading.textContent = t("安排任务");
    const taskName = document.createElement("p");
    taskName.className = "tc-plan-picker-task";
    taskName.textContent = sourceRow.description || t("未命名任务");
    taskName.title = taskName.textContent;
    const source = document.createElement("p");
    source.className = "tc-plan-picker-source";
    source.textContent = sourceRow.path;
    source.title = sourceRow.path;
    const presets = document.createElement("div");
    presets.className = "tc-plan-picker-presets";
    const taskActions = document.createElement("div");
    taskActions.className = "tc-plan-picker-cancel-section";
    const clearPlan = document.createElement("button");
    clearPlan.type = "button";
    clearPlan.className = "tc-plan-picker-clear-plan";
    clearPlan.textContent = t("清除计划");
    clearPlan.disabled = !sourceRow.plan;
    const clearPlanNote = document.createElement("p");
    clearPlanNote.className = "tc-plan-picker-help";
    clearPlanNote.textContent = t("只移除 Plan，保留具体日期");
    const clearSchedule = document.createElement("button");
    clearSchedule.type = "button";
    clearSchedule.className = "tc-plan-picker-clear-plan tc-plan-picker-clear-schedule";
    clearSchedule.textContent = t("清除日期");
    clearSchedule.disabled = !sourceRow.scheduled;
    const clearScheduleNote = document.createElement("p");
    clearScheduleNote.className = "tc-plan-picker-help";
    clearScheduleNote.textContent = t("只移除 Schedule，保留 Plan");
    const cancelTask = document.createElement("button");
    cancelTask.type = "button";
    cancelTask.className = "tc-plan-picker-clear-plan tc-plan-picker-cancel-task";
    cancelTask.textContent = t("取消任务");
    const originalStatus = parseTaskLine(sourceRow.line);
    cancelTask.disabled = !originalStatus.isTask || originalStatus.completed || originalStatus.cancelled;
    taskActions.append(cancelTask);
    const categorySection = document.createElement("section");
    categorySection.className = "tc-plan-picker-category";
    const categoryHeading = document.createElement("strong");
    categoryHeading.textContent = t("任务归类");
    const categoryButtons = document.createElement("div");
    categoryButtons.className = "tc-plan-picker-category-buttons";
    const categoryNote = document.createElement("p");
    categoryNote.className = "tc-plan-picker-help";
    categoryNote.textContent = t("移动到本笔记对应标题，保留任务状态和子任务。");
    const dependencyNote = document.createElement("p");
    dependencyNote.className = "tc-plan-picker-dependency";
    const estimateSection = document.createElement("section");
    estimateSection.className = "tc-plan-picker-estimate";
    const estimateHeading = document.createElement("strong");
    estimateHeading.textContent = t("预计时间");
    const estimateButtons = document.createElement("div");
    estimateButtons.className = "tc-plan-picker-estimate-buttons";
    const estimateCustomRow = document.createElement("div");
    estimateCustomRow.className = "tc-plan-picker-estimate-custom";
    const estimateCustomInput = document.createElement("input");
    estimateCustomInput.type = "text";
    estimateCustomInput.placeholder = t("自定义，例如 1h30m");
    estimateCustomInput.setAttribute("aria-label", t("自定义预计时间"));
    estimateCustomRow.append(estimateCustomInput);
    const estimateNote = document.createElement("span");
    estimateNote.className = "tc-plan-picker-estimate-note";
    estimateNote.textContent = sourceRow.estimate
        ? (zh ? `当前 ${sourceRow.estimate} · 点选即保存` : `Current: ${sourceRow.estimate} · Select to save`)
        : t("点选即保存");
    estimateHeading.appendChild(estimateNote);
    estimateSection.append(estimateHeading, estimateButtons, estimateCustomRow);
    const main = document.createElement("div");
    main.className = "tc-plan-picker-main";
    const top = document.createElement("div");
    top.className = "tc-plan-picker-top";
    const title = document.createElement("h3");
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "tc-plan-picker-close";
    closeButton.textContent = "×";
    closeButton.setAttribute("aria-label", t("关闭安排窗口"));
    const tabs = document.createElement("div");
    tabs.className = "tc-plan-picker-tabs";
    tabs.setAttribute("role", "tablist");
    const calendarBar = document.createElement("div");
    calendarBar.className = "tc-plan-picker-calendar-bar";
    const prev = document.createElement("button");
    prev.type = "button";
    prev.textContent = "‹";
    prev.setAttribute("aria-label", t("上一个月或上一年"));
    const period = document.createElement("strong");
    const next = document.createElement("button");
    next.type = "button";
    next.textContent = "›";
    next.setAttribute("aria-label", t("下一个月或下一年"));
    const grid = document.createElement("div");
    grid.className = "tc-plan-picker-grid";
    const footer = document.createElement("div");
    footer.className = "tc-plan-picker-footer";
    const input = document.createElement("input");
    input.type = currentMode;
    input.value = currentMode === "week"
        ? (String(sourceRow.plan ?? "").match(/^\d{4}-W\d{2}$/u)?.[0] ?? isoWeekForDate(anchorDate))
        : currentMode === "month"
            ? (String(sourceRow.plan ?? "").match(/^\d{4}-\d{2}$/u)?.[0] ?? anchorDate.slice(0, 7))
            : anchorDate;
    input.setAttribute("aria-label", t("选择周、月或具体日期"));
    let keyboardDate = currentMode === "month" ? input.value : currentMode === "week" ? planAnchorDate(input.value) : input.value;
    const save = document.createElement("button");
    save.type = "button";
    save.className = "tc-plan-picker-save";
    save.textContent = t("保存安排");
    const dateShortcuts = document.createElement("div");
    dateShortcuts.className = "tc-plan-picker-date-shortcuts";
    const sidebarDate = document.createElement("input");
    sidebarDate.className = "tc-plan-picker-sidebar-date";
    sidebarDate.type = "date";
    sidebarDate.value = sourceRow.scheduled || today;
    sidebarDate.setAttribute("aria-label", t("选择具体安排日期"));
    for (const [label, offset] of [[t("今天"), 0], [t("明天"), 1]]) {
        const shortcut = document.createElement("button");
        shortcut.type = "button";
        shortcut.textContent = label;
        shortcut.title = zh ? `直接安排到${label}，无需再次保存` : `Schedule for ${label}. Saves immediately.`;
        shortcut.addEventListener("click", () => {
            const date = new Date(`${this.todayKey()}T12:00:00Z`);
            date.setUTCDate(date.getUTCDate() + offset);
            saveChoice("scheduled", date.toISOString().slice(0, 10));
        });
        dateShortcuts.appendChild(shortcut);
    }
    const status = document.createElement("span");
    status.className = "tc-plan-picker-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    const onKeyDown = event => {
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation?.();
            close();
            return;
        }
        if (!overlay.contains(document.activeElement)) return;
        const active = document.activeElement;
        if (active?.closest?.(".tc-cycle, .tc-plan-picker-estimate") || event.isComposing || event.keyCode === 229) return;
        if (event.key.startsWith("Arrow") && (active?.tagName === "INPUT"
            || active?.closest?.("button") && !active.closest(".tc-plan-picker-grid"))) return;
        if (event.key === "Enter" && !event.isComposing
            && !(active?.closest?.("button") && !active.closest(".tc-plan-picker-grid"))) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation?.();
            save.click();
            return;
        }
        if (repeatOpen) return;
        const movement = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
        if (movement === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        moveCalendarFocus(mode === "month" ? (event.key === "ArrowUp" ? -3 : event.key === "ArrowDown" ? 3 : movement) : movement);
    };
    const close = () => {
        document.removeEventListener("keydown", onKeyDown);
        overlay.remove();
        this.closePicker = null;
        if (focusTarget?.isConnected && focusTarget !== document.body) {
            try { focusTarget.focus({ preventScroll: true }); } catch { focusTarget.focus?.(); }
        }
    };
    overlay.addEventListener("click", event => { if (event.target === overlay) close(); });
    closeButton.addEventListener("click", close);
    let saving = false;
    const originalRule = this.settings.recurrence ? originalStatus.monthlyPlan || "" : "";
    const initialSpec = planRuleParts(originalRule);
    const locked = !this.settings.recurrence || /🔁/u.test(sourceRow.line) || (!originalRule && /🔂/u.test(sourceRow.line));
    let rule = originalRule;
    let repeatOpen = false;
    let paused = Boolean(initialSpec?.paused);
    let draftPlan = sourceRow.plan || input.value;
    let basis = anchorDate;
    let basisMode = currentMode;
    const element = (tag, cls, text) => {
        const el = document.createElement(tag);
        el.className = cls;
        if (text) el.textContent = text;
        if (tag === "button") el.type = "button";
        return el;
    };
    const repeat = element("section", "tc-cycle");
    const summary = element("h4", "tc-cycle-heading");
    summary.setAttribute("aria-live", "polite");
    const summaryLink = element("button", "tc-cycle-summary");
    const actions = element("div", "tc-cycle-actions");
    const pause = element("button", "tc-cycle-pause");
    const end = element("button", "tc-cycle-end", t("结束循环"));
    actions.append(pause, end);
    const preview = element("div", "tc-cycle-preview");
    const field = (label, values, cls) => {
        const row = element("label", "tc-cycle-field");
        const control = element("select", cls);
        control.setAttribute("aria-label", label);
        for (const [value, text] of values) control.add(new Option(text, value));
        row.append(element("span", "", label), control);
        return { row, control };
    };
    const frequency = field(t("重复频率"), [
        ["", t("不循环")], ["周", t("每周")], ["2周", t("每两周")], ["月", t("每月")], ["年", t("每年")], ["custom", t("自定义间隔")],
    ], "tc-cycle-frequency");
    const custom = field(t("间隔"), [["周", t("周")], ["月", t("个月")], ["年", t("年")]], "tc-cycle-unit");
    const count = element("input", "tc-cycle-count");
    count.type = "number";
    count.min = "1";
    count.max = "99";
    count.step = "1";
    count.setAttribute("aria-label", t("间隔数量"));
    count.value = String(initialSpec?.count || 1);
    custom.row.insertBefore(count, custom.control);
    custom.control.value = initialSpec?.unit || "周";
    const month = field(t("月份"), [
        ["first", t("全年第一周")], ["last", t("全年最后一周")],
        ...Array.from({ length: 12 }, (_, i) => [String(i + 1), zh ? (i + 1) + " 月" : monthName(i + 1)]),
    ], "tc-cycle-month");
    const ordinal = field(t("周次"), [["", t("整月均可")], ...["第一周", "第二周", "第三周", "第四周", "最后一周"].map(w => [w, t(w)])], "tc-cycle-ordinal");
    month.control.value = initialSpec?.unit === "年" && !initialSpec.month
        ? (initialSpec.ordinal === "第一周" ? "first" : "last")
        : String(initialSpec?.month || Number(anchorDate.slice(5, 7)));
    ordinal.control.value = initialSpec?.ordinal || "";
    frequency.control.value = !initialSpec ? "" : initialSpec.count === 1 ? initialSpec.unit
        : initialSpec.count === 2 && initialSpec.unit === "周" ? "2周" : "custom";
    repeat.append(
        summary,
        frequency.row,
        custom.row,
        month.row,
        ordinal.row,
        preview,
        element("small", "tc-cycle-note", t("完成后自动生成下一期，保留本次完成记录。"))
    );
    const periodText = plan => {
        const start = planStartDate(plan);
        if (!zh) {
            const format = (key, options) => new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...options }).format(new Date(key + "T12:00:00Z"));
            if (!plan.includes("W")) return format(plan + "-01", { month: "long", year: "numeric" });
            const end = new Date(Date.parse(start) + 6 * 86400000).toISOString().slice(0, 10);
            return [start, end].map(key => format(key, { month: "short", day: "numeric", year: "numeric" })).join(" – ");
        }
        const date = value => Number(value.slice(5, 7)) + " 月 " + Number(value.slice(8)) + " 日";
        if (!plan.includes("W")) return plan.slice(0, 4) + " 年 " + Number(plan.slice(5)) + " 月";
        const finish = new Date(start + "T12:00:00Z");
        finish.setUTCDate(finish.getUTCDate() + 6);
        const last = finish.toISOString().slice(0, 10);
        return start.slice(0, 4) + " 年 " + date(start) + " — " + (last.slice(0, 4) === start.slice(0, 4) ? "" : "次年 ") + date(last);
    };
    const renderRepeat = () => {
        const spec = planRuleParts(rule);
        const freq = frequency.control.value;
        const unit = freq === "custom" ? custom.control.value : freq.slice(-1);
        const wholeYear = ["first", "last"].includes(month.control.value);
        custom.row.hidden = freq !== "custom";
        month.row.hidden = unit !== "年";
        ordinal.row.hidden = unit !== "月" && !(unit === "年" && !wholeYear);
        const invalid = freq === "custom" && (!count.value || !count.validity.valid);
        const caption = formatRepeatCaption(spec);
        summary.textContent = invalid
            ? t("请输入 1 至 99 的整数")
            : spec
                ? (paused ? t("已暂停 · ") : "") + caption
                : originalRule
                    ? t("结束循环，保留本次任务")
                    : t("选择重复频率");
        summaryLink.hidden = repeatOpen || !spec;
        summaryLink.textContent = t("循环 · ") + summary.textContent + (zh ? "　›" : " ›");
        pause.textContent = paused ? t("恢复循环") : t("暂停循环");
        actions.hidden = !repeatOpen || !originalRule || !spec;
        repeat.hidden = !repeatOpen;
        calendarBar.hidden = grid.hidden = input.hidden = repeatOpen;
        preview.replaceChildren();
        preview.hidden = !spec || invalid;
        if (spec && !invalid) {
            const add = (name, text) => {
                const row = element("div", "");
                row.append(element("b", "", name), element("span", "", text));
                preview.append(row);
            };
            add(t("本次"), periodText(draftPlan));
            const start = planStartDate(draftPlan);
            const date = start < today ? today : start;
            add(t("下次"), paused ? t("已暂停") : periodText(nextRecurringPlan(draftPlan, rule, date, isoWeekForDate(date))));
        }
        if (repeatOpen) title.textContent = t("安排任务循环");
        save.textContent = repeatOpen || rule || originalRule
            ? t("保存安排")
            : mode === "date" ? t("保存日期") : mode === "week" ? t("保存周计划") : t("保存月计划");
        tabButtons.forEach(button => {
            const selected = button.dataset.mode === (repeatOpen ? "repeat" : mode);
            button.classList.toggle("is-active", selected);
            button.setAttribute("aria-selected", String(selected));
        });
    };
    const updateRule = () => {
        if (saving) return;
        const freq = frequency.control.value;
        const unit = freq === "custom" ? custom.control.value : freq.slice(-1);
        const step = freq === "custom" ? Number(count.value) : freq === "2周" ? 2 : 1;
        if (freq === "custom" && (!count.value || !count.validity.valid)) return renderRepeat();
        const m = month.control.value;
        const monthNum = unit === "年" && !["first", "last"].includes(m) ? Number(m) : 0;
        const ord = unit === "年"
            ? (m === "first" ? "第一周" : m === "last" ? "最后一周" : ordinal.control.value)
            : unit === "月" ? ordinal.control.value : "";
        rule = unit
            ? formatPlanRule({ paused, count: step, unit, month: monthNum, ordinal: ord }, zh ? "zh" : "en")
            : "";
        if (rule) {
            const spec = planRuleParts(rule);
            // Jan 1 can be in the prior ISO year. A selected month names a calendar year.
            const calendarYear = basisMode === "month" ? basis.slice(0, 4) : isoWeekForDate(basis).slice(0, 4);
            const reference = unit === "年" && (!spec.month || basisMode === "month"
                || (initialSpec?.unit === "年" && !initialSpec.month)) ? calendarYear + "-01-04" : basis;
            draftPlan = planForCycle(rule, reference);
            const nowPlan = spec.weekly ? isoWeekForDate(today) : today.slice(0, 7);
            if (draftPlan < nowPlan && (basis.slice(0, 7) >= today.slice(0, 7) || isoWeekForDate(basis) === isoWeekForDate(today))) {
                draftPlan = planForCycle(rule, reference, 1);
            }
        } else {
            draftPlan = sourceRow.plan || input.value;
        }
        renderRepeat();
    };
    frequency.control.onchange = () => {
        if (frequency.control.value === "年" && initialSpec?.unit !== "年") {
            month.control.value = String(Number(basis.slice(5, 7)));
            ordinal.control.value = "";
        }
        if (frequency.control.value === "月" && mode === "week") {
            const index = Math.min(4, Math.max(0, Math.floor((Number(basis.slice(8)) - 1) / 7)));
            ordinal.control.value = ["第一周", "第二周", "第三周", "第四周", "最后一周"][index];
        }
        updateRule();
    };
    month.control.onchange = () => {
        if (ordinal.row.hidden) ordinal.control.value = "";
        updateRule();
    };
    custom.control.onchange = ordinal.control.onchange = count.oninput = updateRule;
    pause.onclick = () => {
        if (saving) return;
        paused = !paused;
        const spec = planRuleParts(rule);
        if (spec) rule = formatPlanRule({ ...spec, paused }, spec.lang);
        renderRepeat();
    };
    end.onclick = () => {
        frequency.control.value = "";
        paused = false;
        updateRule();
    };
    const openRepeat = () => {
        if (repeatOpen) return;
        repeatOpen = true;
        if (input.value && mode !== "date") {
            basis = planAnchorDate(input.value);
            basisMode = mode;
            if (rule && planRuleParts(rule).weekly === (mode === "week")) draftPlan = input.value;
        }
        renderRepeat();
    };
    summaryLink.onclick = openRepeat;
    const saveChoice = async (field, selected, commitRule = false) => {
        let targetRule = commitRule ? rule : originalRule;
        if (targetRule && field === "plan" && !selected) {
            status.textContent = t("请先结束循环，再清除计划。");
            return;
        }
        if (targetRule && field === "plan" && selected) {
            if (planRuleParts(targetRule).weekly !== selected.includes("-W")) {
                status.textContent = t("计划与循环的时间单位不同，请在「循环」中修改规则。");
                status.scrollIntoView?.({ block: "nearest" });
                return;
            }
            if (selected !== sourceRow.plan && targetRule === originalRule) {
                targetRule = preserveCycleOrigin(targetRule, sourceRow.plan);
            }
        }
        if (!commitRule && originalRule !== rule && field !== "cancelled") {
            status.textContent = t("循环尚未保存，请在日历选择时间并保存安排。");
            status.scrollIntoView?.({ block: "nearest" });
            return;
        }
        if (targetRule && (field === "scheduled" && selected || field === "plan" && sourceRow.scheduled)) {
            status.textContent = t("循环计划按周或月安排。请先清除具体日期，或结束循环后再安排日期。");
            status.scrollIntoView?.({ block: "nearest" });
            return;
        }
        if (saving) return;
        saving = true;
        save.disabled = true;
        sidebarDate.disabled = true;
        for (const shortcut of dateShortcuts.querySelectorAll("button")) shortcut.disabled = true;
        for (const preset of presets.querySelectorAll("button")) preset.disabled = true;
        const cancelling = field === "cancelled";
        if (cancelling) cancelTask.disabled = true;
        status.textContent = cancelling ? t("正在取消任务…") : t("正在保存…");
        try {
            const file = this.app.vault.getAbstractFileByPath?.(sourceRow.path);
            if (!file) throw new Error(t("找不到任务来源文件。"));
            if (!this.canWrite(sourceRow.path)) throw new Error(t("该任务来源不能写入，未修改。"));
            const originalLine = sourceRow.line;
            let result;
            await this.changeNote(file, content => {
                result = updateTaskScheduleLineIfUnchanged(content, {
                    lineIndex: sourceRow.lineIndex,
                    originalLine: sourceRow.line,
                    expectedPlan: sourceRow.plan,
                    expectedScheduled: sourceRow.scheduled,
                    field,
                    selectedValue: selected,
                });
                if (targetRule !== originalRule) {
                    const lines = result.text.split(/\r?\n/u);
                    result.line = setMonthlyPlan(result.line, targetRule);
                    lines[result.lineIndex] = result.line;
                    result.text = lines.join(content.includes("\r\n") ? "\r\n" : "\n");
                }
                return result.text;
            });
            sourceRow.lineIndex = result.lineIndex;
            sourceRow.line = result.line;
            if (cancelling) {
                sourceRow.cancelled = true;
                sourceRow.statusSymbol = "-";
                new Notice(zh ? `已取消任务 · ${selected}` : `Task cancelled · ${selected}`);
                close();
                return;
            }
            sourceRow.plan = parseTaskLine(result.line).plan;
            sourceRow.scheduled = parseTaskLine(result.line).scheduled;
            clearPlan.disabled = !sourceRow.plan;
            clearSchedule.disabled = !sourceRow.scheduled;
            const icon = field === "scheduled" ? "⏳" : "🗓️";
            const message = selected
                ? (zh ? `已安排：${icon} ${selected}` : `Scheduled: ${icon} ${selected}`)
                : field === "plan" ? t("已清除 Plan，保留具体日期") : t("已清除 Schedule，保留 Plan");
            if (token) token.title = message;
            if (result.line !== originalLine) {
                this.lastScheduleChange = this.lastScheduleUndo = {
                    path: sourceRow.path,
                    lineIndex: result.lineIndex,
                    updatedLine: result.line,
                    originalLine,
                    sourceRow,
                    description: sourceRow.description || t("未命名任务"),
                    focusTarget: token,
                    calendarBlock: token?.closest?.(".tc-calendar-block") ?? null,
                    shortcutExpiresAt: Date.now() + 5000,
                    contextLeaf: this.app.workspace?.activeLeaf ?? null,
                    contextPath: this.app.workspace?.getActiveFile?.()?.path ?? null,
                };
            }
            new Notice(result.line === originalLine
                ? (zh ? `${message}（内容未变化）` : `${message} (unchanged)`)
                : (zh ? `${message} · 可用撤销安排命令` : `${message} · Undo available via command`));
            close();
        } catch (error) {
            const msg = translateError(error.message);
            status.textContent = zh ? `未保存：${msg}` : `Could not save: ${msg}`;
            console.error("Tasks Companion: failed to schedule task", sourceRow.path, error);
        } finally {
            saving = false;
            save.disabled = false;
            sidebarDate.disabled = false;
            for (const shortcut of dateShortcuts.querySelectorAll("button")) shortcut.disabled = false;
            for (const preset of presets.querySelectorAll("button")) preset.disabled = false;
            if (cancelling) cancelTask.disabled = Boolean(sourceRow.cancelled);
        }
    };
    clearPlan.addEventListener("click", () => saveChoice("plan", null));
    clearSchedule.addEventListener("click", () => saveChoice("scheduled", null));
    cancelTask.addEventListener("click", () => saveChoice("cancelled", this.todayKey()));
    const categoryOptions = (sourceRow.headings || []).map(h => [h.title, h.title]);
    if (!categoryOptions.length) categoryNote.textContent = t("本笔记没有可移动的标题。");
    const renderCategoryButtons = () => {
        for (const button of categoryButtons.querySelectorAll("button")) {
            const selected = button.dataset.category === sourceRow.heading;
            button.classList.toggle("is-selected", selected);
            button.setAttribute("aria-pressed", String(selected));
        }
    };
    const saveCategory = async category => {
        if (saving || sourceRow.completed || sourceRow.cancelled) return;
        saving = true;
        const affectedButtons = [...dialog.querySelectorAll("button, input")];
        const previousDisabled = affectedButtons.map(button => button.disabled);
        affectedButtons.forEach(button => { button.disabled = true; });
        status.textContent = t("正在更新任务归类…");
        try {
            const file = this.app.vault.getAbstractFileByPath?.(sourceRow.path);
            if (!(file instanceof TFile)) throw new Error(t("找不到任务来源文件。"));
            if (!this.canWrite(sourceRow.path)) throw new Error(t("该来源不可写入，未修改。"));
            let result;
            await this.changeNote(file, content => {
                result = moveTaskToCategoryInText(content, {
                    lineIndex: sourceRow.lineIndex,
                    originalLine: sourceRow.line,
                    expectedId: sourceRow.id,
                    category,
                });
                return result.text;
            });
            sourceRow.lineIndex = result.lineIndex;
            sourceRow.line = result.line;
            sourceRow.statusSymbol = parseTaskLine(result.line).statusSymbol;
            sourceRow.heading = result.targetHeading;
            renderCategoryButtons();
            status.textContent = result.moved
                ? (zh ? `已归类到 ${result.targetHeading}，并移动了整条任务。` : `Moved task to ${result.targetHeading}.`)
                : (zh ? `任务已位于 ${result.targetHeading}，状态未改变。` : `Task is already under ${result.targetHeading}.`);
            new Notice(status.textContent);
        } catch (error) {
            const msg = translateError(error.message);
            status.textContent = zh ? `未保存：${msg}` : `Could not save: ${msg}`;
            console.error("Tasks Companion: failed to update task category", sourceRow.path, error);
        } finally {
            affectedButtons.forEach((button, index) => { button.disabled = previousDisabled[index]; });
            saving = false;
        }
    };
    for (const [category, label] of categoryOptions) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.category = category;
        button.textContent = label;
        button.disabled = sourceRow.completed || sourceRow.cancelled;
        button.setAttribute("aria-pressed", "false");
        button.addEventListener("click", () => saveCategory(category));
        categoryButtons.appendChild(button);
    }
    renderCategoryButtons();

    const saveEstimate = async rawValue => {
        if (saving) return;
        const value = String(rawValue ?? "").trim();
        if (value === (sourceRow.estimate || "")) return;
        if (value && !/^(?:\d+(?:\.\d+)?h(?:\d+m)?|\d+m)$/u.test(value)) {
            status.textContent = t("估时格式应为 15m、1h 或 1h30m。");
            estimateCustomInput.focus();
            return;
        }
        saving = true;
        const affectedButtons = [...dialog.querySelectorAll("button, input")];
        const previousDisabled = affectedButtons.map(button => button.disabled);
        affectedButtons.forEach(button => { button.disabled = true; });
        status.textContent = t("正在保存预计时间…");
        try {
            const file = this.app.vault.getAbstractFileByPath?.(sourceRow.path);
            if (!(file instanceof TFile)) throw new Error(t("找不到任务来源文件。"));
            if (!this.canWrite(sourceRow.path)) throw new Error(t("该来源不可写入，未修改。"));
            let result;
            await this.changeNote(file, content => {
                const lines = String(content).split(/\r?\n/u);
                let lineIndex = sourceRow.lineIndex;
                if (lines[lineIndex] !== sourceRow.line) {
                    const matches = lines.map((line, index) => (line === sourceRow.line ? index : -1)).filter(index => index >= 0);
                    if (matches.length !== 1) throw new Error(t("任务行已变化，刷新页面后重试。"));
                    [lineIndex] = matches;
                }
                if (excludedTaskLines(lines)[lineIndex]) throw Error(t("不可修改示例内容"));
                const parsed = parseTaskLine(lines[lineIndex]);
                if (!parsed.isTask || (sourceRow.id && parsed.id !== sourceRow.id)) throw new Error(t("任务身份已变化，未修改。"));
                const line = setEstimate(lines[lineIndex], value);
                lines[lineIndex] = line;
                result = { text: lines.join(String(content).includes("\r\n") ? "\r\n" : "\n"), lineIndex, line, estimate: parseTaskLine(line).estimate };
                return result.text;
            });
            sourceRow.lineIndex = result.lineIndex;
            sourceRow.line = result.line;
            sourceRow.estimate = result.estimate;
            for (const button of estimateButtons.querySelectorAll("button")) {
                const selected = button.dataset.estimate === (value || "");
                button.classList.toggle("is-selected", selected);
                button.setAttribute("aria-pressed", String(selected));
            }
            estimateNote.textContent = sourceRow.estimate
                ? (zh ? `当前 ${sourceRow.estimate} · 点选即保存` : `Current: ${sourceRow.estimate} · Select to save`)
                : t("点选即保存");
            removeEstimateButton.textContent = sourceRow.estimate ? t("清除") : t("不设置");
            customEstimateButton.classList.toggle("is-selected", Boolean(value) && !estimateValues.includes(value));
            if (document.activeElement === estimateCustomInput) customEstimateButton.focus({ preventScroll: true });
            estimateCustomInput.hidden = true;
            estimateCustomInput.value = "";
            status.textContent = result.estimate
                ? (zh ? `预计时间已更新为 ${result.estimate}。` : `Estimate saved: ${result.estimate}.`)
                : t("已移除预计时间。");
        } catch (error) {
            const msg = translateError(error.message);
            status.textContent = zh ? `未保存：${msg}` : `Could not save: ${msg}`;
            console.error("Tasks Companion: failed to update task estimate", sourceRow.path, error);
        } finally {
            affectedButtons.forEach((button, index) => { button.disabled = previousDisabled[index]; });
            saving = false;
        }
    };
    const estimateValues = ["30m", "1h", "1h30m", "3h", "5h"];
    for (const value of estimateValues) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.estimate = value;
        button.textContent = value;
        button.setAttribute("aria-pressed", String(value === sourceRow.estimate));
        button.classList.toggle("is-selected", value === sourceRow.estimate);
        button.addEventListener("click", () => saveEstimate(value));
        estimateButtons.appendChild(button);
    }
    const removeEstimateButton = document.createElement("button");
    removeEstimateButton.type = "button";
    removeEstimateButton.dataset.estimate = "";
    removeEstimateButton.textContent = sourceRow.estimate ? t("清除") : t("不设置");
    removeEstimateButton.setAttribute("aria-pressed", String(!sourceRow.estimate));
    removeEstimateButton.classList.toggle("is-selected", !sourceRow.estimate);
    removeEstimateButton.addEventListener("click", () => saveEstimate(""));
    estimateButtons.appendChild(removeEstimateButton);
    const customEstimateButton = document.createElement("button");
    customEstimateButton.type = "button";
    customEstimateButton.textContent = t("自定义…");
    customEstimateButton.classList.toggle("is-selected", Boolean(sourceRow.estimate) && !estimateValues.includes(sourceRow.estimate));
    customEstimateButton.addEventListener("click", () => {
        estimateCustomInput.hidden = !estimateCustomInput.hidden;
        if (estimateCustomInput.hidden) return;
        estimateCustomInput.value = sourceRow.estimate || "";
        estimateCustomInput.focus();
    });
    estimateButtons.appendChild(customEstimateButton);
    estimateCustomInput.hidden = true;
    estimateCustomInput.placeholder = t("自定义时长，回车或移出保存");
    const estimateComposition = bindCommittedEnter(estimateCustomInput, () => saveEstimate(estimateCustomInput.value));
    estimateCustomInput.addEventListener("change", () => {
        if (!estimateComposition.composing) saveEstimate(estimateCustomInput.value);
    });
    estimateCustomInput.addEventListener("compositionend", () => {
        if (document.activeElement !== estimateCustomInput) saveEstimate(estimateCustomInput.value);
    });
    for (const [labelText, field, value] of [
        [t("本周"), "plan", resolvePlanChoice("本周", today)],
        [t("下周"), "plan", resolvePlanChoice("下周", today)],
        [t("本月"), "plan", resolvePlanChoice("本月", today)],
        [t("下月"), "plan", resolvePlanChoice("下月", today)],
    ]) {
        const preset = document.createElement("button");
        preset.type = "button";
        preset.textContent = labelText;
        preset.addEventListener("click", () => saveChoice(field, value));
        presets.appendChild(preset);
    }
    const tabButtons = [];
    const focusCalendarCell = value => {
        if (!value) return;
        const cell = [...grid.querySelectorAll("[data-calendar-value]")]
            .find(candidate => candidate.dataset.calendarValue === value);
        (cell || grid.querySelector(".is-selected") || grid.querySelector("button"))?.focus?.({ preventScroll: true });
    };
    const renderCalendar = (focusValue = null) => {
        renderRepeat();
        if (mode === "date") sidebarDate.value = input.value;
        grid.replaceChildren();
        grid.dataset.mode = mode;
        grid.classList.toggle("is-month-grid", mode === "month");
        period.textContent = mode === "month"
            ? (zh ? `${visibleYear} 年` : String(visibleYear))
            : (zh ? `${visibleYear} 年 ${visibleMonth} 月` : `${monthName(visibleMonth)} ${visibleYear}`);
        if (mode === "month") {
            for (let monthNum = 1; monthNum <= 12; monthNum += 1) {
                const value = `${visibleYear}-${String(monthNum).padStart(2, "0")}`;
                const cell = document.createElement("button");
                cell.type = "button";
                cell.textContent = zh ? `${monthNum} 月` : monthName(monthNum);
                cell.className = "tc-plan-picker-day";
                cell.dataset.calendarValue = value;
                cell.classList.toggle("is-selected", input.value === value);
                cell.setAttribute("aria-label", zh ? `选择 ${value}` : `Choose ${value}`);
                cell.addEventListener("click", () => {
                    input.value = value;
                    keyboardDate = value;
                    renderCalendar(value);
                });
                grid.appendChild(cell);
            }
            focusCalendarCell(focusValue);
            return;
        }
        for (const weekday of (zh ? ["一", "二", "三", "四", "五", "六", "日"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"])) {
            const label = document.createElement("span");
            label.className = "tc-plan-picker-weekday";
            label.textContent = weekday;
            grid.appendChild(label);
        }
        const first = new Date(Date.UTC(visibleYear, visibleMonth - 1, 1, 12));
        const startOffset = (first.getUTCDay() + 6) % 7;
        for (let index = 0; index < 42; index += 1) {
            const date = new Date(Date.UTC(visibleYear, visibleMonth - 1, 1 - startOffset + index, 12));
            const value = date.toISOString().slice(0, 10);
            const cell = document.createElement("button");
            cell.type = "button";
            cell.textContent = String(date.getUTCDate());
            cell.className = "tc-plan-picker-day";
            cell.classList.toggle("is-outside", date.getUTCMonth() !== visibleMonth - 1);
            cell.classList.toggle("is-today", value === today);
            cell.classList.toggle("is-selected", mode === "week" ? isoWeekForDate(value) === input.value : value === input.value);
            const targetLabel = mode === "week" ? isoWeekForDate(value) : value;
            cell.setAttribute("aria-label", zh ? `选择 ${targetLabel}` : `Choose ${targetLabel}`);
            cell.dataset.calendarValue = value;
            cell.addEventListener("click", () => {
                input.value = mode === "week" ? isoWeekForDate(value) : value;
                keyboardDate = value;
                visibleYear = date.getUTCFullYear();
                visibleMonth = date.getUTCMonth() + 1;
                renderCalendar(value);
            });
            grid.appendChild(cell);
        }
        focusCalendarCell(focusValue);
    };
    const setMode = (newMode, explicitDate = null, focus = true) => {
        if (newMode === "repeat") return openRepeat();
        if (repeatOpen && rule && newMode !== "date") explicitDate ||= planStartDate(draftPlan);
        repeatOpen = false;
        const selectedDate = explicitDate || (newMode === "date"
            ? (mode === "date" ? input.value || sidebarDate.value || today : sidebarDate.value || today)
            : mode === "week" ? planAnchorDate(input.value || anchorDate)
                : mode === "month" ? `${(input.value || anchorDate.slice(0, 7)).slice(0, 7)}-01`
                    : planAnchorDate(input.value || anchorDate));
        mode = newMode;
        input.type = mode;
        input.value = mode === "week" ? isoWeekForDate(selectedDate)
            : mode === "month" ? selectedDate.slice(0, 7) : selectedDate;
        if (mode !== "month" || explicitDate) {
            visibleYear = Number(selectedDate.slice(0, 4));
            visibleMonth = Number(selectedDate.slice(5, 7));
        }
        keyboardDate = mode === "month" ? input.value : mode === "week" ? selectedDate : input.value;
        title.textContent = mode === "date" ? t("选择具体日期") : mode === "week" ? t("选择一周") : t("选择一个月");
        save.textContent = mode === "date" ? t("保存日期") : mode === "week" ? t("保存周计划") : t("保存月计划");
        tabButtons.forEach(button => {
            button.classList.toggle("is-active", button.dataset.mode === mode);
            button.setAttribute("aria-selected", String(button.dataset.mode === mode));
        });
        renderCalendar(focus ? keyboardDate : null);
    };
    for (const [value, label] of [["date", t("日期")], ["week", t("周")], ["month", t("月")], ["repeat", t("循环")]]) {
        if (value === "repeat" && locked) continue;
        const tab = document.createElement("button");
        tab.type = "button";
        tab.dataset.mode = value;
        tab.textContent = label;
        tab.setAttribute("role", "tab");
        tab.addEventListener("click", () => setMode(value));
        tabButtons.push(tab);
        tabs.appendChild(tab);
    }
    const move = direction => {
        const shifted = new Date(Date.UTC(visibleYear, visibleMonth - 1 + (mode === "month" ? direction * 12 : direction), 1, 12));
        visibleYear = shifted.getUTCFullYear();
        visibleMonth = shifted.getUTCMonth() + 1;
        renderCalendar();
    };
    const moveCalendarFocus = delta => {
        if (mode === "month") {
            const [year, monthNum] = input.value.split("-").map(Number);
            const moved = new Date(Date.UTC(year, monthNum - 1 + delta, 1, 12));
            visibleYear = moved.getUTCFullYear();
            input.value = `${visibleYear}-${String(moved.getUTCMonth() + 1).padStart(2, "0")}`;
            keyboardDate = input.value;
            renderCalendar(input.value);
            return;
        }
        const date = new Date(`${keyboardDate}T12:00:00Z`);
        date.setUTCDate(date.getUTCDate() + delta);
        keyboardDate = date.toISOString().slice(0, 10);
        visibleYear = date.getUTCFullYear();
        visibleMonth = date.getUTCMonth() + 1;
        input.value = mode === "week" ? isoWeekForDate(keyboardDate) : keyboardDate;
        renderCalendar(keyboardDate);
    };
    prev.addEventListener("click", () => move(-1));
    next.addEventListener("click", () => move(1));
    input.addEventListener("change", () => {
        const date = mode === "week" ? planAnchorDate(input.value)
            : mode === "month" ? `${input.value}-01` : input.value;
        if (/^\d{4}-\d{2}-\d{2}$/u.test(date)) {
            visibleYear = Number(date.slice(0, 4));
            visibleMonth = Number(date.slice(5, 7));
        }
        renderCalendar();
    });
    sidebarDate.addEventListener("input", () => {
        if (saving) return;
        const selected = sidebarDate.value;
        setMode("date", selected || today, false);
        input.value = selected;
        renderCalendar();
    });
    sidebarDate.addEventListener("change", () => {
        if (saving) return;
        const selected = sidebarDate.value;
        setMode("date", selected || today, false);
        input.value = selected;
        renderCalendar();
    });
    sidebarDate.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.isComposing) {
            const selected = sidebarDate.value;
            setMode("date", selected || today, false);
            input.value = selected;
        }
    });
    save.addEventListener("click", async () => {
        if (frequency.control.value === "custom" && (!count.value || !count.validity.valid)) {
            openRepeat();
            count.focus();
            return;
        }
        if (repeatOpen) {
            if (!rule && !originalRule) { close(); return; }
            await saveChoice("plan", rule ? draftPlan : sourceRow.plan, true);
            return;
        }
        const selected = String(input.value ?? "");
        const valid = mode === "week" ? /^\d{4}-W\d{2}$/u.test(selected)
            : mode === "month" ? /^\d{4}-\d{2}$/u.test(selected)
                : /^\d{4}-\d{2}-\d{2}$/u.test(selected);
        if (!valid) { status.textContent = t("请选择一个有效的周、月或日期。"); return; }
        await saveChoice(mode === "date" ? "scheduled" : "plan", selected, true);
    });
    top.append(title, closeButton);
    calendarBar.append(prev, period, next);
    footer.append(input, actions, save);
    categorySection.append(categoryHeading, categoryButtons, categoryNote);
    const dependency = taskDependencyState(sourceRow, this.planSourceRowsSnapshot ?? []);
    if (dependency.blocked) {
        const listSep = zh ? "、" : ", ";
        const details = [
            ...dependency.blockers.map(item => item.cancelled
                ? (zh ? `前置任务已取消：${item.description}（需要复核）` : `Dependency cancelled: ${item.description} (review needed)`)
                : (zh ? `等待前置任务完成：${item.description}` : `Waiting for: ${item.description}`)),
            ...(dependency.missing.length
                ? [zh ? `找不到前置任务 ID：${dependency.missing.join(listSep)}（需要复核）` : `Missing dependency ID: ${dependency.missing.join(listSep)} (review needed)`]
                : []),
            ...(dependency.ambiguous.length
                ? [zh ? `前置任务 ID 重复：${dependency.ambiguous.join(listSep)}（需要复核）` : `Duplicate dependency ID: ${dependency.ambiguous.join(listSep)} (review needed)`]
                : []),
        ];
        dependencyNote.textContent = zh ? `依赖：${details.join("；")}` : `Dependencies: ${details.join("; ")}`;
    } else {
        dependencyNote.hidden = true;
    }
    categorySection.append(dependencyNote);
    const planSection = document.createElement("section");
    planSection.className = "tc-plan-picker-plan-section";
    const planLabel = document.createElement("p");
    planLabel.className = "tc-plan-picker-section-label";
    planLabel.textContent = t("周／月计划");
    planSection.append(planLabel, presets, clearPlan, clearPlanNote);
    const dateSection = document.createElement("section");
    dateSection.className = "tc-plan-picker-date-section";
    const dateLabel = document.createElement("p");
    dateLabel.className = "tc-plan-picker-section-label";
    dateLabel.textContent = t("具体日期");
    dateSection.append(dateLabel, dateShortcuts, sidebarDate, clearSchedule, clearScheduleNote);
    const quick = element("button", "tc-cycle-quick", t("快捷安排与任务操作　⌄"));
    quick.setAttribute("aria-expanded", "false");
    quick.onclick = () => {
        const expanded = sidebar.classList.toggle("tc-expanded");
        quick.textContent = expanded ? t("收起快捷操作　⌃") : t("快捷安排与任务操作　⌄");
        quick.setAttribute("aria-expanded", String(expanded));
    };
    sidebar.append(heading, taskName, source, quick, planSection, dateSection, taskActions);
    main.append(top, tabs, calendarBar, grid);
    if (!locked) main.append(summaryLink, repeat);
    main.append(footer);
    if (this.features().estimates) main.append(estimateSection);
    if (this.settings.categories) main.append(categorySection);
    else if (dependency.blocked) main.append(dependencyNote);
    main.append(status);
    dialog.append(sidebar, main);
    overlay.appendChild(dialog);
    this.closePicker = close;
    document.body.appendChild(overlay);
    document.addEventListener("keydown", onKeyDown);
    setMode(currentMode);
    if (originalRule && !locked) openRepeat();
};
