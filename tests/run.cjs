"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const pluginDir = path.resolve(__dirname, "..");
const time = require(path.join(pluginDir, "src/time.js"));
const tasks = require(path.join(pluginDir, "src/tasks.js"));
const calendar = require(path.join(pluginDir, "src/calendar.js"));
const stats = require(path.join(pluginDir, "src/stats.js"));

let passed = 0;
async function test(name, fn) {
    await fn();
    console.log(`PASS ${name}`);
    passed++;
}

(async () => {
    await test("Tasks native successor resets copied time and follows its shifted date",()=>{
        const {nativeRows,reconcileNative,applyNative}=require("../src/native-repeat");
        const rows=text=>nativeRows(stats.scanNoteTasks(text));
        const base="- [ ] Proof 🗓️ 2026-W52 ⏱️ 1h [15m] 🆔 uk12 🔁 every week ⏳ 2026-12-27";
        const done=base.replace("[ ]","[x]")+" ✅ 2026-12-27";
        const next=base.replace(" 🆔 uk12","").replace("2026-12-27","2027-01-03");
        for(const text of [[next,done],[done,next]].map(lines=>lines.join("\r\n"))){
            const edits=reconcileNative(rows(base),rows(text));
            const updated=applyNative(text,edits);
            assert.equal(updated,text.replace(next,next.replace(" [15m]","").replace("W52","W53")));
            assert.equal(applyNative(updated,edits),updated);
            assert.equal(reconcileNative(rows(base+"\n"+next),rows(text)).size,0);
            assert.equal(reconcileNative(rows(base),rows(text.replace(next,next.replace("15m","25m")))).size,0);
        }
    });

    const { snapshot, transitions, advance, installRecurrence } = require("../src/recurrence");
    function complete(source, today="2026-12-27") {
        const done = source.replaceAll("[ ]","[x]");
        return advance(done,transitions(snapshot(source),snapshot(done)),today);
    }
    await test("recurring plans cross ISO years, skip missed cycles and respect monthly ordinals",()=>{
        assert.match(complete("- [ ] Draft 🗓️ 2026-W52 🔂 每2周"),/2027-W01 🔂 每2周/);
        assert.match(complete("- [ ] Draft 🗓️ 2026-10 🔂 每2月"),/2027-02 🔂 每2月/);
        assert.match(complete("- [ ] Draft 🗓️ 2026-W50 🔂 每月第二周"),/2027-W02 🔂 每月第二周/);
        assert.match(complete("- [ ] Draft 🗓️ 2026-12 🔂 每年12月"),/2027-12 🔂 每年12月/);
    });
    await test("English recurring plan rules parse, advance, pause, and preserve syntax", () => {
        assert.match(complete("- [ ] Draft 🗓️ 2026-W52 🔂 every week"), /2026-W53 🔂 every week/);
        assert.match(complete("- [ ] Draft 🗓️ 2026-W52 🔂 every 2 weeks"), /2027-W01 🔂 every 2 weeks/);
        assert.match(complete("- [ ] Draft 🗓️ 2026-10 🔂 every 2 months"), /2027-02 🔂 every 2 months/);
        assert.match(complete("- [ ] Draft 🗓️ 2026-W50 🔂 every month 2nd week"), /2027-W02 🔂 every month 2nd week/);
        assert.match(complete("- [ ] Draft 🗓️ 2026-12 🔂 every year Dec"), /2027-12 🔂 every year Dec/);
        assert.match(complete("- [ ] Draft 🗓️ 2026-W53 🔂 every year Dec last week"), /2027-W52 🔂 every year Dec last week/);
        assert.match(complete("- [ ] Draft 🗓️ 2026-W52 🔂 every year 1st week"), /2027-W01 🔂 every year 1st week/);
        assert.equal(complete("- [ ] Draft 🗓️ 2026-W52 🔂 paused every week"), "- [x] Draft 🗓️ 2026-W52 🔂 paused every week");

        const parsedWithNative = tasks.parseTaskLine("- [ ] Review 🗓️ 2026-W52 🔂 every 2 weeks@2026-W52 🆔 ab12 📅 2026-12-30");
        assert.equal(parsedWithNative.description, "Review");
        assert.equal(parsedWithNative.monthlyPlan, "every 2 weeks@2026-W52");
        assert.equal(parsedWithNative.id, "ab12");
        assert.equal(parsedWithNative.due, "2026-12-30");

        const parsedFullMonth = tasks.parseTaskLine("- [ ] Tax 🗓️ 2026-W10 🔂 every year March second week");
        assert.deepEqual(tasks.planRuleParts(parsedFullMonth.monthlyPlan), {
            paused: false, count: 1, unit: "年", month: 3, ordinal: "第二周", origin: undefined, weekly: true, lang: "en",
        });
        assert.equal(tasks.formatPlanRule(tasks.planRuleParts("every year March second week"), "en"), "every year Mar 2nd week");
        assert.equal(tasks.formatPlanRule(tasks.planRuleParts("every year March second week"), "zh"), "每年3月第二周");
        assert.equal(tasks.preserveCycleOrigin("every 2 weeks", "2026-W52"), "every 2 weeks@2026-W52");
        assert.equal(tasks.planRuleParts("every year"), null);
        assert.equal(tasks.planRuleParts("every 1 week"), null);
    });
    await test("only the successor retains the rule, without copied dates, actuals or identifiers",()=>{
        const open="- [ ] Plan 🗓️ 2026-W52 ⏱️ 1h [20m] 🔂 每周 🆔 old1 📅 2026-12-25 ^anchor\r\n  - item";
        const updated=complete(open);
        const lines=updated.split("\r\n");
        assert.equal(lines.length,3);
        assert.equal(lines[1],"  - item");
        assert.match(lines[0],/20m.*old1.*anchor/);
        assert.ok(!lines[0].includes("🔂"));
        assert.equal(lines[2],"- [ ] Plan 🗓️ 2026-W53 ⏱️ 1h 🔂 每周");
        assert.equal(advance(updated,transitions(snapshot(open),snapshot(updated)),"2026-12-27"),updated);
    });
    await test("history, paused rules, ambiguous tasks and native repeat rules stay untouched",()=>{
        const row="- [ ] Task 🗓️ 2026-W52 🔂 每周";
        for(const source of [row.replace("每周","暂停每周"),row+" 🔁 every week",row+"\n"+row,
            "~~~\n"+row+"\n~~~",row.replace("[ ]","[-]"),row.replace("[ ]","[x]")])
            assert.equal(complete(source),source.replaceAll("[ ]","[x]"));
        assert.equal(transitions(undefined,snapshot(row.replace("[ ]","[x]"))).size,0);
    });
    await test("consecutive editor events in one note generate both successors exactly once",async()=>{
        const file={extension:"md",path:"Test.md"};
        const events={};
        const target={on:(key,fn)=>{events[key]=fn;}};
        let live="- [ ] A 🗓️ 2026-W52 🔂 每周\n- [ ] B 🗓️ 2026-12 🔂 每月";
        const plugin={
            settings:{recurrence:true},alive:true,canWrite:()=>true,
            app:{vault:{...target,getMarkdownFiles:()=>[file],getAbstractFileByPath:()=>file},
                 workspace:{...target,onLayoutReady:fn=>fn()}},
            registerEvent(){},noteText:()=>live,changeNote:(_,fn)=>{live=fn(live);}
        };
        installRecurrence(plugin,error=>{throw error;});
        await plugin.recurrenceReady;
        const first=live.replace("[ ]","[x]");
        live=first.replace("[ ]","[x]");
        events["editor-change"]({getValue:()=>first},{file});
        events["editor-change"]({getValue:()=>live},{file});
        await events.modify(file);
        await events.modify(file);
        assert.equal(live.split("\n").length,4);
        assert.equal((live.match(/🔂/gu)||[]).length,2);
    });


    await test("new task combines calendar dates, week and optional estimate", () => {
        const values = { description:"Draft", plan:"本周", scheduled:"2026-12-23", due:"2026-12-30", estimate:"30m" };
        const line = tasks.composeTask(values, "2026-12-22");
        assert.match(line,/🗓️ 2026-W52/);
        assert.match(line,/⏱️ 30m/);
        assert.match(line,/⏳ 2026-12-23/);
        assert.match(line,/📅 2026-12-30/);
        assert.throws(()=>tasks.composeTask({...values, plan:"下周"}, "2026-12-22"));
        assert.equal(tasks.composeTask({description:"Draft"}), "- [ ] Draft");
    });
    await test("note selection respects scopes, fences, heading changes and CRLF", () => {
        const doc = "# A\r\n~~~\r\n# Skip\r\n~~~\r\n## B";
        const { headings } = tasks.taskSectionHeadings(doc.split("\r\n"));
        assert.equal(headings.length,2);
        assert.equal(tasks.insertTask(doc,"- [ ] Draft",headings[0]),doc.replace("## B","- [ ] Draft\r\n## B"));
        assert.throws(()=>tasks.insertTask(doc.replace("# A","# C"),"- [ ] Draft",headings[0]));
        assert.throws(()=>tasks.insertTask("~~~\nexample","- [ ] Draft"));
        assert.equal(tasks.isEligibleTaskFile("Templates/plan.md"),false);
        assert.equal(tasks.isEligibleTaskFile("Private/plan.md",{includeFolders:["Work"]}),false);
    });
    await test("picker moves task and children only to unique note headings", () => {
        const originalLine = "- [ ] Draft";
        const doc = "# A\n- [ ] Draft\n  - [ ] Research\n# Editorial";
        const target = {originalLine,lineIndex:1,category:"Editorial"};
        assert.match(tasks.moveTaskToCategoryInText(doc,target).text,/# Editorial\n- \[ \] Draft\n  - \[ \] Research/);
        assert.throws(()=>tasks.moveTaskToCategoryInText(doc+"\n# Editorial",target));
    });

    await test("parses and updates plan, estimate, actual time, and keeps native Tasks fields last", () => {
        let line = "- [ ] Write report ⏳ 2026-12-28 📅 2026-12-30";
        line = tasks.setPlan(line, "2026-W53");
        line = tasks.setEstimate(line, "1h30m");
        line = tasks.addActualDuration(line, 25 * 60);
        line = tasks.addActualDuration(line, 20 * 60);
        assert.equal(line, "- [ ] Write report 🗓️ 2026-W53 ⏱️ 1h30m [45m] ⏳ 2026-12-28 📅 2026-12-30");

        const parsed = tasks.parseTaskLine(line);
        assert.equal(parsed.description, "Write report");
        assert.equal(parsed.plan, "2026-W53");
        assert.equal(parsed.estimateSeconds, 5400);
        assert.equal(parsed.actualSeconds, 2700);
        assert.equal(parsed.scheduled, "2026-12-28");
        assert.equal(parsed.due, "2026-12-30");

        // Actual time without estimate uses explicit [actual:...] token.
        const noEst = tasks.addActualDuration("- [ ] Quick review 📅 2026-12-30", 15 * 60);
        assert.equal(noEst, "- [ ] Quick review [actual:15m] 📅 2026-12-30");
        assert.equal(tasks.parseTaskLine(noEst).actualSeconds, 900);
    });

    await test("ID insertion skips YAML and long fenced examples", () => {
        const doc = "---\nexample: |\n  - [ ] example ⏱️ 1h\n---\n````\n```\n- [ ] sample ⏱️ 1h\n````";
        assert.equal(tasks.ensureTaskIdsInText(doc).text, doc);
    });
    await test("indented code and paragraphs travel with their parent", () => {
        const child = "  ```js\n  x\n  ```\n\n  second paragraph";
        const doc = "- [x] A\n- [ ] B\n" + child;
        assert.equal(tasks.reorderCompletedTasksInText(doc).text, "- [ ] B\n" + child + "\n- [x] A");
    });

    await test("generates unique IDs for estimated tasks and skips code fences", () => {
        const doc = [
            "- [ ] Task A ⏱️ 30m",
            "- [ ] Task B ⏱️ 1h 🆔 abcd",
            "```md",
            "- [ ] Code example ⏱️ 20m",
            "```",
            "- [ ] Plain task without estimate",
        ].join("\n");
        const result = tasks.ensureTaskIdsInText(doc, { existingIds: new Set(["abcd"]), length: 4 });
        assert.equal(result.generated.length, 1);
        assert.match(result.text.split("\n")[0], /🆔 [a-z0-9]{4}/);
        assert.equal(result.text.split("\n")[3], "- [ ] Code example ⏱️ 20m");
        assert.equal(result.text.split("\n")[5], "- [ ] Plain task without estimate");
    });

    await test("reorders completed and cancelled tasks to the bottom while keeping subtasks intact", () => {
        const doc = [
            "## Sprint",
            "- [x] Done 1",
            "  - Subnote for done 1",
            "- [ ] Open 1",
            "- [-] Cancelled 1",
            "- [ ] Open 2",
        ].join("\n");
        const res = tasks.reorderCompletedTasksInText(doc);
        assert.equal(res.moved, 2);
        assert.equal(
            res.text,
            [
                "## Sprint",
                "- [ ] Open 1",
                "- [ ] Open 2",
                "- [x] Done 1",
                "  - Subnote for done 1",
                "- [-] Cancelled 1",
            ].join("\n")
        );
    });

    await test("note task scanner and summary compute progress, estimates, and actuals accurately", () => {
        const doc = [
            "---",
            "title: Project",
            "---",
            "## Phase 1",
            "- [x] Research ⏱️ 1h [50m]",
            "- [ ] Draft ⏱️ 2h [30m]",
            "- [ ] Polish",
            "- [-] Dropped ⏱️ 1h",
        ].join("\n");
        const rows = stats.scanNoteTasks(doc, "Projects/Alpha.md");
        assert.equal(rows.length, 4);
        const summary = stats.summarizeNoteTasks(rows);
        assert.equal(summary.total, 3);
        assert.equal(summary.completed, 1);
        assert.equal(summary.open, 2);
        assert.equal(summary.cancelled, 1);
        assert.equal(summary.estimateSeconds, 3 * 3600);
        assert.equal(summary.actualSeconds, 80 * 60);
        assert.equal(summary.unestimatedCount, 1);
    });

    await test("calendar groups scheduled dates and weekly/monthly plans accurately", () => {
        const rows = [
            { description: "Scheduled Mon", scheduled: "2026-12-21", plan: "2026-W52", completed: false, cancelled: false },
            { description: "Planned week", scheduled: null, plan: "2026-W52", completed: false, cancelled: false },
            { description: "Planned month", scheduled: null, plan: "2026-12", completed: false, cancelled: false },
            { description: "Cancelled", scheduled: "2026-12-21", plan: null, completed: false, cancelled: true },
        ];
        const week = calendar.calendarTaskGroups(rows, { mode: "week", anchor: "2026-12-23" });
        assert.equal(week.dateKeys.length, 7);
        assert.equal(week.byDate.get("2026-12-21").length, 1);
        assert.equal(week.pending.length, 1);
        assert.equal(week.pending[0].description, "Planned week");

        const day = calendar.calendarTaskGroups(rows, { mode: "day", anchor: "2026-12-21" });
        assert.equal(day.byDate.get("2026-12-21").length, 1);
        assert.equal(day.pendingWeek.length, 1);
        assert.equal(day.pendingMonth.length, 1);
    });

    await test("bundled main.js loads cleanly without personal or external service dependencies", async () => {
        const bundle = fs.readFileSync(path.join(pluginDir, "main.js"), "utf8");
        assert.ok(!bundle.includes("aTimeLogger"), "Bundle must not reference aTimeLogger");
        assert.ok(!bundle.includes("linkedGroup"), "Bundle must not contain personal linkedGroup logic");
        assert.ok(!bundle.includes("monthPriorityPins"), "Bundle must not contain legacy monthPriorityPins migration");
        assert.doesNotMatch(bundle, /⌛|🌱/u, "Bundle must not contain personal category emoji");
        assert.doesNotMatch(bundle, /\/(Users|home)\/[^/]+\/|[A-Z]:\\Users\\|local-baseline/u, "No machine-specific paths");
        for (const term of (globalThis.process.env.PRIVATE_VAULT_TERMS || "").split("|").filter(Boolean))
            assert.ok(!bundle.includes(term), "Unexpected private vault term");

        const commands = [];
        class Plugin {
            addSettingTab(tab) { this.settingTab = tab; }
            registerView() {}
            addStatusBarItem() { return { addClass() {}, addEventListener() {}, setText() {} }; }
            registerMarkdownCodeBlockProcessor() {}
            addRibbonIcon() {}
            addCommand(cmd) { commands.push(cmd); }
            removeCommand(id) { commands.splice(commands.findIndex(c=>c.id===id),1); }
            async loadData() { return { defaultCalendarMode: "month", excludeFolders: ["Archive"] }; }
            async saveData() {}
        }
        const ctx = {clearTimeout, setTimeout,
            require: id =>
                id === "obsidian"
                    ? {
                          Plugin,
                          PluginSettingTab: class { constructor(a, p) { this.app = a; this.plugin = p; } },
                          Setting: class {},
                          Modal: class {},
                          SuggestModal: class {},
                          Notice: class {},
                          ItemView: class {},
                          TFile: class {},
                          MarkdownView: class {},
                      }
                    : require(id),
            module: { exports: {} },
            console,
            globalThis,
        };
        vm.runInNewContext(bundle, ctx);
        const PluginClass = ctx.module.exports;
        const plugin = new PluginClass();
        plugin.app = { vault: { getMarkdownFiles: () => [] }, workspace: { getLeavesOfType: () => [] } };
        await plugin.onload();
        assert.equal(plugin.settings.defaultCalendarMode, "month");
        assert.equal(commands.length, 12);
        await test("timer, manual log and estimates can be hidden independently",async()=>{
            const ids=()=>commands.map(c=>c.id);
            await plugin.setFeature("builtInTimer",false);
            assert.ok(!ids().includes("toggle-task-timer") && ids().includes("log-actual-time"));
            await plugin.setFeature("timeFeatures",false);
            assert.equal(commands.length,7);
            assert.ok(plugin.statusBarEl.hidden);
            await plugin.setFeature("timeFeatures",true);
            assert.ok(!ids().includes("toggle-task-timer") && ids().includes("set-estimate"));
            await plugin.setFeature("builtInTimer",true);
            assert.equal(new Set(ids()).size,12);
        });
        assert.equal(tasks.isEligibleTaskFile("Archive/Old.md", plugin.settings), false);
        assert.equal(tasks.isEligibleTaskFile("Projects/Now.md", plugin.settings), true);
        await test("folder summaries respect exclusions, templates and include scope", () => {
            const files = ["Archive/Old.md","Work/Templates/A.md","Work/Now.md","Work/Skip/A.md","Workshop/A.md"].map(path=>({path}));
            const vault=plugin.app.vault, settings=plugin.settings;
            plugin.app.vault={getMarkdownFiles:()=>files,getAbstractFileByPath:()=>null};
            assert.equal(plugin.resolveSummaryFiles("Archive").length,0);
            plugin.settings={...settings,includeFolders:["Work"],excludeFolders:["Work/Skip"]};
            assert.deepEqual(plugin.resolveSummaryFiles("Work"),[files[2]]);
            assert.equal(plugin.resolveSummaryFiles("Workshop").length,0);
            plugin.app.vault=vault;
            plugin.settings=settings;
        });
        const file = {path:"A.md"};
        let body = "- [ ] Draft ⏱️ 1h 🆔 abcd";
        const editor = { getCursor:()=>({line:0}), getLine:i=>body.split("\n")[i], getValue:()=>body };
        let saved;
        plugin.saveData = async data => { saved = JSON.parse(JSON.stringify(data)); };
        plugin.app.workspace.getActiveViewOfType = () => ({editor,file});
        plugin.app.vault = {getMarkdownFiles:()=>[file], getAbstractFileByPath:()=>file,
            cachedRead:async()=>body, process:async(_,fn)=>{body=fn(body)}};
        await plugin.toggleTimer();
        plugin.activeTimer.startedAt -= 360000;
        body = "Intro\n- [x] Revised ⏱️ 1h 🆔 abcd";
        await Promise.all([plugin.stopTimer(),plugin.stopTimer()]);
        assert.equal(stats.scanNoteTasks(body)[0].actualSeconds,360);
        assert.equal(plugin.activeTimer,null);
        await test("timer writes to the active editor instead of stale disk or another tab",async()=>{
            body = "- [ ] Active\n- [x] Neighbor";
            const stale = "- [ ] Closed";
            plugin.app.workspace.activeEditor = {file,editor};
            plugin.app.workspace.getLeavesOfType = ()=>[{view:{file,getMode:()=>"source",editor:{getValue:()=>stale}}}];
            editor.offsetToPos = offset=>offset;
            editor.replaceRange = (value,start,end)=>{body=body.slice(0,start)+value+body.slice(end);};
            plugin.app.vault.cachedRead=async()=>stale;
            await plugin.toggleTimer();
            await plugin.stopTimer();
            assert.equal(body,"- [ ] Active [actual:1m]\n- [x] Neighbor");
            plugin.app.workspace.activeEditor=null;
            plugin.app.workspace.getLeavesOfType=()=>[];
            plugin.app.vault.cachedRead=async()=>body;
        });
        body = "- [ ] Review 🆔 test";
        await plugin.toggleTimer();
        plugin.activeTimer.startedAt -= 120000;
        body += "\n" + body;
        await plugin.stopTimer();
        assert.ok(plugin.activeTimer?.stoppedAt);
        assert.equal(stats.scanNoteTasks(body)[0].actualSeconds,null);
        plugin.onunload();
        const restored = new PluginClass();
        restored.app=plugin.app;
        restored.loadData=async()=>saved;
        await restored.onload();
        body = "- [x] Review 🆔 test";
        await restored.stopTimer();
        assert.equal(stats.scanNoteTasks(body)[0].actualSeconds,120);
        body = "- [ ] Plain";
        await restored.toggleTimer();
        body = "- [x] Plain ✅ 2026-01-02";
        await restored.stopTimer();
        assert.equal(stats.scanNoteTasks(body)[0].actualSeconds,60);
        body = "- [ ] Move 🆔 move";
        await restored.toggleTimer();
        file.path = "B.md";
        const process = restored.app.vault.process;
        restored.app.vault.process = async (...args) => { await process(...args); throw Error("simulated late failure"); };
        await restored.stopTimer();
        assert.ok(restored.activeTimer.stoppedAt);
        restored.app.vault.process = process;
        await restored.stopTimer();
        assert.equal(stats.scanNoteTasks(body)[0].actualSeconds,60);
        assert.equal(restored.activeTimer,null);
        restored.onunload();
    });

    await test("UI language follows Obsidian locale and schedule picker renders repeat controls cleanly in English and Chinese", async () => {
        const bundle = fs.readFileSync(path.join(pluginDir, "main.js"), "utf8");
        function makeEl(tag) {
            const el = {
                tagName: tag.toUpperCase(),
                className: "",
                textContent: "",
                value: "",
                title: "",
                hidden: false,
                disabled: false,
                dataset: {},
                style: {},
                attributes: {},
                children: [],
                listeners: {},
                isConnected: true,
                validity: { valid: true },
                classList: {
                    add(...cls) { for (const c of cls) el.className = [...new Set([...el.className.split(/\s+/).filter(Boolean), c])].join(" "); },
                    remove(...cls) { el.className = el.className.split(/\s+/).filter(c => c && !cls.includes(c)).join(" "); },
                    toggle(c, force) {
                        const list = el.className.split(/\s+/).filter(Boolean);
                        const has = list.includes(c);
                        const next = force === undefined ? !has : Boolean(force);
                        if (next && !has) list.push(c);
                        if (!next && has) list.splice(list.indexOf(c), 1);
                        el.className = list.join(" ");
                        return next;
                    },
                },
                setAttribute(k, v) { el.attributes[k] = String(v); },
                getAttribute(k) { return el.attributes[k] ?? null; },
                removeAttribute(k) { delete el.attributes[k]; },
                appendChild(child) { child.parentNode = el; el.children.push(child); return child; },
                append(...nodes) { for (const n of nodes) el.appendChild(n); },
                insertBefore(child, ref) {
                    child.parentNode = el;
                    const idx = el.children.indexOf(ref);
                    if (idx >= 0) el.children.splice(idx, 0, child);
                    else el.children.push(child);
                    return child;
                },
                replaceChildren(...nodes) { el.children = []; el.append(...nodes); },
                add(opt) { el.children.push(opt); },
                remove() {
                    if (!el.parentNode) return;
                    const idx = el.parentNode.children.indexOf(el);
                    if (idx >= 0) el.parentNode.children.splice(idx, 1);
                    el.parentNode = null;
                },
                addEventListener(type, fn) { (el.listeners[type] ||= []).push(fn); },
                click() {
                    el.onclick?.();
                    for (const fn of el.listeners.click || []) fn({ target: el, preventDefault() {}, stopPropagation() {} });
                },
                focus() {},
                closest() { return null; },
                contains(node) {
                    if (node === el) return true;
                    return el.children.some(c => c.contains?.(node));
                },
                querySelectorAll(sel) {
                    const out = [];
                    const walk = node => {
                        for (const c of node.children || []) {
                            const match =
                                (sel === "button" && c.tagName === "BUTTON") ||
                                (sel === "button, input" && (c.tagName === "BUTTON" || c.tagName === "INPUT")) ||
                                (sel === "[data-calendar-value]" && c.dataset?.calendarValue !== undefined) ||
                                (sel.startsWith(".") && c.className?.split(/\s+/).includes(sel.slice(1)));
                            if (match) out.push(c);
                            walk(c);
                        }
                    };
                    walk(el);
                    return out;
                },
                querySelector(sel) { return el.querySelectorAll(sel)[0] ?? null; },
            };
            return el;
        }
        function collectText(node, acc = []) {
            if (node.textContent) acc.push(node.textContent);
            for (const key of ["aria-label"]) if (node.attributes?.[key]) acc.push(node.attributes[key]);
            if (node.title) acc.push(node.title);
            for (const child of node.children || []) collectText(child, acc);
            return acc;
        }

        for (const lang of ["en", "zh-CN"]) {
            const body = makeEl("body");
            const doc = {
                documentElement: { lang },
                body,
                activeElement: body,
                createElement: makeEl,
                addEventListener() {},
                removeEventListener() {},
            };
            const commands = [];
            class Plugin {
                addSettingTab() {}
                registerView() {}
                addStatusBarItem() { return { addClass() {}, addEventListener() {}, setText() {} }; }
                registerMarkdownCodeBlockProcessor() {}
                addRibbonIcon() {}
                addCommand(cmd) { commands.push(cmd); }
                removeCommand() {}
                register() {}
                async loadData() { return {}; }
                async saveData() {}
            }
            const ctx = {
                clearTimeout,
                setTimeout,
                document: doc,
                Option: function Option(text, value) { return { tagName: "OPTION", textContent: text, value }; },
                require: id =>
                    id === "obsidian"
                        ? {
                              getLanguage: () => lang,
                              Plugin,
                              PluginSettingTab: class { constructor(a, p) { this.app = a; this.plugin = p; } },
                              Setting: class {},
                              Modal: class {},
                              SuggestModal: class {},
                              Notice: class {},
                              ItemView: class {},
                              TFile: class {},
                              MarkdownView: class {},
                          }
                        : require(id),
                module: { exports: {} },
                console,
                globalThis,
            };
            vm.runInNewContext(bundle, ctx);
            const plugin = new ctx.module.exports();
            const sampleLine = "- [ ] Weekly review 🗓️ 2026-W52 🔂 每2周";
            const file = { path: "Work.md", basename: "Work" };
            plugin.app = {
                vault: {
                    getMarkdownFiles: () => [file],
                    getAbstractFileByPath: () => file,
                    cachedRead: async () => `# Work\n${sampleLine}`,
                },
                workspace: { getLeavesOfType: () => [] },
            };
            await plugin.onload();
            const newTaskCmd = commands.find(c => c.id === "new-task");
            assert.equal(newTaskCmd.name, lang === "en" ? "New task" : "新建任务");

            await plugin.openPlanPicker(null, { path: "Work.md", lineIndex: 1, line: sampleLine });
            const overlay = body.children[0];
            assert.ok(overlay, "schedule picker overlay mounted");
            // Simulate WebKit (iOS/Safari) downgrading input[type="week"] to "text" and switch back to week tab.
            const modeInput = overlay.querySelector(".tc-plan-picker-footer")?.querySelector("input");
            if (modeInput) modeInput.type = "text";
            const tabButtons = overlay.querySelector(".tc-plan-picker-tabs").querySelectorAll("button");
            const weekTab = tabButtons.find(b => b.dataset.mode === "week");
            weekTab.click();
            const periodLabel = overlay.querySelector(".tc-plan-picker-calendar-bar")?.querySelectorAll("strong")?.[0]?.textContent
                || overlay.querySelector(".tc-plan-picker-calendar-bar")?.children?.[1]?.textContent || "";
            assert.doesNotMatch(periodLabel, /NaN|Invalid/u);
            assert.ok(periodLabel.length > 0);
            const repeatTab = tabButtons.find(b => b.dataset.mode === "repeat");
            repeatTab.click();
            const texts = collectText(overlay).join("\n");
            if (lang === "en") {
                assert.doesNotMatch(texts, /[\u4e00-\u9fff]/u, `Unexpected Chinese text in English picker:\n${texts}`);
                assert.match(texts, /Every 2 weeks/);
            } else {
                assert.match(texts, /安排任务/);
                assert.match(texts, /每 2 周/);
            }
            // Toggle pause button and verify paused state updates cleanly without errors.
            const pauseBtn = overlay.querySelector(".tc-cycle-pause");
            pauseBtn.click();
            const afterPause = collectText(overlay).join("\n");
            assert.match(afterPause, lang === "en" ? /Paused · Every 2 weeks/ : /已暂停 · 每 2 周/);

            // Change repeat frequency and verify saved rule matches current UI language.
            let writtenNote = `# Work\n${sampleLine}`;
            plugin.app.vault.process = async (_f, fn) => { writtenNote = fn(writtenNote); };
            const freqSelect = overlay.querySelector(".tc-cycle-frequency");
            pauseBtn.click(); // unpause
            freqSelect.value = "周";
            freqSelect.onchange();
            const saveBtn = overlay.querySelector(".tc-plan-picker-save");
            saveBtn.click();
            await new Promise(resolve => setTimeout(resolve, 10));
            assert.match(writtenNote, lang === "en" ? /🔂 every week$/u : /🔂 每周$/u);

            // Render task calendar and verify English locale has no Chinese leaks.
            const calContainer = makeEl("div");
            await plugin.renderTaskCalendar(calContainer, { mode: "week", anchor: "2026-12-23", renderVersion: 0 });
            const calText = collectText(calContainer).join("\n");
            if (lang === "en") {
                assert.doesNotMatch(calText, /[\u4e00-\u9fff]/u, `Unexpected Chinese text in English calendar:\n${calText}`);
                assert.match(calText, /Today/);
            } else {
                assert.match(calText, /今天/);
            }
            plugin.onunload();
        }
    });

    console.log(`${passed} tasks-companion tests passed`);
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
