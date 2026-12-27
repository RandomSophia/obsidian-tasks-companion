"use strict";

const { formatDuration, isoMonth, addDays, addMonths, startOfIsoWeek, shiftIsoWeek, isoWeek, isValidDateKey, parseDuration } = require("./time");

function randomTaskBytes(length = 8) {
    const bytes = new Uint8Array(length);
    if (globalThis.crypto?.getRandomValues) {
        globalThis.crypto.getRandomValues(bytes);
        return bytes;
    }
    for (let index = 0; index < length; index += 1) {
        bytes[index] = Math.floor(Math.random() * 256);
    }
    return bytes;
}

const FIELD_DEFINITIONS = [
    { key: "plan", symbols: ["🗓️", "🗓"] },
    { key: "monthlyPlan", symbols: ["🔂"] },
    { key: "estimate", symbols: ["⏱️", "⏱"] },
    { key: "id", symbols: ["🆔"] },
    { key: "dependsOn", symbols: ["⛔"] },
    { key: "scheduled", symbols: ["⏳"] },
    { key: "due", symbols: ["📅"] },
    { key: "start", symbols: ["🛫"] },
    { key: "created", symbols: ["➕"] },
    { key: "completion", symbols: ["✅"] },
    { key: "cancelled", symbols: ["❌"] },
    { key: "recurrence", symbols: ["🔁"] },
    { key: "priorityHighest", symbols: ["🔺"] },
    { key: "priorityHigh", symbols: ["⏫"] },
    { key: "priorityMedium", symbols: ["🔼"] },
    { key: "priorityLow", symbols: ["🔽"] },
];

const FIELD_BY_KEY = new Map(FIELD_DEFINITIONS.map(definition => [definition.key, definition]));
const DATE_FIELDS = new Set(["scheduled", "due", "start", "created", "completion", "cancelled"]);
const PLAN_PATTERN = /^\s+((?:\d{4}-\d{2}-\d{2})|(?:\d{4}-W\d{2})|(?:\d{4}-\d{2})|someday)\b/u;
const ESTIMATE_PATTERN = /^\s+(\d+(?:\.\d+)?h(?:\d+m)?|\d+m)\b/u;
const ID_PATTERN = /^\s+([A-Za-z0-9_-]+)\b/u;
const DEPENDENCY_PATTERN = /^\s+([A-Za-z0-9_-]+(?:\s*,\s*[A-Za-z0-9_-]+)*)/u;
const DATE_PATTERN = /^\s+(\d{4}-\d{2}-\d{2})\b/u;

const COMPANION_PLAN_FIELDS = ["plan", "estimate", "monthlyPlan"];
const TASKS_NATIVE_FIELDS = [
    "id", "dependsOn", "scheduled", "due", "start", "created", "completion", "cancelled",
    "recurrence", "priorityHighest", "priorityHigh", "priorityMedium", "priorityLow",
];
const TASK_ID_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

function isEligibleTaskFile(filePath, { includeFolders = [], excludeFolders = [] } = {}) {
    const normalized = String(filePath ?? "").replace(/\\/gu, "/").replace(/^\/+/u, "");
    if (!normalized.endsWith(".md")) return false;
    const parts = normalized.split("/");
    if (parts.some(part => !part || part.startsWith("."))) return false;
    if (parts.slice(0, -1).some(part => /^(?:template|templates)$/iu.test(part))) return false;
    const clean = list => (Array.isArray(list) ? list : [])
        .map(f => String(f || "").trim().replace(/^\/+|\/+$/gu, ""))
        .filter(Boolean);
    const excluded = clean(excludeFolders);
    if (excluded.some(folder => normalized === folder || normalized.startsWith(folder + "/"))) return false;
    const included = clean(includeFolders);
    if (included.length > 0) {
        return included.some(folder => normalized.startsWith(folder + "/"));
    }
    return true;
}

function findSymbol(line, key) {
    const definition = FIELD_BY_KEY.get(key);
    if (!definition) throw new Error(`Unknown task field: ${key}`);
    let found = null;
    for (const symbol of definition.symbols) {
        const index = line.indexOf(symbol);
        if (index === -1) continue;
        if (!found || index < found.start) {
            found = { start: index, end: index + symbol.length, symbol };
        }
    }
    return found;
}

function nextKnownSymbolIndex(line, fromIndex) {
    let next = -1;
    for (const definition of FIELD_DEFINITIONS) {
        for (const symbol of definition.symbols) {
            const index = line.indexOf(symbol, fromIndex);
            if (index !== -1 && (next === -1 || index < next)) next = index;
        }
    }
    return next;
}

function findFieldSpan(line, key) {
    const symbol = findSymbol(line, key);
    if (!symbol) return null;
    const afterSymbol = symbol.end;
    const remainder = line.slice(afterSymbol);

    if (["priorityHighest", "priorityHigh", "priorityMedium", "priorityLow"].includes(key)) {
        return { start: symbol.start, end: symbol.end };
    }
    if (key === "recurrence") {
        const next = nextKnownSymbolIndex(line, afterSymbol);
        let end = next === -1 ? line.length : next;
        while (end > afterSymbol && /\s/u.test(line[end - 1])) end -= 1;
        return { start: symbol.start, end };
    }

    if (key === "monthlyPlan") {
        const match = remainder.match(PLAN_RULE_FIELD);
        return match ? { start: symbol.start, end: afterSymbol + match[0].length } : null;
    }
    let match = null;
    if (key === "plan") match = remainder.match(PLAN_PATTERN);
    if (key === "estimate") match = remainder.match(ESTIMATE_PATTERN);
    if (key === "id") match = remainder.match(ID_PATTERN);
    if (key === "dependsOn") {
        const next = nextKnownSymbolIndex(line, afterSymbol);
        const value = next === -1 ? remainder : remainder.slice(0, next - afterSymbol);
        match = value.match(DEPENDENCY_PATTERN);
    }
    if (DATE_FIELDS.has(key)) match = remainder.match(DATE_PATTERN);
    if (!match) return null;
    return { start: symbol.start, end: afterSymbol + match[0].length };
}

