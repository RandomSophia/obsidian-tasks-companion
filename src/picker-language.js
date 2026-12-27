"use strict";

const { getLanguage } = require("obsidian");

const ENGLISH = {
    // Schedule picker
    "安排任务": "Schedule task",
    "未命名任务": "Untitled task",
    "清除计划": "Clear plan",
    "只移除 Plan，保留具体日期": "Keep the scheduled date",
    "清除日期": "Clear date",
    "只移除 Schedule，保留 Plan": "Keep the week or month plan",
    "取消任务": "Cancel task",
    "任务归类": "Move to heading",
    "移动到本笔记对应标题，保留任务状态和子任务。": "Move the task and its subtasks within this note.",
    "预计时间": "Time estimate",
    "自定义，例如 1h30m": "Custom, e.g. 1h30m",
    "自定义预计时间": "Custom estimate",
    "点选即保存": "Select to save",
    "关闭安排窗口": "Close scheduling panel",
    "上一个月或上一年": "Previous period",
    "下一个月或下一年": "Next period",
    "选择周、月或具体日期": "Choose a week, month, or date",
    "保存安排": "Save schedule",
    "选择具体安排日期": "Choose a scheduled date",
    "今天": "Today",
    "明天": "Tomorrow",
    "结束循环": "End repeat",
    "重复频率": "Repeat",
    "不循环": "Never",
    "每周": "Weekly",
    "每两周": "Every two weeks",
    "每月": "Monthly",
    "每年": "Yearly",
    "自定义间隔": "Custom interval",
    "间隔": "Interval",
    "间隔数量": "Number of periods",
    "月份": "Month",
    "全年第一周": "First week of the year",
    "全年最后一周": "Last week of the year",
    "周次": "Week",
    "整月均可": "Any week",
    "第一周": "First week",
    "第二周": "Second week",
    "第三周": "Third week",
    "第四周": "Fourth week",
    "最后一周": "Last week",
    "完成后自动生成下一期，保留本次完成记录。": "Completing this task creates the next one and keeps this completion.",
    "请输入 1 至 99 的整数": "Enter a whole number from 1 to 99",
    "已暂停 · ": "Paused · ",
    "已暂停": "Paused",
    "结束循环，保留本次任务": "End repeat and keep this task",
    "选择重复频率": "Choose a repeat interval",
    "循环 · ": "Repeat · ",
    "恢复循环": "Resume repeat",
    "暂停循环": "Pause repeat",
    "本次": "Current",
    "下次": "Next",
    "安排任务循环": "Schedule a repeating task",
    "保存日期": "Save date",
    "保存周计划": "Save week plan",
    "保存月计划": "Save month plan",
    "请先结束循环，再清除计划。": "End the repeat before clearing its plan.",
    "计划与循环的时间单位不同，请在「循环」中修改规则。": "The selected period differs from the repeat rule. Change the rule in Repeat.",
    "循环尚未保存，请在日历选择时间并保存安排。": "Choose a period and save the repeat rule.",
    "循环计划按周或月安排。请先清除具体日期，或结束循环后再安排日期。": "Repeats use a week or month plan. Clear the date or end the repeat before scheduling a date.",
    "正在取消任务…": "Cancelling task…",
    "正在保存…": "Saving…",
    "找不到任务来源文件。": "The source note was not found.",
    "该任务来源不能写入，未修改。": "The source note is outside the writable scope.",
    "该来源不可写入，未修改。": "The source note is outside the writable scope.",
    "已清除 Plan，保留具体日期": "Plan cleared. Scheduled date kept.",
    "已清除 Schedule，保留 Plan": "Scheduled date cleared. Plan kept.",
    "本笔记没有可移动的标题。": "This note has no headings to move to.",
    "正在更新任务归类…": "Moving task…",
    "估时格式应为 15m、1h 或 1h30m。": "Enter a duration such as 15m, 1h, or 1h30m.",
    "正在保存预计时间…": "Saving estimate…",
    "任务行已变化，刷新页面后重试。": "The task has changed. Refresh and try again.",
    "任务行已变化，请刷新后重试。": "The task has changed. Refresh and try again.",
    "任务内容或位置已变化，请刷新后重试。": "The task has changed or moved. Refresh and try again.",
    "任务内容或位置已变化，刷新页面后重试。": "The task has changed or moved. Refresh and try again.",
    "这条任务的安排已变化，刷新页面后重试。": "This task's schedule has changed. Refresh and try again.",
    "无效的安排日期或周期。": "Invalid schedule date or plan period.",
    "已有具体日期不在所选周/月，请先调整 ⏳ 日期。": "The scheduled date is outside the chosen week or month. Update the ⏳ date first.",
    "不可修改示例内容": "Tasks in examples cannot be changed.",
    "示例或注释中的任务不能归类，未修改。": "Tasks in examples or comments cannot be moved.",
    "存在多个可用归类标题，未修改。": "Multiple matching headings found; task was not moved.",
    "任务身份已变化，未修改。": "The original task could not be identified.",
    "无法识别任务格式。": "Could not recognize the task format.",
    "清除": "Clear",
    "不设置": "None",
    "已移除预计时间。": "Estimate removed.",
    "自定义…": "Custom…",
    "自定义时长，回车或移出保存": "Enter a duration. Press Enter or leave the field to save.",
    "本周": "This week",
    "下周": "Next week",
    "两周后": "In two weeks",
    "本月": "This month",
    "下月": "Next month",
    "Someday": "Someday",
    "选择具体日期": "Choose a date",
    "选择一周": "Choose a week",
    "选择一个月": "Choose a month",
    "日期": "Date",
    "周": "Week",
    "月": "Month",
    "年": "Year",
    "个月": "months",
    "循环": "Repeat",
    "请选择一个有效的周、月或日期。": "Choose a valid week, month, or date.",
    "周／月计划": "Week or month plan",
    "具体日期": "Scheduled date",
    "快捷安排与任务操作　⌄": "Quick actions ⌄",
    "收起快捷操作　⌃": "Hide quick actions ⌃",

    // Calendar view
    "任务日历": "Task calendar",
    "日": "Day",
    "计划日": "Planned",
    "空": "Empty",
    "未归类": "Unplanned",
    "这里暂时没有待定日期的任务": "No unscheduled tasks in this period",
    "📆 安排": "📆 Schedule",
    "安排到某天、某周或某月": "Schedule for a day, week, or month",
    "上一天／周／月": "Previous day, week, or month",
    "下一天／周／月": "Next day, week, or month",
    "周一到周日，每天一列": "Monday through Sunday, one column per day",
    "月份，每周一到周日七列": "Month grid, Monday through Sunday",
    "所在周的待定周计划": "Unscheduled tasks planned for this week",
    "所在月的待定月计划": "Unscheduled tasks planned for this month",
    "周计划待安排": "Weekly plan (no date yet)",
    "月计划待安排": "Monthly plan (no date yet)",

    // New task modal
    "新建任务": "New task",
    "添加到": "Add to",
    "当前笔记": "Current note",
    "其他笔记": "Another note",
    "任务内容": "Task",
    "一步可完成的事": "One actionable step",
    "目标笔记": "Target note",
    "搜索笔记名或路径": "Search by note name or path",
    "放到哪里": "Placement",
    "Plan 快捷选项": "Plan shortcuts",
    "当前 Plan 周期": "Selected plan period",
    "更多周期　›": "More periods ›",
    "收起周期　⌃": "Fewer periods ⌃",
    "选择具体周": "Choose a specific week",
    "选择具体月": "Choose a specific month",
    "Schedule 快捷选项": "Schedule shortcuts",
    "Schedule 选择其他日期": "Choose another scheduled date",
    "清除安排日期": "Clear scheduled date",
    "选择其他日期": "Choose another date",
    "选择 Schedule 日期": "Choose scheduled date",
    "上个月": "Previous month",
    "下个月": "Next month",
    "清除 Schedule 日期": "Clear scheduled date",
    "选择今天": "Select today",
    "Due · 截止": "Due",
    "Due 截止日期": "Due date",
    "清除截止日期": "Clear due date",
    "预计时间（可选）": "Time estimate (optional)",
    "选择预计时间": "Choose time estimate",
    "笔记末尾": "End of note",
    "没有匹配的笔记": "No matching notes",
    "取消": "Cancel",
    "创建": "Create",
    "请填写任务内容。": "Enter a task description.",
    "请选择目标笔记。": "Choose a target note.",
    "请输入单行任务": "Enter a single-line task description.",
    "日期无效": "Invalid date.",
    "具体日期与所选周期不符，请调整或清除周期。": "The scheduled date does not match the selected plan period. Adjust or clear the plan.",
    "截止日期无效": "Invalid due date.",
    "标题已变化，请重新选择。": "The heading has changed. Choose a placement again.",
    "请先闭合笔记属性、注释或代码块。": "Close the open frontmatter, comment, or code fence first.",

    // Settings
    "功能选择": "Features",
    "循环计划": "Recurring plans",
    "显示循环面板，勾选完成后自动生成下一期。关闭期间的完成记录不会补生成。": "Show the repeat tab and create the next occurrence when completed. Completions while disabled are not backfilled.",
    "任务归类": "Move to heading",
    "在安排页面移动任务到同一笔记的其他标题下。": "Allow moving tasks under another heading in the same note from the scheduling panel.",
    "时间功能": "Time features",
    "关闭后隐藏全部估时、实际用时和计时器入口。已有记录和子选项会保留。": "Hide all estimate, actual time, and timer controls. Existing records and sub-options are preserved.",
    "预估用时": "Time estimates",
    "在新建、安排和统计中显示预估时间。": "Show time estimates in New task, Schedule, and summaries.",
    "手动记录用时": "Manual time logging",
    "通过命令为任务补记实际用时。": "Enable the command to log actual time manually on a task.",
    "内置计时器": "Built-in timer",
    "提供开始和停止计时的命令。": "Enable commands and status bar controls to start and stop a task timer.",
    "任务范围": "Task scope",
    "包含目录（可选）": "Included folders (optional)",
    "仅扫描指定目录中的任务（每行一个路径）。留空则扫描整个库。": "Restrict calendar and bulk task scans to specific folders (one path per line). Leave empty to scan the entire vault.",
    "排除目录（可选）": "Excluded folders (optional)",
    "在任务日历和扫描中跳过这些目录（每行一个路径）。模板目录始终排除。": "Skip these folders in the task calendar (one path per line). Template folders are always excluded.",
    "日历与计时": "Calendar & tracking",
    "默认日历视图": "Default calendar view",
    "打开任务日历时的默认时间范围。": "Initial period shown when opening the task calendar.",
    "日视图": "Day",
    "周视图": "Week",
    "月视图": "Month",
    "生成任务 ID 长度": "Generated task ID length",
    "为估时任务生成的 ID 长度（3 到 8 位）。": "Length (3 to 8 characters) of IDs created for estimated tasks.",
    "在状态栏显示进行中的计时器": "Show active timer in status bar",
    "计时期间在 Obsidian 状态栏显示已用时间。": "Display elapsed time in the Obsidian status bar while timing a task.",

    // Summary renderer
    "任务统计": "Task summary",
    "完成进度": "Progress",
    "暂无任务": "No tasks",
    "预估用时（汇总）": "Estimated",
    "实际用时": "Actual time",
    "未记录": "Not logged",
    "全部任务已估时": "All tasks estimated",
    "预估": "Estimated",
    "实际": "Actual",
    "当前范围内没有任务。": "No tasks found in this scope.",

    // Main commands, prompts, notices
    "任务续期失败，请检查原任务。": "Could not create the next recurring task. Check the original task.",
    "无法保存新的计时器路径。": "Could not save the new timer path.",
    "打开任务日历": "Open task calendar",
    "快速安排列表": "Quick schedule list",
    "规划或安排当前任务": "Plan or schedule current task",
    "撤销上一次任务安排": "Undo last task schedule change",
    "设置当前任务预估用时": "Set time estimate on current task",
    "记录当前任务实际用时": "Log actual time on current task",
    "开始或停止当前任务计时": "Start or stop timer on current task",
    "手动补记后清除待处理计时": "Clear pending timer after manual recovery",
    "为当前笔记估时任务补齐 ID": "Ensure task IDs for estimated tasks in current note",
    "将已完成和已取消任务移到底部": "Move completed and cancelled tasks to bottom",
    "查看当前笔记任务统计": "Show note task summary",
    "选择日期或计划周期": "Choose a date or plan period",
    "保存": "Save",
    "应用": "Apply",
    "添加用时": "Add time",
    "清除待处理计时": "Clear pending timer",
    "例如 30m、1h30m（留空可清除）": "e.g. 30m, 1h30m (empty to clear)",
    "要累加的时长，例如 25m 或 1h15m": "Duration to add, e.g. 25m or 1h15m",
    "请输入正数时长，例如 25m 或 1h15m。": "Enter a positive duration such as 25m or 1h15m.",
    "笔记内容已变化，请重新运行命令。": "Note changed. Reopen this command.",
    "手动记录后输入 CLEAR 以清除": "Type CLEAR after recording the time manually",
    "待处理计时未清除。": "Pending timer was not cleared.",
    "当前笔记所有估时任务都已有 ID。": "All estimated tasks in this note already have IDs.",
    "任务顺序已经整齐。": "Task order is already clean.",
    "请先停止计时并处理待保存记录，再关闭计时器。": "Stop the active timer and resolve any pending time before disabling it.",
    "笔记已移动、删除或不在可写范围。": "The note was moved, deleted, or is outside the writable scope.",
    "找不到来源笔记": "Source note not found.",
    "请检查任务来源和目录设置。": "Check the task source and folder settings.",
    "任务已变化或已结束。": "The task has changed or is already closed.",
    "安排：今天": "Schedule: Today",
    "安排：明天": "Schedule: Tomorrow",
    "计划：本周": "Plan: This week",
    "计划：下周": "Plan: Next week",
    "计划：本月": "Plan: This month",
    "计划：下月": "Plan: Next month",
    "计划：以后": "Plan: Someday",
    "清除具体日期": "Clear scheduled date",
    "移除 ⏳": "Remove ⏳",
    "清除计划周期": "Clear plan period",
    "移除 🗓️": "Remove 🗓️",
    "没有可撤销的最近安排修改。": "No recent schedule change to undo.",
    "任务所在笔记已不存在。": "Task note no longer exists.",
    "任务行在安排后已变化，无法安全撤销。": "Task line has changed since scheduling; cannot undo safely.",
    "已恢复上一次任务安排。": "Restored previous task schedule.",
    "请打开 Markdown 笔记并将光标放在任务行上以开始计时。": "Open a Markdown note and place the cursor on a task to start a timer.",
    "请将光标放在 Markdown 任务行上以开始计时。": "Place the cursor on a Markdown task line to start a timer.",
    "多条任务有相同描述，请先添加唯一任务 ID。": "Multiple tasks share this description. Add a unique task ID first.",
    "计时器仅在内存中运行，请检查插件存储。": "Timer running in memory only. Check plugin storage.",
    "任务 ID 重复。": "Duplicate task ID.",
    "找不到任务。": "Task not found.",
    "任务缺失或存在歧义。": "Task missing or ambiguous.",
    "停止计时期间任务已变化。": "Task changed while stopping.",
    "任务已变化，重试前请先核对实际用时。": "Task changed. Check actual time before retrying.",
    "用时已记录，但未能清除已保存的计时器，请检查插件存储。": "Time logged. Could not clear the saved timer. Check plugin storage.",
    "待保存 · ": "Pending · ",
    "任务": "Task",
    "笔记": "note",
};

