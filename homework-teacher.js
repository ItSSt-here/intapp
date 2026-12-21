// The lecturer's homework page: who solved what and when, a deadline per
// group, an extension per student, and a CSV export. Sign-in is with
// Google; the rules (firestore.rules) let only the lecturer list the
// homework, read the solves, and set deadlines (homeworkConfig/<group>).
//
// A solve counts when the server's time of it is no later than the
// student's deadline: their extension if they have one, else their group's.
import { FIREBASE_VERSION, FIREBASE_CONFIG, GROUPS, ENTRY_GROUPS, validId, idKey } from "./cloud.js";
import { LISTS, listFor, TOPICS, notTaught } from "./homework-lists.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// The tabs: every group offered at entry, plus an old one only while someone is in it.
const shownGroups = () =>
  Object.entries(GROUPS).filter(([g]) => ENTRY_GROUPS.includes(g) || students.some((s) => s.group === g));
const MAX = Math.max(...Object.values(LISTS).map((l) => l.length)); // the longest list, for the CSV
const lengthOf = (st) => (LISTS[st.list] || LISTS.full).length;

let fb = null;
let students = []; // { key, name, group, list, extension, solves: { n: ms } }
let deadlines = {}; // per group, ms
let tab = "software";
let found = null; // the key the ID search found
let editing = null; // the key whose extension is being edited

// --- Firebase -------------------------------------------------------------------

