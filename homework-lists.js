// The homework's two lists of exercises (generator names, see homework.js),
// plain data shared by the student page and the lecturer page.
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

export const listFor = (group) => (group === "software" ? "sw" : "full");

// For the lecturer only (the student page shows no topic, so as not to hint).
export const TOPICS = {
  basicBoss: "אינטגרלים מיידיים",
  linBoss: "f(ax+b)",
  subR1: "הצבה: בסיס",
  subA: "הצבה: שבר ב-t",
  subC: "הצבה: עם החלפה",
  partsSquare: "חלקים: x²eˣ",
  partsLinTrig: "חלקים: פולינום × טריגו",
  partsLnPow: "חלקים: עם ln",
  repExpanded: "שורש כפול",
  pfExpanded: "שני שורשים",
  pfDivide: "שני שורשים + חילוק",
  irrBoss: "לא מתפרק + חילוק",
  repDegree2: "שורש כפול + חילוק",
  cubLin3: "מעוקב: שלושה גורמים",
  cubIrr: "מעוקב: גורם ריבועי",
  comboA: "שילוב: הצבה ← שברים חלקיים",
  comboB: "שילוב: הצבה ← חלקים",
};

// Exercises not taught yet, per group (1-based numbers): the student page marks
// them "not taught yet - don't try yet" (nothing is locked; a solve is saved as usual).
// Edit after each lecture.
export const NOT_TAUGHT = {
  software: [9, 10, 11, 12, 13, 14, 15],
};
export const notTaught = (group, n) => (NOT_TAUGHT[group] || []).includes(n);
