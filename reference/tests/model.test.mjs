import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";

import {
  DRAFT_VERSION,
  activeSteps,
  computeProgress,
  createEmptyAnswers,
  isName,
  isValidAge,
  isValidEmail,
  isValidPhone,
  isValidSession,
  isValidTeamName,
  maskPhone,
  nextIncompleteStepId,
  nextStepId,
  normalizeDraft,
  normalizeMaxReached,
  parseTeamSize,
  previousStepId,
  stepRequirement,
  validateAll,
  validateStep
} from "../src/model.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const content = JSON.parse(
  readFileSync(path.resolve(here, "../data/content.json"), "utf8")
);
const inputContent = JSON.parse(
  readFileSync(path.resolve(here, "../../inputs/content.json"), "utf8")
);
const expectedProgress = JSON.parse(
  readFileSync(path.resolve(here, "../../inputs/expected-progress.json"), "utf8")
);

const step = (id) => content.steps.find((item) => item.id === id);

function answers(overrides = {}) {
  return {
    ...createEmptyAnswers(),
    sessionId: "A",
    registrationType: "individual",
    camperName: "林小满",
    camperAge: "11",
    guardianName: "林岚",
    relationship: "母亲",
    guardianPhone: "13800138000",
    guardianEmail: "lin@example.com",
    rental: "no",
    diet: "无特殊要求",
    healthNote: "",
    confirmInfo: true,
    confirmRisk: true,
    ...overrides
  };
}

function groupAnswers(overrides = {}) {
  return answers({
    registrationType: "group",
    teamName: "松针小队",
    teamSize: "3",
    teamMembers: ["陈一", "周舟"],
    ...overrides
  });
}

test("content copy in reference/ matches inputs/", () => {
  assert.deepEqual(content, inputContent);
});

test("published expected-progress.json matches the model", () => {
  for (const scenario of expectedProgress.scenarios) {
    const progress = computeProgress(content, {
      ...createEmptyAnswers(),
      ...scenario.answers
    });
    assert.equal(progress.percent, scenario.percent, `${scenario.id} percent`);
    assert.equal(progress.validFields, scenario.validFields, `${scenario.id} validFields`);
    assert.equal(progress.totalFields, scenario.totalFields, `${scenario.id} totalFields`);
    assert.equal(progress.stepCount, scenario.activeSteps, `${scenario.id} activeSteps`);
    assert.equal(progress.weightTotal, scenario.weightTotal, `${scenario.id} weightTotal`);
  }
  assert.equal(
    expectedProgress.weightTotal.individual,
    computeProgress(content, createEmptyAnswers()).weightTotal
  );
  assert.equal(
    expectedProgress.weightTotal.group,
    computeProgress(content, { ...createEmptyAnswers(), registrationType: "group" })
      .weightTotal
  );
});

test("step weights: individual 86, group 100", () => {
  assert.equal(computeProgress(content, createEmptyAnswers()).weightTotal, 86);
  assert.equal(
    computeProgress(content, {
      ...createEmptyAnswers(),
      registrationType: "group"
    }).weightTotal,
    100
  );
});

test("active steps branch on registration type", () => {
  assert.deepEqual(
    activeSteps(content, createEmptyAnswers()).map((item) => item.id),
    ["session", "camper", "guardian", "health", "confirm"]
  );
  assert.deepEqual(
    activeSteps(content, { ...createEmptyAnswers(), registrationType: "group" })
      .map((item) => item.id),
    ["session", "camper", "guardian", "health", "team", "confirm"]
  );
});

test("initial progress is 0% with 12 required fields (individual)", () => {
  const progress = computeProgress(content, createEmptyAnswers());
  assert.equal(progress.percent, 0);
  assert.equal(progress.validFields, 0);
  assert.equal(progress.totalFields, 12);
  assert.equal(progress.stepCount, 5);
  assert.equal(progress.completedSteps, 0);
});