async function connect() {
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/`;
  const [appMod, au, fs] = await Promise.all(
    ["firebase-app.js", "firebase-auth.js", "firebase-firestore.js"].map((f) => import(base + f)),
  );
  const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(FIREBASE_CONFIG);
  const auth = au.getAuth(app);
  await auth.authStateReady();
  return { au, fs, auth, db: fs.getFirestore(app) };
}

const lecturer = () => {
  const u = fb?.auth.currentUser;
  return u && !u.isAnonymous ? u : null;
};

function showAccount() {
  const u = lecturer();
  $("account").innerHTML = u
    ? `<span>${esc(u.email)}</span> <button type="button" class="t-link" id="signOutBtn">יציאה</button>`
    : "";
  $("signOutBtn")?.addEventListener("click", async () => {
    await fb.au.signOut(fb.auth);
    location.reload();
  });
}

async function signIn() {
  $("signInError").textContent = "";
  try {
    await fb.au.signInWithPopup(fb.auth, new fb.au.GoogleAuthProvider());
    await start();
  } catch (e) {
    if (e?.code !== "auth/popup-closed-by-user") $("signInError").textContent = "הכניסה נכשלה. נסו שוב.";
    console.warn(e);
  }
}

// --- data -----------------------------------------------------------------------

async function load() {
  $("status").textContent = "טוען…";
  const { fs, db } = fb;
  const groups = Object.keys(GROUPS);
  const [hw, solves, ...cfgs] = await Promise.all([
    fs.getDocs(fs.collection(db, "homework")),
    fs.getDocs(fs.collectionGroup(db, "solves")),
    ...groups.map((g) => fs.getDoc(fs.doc(db, "homeworkConfig", g))),
  ]);
  const byKey = {};
  students = hw.docs.map((d) => {
    const v = d.data();
    const st = {
      key: d.id,
      name: v.name || "?",
      group: v.group,
      list: v.list || listFor(v.group),
      extension: typeof v.extension === "number" ? v.extension : null,
      solves: {},
    };
    byKey[d.id] = st;
    return st;
  });
  solves.forEach((d) => {
    const st = byKey[d.ref.parent.parent?.id];
    if (st) st.solves[d.id] = d.data().at?.toMillis?.() ?? null;
  });
  students.sort((a, b) => a.name.localeCompare(b.name, "he"));
  deadlines = {};
  groups.forEach((g, i) => {
    const d = cfgs[i].exists() ? cfgs[i].data().deadline : null;
    if (typeof d === "number") deadlines[g] = d;
  });
  $("status").textContent = "";
  render();
}

const groupDeadline = (g) => deadlines[g] ?? null;
const deadlineOf = (st) => st.extension ?? groupDeadline(st.group);
// "counted" | "late" | "" for exercise n (1-based).
function statusOf(st, n) {
  const at = st.solves[n];
  if (at === undefined) return "";
  const d = deadlineOf(st);
  return d == null || (at != null && at <= d) ? "counted" : "late";
}
const countOf = (st, status) => Array.from({ length: lengthOf(st) }, (_, i) => statusOf(st, i + 1)).filter((s) => s === status).length;
// The grade out of 100, one decimal (as the student page shows it): counted solves only.
const gradeOf = (st) => Math.round((1000 * countOf(st, "counted")) / lengthOf(st)) / 10;
const lastSolve = (st) => Math.max(0, ...Object.values(st.solves).filter(Boolean)) || null;

const fmt = (ms, year = false) =>
  ms == null
    ? ""
    : new Date(ms).toLocaleString("he-IL", { day: "numeric", month: "numeric", ...(year ? { year: "numeric" } : {}), hour: "2-digit", minute: "2-digit" });
// <input type="datetime-local"> works in local time.
const toInput = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const fromInput = (v) => (v ? new Date(v).getTime() : NaN);

// --- the table ----------------------------------------------------------------

// The deadline of the group whose tab is open.
function renderDeadline() {
  const deadline = groupDeadline(tab);
  $("deadlineLabel").textContent = `מועד ההגשה – ${GROUPS[tab] || tab}:`;
  $("deadlineNow").textContent = deadline == null ? "לא נקבע (כל פתרון נחשב)" : fmt(deadline, true);
  if (document.activeElement !== $("deadlineInput")) $("deadlineInput").value = deadline != null ? toInput(deadline) : "";
  $("deadlineClear").hidden = deadline == null;
}

function renderTabs() {
  $("tabs").innerHTML = shownGroups()
    .map(([g, label]) => {
      const n = students.filter((s) => s.group === g).length;
      return `<button type="button" role="tab" class="t-tab${g === tab ? " on" : ""}" data-tab="${g}" aria-selected="${g === tab}">${label} <span class="t-count">${n}</span></button>`;
    })
    .join("");
}

function extensionCell(st) {
  if (editing === st.key) {
    const d = groupDeadline(st.group);
    const start = st.extension ?? (d != null ? d + 7 * 864e5 : Date.now() + 7 * 864e5);
    return `<td class="t-ext t-row-actions">
      <input type="datetime-local" class="t-ext-input" value="${toInput(start)}">
      <button type="button" class="t-btn t-ext-save">שמירה</button>
      ${st.extension != null ? '<button type="button" class="t-link t-ext-remove">הסרה</button>' : ""}
      <button type="button" class="t-link t-ext-cancel">ביטול</button></td>`;
  }
  return `<td class="t-ext t-row-actions">${st.extension != null ? `<b>${fmt(st.extension, true)}</b> ` : ""}
    <button type="button" class="t-link t-ext-edit">${st.extension != null ? "שינוי" : "הארכה"}</button></td>`;
}

function render() {
  renderDeadline();
  renderTabs();
  const list = students.filter((s) => s.group === tab);
  const gens = LISTS[listFor(tab)];
  const head = `<tr><th class="t-name">שם</th><th class="t-when">פתרון אחרון</th>
    ${gens.map((g, i) => `<th class="t-room${notTaught(tab, i + 1) ? " t-untaught" : ""}" title="${esc(TOPICS[g] || g)}${notTaught(tab, i + 1) ? " - מסומן לסטודנטים: עוד לא נלמד" : ""}"><b>${i + 1}</b><span class="t-sub">${esc(TOPICS[g] || g)}${notTaught(tab, i + 1) ? "<br>עוד לא נלמד" : ""}</span></th>`).join("")}
    <th class="t-room">נחשבים<span class="t-sub">מתוך ${gens.length}</span></th><th class="t-room">ציון<span class="t-sub">מתוך 100</span></th><th class="t-room">באיחור</th><th>מועד אישי</th><th></th></tr>`;
  const rows = list
    .map((st) => {
      const cells = gens
        .map((_, i) => {
          const s = statusOf(st, i + 1);
          const title = s ? ` title="${fmt(st.solves[i + 1], true)}"` : "";
          return s === "counted"
            ? `<td class="t-cell high"${title}>✓</td>`
            : s === "late"
              ? `<td class="t-cell mid"${title}>איחור</td>`
              : "<td></td>";
        })
        .join("");
      const late = countOf(st, "late");
      return `<tr data-key="${st.key}"${st.key === found ? ' class="t-found"' : ""}>
        <td class="t-name">${esc(st.name)}</td><td class="t-when">${fmt(lastSolve(st))}</td>${cells}
        <td class="t-cell">${countOf(st, "counted")}</td><td class="t-cell">${gradeOf(st)}</td><td class="t-cell${late ? " mid" : ""}">${late || ""}</td>
        ${extensionCell(st)}
        <td class="t-row-actions">
          <select class="t-move" aria-label="העברה לקבוצה">
            <option value="">העברה…</option>
            ${ENTRY_GROUPS.filter((g) => g !== tab).map((g) => `<option value="${g}">${GROUPS[g]}</option>`).join("")}
          </select>
          <button type="button" class="t-link t-del">מחיקה</button></td></tr>`;
    })
    .join("");
  const foot = list.length
    ? `<tr class="t-foot"><td class="t-name">נחשבים</td><td></td>${gens
        .map((_, i) => `<td>${list.filter((st) => statusOf(st, i + 1) === "counted").length}</td>`)
        .join("")}<td></td><td></td><td></td><td></td><td></td></tr>`
    : "";
  $("table").innerHTML = `<thead>${head}</thead><tbody>${rows}</tbody><tfoot>${foot}</tfoot>`;
  if (!list.length) $("status").textContent = "אין עדיין סטודנטים בקבוצה הזאת.";
  else if ($("status").textContent === "אין עדיין סטודנטים בקבוצה הזאת.") $("status").textContent = "";
}

// --- actions ----------------------------------------------------------------------

$("tabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]");
  if (!b) return;
  tab = b.dataset.tab;
  found = null;
  editing = null;
  $("status").textContent = "";
  render();
});

$("deadlineForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const ms = fromInput($("deadlineInput").value);
  if (!Number.isFinite(ms)) return;
  const g = tab;
  if (!confirm(`לקבוע את מועד ההגשה של ${GROUPS[g]} ל-${fmt(ms, true)}?`)) return;
  try {
    await fb.fs.setDoc(fb.fs.doc(fb.db, "homeworkConfig", g), { deadline: ms });
    deadlines[g] = ms;
    render();
    $("status").textContent = `מועד ההגשה של ${GROUPS[g]} נשמר.`;
  } catch (err) {
    console.warn(err);
    alert("השמירה נכשלה.");
  }
});

$("deadlineClear").addEventListener("click", async () => {
  const g = tab;
  if (!confirm(`להסיר את מועד ההגשה של ${GROUPS[g]}? בלי מועד, כל פתרון נחשב.`)) return;
  try {
    await fb.fs.setDoc(fb.fs.doc(fb.db, "homeworkConfig", g), {});
    delete deadlines[g];
    $("deadlineInput").value = "";
    render();
  } catch (err) {
    console.warn(err);
    alert("ההסרה נכשלה.");
  }
});

// Moving a student keeps their exercises (fixed when they signed in).
$("table").addEventListener("change", async (e) => {
  if (!e.target.matches(".t-move") || !e.target.value) return;
  const st = students.find((s) => s.key === e.target.closest("tr").dataset.key);
  const to = e.target.value;
  if (!confirm(`להעביר את ${st.name} לקבוצה ${GROUPS[to]}? התרגילים שלו/ה לא משתנים.`)) {
    e.target.value = "";
    return;
  }
  try {
    await fb.fs.updateDoc(fb.fs.doc(fb.db, "homework", st.key), { group: to });
    st.group = to;
    render();
  } catch (err) {
    console.warn(err);
    alert("ההעברה נכשלה.");
    e.target.value = "";
  }
});

async function setExtension(st, ms) {
  const { fs, db } = fb;
  await fs.updateDoc(fs.doc(db, "homework", st.key), { extension: ms == null ? fs.deleteField() : ms });
  st.extension = ms;
}

$("table").addEventListener("click", async (e) => {
  const tr = e.target.closest("tr[data-key]");
  if (!tr) return;
  const st = students.find((s) => s.key === tr.dataset.key);
  if (e.target.matches(".t-ext-edit")) {
    editing = st.key;
    render();
    $("table").querySelector(".t-ext-input")?.focus();
  } else if (e.target.matches(".t-ext-cancel")) {
    editing = null;
    render();
  } else if (e.target.matches(".t-ext-save, .t-ext-remove")) {
    const remove = e.target.matches(".t-ext-remove");
    const ms = remove ? null : fromInput(tr.querySelector(".t-ext-input").value);
    if (!remove && !Number.isFinite(ms)) return;
    try {
      await setExtension(st, ms);
      editing = null;
      render();
      $("status").textContent = remove ? `ההארכה של ${st.name} הוסרה.` : `ל${st.name} נקבע מועד אישי: ${fmt(ms, true)}.`;
    } catch (err) {
      console.warn(err);
      alert("השמירה נכשלה.");
    }
  } else if (e.target.matches(".t-del")) {
    if (!confirm(`למחוק את ההגשה של ${st.name}, כולל כל הפתרונות? אי אפשר לבטל את זה. אם ייכנס שוב, יקבל תרגילים חדשים.`)) return;
    try {
      const { fs, db } = fb;
      await Promise.all(Object.keys(st.solves).map((n) => fs.deleteDoc(fs.doc(db, "homework", st.key, "solves", n))));
      await fs.deleteDoc(fs.doc(db, "homework", st.key));
      students = students.filter((s) => s !== st);
      render();
    } catch (err) {
      console.warn(err);
      alert("המחיקה נכשלה.");
    }
  }
});

// Search by ID number: hashed here, as on the student page. The number goes nowhere.
$("idSearch").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = validId($("idInput").value);
  found = null;
  if (!id) {
    render();
    $("status").textContent = "מספר תעודת הזהות לא תקין.";
    return;
  }
  const key = await idKey(id);
  const st = students.find((s) => s.key === key);
  if (!st) {
    render();
    $("status").textContent = "לא נמצאה הגשה עם תעודת הזהות הזאת.";
    return;
  }
  found = key;
  tab = st.group;
  render();
  $("status").textContent = `נמצא: ${st.name} (${GROUPS[st.group] || st.group})`;
  $("table").querySelector(".t-found")?.scrollIntoView({ block: "center", behavior: "smooth" });
});

$("refreshBtn").addEventListener("click", () => {
  editing = null;
  load().catch(showLoadError);
});

// Everyone, every group, as a CSV file Excel opens (the BOM keeps the Hebrew).
$("exportBtn").addEventListener("click", () => {
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const header = ["שם", "קבוצה", "נחשבים לציון", "מתוך", "ציון (מתוך 100)", "נפתרו באיחור", "מועד אישי", ...Array.from({ length: MAX }, (_, i) => `תרגיל ${i + 1}`)];
  const lines = [header.map(q).join(",")];
  for (const g of shownGroups().map(([g]) => g)) {
    for (const st of students.filter((s) => s.group === g)) {
      const ex = Array.from({ length: lengthOf(st) }, (_, i) => ({ counted: "נחשב", late: "באיחור" })[statusOf(st, i + 1)] || "");
      lines.push([st.name, GROUPS[g] || g, countOf(st, "counted"), lengthOf(st), gradeOf(st), countOf(st, "late"), fmt(st.extension, true), ...ex].map(q).join(","));
    }
  }
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `intapp-homework-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});