const ORDINAL_EN = {
    "第一周": "first week",
    "第二周": "second week",
    "第三周": "third week",
    "第四周": "fourth week",
    "最后一周": "last week",
};

function pickerLanguage() {
    const language = getLanguage?.() || globalThis.document?.documentElement?.lang || globalThis.navigator?.language || "en";
    const zh = /^zh(?:[-_]|$)/iu.test(language);
    const locale = zh ? "zh-CN" : "en";
    const t = label => (zh ? label : ENGLISH[label] ?? label);
    const monthName = month =>
        new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, month - 1, 1)));

    const formatRepeatCaption = spec => {
        if (!spec) return "";
        if (zh) {
            return "每"
                + (spec.count > 1 ? " " + spec.count + (spec.unit === "月" ? " 个" : " ") : "")
                + spec.unit
                + (spec.month ? " " + spec.month + " 月" : "")
                + (spec.ordinal ? "的" + spec.ordinal : "");
        }
        const n = spec.count;
        const unitEn = spec.unit === "周" ? (n === 1 ? "week" : "weeks")
            : spec.unit === "月" ? (n === 1 ? "month" : "months")
                : (n === 1 ? "year" : "years");
        const base = n === 1
            ? (spec.unit === "周" ? "Weekly" : spec.unit === "月" ? "Monthly" : "Yearly")
            : `Every ${n} ${unitEn}`;
        if (spec.unit === "年" && !spec.month && spec.ordinal) {
            return `${base} · ${ORDINAL_EN[spec.ordinal] || spec.ordinal}`;
        }
        const parts = [base];
        if (spec.month) parts.push(monthName(spec.month));
        if (spec.ordinal) parts.push(ORDINAL_EN[spec.ordinal] || spec.ordinal);
        return parts.join(" · ");
    };

    const translateError = message => {
        const text = String(message ?? "");
        if (zh) return text;
        if (ENGLISH[text]) return ENGLISH[text];
        const headingMissing = text.match(/^本笔记没有 (.+) 标题，未修改。请先建立标题。$/u);
        if (headingMissing) {
            return `Heading "${headingMissing[1]}" was not found in this note. Create it first.`;
        }
        return text;
    };

    return { zh, locale, t, monthName, formatRepeatCaption, translateError };
}

module.exports = { pickerLanguage };