test("individual percentage timeline matches the published table", () => {
  const cases = [
    [{ sessionId: "A" }, 10],
    [{ sessionId: "A", registrationType: "individual" }, 21],
    [
      {
        sessionId: "A",
        registrationType: "individual",
        camperName: "林小满"
      },
      33
    ],
    [
      {
        sessionId: "A",
        registrationType: "individual",
        camperName: "林小满",
        camperAge: "11",
        guardianName: "林岚",
        relationship: "母亲",
        guardianPhone: "13800138000"
      },
      63
    ],
    [
      {
        sessionId: "A",
        registrationType: "individual",
        camperName: "林小满",
        camperAge: "11",
        guardianName: "林岚",
        relationship: "母亲",
        guardianPhone: "13800138000",
        guardianEmail: "lin@example.com"
      },
      70
    ],
    [
      {
        sessionId: "A",
        registrationType: "individual",
        camperName: "林小满",
        camperAge: "11",
        guardianName: "林岚",
        relationship: "母亲",
        guardianPhone: "13800138000",
        guardianEmail: "lin@example.com",
        rental: "no",
        diet: "无特殊要求"
      },
      86
    ],
    [
      {
        sessionId: "A",
        registrationType: "individual",
        camperName: "林小满",
        camperAge: "11",
        guardianName: "林岚",
        relationship: "母亲",
        guardianPhone: "13800138000",
        guardianEmail: "lin@example.com",
        rental: "no",
        diet: "无特殊要求",
        confirmInfo: true
      },
      93
    ],
    [{ ...answers() }, 100]
  ];
  for (const [override, expected] of cases) {
    assert.equal(
      computeProgress(content, { ...createEmptyAnswers(), ...override }).percent,
      expected,
      JSON.stringify(override)
    );
  }
});

test("answer() is a fully valid individual submission", () => {
  assert.equal(validateAll(content, answers()).valid, true);
  assert.equal(computeProgress(content, answers()).percent, 100);
});

test("group percentage timeline matches the published table", () => {
  assert.equal(
    computeProgress(content, { ...createEmptyAnswers(), registrationType: "group" })
      .percent,
    9
  );
  assert.equal(
    computeProgress(content, {
      ...createEmptyAnswers(),
      registrationType: "group",
      sessionId: "A"
    }).percent,
    18
  );
  assert.equal(
    computeProgress(content, {
      ...createEmptyAnswers(),
      registrationType: "group",
      sessionId: "A",
      camperName: "林小满",
      camperAge: "11"
    }).percent,
    38
  );
  assert.equal(
    computeProgress(content, {
      ...createEmptyAnswers(),
      registrationType: "group",
      sessionId: "A",
      camperName: "林小满",
      camperAge: "11",
      guardianName: "林岚",
      relationship: "母亲",
      guardianPhone: "13800138000",
      guardianEmail: "lin@example.com"
    }).percent,
    60
  );
  assert.equal(
    computeProgress(content, {
      ...createEmptyAnswers(),
      registrationType: "group",
      sessionId: "A",
      camperName: "林小满",
      camperAge: "11",
      guardianName: "林岚",
      relationship: "母亲",
      guardianPhone: "13800138000",
      guardianEmail: "lin@example.com",
      rental: "no",
      diet: "无特殊要求"
    }).percent,
    74
  );
  assert.equal(computeProgress(content, groupAnswers({ confirmInfo: false, confirmRisk: false })).percent, 88);
  assert.equal(computeProgress(content, groupAnswers({ confirmRisk: false })).percent, 94);
  assert.equal(computeProgress(content, groupAnswers()).percent, 100);
  assert.equal(validateAll(content, groupAnswers()).valid, true);
});

test("conditional health field changes denominator and does not count until valid", () => {
  const base = answers({
    rental: "yes",
    shirtSize: "",
    diet: "素食",
    confirmInfo: false,
    confirmRisk: false
  });
  const partial = computeProgress(content, base);
  assert.equal(partial.percent, 81);
  assert.equal(stepRequirement(content, step("health"), base).total, 3);
  assert.equal(stepRequirement(content, step("health"), base).valid, 2);
  assert.equal(
    computeProgress(content, { ...base, shirtSize: "M" }).percent,
    86
  );
});

