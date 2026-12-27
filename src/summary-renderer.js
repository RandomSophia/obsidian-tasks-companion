"use strict";

const { TFile } = require("obsidian");
const { formatDuration } = require("./time");
const { summarizeNoteTasks } = require("./stats");
const { pickerLanguage } = require("./picker-language");

function openTaskAtLine(app, path, lineIndex) {
    const file = app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return;
    const leaf = app.workspace.getLeaf(false);
    void leaf.openFile(file, { eState: { line: lineIndex } });
}

function renderTaskSummary(container, { title, tasks, app, features = { estimates: true, actual: true } }) {
    const { t, zh } = pickerLanguage();
    container.empty();
    const summary = summarizeNoteTasks(tasks);
    const root = container.createDiv({ cls: "tc-summary" });

    if (title) {
        const head = root.createDiv({ cls: "tc-summary-head" });
        head.createEl("h3", { cls: "tc-summary-title", text: title });
    }

    const cards = root.createDiv({ cls: "tc-summary-grid" });
    const addCard = (label, value, hint) => {
        const card = cards.createDiv({ cls: "tc-summary-card" });
        card.createSpan({ cls: "tc-summary-label", text: label });
        card.createEl("strong", { cls: "tc-summary-value", text: value });
        if (hint) card.createSpan({ cls: "tc-summary-hint", text: hint });
    };

    const pctDone = Math.round(summary.completionRatio * 100);
    addCard(
        t("完成进度"),
        `${summary.completed} / ${summary.total}`,
        summary.total
            ? (zh ? `已完成 ${pctDone}% · 剩余 ${summary.open} 项` : `${pctDone}% done · ${summary.open} open`)
            : t("暂无任务")
    );
    cards.style.gridTemplateColumns = `repeat(${1 + Number(features.estimates) + Number(features.actual)}, minmax(0,1fr))`;
    if (features.estimates) addCard(
        t("预估用时（汇总）"),
        summary.estimatedCount ? formatDuration(summary.estimateSeconds) : t("不设置"),
        summary.unestimatedCount
            ? (zh ? `${summary.unestimatedCount} 项未估时` : `${summary.unestimatedCount} unestimated`)
            : t("全部任务已估时")
    );
    if (features.actual) addCard(
        t("实际用时"),
        summary.trackedCount ? formatDuration(summary.actualSeconds) : t("未记录"),
        zh ? `${summary.trackedCount} 项已记录` : `${summary.trackedCount} tracked task(s)`
    );

    const progressWrap = root.createDiv({ cls: "tc-summary-progress" });
    const track = progressWrap.createDiv({ cls: "tc-summary-progress-track" });
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", String(summary.total));
    track.setAttribute("aria-valuenow", String(summary.completed));
    const fill = track.createDiv({ cls: "tc-summary-progress-fill" });
    fill.style.width = `${pctDone}%`;

    if (features.estimates && features.actual && (summary.estimatedCount > 0 || summary.trackedCount > 0)) {
        const compare = root.createDiv({ cls: "tc-summary-compare" });
        const scale = Math.max(summary.estimateSeconds, summary.actualSeconds, 1);
        for (const [label, seconds, cls, text] of [
            [t("预估"), summary.estimateSeconds, "is-estimate", summary.estimatedCount ? formatDuration(summary.estimateSeconds) : "—"],
            [t("实际"), summary.actualSeconds, "is-actual", summary.trackedCount ? formatDuration(summary.actualSeconds) : t("未记录")],
        ]) {
            const row = compare.createDiv({ cls: "tc-summary-bar-row" });
            row.createSpan({ text: label });
            const bar = row.createDiv({ cls: "tc-summary-bar-track" });
            const barFill = bar.createDiv({ cls: `tc-summary-bar-fill ${cls}` });
            barFill.style.width = `${Math.round((seconds / scale) * 100)}%`;
            row.createEl("strong", { text });
        }
    }

    const list = root.createDiv({ cls: "tc-summary-list" });
    if (!summary.tasks.length) {
        list.createEl("p", { cls: "tc-summary-empty", text: t("当前范围内没有任务。") });
        return;
    }

    const ordered = [...summary.tasks].sort((a, b) => Number(a.completed) - Number(b.completed) || a.lineIndex - b.lineIndex);
    for (const task of ordered) {
        const row = list.createDiv({ cls: `tc-summary-row${task.completed ? " is-done" : ""}` });
        const main = row.createDiv({ cls: "tc-summary-row-main" });
        const link = main.createEl("a", {
            cls: "internal-link tc-summary-task-link",
            text: task.description || t("未命名任务"),
            href: task.path || "#",
        });
        link.addEventListener("click", event => {
            event.preventDefault();
            if (task.path) openTaskAtLine(app, task.path, task.lineIndex);
        });

        const metaParts = [];
        if (task.heading) metaParts.push(task.heading);
        if (task.plan) metaParts.push(`Plan ${task.plan}`);
        if (task.scheduled) metaParts.push(zh ? `安排 ${task.scheduled}` : `Scheduled ${task.scheduled}`);
        if (task.due) metaParts.push(zh ? `截止 ${task.due}` : `Due ${task.due}`);
        if (metaParts.length) {
            main.createSpan({ cls: "tc-summary-row-meta", text: metaParts.join(" · ") });
        }

        if (!features.estimates && !features.actual) continue;
        const timing = row.createDiv({ cls: "tc-summary-row-timing" });
        const estText = task.estimateSeconds ? formatDuration(task.estimateSeconds, { compact: true }) : "—";
        const actText = task.actualSeconds != null ? formatDuration(task.actualSeconds, { compact: true }) : "—";
        if (features.estimates) timing.createSpan({ cls: "tc-summary-est", text: zh ? `估 ${estText}` : `Est ${estText}` });
        if (features.actual) timing.createSpan({ cls: "tc-summary-act", text: zh ? `实 ${actText}` : `Act ${actText}` });
        if (features.actual && features.estimates && task.estimateSeconds && task.actualSeconds != null) {
            const pct = Math.round((task.actualSeconds / task.estimateSeconds) * 100);
            timing.createSpan({
                cls: `tc-summary-ratio${pct > 100 ? " is-over" : " is-within"}`,
                text: `${pct}%`,
            });
        }
    }
}

module.exports = { renderTaskSummary, openTaskAtLine };
