// ---------------------------------------------------------------------------
// The integrals homework: a plain page, apart from the castle. Fifteen
// exercises, the same for everyone in kind but with each student's own
// numbers, checked on the spot. A solve is recorded on the server with the
// server's time.
//
// Database (project intapp-2f266, beside the castle's students/):
//   homework/<key>              { name, group, list, problems, createdAt }
//     list      "full" | "sw" - which list of exercises (LISTS below)
//     problems  JSON array of the 15 generated exercises, fixed at creation
//   homework/<key>/solves/<n>   { at, answer }   n = 1..15, written once
//     at        the server's time of the solve (the rules insist on it)
//     answer    the LaTeX the student entered
//   homework/<key>.extension    the student's own deadline (ms), set by the lecturer
//   homeworkConfig/main         { deadline } (ms), set by the lecturer
// <key> is the same hash of the ID number as the castle's (cloud.js).
//
// The deadline locks nothing: a solve after it is saved, but marked late and
// not counted, and the student confirms that on every such solve.
//
// ?test plays on a local copy with no entry and no server;
// ?test&group=software shows that group's list; &deadline=2026-12-20T23:59
// and &ext=... set the deadline and an extension.
// ---------------------------------------------------------------------------

import "https://esm.run/mathlive@0.110.0"; // registers the <math-field> custom element
import { MathfieldElement } from "https://esm.run/mathlive@0.110.0";
import {
  GENERATORS,
  problemLatex,
  antiderivativeLatex,
  checkAnswer,
  NEAR_MISS_TEXT,
  drawSubPlan,
  generateSubExercise,
  generateTopExercise,
} from "./math.js";
import { withUser, validId, idKey, GROUPS } from "./cloud.js";

MathfieldElement.fontsDirectory = "https://cdn.jsdelivr.net/npm/mathlive@0.110.0/fonts";
MathfieldElement.soundsDirectory = null;
for (const locale of ["en", "he"]) {
  MathfieldElement.strings = { [locale]: { "tooltip.toggle virtual keyboard": "מקלדת מתמטית" } };
}

// --- the exercises ------------------------------------------------------------

// Generators from math.js, plus three that the castle reaches through a plan.
const MAKERS = {
  ...GENERATORS,
  subR1: () => generateSubExercise(drawSubPlan("subR1")[0]),
  comboA: () => generateTopExercise("combo:A"), // a substitution, then partial fractions
  comboB: () => generateTopExercise("combo:B"), // a substitution, then parts
};

// "full": the groups with the cubic floor. "sw": software engineering
// (rational functions level 1 only). The combos close both lists.
export const LISTS = {
  full: [
    "linBoss", "subR1", "subA", "subC", "partsSquare", "partsLinTrig", "partsLnPow",
    "repExpanded", "pfExpanded", "pfDivide", "irrBoss", "cubLin3", "cubIrr", "comboA", "comboB",
  ],
  sw: [
    "basicBoss", "linBoss", "subR1", "subA", "subC", "partsSquare", "partsLinTrig", "partsLnPow",
    "repExpanded", "pfExpanded", "pfDivide", "irrBoss", "repDegree2", "comboA", "comboB",
  ],
};
const listFor = (group) => (group === "software" ? "sw" : "full");
const makeProblems = (list) => LISTS[list].map((gen) => MAKERS[gen]());

// --- where the homework is kept -------------------------------------------------

const params = new URLSearchParams(location.search);
const TEST = params.has("test");
const STUDENT_KEY = "intapp.hw.student.v1"; // { key, name, group } on this computer
const TEST_KEY = "intapp.hw.test.v1";

const within = (ms, promise) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

