"use strict";

const DAY_MS = 86_400_000;

function pad(number, length = 2) {
    return String(number).padStart(length, "0");
}

function isValidDateKey(value) {
    const text = String(value ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(text)) return false;
    const date = new Date(`${text}T12:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

function assertDateKey(value) {
    if (!isValidDateKey(value)) {
        throw new Error(`Invalid date: ${value}. Expected YYYY-MM-DD.`);
    }
}

function localToday(now = new Date()) {
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function addDays(dateKey, days) {
    assertDateKey(dateKey);
    const date = new Date(`${dateKey}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + Number(days));
    return date.toISOString().slice(0, 10);
}

function addMonths(dateKey, months) {
    assertDateKey(dateKey);
    const [year, month, day] = dateKey.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1 + Number(months), 1, 12));
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0, 12)).getUTCDate();
    date.setUTCDate(Math.min(day, lastDay));
    return date.toISOString().slice(0, 10);
}

function dayOfWeekMondayFirst(dateKey) {
    assertDateKey(dateKey);
    return (new Date(`${dateKey}T12:00:00Z`).getUTCDay() + 6) % 7;
}

function startOfIsoWeek(dateKey) {
    return addDays(dateKey, -dayOfWeekMondayFirst(dateKey));
}

function endOfIsoWeek(dateKey) {
    return addDays(startOfIsoWeek(dateKey), 6);
}

function isoWeek(dateKey) {
    assertDateKey(dateKey);
    const date = new Date(`${dateKey}T00:00:00Z`);
    const day = (date.getUTCDay() + 6) % 7;
    date.setUTCDate(date.getUTCDate() + 3 - day);
    const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
    const firstDay = (firstThursday.getUTCDay() + 6) % 7;
    firstThursday.setUTCDate(firstThursday.getUTCDate() + 3 - firstDay);
    const week = 1 + Math.round((date.getTime() - firstThursday.getTime()) / (7 * DAY_MS));
    return {
        year: date.getUTCFullYear(),
        week,
        value: `${date.getUTCFullYear()}-W${pad(week)}`,
    };
}

function shiftIsoWeek(dateKey, weeks) {
    return isoWeek(addDays(dateKey, Number(weeks) * 7)).value;
}

function isoMonth(dateKey) {
    assertDateKey(dateKey);
    return dateKey.slice(0, 7);
}

function formatDuration(seconds, options = {}) {
    const totalSeconds = Math.max(0, Math.round(Number(seconds) || 0));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    if (options.compact) {
        if (hours > 0 && minutes > 0) return `${hours}h${pad(minutes)}m`;
        if (hours > 0) return `${hours}h`;
        return `${minutes}m`;
    }

    if (hours > 0 && minutes > 0) return `${hours}h ${pad(minutes)}m`;
    if (hours > 0) return `${hours}h`;
    return `${minutes}m`;
}

function parseDuration(value) {
    if (typeof value === "number" && Number.isFinite(value)) {
        return Math.max(0, Math.round(value));
    }
    const text = String(value ?? "").trim().toLowerCase();
    if (!text) return null;
    if (/^\d+$/u.test(text)) return Number(text) * 60;
    const match = text.match(/^(\d+(?:\.\d+)?)h(?:\s*(\d+)m)?$|^(\d+)m$/u);
    if (!match) return null;
    if (match[3] !== undefined) return Number(match[3]) * 60;
    return Math.round(Number(match[1]) * 3600 + Number(match[2] ?? 0) * 60);
}

module.exports = {
    DAY_MS,
    pad,
    isValidDateKey,
    localToday,
    addDays,
    addMonths,
    startOfIsoWeek,
    endOfIsoWeek,
    isoWeek,
    shiftIsoWeek,
    isoMonth,
    formatDuration,
    parseDuration,
};
