import "https://esm.run/mathlive@0.110.0"; // registers the <math-field> custom element
import { MathfieldElement } from "https://esm.run/mathlive@0.110.0";
import { ROOMS, MEDAL_LIST, CORE_IDS, FLOOR1_IDS, PARTS_IDS, CUB_IDS, SUB_IDS, TOP_IDS } from "./rooms.js";
import { cloudInit, cloudSave, currentStudent, switchStudent, sendFeedback, GROUPS } from "./cloud.js";

// esm.run's asset resolution for MathLive's math fonts is unreliable -
// point it at a CDN path that actually serves them.
MathfieldElement.fontsDirectory = "https://cdn.jsdelivr.net/npm/mathlive@0.110.0/fonts";
MathfieldElement.soundsDirectory = null;
// The on-screen keyboard's button (in the answer field, on computers too):
// its tooltip in Hebrew, whatever locale MathLive picks.
for (const locale of ["en", "he"]) {
  MathfieldElement.strings = { [locale]: { "tooltip.toggle virtual keyboard": "מקלדת מתמטית" } };
}

import {
  GENERATORS,
  problemLatex,
  antiderivativeLatex,
  solutionLatex,
  drawReviewPlan,
  generateReviewExercise,
  drawCubicReviewPlan,
  generateCubicReviewExercise,
  checkAnswer,
  ltr,
  NEAR_MISS_TEXT,
  ratio,
  pick,
  pow,
  partsPoly,
  partsLn,
  drawPartsReviewPlan,
  generatePartsReviewExercise,
  rv,
  R,
  one,
  sub,
  drawSubPlan,
  generateSubExercise,
  tCo,
  drawTopPlan,
  generateTopExercise,
} from "./math.js";

const ROOM_BY_ID = Object.fromEntries(ROOMS.map((r) => [r.id, r]));
const START_SCORE = 10;
const WRONG_COST = 1;
const SOLUTION_COST = 3;

// --- persistence (localStorage may be missing or throw: private mode etc.) --

// ?test (the lecturer's test panel, below) plays on its own copy, never on
// the server: no entry, nothing in the student table. ?test&group=software
// shows the game as that group sees it.
const TEST_MODE = new URLSearchParams(location.search).has("test");
const STORE_KEY = TEST_MODE ? "intapp.progress.test" : "intapp.progress.v1";

function loadStore() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && typeof s.rooms === "object") return s;
  } catch {
    // fall through to a fresh store
  }
  return { rooms: {} };
}

let store = loadStore();
// Who is playing, and the newer of this computer's and the server's copy
// (cloud.js). Asks for an ID number the first time; nothing is drawn before.
if (!TEST_MODE) {
  store = await cloudInit(store);
  // This computer keeps the copy chosen (a new student's new game replaces
  // whatever was played here before).
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // nothing kept locally
  }
}
const student = TEST_MODE ? null : currentStudent();
const viewGroup = TEST_MODE ? new URLSearchParams(location.search).get("group") : student?.group;
// Software engineering doesn't study rational functions II (cubic floor).
const hasPf2 = () => viewGroup !== "software";
// Without a floor II, floor I is just "rational functions".
const PF1_NAME = hasPf2() ? "פונקציות רציונליות I" : "פונקציות רציונליות";
// Beside the title: who is playing, and a way out on a shared computer.
if (student) {
  const el = document.getElementById("whoLine");
  el.innerHTML = `<span class="who-name"></span> · <span></span><button type="button">החלפת משתמש</button>`;
  el.children[0].textContent = student.name;
  el.children[1].textContent = GROUPS[student.group];
  el.querySelector("button").addEventListener("click", () => {
    if (confirm(`לצאת מהמשתמש של ${student.name}? ההתקדמות נשמרת בשרת.`)) switchStudent(STORE_KEY);
  });
  el.hidden = false;
}

// Feedback on the app, beside the name (in ?test too, kept on this computer).
// The group always goes with it; the name only if the student ticks the box.
if (student || TEST_MODE) {
  const el = document.getElementById("whoLine");
  if (!student) el.innerHTML = "<span>מצב בדיקה</span>";
  el.insertAdjacentHTML("beforeend", `<button type="button" id="feedbackBtn" class="feedback-btn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H10l-5 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" fill="currentColor"/></svg>משוב על האפליקציה</button>`);
  el.hidden = false;
  document.getElementById("feedbackBtn").addEventListener("click", openFeedbackDialog);
}

function openFeedbackDialog() {
  const back = document.createElement("div");
  back.className = "dialog-backdrop entry-backdrop";
  back.innerHTML = `
    <form class="dialog entry-dialog feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="feedbackTitle" novalidate>
      <h2 id="feedbackTitle">משוב על האפליקציה</h2>
      <p class="entry-lead">נשמח לשמוע כל דבר: מה אהבתם, מה הפריע או לא עבד, ורעיונות לשיפור. משוב חיובי ומשוב שלילי עוזרים באותה מידה. אפשר לשלוח כמה פעמים שרוצים.</p>
      <textarea name="text" rows="6" maxlength="1500" aria-label="המשוב" placeholder="כתבו כאן…"></textarea>
      <label class="feedback-name"><input type="checkbox" name="withName"> להציג למרצה את השם שלי</label>
      <p class="entry-note">בלי הסימון המשוב נשלח בלי שם.</p>
      <p class="entry-error" role="alert"></p>
      <div class="dialog-buttons">
        <button type="submit" class="primary-btn">שליחה</button>
        <button type="button" class="secondary-btn" data-close>ביטול</button>
      </div>
    </form>`;
  document.body.appendChild(back);
  const form = back.querySelector("form");
  const err = back.querySelector(".entry-error");
  const btn = form.querySelector("button[type=submit]");
  const close = () => back.remove();
  form.querySelector("[data-close]").addEventListener("click", close);
  form.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
  form.elements.text.focus();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = form.elements.text.value.trim();
    err.textContent = "";
    if (text.length < 2) return (err.textContent = "כתבו משהו לפני השליחה.");
    const fb = { text, group: student?.group || viewGroup || "other", name: form.elements.withName.checked ? student?.name || "בדיקה" : null };
    btn.disabled = true;
    btn.textContent = "שולחים…";
    try {
      if (student) await sendFeedback(fb);
      else localStorage.setItem("intapp.feedback.test", JSON.stringify([...JSON.parse(localStorage.getItem("intapp.feedback.test") || "[]"), fb]));
    } catch (e2) {
      console.warn("feedback not sent", e2);
      btn.disabled = false;
      btn.textContent = "שליחה";
      err.textContent = "השליחה נכשלה. בדקו את החיבור לאינטרנט ונסו שוב.";
      return;
    }
    form.innerHTML = `<h2>תודה!</h2><p class="entry-lead">המשוב נשלח${student ? "" : " (מצב בדיקה: נשמר רק במחשב הזה)"}.</p>
      <div class="dialog-buttons"><button type="button" class="primary-btn" data-close>סגירה</button></div>`;
    form.querySelector("[data-close]").addEventListener("click", close);
    form.querySelector("[data-close]").focus();
  });
}

// Where the map is: the ground floor or one of the towers above it.
// Saves from before the towers kept store.floor (2: partial fractions) and
// a single "stairs".
const PLACES = ["ground", "pf", "parts", "pf2", "sub", "top"];
if (!PLACES.includes(store.place)) store.place = store.floor === 2 ? "pf" : "ground";
if (store.place === "pf2" && !hasPf2()) store.place = "pf";
delete store.floor;
if (store.lastRoom === "stairs") store.lastRoom = "stairsPf";

function saveStore() {
  store.savedAt = Date.now();
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // progress just won't survive a reload
  }
  cloudSave(store);
}

function roomRecord(id) {
  if (!store.rooms[id]) store.rooms[id] = { best: null, wins: 0, run: null };
  return store.rooms[id];
}

const isConquered = (id) => roomRecord(id).wins > 0;

// The place the map shows: the ground floor (basic integrals) unless the
// student has gone up into a tower (or is in one of its rooms).
const currentPlace = () => (PLACES.includes(store.place) ? store.place : "ground");

// The ground floor, the parts tower and the rational tower's second floor are
// lines of rooms, each opening after the one before it; the rational tower's
// first floor has its own gate.
const isLinearPlace = (place) => place !== "pf";

// The rooms this one builds on that aren't conquered yet.
function missingRequirements(room) {
  return [].concat(room.requires || []).filter((id) => !isConquered(id));
}

const quotedTitles = (ids) => ids.map((id) => `"${ROOM_BY_ID[id].title}"`).join(", ");

// The upper wing (review, non-monic, the topic medal) opens once the three core
// rooms are conquered - or earlier, if the student opens its gate anyway.
const coreDone = () => CORE_IDS.every(isConquered);
const wingOpen = () => coreDone() || !!store.wingOpen;

// On the ground floor and in the parts tower going into a room is always
// free; what is barred is the way OUT of a room not won yet (an iron grate in
// its exit), until it is won or the student opens it anyway. In the
// partial-fractions tower the upper area opens as a whole (or when forced).
const hasExit = (id) => ROOMS.some((r) => isLinearPlace(r.place) && r.requires && r.requires[0] === id);
function exitForced(id) {
  if ((store.openedExits || {})[id]) return true;
  // Older stores: a room opened anyway, or the stairs.
  if (id === "linear" && store.stairsOpen) return true;
  return ROOMS.some((r) => r.requires && r.requires[0] === id && isLinearPlace(r.place) && (store.openedRooms || {})[r.id]);
}
const exitOpen = (id) => isConquered(id) || exitForced(id);
const exitBlocked = (id) => !!ROOM_BY_ID[id] && hasExit(id) && !exitOpen(id);

// A room the student can't reach yet: on a line, behind a barred exit.
function isLocked(room) {
  if (!room.requires) return false;
  const rec = roomRecord(room.id);
  if (rec.run || rec.wins > 0) return false;
  if (isLinearPlace(room.place)) return !exitOpen(room.requires[0]);
  return !wingOpen();
}

// The stairs up to the towers (both): past room 2's exit.
const stairsOpen = () => exitOpen("linear");

function recommendedRoomId() {
  if (currentPlace() === "ground") return FLOOR1_IDS.find((id) => !isConquered(id)) || null;
  if (currentPlace() === "parts") return PARTS_IDS.find((id) => !isConquered(id)) || (isConquered("partsReview") ? null : "partsReview");
  if (currentPlace() === "pf2") return CUB_IDS.find((id) => !isConquered(id)) || (isConquered("cubReview") ? null : "cubReview");
  if (currentPlace() === "sub") return SUB_IDS.find((id) => !isConquered(id)) || (isConquered("subReview") ? null : "subReview");
  if (currentPlace() === "top") return TOP_IDS.find((id) => !isConquered(id)) || null;
  if (!isConquered("repeated")) return "repeated";
  if (!isConquered("pf1")) return "pf1";
  if (!isConquered("irreducible")) return "irreducible";
  if (!isConquered("review")) return "review";
  if (!isConquered("nonmonic")) return "nonmonic";
  return null;
}

// Every room on this floor won: the won room with the lowest best score below
// 10 (the prep room aside), worth coming back to.
function improveRoomId() {
  let pick = null;
  for (const r of ROOMS) {
    if (r.place !== currentPlace() || r.kind === "prep" || !isConquered(r.id)) continue;
    const best = roomRecord(r.id).best;
    if (best < 10 && (!pick || best < roomRecord(pick).best)) pick = r.id;
  }
  return pick;
}

const scoreTier = (s) => (s >= 9 ? "high" : s >= 7 ? "mid" : "low");

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const mapView = $("mapView");
const roomView = $("roomView");
const conquestView = $("conquestView");
const medalView = $("medalView");
const towerEl = $("tower");

// --- sound -------------------------------------------------------------------
// A few short, quiet effects, synthesized with Web Audio (no sound files).
// Off on every load: the student turns it on with the button in the corner,
// and the choice is deliberately not saved.

let soundOn = false;
let audioCtx = null;
let masterGain = null;

function audio() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.7;
    masterGain.connect(audioCtx.destination);
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}

// One note: a pitch (sliding to f2), a quick rise and a fade.
function tone({ f, f2 = f, t = 0, dur = 0.2, type = "sine", vol = 0.1, attack = 0.005 }) {
  const c = audioCtx;
  const t0 = c.currentTime + t;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (f2 !== f) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(masterGain);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

// A burst of filtered noise: steps, clicks, iron, a rumble.
let noiseBuf = null;
function noise({ t = 0, dur = 0.1, vol = 0.1, freq = 1000, q = 1, type = "bandpass", attack = 0.003 }) {
  const c = audioCtx;
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t0 = c.currentTime + t;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const filter = c.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(masterGain);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + dur + 0.05);
}

const SFX = {
  // Soft footsteps for a walk of `ms` milliseconds.
  steps(ms) {
    const n = Math.max(1, Math.round(ms / 170));
    for (let i = 0; i < n; i++) noise({ t: i * 0.17, dur: 0.06, vol: 0.2, freq: 420 + (i % 2) * 90, type: "lowpass" });
  },
  // Into a room: a heavy door, low and short.
  door() {
    tone({ f: 120, f2: 70, dur: 0.3, type: "triangle", vol: 0.14 });
    noise({ dur: 0.2, vol: 0.05, freq: 600, type: "lowpass" });
  },
  // Up (or down) the stairs: steps rising (or falling) in pitch.
  stairs(up) {
    for (let i = 0; i < 5; i++) {
      const k = up ? i : 4 - i;
      noise({ t: i * 0.13, dur: 0.06, vol: 0.28, freq: 380 * 1.18 ** k, q: 2 });
    }
  },
  // An iron grate drawn up: a chain's rattle, then a clunk at the top.
  grate() {
    for (let i = 0; i < 9; i++) noise({ t: i * 0.07, dur: 0.035, vol: 0.05, freq: 2400 + (i % 3) * 300, q: 9 });
    tone({ f: 95, f2: 60, t: 0.68, dur: 0.3, type: "triangle", vol: 0.12 });
  },
  // A padlock springing open: two small clicks.
  padlock() {
    noise({ dur: 0.03, vol: 0.35, freq: 3200, q: 6 });
    noise({ t: 0.11, dur: 0.04, vol: 0.3, freq: 2600, q: 6 });
  },
  // The gate's doors swinging open: a slow low rumble.
  gate() {
    noise({ dur: 1.3, vol: 0.09, freq: 170, type: "lowpass", attack: 0.35 });
    tone({ f: 58, f2: 46, dur: 1.3, type: "triangle", vol: 0.08, attack: 0.35 });
  },
  // A room won: a soft rising chord; a perfect run adds the octave.
  win(perfect) {
    const notes = [261.63, 329.63, 392, 523.25];
    if (perfect) notes.push(659.25);
    notes.forEach((f, i) => tone({ f, t: i * 0.1, dur: 1.4, type: "triangle", vol: 0.06, attack: 0.02 }));
  },
  // Torches catching fire: a soft rising whoosh.
  ignite() {
    noise({ dur: 0.55, vol: 0.07, freq: 700, q: 0.8, attack: 0.18 });
    noise({ t: 0.1, dur: 0.5, vol: 0.05, freq: 1500, q: 0.8, attack: 0.2 });
  },
  // An answer: right - two small high notes up; wrong - one soft low note down.
  correct() {
    tone({ f: 659.25, dur: 0.14, vol: 0.05 });
    tone({ f: 880, t: 0.08, dur: 0.22, vol: 0.05 });
  },
  wrong() {
    tone({ f: 220, f2: 185, dur: 0.22, type: "triangle", vol: 0.08, attack: 0.01 });
  },
  // A piece of the medal clicking into place: a small bright chink.
  piece() {
    tone({ f: 1318.5, dur: 0.16, vol: 0.035 });
    noise({ dur: 0.03, vol: 0.12, freq: 4200, q: 5 });
  },
  // The medal set on its pedestal: a deep gong, then a calm major chord as
  // its score appears.
  medal() {
    noise({ dur: 0.3, vol: 0.12, freq: 220, type: "lowpass" });
    tone({ f: 98, f2: 96, dur: 3.4, vol: 0.22, attack: 0.01 });
    tone({ f: 147, dur: 2.8, vol: 0.06, attack: 0.02 });
    tone({ f: 196, dur: 2.4, type: "triangle", vol: 0.06, attack: 0.02 });
    tone({ f: 293.7, dur: 1.6, type: "triangle", vol: 0.025, attack: 0.02 });
    [196, 246.94, 293.66, 392].forEach((f, i) =>
      tone({ f, t: 1.15 + i * 0.07, dur: 2, type: "triangle", vol: 0.05, attack: 0.04 })
    );
  },
  // A boss: one deep drum beat and a low note under it.
  boss() {
    tone({ f: 82, f2: 44, dur: 0.6, vol: 0.2 });
    tone({ f: 110, t: 0.05, dur: 1.2, type: "triangle", vol: 0.05, attack: 0.25 });
    tone({ f: 116.5, t: 0.05, dur: 1.2, type: "triangle", vol: 0.03, attack: 0.25 });
  },
};

function sfx(name, ...args) {
  if (!soundOn || document.hidden || !audio()) return;
  try {
    SFX[name](...args);
  } catch {
    // no sound is fine
  }
}

const SOUND_ICON_OFF =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/></svg>';
const SOUND_ICON_ON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';

function renderSoundBtn() {
  const btn = $("soundBtn");
  btn.innerHTML = soundOn ? SOUND_ICON_ON : SOUND_ICON_OFF;
  btn.setAttribute("aria-pressed", String(soundOn));
  btn.title = soundOn ? "השתקה" : "הפעלת צלילים";
  btn.setAttribute("aria-label", btn.title);
}

$("soundBtn").addEventListener("click", (e) => {
  soundOn = !soundOn;
  renderSoundBtn();
  // Let go of the focus, so Enter goes back to the map (into the room the
  // marker stands in) instead of toggling the sound again.
  e.currentTarget.blur();
  if (soundOn) sfx("padlock"); // a small click: sound is on
});
renderSoundBtn();

// --- going into a room and back: the map zooms in on the room, and out ---

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let mapZoom = null; // the zoom-in, held at its end until the room is showing
let lastView = null;

// Point of the map (relative to the map view) at the centre of an element.
function mapOrigin(el) {
  const v = mapView.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return `${r.left + r.width / 2 - v.left}px ${r.top + r.height / 2 - v.top}px`;
}