// Each backend: load(key) -> { doc, solves } | null, create(key, doc),
// solve(key, n, answer) -> time, config() -> { deadline }.
const server = {
  async load(key) {
    return withUser(async ({ fs, db }) => {
      const snap = await fs.getDoc(fs.doc(db, "homework", key));
      if (!snap.exists()) return null;
      const solves = {};
      const list = await fs.getDocs(fs.collection(db, "homework", key, "solves"));
      list.forEach((d) => {
        const s = d.data();
        solves[d.id] = { at: s.at?.toMillis?.() ?? Date.now(), answer: s.answer };
      });
      return { doc: snap.data(), solves };
    });
  },
  async create(key, doc) {
    return withUser(({ fs, db }) => fs.setDoc(fs.doc(db, "homework", key), { ...doc, createdAt: fs.serverTimestamp() }));
  },
  // The time that counts is the server's: read it back.
  async solve(key, n, answer) {
    return withUser(async ({ fs, db }) => {
      const ref = fs.doc(db, "homework", key, "solves", String(n));
      await fs.setDoc(ref, { at: fs.serverTimestamp(), answer });
      const snap = await fs.getDoc(ref);
      return snap.data()?.at?.toMillis?.() ?? Date.now();
    });
  },
  async config() {
    return withUser(async ({ fs, db }) => {
      const snap = await fs.getDoc(fs.doc(db, "homeworkConfig", "main"));
      return snap.exists() ? snap.data() : {};
    });
  },
};

const local = {
  read() {
    try {
      return JSON.parse(localStorage.getItem(TEST_KEY)) || {};
    } catch {
      return {};
    }
  },
  write(all) {
    localStorage.setItem(TEST_KEY, JSON.stringify(all));
  },
  async load(key) {
    return this.read()[key] || null;
  },
  async create(key, doc) {
    const all = this.read();
    all[key] = { doc: { ...doc, createdAt: Date.now() }, solves: {} };
    this.write(all);
  },
  async solve(key, n, answer) {
    const all = this.read();
    const at = Date.now();
    all[key].solves[n] = { at, answer };
    this.write(all);
    return at;
  },
  async config() {
    const d = Date.parse(params.get("deadline") || "");
    return Number.isFinite(d) ? { deadline: d } : {};
  },
};

const backend = TEST ? local : server;

// --- this computer's student ------------------------------------------------------

function readStudent() {
  try {
    const s = JSON.parse(localStorage.getItem(STUDENT_KEY));
    if (s && /^[0-9a-f]{64}$/.test(s.key) && s.name && GROUPS[s.group]) return s;
  } catch {
    // none
  }
  return null;
}

