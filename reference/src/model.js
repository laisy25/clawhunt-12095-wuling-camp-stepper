/**
 * Pure state model for the Wuling camp registration wizard.
 *
 * Everything in this file is side-effect free so it can be unit tested in
 * Node and reused by the browser.  The UI layer (app.js) owns DOM, drafts,
 * validation display and the SVG receipt.
 */

const NAME_RE = /^[\p{Script=Han}\p{Script=Latin}·.\-\s]{2,20}$/u;
const PHONE_RE = /^1[3-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const DRAFT_VERSION = 1;

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function compact(value) {
  return text(value).replace(/\s+/g, " ");
}

export function normalizeName(value) {
  return compact(value).toLocaleLowerCase();
}

export function isName(value) {
  return NAME_RE.test(compact(value));
}

export function isValidAge(value) {
  const raw = text(value);
  if (!/^\d{1,2}$/.test(raw)) return false;
  const age = Number(raw);
  return age >= 9 && age <= 16;
}

export function isValidPhone(value) {
  return PHONE_RE.test(text(value));
}

export function isValidEmail(value) {
  const raw = text(value);
  return raw.length <= 80 && EMAIL_RE.test(raw);
}

export function isValidSession(content, value) {
  return content.sessions.some((session) => session.id === value);
}

export function isValidRegistrationType(content, value) {
  return content.options.registrationTypes.some((type) => type.value === value);
}

export function isValidRelationship(content, value) {
  return content.options.relationships.includes(value);
}

export function isValidShirtSize(content, value) {
  return content.options.shirtSizes.includes(value);
}

export function isValidDiet(content, value) {
  return content.options.diets.includes(value);
}

export function parseTeamSize(content, value) {
  const raw = text(value);
  if (!/^\d$/.test(raw)) return null;
  const size = Number(raw);
  const [min, max] = content.limits.teamSize;
  return size >= min && size <= max ? size : null;
}

export function teamMemberCount(content, answers) {
  const size = parseTeamSize(content, answers.teamSize);
  return size === null ? 0 : size - 1;
}

export function isValidTeamName(content, value) {
  const [min, max] = content.limits.teamNameLength;
  const raw = compact(value);
  const length = [...raw].length;
  return length >= min && length <= max && !/[\u0000-\u001f\u007f]/.test(raw);
}

/**
 * Steps active for the current answers.  `when` on a step names the
 * registration type that enables it (only the team step uses it today).
 */
export function activeSteps(content, answers) {
  return content.steps
    .filter((step) => !step.when || answers.registrationType === step.when)
    .slice()
    .sort((a, b) => a.order - b.order);
}

/**
 * The furthest step that can be opened, expressed as an active step id.
 * If the stored id is currently inactive (e.g. the team step after switching
 * from group to individual), fall back to the last active step at or before
 * its original order.  This keeps the stepper consistent across branches.
 */
export function normalizeMaxReached(content, answers, maxReachedId) {
  const steps = activeSteps(content, answers);
  if (steps.length === 0) return null;
  const source = content.steps.find((step) => step.id === maxReachedId);
  const limit = source ? source.order : -Infinity;
  const candidates = steps.filter((step) => step.order <= limit);
  return (candidates[candidates.length - 1] ?? steps[0]).id;
}

export function stepIndex(content, answers, stepId) {
  return activeSteps(content, answers).findIndex((step) => step.id === stepId);
}

export function nextStepId(content, answers, currentId) {
  const steps = activeSteps(content, answers);
  const index = steps.findIndex((step) => step.id === currentId);
  if (index < 0) return steps[0]?.id ?? null;
  return steps[index + 1]?.id ?? null;
}

export function previousStepId(content, answers, currentId) {
  const steps = activeSteps(content, answers);
  const index = steps.findIndex((step) => step.id === currentId);
  if (index <= 0) return null;
  return steps[index - 1].id;
}

export function nextIncompleteStepId(content, answers) {
  const steps = activeSteps(content, answers);
  for (const step of steps) {
    const requirement = stepRequirement(content, step, answers);
    if (requirement.valid < requirement.total) return step.id;
  }
  return null;
}

/**
 * Per-step field results.  Every entry is { key, code }: code is null when
 * the field is valid, otherwise it is the validation message key used by the
 * UI.  `total` is therefore the number of required fields for this step
 * under the current answers (rental gear adds a shirt size, a team size
 * adds one name input per additional member).
 */
export function stepFieldResults(content, step, answers) {
  switch (step.id) {
    case "session":
      return [
        {
          key: "sessionId",
          code: isValidSession(content, answers.sessionId) ? null : "sessionId"
        },
        {
          key: "registrationType",
          code: isValidRegistrationType(content, answers.registrationType)
            ? null
            : "registrationType"
        }
      ];
    case "camper":
      return [
        {
          key: "camperName",
          code: isName(answers.camperName) ? null : "camperName"
        },
        {
          key: "camperAge",
          code: isValidAge(answers.camperAge) ? null : "camperAge"
        }
      ];
    case "guardian":
      return [
        {
          key: "guardianName",
          code: isName(answers.guardianName) ? null : "guardianName"
        },
        {
          key: "relationship",
          code: isValidRelationship(content, answers.relationship)
            ? null
            : "relationship"
        },
        {
          key: "guardianPhone",
          code: isValidPhone(answers.guardianPhone) ? null : "guardianPhone"
        },
        {
          key: "guardianEmail",
          code: isValidEmail(answers.guardianEmail) ? null : "guardianEmail"
        }
      ];
    case "health": {
      const rental = answers.rental === "yes" || answers.rental === "no";
      const results = [
        { key: "rental", code: rental ? null : "rental" },
        {
          key: "diet",
          code: isValidDiet(content, answers.diet) ? null : "diet"
        }
      ];
      if (answers.rental === "yes") {
        results.splice(1, 0, {
          key: "shirtSize",
          code: isValidShirtSize(content, answers.shirtSize) ? null : "shirtSize"
        });
      }
      return results;
    }
    case "team": {
      const size = parseTeamSize(content, answers.teamSize);
      const results = [
        {
          key: "teamName",
          code: isValidTeamName(content, answers.teamName) ? null : "teamName"
        },
        {
          key: "teamSize",
          code: size === null ? "teamSize" : null
        }
      ];
      if (size === null) return results;

      const names = Array.from(
        { length: size - 1 },
        (_, index) => text(answers.teamMembers?.[index])
      );
      const normalized = names.map((name) => normalizeName(name));
      const counts = new Map();
      for (const name of normalized) {
        if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
      }
      const camper = normalizeName(answers.camperName);
      names.forEach((name, index) => {
        const normalizedName = normalized[index];
        const validName = isName(name);
        let code = null;
        if (!validName) code = "memberName";
        else if (camper && normalizedName === camper) code = "memberSameAsCamper";
        else if ((counts.get(normalizedName) ?? 0) > 1) code = "memberDuplicate";
        results.push({ key: `teamMember${index}`, code });
      });
      return results;
    }
    case "confirm":
      return [
        {
          key: "confirmInfo",
          code: answers.confirmInfo === true ? null : "confirmInfo"
        },
        {
          key: "confirmRisk",
          code: answers.confirmRisk === true ? null : "confirmRisk"
        }
      ];
    default:
      throw new Error(`Unknown step: ${step.id}`);
  }
}

export function stepRequirement(content, step, answers) {
  const fields = stepFieldResults(content, step, answers);
  const valid = fields.filter((field) => field.code === null).length;
  return {
    total: fields.length,
    valid,
    ratio: fields.length === 0 ? 0 : valid / fields.length,
    complete: valid === fields.length,
    fields
  };
}

export function validateStep(content, step, answers) {
  const fields = stepFieldResults(content, step, answers);
  const errorFields = fields.filter((field) => field.code !== null);
  const errorMap = {};
  for (const field of errorFields) errorMap[field.key] = field.code;
  return {
    stepId: step.id,
    valid: errorFields.length === 0,
    errorCount: errorFields.length,
    errorMap,
    errors: errorFields,
    firstField: errorFields[0]?.key ?? null,
    total: fields.length,
    validFields: fields.length - errorFields.length
  };
}

export function validateAll(content, answers) {
  const steps = activeSteps(content, answers);
  const results = steps.map((step) => validateStep(content, step, answers));
  const invalid = results.find((result) => !result.valid);
  return {
    valid: !invalid,
    firstStepId: invalid?.stepId ?? null,
    firstField: invalid?.firstField ?? null,
    results
  };
}

/**
 * Weighted completion: each step contributes weight * (valid fields / total
 * fields), and the sum is divided by the weight of the currently active
 * steps.  Conditional steps and fields therefore renormalize automatically.
 * The single rounding point is Math.round() to a whole percentage.
 */
export function computeProgress(content, answers) {
  const steps = activeSteps(content, answers);
  let weightTotal = 0;
  let weighted = 0;
  let validFields = 0;
  let totalFields = 0;
  let completedSteps = 0;
  const detail = [];

  for (const step of steps) {
    const requirement = stepRequirement(content, step, answers);
    weightTotal += step.weight;
    weighted += step.weight * requirement.ratio;
    validFields += requirement.valid;
    totalFields += requirement.total;
    if (requirement.complete) completedSteps += 1;
    detail.push({
      stepId: step.id,
      weight: step.weight,
      valid: requirement.valid,
      total: requirement.total,
      complete: requirement.complete
    });
  }

  const raw = weightTotal === 0 ? 0 : (100 * weighted) / weightTotal;
  return {
    percent: Math.max(0, Math.min(100, Math.round(raw))),
    rawPercent: raw,
    weightTotal,
    weighted,
    validFields,
    totalFields,
    completedSteps,
    stepCount: steps.length,
    detail
  };
}

export function maskPhone(value) {
  const phone = text(value);
  if (phone.length < 7) return phone;
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

export function createEmptyAnswers() {
  return {
    sessionId: "",
    registrationType: "",
    camperName: "",
    camperAge: "",
    guardianName: "",
    relationship: "",
    guardianPhone: "",
    guardianEmail: "",
    rental: "",
    shirtSize: "",
    diet: "",
    healthNote: "",
    teamName: "",
    teamSize: "",
    teamMembers: [],
    confirmInfo: false,
    confirmRisk: false
  };
}

export function normalizeDraft(content, value) {
  const empty = createEmptyAnswers();
  if (!value || typeof value !== "object" || value.version !== DRAFT_VERSION) {
    return null;
  }
  const answers = { ...empty, ...(value.answers ?? {}) };
  const steps = activeSteps(content, answers);
  const ids = new Set(steps.map((step) => step.id));

  let maxReachedId = normalizeMaxReached(content, answers, value.maxReachedId);
  let currentStepId = ids.has(value.currentStepId) ? value.currentStepId : maxReachedId;
  if (!ids.has(currentStepId)) currentStepId = maxReachedId;

  const maxIndex = stepIndex(content, answers, maxReachedId);
  if (stepIndex(content, answers, currentStepId) > maxIndex) currentStepId = maxReachedId;

  return {
    version: DRAFT_VERSION,
    answers: sanitizeAnswers(content, answers),
    currentStepId,
    maxReachedId,
    savedAt: typeof value.savedAt === "string" ? value.savedAt : ""
  };
}

export function sanitizeAnswers(content, answers) {
  const empty = createEmptyAnswers();
  const result = { ...empty };

  for (const key of Object.keys(empty)) {
    if (typeof empty[key] === "string") result[key] = text(answers[key]);
  }
  if (!isValidSession(content, result.sessionId)) result.sessionId = "";
  if (!isValidRegistrationType(content, result.registrationType)) {
    result.registrationType = "";
  }
  if (!isValidRelationship(content, result.relationship)) result.relationship = "";
  if (!isValidShirtSize(content, result.shirtSize)) result.shirtSize = "";
  if (!isValidDiet(content, result.diet)) result.diet = "";
  if (result.rental !== "yes" && result.rental !== "no") result.rental = "";
  const size = parseTeamSize(content, result.teamSize);
  if (size === null) result.teamSize = "";
  result.healthNote = result.healthNote.slice(0, content.limits.healthNoteMax);
  result.confirmInfo = answers.confirmInfo === true;
  result.confirmRisk = answers.confirmRisk === true;
  result.teamMembers = Array.isArray(answers.teamMembers)
    ? answers.teamMembers.map((name) => text(name)).slice(0, 4)
    : [];
  while (size !== null && result.teamMembers.length < size - 1) {
    result.teamMembers.push("");
  }
  if (size !== null) result.teamMembers = result.teamMembers.slice(0, size - 1);
  return result;
}

export function parseHash(hash) {
  const match = /^#([a-z]+)$/.exec(hash ?? "");
  return match ? match[1] : null;
}