function zoomIntoRoom(id) {
  if (ROOM_BY_ID[id]) sfx("door");
  const el = nodeEl(id);
  if (!el || reducedMotion()) return Promise.resolve();
  mapView.style.transformOrigin = mapOrigin(el);
  mapZoom = mapView.animate(
    [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(2.4)", opacity: 0 }],
    { duration: 380, easing: "cubic-bezier(0.5, 0, 0.75, 0.4)", fill: "forwards" }
  );
  return mapZoom.finished.catch(() => {});
}

function zoomOutOfRoom(id) {
  if (mapZoom) {
    mapZoom.cancel();
    mapZoom = null;
  }
  const el = id && nodeEl(id);
  if (!el || reducedMotion()) return;
  mapView.style.transformOrigin = mapOrigin(el);
  mapView.animate(
    [{ transform: "scale(2.2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }],
    { duration: 420, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" }
  );
}

function showView(view) {
  const from = lastView;
  lastView = view;
  if ((view === roomView || view === medalView) && !reducedMotion()) {
    view.animate(
      [{ transform: "scale(0.94)", opacity: 0 }, { transform: "none", opacity: 1 }],
      { duration: from === mapView ? 300 : 0, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" }
    );
  }
  for (const v of [mapView, roomView, conquestView, medalView, castleView]) v.hidden = v !== view;
  window.scrollTo(0, 0);
}

// --- map --------------------------------------------------------------------

let justConquered = null; // room id whose card flips on the next map render
let justLit = null; // ...and whose torches catch fire then (its first win only)


// A gold victory banner hanging on a completed room.
const PENNANT_SVG =
  '<svg class="conquered-flag" viewBox="0 0 24 34" aria-hidden="true"><rect class="rod" x="0" y="0" width="24" height="3" rx="1.5"/><path class="cloth" d="M3 3h18v28l-9-6-9 6z"/><path class="star" d="M12 7.5l1.9 3.9 4.3.6-3.1 3 .7 4.3-3.8-2-3.8 2 .7-4.3-3.1-3 4.3-.6z"/></svg>';

function nodeDotsHtml(room, doneCount, currentIndex = -1) {
  return room.nodes
    .map((n, i) => {
      const cls = ["mini-node"];
      if (n.boss) cls.push("boss");
      if (i < doneCount) cls.push("done");
      if (i === currentIndex) cls.push("current");
      return `<span class="${cls.join(" ")}"></span>`;
    })
    .join('<span class="mini-conn"></span>');
}

// A card shows only the room's name and where the student stands in it;
// everything else lives in the small (i) popover (hover, or tap on tablets).
function roomCardHtml(room) {
  const rec = roomRecord(room.id);
  const onLineFloor = isLinearPlace(room.place);
  const locked = !onLineFloor && isLocked(room); // a line has grates, not locked rooms
  const conquered = rec.wins > 0;
  // The room to do next - or, once every room here is won, the one with the
  // lowest best score, to come back to.
  const nextId = recommendedRoomId();
  const recommended = nextId === room.id || (!nextId && improveRoomId() === room.id);
  const tag = !recommended || locked ? "" : conquered ? "אפשר לשפר" : "הבא";
  const classes = ["room-card", `room-${room.kind}`];
  if (locked) classes.push("locked");
  if (conquered) classes.push("conquered");
  if (rec.run) classes.push("in-progress");
  if (recommended && !locked) classes.push("recommended");
  if (justConquered === room.id) classes.push("just-conquered");

  let side = "";
  if (conquered) {
    side = `<span class="wins" title="מספר הניצחונות בחדר">×${rec.wins}</span>` +
      `<span class="score-chip small tier-${scoreTier(rec.best)}" title="הציון הטוב ביותר">${rec.best}</span>`;
  }

  const info = [`<div class="info-en" dir="ltr">${room.en}</div>`, `<div class="info-tag">${room.tag}${room.stars ? " " + "★".repeat(room.stars) : ""}</div>`];
  if (room.blurb) info.push(`<div>${room.blurb}</div>`);
  if (onLineFloor && exitBlocked(room.id)) info.push(`<div class="info-note">היציאה נפתחת כשמסיימים את החדר.</div>`);
  if (locked) {
    const missing = missingRequirements(room);
    const nums = missing.map((id) => ROOM_BY_ID[id].num).join(", ");
    info.push(`<div class="info-note">נפתח אחרי ${missing.length > 1 ? "חדרים" : "חדר"} <bdi dir="ltr">${nums}</bdi>.</div>`);
  }
  if (rec.run) info.push(`<div class="info-note">בתהליך: תרגיל ${rec.run.node + 1} מתוך ${room.nodes.length} · ניקוד כרגע: ${rec.run.score}</div>`);
  if (conquered) info.push(`<div class="info-note">ניצחתם בחדר ${rec.wins === 1 ? "פעם אחת" : `${rec.wins} פעמים`} · השיא: ${rec.best}</div>`);

  const done = rec.run ? rec.run.node : conquered ? room.nodes.length : 0;
  return `
    <div class="${classes.join(" ")}" data-room="${room.id}" role="button" tabindex="0">
      ${conquered ? PENNANT_SVG : ""}
      ${tag ? `<span class="next-tag">${tag}</span>` : ""}
      ${onLineFloor ? exitGrateHtml(room.id) : ""}
      ${roomTorchesHtml(conquered, justLit === room.id)}
      <div class="room-head">
        ${room.num ? `<span class="room-num" title="הסדר המומלץ">${room.num}</span>` : ""}<span class="room-title">${room.title}</span>
        <span class="info-wrap">
          <button type="button" class="info-btn" data-info aria-label="מידע על החדר" aria-expanded="false">i</button>
          <span class="room-info" role="tooltip">${info.join("")}</span>
        </span>
      </div>
      ${room.label ? `<div class="room-label">${room.label}</div>` : ""}
      <div class="room-progress">
        <div class="mini-path">${nodeDotsHtml(room, done, rec.run ? rec.run.node : -1)}</div>
        <div class="room-side">${side}</div>
      </div>
    </div>`;
}

// Arched wooden door in the outer wall: the way into the floor.
const DOOR_SVG = `
  <svg class="map-door" viewBox="0 0 60 56" aria-hidden="true">
    <path class="door-frame" d="M2 56V26a28 26 0 0 1 56 0v30z"/>
    <path class="door-wood" d="M8 56V27a22 21 0 0 1 44 0v29z"/>
    <path class="door-planks" d="M19 56V10M30 56V6M41 56V10"/>
    <path class="door-band" d="M8 24h44M8 44h44"/>
    <circle class="door-ring" cx="37" cy="36" r="2.6"/>
  </svg>`;

// A torch on the bare rock of an empty map cell, with a pool of warm light
// around it (laptops and tablets only - the phone layout has no empty cells).
const mapTorch = (col, row, cls = "") =>
  `<div class="cell map-torch${cls}" style="grid-column:${col};grid-row:${row}" aria-hidden="true">${torchHtml(col < 3 ? "l" : "r")}</div>`;

// Every floor wakes up as it is won: each room has two small torches on the
// wall above it, cold until the room is won; they catch fire once, right
// after the win (`lighting`). A floor's big torches light when its main rooms
// are won (`core`), the last ones when all are, and the floor's name gets a
// gold frame when every room is.
const roomTorchesHtml = (lit, lighting) =>
  `<span class="room-torches${lit ? " lit" : ""}${lighting ? " lighting" : ""}" aria-hidden="true">${torchHtml("l")}${torchHtml("r")}</span>`;

function floorLighting(place, coreIds) {
  const ids = ROOMS.filter((r) => r.place === place).map((r) => r.id);
  const fresh = !!justLit && ids.includes(justLit);
  if (fresh && !reducedMotion()) setTimeout(() => sfx("ignite"), 1000);
  const done = ids.every(isConquered);
  const lit = (on, byThisWin) => (on ? (fresh && byThisWin ? " lit lighting" : " lit") : "");
  return {
    core: lit(coreIds.every(isConquered), coreIds.includes(justLit)),
    all: lit(done, true),
    label: done ? " floor-done" : "",
  };
}

// A doorway through the wall between two areas of the map.
const doorway = (col, row) => `<div class="doorway" style="grid-column:${col};grid-row:${row}" aria-hidden="true"></div>`;

// The iron grate across a room's exit, on a line. Drawn while the exit is
// barred - and, closed, once more right after the win, so playUnlock() can
// raise it in front of the student.
function exitGrateHtml(id) {
  if (!hasExit(id)) return "";
  const rising = pendingUnlock && pendingUnlock.exit === id;
  if (exitOpen(id) && !rising) return "";
  return `<span class="exit-grate" data-exit="${id}" aria-label="היציאה חסומה">${GRATE_SVG}</span>`;
}

const GRATE_SVG = `
  <svg viewBox="0 0 20 58" aria-hidden="true" preserveAspectRatio="none">
    <rect x="1.5" y="1.5" width="17" height="53" rx="1" fill="rgba(30, 26, 22, 0.35)" stroke="#2b2620" stroke-width="3"/>
    <path d="M7.2 2V54M12.8 2V54" stroke="#2b2620" stroke-width="2.6"/>
    <path d="M2 16H18M2 40H18" stroke="#2b2620" stroke-width="2.6"/>
    <path d="M7.2 54v3M12.8 54v3M2.5 54v3M17.5 54v3" stroke="#2b2620" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`;

// One padlock on the wing's gate, numbered after its core room.
function padlockSvg(n, open) {
  return `
    <svg class="padlock${open ? " open" : ""}" viewBox="0 0 24 30" role="img" aria-label="מנעול ${n}${open ? " - פתוח" : ""}">
      <path class="shackle" d="M6.5 13V8.5a5.5 5.5 0 0 1 11 0V13"/>
      <rect class="lock-body" x="2.5" y="12" width="19" height="16" rx="3"/>
      <text x="12" y="24.5" text-anchor="middle">${n}</text>
    </svg>`;
}

// --- medals: one per topic, shown in the medals room (the button beside the map) ---
// A medal is earned by winning its rooms; its score is their average best.
// Upgrades: a gold rim for the review room (and, rational functions only, a
// star for the optional room).

const MEDALS = MEDAL_LIST.filter((m) => m.id !== "pf2" || hasPf2()).map((m) => (m.id === "pf" ? { ...m, title: PF1_NAME } : m));

const MEDAL_COLORS = { high: "#3f8a5c", mid: "#c08a12", low: "#b5523b" };


function medalState(medal) {
  const earned = medal.rooms.every(isConquered);
  const avg = earned ? medal.rooms.reduce((s, id) => s + roomRecord(id).best, 0) / medal.rooms.length : null;
  return {
    id: medal.id,
    title: medal.title,
    earned,
    avg: avg === null ? null : Math.round(avg * 10) / 10,
    gold: !!medal.gold && isConquered(medal.gold.room),
    star: !!medal.star && isConquered(medal.star.room),
    pieces: medal.rooms.map(isConquered), // one piece of the medal per room won
  };
}

// The medal's disc cut into one slice per room. Slices already won are a plain
// gold - no colour or number, since the score isn't known until the medal is.
function medalSlices(n, got = () => true, attrs = () => "") {
  if (n === 1) return `<circle cx="60" cy="58" r="34" class="${got(0) ? "mp-got" : "mp-gap"}"${attrs(0)}/>`;
  const pt = (k) => {
    const a = ((-90 + (k * 360) / n) * Math.PI) / 180;
    return `${(60 + 34 * Math.cos(a)).toFixed(2)} ${(58 + 34 * Math.sin(a)).toFixed(2)}`;
  };
  let out = "";
  for (let i = 0; i < n; i++) {
    out += `<path d="M60 58L${pt(i)}A34 34 0 0 1 ${pt(i + 1)}Z" class="${got(i) ? "mp-got" : "mp-gap"}"${attrs(i)}/>`;
  }
  return out;
}

// A small medal beside the floor's name: its pieces so far, or the earned
// medal with its score.
function medalMiniHtml(medalId) {
  const m = medalState(MEDALS.find((md) => md.id === medalId));
  const got = m.pieces.filter(Boolean).length;
  const label = m.earned ? `מדליה: ממוצע ${m.avg}` : `המדליה: ${got} מתוך ${m.pieces.length} חלקים`;
  const body = m.earned
    ? `${medalRim(m.id, "medal-rim")}<circle cx="60" cy="58" r="30" fill="${MEDAL_COLORS[scoreTier(m.avg)]}"/>
       <text x="60" y="69" text-anchor="middle" class="medal-avg">${m.avg}</text>`
    : medalSlices(m.pieces.length, (i) => m.pieces[i]);
  return `<svg class="medal-mini${m.earned ? " earned" : ""}${m.gold ? " gold" : ""}" viewBox="22 20 76 76" role="img" aria-label="${label}"><title>${label}</title>${body}</svg>`;
}

const allMedalStates = () => MEDALS.map(medalState);
const medalSig = (m) => (m.earned ? `${m.avg}|${m.gold}|${m.star}` : "");
// Earned (or changed) since the student last looked at the medals room.
// (Older stores kept one string, store.medalSeen, for the rational medal.)
const medalsSeen = () => store.medalsSeen || { pf: store.medalSeen };
const medalIsNew = (m) => m.earned && medalsSeen()[m.id] !== medalSig(m);

// Each tower's medal has its own rim shape (the colour is the score): a
// coin with a toothed edge for rational functions, an octagon for parts, a
// shield for substitution. Centre (60, 58); the disc inside has r = 30.
function medalRimD(id) {
  const pts = (n, r, turn) => Array.from({ length: n }, (_, k) => {
    const a = ((turn + (k * 360) / n) * Math.PI) / 180;
    const rr = typeof r === "function" ? r(k) : r;
    return `${(60 + rr * Math.cos(a)).toFixed(2)} ${(58 + rr * Math.sin(a)).toFixed(2)}`;
  });
  if (id === "parts") return `M${pts(8, 37, 22.5).join("L")}Z`;
  if (id === "sub") return "M30 22H90Q94 22 94 26V56Q94 82 60 96Q26 82 26 56V26Q26 22 30 22Z";
  return `M${pts(48, (k) => (k % 2 ? 34 : 36.5), -90).join("L")}Z`;
}
const medalRim = (id, cls) => `<path d="${medalRimD(id)}" class="${cls}" stroke-linejoin="round"/>`;
// The topic's mark at the top of the disc, the same as in the floor panel.
const medalMark = (id) => ({ pf: "½", pf2: "x³", parts: "uv", sub: "t" })[id] || "∫";

// Two laurel branches curving up either side of the medal.
function laurelLeaves(color) {
  let leaves = "";
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const deg = 250 - i * 22; // from the bottom, up the side
      const a = (deg * Math.PI) / 180;
      const x = 60 + side * 47 * Math.cos(a);
      const y = 58 - 47 * Math.sin(a);
      const rot = side * (deg - 90);
      leaves += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="3.6" ry="8" transform="rotate(${rot.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${color}"/>`;
    }
  }
  return leaves;
}

function medalSvg(m) {
  const star = '<path class="medal-star" d="M60 4l3.8 7.8 8.6 1.2-6.2 6 1.5 8.6L60 23.5l-7.7 4.1 1.5-8.6-6.2-6 8.6-1.2z"/>';
  const ribbon = `
    <path class="medal-ribbon" d="M10 94h100l-6 9 6 9H10l6-9z"/>
    <text class="medal-ribbon-text" x="60" y="106.5" text-anchor="middle">${m.title}</text>`;
  if (!m.earned) {
    const pieces = m.pieces || [];
    const got = pieces.filter(Boolean).length;
    return `
      <svg class="medal empty" viewBox="0 0 120 116" role="img" aria-label="המדליה עוד לא הושגה: ${got} מתוך ${pieces.length} חלקים">
        <g opacity="0.3">${laurelLeaves("#8c8270")}</g>
        ${medalRim(m.id, "medal-outline")}
        ${pieces.length ? medalSlices(pieces.length, (i) => pieces[i]) : '<text x="60" y="69" text-anchor="middle" class="medal-q">?</text>'}
        ${ribbon}
      </svg>`;
  }
  const fill = MEDAL_COLORS[scoreTier(m.avg)];
  return `
    <svg class="medal${m.gold ? " gold" : ""}" viewBox="0 0 120 116" role="img" aria-label="מדליה: ממוצע ${m.avg}">
      ${laurelLeaves(m.gold ? "#c9a227" : "#6f8f4e")}
      ${medalRim(m.id, "medal-rim")}
      <circle cx="60" cy="58" r="30" fill="${fill}"/>
      <circle cx="60" cy="58" r="26" class="medal-inner"/>
      <text x="60" y="47" text-anchor="middle" class="medal-int">${medalMark(m.id)}</text>
      <text x="60" y="72" text-anchor="middle" class="medal-avg">${m.avg}</text>
      ${m.star ? star : ""}
      ${ribbon}
    </svg>`;
}

// The old medal room on the rational floor (node "trophy"): the stairs up to
// the tower's second floor, cubic denominators. Part of the upper area, so it
// opens with the gate.
function trophyHtml() {
  // A group without that floor: an empty room, as it was before the stairs.
  if (!hasPf2()) return `<div class="room-card room-medals room-empty" data-node="trophy" aria-hidden="true"></div>`;
  return `
    <div class="room-card room-medals room-stairs-up" data-node="trophy" role="button" tabindex="0" aria-label="מדרגות לפונקציות רציונליות II: מכנה ממעלה 3">
      ${stairsSvg(false)}
      <div class="room-head"><span class="room-title">פונקציות רציונליות II</span><span class="stairs-sub">מכנה ממעלה 3</span></div>
    </div>`;
}

// A carved stone pedestal for the medal: a slab on top, a fluted column, and
// two steps at the foot, with a pool of light on its top.
const PEDESTAL_SVG = `
  <svg class="pedestal" viewBox="0 0 180 130" aria-hidden="true">
    <defs>
      <linearGradient id="pedStone" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#7d715e"/><stop offset="0.45" stop-color="#cfc3a8"/><stop offset="1" stop-color="#6f6453"/>
      </linearGradient>
    </defs>
    <ellipse class="ped-light" cx="90" cy="9" rx="60" ry="7"/>
    <rect x="22" y="8" width="136" height="14" rx="2" fill="url(#pedStone)" stroke="#3e362c"/>
    <rect x="34" y="22" width="112" height="6" fill="#8d806a" stroke="#3e362c"/>
    <rect x="44" y="28" width="92" height="70" fill="url(#pedStone)" stroke="#3e362c"/>
    <path d="M58 30V96M72 30V96M86 30V96M100 30V96M114 30V96M128 30V96" stroke="#5e5446" stroke-opacity="0.55" stroke-width="2"/>
    <rect x="34" y="98" width="112" height="10" fill="url(#pedStone)" stroke="#3e362c"/>
    <rect x="20" y="108" width="140" height="14" rx="2" fill="url(#pedStone)" stroke="#3e362c"/>
  </svg>`;

// The medals room: a torch-lit hall with a pedestal per medal, each with its
// score and what is still open. A medal seen here for the first time shines.
function renderMedalView() {
  const states = allMedalStates();
  const fresh = states.map(medalIsNew);
  if (fresh.some(Boolean)) {
    store.medalsSeen = Object.fromEntries(states.map((m) => [m.id, medalSig(m)]));
    saveStore();
  }
  const item = (done, text) =>
    `<li class="${done ? "done" : ""}"><span class="check" aria-hidden="true">${done ? "✓" : ""}</span>${text}</li>`;
  const spot = (m, i) => {
    const medal = MEDALS[i];
    const n = medal.rooms.length;
    return `
      <div class="medal-spot${m.earned ? " lit" : ""}">
        <div class="medal-alcove">
          <div class="medal-beam" aria-hidden="true"></div>
          <div class="medal-big${fresh[i] ? " medal-new" : ""}">${medalSvg(m)}</div>
          ${PEDESTAL_SVG}
        </div>
        <div class="medal-score">${m.earned ? `ממוצע ${{ 2: "שני ", 3: "שלושת " }[n] || ""}החדרים: <b>${m.avg}</b>` : "המדליה עוד לא הושגה"}</div>
        <ul class="medal-checklist">${item(m.earned, medal.need)}</ul>
        ${medal.gold || medal.star ? `
          <div class="medal-extras">
            <div class="medal-extras-head">שדרוגים</div>
            <ul class="medal-checklist">
              ${medal.gold ? item(m.gold, `<span class="extra-what">זהב</span> ${medal.gold.text}`) : ""}
              ${medal.star ? item(m.star, `<span class="extra-what">כוכב</span> ${medal.star.text}`) : ""}
            </ul>
          </div>` : ""}
      </div>`;
  };
  // The summit's crown on a pedestal of its own, after the medals: both its
  // rooms won (it takes no medals - its door can be opened early).
  const crowned = TOP_IDS.every(isConquered);
  const crownSpot = `
      <div class="medal-spot crown-spot${crowned ? " lit" : ""}">
        <div class="medal-alcove">
          <div class="medal-beam" aria-hidden="true"></div>
          <div class="medal-big">${crownSvg(crowned)}</div>
          ${PEDESTAL_SVG}
        </div>
        <div class="medal-score">${crowned ? "הכתר הושג" : "הכתר עוד לא הושג"}</div>
        <ul class="medal-checklist">${TOP_IDS.map((id) => item(isConquered(id), ROOM_BY_ID[id].title)).join("")}</ul>
      </div>`;
  $("medalStage").innerHTML = `
    <div class="medal-hall">
      ${torchHtml("l")}${torchHtml("r")}
      ${states.map(spot).join("")}
      ${crownSpot}
    </div>`;
}

// The summit's crown, drawn like the medals (same box and ribbon): gold, or a
// dashed outline while not won.
function crownSvg(won) {
  const shape = "M22 82L14 36L40 58L60 22L80 58L106 36L98 82Z";
  const ribbon = `
    <path class="medal-ribbon" d="M10 94h100l-6 9 6 9H10l6-9z"/>
    <text class="medal-ribbon-text" x="60" y="106.5" text-anchor="middle">פסגת האינטגרלים</text>`;
  return won
    ? `<svg class="medal crown" viewBox="0 0 120 116" role="img" aria-label="הכתר">
        <path d="${shape}" class="crown-body"/>
        <rect x="22" y="76" width="76" height="10" rx="2" class="crown-band"/>
        <circle cx="60" cy="22" r="5" class="crown-gem"/><circle cx="14" cy="36" r="4" class="crown-gem"/><circle cx="106" cy="36" r="4" class="crown-gem"/>
        <text x="60" y="70" text-anchor="middle" class="crown-int">∫</text>
        ${ribbon}
      </svg>`
    : `<svg class="medal empty crown" viewBox="0 0 120 116" role="img" aria-label="הכתר עוד לא הושג">
        <path d="${shape}" class="medal-outline"/>
        ${ribbon}
      </svg>`;
}

// The medals button beside the map: glows while a medal waits unseen.
function renderMedalsBtn() {
  $("medalsBtn").classList.toggle("has-new", allMedalStates().some(medalIsNew));
}

// Back on the map after a first win in a core room: once the zoom-out has
// settled, that padlock jiggles and springs open; if it was the last one, the
// gate doors swing open and the fog lifts off the upper wing.
function playUnlock() {
  const u = pendingUnlock;
  pendingUnlock = null;
  if (!u) return;
  const t0 = reducedMotion() ? 0 : 750;
  if (u.exit) {
    // On a line: the grate across the room's exit slides up and is gone.
    const grate = towerEl.querySelector(`.exit-grate[data-exit="${u.exit}"]`);
    setTimeout(() => {
      if (!grate) return;
      grate.classList.add("rising");
      sfx("grate");
    }, t0);
    setTimeout(() => grate && grate.remove(), t0 + 1000);
    return;
  }
  const lock = towerEl.querySelectorAll(".padlock")[u.lock - 1];
  setTimeout(() => lock && lock.classList.add("unlocking"), t0);
  setTimeout(() => {
    if (!lock) return;
    sfx("padlock");
    lock.classList.add("open");
    lock.setAttribute("aria-label", `מנעול ${u.lock} - פתוח`);
  }, t0 + 420);
  if (!u.gate) return;
  setTimeout(() => {
    const passage = towerEl.querySelector(".passage");
    if (passage) passage.classList.add("open");
    sfx("gate");
    towerEl.querySelectorAll("[data-open-wing]").forEach((b) => b.remove());
    towerEl.querySelectorAll(".wing.fogged").forEach((c) => c.classList.replace("fogged", "wing-reveal"));
  }, t0 + 1300);
}

function goToMedals() {
  location.hash = "#/medals";
}

$("medalBackBtn").addEventListener("click", () => goToMap());
$("medalsBtn").addEventListener("click", () => goToMedals());

// The stairs on the ground floor, one per tower.
const STAIRS_TO = { pf: "stairsPf", parts: "stairsParts", sub: "stairsSub", top: "stairsTop" };
const STAIRS_PLACE = { stairsPf: "pf", stairsParts: "parts", stairsSub: "sub", stairsTop: "top", trophy: "pf2" };
// Where a place's way down leads, and where the marker arrives there.
const PLACE_BELOW = { pf: "ground", parts: "ground", sub: "ground", top: "ground", pf2: "pf" };
const ARRIVE_BELOW = { pf: "stairsPf", parts: "stairsParts", sub: "stairsSub", top: "stairsTop", pf2: "trophy" };

// Up or down the stairs: the map of the other place comes in, with the
// marker standing where the stairs arrive (a tower's way down, or that
// tower's stairs on the ground floor) - or, from the floor panel, at `at`.
function goToPlace(place, at) {
  const from = currentPlace();
  store.place = place;
  const down = PLACE_BELOW[from] === place;
  store.lastRoom = at || (down ? ARRIVE_BELOW[from] : "entrance");
  saveStore();
  if (mapZoom) {
    mapZoom.cancel();
    mapZoom = null;
  }
  renderMap();
  window.scrollTo(0, 0);
  if (!reducedMotion()) {
    mapView.animate(
      [{ transform: `translateY(${down || place === "ground" ? -24 : 24}px)`, opacity: 0 }, { transform: "none", opacity: 1 }],
      { duration: 380, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" }
    );
  }
}

const goUpstairs = (stairs) => {
  if (stairs === "stairsTop" && !summitOpen()) {
    openSummitDialog(() => goUpstairs(stairs));
    return Promise.resolve();
  }
  sfx("stairs", true);
  return zoomIntoRoom(stairs).then(() => goToPlace(STAIRS_PLACE[stairs]));
};
const goDownstairs = () => {
  sfx("stairs", false);
  goToPlace(PLACE_BELOW[currentPlace()] || "ground");
};

function renderMap() {
  const place = currentPlace();
  if (place === "ground") renderBasicFloor();
  else if (place === "parts") renderPartsFloor();
  else if (place === "pf2") renderCubicFloor();
  else if (place === "sub") renderSubFloor();
  else if (place === "top") renderTopFloor();
  else renderRationalFloor();
  renderTowerNav();
}

// --- the floor panel: the castle in cross-section ----------------------------
// Beside the map: the ground floor at the bottom, the towers side by side
// above it. A click goes straight to a place; a locked tower asks, with
// "open anyway". The partial-fractions tower's gate to its upper area is not
// here: it is opened on the map, by hand.

const towerNavEl = $("towerNav");

function towerNavItems() {
  const place = currentPlace();
  const towers = [
    {
      go: "pf",
      mark: "½",
      name: PF1_NAME,
      sub: "מכנה ממעלה 2",
      full: `${PF1_NAME} · מכנה ממעלה 2`,
      locked: !stairsOpen(),
      done: coreDone(),
      here: place === "pf",
    },
    {
      go: "pf2",
      mark: "x³",
      name: "פונקציות רציונליות II",
      sub: "מכנה ממעלה 3",
      full: "פונקציות רציונליות II · מכנה ממעלה 3",
      locked: !stairsOpen() || !wingOpen(),
      done: CUB_IDS.every(isConquered),
      here: place === "pf2",
    },
    {
      go: "parts",
      mark: "uv",
      name: "אינטגרציה בחלקים",
      full: "מגדל האינטגרציה בחלקים",
      locked: !stairsOpen(),
      done: PARTS_IDS.every(isConquered),
      here: place === "parts",
    },
    {
      go: "sub",
      mark: "t",
      name: "הצבה",
      full: "מגדל ההצבה",
      locked: !stairsOpen(),
      done: SUB_IDS.every(isConquered),
      here: place === "sub",
    },
    {
      go: "top",
      mark: "♛",
      name: "פסגת האינטגרלים",
      full: "פסגת האינטגרלים",
      locked: !summitOpen(),
      done: TOP_IDS.every(isConquered),
      here: place === "top",
    },
  ].filter((t) => t.go !== "pf2" || hasPf2());
  const ground = {
    go: "ground",
    mark: "∫",
    name: "קומת הקרקע",
    sub: "אינטגרלים בסיסיים",
    full: "קומת הקרקע · אינטגרלים בסיסיים",
    locked: false,
    done: FLOOR1_IDS.every(isConquered),
    here: place === "ground",
  };
  return { towers, ground };
}

function towerNavButton(f) {
  const cls = ["tn-floor"];
  if (f.here) cls.push("here");
  if (f.locked) cls.push("locked");
  if (f.done) cls.push("done");
  const state = f.locked ? padlockSvg("", false) : f.done ? '<span class="tn-done" title="הושלם">✓</span>' : "";
  const label = `${f.full}${f.locked ? " - נעול" : ""}${f.here ? " - אתם כאן" : ""}`;
  return `
    <button type="button" class="${cls.join(" ")}" data-go="${f.go}" title="${label}" aria-label="${label}"${f.here ? ' aria-current="location"' : ""}>
      <span class="tn-mark" dir="ltr">${f.mark}</span>
      <span class="tn-text"><span class="tn-name">${f.name}</span>${f.sub ? `<span class="tn-sub">${f.sub}</span>` : ""}</span>
      <span class="tn-state">${state}</span>
      ${f.here ? '<span class="tn-here" aria-hidden="true"></span>' : ""}
    </button>`;
}

// A plain list of the places, with the castle (the big picture) on top.
function renderTowerNav() {
  const { towers, ground } = towerNavItems();
  towerNavEl.innerHTML = `
    <button type="button" class="tn-castle" data-castle title="הטירה" aria-label="הטירה">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21V9h3v3h2V6h3v3h2V6h3v6h2V9h3v12z"/><path d="M10 21v-4a2 2 0 0 1 4 0v4" fill="#2c2721"/></svg>
      <span class="tn-name">הטירה</span>
    </button>
    <div class="tn-list">${[ground, ...towers].map(towerNavButton).join("")}</div>`;
}

// A place not reached yet asks first: the towers wait for room 2 on the
// ground floor, the rational tower's second floor for its gate. `retry` asks
// the next one, or goes. True if it asked.
function askBeforePlace(place, retry) {
  if (place === "pf2" && !hasPf2()) return true; // not for this group: nowhere to go
  if (place === "top" && !summitOpen()) {
    openSummitDialog(retry);
    return true;
  }
  if (place !== "ground" && !stairsOpen()) {
    openStairsDialog(retry);
    return true;
  }
  if (place === "pf2" && !wingOpen()) {
    openGateDialog(retry);
    return true;
  }
  return false;
}

// Go to a place from the panel - or ask, if its stairs are locked.
function towerNavGo(place) {
  if (markerBusy || !PLACES.includes(place)) return;
  dismissMapTip();
  if (askBeforePlace(place, () => towerNavGo(place))) return;
  if (place !== currentPlace()) goToPlace(place, place === "ground" ? "entrance" : undefined);
}

towerNavEl.addEventListener("click", (e) => {
  if (e.target.closest("[data-castle]")) {
    location.hash = "#/castle";
    return;
  }
  const b = e.target.closest("[data-go]");
  if (b) towerNavGo(b.dataset.go);
});

// --- the castle from outside -------------------------------------------------
// At night: the ground floor as the base, the towers side by side on it. A
// window per room - dark, flickering (in progress) or lit (won) - and a flag
// on a tower whose medal is earned. A window lit since the last look lights
// up in front of the student, once. A click on a place goes there.

const castleView = $("castleView");
const CASTLE_INTRO = true; // a short look at the castle when the game opens
let castleIntroTimer = null;

function castleWindow(id, x, y, i) {
  const rec = roomRecord(id);
  const state = rec.wins > 0 ? "lit" : rec.run ? "half" : "dark";
  const isNew = state === "lit" && !(store.castleSeen || []).includes(id);
  const tip = `${ROOM_BY_ID[id].title}${rec.wins > 0 ? ` · ${rec.best}` : ""}`;
  return `<path class="cs-win ${state}${isNew ? " cs-new" : ""}"${isNew ? ` style="animation-delay:${0.5 + i * 0.25}s"` : ""} d="M${x} ${y + 24}V${y + 8}a8 8 0 0 1 16 0V${y + 24}z"><title>${tip}</title></path>`;
}

function castleFlag(x, y, medalId) {
  const m = medalState(MEDALS.find((md) => md.id === medalId));
  const isNew = m.earned && !(store.castleSeen || []).includes(`flag:${medalId}`);
  return `
    <line x1="${x}" y1="${y}" x2="${x}" y2="${y - 34}" class="cs-pole"/>
    ${m.earned ? `<path class="cs-flag${isNew ? " cs-new" : ""}" d="M${x} ${y - 34}h22l-5 7 5 7h-22z"><title>מדליה · ${m.avg}</title></path>` : ""}`;
}

// Crenellations along a wall's top edge.
const castleMerlons = (x1, x2, y) => {
  let s = "";
  for (let x = x1; x + 10 <= x2; x += 18) s += `<rect x="${x}" y="${y - 9}" width="10" height="9" class="cs-stone"/>`;
  return s;
};

// A tower's top: a parapet that juts out on a row of corbels, crenellated,
// with a tiled roof (its sides flared a little) rising behind it.
function castleTop(cx, bodyW, y, roofH) {
  const half = bodyW / 2 + 8;
  const x1 = cx - half;
  const x2 = cx + half;
  let corbels = "";
  for (let x = cx - bodyW / 2 + 2; x + 5 <= cx + bodyW / 2; x += 10) corbels += `<rect x="${x}" y="${y}" width="5" height="7" class="cs-stone"/>`;
  const apex = y - 12 - roofH;
  const tiles = [0.35, 0.65]
    .map((k) => {
      const yy = y - 12 - roofH * (1 - k);
      const w = half * k;
      return `<path d="M${cx - w} ${yy}Q${cx} ${yy + 5} ${cx + w} ${yy}" class="cs-tiles"/>`;
    })
    .join("");
  return `
    <path d="M${x1 - 4} ${y - 12}Q${cx - half * 0.45} ${y - 22} ${cx} ${apex}Q${cx + half * 0.45} ${y - 22} ${x2 + 4} ${y - 12}z" class="cs-roof"/>
    ${tiles}
    <circle cx="${cx}" cy="${apex}" r="3" class="cs-finial"/>
    ${corbels}
    <rect x="${x1}" y="${y - 12}" width="${half * 2}" height="12" class="cs-stone"/>
    ${castleMerlons(x1 + 2, x2, y - 12)}`;
}

// A corner turret on the outer wall, with an arrow slit and battlements.
function castleTurret(x, y, w, h) {
  return `
    <rect x="${x}" y="${y}" width="${w}" height="${h}" class="cs-wall"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" class="cs-shade"/>
    ${castleMerlons(x, x + w + 1, y)}
    <rect x="${x + w / 2 - 2}" y="${y + 22}" width="4" height="16" rx="2" class="cs-slit"/>`;
}

// The night sky: twinkling stars, drifting clouds, a sleepy moon, and now and
// then a shooting star that draws an integral sign.
function castleSkyHtml() {
  const stars = [[40, 40], [110, 90], [190, 30], [300, 70], [350, 24], [470, 50], [520, 130], [600, 28], [255, 115], [70, 165], [420, 100], [615, 160], [150, 140]]
    .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1.1 : 1.7}" class="cs-star${i % 4 === 1 ? " twinkle" : ""}" style="animation-delay:${-i * 0.9}s"/>`)
    .join("");
  // A puffy blob: a few overlapping ellipses, each nudged a little at random
  // so no two clouds are quite the same shape.
  const jit = (v, spread) => v + (Math.random() * 2 - 1) * spread;
  const cloudShape = (s) => {
    const blobs = [[0, 0, 34, 11], [-14, -7, 16, 11], [10, -10, 18, 13], [28, -2, 14, 8]];
    return blobs
      .map(([x, y, rx, ry]) => `<ellipse cx="${jit(x * s, 3)}" cy="${jit(y * s, 2)}" rx="${(rx * s * jit(1, 0.12)).toFixed(1)}" ry="${(ry * s * jit(1, 0.12)).toFixed(1)}"/>`)
      .join("");
  };
  // Drifting left to right at their own height, size and speed; some low
  // enough to pass behind the towers. A negative delay starts each one
  // already mid-flight, so the sky looks lived-in from the first look, and a
  // short-ish duration means the loop (both ends off-canvas) is seen again
  // within a minute instead of once every few.
  const cloud = (yBand) => {
    const y = jit(yBand, 16);
    const s = 0.55 + Math.random() * 0.65;
    const dur = 32 + Math.random() * 30;
    return `
      <g class="cs-cloud" style="animation-duration:${dur.toFixed(1)}s;animation-delay:${(-Math.random() * dur).toFixed(1)}s;opacity:${(0.26 + Math.random() * 0.22).toFixed(2)}">
        <g transform="translate(0 ${y.toFixed(0)})">${cloudShape(s)}</g>
      </g>`;
  };
  const clouds = [40, 75, 115, 150, 185].map(cloud).join("");
  return `
    ${stars}
    <path pathLength="100" class="cs-integral-glow" d="M128 40C122 26 104 28 101 48L91 128C88 148 72 152 64 138"/>
    <path pathLength="100" class="cs-integral" d="M128 40C122 26 104 28 101 48L91 128C88 148 72 152 64 138"/>
    <g transform="translate(46 -8)"><!-- out of the way of the summit tower's crown -->
    <g class="cs-moon-g">
      <circle cx="560" cy="64" r="25" class="cs-moon"/>
      <circle cx="548" cy="52" r="4" class="cs-crater"/><circle cx="574" cy="76" r="3" class="cs-crater"/><circle cx="571" cy="49" r="2.2" class="cs-crater"/>
      <path d="M548 63q4 3.5 8 0M564 63q4 3.5 8 0" class="cs-moon-face"/>
      <path d="M553 72q7 5 14 0" class="cs-moon-face"/>
      <circle cx="547" cy="70" r="3" class="cs-cheek"/><circle cx="573" cy="70" r="3" class="cs-cheek"/>
    </g>
    </g>
    ${clouds}`;
}

function renderCastleView(intro = false) {
  const locked = !stairsOpen();
  let n = 0; // order in which new windows light up
  const win = (id, x, y) => castleWindow(id, x, y, n++);
  const towerCls = (place) => `cs-place${locked ? " cs-locked" : ""}${currentPlace() === place ? " cs-here" : ""}`;
  // The gate: an arch of voussoirs round a dark doorway, the portcullis half up.
  let gateStones = "";
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI - (i * Math.PI) / 6;
    const x = 320 + 25 * Math.cos(a);
    const y = 344 - 25 * Math.sin(a);
    gateStones += `<rect x="${(x - 4).toFixed(1)}" y="${(y - 3).toFixed(1)}" width="8" height="6" transform="rotate(${(90 - (a * 180) / Math.PI).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" class="cs-stone"/>`;
  }
  $("castleStage").innerHTML = `
    <svg class="castle-svg" viewBox="0 0 640 400" role="img" aria-label="הטירה">
      <defs>
        <linearGradient id="csSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c1122"/><stop offset="0.7" stop-color="#232741"/><stop offset="1" stop-color="#3a3548"/></linearGradient>
        <radialGradient id="csHalo"><stop offset="0" stop-color="#fff4cf" stop-opacity="0.28"/><stop offset="1" stop-color="#fff4cf" stop-opacity="0"/></radialGradient>
        <pattern id="csBlocks" width="24" height="12" patternUnits="userSpaceOnUse">
          <rect width="24" height="12" fill="#4a4238"/>
          <path d="M0 .5H24M0 6.5H24M.5 0V6M12.5 6V12" stroke="#3a332b" stroke-width="1"/>
        </pattern>
        <!-- The moon is up on the right: lit faces right, shadow left. -->
        <linearGradient id="csShade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#000" stop-opacity="0.38"/><stop offset="0.55" stop-color="#000" stop-opacity="0.05"/><stop offset="1" stop-color="#fff2c8" stop-opacity="0.1"/>
        </linearGradient>
      </defs>
      <rect width="640" height="400" fill="url(#csSky)"/>
      <circle cx="560" cy="64" r="90" fill="url(#csHalo)"/>
      ${castleSkyHtml()}
      <path d="M0 330Q90 300 190 326T400 318T640 312V400H0z" class="cs-far-hill"/>
      <path d="M0 382Q320 352 640 382V400H0z" class="cs-hill"/>
      <path d="M302 374L282 400H358L338 374z" class="cs-path"/>
      <g class="cs-bushes">
        <ellipse cx="40" cy="382" rx="30" ry="14"/><ellipse cx="72" cy="386" rx="22" ry="10"/>
        <ellipse cx="600" cy="380" rx="34" ry="15"/><ellipse cx="566" cy="387" rx="20" ry="9"/>
      </g>

      <g class="${towerCls("pf")}" data-go="pf">
        <title>מגדל הפונקציות הרציונליות</title>
        ${castleTop(220, 140, hasPf2() ? 84 : 124, 30)}
        <rect x="150" y="124" width="140" height="170" class="cs-wall"/>
        <rect x="150" y="124" width="140" height="170" class="cs-shade"/>
        ${win("review", 184, 150)}${win("nonmonic", 240, 150)}
        ${win("repeated", 166, 200)}${win("pf1", 212, 200)}${win("irreducible", 258, 200)}
        ${win("division", 212, 248)}
        <text x="220" y="145" class="cs-label">פונקציות רציונליות</text>
        ${castleFlag(220, hasPf2() ? 39 : 79, "pf")}
      </g>

      ${hasPf2() ? `<g class="cs-place${locked || !wingOpen() ? " cs-locked" : ""}${currentPlace() === "pf2" ? " cs-here" : ""}" data-go="pf2">
        <title>פונקציות רציונליות II</title>
        <rect x="150" y="84" width="140" height="40" class="cs-wall"/>
        <rect x="150" y="84" width="140" height="40" class="cs-shade"/>
        <path d="M150 124H290" class="cs-course"/>
        ${win("cub3", 166, 92)}${win("cubDouble", 198, 92)}${win("cubQuad", 230, 92)}${win("cubReview", 262, 92)}
        ${castleFlag(158, 72, "pf2")}
      </g>` : ""}

      <g class="${towerCls("parts")}" data-go="parts">
        <title>מגדל האינטגרציה בחלקים</title>
        ${castleTop(440, 100, 194, 38)}
        <rect x="390" y="194" width="100" height="100" class="cs-wall"/>
        <rect x="390" y="194" width="100" height="100" class="cs-shade"/>
        <text x="440" y="214" class="cs-label">אינטגרציה בחלקים</text>
        ${win("partsPoly", 412, 228)}${win("partsLn", 452, 228)}
        ${win("partsReview", 432, 266)}
        ${castleFlag(440, 141, "parts")}
      </g>

      <g class="${towerCls("sub")}" data-go="sub">
        <title>מגדל ההצבה</title>
        ${castleTop(339, 78, 222, 30)}
        <rect x="300" y="222" width="78" height="72" class="cs-wall"/>
        <rect x="300" y="222" width="78" height="72" class="cs-shade"/>
        <text x="339" y="240" class="cs-label">הצבה</text>
        ${win("subR1", 314, 244)}${win("subR2", 348, 244)}
        ${win("subReview", 331, 268)}
        ${castleFlag(339, 177, "sub")}
      </g>

      <g class="cs-place${currentPlace() === "ground" ? " cs-here" : ""}" data-go="ground">
        <title>קומת הקרקע</title>
        <rect x="110" y="294" width="420" height="80" class="cs-wall"/>
        <rect x="110" y="294" width="420" height="80" class="cs-shade"/>
        ${castleMerlons(130, 512, 294)}
        ${castleTurret(96, 272, 36, 102)}
        <path d="M296 374V344a24 24 0 0 1 48 0V374z" class="cs-gate"/>
        <path d="M300 352H340M300 344H340M308 330V352M320 322V352M332 330V352" class="cs-portcullis"/>
        ${gateStones}
        ${win("basic", 420, 324)}${win("linear", 370, 324)}${win("more", 222, 324)}
        <text x="180" y="366" class="cs-label">קומת הקרקע</text>
      </g>

      <g class="cs-place${summitOpen() ? "" : " cs-locked"}${currentPlace() === "top" ? " cs-here" : ""}" data-go="top">
        <title>פסגת האינטגרלים</title>
        ${castleTop(528, 64, 112, 30)}
        <rect x="496" y="112" width="64" height="262" class="cs-wall"/>
        <rect x="496" y="112" width="64" height="262" class="cs-shade"/>
        <text x="528" y="132" class="cs-label">פסגת</text>
        <text x="528" y="145" class="cs-label">האינטגרלים</text>
        ${win("top2", 520, 156)}${win("top1", 520, 200)}
        <rect x="526" y="292" width="4" height="16" rx="2" class="cs-slit"/>
        ${TOP_IDS.every(isConquered) ? `<path d="M516 69L513 55L521 61L528 50L535 61L543 55L540 69Z" class="cs-crown"><title>הכתר</title></path>` : ""}
      </g>
    </svg>
    <p class="castle-hint">${intro ? "לחצו בכל מקום כדי להמשיך" : "לחצו על מקום בטירה כדי ללכת אליו"}</p>`;
  // What the student has now seen lit: those windows and flags won't light up again.
  const seen = ROOMS.filter((r) => isConquered(r.id)).map((r) => r.id);
  MEDALS.forEach((md) => medalState(md).earned && seen.push(`flag:${md.id}`));
  store.castleSeen = seen;
  saveStore();
}

function castleGo(place) {
  clearTimeout(castleIntroTimer);
  castleView.classList.remove("intro");
  // A tower not reached yet asks first (recommending room 2), as the floor panel does.
  if (place && askBeforePlace(place, () => castleGo(place))) return;
  if (place && place !== currentPlace()) {
    store.place = place;
    store.lastRoom = "entrance";
    saveStore();
  }
  if (location.hash === "#/" || location.hash === "") route();
  else location.hash = "#/";
}

castleView.addEventListener("click", (e) => {
  const place = e.target.closest("[data-go]");
  if (place) castleGo(place.dataset.go);
  else if (castleView.classList.contains("intro") || e.target.closest("#castleBackBtn")) castleGo(null);
});

// When the game opens: the castle for a moment, then on to the map.
function showCastleIntro() {
  renderCastleView(true);
  castleView.classList.add("intro");
  showView(castleView);
  castleIntroTimer = setTimeout(() => castleGo(null), 2600);
}

// The way up: stone steps climbing into a dark arched stairwell, lit from
// the corridor and fading into the dark. Locked, an iron grille closes it.
function stairsSvg(locked) {
  const steps = [];
  let y = 118;
  for (let i = 0; i < 8; i++) {
    const k = 1 - i * 0.075; // farther steps are smaller
    const w = 60 * k;
    const x = 50 - w / 2;
    const riser = 5 * k;
    const tread = 7 * k;
    const light = 1 - i / 9;
    const mix = (a, b) => Math.round(b + (a - b) * light);
    const tc = `rgb(${mix(222, 70)},${mix(208, 58)},${mix(178, 44)})`;
    const rc = `rgb(${mix(150, 48)},${mix(134, 40)},${mix(108, 30)})`;
    steps.push(`<rect x="${x}" y="${y - riser}" width="${w}" height="${riser}" fill="${rc}"/>`);
    steps.push(`<rect x="${x}" y="${y - riser - tread}" width="${w}" height="${tread}" fill="${tc}"/>`);
    y -= riser + tread;
  }
  const bars = locked
    ? [30, 40, 50, 60, 70].map((x) => `<line x1="${x}" y1="${x === 50 ? 17 : 22}" x2="${x}" y2="118"/>`).join("") +
      '<line x1="18" y1="60" x2="82" y2="60"/><line x1="18" y1="92" x2="82" y2="92"/>'
    : "";
  return `
  <svg class="stairs-steps" viewBox="0 0 100 120" aria-hidden="true">
    <defs>
      <linearGradient id="stairs-dark" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#140f0a"/><stop offset="1" stop-color="#3d3226"/>
      </linearGradient>
    </defs>
    <path d="M6 120 V46 A44 44 0 0 1 94 46 V120 Z" fill="#8d806a" stroke="#5e5446" stroke-width="2"/>
    <path d="M18 120 V48 A32 32 0 0 1 82 48 V120 Z" fill="url(#stairs-dark)"/>
    <g>${steps.join("")}</g>
    <path d="M18 120 V48 A32 32 0 0 1 82 48 V120" fill="none" stroke="#3e352a" stroke-width="2"/>
    <path d="M6 72 H18 M6 98 H18 M82 72 H94 M82 98 H94 M9 34 L20 40 M91 34 L80 40 M50 2 V16" stroke="#6f6452" stroke-width="1.5"/>
    ${bars ? `<g class="stairs-bars">${bars}</g>` : ""}
  </svg>`;
}

// The way down: an opening in the floor, its steps sinking into the dark
// (seen from above - the nearest step is the top one).
const STAIRS_DOWN_SVG = (() => {
  const steps = [];
  let y = 9;
  for (let i = 0; i < 7; i++) {
    const k = 1 - i * 0.08;
    const w = 70 * k;
    const x = 50 - w / 2;
    const tread = 8 * k;
    const riser = 3.5 * k;
    const light = 1 - i / 7.5;
    const mix = (a, b) => Math.round(b + (a - b) * light);
    steps.push(`<rect x="${x}" y="${y}" width="${w}" height="${tread}" fill="rgb(${mix(222, 62)},${mix(208, 52)},${mix(178, 40)})"/>`);
    steps.push(`<rect x="${x}" y="${y + tread}" width="${w}" height="${riser}" fill="rgb(${mix(140, 34)},${mix(124, 28)},${mix(98, 22)})"/>`);
    y += tread + riser;
  }
  return `
  <svg class="map-door stairs-down" viewBox="0 0 100 92" aria-hidden="true">
    <defs>
      <linearGradient id="stairs-down-dark" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#3d3226"/><stop offset="1" stop-color="#120d08"/>
      </linearGradient>
    </defs>
    <rect x="3" y="3" width="94" height="86" rx="3" fill="#8d806a" stroke="#5e5446" stroke-width="2"/>
    <rect x="13" y="7" width="74" height="80" fill="url(#stairs-down-dark)"/>
    <g>${steps.join("")}</g>
    <rect x="13" y="7" width="74" height="80" fill="none" stroke="#3e352a" stroke-width="2"/>
    <path d="M3 30 H13 M3 60 H13 M87 30 H97 M87 60 H97" stroke="#6f6452" stroke-width="1.5"/>
  </svg>`;
})();

// One staircase up to a tower, on the ground floor's landing. Never locked
// itself: the way to it is room 2's exit.
function stairsHtml(id, name, full) {
  return `
    <div class="stairs" data-node="${id}" role="button" tabindex="0" aria-label="מדרגות ל${full}">
      ${stairsSvg(false)}
      <span class="stairs-label">${name}</span>
    </div>`;
}

// The summit opens with every medal of the student's group (gold not needed),
// or earlier by "open anyway" - for a student who only wants exam practice.
const summitOpen = () => !!store.summitOpened || MEDALS.every((m) => medalState(m).earned);

// The door to the summit, beside the stairs: an arched door with a socket in
// the shape of each medal (cloud.js groups: 3 or 4). A medal won sits in its
// socket with its mark; with all of them in, the door stands open - the first
// time it is seen open, its leaf fades away.
function summitDoorHtml() {
  const open = summitOpen();
  const fresh = open && !store.summitDoorSeen;
  if (fresh) {
    store.summitDoorSeen = true;
    saveStore();
  }
  const ms = MEDALS.map(medalState);
  const sockets = ms
    .map((m, i) => {
      const cx = 50 + (i - (ms.length - 1) / 2) * 23;
      return `<g transform="translate(${cx} 17) scale(0.25) translate(-60 -58)">
        <path d="${medalRimD(m.id)}" class="${m.earned ? "socket-full" : "socket-empty"}"/>
        ${m.earned ? `<text x="60" y="76" text-anchor="middle" class="socket-mark">${medalMark(m.id)}</text>` : ""}
      </g>`;
    })
    .join("");
  const leaf = `<path d="M24 118V78a26 26 0 0 1 52 0V118z" class="door-leaf${fresh ? " opening" : ""}"/><path d="M50 52V118" class="door-seam${fresh ? " opening" : ""}"/>`;
  const missing = ms.filter((m) => !m.earned).length;
  const label = open ? "הדלת לפסגת האינטגרלים" : `הדלת לפסגת האינטגרלים - נעולה, חסרות ${missing} מדליות`;
  return `
    <div class="stairs summit-door${open ? " open" : ""}" data-node="stairsTop" role="button" tabindex="0" aria-label="${label}">
      <svg class="stairs-steps door-svg" viewBox="0 0 100 120" aria-hidden="true">
        <rect x="2" y="2" width="96" height="30" rx="3" class="door-lintel"/>
        <path d="M16 118V76a34 34 0 0 1 68 0V118z" class="door-frame"/>
        <path d="M24 118V78a26 26 0 0 1 52 0V118z" class="door-dark"/>
        ${open && !fresh ? "" : leaf}
        ${sockets}
      </svg>
      <span class="stairs-label">פסגת האינטגרלים</span>
    </div>`;
}

function openSummitDialog(then = null) {
  const missing = MEDALS.filter((m) => !medalState(m).earned).map((m) => `"${m.title}"`);
  showLockDialog({
    title: "לא מומלץ עדיין",
    html:
      `הדלת לפסגת האינטגרלים נפתחת כשכל המדליות במקומן. ` +
      `${missing.length > 1 ? "חסרות המדליות" : "חסרה המדליה"} ${missing.join(", ")} - אבל אפשר לפתוח אותה כבר עכשיו.`,
    anyway: "summit",
    then,
  });
}

const mapTipHtml = () =>
  store.mapTipSeen
    ? ""
    : `
        <div class="map-tip" role="note">
          <span>לוחצים על חדר כדי להיכנס, או זזים בחיצים ונכנסים ב-<kbd dir="ltr">Enter</kbd></span>
          <button type="button" class="map-tip-close" data-tip-close aria-label="סגירה">✕</button>
        </div>`;

// Top-down plan of the ground floor (basic integrals), right to left (RTL):
// the rooms on the top row - room 1, a hall, room 2, a hall into a round hall
// at the end (all three rows of the last column). The entrance is below
// room 1: a hall goes straight up into it through its bottom wall. A side
// hall goes down from the last hall to the extension room, below room 2.
function renderBasicFloor() {
  // The round hall: the summit's door at the top of its wall, the towers'
  // stairs as niches at 4, 6 and 8 o'clock, the way in at 2 o'clock and a
  // torch at 10, round a mosaic with ∫ in the middle.
  const stairs = `
    <div class="cell stairs-landing round-hall" style="grid-column:5;grid-row:1 / 4">
      <div class="rh-wrap">
      <div class="rh-wall" aria-hidden="true"></div>
      <div class="rh-room">
        <div class="rh-emblem" aria-hidden="true"><span>∫</span></div>
        <div class="rh-torch" aria-hidden="true">${torchHtml("l")}</div>
        <div class="rh-spot rh-top">${summitDoorHtml()}</div>
        <div class="rh-spot rh-sub">${stairsHtml("stairsSub", "הצבה", "מגדל ההצבה")}</div>
        <div class="rh-spot rh-parts">${stairsHtml("stairsParts", "אינטגרציה בחלקים", "מגדל האינטגרציה בחלקים")}</div>
        <div class="rh-spot rh-pf">${stairsHtml("stairsPf", "פונקציות רציונליות", "מגדל הפונקציות הרציונליות")}</div>
      </div>
      </div>
    </div>`;
  // The floor waking up (see floorLighting): the big torch after rooms 1-2.
  const light = floorLighting("ground", FLOOR1_IDS);
  towerEl.innerHTML = `
    <div class="floor-map floor-alive">
      <div class="floor-label${light.label}">קומת הקרקע · אינטגרלים בסיסיים <span class="floor-en" dir="ltr">(basic integrals)</span></div>
      ${mapTipHtml()}
      <div class="floor-grid floor-basic floor-ground">
        <div class="cell" style="grid-column:1;grid-row:1">${roomCardHtml(ROOM_BY_ID.basic)}</div>
        <div class="hall" style="grid-column:2;grid-row:1" data-spot="linear" aria-hidden="true"></div>
        <div class="cell" style="grid-column:3;grid-row:1">${roomCardHtml(ROOM_BY_ID.linear)}</div>
        <div class="hall hall-landing" style="grid-column:4;grid-row:1" data-spot="landing" data-node="landing" aria-hidden="true"></div>
        <!-- Down from the last hall, in through the extension room's top wall. -->
        <div class="hall hall-v hall-side" style="grid-column:4;grid-row:1" aria-hidden="true"></div>
        <!-- From the entrance straight up, in through room 1's bottom wall. -->
        <div class="hall hall-v hall-up" style="grid-column:1;grid-row:2" data-spot="basic" aria-hidden="true"></div>
        <div class="cell entrance" style="grid-column:1;grid-row:3" data-node="entrance">
          ${torchHtml("l")}${DOOR_SVG}${torchHtml("r")}<span class="door-label">כניסה</span>
        </div>
        ${mapTorch(2, 3, light.core)}
        <div class="cell ext-cell" style="grid-column:3 / 5;grid-row:3">${roomCardHtml(ROOM_BY_ID.more)}</div>
        ${stairs}
        <div class="map-marker" aria-hidden="true">
          <span class="marker-pin"></span>
          <span class="marker-hint"></span>
        </div>
      </div>
    </div>`;
  justConquered = justLit = null;
  requestAnimationFrame(() =>
    Promise.all(mapView.getAnimations().map((a) => a.finished.catch(() => {}))).then(() => placeMarker(markerNode(), false))
  );
}

// Top-down plan of floor 2. Grid columns run right to left (RTL): rooms 1-3,
// then the gate up to the upper wing.
//   row 1  upper wing: review · non-monic · the topic medal
//   row 3  upper corridor (fogged until the wing opens)
//   row 5  core rooms 1 · 2 · 3, and the gate with its three locks
//   row 7  main corridor
//   row 9  polynomial division (walk through it - or solve it)
//   row 11 entrance
// Even rows are the walls, with doorways through them.
function renderRationalFloor() {
  const [prep, rep, core, irr, review, ext] = ["division", "repeated", "pf1", "irreducible", "review", "nonmonic"].map((id) => ROOM_BY_ID[id]);
  const open = wingOpen();
  const reveal = open && !store.wingRevealed;
  if (reveal) {
    store.wingRevealed = true;
    saveStore();
  }
  // A lock (and the gate) that this visit opened is drawn shut first, then
  // opens in front of the student - see playUnlock().
  const unlockNow = pendingUnlock;
  const shownOpen = open && !(unlockNow && unlockNow.gate);
  const wingCls = shownOpen ? (reveal ? " wing-reveal" : "") : " fogged";
  const gateCls = shownOpen ? (coreDone() ? " open" : " open forced") : "";
  const locks = CORE_IDS.map((id, i) => padlockSvg(i + 1, isConquered(id) && !(unlockNow && unlockNow.lock === i + 1))).join("");

  // The floor waking up (see floorLighting): the two torches by the main
  // corridor after rooms 1-3, the one up by the wing when every room is won.
  const light = floorLighting("pf", CORE_IDS);
  towerEl.innerHTML = `
    <div class="floor-map floor-alive">
      <div class="floor-label${light.label}">${PF1_NAME} · מכנה ממעלה 2 <span class="floor-en" dir="ltr">(rational functions${hasPf2() ? " I" : ""})</span>${medalMiniHtml("pf")}</div>
      ${mapTipHtml()}
      <div class="floor-grid">
        ${mapTorch(1, 9, light.core)}${mapTorch(3, 9, light.core)}${mapTorch(4, 1, light.all)}
        <div class="cell wing${wingCls}" style="grid-column:1;grid-row:1">${roomCardHtml(review)}</div>
        <div class="cell wing${wingCls}" style="grid-column:2;grid-row:1">${roomCardHtml(ext)}</div>
        <div class="cell wing${wingCls}" style="grid-column:3;grid-row:1">${trophyHtml()}</div>
        ${doorway(1, 2)}${doorway(2, 2)}${doorway(3, 2)}
        <div class="cell corridor upper wing${wingCls}" style="grid-column:1 / 5;grid-row:3">
          <div class="corridor-label">מסדרון עליון</div>
          ${shownOpen ? "" : '<button type="button" class="open-anyway phone-only" data-open-wing>לפתוח בכל זאת</button>'}
        </div>
        <div class="cell" style="grid-column:1;grid-row:5">${roomCardHtml(rep)}</div>
        <div class="cell" style="grid-column:2;grid-row:5">${roomCardHtml(core)}</div>
        <div class="cell" style="grid-column:3;grid-row:5">${roomCardHtml(irr)}</div>
        <div class="cell passage${gateCls}" style="grid-column:4;grid-row:4 / 7" data-node="gate">
          <div class="gate-arch">
            <div class="gate-locks">${locks}</div>
            <div class="gate-doors" aria-hidden="true"><div class="gate-door"></div><div class="gate-door"></div></div>
          </div>
          ${shownOpen ? "" : '<button type="button" class="open-anyway gate-anyway" data-open-wing>לפתוח בכל זאת</button>'}
        </div>
        ${doorway(1, 6)}${doorway(2, 6)}${doorway(3, 6)}
        <div class="cell corridor main" style="grid-column:1 / 5;grid-row:7"><div class="corridor-label">מסדרון · בחרו חדר</div></div>
        ${doorway(2, 8)}
        <div class="cell" style="grid-column:2;grid-row:9">${roomCardHtml(prep)}</div>
        ${doorway(2, 10)}
        <div class="cell entrance" style="grid-column:2;grid-row:11" data-node="entrance">
          ${torchHtml("l")}${STAIRS_DOWN_SVG}${torchHtml("r")}<span class="door-label">מדרגות לקומת הקרקע</span>
        </div>
        <div class="map-marker" aria-hidden="true">
          <span class="marker-pin"></span>
          <span class="marker-hint"></span>
        </div>
      </div>
    </div>`;
  justConquered = justLit = null;
  // Measure once any zoom of the map has settled; positions taken mid-zoom
  // would be scaled.
  requestAnimationFrame(() =>
    Promise.all(mapView.getAnimations().map((a) => a.finished.catch(() => {}))).then(() => placeMarker(markerNode(), false))
  );
}

// Top-down plan of the parts tower's first floor: a line like the ground
// floor's - the stairs down · hall · room 1 · hall · room 2 · hall · review.
function renderPartsFloor() {
  const [r1, r2, r3] = ["partsPoly", "partsLn", "partsReview"].map((id) => ROOM_BY_ID[id]);
  const light = floorLighting("parts", PARTS_IDS); // no big torch on this floor yet
  towerEl.innerHTML = `
    <div class="floor-map floor-alive">
      <div class="floor-label${light.label}">מגדל האינטגרציה בחלקים <span class="floor-en" dir="ltr">(integration by parts)</span>${medalMiniHtml("parts")}</div>
      ${mapTipHtml()}
      <div class="floor-grid floor-basic floor-parts">
        <div class="cell entrance" style="grid-column:1;grid-row:1" data-node="entrance">
          ${torchHtml("l")}${STAIRS_DOWN_SVG}${torchHtml("r")}<span class="door-label">מדרגות לקומת הקרקע</span>
        </div>
        <div class="hall" style="grid-column:2;grid-row:1" data-spot="partsPoly" aria-hidden="true"></div>
        <div class="cell" style="grid-column:3;grid-row:1">${roomCardHtml(r1)}</div>
        <div class="hall" style="grid-column:4;grid-row:1" data-spot="partsLn" aria-hidden="true"></div>
        <div class="cell" style="grid-column:5;grid-row:1">${roomCardHtml(r2)}</div>
        <div class="hall" style="grid-column:6;grid-row:1" data-spot="partsReview" aria-hidden="true"></div>
        <div class="cell" style="grid-column:7;grid-row:1">${roomCardHtml(r3)}</div>
        <div class="map-marker" aria-hidden="true">
          <span class="marker-pin"></span>
          <span class="marker-hint"></span>
        </div>
      </div>
    </div>`;
  justConquered = justLit = null;
  requestAnimationFrame(() =>
    Promise.all(mapView.getAnimations().map((a) => a.finished.catch(() => {}))).then(() => placeMarker(markerNode(), false))
  );
}

// The substitution tower: a line like the parts tower's - the stairs down ·
// room 1 · room 2 · the review room.
function renderSubFloor() {
  const [r1, r2, r3] = [...SUB_IDS, "subReview"].map((id) => ROOM_BY_ID[id]);
  const light = floorLighting("sub", SUB_IDS);
  towerEl.innerHTML = `
    <div class="floor-map floor-alive">
      <div class="floor-label${light.label}">מגדל ההצבה <span class="floor-en" dir="ltr">(substitution)</span>${medalMiniHtml("sub")}</div>
      ${mapTipHtml()}
      <div class="floor-grid floor-basic floor-parts">
        <div class="cell entrance" style="grid-column:1;grid-row:1" data-node="entrance">
          ${torchHtml("l")}${STAIRS_DOWN_SVG}${torchHtml("r")}<span class="door-label">מדרגות לקומת הקרקע</span>
        </div>
        <div class="hall" style="grid-column:2;grid-row:1" data-spot="subR1" aria-hidden="true"></div>
        <div class="cell" style="grid-column:3;grid-row:1">${roomCardHtml(r1)}</div>
        <div class="hall" style="grid-column:4;grid-row:1" data-spot="subR2" aria-hidden="true"></div>
        <div class="cell" style="grid-column:5;grid-row:1">${roomCardHtml(r2)}</div>
        <div class="hall" style="grid-column:6;grid-row:1" data-spot="subReview" aria-hidden="true"></div>
        <div class="cell" style="grid-column:7;grid-row:1">${roomCardHtml(r3)}</div>
        <div class="map-marker" aria-hidden="true">
          <span class="marker-pin"></span>
          <span class="marker-hint"></span>
        </div>
      </div>
    </div>`;
  justConquered = justLit = null;
  requestAnimationFrame(() =>
    Promise.all(mapView.getAnimations().map((a) => a.finished.catch(() => {}))).then(() => placeMarker(markerNode(), false))
  );
}

// The summit: the door back down · room 1 · room 2, and a crown in the label
// once both are won.
function renderTopFloor() {
  const [r1, r2] = TOP_IDS.map((id) => ROOM_BY_ID[id]);
  const light = floorLighting("top", TOP_IDS);
  const crown = TOP_IDS.every(isConquered) ? ' <span class="floor-crown" title="הכתר">♛</span>' : "";
  towerEl.innerHTML = `
    <div class="floor-map floor-alive">
      <div class="floor-label${light.label}">פסגת האינטגרלים <span class="floor-en" dir="ltr">(the summit)</span>${crown}</div>
      ${mapTipHtml()}
      <div class="floor-grid floor-basic floor-parts floor-top">
        <div class="cell entrance" style="grid-column:1;grid-row:1" data-node="entrance">
          ${torchHtml("l")}${STAIRS_DOWN_SVG}${torchHtml("r")}<span class="door-label">חזרה לקומת הקרקע</span>
        </div>
        <div class="hall" style="grid-column:2;grid-row:1" data-spot="top1" aria-hidden="true"></div>
        <div class="cell" style="grid-column:3;grid-row:1">${roomCardHtml(r1)}</div>
        <div class="hall" style="grid-column:4;grid-row:1" data-spot="top2" aria-hidden="true"></div>
        <div class="cell" style="grid-column:5;grid-row:1">${roomCardHtml(r2)}</div>
        <div class="map-marker" aria-hidden="true">
          <span class="marker-pin"></span>
          <span class="marker-hint"></span>
        </div>
      </div>
    </div>`;
  justConquered = justLit = null;
  requestAnimationFrame(() =>
    Promise.all(mapView.getAnimations().map((a) => a.finished.catch(() => {}))).then(() => placeMarker(markerNode(), false))
  );
}

// The rational tower's second floor: the same kind of line, four rooms long -
// the stairs down · room 1 · room 2 · room 3 · the review room.
function renderCubicFloor() {
  const [r1, r2, r3, r4] = [...CUB_IDS, "cubReview"].map((id) => ROOM_BY_ID[id]);
  const light = floorLighting("pf2", CUB_IDS);
  const hall = (col, id) => `<div class="hall" style="grid-column:${col};grid-row:1" data-spot="${id}" aria-hidden="true"></div>`;
  const cell = (col, room) => `<div class="cell" style="grid-column:${col};grid-row:1">${roomCardHtml(room)}</div>`;
  towerEl.innerHTML = `
    <div class="floor-map floor-alive">
      <div class="floor-label${light.label}">פונקציות רציונליות II · מכנה ממעלה 3 <span class="floor-en" dir="ltr">(rational functions II)</span>${medalMiniHtml("pf2")}</div>
      ${mapTipHtml()}
      <div class="floor-grid floor-basic floor-parts floor-cubic">
        <div class="cell entrance" style="grid-column:1;grid-row:1" data-node="entrance">
          ${torchHtml("l")}${STAIRS_DOWN_SVG}${torchHtml("r")}<span class="door-label">מדרגות לקומה 1</span>
        </div>
        ${hall(2, "cub3")}${cell(3, r1)}${hall(4, "cubDouble")}${cell(5, r2)}${hall(6, "cubQuad")}${cell(7, r3)}${hall(8, "cubReview")}${cell(9, r4)}
        <div class="map-marker" aria-hidden="true">
          <span class="marker-pin"></span>
          <span class="marker-hint"></span>
        </div>
      </div>
    </div>`;
  justConquered = justLit = null;
  requestAnimationFrame(() =>
    Promise.all(mapView.getAnimations().map((a) => a.finished.catch(() => {}))).then(() => placeMarker(markerNode(), false))
  );
}

// --- the "you are here" marker ---------------------------------------------
// It stands at the doorway of a room (or the entrance, or the gate). Arrow
// keys step it between neighbouring places; Enter goes in. A click on a room
// walks it there along the corridors, then goes in.

// The ground floor: a line, then a landing with the stairs to the two
// towers; the extension room up a side hall from the last hall.
const BASIC_FLOOR_NODES = {
  entrance: { nav: { up: "basic", left: "basic" } }, // the entrance is below room 1
  basic: { nav: { left: "linear", down: "entrance", right: "entrance" } },
  linear: { nav: { right: "basic", left: "landing", down: "more" } },
  // The hall past room 2: down to the extension room, on into the round
  // hall - the way in at 2 o'clock, the stairs at 4, 6 and 8, the summit's
  // door at 12.
  landing: { nav: { right: "linear", left: "stairsPf", up: "stairsTop", down: "more" } },
  stairsPf: { nav: { right: "landing", up: "landing", left: "stairsParts", down: "stairsParts" } },
  stairsParts: { nav: { right: "stairsPf", left: "stairsSub", up: "stairsTop" } },
  stairsSub: { nav: { right: "stairsParts", down: "stairsParts", up: "stairsTop" } },
  stairsTop: { nav: { left: "stairsSub", down: "stairsParts", right: "landing" } },
  more: { nav: { up: "landing", left: "landing", right: "linear" } },
};

// The summit: the door back down, room 1, room 2.
const TOP_FLOOR_NODES = {
  entrance: { nav: { left: "top1" } },
  top1: { nav: { right: "entrance", left: "top2" } },
  top2: { nav: { right: "top1" } },
};

// The parts tower: the way down, room 1, room 2, the review room.
const PARTS_FLOOR_NODES = {
  entrance: { nav: { left: "partsPoly" } },
  partsPoly: { nav: { right: "entrance", left: "partsLn" } },
  partsLn: { nav: { right: "partsPoly", left: "partsReview" } },
  partsReview: { nav: { right: "partsLn" } },
};

// The substitution tower: the way down, room 1, room 2, the review room.
const SUB_FLOOR_NODES = {
  entrance: { nav: { left: "subR1" } },
  subR1: { nav: { right: "entrance", left: "subR2" } },
  subR2: { nav: { right: "subR1", left: "subReview" } },
  subReview: { nav: { right: "subR2" } },
};

// The rational tower's second floor: the way down, rooms 1-3, the review room.
const CUBIC_FLOOR_NODES = {
  entrance: { nav: { left: "cub3" } },
  cub3: { nav: { right: "entrance", left: "cubDouble" } },
  cubDouble: { nav: { right: "cub3", left: "cubQuad" } },
  cubQuad: { nav: { right: "cubDouble", left: "cubReview" } },
  cubReview: { nav: { right: "cubQuad" } },
};

// The places of a line in walking order. On the ground floor both stairs
// and the side room are as far along as the landing (past room 2).
const LINE_PATHS = {
  ground: ["entrance", "basic", "linear", "landing", "stairsPf"],
  parts: ["entrance", "partsPoly", "partsLn", "partsReview"],
  pf2: ["entrance", ...CUB_IDS, "cubReview"],
  sub: ["entrance", ...SUB_IDS, "subReview"],
  top: ["entrance", ...TOP_IDS],
};
const linePath = () => LINE_PATHS[currentPlace()];
const pathIndex = (id) => linePath().indexOf(id === "more" || id === "stairsParts" || id === "stairsSub" || id === "stairsTop" ? "stairsPf" : id);

const RATIONAL_FLOOR_NODES = {
  entrance: { area: "lower", at: "top", nav: { up: "division" } },
  division: { area: "lower", at: "top", nav: { up: "pf1", down: "entrance" } },
  repeated: { area: "lower", at: "bottom", nav: { left: "pf1", down: "division" } },
  pf1: { area: "lower", at: "bottom", nav: { right: "repeated", left: "irreducible", down: "division" } },
  irreducible: { area: "lower", at: "bottom", nav: { right: "pf1", left: "gate", down: "division" } },
  gate: { area: "gate", at: "bottom", dy: 13, nav: { right: "irreducible", up: "trophy", down: "irreducible" } },
  trophy: { area: "upper", at: "bottom", nav: { right: "nonmonic", down: "gate" } },
  nonmonic: { area: "upper", at: "bottom", nav: { right: "review", left: "trophy", down: "gate" } },
  review: { area: "upper", at: "bottom", nav: { left: "nonmonic", down: "gate" } },
};

const PLACE_NODES = { ground: BASIC_FLOOR_NODES, pf: RATIONAL_FLOOR_NODES, parts: PARTS_FLOOR_NODES, pf2: CUBIC_FLOOR_NODES, sub: SUB_FLOOR_NODES, top: TOP_FLOOR_NODES };
const mapNodes = () => PLACE_NODES[currentPlace()];
const onLine = () => isLinearPlace(currentPlace());

const markerNode = () => (mapNodes()[store.lastRoom] ? store.lastRoom : "entrance");
let markerBusy = false;

function nodeEl(id) {
  return ROOM_BY_ID[id] ? towerEl.querySelector(`[data-room="${id}"]`) : towerEl.querySelector(`[data-node="${id}"]`);
}

// The line's halls are showing (laptops and tablets; not the phone layout).
const hallsShown = () => {
  const hall = towerEl.querySelector(".hall");
  return !!(hall && hall.offsetWidth);
};

// A point relative to the floor grid.
function nodePoint(id) {
  const grid = towerEl.querySelector(".floor-grid").getBoundingClientRect();
  if (onLine()) {
    if (STAIRS_PLACE[id] && hallsShown()) {
      // On the landing, at the foot of the stairs.
      const s = nodeEl(id).querySelector(".stairs-steps").getBoundingClientRect();
      return { x: s.left + s.width / 2 - grid.left, y: s.bottom + 6 - grid.top };
    }
    // A room's spot is inside it, on the strip of floor at its foot (under
    // its progress); so the marker is already in the room when a barred exit
    // stops it.
    if (ROOM_BY_ID[id] && hallsShown()) {
      const r = nodeEl(id).getBoundingClientRect();
      return { x: r.left + r.width / 2 - grid.left, y: r.bottom - 22 - grid.top };
    }
    // The entrance's spot is its threshold.
    const hall = towerEl.querySelector(`.hall[data-spot="${id === "entrance" ? linePath()[1] : id}"]`);
    if (hall && hall.offsetWidth) {
      const h = hall.getBoundingClientRect();
      // The ground floor's entrance is below room 1: its threshold is the
      // foot of the hall going up.
      if (id === "entrance" && hall.classList.contains("hall-up")) {
        return { x: h.left + h.width / 2 - grid.left, y: h.bottom - 10 - grid.top };
      }
      return { x: (id === "entrance" ? h.right - 6 : h.left + h.width / 2) - grid.left, y: h.top + h.height / 2 - grid.top };
    }
    const r = nodeEl(id).getBoundingClientRect(); // phone layout: no halls
    return { x: r.left + r.width / 2 - grid.left, y: r.bottom - grid.top };
  }
  const r = nodeEl(id).getBoundingClientRect();
  const at = mapNodes()[id].at;
  const y = at === "top" ? r.top : at === "bottom" ? r.bottom : r.top + r.height / 2;
  return { x: r.left + r.width / 2 - grid.left, y: y - grid.top + (mapNodes()[id].dy || 0) };
}

function corridorY(which) {
  const grid = towerEl.querySelector(".floor-grid").getBoundingClientRect();
  const r = towerEl.querySelector(`.corridor.${which}`).getBoundingClientRect();
  return r.top + r.height / 2 - grid.top;
}

const dropRepeats = (pts) => pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 1);

// Along a line: to the line's level, along it, then to the place.
function lineRoute(a, b) {
  const y = nodePoint(linePath()[1]).y;
  return dropRepeats([a, { x: a.x, y }, { x: b.x, y }, b]);
}

// The ground floor's ways off the line, each from a place to the last hall:
// up the side hall from the extension room, or across the round hall's floor
// from a staircase (or the summit's door) to where the hall comes in.
const inRoundHall = (id) => STAIRS_PLACE[id] && id !== "trophy";
function groundLeg(id) {
  const grid = towerEl.querySelector(".floor-grid").getBoundingClientRect();
  const l = nodePoint("landing");
  const p = nodePoint(id);
  if (id === "more") {
    const s = towerEl.querySelector(".hall-side").getBoundingClientRect();
    const x = s.left + s.width / 2 - grid.left;
    return [p, { x, y: p.y }, { x, y: l.y }, l];
  }
  const f = towerEl.querySelector(".rh-room").getBoundingClientRect();
  const r = f.width / 2;
  const dy = l.y - (f.top + r - grid.top);
  return [p, { x: f.left + r - grid.left + Math.sqrt(Math.max(0, r * r - dy * dy)) - 14, y: l.y }, l];
}
function groundRoute(from, to) {
  const off = (id) => id === "more" || inRoundHall(id);
  if (inRoundHall(from) && inRoundHall(to)) return [nodePoint(from), nodePoint(to)]; // straight across the floor
  if (!off(from) && !off(to)) return lineRoute(nodePoint(from), nodePoint(to));
  const there = off(from) ? groundLeg(from) : lineRoute(nodePoint(from), nodePoint("landing"));
  const on = off(to) ? groundLeg(to).reverse() : lineRoute(nodePoint("landing"), nodePoint(to));
  return [...there, ...on];
}

// The way between two places: out into the corridor, along it, and in -
// through the gate when going between the lower floor and the upper area.
function routePoints(from, to) {
  const a = nodePoint(from);
  const b = nodePoint(to);
  if (onLine()) {
    // Along the line, through the rooms; off it (the side hall, the
    // landing's stairs) straight up or down from the line.
    if (!hallsShown()) return [a, b];
    if (currentPlace() === "ground") return dropRepeats(groundRoute(from, to));
    return lineRoute(a, b);
  }
  if (getComputedStyle(towerEl.querySelector(".doorway")).display === "none") return [a, b]; // phone layout
  const fa = mapNodes()[from].area;
  const ta = mapNodes()[to].area;
  const lowY = corridorY("main");
  if (fa === "lower" && ta === "lower") return dropRepeats([a, { x: a.x, y: lowY }, { x: b.x, y: lowY }, b]);
  const upY = corridorY("upper");
  const g = nodePoint("gate");
  const pts = [a];
  if (fa === "lower") pts.push({ x: a.x, y: lowY });
  if (fa === "upper") pts.push({ x: a.x, y: upY });
  if (fa === "gate") pts.push({ x: a.x, y: ta === "upper" ? upY : lowY });
  if ((fa === "lower" && ta === "upper") || (fa === "upper" && ta === "lower")) {
    const [y1, y2] = fa === "lower" ? [lowY, upY] : [upY, lowY];
    pts.push({ x: g.x, y: y1 }, { x: g.x, y: y2 });
  }
  if (ta === "gate") pts.push({ x: b.x, y: fa === "upper" ? upY : lowY });
  if (ta === "lower") pts.push({ x: b.x, y: lowY });
  if (ta === "upper") pts.push({ x: b.x, y: upY });
  pts.push(b);
  return dropRepeats(pts);
}

const markerTransform = (p) => `translate(${p.x}px, ${p.y}px)`;

function markerHintText(id) {
  if (id === "gate") return wingOpen() ? "" : "שער ↵";
  if (id === "trophy") return wingOpen() && hasPf2() ? "עולים ↵" : "";
  if (STAIRS_PLACE[id]) return "עולים ↵";
  if (id === "entrance" && currentPlace() !== "ground") return "יורדים ↵";
  if (!ROOM_BY_ID[id]) return "";
  if (!onLine() && isLocked(ROOM_BY_ID[id])) return "";
  return "לתרגילים ↵";
}

function placeMarker(id, save = true) {
  const marker = towerEl.querySelector(".map-marker");
  if (!marker || mapView.hidden || !nodeEl(id)) return;
  marker.style.transform = markerTransform(nodePoint(id));
  marker.querySelector(".marker-hint").textContent = markerHintText(id);
  towerEl.querySelectorAll(".marker-here").forEach((el) => el.classList.remove("marker-here"));
  nodeEl(id).classList.add("marker-here");
  if (save && store.lastRoom !== id) {
    store.lastRoom = id;
    saveStore();
  }
}

// The first-visit tip goes away for good once the student has moved the
// marker (or closed it).
function dismissMapTip() {
  if (store.mapTipSeen) return;
  store.mapTipSeen = true;
  saveStore();
  const tip = towerEl.querySelector(".map-tip");
  if (!tip) return;
  tip.classList.add("leaving");
  setTimeout(() => tip.remove(), reducedMotion() ? 0 : 350);
}

towerEl.addEventListener("click", (e) => {
  if (e.target.closest("[data-tip-close]")) dismissMapTip();
});

// Walk to a place; resolves when the marker has arrived.
function walkTo(id) {
  dismissMapTip();
  const from = markerNode();
  const marker = towerEl.querySelector(".map-marker");
  if (from === id || !marker) {
    placeMarker(id);
    return Promise.resolve();
  }
  const pts = routePoints(from, id);
  const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
  const total = lens.reduce((s, l) => s + l, 0) || 1;
  let acc = 0;
  const frames = pts.map((p, i) => {
    if (i > 0) acc += lens[i - 1];
    return { transform: markerTransform(p), offset: acc / total };
  });
  marker.querySelector(".marker-hint").textContent = "";
  markerBusy = true;
  marker.classList.add("walking");
  const duration = Math.min(700, Math.max(180, total * 1.1));
  sfx("steps", duration);
  const anim = marker.animate(frames, { duration, easing: "ease-in-out" });
  return anim.finished.catch(() => {}).then(() => {
    markerBusy = false;
    marker.classList.remove("walking");
    placeMarker(id);
  });
}

// Step from the marker's place in a direction, if there's a way there.
function stepMarker(dir) {
  const here = markerNode();
  const to = mapNodes()[here].nav[dir];
  if (!to) return;
  // On a line, going on from a room whose exit is barred asks first.
  if (onLine() && pathIndex(to) > pathIndex(here) && exitBlocked(here)) {
    openExitDialog(here, () => walkTo(to));
    return;
  }
  if (mapNodes()[to].area === "upper" && !wingOpen()) {
    if (here === "gate") openGateDialog();
    else walkTo("gate");
    return;
  }
  walkTo(to);
}

// On a line, a click: walk towards a place - but not out of a room whose
// exit is barred; the marker stops in that room and asks whether to open the
// exit (then walks on). A place reached is entered.
function lineGo(id) {
  const path = linePath();
  const a = pathIndex(markerNode());
  const b = pathIndex(id);
  let stop = id;
  for (let k = Math.max(a, 0); k < b; k++) {
    if (exitBlocked(path[k])) {
      stop = path[k];
      break;
    }
  }
  walkTo(stop).then(() => {
    if (stop !== id) openExitDialog(stop, () => lineGo(id));
    else if (STAIRS_PLACE[stop]) goUpstairs(stop);
    else if (ROOM_BY_ID[stop]) zoomIntoRoom(stop).then(() => goToRoom(stop));
  });
}

// Enter: go into the room the marker stands at (or try the gate).
function activateMarker() {
  const id = markerNode();
  if (id === "gate") {
    if (!wingOpen()) openGateDialog();
    return;
  }
  if (id === "trophy") {
    if (!hasPf2()) return;
    if (!wingOpen()) openGateDialog();
    else goUpstairs("trophy");
    return;
  }
  if (STAIRS_PLACE[id]) {
    if (stairsOpen()) goUpstairs(id);
    else openExitDialog("linear", () => goUpstairs(id));
    return;
  }
  if (id === "entrance") {
    if (currentPlace() !== "ground") goDownstairs();
    return;
  }
  const room = ROOM_BY_ID[id];
  if (!room) return;
  if (!onLine() && isLocked(room)) openLockedRoomDialog(room);
  else zoomIntoRoom(id).then(() => goToRoom(id)); // on a line, going in is always free
}

const ARROW_DIRS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

document.addEventListener("keydown", (e) => {
  if (mapView.hidden || !lockDialog.hidden || markerBusy) return;
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (ARROW_DIRS[e.key]) {
    e.preventDefault();
    stepMarker(ARROW_DIRS[e.key]);
  } else if (e.key === "Enter" && !e.target.closest("button, [data-room], .passage, .stairs")) {
    e.preventDefault();
    activateMarker();
  }
});

window.addEventListener("resize", () => {
  if (!mapView.hidden && towerEl.querySelector(".map-marker")) placeMarker(markerNode(), false);
});

function closeInfoPopovers(except) {
  towerEl.querySelectorAll(".info-wrap.open").forEach((w) => {
    if (w === except) return;
    w.classList.remove("open");
    w.querySelector(".info-btn").setAttribute("aria-expanded", "false");
  });
}

document.addEventListener("click", (e) => {
  if (!e.target.closest(".info-wrap")) closeInfoPopovers();
});

towerEl.addEventListener("click", (e) => {
  // The (i) button and its popover toggle the details; they never enter the room.
  const infoWrap = e.target.closest(".info-wrap");
  if (infoWrap) {
    e.stopPropagation();
    if (e.target.closest("[data-info]")) {
      const open = infoWrap.classList.toggle("open");
      infoWrap.querySelector(".info-btn").setAttribute("aria-expanded", String(open));
      closeInfoPopovers(infoWrap);
    }
    return;
  }
  if (e.target.closest("[data-open-wing]")) {
    e.stopPropagation();
    openGateDialog();
    return;
  }
  if (markerBusy) return;
  const card = e.target.closest("[data-room]");
  if (card) {
    const room = ROOM_BY_ID[card.dataset.room];
    if (onLine()) lineGo(room.id);
    else if (isLocked(room)) openLockedRoomDialog(room);
    else walkTo(room.id).then(() => zoomIntoRoom(room.id)).then(() => goToRoom(room.id));
    return;
  }
  const stairs = e.target.closest(".stairs[data-node]");
  if (stairs) {
    lineGo(stairs.dataset.node);
    return;
  }
  const gate = e.target.closest('[data-node="gate"]');
  if (gate) {
    walkTo("gate").then(() => {
      if (!wingOpen()) openGateDialog();
    });
    return;
  }
  if (e.target.closest('[data-node="trophy"]')) {
    if (!hasPf2()) return;
    if (!wingOpen()) openGateDialog();
    else walkTo("trophy").then(() => goUpstairs("trophy"));
    return;
  }
  if (e.target.closest('[data-node="entrance"]')) {
    // A tower's way in is the way back down (to the ground floor, or to the
    // tower's first floor).
    walkTo("entrance").then(() => {
      if (currentPlace() !== "ground") goDownstairs();
    });
  }
});

towerEl.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches('[data-room], [data-node="trophy"], .stairs[data-node]')) {
    e.preventDefault();
    e.target.click();
  }
});

