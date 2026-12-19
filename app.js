(function () {
"use strict";
var CFG = window.PLAN_CONFIG || {};
var DEF = window.PLAN_DEFAULTS;
var DEMO = !(CFG.url && CFG.key);
var sb = null, chan = null;
var S = {members: [], steps: [], tasks: [], verify: [], miles: [], lines: [], savings: [], decisions: [], settings: {}};
var ME = {email: "", role: "a"};
var editMode = false, loaded = false, online = false;
var TABLES = ["steps", "tasks", "verify", "miles", "lines", "savings", "decisions"];
var openSet = {};

/* ---------- helpers ---------- */
function $(i) { return document.getElementById(i); }
function h(tag, props, kids) {
  var e = document.createElement(tag);
  if (props) for (var k in props) {
    var v = props[k];
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k === "html") e.innerHTML = v;
    else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  (kids || []).forEach(function (c) { if (c == null) return; e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
  return e;
}
function D(s) { return new Date(s + "T00:00:00"); }
var fmt = function (n) { return Math.round(n).toLocaleString("en-US"); };
var NOW = new Date(); NOW.setHours(0, 0, 0, 0);
function dayDiff(a, b) { return Math.round((b - a) / 86400000); }
var AR_MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var AR_DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function arDate(d) { return AR_MON[d.getMonth()] + " " + d.getFullYear(); }
function num(v) { var n = parseFloat(String(v == null ? "" : v).replace(/,/g, "")); return isNaN(n) ? 0 : n; }
function reduce() { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }
function uid() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "x" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function cfg(k, d) { var v = S.settings[k]; return (v === undefined || v === null || v === "") ? d : v; }
function ymInfo(ym, flex) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7); return {text: (flex ? "هدف ~ " : "لحد ") + AR_MON[m - 1] + " " + y, end: new Date(y, m, 0)}; }
function baseYM() { var s = String(cfg("startYM", "2027-03")); return {y: +s.slice(0, 4), m: +s.slice(5, 7)}; }
function startDate() { var b = baseYM(); return new Date(b.y, b.m - 1, 1); }
function ymLabel(i, short) { var b = baseYM(), t = b.y * 12 + (b.m - 1) + i, y = Math.floor(t / 12); return AR_MON[t % 12] + " " + (short ? String(y).slice(2) : y); }
function mIdxYM(ym) { var b = baseYM(), y = +ym.slice(0, 4), m = +ym.slice(5, 7); return Math.max(0, Math.min(39, (y - b.y) * 12 + (m - b.m))); }
function monthIdx(d) { var b = baseYM(); return Math.max(0, Math.min(39, (d.getFullYear() - b.y) * 12 + (d.getMonth() + 1 - b.m))); }
function chip(text, cls, id) { return h("span", {class: "chip tn " + (cls || ""), text: text, id: id}); }
function icon(path, sz) { var s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "i"); if (sz) { s.style.width = sz + "px"; s.style.height = sz + "px"; } s.innerHTML = path; return s; }
var P_EDIT = '<path d="M4 20h4L19 9l-4-4L4 16z"/>', P_DEL = '<path d="M6 6l12 12M18 6L6 18"/>', P_PLUS = '<path d="M12 5v14M5 12h14"/>';
function tool(label, path, fn) { return h("button", {type: "button", class: "x", "aria-label": label, onclick: fn}, [icon(path, 18)]); }
function actionBtn(text, fn, ghost) { return h("button", {type: "button", class: "btn " + (ghost ? "ghost" : ""), onclick: fn, text: text, style: "height:44px"}); }

/* ---------- toast ---------- */
var toastT = null;
function toast(msg) {
  var t = $("toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("on"); }, 3200);
}

/* ---------- roles & names ---------- */
function partnerRole() { return ME.role === "a" ? "b" : "a"; }
function nameOfRole(r) { var n = (S.settings.names || {})[r]; return n || (r === "a" ? "هو" : "هي"); }
function roleOfEmail(em) { var m = S.members.filter(function (x) { return (x.email || "").toLowerCase() === (em || "").toLowerCase(); })[0]; return m ? m.role : null; }
function whoLabel(em) { var r = roleOfEmail(em); if (!r) return "حدا"; return r === ME.role ? "أنا" : nameOfRole(r); }
function ownLabel(o) { if (o === "us") return "نحنا"; return o === ME.role ? "أنا" : nameOfRole(o); }

/* ---------- derived data ---------- */
function stepsSorted() { return S.steps.slice().sort(function (a, b) { return (a.pos - b.pos) || String(a.title).localeCompare(b.title); }); }
function tasksOf(sid) {
  return S.tasks.filter(function (t) { return t.step_id === sid; }).sort(function (a, b) {
    var da = a.due || "9999-99", db = b.due || "9999-99";
    return da < db ? -1 : da > db ? 1 : ((a.pos || 0) - (b.pos || 0));
  });
}
function stats(p) { var a = tasksOf(p.id), d = a.filter(function (t) { return t.done; }).length; return {n: a.length, d: d}; }
function stepPast(p) { var s = stats(p); return (p.end_d && D(p.end_d) < NOW) || (s.n > 0 && s.d === s.n); }
function curStep() {
  var a = stepsSorted();
  for (var i = 0; i < a.length; i++) { if (!stepPast(a[i])) return a[i]; }
  return a[a.length - 1];
}
function stepIdx(p) { if (!p.end_d) return -1; var b = baseYM(), e = D(p.end_d), i = (e.getFullYear() - b.y) * 12 + (e.getMonth() + 1 - b.m); return (i < 0 || i > 39) ? -1 : i; }

/* ---------- savings model ---------- */
function wedLines() { return S.lines.filter(function (l) { return l.grp === "wedding"; }).sort(function (a, b) { return a.pos - b.pos; }); }
function lineVal(l) { return l.m === "mahr" ? num(cfg("mahrAdv", 5000)) * num(cfg("jodUsd", 1.41)) : num(l.a); }
function target() { return wedLines().reduce(function (a, l) { return a + lineVal(l); }, 0) || 14100; }
function decSorted() { return S.decisions.slice().sort(function (a, b) { return (a.pos - b.pos) || String(a.title).localeCompare(b.title); }); }
function decOpts(d) {
  return String(d.opts || "").split("\n").map(function (ln) {
    if (!ln.trim()) return null;
    var p = ln.split("|");
    return {l: (p[0] || "").trim(), c: num(p[1]), n: p.slice(2).join("|").trim()};
  }).filter(Boolean);
}
function decCost(d) {
  var o = decOpts(d); if (!o.length) return 0;
  if (d.chosen >= 0 && o[d.chosen]) return o[d.chosen].c;
  return Math.max.apply(null, o.map(function (x) { return x.c; }));
}
function phase1() {
  var fixed = S.lines.filter(function (l) { return l.grp === "engage"; }).reduce(function (a, l) { return a + num(l.a); }, 0);
  var buf = num(cfg("bufferPct", 15)), hi = 0, lo = 0, n = 0, dn = 0;
  decSorted().forEach(function (d) {
    var o = decOpts(d); if (!o.length) return;
    var mx = Math.max.apply(null, o.map(function (x) { return x.c; })), mn = Math.min.apply(null, o.map(function (x) { return x.c; }));
    if (mx <= 0) return;
    n++;
    if (d.chosen >= 0 && o[d.chosen]) { dn++; hi += o[d.chosen].c; lo += o[d.chosen].c; } else { hi += mx; lo += mn; }
  });
  var k = 1 + buf / 100;
  return {fixed: fixed, dec: hi, buf: buf, bufAmt: (fixed + hi) * buf / 100, goal: (fixed + hi) * k, low: (fixed + lo) * k, decided: dn, total: n};
}
function model(F, post, rate) {
  var base = num(cfg("saveBase", 110)), fl = F / rate, bal = 0, out = [], ded = new Array(40).fill(0), kk = 1 + num(cfg("bufferPct", 15)) / 100;
  S.lines.forEach(function (l) { if (l.grp === "engage") ded[l.m ? mIdxYM(l.m) : 10] += num(l.a) * kk; });
  S.decisions.forEach(function (d) { var c = decCost(d); if (c > 0) ded[d.m ? mIdxYM(d.m) : 10] += c * kk; });
  for (var i = 0; i < 40; i++) {
    var add = i <= 3 ? base : (i <= 27 ? base + fl : post + fl * 0.5);
    bal += add - ded[i]; out.push(bal);
  }
  return out;
}
function cur() { return {F: +$("fl").value, post: +$("post").value, rate: +$("rate").value}; }
function actualSeries() {
  var m = new Array(40).fill(0);
  S.savings.forEach(function (l) { m[monthIdx(D(l.d))] += num(l.amt); });
  var c = 0; return m.map(function (v) { c += v; return c; });
}
function sumSav() { return S.savings.reduce(function (a, l) { return a + num(l.amt); }, 0); }

/* ---------- data layer ---------- */
function stamp(T, row) { if (T === "savings") row.added_by = row.added_by || ME.email; else row.updated_by = ME.email || "demo"; row.updated_at = new Date().toISOString(); return row; }
function applyLocal(T, type, row) {
  if (T === "settings") { if (type !== "DELETE") S.settings = row.data || {}; return; }
  if (T === "members") { return; }
  var arr = S[T], i = -1;
  for (var k = 0; k < arr.length; k++) if (arr[k].id === row.id) { i = k; break; }
  if (type === "DELETE") { if (i >= 0) arr.splice(i, 1); if (T === "steps") S.tasks = S.tasks.filter(function (t) { return t.step_id !== row.id; }); }
  else { if (i >= 0) arr[i] = Object.assign({}, arr[i], row); else arr.push(row); }
}
async function upsert(T, row) {
  stamp(T, row); applyLocal(T, "UPSERT", row); schedule();
  if (!sb) return;
  var r = await sb.from(T).upsert(row);
  if (r.error) { toast("ما انحفظ: " + r.error.message); reloadAll(); }
}
async function remove(T, id) {
  applyLocal(T, "DELETE", {id: id}); schedule();
  if (!sb) return;
  var r = await sb.from(T).delete().eq("id", id);
  if (r.error) { toast("ما انحذف: " + r.error.message); reloadAll(); }
}
async function saveSettings(patch) {
  S.settings = Object.assign({}, S.settings, patch); schedule();
  if (!sb) return;
  var r = await sb.from("settings").upsert({id: 1, data: S.settings, updated_by: ME.email, updated_at: new Date().toISOString()});
  if (r.error) { toast("ما انحفظ: " + r.error.message); reloadAll(); }
}
async function reloadAll() {
  if (!sb) return;
  var res = await Promise.all(TABLES.map(function (T) { return sb.from(T).select("*"); }).concat([sb.from("settings").select("*").eq("id", 1), sb.from("members").select("*")]));
  TABLES.forEach(function (T, i) { if (!res[i].error) S[T] = res[i].data || []; });
  var st = res[TABLES.length]; if (!st.error) S.settings = (st.data && st.data[0] && st.data[0].data) || {};
  var mb = res[TABLES.length + 1]; if (!mb.error) S.members = mb.data || [];
  loaded = true; schedule();
}
function subscribe() {
  if (!sb || chan) return;
  chan = sb.channel("plan-live");
  TABLES.concat(["settings"]).forEach(function (T) {
    chan.on("postgres_changes", {event: "*", schema: "public", table: T}, function (pl) {
      var row = pl.eventType === "DELETE" ? pl.old : pl.new;
      if (T === "settings") { if (pl.new) S.settings = pl.new.data || {}; }
      else applyLocal(T, pl.eventType === "DELETE" ? "DELETE" : "UPSERT", row);
      var by = row && (row.updated_by || row.added_by);
      if (by && by.toLowerCase() !== ME.email.toLowerCase()) toast("تحديث جديد من " + whoLabel(by));
      schedule();
    });
  });
  chan.subscribe(function (status) { online = (status === "SUBSCRIBED"); updateConn(); });
}
function updateConn() { var c = $("conn"); if (!c) return; c.textContent = DEMO ? "تجريبي" : (online ? "مباشر" : "غير متصل"); c.className = "conn " + (DEMO ? "" : (online ? "ok" : "bad")); }

/* ---------- render scheduling ---------- */
var rq = false;
function schedule() { if (rq) return; rq = true; requestAnimationFrame(function () { rq = false; renderAll(); }); }
function renderAll() {
  if (!loaded) return;
  renderHome(); renderPlan(); renderDecide(); renderMoney(); renderVerify(); updateConn();
  $("editTgl").setAttribute("aria-pressed", editMode ? "true" : "false"); $("editTgl").textContent = editMode ? "تم" : "تعديل";
  document.body.classList.toggle("editing", editMode);
}

/* ---------- common pieces ---------- */
function checkItem(t, opts) {
  opts = opts || {};
  var inp = h("input", {type: "checkbox", "aria-label": t.txt, onchange: function () {
    upsert("tasks", Object.assign({}, t, {done: inp.checked, done_by: inp.checked ? ME.email : null}));
  }});
  inp.checked = !!t.done;
  var tt = h("span", {class: "tt"}, [t.txt]);
  if (t.due) {
    var stp = S.steps.filter(function (x) { return x.id === t.step_id; })[0], flex = !(stp && stp.end_d);
    var di = ymInfo(t.due, flex), sm = h("small", {text: di.text});
    if (!flex && di.end < NOW && !t.done) sm.className = "late";
    tt.appendChild(sm);
  }
  var it = h("div", {class: "it"}, [h("label", null, [inp, tt]), h("span", {class: "own " + (t.own === "us" ? "us" : t.own === ME.role ? "me" : "her"), text: ownLabel(t.own)})]);
  if (opts.manage && editMode) {
    it.appendChild(tool("تعديل المهمة", P_EDIT, function () { editTask(t); }));
    it.appendChild(tool("حذف المهمة", P_DEL, function () { remove("tasks", t.id); }));
  }
  return it;
}
function emptySeedCard() {
  var c = h("div", {class: "card"}, [h("h2", {text: "الخطة فاضية"}), h("p", {class: "mut", text: "ما في بيانات بعد. حمّل الخطة الجاهزة مرة وحدة، وبعدين عدّل عليها براحتك."}), h("div", {style: "margin-top:12px"}, [h("button", {type: "button", class: "btn", id: "seedBtn", onclick: seed, text: "تحميل الخطة الجاهزة"})])]);
  return c;
}
async function seed() {
  if (!DEF) { toast("ما في خطة جاهزة للتحميل. الخطة محمّلة مسبقاً."); return; }
  var b = $("seedBtn"); if (b) { b.disabled = true; b.textContent = "عم يتحمّل..."; }
  var ts = new Date().toISOString(), by = ME.email || "demo";
  function wrap(a) { return a.map(function (r) { return Object.assign({}, r, {updated_by: by, updated_at: ts}); }); }
  if (!sb) { DEF.steps.forEach(function (r) { applyLocal("steps", "UPSERT", r); }); DEF.tasks.forEach(function (r) { applyLocal("tasks", "UPSERT", r); }); DEF.verify.forEach(function (r) { applyLocal("verify", "UPSERT", r); }); DEF.miles.forEach(function (r) { applyLocal("miles", "UPSERT", r); }); DEF.lines.forEach(function (r) { applyLocal("lines", "UPSERT", r); }); (DEF.decisions || []).forEach(function (r) { applyLocal("decisions", "UPSERT", r); }); S.settings = DEF.settings; schedule(); return; }
  var errs = [];
  for (var T of ["steps", "tasks", "verify", "miles", "lines"]) {
    var r = await sb.from(T).upsert(wrap(DEF[T]), {onConflict: "id", ignoreDuplicates: true});
    if (r.error) errs.push(T + ": " + r.error.message);
  }
  var sr = await sb.from("settings").upsert({id: 1, data: DEF.settings, updated_by: by, updated_at: ts}, {onConflict: "id", ignoreDuplicates: true});
  if (sr.error) errs.push("settings: " + sr.error.message);
  if (errs.length) toast("صار خطأ: " + errs[0]);
  await reloadAll();
}

/* ---------- HOME ---------- */
function lastEditText() {
  var best = null;
  TABLES.forEach(function (T) { S[T].forEach(function (r) { var by = r.updated_by || r.added_by; if (by && r.updated_at && (!best || r.updated_at > best.at)) best = {at: r.updated_at, by: by}; }); });
  if (!best) return "";
  var mins = Math.max(0, Math.round((Date.now() - new Date(best.at).getTime()) / 60000));
  var ago = mins < 1 ? "هلأ" : mins < 60 ? "قبل " + mins + " دقيقة" : mins < 1440 ? "قبل " + Math.round(mins / 60) + " ساعة" : "قبل " + Math.round(mins / 1440) + " يوم";
  return "آخر تعديل: " + whoLabel(best.by) + " · " + ago;
}
function renderHome() {
  $("todayD").textContent = AR_DAY[NOW.getDay()] + ", " + NOW.getDate() + " " + AR_MON[NOW.getMonth()] + " " + NOW.getFullYear();
  $("lastEdit").textContent = lastEditText();
  var box = $("homeDyn"); box.replaceChildren();
  var steps = stepsSorted();
  if (!steps.length) { box.appendChild(emptySeedCard()); return; }
  var p = curStep(), s = stats(p), pc = s.n ? Math.round(s.d / s.n * 100) : 0;
  box.appendChild(h("div", {class: "hero"}, [
    h("span", {class: "lbl", text: "أنت هلأ بالخطوة"}),
    h("h2", {text: (steps.indexOf(p) + 1) + ". " + p.title}),
    h("p", {class: "desc", text: p.goal}),
    h("div", {class: "jr"}, [h("div", {class: "t"}, [h("span", {text: "مهام الخطوة: " + s.d + " من " + s.n}), h("span", {class: "tn", text: pc + "%"})]), h("div", {class: "bar"}, [h("i", {style: "width:" + pc + "%"})])]),
    h("div", {class: "endl"}, [h("b", {text: "تنتهي لما"}), h("span", {text: p.done_txt || "-"})]),
    h("a", {class: "btn white", href: "#plan", text: "افتح الخطة"})
  ]));
  /* next tasks */
  var nxt = [];
  outer: for (var i = steps.indexOf(p); i < steps.length; i++) {
    var ts = tasksOf(steps[i].id);
    for (var k = 0; k < ts.length; k++) { if (!ts[k].done) { nxt.push(ts[k]); if (nxt.length >= 3) break outer; } }
  }
  var chk = h("div", {class: "chk"});
  if (!nxt.length) chk.appendChild(h("div", {class: "empty", text: "ما في شي ضاغط 🎉"}));
  nxt.forEach(function (t) { chk.appendChild(checkItem(t)); });
  box.appendChild(h("div", {class: "card"}, [h("div", {class: "between", style: "margin-bottom:6px"}, [h("h2", {style: "margin:0", text: "اعمل هلأ"}), chip("الخطوة " + (steps.indexOf(p) + 1))]), chk]));
  /* steps list */
  var sl = h("div");
  steps.forEach(function (q, qi) {
    var past = stepPast(q), isNow = q === p && !past, st2 = stats(q);
    sl.appendChild(h("button", {type: "button", class: "srow " + (past ? "past" : isNow ? "now" : ""), onclick: function () { openSet["ph-" + q.id] = true; go("plan", "ph-" + q.id); }}, [
      h("span", {class: "nb", text: past ? "✓" : String(qi + 1)}),
      h("span", {class: "t"}, [q.title, h("small", {text: q.when_txt || ""})]),
      chip(past ? "تمت" : isNow ? "الآن" : st2.d + "/" + st2.n, past ? "ok" : isNow ? "sol" : "")
    ]));
  });
  box.appendChild(h("div", {class: "card"}, [h("h2", {text: "الخطوات بالترتيب"}), sl]));
  /* savings snapshot (phase 1) */
  var P1 = phase1(), act = sumSav(), pc2 = Math.max(0, Math.min(100, P1.goal ? act / P1.goal * 100 : 0));
  var ring = '<svg viewBox="0 0 92 92" aria-hidden="true"><circle class="bg" cx="46" cy="46" r="38"/><circle class="fg" cx="46" cy="46" r="38" stroke-dasharray="238.76" stroke-dashoffset="' + (238.76 * (1 - pc2 / 100)).toFixed(1) + '"/></svg>';
  var rg = h("div", {class: "ring", html: ring}); rg.appendChild(h("b", {class: "tn", text: Math.round(pc2) + "%"}));
  box.appendChild(h("div", {class: "card"}, [
    h("div", {class: "between", style: "margin-bottom:12px"}, [h("h2", {style: "margin:0", text: "ادخار المرحلة الأولى"}), chip("قررتوا " + P1.decided + "/" + P1.total, P1.total && P1.decided === P1.total ? "ok" : "warn")]),
    h("div", {class: "moneyrow"}, [rg, h("div", {style: "min-width:0"}, [
      h("div", {class: "tn", style: "font-size:22px;font-weight:800;line-height:1.2", text: fmt(act) + " $"}),
      h("div", {class: "mut sm", text: "من هدف " + fmt(P1.goal) + " $ (سفرك + الخطبة)"}),
      h("div", {class: "sm", style: "margin-top:6px", text: "الهدف الكامل عند الزواج: " + fmt(target()) + " $"})])])
  ]));
  /* details */
  var adv = num(cfg("mahrAdv", 5000)), def = num(cfg("mahrDef", 5000)), jod = num(cfg("jodUsd", 1.41));
  var boxes = h("div", {class: "grid2"}, [
    bx("المهر", fmt(adv + def) + " دينار", fmt(adv) + " مقدّم + " + fmt(def) + " مؤخّر"),
    bx("المقدّم بالدولار", "≈ " + fmt(adv * jod) + " $", "يُدفع عند العقد"),
    bx("فريلانس مستهدف", cfg("freeTxt", "15–20 ألف"), "ليرة شهرياً"),
    bx("الدخل للعيش معاً", cfg("multTxt", "≈ 2.5×"), "من الحد الأدنى"),
    bx("هدف المرحلة الأولى", "≈ " + fmt(phase1().goal) + " $", "سفرك + الخطبة"),
    bx("هامش الطوارئ", fmt(num(cfg("bufferPct", 15))) + "%", "فوق كل التكاليف")
  ]);
  var ml = h("div");
  S.miles.slice().sort(function (a, b) { return a.d < b.d ? -1 : 1; }).forEach(function (m) {
    var d = D(m.d), n = dayDiff(NOW, d);
    var row = h("div", {class: "item"}, [h("div", null, [h("div", {text: m.txt}), h("div", {class: "sm mut", text: arDate(d)})]), chip(n > 0 ? "بعد " + fmt(n) + " يوم" : n === 0 ? "اليوم" : "مضى")]);
    if (editMode) { row.appendChild(tool("تعديل", P_EDIT, function () { editMile(m); })); row.appendChild(tool("حذف", P_DEL, function () { remove("miles", m.id); })); }
    ml.appendChild(row);
  });
  var det = h("details", {class: "more", id: "d-home"}, [h("summary", null, ["تفاصيل أكتر", h("span", {class: "caret"})]),
    h("div", {class: "body"}, [
      h("div", null, [h("h3", {style: "margin-bottom:10px", text: "الأرقام الأساسية"}), boxes, editMode ? h("div", {style: "margin-top:10px"}, [actionBtn("تعديل الأرقام والأسماء", editSettings, true)]) : null]),
      h("div", {class: "sub"}, [h("h3", {style: "margin-bottom:6px", text: "مواعيد كبيرة"}), ml, editMode ? h("div", {style: "margin-top:10px"}, [actionBtn("＋ موعد", function () { editMile(null); }, true)]) : null])
    ])]);
  keepOpen(det, "d-home"); box.appendChild(det);
}
function bx(k, v, s) { return h("div", {class: "box"}, [h("div", {class: "k", text: k}), h("div", {class: "v tn", text: v}), h("div", {class: "s", text: s})]); }
function keepOpen(d, id) { d.open = !!openSet[id]; d.addEventListener("toggle", function () { openSet[id] = d.open; }); }

/* ---------- PLAN ---------- */
function renderPlan() {
  var box = $("planDyn"); box.replaceChildren();
  var steps = stepsSorted();
  if (!steps.length) { box.appendChild(emptySeedCard()); if (editMode) box.appendChild(actionBtn("＋ خطوة جديدة", function () { editStep(null); })); return; }
  var p = curStep(), s = stats(p), idx = steps.indexOf(p);
  box.appendChild(h("div", {class: "hero"}, [
    h("span", {class: "lbl", text: "الخطوة الحالية"}),
    h("div", {class: "bigrow"}, [h("b", {class: "big", text: String(idx + 1)}), h("span", {text: "من " + steps.length})]),
    h("h2", {text: p.title}),
    h("p", {class: "desc", text: s.d + " من " + s.n + " مهام" + (lastMile() ? " · أبعد موعد ثابت (" + arDate(D(lastMile())) + ") بعد " + fmt(Math.max(0, dayDiff(NOW, D(lastMile())))) + " يوم" : "")}),
    h("button", {type: "button", class: "btn white", onclick: function () { editTask(null, p.id); }, text: "مهمة جديدة"})
  ]));
  var sp = h("div", {class: "stepper"});
  steps.forEach(function (q, i) {
    var past = stepPast(q), isNow = q === p && !past;
    sp.appendChild(h("button", {type: "button", class: "sp " + (past ? "past" : isNow ? "now" : ""), "aria-label": "الخطوة " + (i + 1) + ": " + q.title, onclick: function () { openSet["ph-" + q.id] = true; renderPlan(); var d = $("ph-" + q.id); if (d) d.scrollIntoView({behavior: reduce() ? "auto" : "smooth", block: "start"}); }}, [h("b", {text: String(i + 1)})]));
    if (i < steps.length - 1) sp.appendChild(h("span", {class: "cn" + (past ? " past" : "")}));
  });
  box.appendChild(h("div", {class: "card"}, [sp, h("div", {class: "stnow", text: "الخطوة " + (idx + 1) + ": " + p.title})]));
  var plan = (function () { var c = cur(); return model(c.F, c.post, c.rate); })();
  var list = h("div", {style: "display:flex;flex-direction:column;gap:12px"});
  steps.forEach(function (q, qi) {
    var past = stepPast(q), isNow = q === p && !past, st2 = stats(q), ts = tasksOf(q.id);
    var d = h("details", {class: "st " + (past ? "past" : isNow ? "now" : ""), id: "ph-" + q.id});
    d.open = (("ph-" + q.id) in openSet) ? !!openSet["ph-" + q.id] : isNow;
    d.addEventListener("toggle", function () { openSet["ph-" + q.id] = d.open; });
    d.appendChild(h("summary", null, [h("span", {class: "nb", text: String(qi + 1)}), h("span", {class: "st-t"}, [h("h3", {text: q.title}), h("span", {class: "w", text: q.when_txt || ""})]), chip(st2.d + " / " + st2.n), h("span", {class: "caret"})]));
    var ch = h("div", {class: "chk"});
    if (!ts.length) ch.appendChild(h("div", {class: "empty", text: 'ما في مهام بهالخطوة.'}));
    ts.forEach(function (t) { ch.appendChild(checkItem(t, {manage: true})); });
    var bodyKids = [
      h("p", {class: "goal", text: q.goal || ""}),
      h("div", {class: "sech", text: "شو نعمل، بالترتيب"}), ch,
      h("div", {class: "endbox"}, [h("b", {text: "تنتهي لما"}), q.done_txt || "-", h("div", {class: "fb"}, [h("b", {text: "وإذا ما صار: "}), q.fb || "-"])]),
      stepIdx(q) >= 0 ? h("div", {class: "moneyline"}, [h("span", {text: "الرصيد المتوقع بنهاية الخطوة"}), h("b", {class: "tn", text: fmt(plan[stepIdx(q)]) + " $"})]) : (qi === 0 ? h("div", {class: "moneyline"}, [h("span", {text: "ادخارنا / هدف سفرك + الخطبة"}), h("b", {class: "tn", text: fmt(sumSav()) + " / " + fmt(phase1().goal) + " $"})]) : null),
      h("div", {class: "bar"}, [h("i", {style: "width:" + (st2.n ? st2.d / st2.n * 100 : 0) + "%"})])
    ];
    if (editMode) bodyKids.push(h("div", {class: "row"}, [actionBtn("＋ مهمة", function () { editTask(null, q.id); }, true), actionBtn("تعديل الخطوة", function () { editStep(q); }, true)]));
    d.appendChild(h("div", {class: "body"}, bodyKids));
    list.appendChild(d);
  });
  box.appendChild(list);
  if (editMode) box.appendChild(actionBtn("＋ خطوة جديدة", function () { editStep(null); }));
  box.appendChild(h("p", {class: "mut sm", style: "padding:0 4px"}, [h("span", {class: "own me", style: "margin-inline-end:4px", text: "أنا"}), h("span", {class: "own her", style: "margin-inline-end:4px", text: nameOfRole(partnerRole())}), h("span", {class: "own us", style: "margin-inline-end:4px", text: "نحنا"}), " مين مسؤول. المهام مرتبة حسب الموعد. الخطوات المرنة (بدون تاريخ) مواعيدها تقريبية، والأحمر بس للخطوات الثابتة."]));
}
function lastMile() { var m = S.miles.slice().sort(function (a, b) { return a.d < b.d ? 1 : -1; })[0]; return m ? m.d : null; }

/* ---------- MONEY ---------- */
function chart(plan, act) {
  var T = target(), W = 640, H = 260, L = 48, R = 12, Tp = 14, B = 30, pw = W - L - R, ph = H - Tp - B;
  var mx = Math.max(T * 1.2, Math.max.apply(null, plan) * 1.08, Math.max.apply(null, act) * 1.08);
  var x = function (i) { return L + pw * i / 39; }, y = function (v) { return Tp + ph * (1 - Math.max(0, v) / mx); };
  var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg">';
  for (var g = 0; g <= 4; g++) { var v = mx * g / 4; s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + (Math.round(v / 100) / 10) + 'k</text>'; }
  [0, 10, 27, 39].forEach(function (i) { s += '<text x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + ymLabel(i, true) + '</text>'; });
  var G1 = phase1().goal;
  if (G1 > 0) s += '<line class="tg1" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(G1) + '" y2="' + y(G1) + '"/><text class="tl-1" x="' + (L + 6) + '" y="' + (y(G1) - 6) + '">المرحلة 1: ' + fmt(G1) + ' $</text>';
  var pts = plan.map(function (v, i) { return x(i).toFixed(1) + "," + y(v).toFixed(1); }).join(" ");
  s += '<line class="tgt" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(T) + '" y2="' + y(T) + '"/><text class="tl-t" x="' + (L + 6) + '" y="' + (y(T) - 6) + '">الهدف ' + fmt(T) + ' $</text>';
  s += '<polyline class="ln" points="' + pts + '"/><text x="' + (x(39) - 6) + '" y="' + (y(plan[39]) - 10) + '" text-anchor="end">' + fmt(plan[39]) + ' $</text>';
  if (S.savings.length) {
    var cm = Math.min(39, monthIdx(NOW)), ap = [];
    for (var i = 0; i <= cm; i++) ap.push(x(i).toFixed(1) + "," + y(act[i]).toFixed(1));
    s += '<polygon class="ar" points="' + x(0) + "," + y(0) + " " + ap.join(" ") + " " + x(cm) + "," + y(0) + '"/><polyline class="act" points="' + ap.join(" ") + '"/><circle class="dot" cx="' + x(cm) + '" cy="' + y(act[cm]) + '" r="5"/>';
  }
  $("chart").innerHTML = s + "</svg>";
}
function tableOf(heads, rows) {
  var thead = h("thead", null, [h("tr", null, heads.map(function (t, i) { return h("th", {class: i ? "n" : "", text: t}); }))]);
  return h("div", {class: "tw"}, [h("table", null, [thead, h("tbody", null, rows)])]);
}
function lineRow(l, cells) {
  var tr = h("tr", null, cells.map(function (c, i) { return h("td", {class: i ? "n tn" : "", text: c}); }));
  if (editMode) {
    var td = h("td", {class: "n"}); td.appendChild(tool("تعديل", P_EDIT, function () { editLine(l.grp, l); })); td.appendChild(tool("حذف", P_DEL, function () { remove("lines", l.id); })); tr.appendChild(td);
  }
  return tr;
}
function grpLines(g) { return S.lines.filter(function (l) { return l.grp === g; }).sort(function (a, b) { return a.pos - b.pos; }); }
function addLineBtn(g) { return editMode ? h("div", {style: "margin-top:8px"}, [actionBtn("＋ سطر", function () { editLine(g, null); }, true)]) : null; }
function plainRow(cells) {
  var tr = h("tr", null, cells.map(function (c, i) { return h("td", {class: i ? "n tn" : "", text: c}); }));
  if (editMode) tr.appendChild(h("td"));
  return tr;
}
function phase1Table() {
  var P = phase1(), rows = grpLines("engage").map(function (l) { return lineRow(l, [l.label + (l.m ? " (" + AR_MON[+l.m.slice(5, 7) - 1] + " " + l.m.slice(0, 4) + ")" : ""), fmt(num(l.a))]); });
  decSorted().forEach(function (d) {
    var o = decOpts(d), mx = o.length ? Math.max.apply(null, o.map(function (x) { return x.c; })) : 0;
    if (mx <= 0) return;
    var ch = d.chosen >= 0 && o[d.chosen];
    rows.push(plainRow([d.title + (ch ? ": " + ch.l : " (لسا ما قررتوا، محسوب الأغلى)"), fmt(decCost(d))]));
  });
  rows.push(plainRow(["هامش طوارئ " + P.buf + "%", fmt(P.bufAmt)]));
  var tot = h("tr", {class: "tot"}, [h("td", {text: "المجموع"}), h("td", {class: "n tn", text: fmt(P.goal)})]);
  if (editMode) tot.appendChild(h("td"));
  rows.push(tot);
  return tableOf(["البند", "$"].concat(editMode ? [""] : []), rows);
}
function decisionCard(d) {
  var o = decOpts(d), cost = decCost(d), isDone = d.chosen >= 0 && o[d.chosen];
  var head = h("div", {class: "between", style: "margin-bottom:6px"}, [h("h3", {text: d.title}), h("div", {style: "display:flex;gap:4px;align-items:center"}, [chip(isDone ? "تم القرار" : "لسا", isDone ? "ok" : "warn")].concat(editMode ? [tool("تعديل القرار", P_EDIT, function () { editDecision(d); })] : []))]);
  var list = h("div", {class: "decs", role: "radiogroup", "aria-label": d.title});
  o.forEach(function (op, i) {
    var sel = d.chosen === i;
    list.appendChild(h("button", {type: "button", class: "opt", role: "radio", "aria-checked": sel ? "true" : "false", onclick: function () { upsert("decisions", Object.assign({}, d, {chosen: sel ? -1 : i})); }}, [
      h("span", {class: "rd"}), h("span", {class: "ol"}, [h("b", {text: op.l}), op.n ? h("small", {text: op.n}) : null]), h("span", {class: "oc tn", text: op.c ? fmt(op.c) + " $" : "0"})]));
  });
  var kids = [head, d.question ? h("p", {class: "mut", style: "margin-bottom:10px", text: d.question}) : null, list];
  if (cost > 0) kids.push(h("div", {class: "moneyline", style: "margin-top:10px"}, [h("span", {text: isDone ? "المعتمد" : "ما قررتوا: محسوب الأغلى"}), h("b", {class: "tn", text: fmt(cost) + " $"})]));
  if (d.note) kids.push(h("div", {class: "noteb", style: "margin-top:10px"}, [h("p", {text: d.note})]));
  return h("div", {class: "card", id: "dc-" + d.id}, kids);
}
function renderDecide() {
  var P = phase1(), act = sumSav(), pc = Math.max(0, Math.min(100, P.goal ? act / P.goal * 100 : 0));
  var top = $("decideTop"); top.replaceChildren();
  top.appendChild(h("div", {class: "hero"}, [
    h("span", {class: "lbl", text: "هدف المرحلة الأولى (سفرك + الخطبة)"}),
    h("div", {class: "bigrow"}, [h("b", {class: "big", text: fmt(P.goal)}), h("span", {text: "دولار"})]),
    h("h2", {text: "قررتوا " + P.decided + " من " + P.total + " قرارات"}),
    h("p", {class: "desc", text: "لو اخترتوا الأرخص بكل قرار ≈ " + fmt(P.low) + " $. فيه هامش طوارئ " + P.buf + "%."}),
    h("div", {class: "jr"}, [h("div", {class: "t"}, [h("span", {text: "ادخرنا " + fmt(act) + " $"}), h("span", {class: "tn", text: Math.round(pc) + "%"})]), h("div", {class: "bar"}, [h("i", {style: "width:" + pc + "%"})])]),
    h("button", {type: "button", class: "btn white", onclick: editSaving, text: "سجّل ادخار"})
  ]));
  var dyn = $("decideDyn"); dyn.replaceChildren();
  var ds = decSorted();
  if (!ds.length) dyn.appendChild(h("div", {class: "card"}, [h("p", {class: "mut", text: "ما في قرارات لسا."})]));
  ds.forEach(function (d) { dyn.appendChild(decisionCard(d)); });
  if (editMode) dyn.appendChild(actionBtn("＋ قرار جديد", function () { editDecision(null); }));
  dyn.appendChild(h("div", {class: "card"}, [h("h2", {text: "تفصيل مصاريف المرحلة الأولى"}), phase1Table(), addLineBtn("engage"), h("p", {class: "mut sm", style: "margin-top:8px", text: "القرار اللي ما انحسم بيتحسب بأغلى خيار فيه، حتى ما نتفاجأ. أرقام السفر تقديرية، بدّلوها بأسعار حقيقية."})]));
  var uni = grpLines("uni").map(function (l) {
    var tr = h("tr", null, [h("td", {text: l.label}), h("td", {text: l.a}), h("td", {text: l.b})]);
    if (editMode) { var td = h("td"); td.appendChild(tool("تعديل", P_EDIT, function () { editLine("uni", l); })); td.appendChild(tool("حذف", P_DEL, function () { remove("lines", l.id); })); tr.appendChild(td); }
    return tr;
  });
  dyn.appendChild(h("div", {class: "card"}, [h("h2", {text: "خطة مع جدول الجامعة"}), h("p", {class: "mut sm", style: "margin-bottom:8px", text: "مواعيد تقريبية. تأكدوا من تقويم الجامعة الرسمي وقسم الهندسة المدنية."}), tableOf(["الفترة", "الوضع", "شو نعمل"].concat(editMode ? [""] : []), uni), addLineBtn("uni")]));
}
function renderMoney() {
  var c = cur(), plan = model(c.F, c.post, c.rate), act = actualSeries(), T = target();
  $("flO").textContent = fmt(c.F) + " ل.ت"; $("postO").textContent = fmt(c.post) + " $"; $("rateO").textContent = c.rate;
  var gap = plan[39] - T, sg = (gap >= 0 ? "+" : "−") + fmt(Math.abs(gap));
  $("m29").textContent = fmt(plan[27]); $("m30").textContent = fmt(plan[39]); $("m3").textContent = sg;
  $("l29").textContent = "متوقع " + ymLabel(27) + " ($)"; $("l30").textContent = "متوقع " + ymLabel(39) + " ($)";
  $("gapTile").className = "stat " + (gap >= 0 ? "ok" : gap > -1500 ? "warn" : "bad");
  chart(plan, act);
  var started = NOW >= startDate(), planNow = started ? plan[monthIdx(NOW)] : 0, total = sumSav(), diff = total - planNow, P1 = phase1();
  var top = $("moneyTop"); top.replaceChildren();
  top.appendChild(h("div", {class: "hero"}, [
    h("span", {class: "lbl", text: "ادّخرنا فعلياً"}),
    h("div", {class: "bigrow"}, [h("b", {class: "big", text: fmt(total)}), h("span", {text: "دولار"})]),
    h("h2", {text: !started ? "لسا ما بلّشنا حسب الخط" : (diff >= 0 ? "قدّام الخطة بـ " : "ورا الخطة بـ ") + fmt(Math.abs(diff)) + " $"}),
    h("p", {class: "desc", text: (started ? "المخطط لهالشهر: " + fmt(planNow) + " $" : "خط الخطة بيبدأ من " + ymLabel(0) + " (بتغيّروه من الأرقام الأساسية).") + " · هدف المرحلة الأولى: " + fmt(P1.goal) + " $"}),
    h("button", {type: "button", class: "btn white", onclick: editSaving, text: "سجّل ادخار"})
  ]));
  var dyn = $("moneyDyn"); dyn.replaceChildren();
  /* log */
  var lg = h("div");
  var arr = S.savings.slice().sort(function (a, b) { return a.d < b.d ? 1 : -1; });
  if (!arr.length) lg.appendChild(h("div", {class: "empty"}, ["ما سجلنا شي لسا.", h("br"), h("span", {class: "sm", text: "أول ما توفّروا، سجّلوه وبيطلع على الرسم."})]));
  arr.forEach(function (l) {
    var d = D(l.d);
    var row = h("div", {class: "item"}, [h("div", null, [h("div", {class: "tn", style: "font-weight:700", text: fmt(num(l.amt)) + " $"}), h("div", {class: "sm mut", text: d.getDate() + " " + AR_MON[d.getMonth()] + " " + d.getFullYear() + (l.added_by ? " · " + whoLabel(l.added_by) : "")})])]);
    if (editMode) row.appendChild(tool("حذف التسجيل", P_DEL, function () { remove("savings", l.id); }));
    lg.appendChild(row);
  });
  dyn.appendChild(h("div", {class: "card"}, [h("div", {class: "between", style: "margin-bottom:4px"}, [h("h2", {style: "margin:0", text: "سجل الادخار"}), chip(String(arr.length))]), lg]));
  /* details */
  var rows = [];
  [8000, 15000, 20000].forEach(function (F) {
    var m = model(F, c.post, c.rate), g = m[39] - T;
    rows.push(h("tr", null, [h("td", {class: "tn", text: fmt(F) + " ل.ت"}), h("td", {class: "n tn", text: fmt(m[27])}), h("td", {class: "n tn", text: fmt(m[39])}), h("td", {class: "n"}, [chip((g >= 0 ? "+" : "−") + fmt(Math.abs(g)), g >= 0 ? "ok" : g > -1500 ? "warn" : "bad")])]));
  });
  var adv = num(cfg("mahrAdv", 5000)), def = num(cfg("mahrDef", 5000)), jod = num(cfg("jodUsd", 1.41));
  var mahr = h("div", {class: "tw"}, [h("table", null, [h("tbody", null, [
    h("tr", null, [h("td", {text: "المجموع"}), h("td", {class: "n tn", text: fmt(adv + def) + " دينار"})]),
    h("tr", null, [h("td", {text: "المقدّم (عند العقد)"}), h("td", {class: "n tn", text: fmt(adv) + " دينار ≈ " + fmt(adv * jod) + " $"})]),
    h("tr", null, [h("td", {text: "المقدّم بالليرة (بالسعر المختار)"}), h("td", {class: "n tn", text: "≈ " + fmt(adv * jod * c.rate / 1000) + " ألف ل.ت"})]),
    h("tr", null, [h("td", {text: "المؤخّر (التزام قانوني، مو دفعة)"}), h("td", {class: "n tn", text: fmt(def) + " دينار"})])
  ])])]);
  var wed = wedLines().map(function (l) { return lineRow(l, [l.label, fmt(lineVal(l))]); });
  wed.push(h("tr", {class: "tot"}, [h("td", {text: "المجموع"}), h("td", {class: "n tn", text: fmt(T)})]));
  var mon = grpLines("monthly").map(function (l) { return lineRow(l, [l.label, l.a, l.b]); });
  var inf = grpLines("infl").map(function (l) { return lineRow(l, [l.label, l.a, l.b, l.c]); });
  var det = h("details", {class: "more", id: "d-money"}, [h("summary", null, ["تفاصيل أكتر", h("span", {class: "caret"})]),
    h("div", {class: "body"}, [
      h("div", null, [h("h3", {style: "margin-bottom:6px", text: "ثلاث حالات للفريلانس"}), tableOf(["الفريلانس", ymLabel(27), ymLabel(39), "الفرق"], rows)]),
      h("div", {class: "sub"}, [h("h3", {style: "margin-bottom:6px", text: "المهر"}), mahr, h("p", {class: "mut sm", style: "margin-top:6px", text: "الدينار مربوط بالدولار: 1 دينار ≈ " + jod + " $."}), editMode ? h("div", {style: "margin-top:8px"}, [actionBtn("تعديل الأرقام الأساسية", editSettings, true)]) : null]),
      h("div", {class: "sub"}, [h("h3", {style: "margin-bottom:6px", text: "المطلوب عند الزواج ($)"}), tableOf(["البند", "$"].concat(editMode ? [""] : []), wed), addLineBtn("wedding"),
        h("h3", {style: "margin:14px 0 6px", text: "مصاريف المرحلة الأولى: سفرك + الخطبة ($)"}), phase1Table(), addLineBtn("engage"), h("p", {class: "mut sm", style: "margin-top:6px", text: "السفر والحفلة والخواتم وكتب الكتاب بتنحسم من تبويب القرارات."})]),
      h("div", {class: "sub"}, [h("h3", {style: "margin-bottom:6px", text: "الميزانية الشهرية (ألف ليرة، أسعار اليوم)"}), tableOf(["البند", "اليوم", "معاً"].concat(editMode ? [""] : []), mon), addLineBtn("monthly")]),
      h("div", {class: "sub"}, [h("h3", {style: "margin-bottom:6px", text: "الدخل المطلوب مع الغلاء (ألف ليرة شهرياً)"}), tableOf(["السنة", "الاحتياج", "الحد الأدنى", "الفجوة"].concat(editMode ? [""] : []), inf), addLineBtn("infl"),
        h("p", {class: "mut sm", style: "margin-top:6px", text: "دخلكم الإجمالي لازم يكون حوالي 2.5 ضعف الحد الأدنى. راتب مهندس جديد (60–90 ألف بأسعار 2026) مع الفريلانس بيغطي معظمها."})]),
      h("div", {class: "sub"}, [h("h3", {style: "margin-bottom:6px", text: "افتراضات الأرقام"}), h("ul", {class: "pl sm mut"}, ["الدولار نهاية 2026 ≈ 50، ونهاية 2027 ≈ 57 (توقعات، مو رقم رسمي).", "الحد الأدنى 2027 ≈ 36 ألف (توقعات اللجنة، الرقم الرسمي لسا ما طلع).", "التضخم المفترض: 28% ثم 22% ثم 18% ثم 15%.", "ادخار الراتب لحاله ≈ " + fmt(num(cfg("saveBase", 110))) + " $ شهرياً (قابل للتعديل).", "راجعوا الأرقام كل 3 شهور، وادخروا بالدولار أو الذهب مو بالليرة."].map(function (t) { return h("li", {text: t}); }))])
    ])]);
  keepOpen(det, "d-money"); dyn.appendChild(det);
}

/* ---------- VERIFY ---------- */
var VST = [["غير مؤكد", "warn"], ["قيد السؤال", ""], ["تم التأكد", "ok"]];
function renderVerify() {
  var arr = S.verify.slice().sort(function (a, b) { return a.pos - b.pos; });
  var done = arr.filter(function (v) { return v.status === 2; }).length;
  var top = $("verifyTop"); top.replaceChildren();
  top.appendChild(h("div", {class: "hero"}, [
    h("span", {class: "lbl", text: "ملفات مؤكدة"}),
    h("div", {class: "bigrow"}, [h("b", {class: "big tn", text: String(done)}), h("span", {text: "من " + arr.length + " ملفات"})]),
    h("h2", {text: "اضغطوا على الحالة لتغييرها"}),
    h("p", {class: "desc", text: "غير مؤكد ← قيد السؤال ← تم التأكد. والجواب بالملاحظات."}),
    h("button", {type: "button", class: "btn white", text: "ابدأ بأول ملف", onclick: function () { var t = arr.filter(function (v) { return v.status < 2; })[0] || arr[0]; var el = t && $("vc-" + t.id); if (el) el.scrollIntoView({behavior: reduce() ? "auto" : "smooth", block: "start"}); }})
  ]));
  var box = $("verifyDyn"); box.replaceChildren();
  if (!arr.length && !S.steps.length) box.appendChild(emptySeedCard());
  arr.forEach(function (v) {
    var head = h("div", {class: "between", style: "margin-bottom:10px"}, [h("h3", {text: v.title}),
      h("button", {type: "button", class: "chip chipbtn " + VST[v.status || 0][1], "aria-label": "الحالة: " + VST[v.status || 0][0] + ". اضغط للتغيير", text: VST[v.status || 0][0], onclick: function () { upsert("verify", Object.assign({}, v, {status: ((v.status || 0) + 1) % 3})); }})]);
    var ul = h("ul", {class: "pl", style: "margin-bottom:12px"}, String(v.points || "").split("\n").filter(Boolean).map(function (t) { return h("li", {text: t}); }));
    var src = h("div", {class: "src", style: "margin-bottom:12px"});
    String(v.sources || "").split("\n").filter(Boolean).forEach(function (ln) {
      var i = ln.lastIndexOf("|"), t = (i > 0 ? ln.slice(0, i) : ln).trim(), u = (i > 0 ? ln.slice(i + 1) : "").trim();
      if (u.indexOf("https://") === 0) src.appendChild(h("a", {href: u, target: "_blank", rel: "noopener noreferrer", text: t}));
      else src.appendChild(h("span", {class: "sm mut", style: "display:block", text: t}));
    });
    var kids = [head, ul]; if (src.childNodes.length) kids.push(src);
    kids.push(h("div", {class: "noteb"}, [h("b", {class: "sm mut", text: "ملاحظتنا والجواب اللي عرفناه"}), h("p", {text: v.note || "لسا ما في ملاحظة."})]));
    var acts = [actionBtn("اكتب ملاحظة", function () { editVerify(v, true); }, true)];
    if (editMode) { acts.push(actionBtn("تعديل الملف", function () { editVerify(v, false); }, true)); }
    kids.push(h("div", {class: "row", style: "margin-top:10px"}, acts));
    box.appendChild(h("div", {class: "card vcard", id: "vc-" + v.id}, kids));
  });
  if (editMode) box.appendChild(actionBtn("＋ ملف جديد", function () { editVerify(null, false); }));
}

/* ---------- forms ---------- */
var formState = null;
function openForm(c) {
  formState = c; $("formTitle").textContent = c.title; $("formMsg").textContent = "";
  var body = $("formBody"); body.replaceChildren(); var els = {};
  c.fields.forEach(function (f, i) {
    var id = "f-" + i, el;
    if (f.type === "area") el = h("textarea", {class: "field area", id: id, rows: f.rows || 4, placeholder: f.ph || ""});
    else if (f.type === "select") el = h("select", {class: "field", id: id}, f.options.map(function (o) { return h("option", {value: o.v, text: o.l}); }));
    else el = h("input", {class: "field", id: id, type: f.type === "number" ? "number" : f.type || "text", inputmode: f.type === "number" ? "decimal" : null, step: f.type === "number" ? "any" : null, placeholder: f.ph || "", autocomplete: "off"});
    el.value = f.val == null ? "" : f.val; els[f.k] = el;
    body.appendChild(h("label", {class: "lbl2", for: id, text: f.label, style: i === 0 ? "margin-top:0" : ""}));
    body.appendChild(el); if (f.hint) body.appendChild(h("div", {class: "mut sm", style: "margin-top:4px", text: f.hint}));
  });
  c.els = els;
  var del = $("formDel"); del.hidden = !c.onDelete; del.textContent = "حذف"; del.dataset.armed = "";
  openSheet("sheetForm", "f-0");
}
function formVals() { var v = {}; Object.keys(formState.els).forEach(function (k) { v[k] = formState.els[k].value; }); return v; }
function ownOptions() { return [{v: ME.role, l: "أنا"}, {v: partnerRole(), l: nameOfRole(partnerRole())}, {v: "us", l: "نحنا"}]; }
function editTask(t, sid) {
  var steps = stepsSorted(); if (!steps.length) { toast("ضيف خطوة أول."); return; }
  openForm({title: t ? "تعديل المهمة" : "مهمة جديدة", fields: [
    {k: "txt", label: "شو المهمة؟", val: t ? t.txt : "", ph: "مثلاً: أتصل بمكتب الترجمة"},
    {k: "step_id", label: "لأي خطوة؟", type: "select", options: steps.map(function (s, i) { return {v: s.id, l: (i + 1) + ". " + s.title}; }), val: t ? t.step_id : (sid || curStep().id)},
    {k: "own", label: "مين مسؤول؟", type: "select", options: ownOptions(), val: t ? t.own : ME.role},
    {k: "due", label: "لأي شهر؟ (اختياري)", type: "month", val: t ? t.due : ""}],
    onSave: function (v) {
      if (!v.txt.trim()) return "اكتبوا نص المهمة.";
      upsert("tasks", {id: t ? t.id : uid(), step_id: v.step_id, txt: v.txt.trim(), own: v.own, due: v.due || "", done: t ? t.done : false, done_by: t ? t.done_by : null, pos: t ? t.pos : S.tasks.length});
      if (!t) openSet["ph-" + v.step_id] = true;
    },
    onDelete: t ? function () { remove("tasks", t.id); } : null});
}
function editStep(p) {
  openForm({title: p ? "تعديل الخطوة" : "خطوة جديدة", fields: [
    {k: "title", label: "اسم الخطوة", val: p ? p.title : ""},
    {k: "pos", label: "الترتيب (رقم)", type: "number", val: p ? p.pos : (S.steps.length + 1), hint: "الخطوات بتترتب حسب هالرقم."},
    {k: "when_txt", label: "الفترة (نص)", val: p ? p.when_txt : "", ph: "e.g. Mar – Jun 2027"},
    {k: "start_d", label: "بداية الخطوة", type: "date", val: p ? p.start_d : ""},
    {k: "end_d", label: "نهاية الخطوة", type: "date", val: p ? p.end_d : ""},
    {k: "goal", label: "الهدف", type: "area", rows: 2, val: p ? p.goal : ""},
    {k: "done_txt", label: "تنتهي لما", type: "area", rows: 3, val: p ? p.done_txt : ""},
    {k: "fb", label: "وإذا ما صار", type: "area", rows: 2, val: p ? p.fb : ""}],
    onSave: function (v) {
      if (!v.title.trim()) return "اكتبوا اسم الخطوة.";
      upsert("steps", {id: p ? p.id : uid(), pos: num(v.pos), title: v.title.trim(), when_txt: v.when_txt, start_d: v.start_d || null, end_d: v.end_d || null, goal: v.goal, done_txt: v.done_txt, fb: v.fb});
    },
    onDelete: p ? function () { remove("steps", p.id); } : null});
}
function editVerify(v, noteOnly) {
  var f = noteOnly ? [{k: "note", label: "ملاحظتنا والجواب اللي عرفناه", type: "area", rows: 6, val: v.note || ""},
    {k: "status", label: "الحالة", type: "select", options: VST.map(function (s, i) { return {v: String(i), l: s[0]}; }), val: String(v.status || 0)}] : [
    {k: "title", label: "العنوان", val: v ? v.title : ""},
    {k: "points", label: "النقاط (كل نقطة بسطر)", type: "area", rows: 6, val: v ? v.points : ""},
    {k: "sources", label: "المصادر (سطر لكل مصدر: العنوان | https://رابط)", type: "area", rows: 3, val: v ? v.sources : ""},
    {k: "status", label: "الحالة", type: "select", options: VST.map(function (s, i) { return {v: String(i), l: s[0]}; }), val: String(v ? v.status || 0 : 0)},
    {k: "note", label: "ملاحظة", type: "area", rows: 3, val: v ? v.note : ""},
    {k: "pos", label: "الترتيب (رقم)", type: "number", val: v ? v.pos : S.verify.length + 1}];
  openForm({title: noteOnly ? "ملاحظة: " + v.title : (v ? "تعديل الملف" : "ملف جديد"), fields: f,
    onSave: function (x) {
      if (noteOnly) { upsert("verify", Object.assign({}, v, {note: x.note, status: +x.status})); return; }
      if (!x.title.trim()) return "اكتبوا العنوان.";
      upsert("verify", {id: v ? v.id : uid(), title: x.title.trim(), points: x.points, sources: x.sources, status: +x.status, note: x.note, pos: num(x.pos)});
    },
    onDelete: (!noteOnly && v) ? function () { remove("verify", v.id); } : null});
}
function editMile(m) {
  openForm({title: m ? "تعديل الموعد" : "موعد جديد", fields: [{k: "txt", label: "شو الموعد؟", val: m ? m.txt : ""}, {k: "d", label: "التاريخ", type: "date", val: m ? m.d : ""}],
    onSave: function (v) { if (!v.txt.trim() || !v.d) return "اكتبوا النص واختاروا التاريخ."; upsert("miles", {id: m ? m.id : uid(), txt: v.txt.trim(), d: v.d}); },
    onDelete: m ? function () { remove("miles", m.id); } : null});
}
var LINE_DEF = {
  wedding: {t: "بند مطلوب عند الزواج", f: [["label", "البند"], ["a", "المبلغ ($)", "number"]]},
  engage: {t: "تكلفة خطبة", f: [["label", "البند"], ["a", "المبلغ ($)", "number"], ["m", "الشهر اللي بتنصرف فيه", "month"]]},
  monthly: {t: "بند ميزانية", f: [["label", "البند"], ["a", "اليوم"], ["b", "معاً"]]},
  infl: {t: "سطر الغلاء", f: [["label", "السنة"], ["a", "الاحتياج"], ["b", "الحد الأدنى"], ["c", "الفجوة"]]},
  uni: {t: "فترة دراسية", f: [["label", "الفترة"], ["a", "الوضع"], ["b", "شو نعمل"]]}
};
function editLine(g, l) {
  var d = LINE_DEF[g], mahr = l && l.m === "mahr";
  var fields = d.f.map(function (f) { return {k: f[0], label: f[1], type: f[2] || "text", val: l ? l[f[0]] : ""}; });
  if (mahr) fields = fields.filter(function (f) { return f.k !== "a"; });
  openForm({title: (l ? "تعديل: " : "جديد: ") + d.t, fields: fields,
    onSave: function (v) {
      if (!String(v.label || "").trim()) return "اكتبوا اسم البند.";
      var row = Object.assign({a: "", b: "", c: "", m: ""}, l || {}, v, {id: l ? l.id : uid(), grp: g, pos: l ? l.pos : (grpLines(g).length + 1)});
      upsert("lines", row);
    },
    onDelete: (l && !mahr) ? function () { remove("lines", l.id); } : null});
}
function editDecision(d) {
  openForm({title: d ? "تعديل القرار" : "قرار جديد", fields: [
    {k: "title", label: "العنوان", val: d ? d.title : ""},
    {k: "question", label: "السؤال", type: "area", rows: 2, val: d ? d.question : ""},
    {k: "opts", label: "الخيارات (سطر لكل خيار: الاسم | التكلفة بالدولار | ملاحظة)", type: "area", rows: 7, val: d ? d.opts : "", ph: "سفرة وحدة | 1600 | تفاصيل"},
    {k: "m", label: "الشهر اللي بتنصرف فيه (اختياري)", type: "month", val: d ? d.m : ""},
    {k: "note", label: "ملاحظة", type: "area", rows: 2, val: d ? d.note : ""},
    {k: "pos", label: "الترتيب (رقم)", type: "number", val: d ? d.pos : S.decisions.length + 1}],
    onSave: function (v) {
      if (!v.title.trim()) return "اكتبوا العنوان.";
      var chosen = -1;
      if (d && d.chosen >= 0) { var oldL = (decOpts(d)[d.chosen] || {}).l; decOpts({opts: v.opts}).forEach(function (x, i) { if (x.l === oldL) chosen = i; }); }
      upsert("decisions", {id: d ? d.id : uid(), pos: num(v.pos), title: v.title.trim(), question: v.question, opts: v.opts, chosen: chosen, m: v.m || "", note: v.note});
    },
    onDelete: d ? function () { remove("decisions", d.id); } : null});
}
function editSaving() {
  var t = new Date(), ds = t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0");
  openForm({title: "تسجيل ادخار", fields: [{k: "amt", label: "المبلغ بالدولار", type: "number", val: "", ph: "مثلاً: 250"}, {k: "d", label: "التاريخ", type: "date", val: ds}],
    onSave: function (v) { if (!(num(v.amt) > 0)) return "اكتبوا مبلغ أكبر من صفر."; if (!v.d) return "اختاروا التاريخ."; upsert("savings", {id: uid(), d: v.d, amt: num(v.amt), added_by: ME.email}); }});
}
function editSettings() {
  var s = S.settings, n = s.names || {};
  openForm({title: "الأرقام الأساسية والأسماء", fields: [
    {k: "mahrAdv", label: "المهر المقدّم (دينار)", type: "number", val: cfg("mahrAdv", 5000)},
    {k: "mahrDef", label: "المهر المؤخّر (دينار)", type: "number", val: cfg("mahrDef", 5000)},
    {k: "jodUsd", label: "الدينار بالدولار", type: "number", val: cfg("jodUsd", 1.41)},
    {k: "saveBase", label: "ادخار الراتب لحاله ($ شهرياً)", type: "number", val: cfg("saveBase", 110)},
    {k: "startYM", label: "أول شهر ادخار (لخط الخطة والرسم)", type: "month", val: cfg("startYM", "2027-03"), hint: "التواريخ مرنة: غيّروه لما تعرفوا متى منبدأ."},
    {k: "bufferPct", label: "هامش الطوارئ (%)", type: "number", val: cfg("bufferPct", 15)},
    {k: "freeTxt", label: "هدف الفريلانس (نص)", val: cfg("freeTxt", "15–20 ألف")},
    {k: "multTxt", label: "الدخل للعيش معاً (نص)", val: cfg("multTxt", "≈ 2.5×")},
    {k: "na", label: "اسم الأول (يظهر للثاني)", val: n.a || "هو"},
    {k: "nb", label: "اسم الثانية (يظهر للأول)", val: n.b || "هي"}],
    onSave: function (v) {
      saveSettings({mahrAdv: num(v.mahrAdv), mahrDef: num(v.mahrDef), jodUsd: num(v.jodUsd) || 1.41, saveBase: num(v.saveBase), startYM: v.startYM || "2027-03", bufferPct: num(v.bufferPct), freeTxt: v.freeTxt, multTxt: v.multTxt, names: {a: v.na.trim() || "هو", b: v.nb.trim() || "هي"}});
    }});
}
$("formSave").addEventListener("click", function () {
  if (!formState) return;
  var msg = formState.onSave(formVals());
  if (msg) { $("formMsg").textContent = msg; return; }
  closeSheet(true);
});
$("formDel").addEventListener("click", function () {
  var b = $("formDel");
  if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "اضغط مرة ثانية للحذف"; return; }
  if (formState && formState.onDelete) formState.onDelete();
  closeSheet(true);
});
$("formBody").addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); $("formSave").click(); } });

