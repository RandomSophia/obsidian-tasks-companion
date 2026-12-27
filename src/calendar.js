"use strict";

const { DAY_MS, isValidDateKey, addDays, startOfIsoWeek, endOfIsoWeek } = require("./time");

function startOfMonth(value) {
    const key = String(value ?? "").slice(0, 10);
    if (!isValidDateKey(key)) return "";
    return `${key.slice(0, 7)}-01`;
}

function shiftCalendarMonth(value, amount) {
    const key = String(value ?? "").slice(0, 10);
    if (!isValidDateKey(key) || !Number.isInteger(amount)) return "";
    const date = new Date(`${key.slice(0, 7)}-01T12:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + amount);
    return date.toISOString().slice(0, 10);
}

function calendarDateKeys(mode, anchor) {
    const key = String(anchor ?? "").slice(0, 10);
    if (!isValidDateKey(key)) return [];
    if (mode === "day") return [key];
    if (mode === "week") {
        const start = startOfIsoWeek(key);
        return Array.from({ length: 7 }, (_, index) => addDays(start, index));
    }
    if (mode !== "month") return [];
    const first = startOfMonth(key);
    const lastDate = new Date(`${key.slice(0, 7)}-01T12:00:00Z`);
    lastDate.setUTCMonth(lastDate.getUTCMonth() + 1, 0);
    const last = lastDate.toISOString().slice(0, 10);
    const start = addDays(first, -((new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7));
    const days = Math.round((Date.parse(`${last}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / DAY_MS) + 1;
    const count = Math.ceil(days / 7) * 7;
    return Array.from({ length: count }, (_, index) => addDays(start, index));
}

function planMatchesCalendarPeriod(plan, mode, anchor) {
    const value = String(plan ?? "");
    if (mode === "week") {
        const match = value.match(/^(\d{4})-W(\d{2})$/u);
        if (!match) return false;
        const monday = startOfIsoWeek(`${match[1]}-01-04`);
        const planStart = addDays(monday, (Number(match[2]) - 1) * 7);
        return planStart === startOfIsoWeek(anchor);
    }
    if (mode === "month") return /^\d{4}-\d{2}$/u.test(value) && value === String(anchor).slice(0, 7);
    return false;
}

function calendarTaskGroups(rows, { mode = "week", anchor } = {}) {
    const dateKeys = calendarDateKeys(mode, anchor);
    const dates = new Set(dateKeys);
    const byDate = new Map(dateKeys.map(key => [key, []]));
    const pending = [];
    const pendingWeek = [];
    const pendingMonth = [];

    for (const row of rows ?? []) {
        if (row.cancelled) continue;
        const scheduled = String(row.scheduled ?? "");
        const plan = String(row.plan ?? "");
        if (isValidDateKey(scheduled) && dates.has(scheduled)) {
            byDate.get(scheduled).push({ ...row, calendarKind: "scheduled" });
            continue;
        }
        if (!row.completed && !scheduled && isValidDateKey(plan) && dates.has(plan)) {
            byDate.get(plan).push({ ...row, calendarKind: "planned-day" });
            continue;
        }
        if (row.completed || scheduled) continue;
        if (mode === "day") {
            if (/^\d{4}-W\d{2}$/u.test(plan) && planMatchesCalendarPeriod(plan, "week", anchor)) {
                pendingWeek.push(row);
            } else if (/^\d{4}-\d{2}$/u.test(plan) && plan === String(anchor).slice(0, 7)) {
                pendingMonth.push(row);
            }
        } else if ((mode === "week" || mode === "month") && planMatchesCalendarPeriod(plan, mode, anchor)) {
            pending.push(row);
        }
    }

    for (const tasks of byDate.values()) {
        tasks.sort(
            (a, b) =>
                Number(Boolean(a.completed)) - Number(Boolean(b.completed)) ||
                String(a.description ?? "").localeCompare(String(b.description ?? ""))
        );
    }
    const sortRows = values =>
        values.sort((a, b) => String(a.description ?? "").localeCompare(String(b.description ?? "")));
    return {
        dateKeys,
        byDate,
        pending: sortRows(pending),
        pendingWeek: sortRows(pendingWeek),
        pendingMonth: sortRows(pendingMonth),
    };
}

module.exports = {
    calendarDateKeys,
    calendarTaskGroups,
    endOfIsoWeek,
    shiftCalendarDate: addDays,
    shiftCalendarMonth,
    startOfIsoWeek,
    startOfMonth,
};