// --- "open anyway" dialog ---------------------------------------------------

// One gate for the whole upper wing, not one per room.
const lockDialog = $("lockDialog");

// What "open anyway" opens: the upper area of the partial-fractions tower,
// a room, or the stairs to the towers - and where to go then (from the floor
// panel: to the tower just opened).
let lockDialogFor = "wing";
let lockDialogThen = null;

// One dialog for every lock: a title, a text that names the rooms to do
// first, "not now" (back to the map, where the marker stands), and (when the
// lock may be forced) "open anyway". It never sends the student anywhere.
function showLockDialog({ title, html, anyway, then = null }) {
  lockDialogThen = then;
  $("lockDialogTitle").textContent = title;
  $("lockDialogText").innerHTML = html;
  $("lockBackBtn").textContent = "לא עכשיו";
  $("lockAnywayBtn").hidden = !anyway;
  lockDialogFor = anyway || "wing";
  lockDialog.hidden = false;
  $("lockBackBtn").focus();
}

function openGateDialog(then = null) {
  const missing = CORE_IDS.filter((id) => !isConquered(id));
  // Room numbers, not names; only the rooms still to do.
  const nums = missing.map((id) => ROOM_BY_ID[id].num).join(", ");
  showLockDialog({
    title: "לא מומלץ עדיין",
    html:
      `האזור העליון בנוי על שלושת החדרים במסדרון הראשון. ` +
      `מומלץ לעבור קודם את ${missing.length > 1 ? "חדרים" : "חדר"} <bdi dir="ltr">${nums}</bdi> - אבל אפשר לפתוח אותו כבר עכשיו.`,
    anyway: "wing",
    then,
  });
}