function writeStudent(s) {
  try {
    localStorage.setItem(STUDENT_KEY, JSON.stringify(s));
  } catch {
    // they'll be asked again next time
  }
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// The entry: name, ID number and group. A known ID shows whose homework it
// is before taking it. Resolves to { student, data }.
function entryDialog() {
  return new Promise((resolve) => {
    const back = document.createElement("div");
    back.className = "dialog-backdrop";
    const askForm = () => {
      back.innerHTML = `
        <form class="dialog entry-dialog" role="dialog" aria-modal="true" aria-labelledby="entryTitle" novalidate>
          <h2 id="entryTitle">מטלת בית: אינטגרלים</h2>
          <p class="entry-lead">הכניסה במספר תעודת זהות, כדי שהפתרונות יירשמו על שמכם.</p>
          <label class="entry-field"><span>שם מלא</span>
            <input name="name" autocomplete="name" maxlength="60" required></label>
          <label class="entry-field"><span>מספר תעודת זהות</span>
            <input name="id" inputmode="numeric" autocomplete="off" maxlength="12" dir="ltr" required></label>
          <fieldset class="entry-groups"><legend>קבוצה</legend>
            ${Object.entries(GROUPS)
              .map(([k, v]) => `<label><input type="radio" name="group" value="${k}"><span>${v}</span></label>`)
              .join("")}
          </fieldset>
          <p class="entry-note">מספר תעודת הזהות עצמו לא נשמר בשרת ולא מוצג לאף אחד.</p>
          <p class="entry-error" role="alert"></p>
          <div class="dialog-buttons"><button type="submit" class="primary-btn">כניסה</button></div>
        </form>`;
      const form = back.querySelector("form");
      const err = back.querySelector(".entry-error");
      const btn = form.querySelector("button[type=submit]");
      form.elements.name.focus();
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = form.elements.name.value.trim().replace(/\s+/g, " ");
        const id = validId(form.elements.id.value);
        const group = form.elements.group.value;
        err.textContent = "";
        if (name.length < 2) return (err.textContent = "כתבו את השם המלא.");
        if (!id) return (err.textContent = "מספר תעודת הזהות לא תקין. בדקו את הספרות, כולל ספרת הביקורת.");
        if (!GROUPS[group]) return (err.textContent = "בחרו קבוצה.");
        btn.disabled = true;
        btn.textContent = "מתחברים…";
        let key, data;
        try {
          key = await idKey(id);
          data = await within(10000, backend.load(key));
          if (!data) {
            const doc = { name, group, list: listFor(group), problems: JSON.stringify(makeProblems(listFor(group))) };
            await within(10000, backend.create(key, doc));
            data = { doc, solves: {} };
          }
        } catch (e2) {
          console.warn("homework: entry failed", e2);
          btn.disabled = false;
          btn.textContent = "כניסה";
          err.textContent = "אין חיבור לשרת. בדקו את החיבור לאינטרנט ונסו שוב.";
          return;
        }
        if (data.doc.name === name && data.doc.group === group) return finish({ key, name, group }, data);
        // Known ID with another name or group: whose is it?
        form.innerHTML = `
          <h2 id="entryTitle">נמצאה מטלה שמורה</h2>
          <p class="entry-lead">של <b>${esc(data.doc.name)}</b> (${esc(GROUPS[data.doc.group] || "")}). זה אתם?</p>
          <div class="dialog-buttons">
            <button type="button" class="primary-btn" data-yes>כן, להמשיך</button>
            <button type="button" class="secondary-btn" data-no>לא, חזרה</button>
          </div>`;
        form.querySelector("[data-no]").addEventListener("click", askForm);
        form.querySelector("[data-yes]").addEventListener("click", () =>
          finish({ key, name: data.doc.name, group: data.doc.group }, data));
        form.querySelector("[data-yes]").focus();
      });
    };
    const finish = (student, data) => {
      writeStudent(student);
      back.remove();
      resolve({ student, data });
    };
    document.body.appendChild(back);
    askForm();
  });
}

async function start() {
  if (TEST) {
    const group = GROUPS[params.get("group")] ? params.get("group") : "mechanical";
    const key = `test-${group}`;
    let data = await local.load(key);
    if (!data) {
      await local.create(key, { name: "בדיקה", group, list: listFor(group), problems: JSON.stringify(makeProblems(listFor(group))) });
      data = await local.load(key);
    }
    const ext = Date.parse(params.get("ext") || "");
    if (Number.isFinite(ext)) data.doc.extension = ext;
    return { student: { key, name: "בדיקה", group }, data };
  }
  const student = readStudent();
  if (!student) return entryDialog();
  try {
    const data = await within(10000, backend.load(student.key));
    if (!data) {
      localStorage.removeItem(STUDENT_KEY); // gone from the server: enter again
      return entryDialog();
    }
    return { student: { ...student, name: data.doc.name, group: data.doc.group }, data };
  } catch (e) {
    console.warn("homework: no server", e);
    $("loading").textContent = "אין חיבור לשרת. בדקו את החיבור לאינטרנט ורעננו את הדף.";
    return null;
  }
}

// --- the page --------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const problemField = $("problem");
const answerField = $("answer");
const checkBtn = $("checkBtn");
const nextBtn = $("nextBtn");
const feedbackEl = $("feedback");
const ltr = (s) => `<bdi dir="ltr">${s}</bdi>`;

// deadline: this student's (their extension, else everyone's), ms or null.
const state = { student: null, problems: [], solves: {}, cur: 0, saving: false, deadline: null, extended: false };
let gradedValue = null; // the field's content when last graded