/* ---------- sheets ---------- */
var openId = null, lastFocus = null;
function openSheet(id, focusId) {
  closeSheet(true); lastFocus = document.activeElement; openId = id;
  $(id).classList.add("open"); $(id).setAttribute("aria-hidden", "false"); $("scrim").classList.add("open");
  setTimeout(function () { var f = $(focusId); if (f) f.focus(); }, 320);
}
function closeSheet(quiet) {
  if (!openId) return;
  $(openId).classList.remove("open"); $(openId).setAttribute("aria-hidden", "true"); $("scrim").classList.remove("open");
  openId = null; document.body.classList.remove("kb");
  if (!quiet && lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (e) {}
}
$("scrim").addEventListener("click", function () { closeSheet(); });
document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });
document.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", function () { closeSheet(); }); });
document.addEventListener("focusin", function (e) { var t = e.target; if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName) && t.type !== "range" && t.type !== "checkbox" && openId) document.body.classList.add("kb"); });
document.addEventListener("focusout", function () { setTimeout(function () { var a = document.activeElement; if (!(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== "range" && a.type !== "checkbox")) document.body.classList.remove("kb"); }, 60); });
if (window.visualViewport) visualViewport.addEventListener("resize", function () { if (visualViewport.height < window.innerHeight - 150) document.body.classList.add("kb"); });