// On a line: a room opens after the one before it - or anyway.
function openLockedRoomDialog(room) {
  if (!isLinearPlace(room.place)) return openGateDialog();
  const before = ROOM_BY_ID[missingRequirements(room)[0]];
  showLockDialog({
    title: "לא מומלץ עדיין",
    html: `מומלץ לעבור קודם את חדר <bdi dir="ltr">${before.num}</bdi>, שהחדר הזה בנוי עליו - אבל אפשר לפתוח אותו כבר עכשיו.`,
    anyway: room.id,
  });
}

// On a line: the way out of a room not won yet is barred - open it anyway?
// `then` carries on where the student was going.
function openExitDialog(id, then) {
  showLockDialog({
    title: "היציאה חסומה",
    html:
      `עוד לא סיימתם את "${ROOM_BY_ID[id].title}". ` +
      `מומלץ לסיים אותו לפני שממשיכים לחדר הבא - אבל אפשר לפתוח את היציאה כבר עכשיו.`,
    anyway: `exit:${id}`,
    then,
  });
}

// The stairs to the towers (from the floor panel): past room 2, or anyway.
function openStairsDialog(then) {
  const missing = FLOOR1_IDS.filter((id) => !isConquered(id));
  const nums = missing.map((id) => ROOM_BY_ID[id].num).join(", ");
  showLockDialog({
    title: "לא מומלץ עדיין",
    html:
      `המדרגות למגדלים נפתחות אחרי חדר 2. מומלץ לעבור קודם את ${missing.length > 1 ? "חדרים" : "חדר"} <bdi dir="ltr">${nums}</bdi>` +
      ` - אבל אפשר לפתוח אותן כבר עכשיו.`,
    anyway: "stairs",
    then,
  });
}

