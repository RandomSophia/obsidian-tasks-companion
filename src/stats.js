"use strict";

const { parseTaskLine, excludedTaskLines } = require("./tasks");

function scanNoteTasks(source, path = "") {
    const rows = [];
    const lines = String(source ?? "").split(/\r?\n/u);
    const excluded = excludedTaskLines(lines);
    let heading = "";
    for (let index = 0; index < lines.length; index++) {
        if (excluded[index]) continue;
        const line = lines[index];
        const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*$/u);
        if (headingMatch) {
            heading = headingMatch[2].trim();
            continue;
        }
        const parsed = parseTaskLine(line);
        if (!parsed.isTask) continue;
        rows.push({
            ...parsed,
            path,
            heading,
            lineIndex: index,
            lineNumber: index + 1,
        });
    }
    return rows;
}

function summarizeNoteTasks(tasks) {
    const countable = tasks.filter(task => !task.cancelled);
    const completed = countable.filter(task => task.completed).length;
    const open = countable.filter(task => !task.completed).length;
    const cancelled = tasks.filter(task => task.cancelled).length;

    const estimated = countable.filter(task => typeof task.estimateSeconds === "number" && task.estimateSeconds > 0);
    const estimateSeconds = estimated.reduce((sum, task) => sum + task.estimateSeconds, 0);

    const tracked = countable.filter(task => typeof task.actualSeconds === "number" && task.actualSeconds >= 0);
    const actualSeconds = tracked.reduce((sum, task) => sum + task.actualSeconds, 0);

    const trackedOpen = tracked.filter(task => !task.completed).length;
    const completionRatio = countable.length ? completed / countable.length : 0;

    return {
        total: countable.length,
        completed,
        open,
        cancelled,
        estimatedCount: estimated.length,
        unestimatedCount: countable.length - estimated.length,
        estimateSeconds,
        trackedCount: tracked.length,
        trackedOpen,
        actualSeconds,
        completionRatio,
        tasks: countable,
    };
}

module.exports = { scanNoteTasks, summarizeNoteTasks };