const solved = (i) => Boolean(state.solves[i + 1]);
const isLate = (at) => state.deadline != null && at > state.deadline;
const pastDeadline = () => isLate(Date.now());
// "open" | "counted" | "late" - a solve's time is the server's.
const statusOf = (i) => (!solved(i) ? "open" : isLate(state.solves[i + 1].at) ? "late" : "counted");
const countOf = (status) => state.problems.filter((_, i) => statusOf(i) === status).length;
const STATUS_TEXT = { counted: "✓ נפתר – נחשב", late: "נפתר באיחור – לא נחשב", open: "לא נפתר עדיין" };
const LIST_TEXT = { counted: "✓ נחשב", late: "באיחור – לא נחשב", open: "לא נפתר עדיין" };
const fmtTime = (ms) =>
  new Date(ms).toLocaleString("he-IL", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });

function setFeedback(html, kind = "") {
  feedbackEl.innerHTML = html;
  feedbackEl.className = `hw-feedback ${kind}`;
}

function renderHeader() {
  const s = state.student;
  $("who").innerHTML = `${esc(s.name)} · ${esc(GROUPS[s.group] || "")}` +
    (TEST ? " · <b>מצב בדיקה</b>" : ` · <button type="button" class="link-btn" id="notMeBtn">לא אתם?</button>`);
  $("notMeBtn")?.addEventListener("click", () => {
    localStorage.removeItem(STUDENT_KEY);
    location.reload();
  });
  const score = $("score");
  score.hidden = false;
  const late = countOf("late");
  score.innerHTML = `<div>נחשבים לציון: <b>${countOf("counted")}</b> מתוך ${state.problems.length}</div>` +
    (late ? `<div class="hw-score-late">נפתרו באיחור (לא נחשבים): ${late}</div>` : "");

  // The deadline: a line under the name before it, a fixed bar after it.
  const when = state.deadline != null ? fmtTime(state.deadline) : "";
  const whose = state.extended ? "מועד ההגשה שלכם (הארכה אישית)" : "מועד ההגשה";
  $("deadline").hidden = state.deadline == null || pastDeadline();
  $("deadline").innerHTML = `${whose}: <b>${when}</b>`;
  $("lateBar").hidden = !pastDeadline();
  $("lateBar").innerHTML = `<b>${whose} (${when}) עבר.</b> תרגילים שנפתרים מעכשיו נשמרים, אבל <b>לא נחשבים לציון</b>. הארכה ניתנת רק על ידי המרצה.`;
}

function renderList() {
  $("list").innerHTML = state.problems
    .map((_, i) => {
      const st = statusOf(i);
      return `<button type="button" class="hw-item ${st}${i === state.cur ? " current" : ""}" data-i="${i}"
        ${i === state.cur ? 'aria-current="true"' : ""}>
        <span class="hw-item-num">תרגיל ${i + 1}</span>
        <span class="hw-item-status">${LIST_TEXT[st]}</span>
      </button>`;
    })
    .join("");
}

function renderStatus() {
  const st = statusOf(state.cur);
  $("status").innerHTML = `<span class="hw-badge ${st}">${STATUS_TEXT[st]}</span>`;
}

// Everything that depends on the clock (the deadline may pass while the page is open).
function renderAll() {
  renderHeader();
  renderList();
  renderStatus();
}

function showExercise(i) {
  state.cur = i;
  const p = state.problems[i];
  const sol = state.solves[i + 1];
  $("num").textContent = `תרגיל ${i + 1} מתוך ${state.problems.length}`;
  problemField.value = problemLatex(p);
  gradedValue = null;
  setFeedback("");
  setAnswerMenu(false);
  renderStatus();
  if (sol) {
    answerField.value = sol.answer;
    answerField.readOnly = true;
    checkBtn.hidden = true;
    $("answerHint").hidden = true;
    $("answerMenuBtn").hidden = true;
  } else {
    answerField.value = "";
    answerField.readOnly = false;
    checkBtn.hidden = false;
    checkBtn.disabled = false;
    $("answerHint").hidden = false;
    $("answerMenuBtn").hidden = false;
  }
  answerField.classList.remove("correct", "incorrect", "late");
  if (sol) answerField.classList.add(isLate(sol.at) ? "late" : "correct");
  updateNextBtn();
  renderList();
  if (!sol) answerField.focus();
}