function closeLockDialog() {
  lockDialog.hidden = true;
}

$("lockBackBtn").addEventListener("click", closeLockDialog);
$("lockAnywayBtn").addEventListener("click", () => {
  closeLockDialog();
  const exit = lockDialogFor === "stairs" ? "linear" : lockDialogFor.startsWith("exit:") ? lockDialogFor.slice(5) : null;
  if (exit) store.openedExits = { ...store.openedExits, [exit]: true };
  else if (ROOM_BY_ID[lockDialogFor]) store.openedRooms = { ...store.openedRooms, [lockDialogFor]: true };
  else if (lockDialogFor === "summit") store.summitOpened = true;
  else store.wingOpen = true;
  sfx(exit ? "grate" : "gate");
  saveStore();
  renderMap(); // the fog lifts, or the stairs open
  if (lockDialogThen) lockDialogThen();
});
lockDialog.addEventListener("click", (e) => {
  if (e.target === lockDialog) closeLockDialog();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !lockDialog.hidden) closeLockDialog();
});

// --- room -------------------------------------------------------------------

const problemCardEl = $("problemCard");
const problemCardSlotEl = $("problemCardSlot");
const problemField = $("problem");
const answerCardEl = $("answerCard");
const answerBadgeEl = $("answerBadge");
const answerStatusEl = $("answerStatusText");
const answerField = $("answer");
const feedbackEl = $("feedback");
const checkBtn = $("checkBtn");
const solutionBtn = $("solutionBtn");
const solutionLabelEl = $("solutionLabel");
const solutionField = $("solution");
const nextBtn = $("nextBtn");
const pathEl = $("path");
const scoreChipEl = $("scoreChip");