test("team member fields scale with team size and duplicate/same-name rules hold", () => {
  const complete = answers({
    registrationType: "group",
    teamName: "松针小队",
    teamSize: "3",
    teamMembers: ["陈一", ""],
    confirmInfo: false,
    confirmRisk: false
  });
  assert.equal(stepRequirement(content, step("team"), complete).total, 4);
  assert.equal(stepRequirement(content, step("team"), complete).valid, 3);
  assert.equal(computeProgress(content, complete).percent, 85);

  const duplicate = { ...complete, teamMembers: ["陈一", "陈一"] };
  const duplicateStep = validateStep(content, step("team"), duplicate);
  assert.equal(duplicateStep.errorMap.teamMember0, "memberDuplicate");
  assert.equal(duplicateStep.errorMap.teamMember1, "memberDuplicate");
  assert.equal(computeProgress(content, duplicate).percent, 81);

  const sameAsCamper = {
    ...complete,
    teamMembers: ["林小满", "周舟"]
  };
  const sameStep = validateStep(content, step("team"), sameAsCamper);
  assert.equal(sameStep.errorMap.teamMember0, "memberSameAsCamper");
  assert.equal(sameStep.valid, false);

  const size5 = {
    ...answers({ registrationType: "group", confirmInfo: false, confirmRisk: false }),
    teamName: "松针小队",
    teamSize: "5",
    teamMembers: ["陈一", "周舟", "何田", "方原"]
  };
  assert.equal(stepRequirement(content, step("team"), size5).total, 6);
  assert.equal(stepRequirement(content, step("team"), size5).valid, 6);
  assert.equal(computeProgress(content, size5).percent, 88);
});

test("invalid values never increase progress", () => {
  const valid = answers({
    confirmInfo: false,
    confirmRisk: false,
    rental: "no",
    diet: "无特殊要求"
  });
  assert.equal(computeProgress(content, valid).percent, 86);

  const badPhone = {
    ...valid,
    guardianPhone: "12345",
    guardianEmail: "lin@example.com"
  };
  assert.equal(computeProgress(content, badPhone).percent, 80);

  const noPhone = { ...valid, guardianPhone: "" };
  assert.equal(computeProgress(content, noPhone).percent, 80);

  const badAge = {
    ...createEmptyAnswers(),
    sessionId: "A",
    registrationType: "individual",
    camperName: "林小满",
    camperAge: "7"
  };
  assert.equal(computeProgress(content, badAge).percent, 33);

  const badEmail = { ...valid, guardianEmail: "lin@example" };
  assert.equal(computeProgress(content, badEmail).percent, 80);
});

test("golden rounding cases", () => {
  const teamHalf = answers({
    registrationType: "group",
    teamName: "松针小队",
    teamSize: "3",
    teamMembers: ["陈一", ""],
    confirmInfo: false,
    confirmRisk: false
  });
  // 74 + 14 * 3/4 = 84.5 -> 85
  assert.equal(computeProgress(content, teamHalf).percent, 85);
});

test("field validators", () => {
  assert.equal(isName("林小满"), true);
  assert.equal(isName("Léa"), true);
  assert.equal(isName("林"), false);
  assert.equal(isName("林小满1"), false);
  assert.equal(isName("林 小满"), true);
  assert.equal(isName("A".repeat(21)), false);

  assert.equal(isValidAge("9"), true);
  assert.equal(isValidAge("16"), true);
  assert.equal(isValidAge("8"), false);
  assert.equal(isValidAge("17"), false);
  assert.equal(isValidAge("9.5"), false);
  assert.equal(isValidAge(""), false);

  assert.equal(isValidPhone("13800138000"), true);
  assert.equal(isValidPhone("12800138000"), false);
  assert.equal(isValidPhone("1380013800"), false);
  assert.equal(isValidPhone("138001380000"), false);

  assert.equal(isValidEmail("a@b.co"), true);
  assert.equal(isValidEmail("a@b"), false);
  assert.equal(isValidEmail("a b@c.co"), false);
  assert.equal(isValidEmail(""), false);

  assert.equal(isValidSession(content, "A"), true);
  assert.equal(isValidSession(content, "D"), false);
  assert.equal(parseTeamSize(content, "2"), 2);
  assert.equal(parseTeamSize(content, "5"), 5);
  assert.equal(parseTeamSize(content, "6"), null);
  assert.equal(parseTeamSize(content, ""), null);
  assert.equal(isValidTeamName(content, "松针小队"), true);
  assert.equal(isValidTeamName(content, "队"), false);
});

test("validation reports field codes and firstField", () => {
  const empty = createEmptyAnswers();
  const result = validateStep(content, step("session"), empty);
  assert.equal(result.valid, false);
  assert.equal(result.errorMap.sessionId, "sessionId");
  assert.equal(result.errorMap.registrationType, "registrationType");
  assert.equal(result.firstField, "sessionId");
  assert.equal(result.errorCount, 2);

  const guardian = validateStep(content, step("guardian"), {
    ...createEmptyAnswers(),
    guardianName: "林岚",
    relationship: "母亲",
    guardianPhone: "123",
    guardianEmail: "lin@example"
  });
  assert.equal(guardian.errorMap.guardianPhone, "guardianPhone");
  assert.equal(guardian.errorMap.guardianEmail, "guardianEmail");
  assert.equal(guardian.validFields, 2);

  const team = validateStep(content, step("team"), {
    ...createEmptyAnswers(),
    registrationType: "group",
    teamName: "松针小队",
    teamSize: "3",
    teamMembers: ["", "周舟"]
  });
  assert.equal(team.errorMap.teamMember0, "memberName");
  assert.equal(team.errorMap.teamMember1, undefined);
});

