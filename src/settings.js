"use strict";

const { PluginSettingTab, Setting, Notice } = require("obsidian");
const { pickerLanguage } = require("./picker-language");

const DEFAULT_SETTINGS = {
    recurrence: true,
    categories: true,
    timeFeatures: true,
    estimates: true,
    manualLog: true,
    builtInTimer: true,
    includeFolders: [],
    excludeFolders: [],
    defaultCalendarMode: "week",
    taskIdLength: 4,
    showStatusBarTimer: true,
};

function normalizeFolderList(value) {
    const list = Array.isArray(value) ? value : String(value ?? "").split(/[\r\n,]+/u);
    const cleaned = list
        .filter(item => typeof item === "string")
        .map(item => item.trim().replace(/^\/+|\/+$/gu, ""))
        .filter(Boolean);
    return [...new Set(cleaned)].sort((a, b) => a.localeCompare(b));
}

class TasksCompanionSettingTab extends (PluginSettingTab || class {}) {
    constructor(app, plugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    display() {
        const { t, translateError } = pickerLanguage();
        const { containerEl } = this;
        containerEl.empty();

        const plugin = this.plugin;
        const options = plugin.settings;
        const toggle = (key, name, desc) => new Setting(containerEl)
            .setName(t(name))
            .setDesc(t(desc))
            .addToggle(control => {
                control.toggleEl.dataset.tcOption = key;
                control.setValue(options[key]).onChange(async value => {
                    try { await plugin.setFeature(key, value); }
                    catch (error) { new Notice(translateError(error.message)); }
                    this.display();
                });
            });

        new Setting(containerEl).setName(t("功能选择")).setHeading();
        toggle("recurrence", "循环计划", "显示循环面板，勾选完成后自动生成下一期。关闭期间的完成记录不会补生成。");
        toggle("categories", "任务归类", "在安排页面移动任务到同一笔记的其他标题下。");
        toggle("timeFeatures", "时间功能", "关闭后隐藏全部估时、实际用时和计时器入口。已有记录和子选项会保留。");
        if (options.timeFeatures) {
            toggle("estimates", "预估用时", "在新建、安排和统计中显示预估时间。");
            toggle("manualLog", "手动记录用时", "通过命令为任务补记实际用时。");
            toggle("builtInTimer", "内置计时器", "提供开始和停止计时的命令。");
        }

        new Setting(containerEl).setName(t("任务范围")).setHeading();

        new Setting(containerEl)
            .setName(t("包含目录（可选）"))
            .setDesc(t("仅扫描指定目录中的任务（每行一个路径）。留空则扫描整个库。"))
            .addTextArea(area => {
                area.setPlaceholder("Projects\nTasks")
                    .setValue((this.plugin.settings.includeFolders || []).join("\n"))
                    .onChange(async value => {
                        this.plugin.settings.includeFolders = normalizeFolderList(value);
                        await this.plugin.saveSettings();
                        void plugin.resetRecurrence?.();
                    });
                area.inputEl.rows = 3;
            });

        new Setting(containerEl)
            .setName(t("排除目录（可选）"))
            .setDesc(t("在任务日历和扫描中跳过这些目录（每行一个路径）。模板目录始终排除。"))
            .addTextArea(area => {
                area.setPlaceholder("Archive\nTemplates")
                    .setValue((this.plugin.settings.excludeFolders || []).join("\n"))
                    .onChange(async value => {
                        this.plugin.settings.excludeFolders = normalizeFolderList(value);
                        await this.plugin.saveSettings();
                        void plugin.resetRecurrence?.();
                    });
                area.inputEl.rows = 3;
            });

        new Setting(containerEl).setName(t("日历与计时")).setHeading();

        new Setting(containerEl)
            .setName(t("默认日历视图"))
            .setDesc(t("打开任务日历时的默认时间范围。"))
            .addDropdown(dropdown =>
                dropdown
                    .addOption("day", t("日视图"))
                    .addOption("week", t("周视图"))
                    .addOption("month", t("月视图"))
                    .setValue(this.plugin.settings.defaultCalendarMode)
                    .onChange(async value => {
                        this.plugin.settings.defaultCalendarMode = ["day", "week", "month"].includes(value) ? value : "week";
                        await this.plugin.saveSettings();
                    })
            );

        if (options.timeFeatures && options.estimates) new Setting(containerEl)
            .setName(t("生成任务 ID 长度"))
            .setDesc(t("为估时任务生成的 ID 长度（3 到 8 位）。"))
            .addText(text => {
                text.inputEl.type = "number";
                text.inputEl.min = "3";
                text.inputEl.max = "8";
                text.setValue(String(this.plugin.settings.taskIdLength)).onChange(async value => {
                    const parsed = Number.parseInt(value, 10);
                    this.plugin.settings.taskIdLength = Number.isFinite(parsed)
                        ? Math.max(3, Math.min(8, parsed))
                        : 4;
                    await this.plugin.saveSettings();
                });
            });

        if (options.timeFeatures && options.builtInTimer) new Setting(containerEl)
            .setName(t("在状态栏显示进行中的计时器"))
            .setDesc(t("计时期间在 Obsidian 状态栏显示已用时间。"))
            .addToggle(control =>
                control.setValue(this.plugin.settings.showStatusBarTimer !== false).onChange(async value => {
                    this.plugin.settings.showStatusBarTimer = value;
                    await this.plugin.saveSettings();
                    this.plugin.updateTimerStatusBar();
                })
            );
    }
}

module.exports = { DEFAULT_SETTINGS, normalizeFolderList, TasksCompanionSettingTab };