// What is on screen. The saved run (store) is always one step ahead: on a
// correct answer or a shown solution it already holds the next exercise, so
// a reload can't be used to re-roll a hard one for free.
const view = { room: null, problem: null, node: 0, resolved: false, pending: null };

// A fresh exercise for node i of a room. Review nodes take their type from
// the run's plan, so a new exercise after "Show solution" keeps the type.
function makeProblem(room, i, run) {
  const node = room.nodes[i];
  if (node.gen === "review") return generateReviewExercise(run.plan[i]);
  if (node.gen === "partsReview") return generatePartsReviewExercise(run.plan[i]);
  if (node.gen === "cubReview") return generateCubicReviewExercise(run.plan[i]);
  if (node.gen === "subPlan") return generateSubExercise(run.plan[i]);
  if (node.gen === "topPlan") return generateTopExercise(run.plan[i]);
  return GENERATORS[node.gen]();
}

function goToRoom(id) {
  location.hash = `#/room/${id}`;
}

function goToMap() {
  if (location.hash === "#/") route(); // after a conquest the hash is already "#/"
  else location.hash = "#/";
}

function enterRoom(id) {
  const room = ROOM_BY_ID[id];
  const rec = roomRecord(id);
  store.lastRoom = id;
  store.place = room.place; // back out onto this room's floor
  saveStore();
  if (!rec.run) {
    rec.run = { node: 0, score: START_SCORE };
    if (room.place === "top") {
      // Room 2's combo comes from a family room 1 didn't use (its last plan).
      rec.run.plan = drawTopPlan(room.plan, { cubic: hasPf2(), avoid: store.topFams || [] });
      if (room.id === "top1") store.topFams = rec.run.plan.filter((e) => e.startsWith("combo:")).map((e) => e.slice(6));
    } else if (room.plan) rec.run.plan = drawSubPlan(room.plan);
    else if (room.kind === "review") rec.run.plan = room.place === "pf" ? drawReviewPlan(room.nodes.length) : room.place === "pf2" ? drawCubicReviewPlan(room.nodes.length) : drawPartsReviewPlan(room.nodes.length);
    rec.run.problem = makeProblem(room, 0, rec.run);
    saveStore();
  }
  view.room = room;
  view.node = rec.run.node;
  view.problem = rec.run.problem;
  view.pending = null;
  $("roomName").textContent = room.title;
  $("roomEn").textContent = room.en;
  $("roomLabel").textContent = room.label || "";
  $("roomLabel").hidden = !room.label;
  // The header is a patch of this room's floor, framed like its card on the map.
  $("roomHeader").className = `room-header room-${room.kind}`;
  roomView.classList.toggle("in-ext-room", room.kind === "ext");
  // How they did here before.
  const times = { 1: "פעם אחת", 2: "פעמיים" }[rec.wins] || `${rec.wins} פעמים`;
  $("roomRecord").innerHTML = rec.wins
    ? `עברתם את החדר ${times} · שיא: <b>${rec.best}</b>`
    : "עוד לא עברתם את החדר";
  buildPath(room);
  showView(roomView);
  updatePath(false);
  renderScore(rec.run.score);
  removeOutgoingClone();
  showProblem({ animate: false });
}