function allKnownFieldSpans(line) {
    return FIELD_DEFINITIONS
        .map(definition => findFieldSpan(line, definition.key))
        .filter(Boolean)
        .sort((left, right) => left.start - right.start || right.end - left.end);
}

// Bracketed duration directly after Estimate (e.g. "⏱️ 1h [45m]") or standalone "[actual:45m]".
function actualDurationSpan(line) {
    const estimate = findFieldSpan(line, "estimate");
    if (estimate) {
        const match = line.slice(estimate.end).match(/^\s+\[(\d+(?:\.\d+)?h(?:\d+m)?|\d+m)\](?![\[(])/u);
        if (match) return { start: estimate.end, end: estimate.end + match[0].length, value: match[1] };
    }
    const standalone = line.match(/(?:^|\s)\[actual:(\d+(?:\.\d+)?h(?:\d+m)?|\d+m)\](?![\[(])/iu);
    if (standalone) {
        return { start: standalone.index, end: standalone.index + standalone[0].length, value: standalone[1], explicit: true };
    }
    return null;
}

function removeSpans(text, spans) {
    let result = text;
    for (const span of [...spans].sort((left, right) => right.start - left.start)) {
        result = `${result.slice(0, span.start)} ${result.slice(span.end)}`;
    }
    return result.replace(/\s+/gu, " ").trim();
}

function extractFieldValue(line, key) {
    const span = findFieldSpan(line, key);
    if (!span) return null;
    const symbol = findSymbol(line, key);
    return line.slice(symbol.end, span.end).trim();
}

function normalizePlanFieldsBeforeTasksFields(line) {
    const task = String(line ?? "").match(/^(\s*[-*+]\s+\[[^\]]\]\s+)(.*)$/u);
    if (!task) return String(line ?? "");
    const [, prefix, description] = task;
    const movable = COMPANION_PLAN_FIELDS.flatMap((key, order) => {
        const span = findFieldSpan(description, key);
        return span ? [{ ...span, order, token: description.slice(span.start, span.end).trim() }] : [];
    });
    const actual = actualDurationSpan(description);
    if (actual) movable.push({ ...actual, order: 1.5, token: description.slice(actual.start, actual.end).trim() });
    if (!movable.length) return line;
    movable.sort((left, right) => left.order - right.order);

    const nativeSpans = TASKS_NATIVE_FIELDS.map(key => findFieldSpan(description, key)).filter(Boolean);
    if (!nativeSpans.length) return line;
    const firstNative = Math.min(...nativeSpans.map(span => span.start));
    const alreadyBeforeNative =
        movable.every(field => field.end <= firstNative) &&
        movable.every((field, index) => index === 0 || movable[index - 1].start < field.start);
    if (alreadyBeforeNative) return line;

    const removals = movable
        .map(({ start, end }) => {
            let from = start;
            let to = end;
            if (from > 0 && /[ \t]/u.test(description[from - 1])) from -= 1;
            else if (to < description.length && /[ \t]/u.test(description[to])) to += 1;
            return { start: from, end: to };
        })
        .sort((left, right) => right.start - left.start);
    let cleaned = description;
    for (const span of removals) cleaned = cleaned.slice(0, span.start) + cleaned.slice(span.end);
    const removedBeforeNative = removals
        .filter(span => span.end <= firstNative)
        .reduce((total, span) => total + span.end - span.start, 0);
    const insertion = firstNative - removedBeforeNative;
    const before = cleaned.slice(0, insertion).replace(/[ \t]+$/u, "");
    const after = cleaned.slice(insertion).replace(/^[ \t]+/u, "");
    const fields = movable.map(field => field.token).join(" ");
    return `${prefix}${before}${before ? " " : ""}${fields}${after ? " " : ""}${after}`;
}

function parseTaskLine(line) {
    const rawLine = String(line ?? "");
    const match = rawLine.match(/^(\s*)([-*+])\s+\[([^\]])\]\s+(.*)$/u);
    if (!match) return { isTask: false, rawLine };

    const [, indent, marker, statusSymbol, rawDescription] = match;
    const blockMatch = rawDescription.match(/\s+\^[A-Za-z0-9-]+\s*$/u);
    const body = blockMatch ? rawDescription.slice(0, blockMatch.index) : rawDescription;
    const spans = allKnownFieldSpans(body);
    const actualSpan = actualDurationSpan(body);
    if (actualSpan) spans.push(actualSpan);
    const description = removeSpans(body, spans);
    const estimateText = extractFieldValue(body, "estimate");
    const planText = extractFieldValue(body, "plan");

    return {
        isTask: true,
        rawLine,
        indent,
        marker,
        statusSymbol,
        completed: statusSymbol.toLowerCase() === "x",
        cancelled: statusSymbol === "-",
        description,
        rawDescription,
        plan: planText,
        monthlyPlan: extractFieldValue(body, "monthlyPlan"),
        estimate: estimateText,
        estimateSeconds: estimateText ? parseDuration(estimateText) : null,
        actualDisplay: actualSpan?.value ?? null,
        actualSeconds: actualSpan?.value ? parseDuration(actualSpan.value) : null,
        id: extractFieldValue(body, "id"),
        dependsOn: extractFieldValue(body, "dependsOn"),
        scheduled: extractFieldValue(body, "scheduled"),
        due: extractFieldValue(body, "due"),
        start: extractFieldValue(body, "start"),
        created: extractFieldValue(body, "created"),
        completion: extractFieldValue(body, "completion"),
        cancelledDate: extractFieldValue(body, "cancelled"),
        recurrence: extractFieldValue(body, "recurrence"),
        priority:
            ["priorityHighest", "priorityHigh", "priorityMedium", "priorityLow"].find(key =>
                findFieldSpan(body, key)
            ) ?? null,
    };
}

function replaceField(line, key, marker) {
    const span = findFieldSpan(line, key);
    if (!span) {
        const block = line.match(/\s+\^[a-zA-Z0-9-]+$/u);
        if (block) return line.slice(0, block.index) + " " + marker + block[0];
        return `${line.replace(/\s+$/u, "")} ${marker}`;
    }
    const prefix = line.slice(0, span.start).replace(/\s+$/u, "");
    const suffix = line.slice(span.end).replace(/^\s+/u, "");
    return suffix ? `${prefix} ${marker} ${suffix}` : `${prefix} ${marker}`;
}

function removeField(line, key) {
    const span = findFieldSpan(line, key);
    if (!span) return line;
    const start = span.start > 0 && /\s/u.test(line[span.start - 1]) ? span.start - 1 : span.start;
    const suffix = line.slice(span.end).replace(/^\s+/u, "");
    if (suffix) return `${line.slice(0, start)} ${suffix}`;
    return line.slice(0, start).replace(/\s+$/u, "");
}

function setPlan(line, value) {
    if (!value) return normalizePlanFieldsBeforeTasksFields(removeField(line, "plan"));
    return normalizePlanFieldsBeforeTasksFields(replaceField(line, "plan", `🗓️ ${value}`));
}

function setScheduled(line, value) {
    if (!value) return normalizePlanFieldsBeforeTasksFields(removeField(line, "scheduled"));
    return normalizePlanFieldsBeforeTasksFields(replaceField(line, "scheduled", `⏳ ${value}`));
}

function setEstimate(line, estimate) {
    if (!estimate) {
        const seconds = parseTaskLine(line).actualSeconds;
        const cleared = removeEstimate(line);
        return seconds ? setActualDuration(cleared, seconds) : cleared;
    }
    const seconds = parseDuration(estimate);
    if (seconds === null || seconds <= 0) throw new Error("Invalid estimate duration (e.g. 30m, 1h30m).");
    const formatted = formatDuration(seconds, { compact: true });
    return normalizePlanFieldsBeforeTasksFields(replaceField(line, "estimate", `⏱️ ${formatted}`));
}

function removeEstimate(line) {
    const actual = actualDurationSpan(line);
    const cleaned = actual && !actual.explicit ? line.slice(0, actual.start) + line.slice(actual.end) : line;
    return normalizePlanFieldsBeforeTasksFields(removeField(cleaned, "estimate"));
}

function setActualDuration(line, seconds) {
    const parsed = parseTaskLine(line);
    if (!parsed.isTask) return line;
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    const actual = actualDurationSpan(line);
    const cleaned = actual ? line.slice(0, actual.start) + line.slice(actual.end) : line;
    if (total === 0) return normalizePlanFieldsBeforeTasksFields(cleaned.replace(/\s+$/u, ""));
    const formatted = formatDuration(total, { compact: true });
    const estimate = findFieldSpan(cleaned, "estimate");
    if (estimate) {
        return normalizePlanFieldsBeforeTasksFields(
            cleaned.slice(0, estimate.end) + ` [${formatted}]` + cleaned.slice(estimate.end)
        );
    }
    const block = cleaned.match(/\s+\^[a-zA-Z0-9-]+$/u);
    const token = `[actual:${formatted}]`;
    const withActual = block
        ? cleaned.slice(0, block.index) + " " + token + block[0]
        : `${cleaned.replace(/\s+$/u, "")} ${token}`;
    return normalizePlanFieldsBeforeTasksFields(withActual);
}

function addActualDuration(line, addedSeconds) {
    const parsed = parseTaskLine(line);
    if (!parsed.isTask) return line;
    const current = parsed.actualSeconds ?? 0;
    return setActualDuration(line, current + Math.max(0, Math.round(Number(addedSeconds) || 0)));
}

function setTaskId(line, id) {
    return normalizePlanFieldsBeforeTasksFields(replaceField(line, "id", `🆔 ${id}`));
}

function generateTaskId(randomBytes = randomTaskBytes, length = 4) {
    const size = Math.max(3, Math.min(8, Number(length) || 4));
    const bytes = randomBytes(Math.max(8, size));
    let result = "";
    for (let index = 0; index < size; index += 1) {
        result += TASK_ID_ALPHABET[bytes[index] % TASK_ID_ALPHABET.length];
    }
    return result;
}

function ensureTaskIdInLine(line, { existingIds = new Set(), length = 4, generateId } = {}) {
    const parsed = parseTaskLine(line);
    if (!parsed.isTask || !parsed.estimate || parsed.id) {
        return { line, id: parsed.id ?? null, changed: false };
    }
    const gen = generateId ?? (() => generateTaskId(randomTaskBytes, length));
    let id = null;
    for (let attempt = 0; attempt < 200; attempt += 1) {
        const candidate = gen();
        if (candidate && !existingIds.has(candidate)) {
            id = candidate;
            break;
        }
    }
    if (!id) throw new Error("Unable to generate a unique task ID.");
    existingIds.add(id);
    return { line: setTaskId(line, id), id, changed: true };
}

function excludedTaskLines(lines) {
    let fence = null;
    let frontmatter = /^\uFEFF?---[ \t]*$/u.test(lines[0]);

    return lines.map((line, index) => {
        if (frontmatter) {
            if (index > 0 && /^(?:---|\.\.\.)[ \t]*$/u.test(line)) frontmatter = false;
            return true;
        }
        const m = line.match(/^\s*(`{3,}|~{3,})(.*)$/u);
        if (fence) {
            if (m?.[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = null;
            return true;
        }
        if (m) {
            fence = m[1];
            return true;
        }
        return false;
    });
}

function ensureTaskIdsInText(text, options = {}) {
    const existingIds = new Set(options.existingIds ?? []);
    const generated = [];
    const lines = String(text ?? "").split(/\r?\n/u);
    const eol = String(text ?? "").includes("\r\n") ? "\r\n" : "\n";
    const excluded = excludedTaskLines(lines);
    for (const line of lines) {
        const id = parseTaskLine(line).id;
        if (id) existingIds.add(id);
    }
    const updated = lines.map((line, index) => {
        if (excluded[index]) return line;
        const result = ensureTaskIdInLine(line, { existingIds, length: options.length, generateId: options.generateId });
        if (result.changed) generated.push(result.id);
        return result.line;
    });
    return { text: updated.join(eol), generated, existingIds };
}

function validPlanValue(value) {
    if (value === "" || value === "someday") return true;
    if (isValidDateKey(value)) return true;
    if (/^\d{4}-\d{2}$/u.test(value)) return Number(value.slice(5)) >= 1 && Number(value.slice(5)) <= 12;
    const week = value.match(/^(\d{4})-W(\d{2})$/u);
    if (!week) return false;
    const lastWeek = isoWeek(`${week[1]}-12-28`).value;
    return Number(week[2]) >= 1 && value <= lastWeek;
}

function updateTaskScheduleLine(source, { lineIndex, originalLine, field, selectedValue } = {}) {
    const value = String(selectedValue ?? "");
    const valid =
        field === "plan"
            ? validPlanValue(value)
            : field === "scheduled"
              ? value === "" || isValidDateKey(value)
              : false;
    if (!valid) throw new Error("Invalid schedule date or plan period.");

    const text = String(source ?? "");
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    const lines = text.split(/\r?\n/u);
    let index = Number(lineIndex);
    if (!Number.isInteger(index) || index < 0 || index >= lines.length || lines[index] !== originalLine) {
        const matches = lines.map((line, at) => (line === originalLine ? at : -1)).filter(at => at >= 0);
        if (matches.length !== 1) throw new Error("Task line changed or moved; retry from the editor.");
        [index] = matches;
    }
    if (excludedTaskLines(lines)[index]) throw Error("不可修改示例内容");
    const parsed = parseTaskLine(lines[index]);
    if (!parsed.isTask || parsed.completed || parsed.cancelled) {
        throw new Error("Only open tasks can be rescheduled.");
    }
    let updated = field === "plan" ? setPlan(lines[index], value) : setScheduled(lines[index], value);
    if (field === "scheduled" && value && parsed.plan && parsed.plan !== "someday") {
        const nextPlan = /^\d{4}-W\d{2}$/u.test(parsed.plan)
            ? isoWeek(value).value
            : /^\d{4}-\d{2}$/u.test(parsed.plan)
              ? value.slice(0, 7)
              : isoWeek(value).value;
        if (nextPlan !== parsed.plan) updated = setPlan(updated, nextPlan);
    }
    lines[index] = updated;
    return { text: lines.join(eol), lineIndex: index, line: lines[index] };
}

function reorderCompletedTasksInText(source) {
    const text = String(source ?? "");
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    const lines = text.split(/\r?\n/u);
    const isExcluded = excludedTaskLines(lines);
    let moved = 0;
    const out = [];
    let i = 0;
    while (i < lines.length) {
        if (isExcluded[i] || !parseTaskLine(lines[i]).isTask) {
            out.push(lines[i]);
            i++;
            continue;
        }
        const baseIndent = lines[i].match(/^(\s*)/u)[1].length;
        const blocks = [];
        while (i < lines.length && !isExcluded[i]) {
            const parsed = parseTaskLine(lines[i]);
            const indent = lines[i].match(/^(\s*)/u)[1].length;
            if (!parsed.isTask || indent !== baseIndent) break;
            const block = [lines[i]];
            const done = parsed.completed || parsed.cancelled;
            i++;
            // Move the entire indented continuation, including fenced code and
            // intervening blank lines. An unterminated child fence is unsafe to move.
            while (i < lines.length) {
                let next = i;
                while (next < lines.length && !lines[next].trim()) next++;
                if (next === lines.length || lines[next].match(/^\s*/u)[0].length <= baseIndent) break;
                const marker = lines[next].match(/^\s*(`{3,}|~{3,})/u)?.[1];
                let end = next;
                if (marker) {
                    for (end++; end < lines.length; end++) {
                        const close = lines[end].match(/^\s*(`{3,}|~{3,})\s*$/u)?.[1];
                        if (close && close[0] === marker[0] && close.length >= marker.length) break;
                    }
                    if (end === lines.length) return {text, moved: 0};
                }
                while (i <= end) block.push(lines[i++]);
            }
            blocks.push({ done, lines: block });
        }
        const open = blocks.filter(b => !b.done);
        const closed = blocks.filter(b => b.done);
        const reordered = [...open, ...closed];
        const beforeFlat = blocks.flatMap(b => b.lines);
        const afterFlat = reordered.flatMap(b => b.lines);
        if (beforeFlat.some((line, idx) => line !== afterFlat[idx])) {
            moved += closed.length;
        }
        out.push(...afterFlat);
    }
    return { text: out.join(eol), moved };
}

function setTaskStatus(line, statusSymbol) {
    const source = String(line ?? "");
    if (!parseTaskLine(source).isTask) return source;
    const symbol = String(statusSymbol ?? " ");
    if (Array.from(symbol).length !== 1 || symbol === "]") throw new Error("Invalid task status symbol.");
    return source.replace(/^(\s*[-*+]\s+\[)[^\]](\])/u, `$1${symbol}$2`);
}

function setMonthlyPlan(line, value) {
    if (!value) return normalizePlanFieldsBeforeTasksFields(removeField(line, "monthlyPlan"));
    if (!PLAN_RULE_VALID.test(String(value))) throw new Error(`Unknown recurring Plan rule: ${value}`);
    return normalizePlanFieldsBeforeTasksFields(replaceField(line, "monthlyPlan", `🔂 ${value}`));
}

function validCalendarDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
    const date = new Date(`${value}T12:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validPlanPeriod(value) {
    if (/^\d{4}-\d{2}$/u.test(value)) return Number(value.slice(5)) >= 1 && Number(value.slice(5)) <= 12;
    const week = value.match(/^(\d{4})-W(\d{2})$/u);
    if (!week) return false;
    const lastWeek = isoWeek(`${week[1]}-12-28`).value;
    return Number(week[2]) >= 1 && value <= lastWeek;
}

function updateTaskScheduleLineIfUnchanged(source, {
    lineIndex, originalLine, expectedPlan, expectedScheduled, field, selectedValue,
} = {}) {
    const value = String(selectedValue ?? "");
    const valid = field === "plan" ? value === "" || validPlanPeriod(value)
        : field === "scheduled" ? value === "" || validCalendarDate(value)
            : field === "cancelled" && validCalendarDate(value);
    if (!valid) {
        throw new Error("无效的安排日期或周期。");
    }
    const text = String(source ?? "");
    const lines = text.split(/\r?\n/u);
    let index = Number(lineIndex);
    if (!Number.isInteger(index) || index < 0 || index >= lines.length || lines[index] !== originalLine) {
        const matches = lines.map((line, at) => line === originalLine ? at : -1).filter(at => at >= 0);
        if (matches.length !== 1) throw new Error("任务内容或位置已变化，刷新页面后重试。");
        [index] = matches;
    }
    if (excludedTaskLines(lines)[index]) throw Error("不可修改示例内容");
    const parsed = parseTaskLine(lines[index]);
    if (!parsed.isTask || parsed.completed || parsed.cancelled
        || parsed.plan !== expectedPlan || parsed.scheduled !== expectedScheduled) {
        throw new Error("这条任务的安排已变化，刷新页面后重试。");
    }
    if (field === "cancelled") {
        const marked = setTaskStatus(lines[index], "-");
        // Obsidian block IDs and Markdown hard-break whitespace belong at the end.
        const suffix = marked.match(/(?:[ \t]+\^[A-Za-z0-9-]+)?[ \t]*$/u)[0];
        const body = marked.slice(0, marked.length - suffix.length);
        lines[index] = replaceField(body, "cancelled", `❌ ${value}`) + suffix;
        const eol = text.includes("\r\n") ? "\r\n" : "\n";
        return { text: lines.join(eol), lineIndex: index, line: lines[index] };
    }
    if (field === "plan" && value && parsed.scheduled
        && (value.includes("-W") ? isoWeek(parsed.scheduled).value !== value
            : !parsed.scheduled.startsWith(value))) {
        throw new Error("已有具体日期不在所选周/月，请先调整 ⏳ 日期。");
    }
    let updated = field === "plan" ? setPlan(lines[index], value) : setScheduled(lines[index], value);
    if (field === "scheduled" && value && parsed.plan) {
        const nextPlan = /^\d{4}-W\d{2}$/u.test(parsed.plan) ? isoWeek(value).value
            : /^\d{4}-\d{2}$/u.test(parsed.plan) ? value.slice(0, 7)
                : isoWeek(value).value;
        if (nextPlan !== parsed.plan) updated = setPlan(updated, nextPlan);
    }
    lines[index] = updated;
    return { text: lines.join(text.includes("\r\n") ? "\r\n" : "\n"), lineIndex: index, line: lines[index] };
}

function taskSectionHeadings(lines) {
    const headings = [], excluded = [];
    let fence = null, commentEnd = null, frontmatter = /^---[ \t]*$/u.test(lines[0]);
    for (const [at, line] of lines.entries()) {
        if (frontmatter) {
            excluded[at] = true;
            if (at > 0 && /^(?:---|\.\.\.)[ \t]*$/u.test(line)) frontmatter = false;
            continue;
        }
        const marker = line.match(/^\s*(`{3,}|~{3,})(.*)$/u);
        if (fence) {
            excluded[at] = true;
            if (marker?.[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
            continue;
        }
        if (!commentEnd && marker) { fence = marker[1]; excluded[at] = true; continue; }
        const beganInComment = Boolean(commentEnd);
        for (const [token] of line.matchAll(/<!--|-->|%%/gu)) {
            if (commentEnd === token) commentEnd = null;
            else if (!commentEnd && token !== "-->") commentEnd = token === "%%" ? "%%" : "-->";
        }
        excluded[at] = beganInComment || /^\s*(?:<!--|%%)/u.test(line);
        if (excluded[at]) continue;
        const match = line.match(/^ {0,3}(#{1,6})[ \t]+(.+?)\s*#*\s*$/u);
        if (match) headings.push({ at, level: match[1].length, title: match[2].trim() });
    }
    return { headings, excluded };
}
function isoWeekMonday(week) {
    const match = String(week ?? "").match(/^(\d{4})-W(\d{2})$/u);
    if (!match) return null;
    const firstMonday = startOfIsoWeek(`${match[1]}-01-04`);
    return addDays(firstMonday, (Number(match[2]) - 1) * 7);
}

function recurringWeekInMonth(month, rule) {
    const first = month + "-01";
    if (rule === "每月最后一周") return isoWeek(addDays(addMonths(first, 1), -1)).value;
    const index = ["每月第一周", "每月第二周", "每月第三周", "每月第四周"].indexOf(rule);
    if (index < 0) throw new Error("无效的月循环周次");
    // The week containing the seventh always starts on the first Monday.
    return isoWeek(addDays(first, 6 + 7 * index)).value;
}

const ZH_PLAN_RULE_SOURCE = /(?:暂停)?每(?:[2-9]|[1-9]\d)?(?:周|月(?:(?:第[一二三四]|最后一)周)?|年(?:第一周|最后一周|(?:1[0-2]|[1-9])月(?:(?:第[一二三四]|最后一)周)?))(?:@\d{4}-(?:W(?:0[1-9]|[1-4]\d|5[0-3])|0[1-9]|1[0-2]))?/.source;
const EN_MONTH_SOURCE = /(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)/.source;
const EN_ORDINAL_SOURCE = /(?:1st|2nd|3rd|4th|first|second|third|fourth|last)/.source;
const EN_PLAN_RULE_SOURCE =
    "(?:paused\\s+)?every\\s+(?:(?:[2-9]|[1-9]\\d)\\s+)?(?:" +
    "weeks?" +
    "|months?(?:\\s+" + EN_ORDINAL_SOURCE + "\\s+week)?" +
    "|years?\\s+(?:(?:1st|first|last)\\s+week|" + EN_MONTH_SOURCE + "(?:\\s+" + EN_ORDINAL_SOURCE + "\\s+week)?)" +
    ")(?:\\s*@\\d{4}-(?:W(?:0[1-9]|[1-4]\\d|5[0-3])|0[1-9]|1[0-2]))?";
const PLAN_RULE_SOURCE = `(?:${ZH_PLAN_RULE_SOURCE}|${EN_PLAN_RULE_SOURCE})`;
const PLAN_RULE_FIELD = new RegExp("^\\s+(" + PLAN_RULE_SOURCE + ")(?=\\s|$)", "iu");
const PLAN_RULE_VALID = new RegExp("^" + PLAN_RULE_SOURCE + "$", "iu");

const EN_MONTH_NAMES = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const EN_MONTH_INDEX = {
    jan: 1, january: 1,
    feb: 2, february: 2,
    mar: 3, march: 3,
    apr: 4, april: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, december: 12,
};
const EN_ORDINAL_TO_ZH = {
    "1st": "第一周", first: "第一周",
    "2nd": "第二周", second: "第二周",
    "3rd": "第三周", third: "第三周",
    "4th": "第四周", fourth: "第四周",
    last: "最后一周",
};
const ZH_ORDINAL_TO_EN = {
    "第一周": "1st week",
    "第二周": "2nd week",
    "第三周": "3rd week",
    "第四周": "4th week",
    "最后一周": "last week",
};
const EN_RULE_PARSE = new RegExp(
    "^(paused\\s+)?every\\s+(?:(\\d+)\\s+)?(weeks?|months?|years?)(?:\\s+(" +
    EN_MONTH_SOURCE +
    "))?(?:\\s+(" +
    EN_ORDINAL_SOURCE +
    ")\\s+week)?(?:\\s*@(.+))?$",
    "iu"
);

function planRuleParts(rule) {
    const raw = String(rule ?? "").trim();
    if (!PLAN_RULE_VALID.test(raw)) return null;
    const zhMatch = raw.match(/^(暂停)?每(\d*)(周|月|年)(?:(\d+)月)?((?:第[一二三四]|最后一)周)?(?:@(.+))?$/u);
    if (zhMatch) {
        const [, paused, count, unit, month, ordinal, origin] = zhMatch;
        return {
            paused: Boolean(paused),
            count: Number(count || 1),
            unit,
            month: Number(month || 0),
            ordinal: ordinal || "",
            origin,
            weekly: unit === "周" || Boolean(ordinal),
            lang: "zh",
        };
    }
    const enMatch = raw.match(EN_RULE_PARSE);
    if (!enMatch) return null;
    const [, paused, count, rawUnit, rawMonth, rawOrdinal, origin] = enMatch;
    const unitKey = rawUnit.toLowerCase().replace(/s$/u, "");
    const unit = unitKey === "week" ? "周" : unitKey === "month" ? "月" : "年";
    const month = rawMonth ? EN_MONTH_INDEX[rawMonth.toLowerCase()] || 0 : 0;
    const ordinal = rawOrdinal ? EN_ORDINAL_TO_ZH[rawOrdinal.toLowerCase()] || "" : "";
    return {
        paused: Boolean(paused),
        count: Number(count || 1),
        unit,
        month,
        ordinal,
        origin,
        weekly: unit === "周" || Boolean(ordinal),
        lang: "en",
    };
}

function formatPlanRule(spec, lang = "en") {
    if (!spec || !spec.unit) return "";
    const unitZh = spec.unit === "week" || spec.unit === "周" ? "周"
        : spec.unit === "month" || spec.unit === "月" ? "月"
            : spec.unit === "year" || spec.unit === "年" ? "年" : "";
    if (!unitZh) return "";
    const count = Math.max(1, Math.min(99, Math.floor(Number(spec.count) || 1)));
    const month = unitZh === "年" ? Number(spec.month || 0) : 0;
    const rawOrd = String(spec.ordinal || "");
    const ordinalZh = ZH_ORDINAL_TO_EN[rawOrd] ? rawOrd : EN_ORDINAL_TO_ZH[rawOrd.toLowerCase()] || "";
    const origin = spec.origin ? `@${spec.origin}` : "";
    if (lang === "zh") {
        const suffix = unitZh === "年"
            ? (month ? `${month}月${ordinalZh}` : ordinalZh)
            : unitZh === "月" ? ordinalZh : "";
        return `${spec.paused ? "暂停" : ""}每${count === 1 ? "" : count}${unitZh}${suffix}${origin}`;
    }
    const unitEn = unitZh === "周" ? (count === 1 ? "week" : "weeks")
        : unitZh === "月" ? (count === 1 ? "month" : "months")
            : (count === 1 ? "year" : "years");
    const parts = [];
    if (spec.paused) parts.push("paused");
    parts.push("every");
    if (count > 1) parts.push(String(count));
    parts.push(unitEn);
    if (unitZh === "年" && month >= 1 && month <= 12) parts.push(EN_MONTH_NAMES[month]);
    if (ordinalZh) parts.push(ZH_ORDINAL_TO_EN[ordinalZh]);
    return parts.join(" ") + origin;
}

function planStartDate(plan) {
    return isoWeekMonday(plan) || plan + "-01";
}

// ISO week years can start in December. Month-based rules instead follow the Monday.
function planForCycle(rule, date, intervals = 0) {
    const spec = planRuleParts(rule);
    const offset = spec.count * intervals;
    if (spec.unit === "周") return shiftIsoWeek(date, offset);
    if (spec.unit === "年" && !spec.month) {
        const year = Number(isoWeek(date).value.slice(0, 4)) + offset;
        return spec.ordinal === "第一周" ? year + "-W01" : isoWeek(year + "-12-28").value;
    }
    const month = spec.unit === "年"
        ? (Number(date.slice(0, 4)) + offset) + "-" + String(spec.month).padStart(2, "0")
        : addMonths(date.slice(0, 7) + "-01", offset).slice(0, 7);
    return spec.ordinal ? recurringWeekInMonth(month, "每月" + spec.ordinal) : month;
}

function nextRecurringPlan(plan, rule, completedOn, currentWeek) {
    const spec = planRuleParts(rule);
    const planned = validPlanPeriod(plan || "") ? planStartDate(plan) : completedOn;
    const origin = validPlanPeriod(spec.origin || "") ? planStartDate(spec.origin) : planned;
    const floor = spec.weekly
        ? [shiftIsoWeek(completedOn, 1), currentWeek, shiftIsoWeek(planned, 1)].sort().pop()
        : [addMonths(completedOn, 1).slice(0, 7), addMonths(planned, 1).slice(0, 7), isoWeekMonday(currentWeek).slice(0,7)].sort().pop();
    const target = planStartDate(floor);
    const months = (Number(target.slice(0,4)) - Number(origin.slice(0,4))) * 12
        + Number(target.slice(5,7)) - Number(origin.slice(5,7));
    const elapsed = spec.unit === "周" ? (Date.parse(target) - Date.parse(origin)) / 604800000
        : spec.unit === "月" ? months : months / 12;
    // A one-off move can put the current task before its regular slot.
    let n = Math.max(0, Math.floor(elapsed / spec.count) - 1);
    let candidate = planForCycle(rule, origin, n);
    while (candidate < floor) candidate = planForCycle(rule, origin, ++n);
    return candidate;
}

function preserveCycleOrigin(rule, plan) {
    const spec = planRuleParts(rule);
    return spec && spec.count > 1 && !spec.origin && validPlanPeriod(plan || "") ? String(rule).trim() + "@" + plan : rule;
}

function clearMonthlyTaskDateAndRepeat(line) {
    let result = removeField(line, "scheduled");
    if (extractFieldValue(result, "recurrence")) result = removeField(result, "recurrence");
    return normalizePlanFieldsBeforeTasksFields(result);
}

function makeNextPlanOccurrence(line, planWeek, rule = "每周") {
    let result = setTaskStatus(line, " ");
    for (const field of ["completion", "cancelled", "due", "start", "created"]) result = removeField(result, field);
    result = clearMonthlyTaskDateAndRepeat(result);
    result = removeField(result, "monthlyPlan");
    result = removeField(result, "id");
    const actual = actualDurationSpan(result);
    if (actual) result = result.slice(0, actual.start) + result.slice(actual.end);
    result = setPlan(result, planWeek);
    return normalizePlanFieldsBeforeTasksFields(setMonthlyPlan(result, rule));
}

function taskDependencyState(task, tasks = []) {
    if (!task || task.completed || task.cancelled) {
        return { blocked: false, requiresReview: false, blockers: [], missing: [], ambiguous: [] };
    }
    const ids = Array.isArray(task.dependsOnIds)
        ? task.dependsOnIds
        : String(task.dependsOn ?? "").split(",").map(value => value.trim()).filter(Boolean);
    const blockers = [];
    const missing = [];
    const ambiguous = [];
    for (const id of [...new Set(ids)]) {
        const matches = tasks.filter(item => item?.id === id);
        if (!matches.length) { missing.push(id); continue; }
        if (matches.length > 1) { ambiguous.push(id); continue; }
        const dependency = matches[0];
        if (!dependency.completed || dependency.cancelled) blockers.push({
            id,
            description: dependency.description ?? id,
            cancelled: Boolean(dependency.cancelled),
        });
    }
    return {
        blocked: blockers.length > 0 || missing.length > 0 || ambiguous.length > 0,
        requiresReview: missing.length > 0 || ambiguous.length > 0 || blockers.some(item => item.cancelled),
        blockers,
        missing,
        ambiguous,
    };
}

function moveTaskToCategoryInText(text, { lineIndex, originalLine, expectedId, category } = {}) {
    const source = String(text ?? "");
    const lines = source.split(/\r?\n/u);
    const eol = source.includes("\r\n") ? "\r\n" : "\n";
    const index = Number(lineIndex);
    if (!Number.isInteger(index) || index < 0 || index >= lines.length || lines[index] !== originalLine) {
        throw new Error("任务行已变化，请刷新后重试。");
    }
    const parsed = parseTaskLine(lines[index]);
    if (!parsed.isTask || expectedId && parsed.id !== expectedId) throw new Error("任务身份已变化，未修改。");
    const targetNames = [category];
    const updatedLine = lines[index];
    const { headings, excluded } = taskSectionHeadings(lines);
    const headingAt = new Map(headings.map(item => [item.at, item]));
    if (excluded[index]) throw new Error("示例或注释中的任务不能归类，未修改。");
    const targets = headings.filter(item => targetNames.some(name => item.title.toLowerCase() === name.toLowerCase()));
    if (targets.length !== 1) throw new Error(targets.length ? "存在多个可用归类标题，未修改。" : `本笔记没有 ${targetNames.join(" / ")} 标题，未修改。请先建立标题。`);
    const target = targets[0];
    let currentHeading = "";
    for (const item of headings) {
        if (item.at >= index) break;
        currentHeading = item.title;
    }
    const sectionEnd = headings.find(item => item.at > target.at)?.at ?? lines.length;
    if (index > target.at && index < sectionEnd) {
        return { text: source, lineIndex: index, line: updatedLine, moved: false, currentHeading, targetHeading: target.title };
    }

    const indentWidth = value => String(value ?? "").replace(/\t/gu, "    ").length;
    const baseIndent = indentWidth(parsed.indent);
    let end = index + 1;
    while (end < lines.length) {
        const heading = headingAt.get(end);
        if (heading) break;
        if (lines[end].trim()) {
            const childIndent = indentWidth(lines[end].match(/^\s*/u)?.[0] ?? "");
            const childTask = parseTaskLine(lines[end]);
            if (childIndent <= baseIndent) break;
            if (!childTask.isTask && childIndent === baseIndent) break;
        }
        end += 1;
    }
    while (end > index + 1 && !lines[end - 1].trim()) end -= 1;
    const block = lines.slice(index, end);
    block[0] = updatedLine;
    lines.splice(index, end - index);
    const shiftedTarget = index < target.at ? target.at - (end - index) : target.at;

    let insertAt = lines.length;
    for (let at = shiftedTarget + 1; at < lines.length; at += 1) {
        const heading = headingAt.get(at + (index < target.at ? end - index : 0));
        if (heading) { insertAt = at; break; }
    }
    while (insertAt > shiftedTarget + 1 && !lines[insertAt - 1].trim()) insertAt -= 1;
    const before = insertAt > shiftedTarget + 1 && lines[insertAt - 1].trim() ? [""] : [];
    const after = insertAt < lines.length && lines[insertAt].trim() ? [""] : [];
    lines.splice(insertAt, 0, ...before, ...block, ...after);
    return {
        text: lines.join(eol),
        lineIndex: insertAt + before.length,
        line: updatedLine,
        moved: true,
        currentHeading,
        targetHeading: target.title,
    };
}


function resolvePlanChoice(choice, nowDateKey) {
    if (validPlanPeriod(String(choice))) return String(choice);
    switch (String(choice)) {
        case "本周":
        case "This week":
            return isoWeek(nowDateKey).value;
        case "下周":
        case "Next week":
            return shiftIsoWeek(nowDateKey, 1);
        case "两周后":
        case "In two weeks":
            return shiftIsoWeek(nowDateKey, 2);
        case "本月":
        case "This month":
            return isoMonth(nowDateKey);
        case "下月":
        case "Next month":
            return isoMonth(addMonths(`${isoMonth(nowDateKey)}-01`, 1));
        case "Someday":
        case "someday":
            return "someday";
        default:
            throw new Error(`Unknown plan choice: ${choice}`);
    }
}

function composeTask(values,today) {
    const description = String(values.description || "").trim();
    if (!description || /[\r\n]/u.test(description)) throw Error("请输入单行任务");
    let line = "- [ ] " + description;
    if (values.plan) line = setPlan(line,resolvePlanChoice(values.plan,today));
    if (values.scheduled) {
        if (!validCalendarDate(values.scheduled)) throw Error("日期无效");
        const plan = parseTaskLine(line).plan;
        if (plan && plan !== isoWeek(values.scheduled).value && plan !== values.scheduled.slice(0,7))
            throw Error("具体日期与所选周期不符，请调整或清除周期。");
        line = setScheduled(line,values.scheduled);
    }
    if (values.due) {
        if (!validCalendarDate(values.due)) throw Error("截止日期无效");
        line = replaceField(line,"due","📅 "+values.due);
    }
    return values.estimate ? setEstimate(line, values.estimate) : line;
}

function insertTask(text,line,heading) {
    const lines = text.split(/\r?\n/u);
    const {headings,excluded}=taskSectionHeadings(lines.concat(line));
    let at=lines.length;
    if (heading) {
        const i=headings.findIndex(h=>h.at===heading.at && h.level===heading.level && h.title===heading.title);
        if (i<0) throw Error("标题已变化，请重新选择。");
        at=headings[i+1]?.at ?? lines.length;
    }
    while(at>0 && !lines[at-1].trim()) at--;
    if (excluded[at] && !headings.some(h=>h.at===at)) throw Error("请先闭合笔记属性、注释或代码块。");
    lines.splice(at,0,line);
    return lines.join(text.includes("\r\n")?"\r\n":"\n");
}

module.exports = {
    composeTask,insertTask,planStartDate,resolvePlanChoice,
    setTaskStatus, setMonthlyPlan, taskSectionHeadings, validPlanPeriod, replaceField,
    planRuleParts, formatPlanRule, planForCycle, nextRecurringPlan, preserveCycleOrigin, makeNextPlanOccurrence,
    taskDependencyState, moveTaskToCategoryInText, updateTaskScheduleLineIfUnchanged,
    excludedTaskLines,
    isEligibleTaskFile,
    parseTaskLine,
    setPlan,
    setScheduled,
    setEstimate,
    removeEstimate,
    setActualDuration,
    addActualDuration,
    setTaskId,
    generateTaskId,
    ensureTaskIdInLine,
    ensureTaskIdsInText,
    updateTaskScheduleLine,
    reorderCompletedTasksInText,
};