test("validateAll finds the first invalid active step", () => {
  const partial = answers({ guardianPhone: "", confirmInfo: false });
  const result = validateAll(content, partial);
  assert.equal(result.valid, false);
  assert.equal(result.firstStepId, "guardian");
  assert.equal(result.firstField, "guardianPhone");
});

test("next / previous / nextIncomplete navigation", () => {
  const individual = { ...createEmptyAnswers(), registrationType: "individual" };
  assert.equal(nextStepId(content, individual, "session"), "camper");
  assert.equal(nextStepId(content, individual, "confirm"), null);
  assert.equal(previousStepId(content, individual, "session"), null);
  assert.equal(previousStepId(content, individual, "guardian"), "camper");
  assert.equal(nextIncompleteStepId(content, individual), "session");

  const group = { ...createEmptyAnswers(), registrationType: "group" };
  assert.equal(nextStepId(content, group, "health"), "team");
  assert.equal(nextStepId(content, group, "team"), "confirm");
});

test("max-reached id follows the active branch", () => {
  const group = { ...createEmptyAnswers(), registrationType: "group" };
  assert.equal(normalizeMaxReached(content, group, "team"), "team");
  const individual = { ...createEmptyAnswers(), registrationType: "individual" };
  assert.equal(normalizeMaxReached(content, individual, "team"), "health");
  assert.equal(normalizeMaxReached(content, individual, "confirm"), "confirm");
  assert.equal(normalizeMaxReached(content, individual, "missing"), "session");
});

test("draft normalization rejects wrong versions and repairs branch state", () => {
  assert.equal(normalizeDraft(content, null), null);
  assert.equal(normalizeDraft(content, { version: 99 }), null);

  const draft = normalizeDraft(content, {
    version: DRAFT_VERSION,
    answers: {
      ...createEmptyAnswers(),
      sessionId: "A",
      registrationType: "group",
      teamName: "松针小队",
      teamSize: "3",
      teamMembers: ["陈一", "周舟"],
      guardianPhone: "13800138000"
    },
    currentStepId: "team",
    maxReachedId: "team",
    savedAt: "2026-12-30T07:00:00.000Z"
  });
  assert.equal(draft.currentStepId, "team");
  assert.equal(draft.maxReachedId, "team");
  assert.equal(draft.answers.teamMembers.length, 2);

  const switched = normalizeDraft(content, {
    version: DRAFT_VERSION,
    answers: {
      ...createEmptyAnswers(),
      sessionId: "A",
      registrationType: "individual"
    },
    currentStepId: "team",
    maxReachedId: "team",
    savedAt: "2026-12-30T07:00:00.000Z"
  });
  assert.equal(switched.currentStepId, "health");
  assert.equal(switched.maxReachedId, "health");

  const old = normalizeDraft(content, {
    version: DRAFT_VERSION,
    answers: { ...createEmptyAnswers(), registrationType: "group" },
    currentStepId: "session",
    maxReachedId: "confirm"
  });
  assert.equal(old.maxReachedId, "confirm");
});

test("sanitize limits values on restore", () => {
  const draft = normalizeDraft(content, {
    version: DRAFT_VERSION,
    answers: {
      ...createEmptyAnswers(),
      sessionId: "Z",
      registrationType: "family",
      camperAge: "11",
      guardianPhone: "  13800138000  ",
      healthNote: "x".repeat(250),
      teamSize: "9",
      teamMembers: ["a", "b", "c", "d", "e", "f"]
    },
    currentStepId: "session",
    maxReachedId: "session",
    savedAt: ""
  });
  assert.equal(draft.answers.sessionId, "");
  assert.equal(draft.answers.registrationType, "");
  assert.equal(draft.answers.guardianPhone, "13800138000");
  assert.equal(draft.answers.healthNote.length, 200);
  assert.equal(draft.answers.teamSize, "");
});

test("maskPhone keeps first three and last four digits", () => {
  assert.equal(maskPhone("13800138000"), "138****8000");
  assert.equal(maskPhone("12345"), "12345");
});