// A correct answer: one small gold spark rises from the answer card to this
// exercise's node on the path, and the node fills in as it lands.
function sparkToNode(i) {
  const node = pathEl.querySelectorAll(".pnode")[i];
  if (!node) return Promise.resolve();
  const land = () => {
    node.classList.remove("current");
    node.classList.add("done", "just-done");
    node.querySelector("span").textContent = "✓";
  };
  if (reducedMotion()) {
    land();
    return Promise.resolve();
  }
  const a = $("answerCard").getBoundingClientRect();
  const b = node.getBoundingClientRect();
  const x0 = a.left + a.width / 2;
  const y0 = a.top + 14;
  const x1 = b.left + b.width / 2;
  const y1 = b.top + b.height / 2;
  const at = (x, y, s = 1) => `translate(${x}px, ${y}px) scale(${s})`;
  // A gentle arc: out sideways a little on the way up.
  const mx = (x0 + x1) / 2 + (x1 > x0 ? -50 : 50);
  const my = (y0 + y1) / 2;
  const frames = (o) => [
    { transform: at(x0, y0, 0.4), opacity: 0 },
    { transform: at(x0, y0 - 10, 1), opacity: o, offset: 0.15 },
    { transform: at(mx, my, 1), opacity: o, offset: 0.55 },
    { transform: at(x1, y1, 0.75), opacity: o },
  ];
  // The spark, plus two fainter copies just behind it as a short tail.
  const els = [];
  const parts = [1, 0.45, 0.2].map((o, k) => {
    const el = document.createElement("div");
    el.className = k ? "spark spark-tail" : "spark";
    document.body.appendChild(el);
    els.push(el);
    return el.animate(frames(o), { duration: 850, delay: k * 45, easing: "cubic-bezier(0.45, 0, 0.3, 1)", fill: "backwards" });
  });
  return parts[0].finished.catch(() => {}).then(() => {
    land();
    return Promise.all(parts.map((a) => a.finished.catch(() => {})));
  }).then(() => els.forEach((el) => el.remove()));
}

// "Room cleared": the last step is solved. The path lights up gold node by
// node, the boss last and biggest, before the victory screen comes in.
// Returns how long to hold the room on screen.
function celebratePath() {
  const nodes = pathEl.querySelectorAll(".pnode");
  if (reducedMotion()) return 700;
  nodes.forEach((el, i) => (el.style.animationDelay = `${0.45 + i * 0.18}s`));
  roomView.classList.add("room-cleared");
  return 450 + nodes.length * 180 + 1300;
}

function buildPath(room) {
  roomView.classList.remove("room-cleared");
  pathEl.innerHTML =
    room.nodes
      .map((n, i) => `<div class="pnode${n.boss ? " boss" : ""}" data-i="${i}"><span>${n.boss ? "★" : i + 1}</span></div>`)
      .join('<div class="pconn"><div class="pconn-fill"></div></div>') +
    '<div class="pawn" id="pawn" aria-hidden="true"></div>';
}

function updatePath(animate) {
  syncRestart();
  const nodes = pathEl.querySelectorAll(".pnode");
  const conns = pathEl.querySelectorAll(".pconn");
  nodes.forEach((el, i) => {
    el.classList.toggle("done", i < view.node);
    el.classList.toggle("current", i === view.node);
    el.querySelector("span").textContent = i < view.node ? "✓" : view.room.nodes[i].boss ? "★" : i + 1;
  });
  conns.forEach((el, i) => el.classList.toggle("done", i < view.node));
  placePawn(animate);
  const node = view.room.nodes[view.node];
  $("nodeCaption").textContent = node
    ? `תרגיל ${view.node + 1} מתוך ${view.room.nodes.length}${node.boss ? " · אינטגרל בוס" : ""}`
    : "ניצחון! עברתם את החדר";
  roomView.classList.toggle("boss-node", !!(node && node.boss));
}

function placePawn(animate) {
  const pawn = $("pawn");
  const i = Math.min(view.node, view.room.nodes.length - 1);
  const target = pathEl.querySelectorAll(".pnode")[i];
  if (!pawn || !target) return;
  pawn.classList.toggle("over-boss", !!view.room.nodes[i].boss);
  pawn.style.transition = animate ? "" : "none";
  pawn.style.left = `${target.offsetLeft + target.offsetWidth / 2}px`;
  if (!animate) void pawn.offsetWidth;
  pawn.style.transition = "";
}

window.addEventListener("resize", () => {
  if (!roomView.hidden) placePawn(false);
});

// "↺ מחדש": start the room over with a full score. Shown once the student
// has moved on or lost points; asks once more before throwing the run away.
const restartBtn = $("restartBtn");
let restartTimer = null;

function syncRestart() {
  const rec = view.room && roomRecord(view.room.id);
  // Only once a point is lost: with a full score there is nothing to start over for.
  restartBtn.hidden = !(rec && rec.run && rec.run.score < START_SCORE);
  resetRestartBtn();
}

// A circular arrow back to the start.
const RESTART_ICON = `<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 3.5v4h4"/></svg>`;

function resetRestartBtn() {
  clearTimeout(restartTimer);
  restartBtn.classList.remove("confirming");
  restartBtn.innerHTML = `${RESTART_ICON}<span>מחדש</span>`;
}

restartBtn.addEventListener("click", () => {
  if (!restartBtn.classList.contains("confirming")) {
    restartBtn.classList.add("confirming");
    restartBtn.innerHTML = `${RESTART_ICON}<span>לחצו שוב</span>`;
    restartTimer = setTimeout(resetRestartBtn, 4000);
    return;
  }
  resetRestartBtn();
  const rec = roomRecord(view.room.id);
  rec.run = null; // the best score and the victories stay
  saveStore();
  enterRoom(view.room.id);
});

function renderScore(score, delta) {
  syncRestart();
  scoreChipEl.textContent = score;
  scoreChipEl.className = `score-chip tier-${scoreTier(score)}`;
  if (delta) {
    const pop = document.createElement("span");
    pop.className = "penalty-pop";
    pop.textContent = `−${delta}`;
    $("scoreWrap").appendChild(pop);
    pop.addEventListener("animationend", () => pop.remove());
    scoreChipEl.classList.add("hit");
  }
}

// Marks the answer card as null (neutral, while working), "correct",
// "incorrect", "unreadable" (amber "?", no penalty) or "solution". Called
// fresh on every grade so a repeated attempt gets its own clear signal.
const ANSWER_STATES = {
  correct: { badge: "✓", label: "נכון" },
  incorrect: { badge: "✗", label: "לא נכון" },
  unreadable: { badge: "?", label: "לא הצלחנו לקרוא" },
};

function setAnswerState(state) {
  const all = Object.keys(ANSWER_STATES);
  answerCardEl.classList.remove("solution", ...all);
  answerBadgeEl.classList.remove("show", ...all);
  answerBadgeEl.textContent = "";
  answerStatusEl.classList.remove("show", ...all);
  answerStatusEl.textContent = "";
  if (!state) return;
  if (state === "solution") {
    answerCardEl.classList.add("solution");
    return;
  }
  void answerCardEl.offsetWidth; // restart the shake if the same state is set twice in a row
  answerCardEl.classList.add(state);
  answerBadgeEl.classList.add("show", state);
  answerBadgeEl.textContent = ANSWER_STATES[state].badge;
  answerStatusEl.classList.add("show", state);
  answerStatusEl.textContent = ANSWER_STATES[state].label;
}

// `html` is always one of this file's own strings, never user input.
function setFeedback(html, kind) {
  feedbackEl.innerHTML = html || "";
  feedbackEl.className = `feedback${kind ? " " + kind : ""}`;
}

// --- the "moving forward" transition ----------------------------------------
//
// The path reads right to left (RTL), so walking forward moves the scenery
// rightwards: a snapshot of the old card slides off to the right while the
// new card, already rendered underneath, slides in from the left.

let outgoingClone = null;

function removeOutgoingClone() {
  if (outgoingClone) {
    outgoingClone.remove();
    outgoingClone = null;
  }
}

function slideOutCurrentCard() {
  removeOutgoingClone();
  const rect = problemCardEl.getBoundingClientRect();
  const slotRect = problemCardSlotEl.getBoundingClientRect();
  const clone = problemCardEl.cloneNode(true);
  clone.removeAttribute("id");
  clone.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
  clone.classList.add("problem-card-outgoing");
  clone.style.left = `${rect.left - slotRect.left}px`;
  clone.style.top = `${rect.top - slotRect.top}px`;
  clone.style.width = `${rect.width}px`;
  // <math-field> keeps its content in a shadow root that cloneNode skips.
  clone.querySelector("math-field").value = problemField.value;
  problemCardSlotEl.appendChild(clone);
  outgoingClone = clone;
  void clone.offsetWidth;
  clone.classList.add("animate-out");
  clone.addEventListener("transitionend", removeOutgoingClone, { once: true });
}

function slideInCurrentCard(arriving) {
  const node = view.room.nodes[view.node];
  if (arriving && node && node.boss && !reducedMotion()) {
    bossEntrance();
    return;
  }
  problemCardEl.classList.add("enter-start");
  void problemCardEl.offsetWidth;
  problemCardEl.classList.remove("enter-start");
}

// The boss: a short, quiet beat instead of the usual slide. The card settles
// down into place a moment later, its amber bar draws across, and the two
// torches on the room's walls flare once.
function bossEntrance() {
  sfx("boss");
  problemCardEl.classList.remove("boss-enter");
  roomView.classList.remove("boss-entering");
  void problemCardEl.offsetWidth;
  problemCardEl.classList.add("boss-enter");
  roomView.classList.add("boss-entering");
  setTimeout(() => {
    problemCardEl.classList.remove("boss-enter");
    roomView.classList.remove("boss-entering");
  }, 1300);
}

// arriving: the student just stepped onto this node (not a fresh exercise
// for the same node after "show solution").
function showProblem({ animate, arriving = false }) {
  if (animate && problemField.value) slideOutCurrentCard();
  problemField.value = problemLatex(view.problem);
  if (animate) slideInCurrentCard(arriving);
  view.resolved = false;
  gradedValue = null;
  answerField.value = "";
  setFeedback("");
  setAnswerState(null);
  solutionLabelEl.hidden = true;
  solutionField.hidden = true;
  solutionBtn.hidden = false;
  checkBtn.disabled = false;
  nextBtn.hidden = true;
  nextBtn.classList.remove("ready");
  setAnswerMenu(false);
  answerField.focus();
}

// --- grading ----------------------------------------------------------------

// The field's content when it was last graded. An "input" event only counts
// as an edit if the content really differs from it: MathLive fires input
// events late (just after a check) and may not wipe the grade just shown.
let gradedValue = null;

checkBtn.addEventListener("click", () => {
  if (view.resolved) return;
  // Re-checking an unchanged answer (a second click, Enter twice) must not
  // cost another point - the grade already on screen still stands.
  if (gradedValue !== null && answerField.value === gradedValue) return;
  const rec = roomRecord(view.room.id);
  const result = checkAnswer(view.problem, answerField.value);
  gradedValue = answerField.value;

  if (result.status === "unreadable") {
    setAnswerState("unreadable");
    setFeedback(result.reason === "t"
      ? "נראה שהתשובה עדיין במשתנה t - צריך להחזיר את t ל-x בסוף. (לא ירדו נקודות.)"
      : "לא הצלחנו לקרוא את התשובה - זה לא נחשב טעות, לא ירדו נקודות. נסו לכתוב אותה בצורה פשוטה יותר.", "unreadable");
    return;
  }

  if (result.status === "wrong") {
    rec.run.score = Math.max(0, rec.run.score - WRONG_COST);
    saveStore();
    renderScore(rec.run.score, WRONG_COST);
    setAnswerState("incorrect");
    sfx("wrong");
    if (result.nearMiss) setFeedback(`${NEAR_MISS_TEXT[result.nearMiss]} ${ltr(`(−${WRONG_COST})`)}`, "near");
    else setFeedback(`לא נכון - הנגזרת של התשובה לא שווה לפונקציה שבאינטגרל. ${ltr(`(−${WRONG_COST})`)}`, "wrong");
    return;
  }

  // Correct: the node is cleared. Save the step forward right away.
  view.resolved = true;
  setAnswerState("correct");
  sfx("correct");
  setFeedback("");
  checkBtn.disabled = true;
  solutionBtn.hidden = true;
  const nextNode = view.node + 1;
  if (nextNode >= view.room.nodes.length) {
    const score = rec.run.score;
    const prevBest = rec.best;
    // The floor as it was, so the victory screen can say what this win changed.
    const before = { firstWin: rec.wins === 0, medals: allMedalStates(), exitOpen: exitOpen(view.room.id), wing: wingOpen(), stairs: stairsOpen() };
    rec.best = prevBest === null ? score : Math.max(prevBest, score);
    rec.wins += 1;
    rec.run = null;
    saveStore();
    const room = view.room;
    sparkToNode(view.node).then(() => {
      view.node = nextNode;
      updatePath(true);
      const wait = celebratePath();
      setTimeout(() => showConquest(room, { score, prevBest, wins: rec.wins, before }), wait);
    });
    return;
  }
  sparkToNode(view.node);
  rec.run.node = nextNode;
  rec.run.problem = makeProblem(view.room, nextNode, rec.run);
  saveStore();
  view.pending = { node: nextNode, problem: rec.run.problem, advance: true };
  nextBtn.textContent = view.room.nodes[nextNode].boss ? "לאינטגרל הבוס ←" : "המשך ←";
  nextBtn.hidden = false;
  nextBtn.classList.add("ready");
  nextBtn.focus();
});

solutionBtn.addEventListener("click", () => {
  if (view.resolved) return;
  const rec = roomRecord(view.room.id);
  view.resolved = true;
  rec.run.score = Math.max(0, rec.run.score - SOLUTION_COST);
  rec.run.problem = makeProblem(view.room, view.node, rec.run); // same node, fresh exercise
  saveStore();
  renderScore(rec.run.score, SOLUTION_COST);
  view.pending = { node: view.node, problem: rec.run.problem, advance: false };

  gradedValue = answerField.value;
  setFeedback("");
  setAnswerState("solution");
  solutionField.value = solutionLatex(view.problem);
  solutionLabelEl.hidden = false;
  solutionField.hidden = false;
  checkBtn.disabled = true;
  solutionBtn.hidden = true;
  nextBtn.textContent = "תרגיל חדש באותו שלב ←";
  nextBtn.hidden = false;
  nextBtn.classList.add("ready");
});

nextBtn.addEventListener("click", () => {
  if (!view.pending) return;
  const { node, problem, advance } = view.pending;
  view.pending = null;
  view.node = node;
  view.problem = problem;
  if (advance) updatePath(true);
  showProblem({ animate: true, arriving: advance });
});

// Editing the answer returns the card to neutral, so the next wrong attempt
// starts from a clean slate instead of a stale red border.
answerField.addEventListener("input", () => {
  if (view.resolved || answerField.value === gradedValue) return;
  gradedValue = null;
  setAnswerState(null);
  setFeedback("");
});

// Enter (physical keyboard, or the return key of MathLive's on-screen
// keyboard) commits the field: check it, or move on once it's resolved.
// "change" also fires when the field loses focus - ignore that one.
answerField.addEventListener("change", () => {
  if (document.activeElement !== answerField) return;
  if (!view.resolved) {
    if (answerField.value.trim()) checkBtn.click();
  } else if (!nextBtn.hidden) {
    nextBtn.click();
  }
});

// The field's ▾ symbol menu (roots, fraction, power, e, ln, trig), as in
// Calcapp. mousedown is cancelled so the field keeps focus; insert() needs
// it active.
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
  if (!item || view.resolved) return;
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

// Tablets: MathLive's on-screen keyboard covers the bottom of the page.
// Pad the page by its height and scroll so the exercise, the answer and the
// buttons sit in the space that is left (the exercise is the first to give
// way if not everything fits).
const virtualKeyboard = window.mathVirtualKeyboard;
if (virtualKeyboard) {
  // Which of these fires (and when "visible" flips) varies between the first
  // and later openings, so handle both, measured just after they settle.
  const onKeyboardChange = () => setTimeout(fitAboveKeyboard, 30);
  virtualKeyboard.addEventListener("geometrychange", onKeyboardChange);
  virtualKeyboard.addEventListener("virtual-keyboard-toggle", onKeyboardChange);

  function fitAboveKeyboard() {
    const kbHeight = virtualKeyboard.visible ? virtualKeyboard.boundingRect.height : 0;
    document.body.style.paddingBottom = kbHeight ? `${kbHeight + 16}px` : "";
    if (!kbHeight || roomView.hidden) return;
    const room = window.innerHeight - kbHeight;
    const top = problemCardSlotEl.getBoundingClientRect().top + window.scrollY - 8;
    const bottom = document.querySelector(".buttons").getBoundingClientRect().bottom + window.scrollY + 8;
    window.scrollTo(0, bottom - top <= room ? top : bottom - room);
  }
}

scoreChipEl.addEventListener("animationend", () => scoreChipEl.classList.remove("hit"));
$("backBtn").addEventListener("click", goToMap);

// --- conquest ---------------------------------------------------------------