function showLoadError(e) {
  console.warn(e);
  $("status").textContent =
    e?.code === "permission-denied"
      ? "לחשבון הזה אין הרשאה לראות את ההגשות. (הכתובת בכללי האבטחה ב-Firebase צריכה להיות בדיוק הכתובת הזאת, והכללים של המטלה צריכים להיות מודבקים שם.)"
      : "הטעינה נכשלה. בדקו את החיבור ונסו שוב.";
}

// --- start ------------------------------------------------------------------------

async function start() {
  showAccount();
  if (!lecturer()) {
    $("board").hidden = true;
    $("signIn").hidden = false;
    return;
  }
  $("signIn").hidden = true;
  $("board").hidden = false;
  await load().catch(showLoadError);
}

$("signInBtn").addEventListener("click", signIn);
// Test hook for the preview only: ?debug draws the table from sample data
// (no sign-in, no server - the real data stays behind the rules).
if (new URLSearchParams(location.search).has("debug")) {
  window.__hwTeacher = (list, byGroup = {}) => {
    students = list.map((s) => ({ extension: null, solves: {}, list: listFor(s.group), ...s }));
    deadlines = { ...byGroup };
    $("signIn").hidden = true;
    $("board").hidden = false;
    render();
  };
}
connect()
  .then((f) => {
    fb = f;
    return start();
  })
  .catch((e) => {
    console.warn(e);
    if (!window.__hwTeacher) $("main").textContent = "אין חיבור לשרת. בדקו את החיבור לאינטרנט ורעננו.";
  });
