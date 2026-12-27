"use strict";

const { isoWeek, isValidDateKey } = require("./time");
const { setActualDuration, setPlan, validPlanPeriod } = require("./tasks");

// Tasks owns 🔁. Only reconcile fields copied onto a newly inserted sibling.
// Never create an occurrence here or rewrite an existing future task.
function nativeRows(tasks) {
    return tasks.filter(row => row.recurrence && (row.plan || row.actualSeconds));
}

function identity(row) {
    return JSON.stringify([row.indent, row.description, row.recurrence, row.plan,
        row.estimate, row.actualSeconds, row.monthlyPlan]);
}

function reconcileNative(before, after) {
    const edits = new Map();
    if (!before?.length || after.length <= before.length) return edits;
    const previous = new Set(before.map(row=>row.rawLine));
    const newRows = after.filter(row=>!previous.has(row.rawLine));
    const prior = new Map();
    for (const row of before) {
        if (row.statusSymbol !== " ") continue;
        const key = identity(row);
        prior.set(key, prior.has(key) ? null : row);
    }
    for (const done of newRows) {
        if (!done.completed) continue;
        const old = prior.get(identity(done));
        if (!old || old.id !== done.id || old.scheduled !== done.scheduled || old.due !== done.due) continue;
        const matches = newRows.filter(row=>row.statusSymbol === " " &&
            Math.abs(row.lineIndex-done.lineIndex) === 1 && identity(row) === identity(done));
        if (matches.length !== 1) continue;
        const next = matches[0];
        const dateKey = ["scheduled","due","start"].find(k=>isValidDateKey(old[k]) &&
            isValidDateKey(next[k]) && next[k] > old[k]);
        if (!dateKey) continue;
        let line = next.rawLine;
        if (old.actualSeconds) line = setActualDuration(line,0);
        if (validPlanPeriod(old.plan || "")) {
            const period = date=>old.plan.includes("W") ? isoWeek(date).value : date.slice(0,7);
            if (period(old[dateKey]) === old.plan) line = setPlan(line,period(next[dateKey]));
        }
        if (line !== next.rawLine) edits.set(next.lineIndex,{line,original:next.rawLine,done});
    }
    return edits;
}

function applyNative(text, edits) {
    if (!edits.size) return text;
    const lines = text.split(/\r?\n/u);
    for (const [index,{line,original,done}] of edits) {
        if (lines[index] === original && lines[done.lineIndex] === done.rawLine) lines[index] = line;
    }
    return lines.join(text.includes("\r\n")?"\r\n":"\n");
}

module.exports = {nativeRows, reconcileNative, applyNative};