// The next unsolved exercise after this one (wrapping round), or none.
function nextUnsolved() {
  const n = state.problems.length;
  for (let d = 1; d < n; d++) {
    const j = (state.cur + d) % n;
    if (!solved(j)) return j;
  }
  return -1;
}

function updateNextBtn() {
  const j = nextUnsolved();
  nextBtn.hidden = !solved(state.cur) || j < 0;
  nextBtn.textContent = j >= 0 ? `לתרגיל ${j + 1} ←` : "";
}

async function check() {
  if (state.saving || solved(state.cur)) return;
  const latex = answerField.value;
  if (!latex.trim()) return;
  if (gradedValue !== null && latex === gradedValue) return; // the grade on screen still stands
  const p = state.problems[state.cur];
  const result = checkAnswer(p, latex);
  gradedValue = latex;

  if (result.status === "unreadable") {
    answerField.classList.remove("correct", "incorrect");
    setFeedback(result.reason === "t"
      ? "נראה שהתשובה עדיין במשתנה t - צריך להחזיר את t ל-x בסוף."
      : "לא הצלחנו לקרוא את התשובה. נסו לכתוב אותה בצורה פשוטה יותר.", "unreadable");
    return;
  }
  if (result.status === "wrong") {
    answerField.classList.add("incorrect");
    setFeedback(result.nearMiss
      ? NEAR_MISS_TEXT[result.nearMiss]
      : "לא נכון - הנגזרת של התשובה לא שווה לפונקציה שבאינטגרל. אפשר לתקן ולבדוק שוב.", result.nearMiss ? "near" : "wrong");
    return;
  }

  // Correct. After the deadline the student confirms, every time, that it
  // won't count; it is saved only then.
  const i = state.cur;
  state.saving = true;
  checkBtn.disabled = true;
  if (pastDeadline() && !(await confirmLate())) {
    state.saving = false;
    checkBtn.disabled = false;
    gradedValue = null;
    setFeedback("התשובה נכונה, אבל לא נשמרה. אפשר לשמור אותה בכל רגע בלחיצה על בדיקה.", "unreadable");
    return;
  }
  setFeedback("נכון! שומרים…", "saving");
  try {
    const at = await within(15000, backend.solve(state.student.key, i + 1, latex));
    state.solves[i + 1] = { at, answer: latex };
  } catch (e) {
    console.warn("homework: solve not saved", e);
    state.saving = false;
    checkBtn.disabled = false;
    gradedValue = null;
    setFeedback("התשובה נכונה, אבל עדיין לא נשמרה - אין חיבור לשרת. בדקו את החיבור ולחצו שוב על בדיקה.", "wrong");
    return;
  }
  state.saving = false;
  renderHeader();
  showExercise(i);
  const allDone = state.problems.every((_, j) => solved(j)) ? " סיימתם את כל התרגילים." : "";
  if (statusOf(i) === "late") setFeedback(`הפתרון נשמר, אבל <b>לא נחשב לציון</b> - הוא נפתר אחרי מועד ההגשה.${allDone}`, "late");
  else setFeedback(`נכון! הפתרון נשמר ונחשב לציון.${allDone}`, "good");
  if (!nextBtn.hidden) nextBtn.focus();
}