function sealSvg(score) {
  return `
    <svg class="seal" viewBox="0 0 200 200" aria-hidden="true">
      <defs><path id="sealArc" d="M 38 100 A 62 62 0 0 1 162 100"/></defs>
      <circle cx="100" cy="100" r="92" class="seal-ring"/>
      <circle cx="100" cy="100" r="80" class="seal-ring thin"/>
      <text class="seal-arc"><textPath href="#sealArc" startOffset="50%" text-anchor="middle">★ VICTORY ★</textPath></text>
      <text x="100" y="128" text-anchor="middle" class="seal-score">${score}</text>
      <text x="100" y="156" text-anchor="middle" class="seal-sub">מתוך 10</text>
    </svg>`;
}

// A wall torch: iron plate and ring, a wooden handle with a tarred head, and
// a three-layer flame. Gradient ids are unique per torch - an id first
// defined inside a hidden view would not paint in a visible one.
let torchCount = 0;
function torchHtml(side) {
  const n = ++torchCount;
  return `
    <div class="torch torch-${side}" aria-hidden="true">
      <div class="torch-fire">
        <svg class="torch-flame" viewBox="0 0 40 48">
          <defs><linearGradient id="tfl${n}" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stop-color="#d9480f"/><stop offset="0.6" stop-color="#ff8c1a"/><stop offset="1" stop-color="#ffb347" stop-opacity="0.85"/>
          </linearGradient></defs>
          <path fill="url(#tfl${n})" d="M20 2C27 14 36 22 34 34C32 43 26 47 20 47C14 47 8 43 6 34C4 22 13 14 20 2Z"/>
          <path fill="#ffc23a" d="M20 14C25 22 30 28 28 36C27 42 23 45 20 45C17 45 13 42 12 36C10 28 15 22 20 14Z"/>
          <path fill="#fff4c8" d="M20 26C23 31 25 35 24 39C23 42 21 43 20 43C19 43 17 42 16 39C15 35 17 31 20 26Z"/>
        </svg>
      </div>
      <svg class="torch-mount" viewBox="0 0 34 50">
        <defs><linearGradient id="twd${n}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#5e3b1f"/><stop offset="0.45" stop-color="#9a6a3c"/><stop offset="1" stop-color="#5e3b1f"/>
        </linearGradient></defs>
        <rect x="10" y="26" width="14" height="22" rx="2" fill="#3b342c" stroke="#1e1914" stroke-width="1.2"/>
        <circle cx="13" cy="30" r="1.1" fill="#8a7a5e"/><circle cx="21" cy="30" r="1.1" fill="#8a7a5e"/>
        <circle cx="13" cy="44" r="1.1" fill="#8a7a5e"/><circle cx="21" cy="44" r="1.1" fill="#8a7a5e"/>
        <path d="M11 10H23L20 48H14Z" fill="url(#twd${n})" stroke="#3e2714" stroke-width="1"/>
        <rect x="8" y="28" width="18" height="5" rx="2" fill="#2b241c" stroke="#6b5f4f" stroke-width="1"/>
        <path d="M5 1H29L25 11H9Z" fill="#4a3a2a" stroke="#2a2016" stroke-width="1"/>
        <path d="M7 4.5H27M8.5 8H25.5" stroke="#2a2016" stroke-width="1"/>
      </svg>
    </div>`;
}

$("roomHeader").insertAdjacentHTML("afterbegin", torchHtml("l") + torchHtml("r"));

// A small stone arch with open doors: "the gate opened".
const GATE_ICON = `
  <svg class="news-gate" viewBox="0 0 30 30" aria-hidden="true">
    <path d="M3 29V14a12 12 0 0 1 24 0v15z" fill="#2b241c" stroke="#8d806a" stroke-width="2.5"/>
    <path d="M6 29V15l4 2v12zM24 29V15l-4 2v12z" fill="#7a5230"/>
    <path d="M12 29V18a3 3 0 0 1 6 0v11z" fill="#f2c94c" opacity="0.8"/>
  </svg>`;

// What this win changed: a lock, the gate, a medal.
function victoryNews(room, before) {
  const news = [];
  if (isLinearPlace(room.place)) {
    if (hasExit(room.id) && !before.exitOpen) {
      news.push({
        icon: `<span class="news-grate">${GRATE_SVG}</span>`,
        text: room.id === "linear" ? "היציאה נפתחה - אל המדרגות למגדלים" : "היציאה מהחדר נפתחה",
      });
    }
  } else {
    if (before.firstWin && CORE_IDS.includes(room.id)) {
      news.push({ icon: padlockSvg(room.num, true), text: `מנעול ${room.num} נפתח` });
    }
    if (!before.wing && wingOpen()) news.push({ icon: GATE_ICON, text: "השער לאזור העליון נפתח" });
  }
  allMedalStates().forEach((m, i) => {
    const b = before.medals[i];
    if (m.earned && !b.earned) {
      // Its score is revealed in the ceremony, back on the map.
      news.push({ icon: medalSvg({ ...m, earned: false }), text: "קיבלתם מדליה!" });
    } else if (m.earned) {
      if ((m.gold && !b.gold) || (m.star && !b.star)) news.push({ icon: medalSvg(m), text: "המדליה השתדרגה" });
      else if (m.avg !== b.avg) {
        news.push({ icon: medalSvg(m), text: `ממוצע המדליה עלה: <bdi dir="ltr">${b.avg} → ${m.avg}</bdi>` });
      }
    }
  });
  return news;
}

// Set by a first win in a core room; the map opens that lock (and the gate,
// if it was the last one) when the student walks back out.
let pendingUnlock = null;

function showConquest(room, { score, prevBest, wins, before }) {
  justConquered = room.id;
  justLit = before.firstWin ? room.id : null;
  let bestLine;
  if (prevBest === null) bestLine = `ציון ראשון בחדר`;
  else if (score > prevBest) bestLine = `שיא חדש! <span class="dim">(קודם: ${prevBest})</span>`;
  else bestLine = `השיא שלכם: <b>${prevBest}</b>`;
  // Below 10: another go can raise the best score (and a medal's average).
  const best = Math.max(score, prevBest ?? 0);
  const inMedal = MEDALS.some((md) => md.rooms.includes(room.id));
  const improveLine = best < 10
    ? `<div class="conquest-improve">אפשר לנסות שוב ולשפר את השיא${inMedal ? " ואת ממוצע המדליה" : ""}</div>`
    : "";

  sfx("win", score === 10);
  const news = victoryNews(room, before);
  if (before.firstWin && CORE_IDS.includes(room.id)) {
    pendingUnlock = { lock: room.num, gate: !before.wing && wingOpen() };
  }
  if (isLinearPlace(room.place) && hasExit(room.id) && !before.exitOpen) pendingUnlock = { exit: room.id };
  // A medal won: its ceremony plays back on the map (kept in the store, so a
  // reload before that doesn't lose it).
  const won = allMedalStates().filter((m, i) => m.earned && !before.medals[i].earned).map((m) => m.id);
  if (won.length) {
    store.ceremonyDue = [...new Set([...(store.ceremonyDue || []), ...won])];
    saveStore();
  }

  // Where to go next.
  const coreLeft = CORE_IDS.filter((id) => !isConquered(id));
  let next = "";
  const floor1Left = FLOOR1_IDS.filter((id) => !isConquered(id));
  const partsLeft = PARTS_IDS.filter((id) => !isConquered(id));
  if (room.place === "ground") {
    if (floor1Left.length) next = `החדר הבא: "${ROOM_BY_ID[floor1Left[0]].title}"`;
    else if (!isConquered("more")) next = `אפשר גם "${ROOM_BY_ID.more.title}" (הרחבה), או לעלות לאחד המגדלים`;
  } else if (room.place === "parts") {
    if (partsLeft.length) next = `החדר הבא: "${ROOM_BY_ID[partsLeft[0]].title}"`;
    else if (!before.medals.find((m) => m.id === "parts").earned) next = "המדליה מחכה בחדר המדליות";
  } else if (room.place === "sub") {
    const subLeft = SUB_IDS.filter((id) => !isConquered(id));
    if (subLeft.length) next = `החדר הבא: "${ROOM_BY_ID[subLeft[0]].title}"`;
    else if (!before.medals.find((m) => m.id === "sub").earned) next = "המדליה מחכה בחדר המדליות";
  } else if (room.place === "top") {
    // The crown wants both rooms (room 2 may be won first, its way opened early).
    const topLeft = TOP_IDS.filter((id) => !isConquered(id));
    if (topLeft.length && room.id === "top1") next = `החדר הבא: "${ROOM_BY_ID.top2.title}"`;
    else if (topLeft.length) next = `לכתר חסר עוד "${ROOM_BY_ID[topLeft[0]].title}"`;
    else if (before.firstWin) next = "הכתר מחכה על הטירה ובחדר המדליות";
  } else if (room.place === "pf2") {
    const cubLeft = CUB_IDS.filter((id) => !isConquered(id));
    if (cubLeft.length) next = `החדר הבא: "${ROOM_BY_ID[cubLeft[0]].title}"`;
    else if (!before.medals.find((m) => m.id === "pf2").earned) next = "המדליה מחכה בחדר המדליות";
  }
  else if (coreLeft.length) next = `נשארו במסדרון: ${quotedTitles(coreLeft)}`;
  else if (!before.medals.find((m) => m.id === "pf").earned) next = "המדליה מחכה בחדר המדליות";
  else if (room.id === "review" && !isConquered("nonmonic")) next = "אפשר גם \"מכנה עם מקדם מוביל\" (טכניקה גבוהה)";

  const newsHtml = news.length
    ? `<ul class="victory-news">${news
        .map((n, i) => `<li style="animation-delay:${1.5 + i * 0.35}s"><span class="news-icon">${n.icon}</span><span>${n.text}</span></li>`)
        .join("")}</ul>`
    : "";

  $("conquest").className = `conquest tier-${scoreTier(score)}`;
  $("conquest").innerHTML = `
    ${torchHtml("l")}${torchHtml("r")}
    <div class="seal-wrap">${sealSvg(score)}</div>
    <h2>ניצחון! עברתם את החדר</h2>
    <div class="conquest-room"><span class="victory-plaque">${room.title}</span><div dir="ltr" class="conquest-room-en">${room.en}</div></div>
    <div class="conquest-dots">${room.nodes
      .map((n, i) => `<span class="mini-node done${n.boss ? " boss" : ""}" style="animation-delay:${0.9 + i * 0.15}s"></span>`)
      .join("")}</div>
    ${score === 10 ? '<div class="perfect">★ מושלם - בלי אף טעות</div>' : ""}
    <div class="conquest-best">${bestLine} · <span class="dim">ניצחונות בחדר: ${wins}</span></div>
    ${newsHtml}
    <div class="victory-end" style="animation-delay:${1.3 + news.length * 0.35}s">
      ${improveLine}
      <div class="victory-btns">
        <button type="button" id="toTowerBtn" class="primary-btn">חזרה למפה</button>
        ${best < 10 ? '<button type="button" id="retryBtn" class="retry-btn">לנסות שוב</button>' : ""}
      </div>
      ${next ? `<div class="conquest-next">${next}</div>` : ""}
    </div>`;
  $("toTowerBtn").addEventListener("click", goToMap);
  $("retryBtn")?.addEventListener("click", () => (location.hash = `#/room/${room.id}`));
  // The run is over; drop the room from history so Back/reload lands on the map.
  history.replaceState(null, "", "#/");
  showView(conquestView);
}

// --- routing ----------------------------------------------------------------

function route() {
  const m = location.hash.match(/^#\/room\/(\w+)/);
  if (m && ROOM_BY_ID[m[1]] && (hasPf2() || ROOM_BY_ID[m[1]].place !== "pf2")) {
    enterRoom(m[1]);
  } else if (location.hash === "#/castle") {
    clearTimeout(castleIntroTimer);
    castleView.classList.remove("intro");
    renderCastleView();
    showView(castleView);
  } else if (location.hash === "#/medals") {
    renderMedalView();
    showView(medalView);
  } else {
    const fromRoom = lastView === roomView || lastView === conquestView;
    renderMap();
    renderMedalsBtn();
    showView(mapView);
    if (fromRoom) zoomOutOfRoom(markerNode());
    else if (mapZoom) {
      mapZoom.cancel();
      mapZoom = null;
    }
    const unlocking = !!pendingUnlock;
    playUnlock();
    // After the zoom-out (and a lock or the gate opening), the medal's moment.
    if ((store.ceremonyDue || []).length) setTimeout(playDueCeremony, unlocking ? 3300 : fromRoom ? 900 : 300);
  }
}

// --- the medal ceremony -----------------------------------------------------
// Once per medal, back on the map after the win that earned it: the screen
// dims, its pieces fly in and join, the medal drops into a beam of light on a
// pedestal, the laurel grows, and its score appears last; then it flies into
// the medals button. Any click or key skips it.

let ceremonyOn = false;

function playDueCeremony() {
  if (ceremonyOn || mapView.hidden) return;
  const id = (store.ceremonyDue || []).shift();
  saveStore();
  const medal = MEDALS.find((md) => md.id === id);
  if (!medal || !medalState(medal).earned) return playDueCeremony();
  playMedalCeremony(medal);
}

function playMedalCeremony(medal) {
  const m = medalState(medal);
  const n = m.pieces.length;
  const still = reducedMotion();
  ceremonyOn = true;
  // Each piece comes in from outside, away from the centre along its own angle.
  const pieceAttrs = (i) => {
    const a = ((-90 + ((i + 0.5) * 360) / n) * Math.PI) / 180;
    const d = 150 + (i % 2) * 40;
    return ` style="--dx:${(d * Math.cos(a)).toFixed(0)}px;--dy:${(d * Math.sin(a)).toFixed(0)}px;--rot:${i % 2 ? -140 : 120}deg;animation-delay:${0.35 + i * 0.28}s"`;
  };
  const assembled = 0.35 + (n - 1) * 0.28 + 0.7; // the last piece in place
  const drop = assembled + 0.25; // the medal starts down
  const land = drop + 0.45;
  const el = document.createElement("div");
  el.className = `ceremony${still ? " still" : ""}`;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", `קיבלתם מדליה: ${m.title}, ממוצע ${m.avg}`);
  el.style.setProperty("--drop", `${drop}s`);
  el.style.setProperty("--land", `${land}s`);
  el.innerHTML = `
    <div class="cer-stage">
      <div class="cer-beam" aria-hidden="true"></div>
      ${PEDESTAL_SVG}
      <div class="cer-glow" aria-hidden="true"></div>
      <div class="cer-medal">
        ${medalSvg(m)}
        <svg class="cer-pieces" viewBox="0 0 120 116" aria-hidden="true">${medalSlices(n, () => true, pieceAttrs)}</svg>
      </div>
    </div>
    <div class="cer-caption">
      <div class="cer-title">קיבלתם מדליה</div>
      <div class="cer-sub">${m.title} · ממוצע <b>${m.avg}</b></div>
    </div>
    <div class="cer-skip">לחיצה להמשך</div>`;
  // The laurel grows up both sides, from the bottom leaf.
  el.querySelectorAll(".cer-medal .medal > ellipse").forEach((leaf, k) => {
    leaf.style.animationDelay = `${land + 0.15 + (k % 7) * 0.09}s`;
  });
  document.body.appendChild(el);

  const timers = [];
  const at = (s, fn) => timers.push(setTimeout(fn, s * 1000));
  const reveal = land + 1.15; // the score appears
  if (!still) {
    for (let i = 0; i < n; i++) at(0.35 + i * 0.28 + 0.55, () => sfx("piece"));
    at(land - 0.05, () => sfx("medal"));
  } else sfx("medal");

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    timers.forEach(clearTimeout);
    document.removeEventListener("keydown", onKey, true);
    const close = () => {
      el.remove();
      ceremonyOn = false;
      renderMedalsBtn();
      if ((store.ceremonyDue || []).length) setTimeout(playDueCeremony, 400);
    };
    const btn = $("medalsBtn");
    const b = btn.getBoundingClientRect();
    const medalEl = el.querySelector(".cer-medal");
    const r = medalEl.getBoundingClientRect();
    // Skipped before the score was out, or no motion: just fade away.
    if (still || !b.width || performance.now() - startedAt < reveal * 1000) {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: still ? 0 : 250, fill: "forwards" }).onfinish = close;
      return;
    }
    el.classList.add("leaving");
    const dx = b.left + b.width / 2 - (r.left + r.width / 2);
    const dy = b.top + b.height / 2 - (r.top + r.height / 2);
    medalEl.animate(
      [{ transform: "none" }, { transform: `translate(${dx}px, ${dy}px) scale(0.13)`, opacity: 0.6 }],
      { duration: 750, easing: "cubic-bezier(0.5, 0, 0.7, 1)", fill: "forwards" }
    ).onfinish = () => {
      btn.animate([{ transform: "scale(1)" }, { transform: "scale(1.15)" }, { transform: "scale(1)" }], { duration: 350 });
      sfx("padlock");
      close();
    };
  };
  const onKey = (e) => {
    e.preventDefault();
    e.stopPropagation();
    finish();
  };
  const startedAt = performance.now();
  el.addEventListener("click", finish);
  document.addEventListener("keydown", onKey, true);
  at(still ? 4 : reveal + 1.9, finish);
}

window.addEventListener("hashchange", route);
if (CASTLE_INTRO && (!location.hash || location.hash === "#/")) showCastleIntro();
else route();
// During the opening look at the castle, any key goes on to the map.
document.addEventListener("keydown", () => {
  if (castleView.classList.contains("intro") && !castleView.hidden) castleGo(null);
});

// Test hook for the preview only: ?debug exposes the exercise on screen.
// Test panel for the lecturer only (?test in the address): answer the current
// exercise right or wrong through the real check, and wipe all progress.
if (new URLSearchParams(location.search).has("test")) {
  const panel = document.createElement("div");
  panel.className = "test-panel";
  panel.innerHTML = `
    <b>בדיקות</b>
    <button type="button" data-t="right">✓ נכון</button>
    <button type="button" data-t="wrong">✗ טעות (−1)</button>
    <button type="button" data-t="reset">איפוס משחק</button>`;
  document.body.appendChild(panel);
  let wrongs = 0;
  panel.addEventListener("click", (e) => {
    const t = e.target.dataset.t;
    if (!t) return;
    if (t === "reset") {
      if (!confirm("למחוק את כל ההתקדמות ולהתחיל מההתחלה?")) return;
      try {
        localStorage.removeItem(STORE_KEY);
      } catch {
        // nothing saved to remove
      }
      location.hash = "";
      location.reload();
      return;
    }
    if (roomView.hidden || !view.problem) return;
    if (view.resolved) {
      if (!nextBtn.hidden) nextBtn.click(); // already right: go on
      return;
    }
    // A fresh wrong answer each time, so it is never the "same answer again".
    answerField.value = t === "right" ? antiderivativeLatex(view.problem) : `${++wrongs}x`;
    checkBtn.click();
  });
}

if (new URLSearchParams(location.search).has("debug")) {
  window.__intapp = {
    problem: () => view.problem,
    answer: () => antiderivativeLatex(view.problem),
    solution: () => solutionLatex(view.problem),
    check: (p, latex) => checkAnswer(p, latex),
    generators: GENERATORS,
    reviewExercise: generateReviewExercise,
    reviewPlan: drawReviewPlan,
    antiderivativeLatex,
    problemLatex,
    store: () => store,
  };
}