/* ---------- routing ---------- */
var VIEWS = ["home", "plan", "decide", "money", "verify"], TITLE = {home: "اليوم", plan: "الخطة", decide: "القرارات", money: "المال", verify: "نتأكد"};
var pending = null;
function route() {
  var hh = (location.hash || "#home").slice(1); if (VIEWS.indexOf(hh) < 0) hh = "home";
  VIEWS.forEach(function (v) { $(v).classList.toggle("on", v === hh); });
  document.querySelectorAll("nav.tabs a").forEach(function (a) { var on = a.getAttribute("data-v") === hh; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  $("topTitle").textContent = TITLE[hh]; window.scrollTo(0, 0); onScroll();
  if (pending) { var id = pending; pending = null; setTimeout(function () { var t = $(id); if (t) { if (t.tagName === "DETAILS") t.open = true; t.scrollIntoView({behavior: reduce() ? "auto" : "smooth", block: "start"}); } }, 120); }
}
window.addEventListener("hashchange", route);
function onScroll() { $("topbar").classList.toggle("sc", window.scrollY > 56); }
window.addEventListener("scroll", onScroll, {passive: true});
function go(hh, target) { pending = target || null; if (location.hash === "#" + hh) { route(); schedule(); } else location.hash = "#" + hh; }

/* ---------- theme & settings sheet ---------- */
function applyTheme(m) {
  var r = document.documentElement;
  if (m === "light" || m === "dark") r.setAttribute("data-theme", m); else r.removeAttribute("data-theme");
  document.querySelectorAll(".seg button").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-th") === (m || "auto") ? "true" : "false"); });
}
document.querySelectorAll(".seg button").forEach(function (b) { b.addEventListener("click", function () { var m = b.getAttribute("data-th"); try { localStorage.setItem("plan-theme", m); } catch (e) {} applyTheme(m); }); });
$("setBtn").addEventListener("click", function () { $("whoami").textContent = ME.email ? (ME.email + " · " + (ME.role === "a" ? nameOfRole("a") : nameOfRole("b"))) : "وضع تجريبي"; openSheet("sheetSet"); });
$("editTgl").addEventListener("click", function () { editMode = !editMode; renderAll(); });
$("setNames").addEventListener("click", function () { closeSheet(true); setTimeout(editSettings, 50); });
$("outBtn").addEventListener("click", async function () { if (sb) await sb.auth.signOut(); closeSheet(true); location.hash = "#home"; location.reload(); });
["fl", "post", "rate"].forEach(function (id) { $(id).addEventListener("input", function () { if (loaded) { renderMoney(); renderHome(); renderPlan(); } }); });

/* ---------- auth & boot ---------- */
function show(id) { ["auth", "denied", "appRoot", "loading"].forEach(function (x) { $(x).hidden = (x !== id); }); }
function authMsg(t, bad) { var m = $("authMsg"); m.textContent = t; m.className = "authmsg " + (bad ? "bad" : ""); }
async function doLogin() {
  var em = $("aEmail").value.trim(), pw = $("aPass").value;
  if (!em || !pw) { authMsg("اكتب الإيميل وكلمة السر.", true); return; }
  authMsg("عم نسجّل دخولك...");
  var r = await sb.auth.signInWithPassword({email: em, password: pw});
  if (r.error) authMsg(r.error.message === "Invalid login credentials" ? "الإيميل أو كلمة السر غلط." : (r.error.message === "Email not confirmed" ? "لازم تأكد الإيميل أول (شوف بريدك)." : r.error.message), true);
}
async function doSignup() {
  var em = $("aEmail").value.trim(), pw = $("aPass").value;
  if (!em || pw.length < 8) { authMsg("اكتب الإيميل وكلمة سر 8 أحرف على الأقل.", true); return; }
  authMsg("عم نعمل الحساب...");
  var r = await sb.auth.signUp({email: em, password: pw, options: {emailRedirectTo: location.origin + location.pathname}});
  if (r.error) authMsg(r.error.message, true); else authMsg("انبعتلك إيميل تأكيد. افتحه وأكّد، وبعدين ارجع وسجّل دخول.");
}
async function doReset() {
  var em = $("aEmail").value.trim(); if (!em) { authMsg("اكتب إيميلك أول.", true); return; }
  var r = await sb.auth.resetPasswordForEmail(em, {redirectTo: location.origin + location.pathname});
  authMsg(r.error ? r.error.message : "إذا الإيميل مسجّل، انبعتله رابط لتغيير كلمة السر.", !!r.error);
}
async function boot(session) {
  ME.email = (session.user.email || "").toLowerCase();
  show("loading");
  var t = setTimeout(function () { $("loadMsg").textContent = "التحميل طوّل. تأكد من النت."; }, 10000);
  var mb = await sb.from("members").select("*");
  clearTimeout(t);
  if (mb.error) { $("loadMsg").textContent = "خطأ بالاتصال: " + mb.error.message; return; }
  S.members = mb.data || [];
  var me = S.members.filter(function (m) { return (m.email || "").toLowerCase() === ME.email; })[0];
  if (!me) { $("deniedEmail").textContent = ME.email; show("denied"); return; }
  ME.role = me.role || "a";
  await reloadAll(); subscribe(); show("appRoot"); route();
}
async function init() {
  var th = "auto"; try { th = localStorage.getItem("plan-theme") || "auto"; } catch (e) {} applyTheme(th);
  $("aLogin").addEventListener("click", doLogin); $("aSignup").addEventListener("click", doSignup); $("aReset").addEventListener("click", doReset);
  $("aPass").addEventListener("keydown", function (e) { if (e.key === "Enter") doLogin(); });
  $("dOut").addEventListener("click", async function () { if (sb) await sb.auth.signOut(); location.reload(); });
  if (DEMO) { ME = {email: "demo", role: "a"}; loaded = true; show("appRoot"); updateConn(); renderAll(); route(); return; }
  sb = window.supabase.createClient(CFG.url, CFG.key, {auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true}});
  show("loading");
  var s = await sb.auth.getSession();
  if (s.data && s.data.session) boot(s.data.session); else show("auth");
  sb.auth.onAuthStateChange(function (ev, session) {
    if (ev === "SIGNED_IN" && session && !loaded) boot(session);
    if (ev === "SIGNED_OUT") location.reload();
  });
}
init();
})();