// "Saved, but not counted": resolves true for "I understand, save", false for cancel.
function confirmLate() {
  const dlg = $("lateDialog");
  $("lateText").innerHTML = `התשובה נכונה. אבל ${state.extended ? "מועד ההגשה שלכם" : "מועד ההגשה"} (${fmtTime(state.deadline)}) עבר, ולכן התרגיל יישמר כ"נפתר באיחור" ו<b>לא ייחשב לציון</b>.`;
  dlg.hidden = false;
  $("lateOkBtn").focus();
  return new Promise((resolve) => {
    const done = (ok) => {
      dlg.hidden = true;
      $("lateOkBtn").onclick = $("lateCancelBtn").onclick = dlg.onkeydown = null;
      resolve(ok);
    };
    $("lateOkBtn").onclick = () => done(true);
    $("lateCancelBtn").onclick = () => done(false);
    dlg.onkeydown = (e) => {
      if (e.key === "Escape") done(false);
    };
  });
}

checkBtn.addEventListener("click", check);
nextBtn.addEventListener("click", () => {
  const j = nextUnsolved();
  if (j >= 0) showExercise(j);
});
$("list").addEventListener("click", (e) => {
  const item = e.target.closest(".hw-item");
  if (item) showExercise(Number(item.dataset.i));
});

// Editing the answer clears the last grade.
answerField.addEventListener("input", () => {
  if (solved(state.cur) || answerField.value === gradedValue) return;
  gradedValue = null;
  answerField.classList.remove("incorrect");
  setFeedback("");
});
// Enter checks ("change" also fires on blur - ignore that one).
answerField.addEventListener("change", () => {
  if (document.activeElement === answerField) check();
});

// The ▾ symbol menu, as in the castle.
const answerMenuBtn = $("answerMenuBtn");
const answerMenu = $("answerMenu");
function setAnswerMenu(open) {
  answerMenu.hidden = !open;
  answerMenuBtn.setAttribute("aria-expanded", String(open));
}
$("answerFieldWrap").addEventListener("mousedown", (e) => {
  if (e.target.closest("#answerMenuBtn, .field-menu-item")) e.preventDefault();
});
answerMenuBtn.addEventListener("click", () => setAnswerMenu(answerMenu.hidden));
answerMenu.addEventListener("click", (e) => {
  const item = e.target.closest(".field-menu-item");
  if (!item || solved(state.cur)) return;
  answerField.focus();
  answerField.insert(item.dataset.insert, { selectionMode: "placeholder" });
  answerField.dispatchEvent(new Event("input", { bubbles: true }));
  setAnswerMenu(false);
});
document.addEventListener("click", (e) => {
  if (!e.target.closest("#answerFieldWrap")) setAnswerMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !answerMenu.hidden) setAnswerMenu(false);
});

// Tablets: room below the page for MathLive's on-screen keyboard.
const virtualKeyboard = window.mathVirtualKeyboard;
if (virtualKeyboard) {
  const fit = () =>
    setTimeout(() => {
      const h = virtualKeyboard.visible ? virtualKeyboard.boundingRect.height : 0;
      document.body.style.paddingBottom = h ? `${h + 16}px` : "";
      if (h) $("feedback").scrollIntoView({ block: "nearest" });
    }, 30);
  virtualKeyboard.addEventListener("geometrychange", fit);
  virtualKeyboard.addEventListener("virtual-keyboard-toggle", fit);
}

// --- start-up ----------------------------------------------------------------------

const got = await start();
if (got) {
  let config = {};
  try {
    config = await within(10000, backend.config());
  } catch (e) {
    console.warn("homework: no deadline from the server", e);
  }
  const ext = got.data.doc.extension;
  state.extended = typeof ext === "number";
  state.deadline = state.extended ? ext : typeof config.deadline === "number" ? config.deadline : null;
  state.student = got.student;
  state.problems = JSON.parse(got.data.doc.problems);
  state.solves = got.data.solves || {};
  $("loading").hidden = true;
  $("layout").hidden = false;
  renderHeader();
  const first = state.problems.findIndex((_, i) => !solved(i));
  showExercise(first >= 0 ? first : 0);
  setInterval(renderAll, 30000); // the deadline may pass while the page is open
}

// ?test: the right answer for the current exercise, for trying the page out.
if (TEST) window.__hw = { state, answer: () => antiderivativeLatex(state.problems[state.cur]) };
