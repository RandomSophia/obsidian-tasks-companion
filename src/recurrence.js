"use strict";

const { nativeRows, reconcileNative, applyNative } = require("./native-repeat");
const { scanNoteTasks } = require("./stats");
const { isoWeek, isValidDateKey, localToday } = require("./time");
const { planRuleParts, validPlanPeriod, nextRecurringPlan, makeNextPlanOccurrence,
    setMonthlyPlan, ensureTaskIdInLine } = require("./tasks");

function snapshot(text, tasks) {
    const rows = new Map();
    if (!text.includes("🔂")) return rows;
    for (const row of tasks || scanNoteTasks(text)) {
        const rule = planRuleParts(row.monthlyPlan);
        if (!rule || rule.paused || row.cancelled || row.cancelledDate || row.rawLine.includes("🔁")
            || !validPlanPeriod(row.plan || "") || rule.weekly !== row.plan.includes("W")) continue;
        const key = JSON.stringify([row.id, row.description, row.plan, row.monthlyPlan]);
        // Identical tasks without a unique identity must not multiply each other.
        rows.set(key, rows.has(key) ? null : row);
    }
    return rows;
}

function transitions(before, after) {
    const changes = new Map();
    if (before) for (const [key,row] of after) {
        if (row?.completed && before.get(key)?.statusSymbol === " ") changes.set(key,row);
    }
    return changes;
}

function advance(text, changes, today, idOptions) {
    const lines = text.split(/\r?\n/u);
    const insertions = [];
    const indent = line => line.match(/^\s*/u)[0].replace(/\t/g,"    ").length;
    for (const [key,row] of snapshot(text)) {
        if (!row?.completed || !changes.has(key)) continue;
        const completed = isValidDateKey(row.completion || "") ? row.completion : today;
        const next = nextRecurringPlan(row.plan,row.monthlyPlan,completed,isoWeek(today).value);
        if (!validPlanPeriod(next)) continue;
        let successor = makeNextPlanOccurrence(row.rawLine.replace(/\s+\^[\w-]+\s*$/u,""),next,row.monthlyPlan);
        if (idOptions && row.estimate) successor = ensureTaskIdInLine(successor,idOptions).line;
        lines[row.lineIndex] = setMonthlyPlan(row.rawLine,"");
        let end = row.lineIndex;
        for (let i=end+1; i<lines.length; i++) {
            if (!lines[i].trim()) continue;
            if (indent(lines[i]) <= indent(row.rawLine)) break;
            end=i;
        }
        insertions.push({end,successor});
    }
    // Insert from the bottom, with the parent following its entire child block.
    for (const {end,successor} of insertions.sort((a,b)=>b.end-a.end))
        lines.splice(end+1,0,successor);
    return lines.join(text.includes("\r\n")?"\r\n":"\n");
}

function installRecurrence(plugin, report) {
    const {vault,workspace} = plugin.app;
    let state = new WeakMap();
    const eligible = file => plugin.alive && plugin.settings.recurrence && file?.extension === "md" && plugin.canWrite(file.path);
    function observe(file, source, editor) {
        if (!eligible(file)) return;
        const epoch = state;
        const entry = epoch.get(file) || {queue:Promise.resolve()};
        epoch.set(file,entry);
        const active = () => epoch === state && epoch.get(file) === entry && eligible(file)
            && vault.getAbstractFileByPath(file.path) === file;
        entry.queue = entry.queue.then(async()=>{
            if (!active()) return;
            const text = source ?? await plugin.noteText(file);
            if (!active()) return;
            const rows = /🔂|🔁/u.test(text) ? scanNoteTasks(text) : [];
            const native = nativeRows(rows);
            const edits = reconcileNative(entry.native,native);
            entry.native = native;
            const current = snapshot(text,rows);
            const changes = transitions(entry.rows,current);
            entry.rows = current;
            if (!changes.size && !edits.size) return;
            let ids;
            if (plugin.settings.timeFeatures && plugin.settings.estimates && [...changes.values()].some(row=>row.estimate))
                ids = {existingIds:await plugin.collectExistingTaskIds(),length:plugin.settings.taskIdLength};
            if (!active()) return;
            await plugin.changeNote(file, live=>{
                if (!active()) return live;
                // Only observations update entry.rows. The live editor may already
                // contain later check-offs whose events are still queued.
                const corrected = applyNative(live,edits);
                return changes.size ? advance(corrected,changes,localToday(),ids) : corrected;
            }, editor);
        }).catch(report);
        return entry.queue;
    }
    plugin.resetRecurrence = async()=>{
        const epoch = state = new WeakMap();
        if (!plugin.settings.recurrence) return;
        for (const file of vault.getMarkdownFiles()) {
            if (state !== epoch || !plugin.alive) break;
            if (!epoch.has(file)) await observe(file);
        }
    };
    const listen = (target,event,fn)=>plugin.registerEvent(target.on(event,fn));
    listen(workspace,"editor-change",(editor,info)=>{if (eligible(info.file)) observe(info.file,editor.getValue(),editor);});
    listen(workspace,"file-open",file=>observe(file));
    for (const event of ["modify","create","rename"]) listen(vault,event,file=>observe(file));
    listen(vault,"delete",file=>state.delete(file));
    workspace.onLayoutReady(()=>{if(plugin.alive) plugin.recurrenceReady=plugin.resetRecurrence();});
}

module.exports={snapshot,transitions,advance,installRecurrence};
