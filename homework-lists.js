// The homework's two lists of exercises (generator names, see homework.js),
// plain data shared by the student page and the lecturer page.
// "full": the groups with the cubic floor. "sw": software engineering
// (rational functions level 1 only). "elec": electrical engineering, "full" and
// two more (17): parts with arctan, and a cubic denominator with a double root.
// The combos close every list.

export const LISTS = {
  full: [
    "linBoss", "subR1", "subA", "subC", "partsSquare", "partsLinTrig", "partsLnPow",
    "repExpanded", "pfExpanded", "pfDivide", "irrBoss", "cubLin3", "cubIrr", "comboA", "comboB",
  ],
  sw: [
    "basicBoss", "linBoss", "subR1", "subA", "subC", "partsSquare", "partsLinTrig", "partsLnPow",
    "repExpanded", "pfExpanded", "pfDivide", "irrBoss", "repDegree2", "comboA", "comboB",
  ],
  elec: [
    "linBoss", "subR1", "subA", "subC", "partsSquare", "partsLinTrig", "partsLnPow", "partsArctan",
    "repExpanded", "pfExpanded", "pfDivide", "irrBoss", "cubLin3", "cubIrr", "cubRep", "comboA", "comboB",
  ],
};

const ELEC = ["elecA", "elecB", "electrical"];
export const listFor = (group) => (group === "software" ? "sw" : ELEC.includes(group) ? "elec" : "full");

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
  partsArctan: "חלקים: עם arctan",
  repExpanded: "שורש כפול",
  pfExpanded: "שני שורשים",
  pfDivide: "שני שורשים + חילוק",
  irrBoss: "לא מתפרק + חילוק",
  repDegree2: "שורש כפול + חילוק",
  cubLin3: "מעוקב: שלושה גורמים",
  cubIrr: "מעוקב: גורם ריבועי",
  cubRep: "מעוקב: שורש כפול",
  comboA: "שילוב: הצבה ← שברים חלקיים",
  comboB: "שילוב: הצבה ← חלקים",
};

// Exercises not taught yet, per group (1-based numbers): the student page marks
// them "not taught yet - don't try yet" (nothing is locked; a solve is saved as usual).
// Edit after each lecture.
// Electrical: everything with rational functions, and 8 (x arctan x leaves x²/(1+x²)).
const ELEC_NOT_TAUGHT = [8, 9, 10, 11, 12, 13, 14, 15, 16];
export const NOT_TAUGHT = {
  software: [10, 11, 12, 14],
  elecA: ELEC_NOT_TAUGHT,
  elecB: ELEC_NOT_TAUGHT,
  electrical: ELEC_NOT_TAUGHT,
};
export const notTaught = (group, n) => (NOT_TAUGHT[group] || []).includes(n);
