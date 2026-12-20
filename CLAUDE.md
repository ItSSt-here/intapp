# Working with this repo

- Always reply to the user in English, even when they write to you in Hebrew or another language.
- This is the integrals practice game (a castle: ground floor + topic towers), split out of the Calcapp repo. Students use Calcapp (https://itsst-here.github.io/Calcapp/) for other topics - never change that repo from here.
- Vanilla JS ES module, no build: `index.html`, `app.js` (the castle UI, ~3,100 lines), `math.js` (all the math,
  ~4,000 lines), `style.css` (~2,600 lines). Syntax check: `node --input-type=module --check < app.js` (and `< math.js`).
- Other modules: `rooms.js` (ROOMS, the medal room-id lists and `MEDAL_LIST` - plain data shared with the
  lecturer page), `cloud.js` (Firebase project intapp-2f266: ID-number entry, saving the store, groups),
  `teacher.html`/`teacher.js`/`teacher.css` (the lecturer page, Google sign-in). `firestore.rules` is the copy
  of the rules kept in the Firebase console - the lecturer's address is a placeholder; never commit it.
- Feedback on the castle: "משוב על האפליקציה" beside the name (app.js `openFeedbackDialog`, cloud.js
  `sendFeedback`) → `feedback/<auto id>` { text, group, at, name only if the student ticked it }; the castle
  lecturer page lists them under "משובים" (`loadFeedback`; `?debug` + `__teacher(students, feedback)`).
- `?test` plays on its own local copy, with no entry and no server; `?test&group=software` shows that group's view.
- Groups (`GROUPS`/`ENTRY_GROUPS` in cloud.js): software, mechanical, elecA, elecB, other; the old single
  "electrical" is still shown, not offered. Each class gets its own link `?group=<key>` (castle and homework):
  the sign-in then shows the group as text, with no choice (`linkGroup`, `groupFieldHtml`).
- The homework (a separate, plain page, no castle): `homework.html`/`homework.js`/`homework.css`, its lecturer
  page `homework-teacher.html`/`.js` (uses teacher.css; `?debug` + `__hwTeacher(list, deadlinesByGroup)` for sample
  data), and `homework-lists.js` (the lists and their topic names). 15 exercises
  per student (`LISTS`: "full", "sw" for software engineering), 17 for electrical ("elec": + parts with arctan,
  + cubic with a double root), saved in `homework/<key>` and
  `homework/<key>/solves/<n>` (server time). Deadline: per group, `homeworkConfig/<group>.deadline` (set on the tab of that group), or the student's own
  `homework/<key>.extension` (ms); late solves are saved but not counted. Same `?test` / `?test&group=software`,
  plus `&deadline=<ISO>` / `&ext=<ISO>`. `NOT_TAUGHT` in homework-lists.js (per group, exercise numbers) marks
  exercises "not taught yet" on both pages - marked, not locked; the lecturer asks to change it after lectures. Locally `npx serve` drops
  `.html` and the query: open `/homework?test`.

## Code map - read only the section you need

`math.js` and `app.js` are big. Don't read them whole: `grep -n` for the name below, then read that range.
Sections 1-6 are in `math.js` (pure JS, no DOM: `import()` it straight into node for math tests; app.js imports
the names it uses), 7 is `rooms.js`, 8-13 are in `app.js`:

1. **LaTeX → JS evaluator** - `tokenize`, `buildEvaluator` (the parser for student answers).
2. **Partial-fractions tower math** - polynomial helpers (`polyAdd`, `polyLatex`...), `GENERATORS`
   (one generator per exercise node), then one block per type: repeated root (`rep*`), review
   (`drawReviewPlan`, `generateReviewExercise`), irreducible (`irr*`), non-monic (`nmr*`, `nmi*`).
3. **Dispatchers by `p.kind`** - `problemLatex`, `antiderivativeLatex`, `solutionLatex`,
   `integrandFn`, `sampleZones`, `nearMissVariants`. A new exercise kind adds one line to each.
4. **Checking** - `checkAnswer(p, latex)` → `checkAntiderivative(p, F)` (numeric derivative at
   sample points, 1% tolerance, then near-miss variants); `NEAR_MISS_TEXT` (slip messages).
5. **Ground floor math** (`kind: "basic"`) - term model `{t, c, p, q, u}`, `linFits`/`linProblem`
   sampling, `gen*` generators for rooms basic / linear / more, `basicNearMissVariants`.
6. **Parts tower math** (`kind: "parts"`, `fam: "poly" | "ln"`) - `partsPolyTerms`,
   `partsLnTerms`, `parts*Latex`, `partsSolutionLatex`, `partsNearMissVariants`, `genParts*`.
   Then the substitution tower (`sub*`, `SUB_R1`/`SUB_A`/`SUB_C`, `drawSubPlan`) and the summit
   (`kind: "top"`: data-only exercises with their LaTeX written out, helpers `tFrac`/`tTerm`/`tJoin`,
   `TOP_POOLS`, `TOP_OLD`, `drawTopPlan`, `generateTopExercise`). Parser: put `e^{\sin x}` before
   `\sin x\cos x`, and write `\sin\left(2x\right)` - a function's argument is greedy.
7. **`ROOMS`** (in `rooms.js`) - every room: `id`, `place` ("ground" | "pf" | "parts" | "pf2" | "sub" | "top"),
   `kind`, `num`, `title`, `requires`, `nodes` (generator names).
8. **Store & progress** - `STORE_KEY`, `loadStore` + migration, `currentPlace`, `isLocked`,
   `stairsOpen`, `wingOpen`, `recommendedRoomId`.
9. **Map** - `roomCardHtml`, medal (`medalState`, `renderMedalView`), `goToPlace`, the floor
   panel (`renderTowerNav`), `renderBasicFloor` / `renderRationalFloor` / `renderPartsFloor` /
   `renderTopFloor`; the summit's door on the ground floor (`summitDoorHtml`, `summitOpen`).
10. **Marker** - `*_FLOOR_NODES` (arrow-key nav), `LINE_PATHS`, `nodePoint`, `routePoints`,
    `walkTo`, `stepMarker`, `lineGo`, `activateMarker`, map click handlers.
11. **Lock dialog** - `showLockDialog`, `openGateDialog`, `openLockedRoomDialog`, `openStairsDialog`.
12. **Room view** - `enterRoom`, path/pawn, grading (`checkBtn` handler), solution, answer menu.
13. **Victory** - `victoryNews`, `showConquest`; **routing** - `route`; then the `?test` panel
    and `?debug` hook (`window.__intapp`).

`style.css`: sections are marked by `/* ---- */` banner comments (grep `^/\* [A-Z]`); the
ground-floor map, the floor panel and the tablet (760-1199px) rules are near the end.
