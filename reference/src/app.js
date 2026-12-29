/**
 * Wuling camp registration — browser controller.
 *
 * No framework, no runtime dependencies.  The page is a five/six step
 * registration wizard whose weighted progress, conditional fields and
 * validation rules live in model.js.  This file owns only DOM, drafts,
 * history, focus and the SVG receipt.
 */
import {
  DRAFT_VERSION,
  activeSteps,
  computeProgress,
  createEmptyAnswers,
  nextIncompleteStepId,
  nextStepId,
  normalizeDraft,
  normalizeMaxReached,
  parseHash,
  parseTeamSize,
  previousStepId,
  stepIndex,
  stepRequirement,
  teamMemberCount,
  validateAll,
  validateStep
} from "./model.js";
import {
  buildReceiptSvg,
  escapeXml,
  receiptFileName
} from "./receipt.js";

const STORAGE_KEY = "wuling-camp-draft-v1";
const RING_CIRCUMFERENCE = 339.292;

const ERROR_MESSAGES = {
  sessionId: "请选择一个营期。",
  registrationType: "请选择报名方式。",
  camperName: "请填写 2–20 个字符的营员姓名（中文、字母、空格或间隔号）。",
  camperAge: "年龄须为 9–16 的整数。",
  guardianName: "请填写 2–20 个字符的监护人姓名。",
  relationship: "请选择与营员的关系。",
  guardianPhone: "请输入以 1 开头的 11 位手机号。",
  guardianEmail: "请输入有效的邮箱地址。",
  rental: "请选择是否租借露营装备。",
  shirtSize: "租借装备时请选择上衣尺码。",
  diet: "请选择饮食偏好。",
  teamName: "请填写 2–20 个字符的队伍名称。",
  teamSize: "请选择 2–5 人的队伍总人数。",
  memberName: "请填写 2–20 个字符的成员姓名。",
  memberDuplicate: "成员姓名不能重复。",
  memberSameAsCamper: "其他成员不能与当前营员同名。",
  confirmInfo: "请确认报名信息无误。",
  confirmRisk: "请确认你了解本页为本地演示。"
};

const CHECK_ICON = `<svg viewBox="0 0 20 20" aria-hidden="true"><path class="check-path" d="M4.2 10.4 8 14.2 15.8 6.2"/></svg>`;
const DOWNLOAD_ICON = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3.5v9m0 0 3.4-3.4M10 12.5 6.6 9.1M4.2 15.8h11.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

let content = null;
let els = null;
let saveTimer = null;
let resetTimer = null;
let resetArmed = false;
let ringRaf = 0;
let displayPercent = 0;
let announceTimer = 0;

const state = {
  answers: createEmptyAnswers(),
  currentStepId: "session",
  maxReachedId: "session",
  submitted: false,
  confirmationCode: "",
  showErrors: false
};

const esc = escapeXml;
const $ = (selector, root = document) => root.querySelector(selector);

function pad(value) {
  return String(value).padStart(2, "0");
}

function currentSteps() {
  return activeSteps(content, state.answers);
}

function currentStep() {
  return currentSteps().find((step) => step.id === state.currentStepId) ?? null;
}

function formatTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function cacheElements() {
  els = {
    saveStatus: $(".save-chip"),
    saveText: $("#saveText"),
    heroFacts: $("#heroFacts"),
    seasonLabel: $("#seasonLabel"),
    orgLabel: $("#orgLabel"),
    heroLede: $("#heroLede"),
    ring: $("#ring"),
    ringPercent: $("#ringPercent"),
    ringValue: $("#ringValue"),
    progressMeta: $("#progressMeta"),
    doneSteps: $("#doneSteps"),
    stepTotal: $("#stepTotal"),
    nextStepName: $("#nextStepName"),
    clearDraftBtn: $("#clearDraftBtn"),
    stepper: $("#stepper"),
    form: $("#wizardForm"),
    stepMount: $("#stepMount"),
    errorSummary: $("#errorSummary"),
    actions: $("#actions"),
    backBtn: $("#backBtn"),
    nextBtn: $("#nextBtn"),
    nextLabel: $("#nextLabel"),
    stepCounter: $("#stepCounter"),
    wizardTitle: $(".wizard-title"),
    liveStatus: $("#liveStatus")
  };
}

async function loadContent() {
  const response = await fetch("./data/content.json", { cache: "no-store" });
  if (!response.ok) throw new Error(`content.json ${response.status}`);
  return response.json();
}

function applyContent() {
  els.seasonLabel.textContent = content.event.season;
  els.orgLabel.textContent = content.event.org;
  els.heroLede.textContent = content.event.lede;
  els.heroFacts.innerHTML = content.event.facts
    .map((fact) => `<li>${esc(fact)}</li>`)
    .join("");
  document.title = `${content.event.title} — ${content.event.org}`;
}

function resetState() {
  state.answers = createEmptyAnswers();
  state.currentStepId = "session";
  state.maxReachedId = "session";
  state.submitted = false;
  state.confirmationCode = "";
  state.showErrors = false;
}

function renderFatal(message) {
  if (els?.stepper) els.stepper.innerHTML = "";
  if (els?.stepMount) {
    els.stepMount.innerHTML = `<div class="fatal"><h2>无法加载题目数据</h2><p>${esc(
      message
    )}</p><p>请从 reference/ 目录启动本地静态服务器后访问：<code>npm start</code> 或 <code>python -m http.server 4173 -d .</code>。</p></div>`;
  }
  if (els?.actions) els.actions.hidden = true;
  if (els?.errorSummary) els.errorSummary.hidden = true;
  document.title = "无法加载 — 雾岭自然教育";
}

/* ------------------------------------------------------------------ */
/* draft persistence                                                   */
/* ------------------------------------------------------------------ */

function readDraft() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return normalizeDraft(content, JSON.parse(raw));
  } catch {
    return null;
  }
}

function saveNow() {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (state.submitted) return;
  const savedAt = new Date().toISOString();
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: DRAFT_VERSION,
        answers: state.answers,
        currentStepId: state.currentStepId,
        maxReachedId: state.maxReachedId,
        savedAt
      })
    );
    setSaveStatus(`已保存 ${formatTime(savedAt)}`, "saved");
  } catch {
    setSaveStatus("无法保存到本机浏览器", "error");
  }
}

function scheduleSave() {
  if (state.submitted) return;
  setSaveStatus("保存中…", "saving");
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 300);
}

function clearDraftStorage() {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage may be unavailable; the in-memory reset still works */
  }
}

function setSaveStatus(text, modifier = "") {
  els.saveText.textContent = text;
  els.saveStatus.classList.remove("is-saving", "is-saved", "is-error");
  if (modifier) els.saveStatus.classList.add(`is-${modifier}`);
}

/* ------------------------------------------------------------------ */
/* progress ring                                                       */
/* ------------------------------------------------------------------ */

function paintPercent(value) {
  els.ringPercent.textContent = String(value);
  els.ringValue.style.strokeDashoffset = String(
    RING_CIRCUMFERENCE * (1 - value / 100)
  );
}

function setPercent(target, animate = true) {
  els.ring.setAttribute("aria-valuenow", String(target));
  els.ring.setAttribute("aria-valuetext", `加权完成度 ${target}%`);
  if (ringRaf) cancelAnimationFrame(ringRaf);

  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  if (!animate || reduceMotion || displayPercent === target) {
    displayPercent = target;
    paintPercent(target);
    return;
  }

  const from = displayPercent;
  const start = performance.now();
  const duration = 340;
  const tick = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const value = Math.round(from + (target - from) * eased);
    displayPercent = value;
    paintPercent(value);
    if (t < 1) {
      ringRaf = requestAnimationFrame(tick);
    } else {
      displayPercent = target;
      paintPercent(target);
      ringRaf = 0;
    }
  };
  ringRaf = requestAnimationFrame(tick);
}

function updateChrome({ animate = true } = {}) {
  const steps = currentSteps();
  const progress = computeProgress(content, state.answers);
  const index = stepIndex(content, state.answers, state.currentStepId);

  setPercent(progress.percent, animate);
  els.progressMeta.textContent = `已填 ${progress.validFields} / ${progress.totalFields} 个必填项`;
  els.doneSteps.textContent = String(progress.completedSteps);
  els.stepTotal.textContent = String(progress.stepCount);

  let nextName = "全部完成";
  if (!state.submitted) {
    const nextId = nextIncompleteStepId(content, state.answers);
    nextName = nextId
      ? steps.find((step) => step.id === nextId)?.title ?? "—"
      : "提交报名";
  }
  els.nextStepName.textContent = nextName;

  if (state.submitted) {
    els.stepCounter.textContent = "全部完成";
  } else if (index >= 0) {
    els.stepCounter.textContent = `第 ${index + 1} / ${progress.stepCount} 步`;
  }

  const kicker = document.getElementById("stepKicker");
  if (kicker && !state.submitted && index >= 0) {
    kicker.textContent = `STEP ${pad(index + 1)} / ${pad(progress.stepCount)}`;
  }
}

function announce(message) {
  if (announceTimer) clearTimeout(announceTimer);
  els.liveStatus.textContent = "";
  announceTimer = setTimeout(() => {
    els.liveStatus.textContent = message;
  }, 40);
}

/* ------------------------------------------------------------------ */
/* stepper                                                             */
/* ------------------------------------------------------------------ */

function renderStepper() {
  const steps = currentSteps();
  const maxIndex = stepIndex(content, state.answers, state.maxReachedId);
  const current = currentStep();
  const validation =
    state.showErrors && !state.submitted && current
      ? validateStep(content, current, state.answers)
      : null;

  els.stepper.innerHTML = steps
    .map((step, index) => {
      const requirement = stepRequirement(content, step, state.answers);
      const isCurrent = !state.submitted && step.id === state.currentStepId;
      const isComplete = requirement.complete;
      const isError = Boolean(isCurrent && validation && !validation.valid);
      const reachable = index <= maxIndex;
      const previous = steps[index - 1];
      const segFilled =
        index > 0 &&
        previous &&
        stepRequirement(content, previous, state.answers).complete;
      const stateName = isError
        ? "error"
        : isCurrent
          ? "current"
          : isComplete
            ? "complete"
            : "upcoming";
      const stateText = isError
        ? "有错误"
        : isComplete
          ? "已完成"
          : isCurrent
            ? "当前步骤"
            : "未开始";
      const nodeContent = isError
        ? `<span class="node-glyph" aria-hidden="true">!</span>`
        : isComplete
          ? CHECK_ICON
          : String(index + 1);
      const classes = [
        "step-btn",
        `is-${stateName}`,
        isComplete ? "is-complete" : "",
        isCurrent ? "is-current" : "",
        isError ? "is-error" : ""
      ]
        .filter(Boolean)
        .join(" ");

      return `<li class="${segFilled ? "seg-filled" : ""}"><button type="button" class="${classes}" data-step-id="${step.id}" data-state="${stateName}" data-complete="${isComplete}" ${
        state.submitted || !reachable ? "disabled" : ""
      } ${
        isCurrent ? 'aria-current="step"' : ""
      } aria-label="第 ${index + 1} 步，${esc(step.title)}，${stateText}"><span class="node">${nodeContent}</span><span class="step-label">${esc(
        step.short
      )}</span></button></li>`;
    })
    .join("");
}

function handleStepperClick(event) {
  const button = event.target.closest("button[data-step-id]");
  if (!button || button.disabled || state.submitted) return;
  const stepId = button.dataset.stepId;
  if (stepId === state.currentStepId) return;
  tryGoToStep(stepId);
}

function handleStepperKeydown(event) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  const buttons = Array.from(
    els.stepper.querySelectorAll("button:not(:disabled)")
  );
  const index = buttons.indexOf(document.activeElement);
  if (index < 0) return;
  event.preventDefault();
  let target = index;
  if (event.key === "ArrowRight") target = Math.min(index + 1, buttons.length - 1);
  if (event.key === "ArrowLeft") target = Math.max(index - 1, 0);
  if (event.key === "Home") target = 0;
  if (event.key === "End") target = buttons.length - 1;
  buttons[target]?.focus();
}

/* ------------------------------------------------------------------ */
/* step markup                                                         */
/* ------------------------------------------------------------------ */

function errorMarkup(key, validation) {
  const code = validation?.errorMap?.[key];
  if (!code) return "";
  return `<p class="field-error" id="err-${key}" data-error-for="${key}">${esc(
    ERROR_MESSAGES[code] ?? "请检查这一项。"
  )}</p>`;
}

function a11y(key, validation, hintId = "") {
  const invalid = Boolean(validation?.errorMap?.[key]);
  const described = [hintId, invalid ? `err-${key}` : ""]
    .filter(Boolean)
    .join(" ");
  return [
    `aria-invalid="${invalid ? "true" : "false"}"`,
    described ? `aria-describedby="${described}"` : "",
    invalid ? `aria-errormessage="err-${key}"` : ""
  ]
    .filter(Boolean)
    .join(" ");
}

function fieldClass(key, validation) {
  return `field${validation?.errorMap?.[key] ? " has-error" : ""}`;
}

function requiredMark() {
  return `<span class="req" aria-hidden="true">*</span><span class="sr-only">（必填）</span>`;
}

function selectOptions(values, selected) {
  return values
    .map(
      (value) =>
        `<option value="${esc(value)}" ${value === selected ? "selected" : ""}>${esc(
          value
        )}</option>`
    )
    .join("");
}

function stepHead(step, index, total) {
  return `<header class="step-head">
    <p class="step-kicker" id="stepKicker">STEP ${pad(index + 1)} / ${pad(total)}</p>
    <h2 class="step-title" id="stepTitle" tabindex="-1">${esc(step.title)}</h2>
    <p class="step-hint">${esc(step.hint)}</p>
  </header>`;
}

function sessionStep(step, validation, index, total) {
  const answers = state.answers;
  const sessions = content.sessions
    .map(
      (session) => `<label class="choice">
        <input class="choice-input" type="radio" name="sessionId" value="${esc(
          session.id
        )}" ${answers.sessionId === session.id ? "checked" : ""} required ${a11y(
          "sessionId",
          validation,
          "hint-sessionId"
        )}>
        <span class="choice-card">
          <span class="choice-head">
            <span class="choice-title"><span class="session-code" aria-hidden="true">${esc(
              session.id
            )}</span>${esc(session.name)}</span>
            <span class="choice-check" aria-hidden="true">${CHECK_ICON}</span>
          </span>
          <span class="choice-dates">${esc(session.dates)}</span>
          <span class="choice-meta">${esc(session.venue)} · ${esc(session.ages)}</span>
          <span class="choice-foot">余 ${Number(session.spots)} 席</span>
        </span>
      </label>`
    )
    .join("");

  const registrationTypes = content.options.registrationTypes
    .map(
      (type) => `<label class="choice">
        <input class="choice-input" type="radio" name="registrationType" value="${esc(
          type.value
        )}" ${
          answers.registrationType === type.value ? "checked" : ""
        } required ${a11y("registrationType", validation, "hint-registrationType")}>
        <span class="choice-card choice-card-simple">
          <span class="choice-head">
            <span class="choice-title">${esc(type.label)}</span>
            <span class="choice-check" aria-hidden="true">${CHECK_ICON}</span>
          </span>
          <span class="choice-hint">${esc(type.hint)}</span>
        </span>
      </label>`
    )
    .join("");

  return `${stepHead(step, index, total)}
  <fieldset class="${fieldClass("sessionId", validation)}" data-field="sessionId">
    <legend>营期 ${requiredMark()}</legend>
    <span class="sr-only" id="hint-sessionId">三个营期的日期、年龄与地点不同，请选择其一。</span>
    <div class="session-grid">${sessions}</div>
    ${errorMarkup("sessionId", validation)}
  </fieldset>
  <fieldset class="${fieldClass("registrationType", validation)}" data-field="registrationType">
    <legend>报名方式 ${requiredMark()}</legend>
    <span class="sr-only" id="hint-registrationType">集体报名会新增队伍成员一步，并重新归一化步骤权重。</span>
    <div class="choice-grid choice-grid-2">${registrationTypes}</div>
    ${errorMarkup("registrationType", validation)}
  </fieldset>`;
}

function camperStep(step, validation, index, total) {
  const answers = state.answers;
  return `${stepHead(step, index, total)}
  <div class="form-grid">
    <div class="${fieldClass("camperName", validation)}" data-field="camperName">
      <label for="f-camperName">营员姓名 ${requiredMark()}</label>
      <input class="input" id="f-camperName" name="camperName" type="text" autocomplete="name" maxlength="20" placeholder="例如：林小满" value="${esc(
        answers.camperName
      )}" required ${a11y("camperName", validation)}>
      ${errorMarkup("camperName", validation)}
    </div>
    <div class="${fieldClass("camperAge", validation)}" data-field="camperAge">
      <label for="f-camperAge">年龄 ${requiredMark()}</label>
      <input class="input" id="f-camperAge" name="camperAge" type="text" inputmode="numeric" maxlength="2" placeholder="9–16" value="${esc(
        answers.camperAge
      )}" required ${a11y("camperAge", validation, "hint-camperAge")}>
      <p class="hint" id="hint-camperAge">只填写数字，须在 9–16 岁之间。</p>
      ${errorMarkup("camperAge", validation)}
    </div>
  </div>`;
}

function guardianStep(step, validation, index, total) {
  const answers = state.answers;
  const relationships = content.options.relationships
    .map(
      (value) =>
        `<option value="${esc(value)}" ${
          answers.relationship === value ? "selected" : ""
        }>${esc(value)}</option>`
    )
    .join("");
  return `${stepHead(step, index, total)}
  <div class="form-grid">
    <div class="${fieldClass("guardianName", validation)}" data-field="guardianName">
      <label for="f-guardianName">监护人姓名 ${requiredMark()}</label>
      <input class="input" id="f-guardianName" name="guardianName" type="text" autocomplete="off" maxlength="20" placeholder="例如：林岚" value="${esc(
        answers.guardianName
      )}" required ${a11y("guardianName", validation)}>
      ${errorMarkup("guardianName", validation)}
    </div>
    <div class="${fieldClass("relationship", validation)}" data-field="relationship">
      <label for="f-relationship">与营员的关系 ${requiredMark()}</label>
      <select class="input" id="f-relationship" name="relationship" required ${a11y(
        "relationship",
        validation
      )}>
        <option value="">请选择</option>
        ${relationships}
      </select>
      ${errorMarkup("relationship", validation)}
    </div>
    <div class="${fieldClass("guardianPhone", validation)}" data-field="guardianPhone">
      <label for="f-guardianPhone">手机号 ${requiredMark()}</label>
      <input class="input" id="f-guardianPhone" name="guardianPhone" type="tel" inputmode="tel" autocomplete="tel" maxlength="11" placeholder="13800138000" value="${esc(
        answers.guardianPhone
      )}" required ${a11y("guardianPhone", validation, "hint-guardianPhone")}>
      <p class="hint" id="hint-guardianPhone">11 位手机号，用于营期内的紧急联系。</p>
      ${errorMarkup("guardianPhone", validation)}
    </div>
    <div class="${fieldClass("guardianEmail", validation)}" data-field="guardianEmail">
      <label for="f-guardianEmail">邮箱 ${requiredMark()}</label>
      <input class="input" id="f-guardianEmail" name="guardianEmail" type="email" inputmode="email" autocomplete="email" maxlength="80" placeholder="you@example.com" value="${esc(
        answers.guardianEmail
      )}" required ${a11y("guardianEmail", validation, "hint-guardianEmail")}>
      <p class="hint" id="hint-guardianEmail">用于接收营期通知；演示环境不会发送邮件。</p>
      ${errorMarkup("guardianEmail", validation)}
    </div>
  </div>`;
}

function healthStep(step, validation, index, total) {
  const answers = state.answers;
  const diets = content.options.diets
    .map(
      (value) =>
        `<option value="${esc(value)}" ${
          answers.diet === value ? "selected" : ""
        }>${esc(value)}</option>`
    )
    .join("");
  const sizes = content.options.shirtSizes
    .map(
      (value) =>
        `<option value="${esc(value)}" ${
          answers.shirtSize === value ? "selected" : ""
        }>${esc(value)}</option>`
    )
    .join("");
  return `${stepHead(step, index, total)}
  <fieldset class="${fieldClass("rental", validation)}" data-field="rental">
    <legend>是否租借露营装备 ${requiredMark()}</legend>
    <div class="choice-grid choice-grid-2">
      <label class="choice">
        <input class="choice-input" type="radio" name="rental" value="yes" ${
          answers.rental === "yes" ? "checked" : ""
        } required ${a11y("rental", validation)}>
        <span class="choice-card choice-card-simple">
          <span class="choice-head">
            <span class="choice-title">租借</span>
            <span class="choice-check" aria-hidden="true">${CHECK_ICON}</span>
          </span>
          <span class="choice-hint">营地提供帐篷、睡袋与防潮垫，需填上衣尺码。</span>
        </span>
      </label>
      <label class="choice">
        <input class="choice-input" type="radio" name="rental" value="no" ${
          answers.rental === "no" ? "checked" : ""
        } required ${a11y("rental", validation)}>
        <span class="choice-card choice-card-simple">
          <span class="choice-head">
            <span class="choice-title">自带</span>
            <span class="choice-check" aria-hidden="true">${CHECK_ICON}</span>
          </span>
          <span class="choice-hint">请自备完整的露营装备，无需填写尺码。</span>
        </span>
      </label>
    </div>
    ${errorMarkup("rental", validation)}
  </fieldset>
  <div class="${fieldClass("shirtSize", validation)} reveal" data-field="shirtSize" id="shirtField" ${
    answers.rental === "yes" ? "" : "hidden"
  }>
    <label for="f-shirtSize">上衣尺码 ${requiredMark()}</label>
    <select class="input" id="f-shirtSize" name="shirtSize" ${
      answers.rental === "yes" ? "required" : ""
    } ${a11y("shirtSize", validation)}>
      <option value="">请选择</option>
      ${sizes}
    </select>
    ${errorMarkup("shirtSize", validation)}
  </div>
  <div class="${fieldClass("diet", validation)}" data-field="diet">
    <label for="f-diet">饮食偏好 ${requiredMark()}</label>
    <select class="input" id="f-diet" name="diet" required ${a11y("diet", validation)}>
      <option value="">请选择</option>
      ${diets}
    </select>
    ${errorMarkup("diet", validation)}
  </div>
  <div class="field" data-field="healthNote">
    <div class="field-row">
      <label for="f-healthNote">健康或用药说明（选填）</label>
      <span class="char-count" id="noteCount">${answers.healthNote.length} / 200</span>
    </div>
    <textarea class="input" id="f-healthNote" name="healthNote" rows="4" maxlength="200" placeholder="如食物过敏、需随队服用的药物等；没有可留空。" aria-describedby="hint-healthNote">${esc(
      answers.healthNote
    )}</textarea>
    <p class="hint" id="hint-healthNote">仅保存在本机；下载的回执不会包含这段说明。</p>
  </div>`;
}

function memberFieldsMarkup(count, validation) {
  return Array.from({ length: count }, (_, index) => {
    const key = `teamMember${index}`;
    const value = state.answers.teamMembers[index] ?? "";
    return `<div class="${fieldClass(key, validation)}" data-field="${key}">
      <label for="f-${key}">其他成员 ${index + 1} ${requiredMark()}</label>
      <input class="input" id="f-${key}" name="${key}" type="text" autocomplete="off" maxlength="20" placeholder="姓名" value="${esc(
        value
      )}" required ${a11y(key, validation)}>
      ${errorMarkup(key, validation)}
    </div>`;
  }).join("");
}

function teamStep(step, validation, index, total) {
  const answers = state.answers;
  const count = teamMemberCount(content, answers);
  const sizeOptions = content.options.teamSizes
    .map(
      (size) =>
        `<option value="${size}" ${
          answers.teamSize === String(size) ? "selected" : ""
        }>${size} 人（含当前营员）</option>`
    )
    .join("");
  const members = count
    ? `<div class="member-grid" id="teamMembers">${memberFieldsMarkup(
        count,
        validation
      )}</div>`
    : `<div class="member-empty" id="teamMembers">先选择队伍总人数，再填写其他成员姓名。</div>`;

  return `${stepHead(step, index, total)}
  <div class="${fieldClass("teamName", validation)}" data-field="teamName">
    <label for="f-teamName">队伍名称 ${requiredMark()}</label>
    <input class="input" id="f-teamName" name="teamName" type="text" autocomplete="off" maxlength="20" placeholder="例如：松针小队" value="${esc(
      answers.teamName
    )}" required ${a11y("teamName", validation, "hint-teamName")}>
    <p class="hint" id="hint-teamName">2–20 个字符；同行成员共用这个队伍名称。</p>
    ${errorMarkup("teamName", validation)}
  </div>
  <div class="${fieldClass("teamSize", validation)}" data-field="teamSize">
    <label for="f-teamSize">队伍总人数 ${requiredMark()}</label>
    <select class="input" id="f-teamSize" name="teamSize" required ${a11y(
      "teamSize",
      validation,
      "hint-teamSize"
    )}>
      <option value="">请选择</option>
      ${sizeOptions}
    </select>
    <p class="hint" id="hint-teamSize">包含当前营员；选择后会在下方添加相应数量的成员姓名输入框。</p>
    ${errorMarkup("teamSize", validation)}
  </div>
  ${members}`;
}

function summaryCard(title, stepId, rows) {
  return `<section class="summary-card">
    <div class="summary-head">
      <h3>${esc(title)}</h3>
      <button type="button" class="section-edit" data-edit="${stepId}" aria-label="修改${esc(
        title
      )}">修改</button>
    </div>
    <dl class="summary-list">
      ${rows
        .map(
          ([label, value]) =>
            `<div><dt>${esc(label)}</dt><dd>${
              value === "" || value === null || value === undefined
                ? '<span class="summary-empty">未填写</span>'
                : esc(value)
            }</dd></div>`
        )
        .join("")}
    </dl>
  </section>`;
}

function confirmStep(step, validation, index, total) {
  const answers = state.answers;
  const session = content.sessions.find((item) => item.id === answers.sessionId);
  const registration = content.options.registrationTypes.find(
    (item) => item.value === answers.registrationType
  );
  const rentalLabel =
    answers.rental === "yes"
      ? "租借营地装备"
      : answers.rental === "no"
        ? "自带装备"
        : "";
  const teamSize = parseTeamSize(content, answers.teamSize);
  const members = (answers.teamMembers ?? []).map((name) => name.trim()).filter(Boolean);

  let cards = "";
  cards += summaryCard("营期", "session", [
    ["营期", session ? `${session.name} · ${session.dates}` : ""],
    ["报名方式", registration?.label ?? ""]
  ]);
  cards += summaryCard("营员", "camper", [
    ["姓名", answers.camperName],
    ["年龄", answers.camperAge ? `${answers.camperAge} 岁` : ""]
  ]);
  cards += summaryCard("监护人", "guardian", [
    ["姓名", answers.guardianName],
    ["关系", answers.relationship],
    ["手机", answers.guardianPhone],
    ["邮箱", answers.guardianEmail]
  ]);
  const healthRows = [
    ["装备", rentalLabel],
    ["饮食", answers.diet],
    ["健康说明", answers.healthNote]
  ];
  if (answers.rental === "yes") {
    healthRows.splice(1, 0, ["尺码", answers.shirtSize]);
  }
  cards += summaryCard("健康与装备", "health", healthRows);
  if (answers.registrationType === "group") {
    cards += summaryCard("队伍", "team", [
      ["队伍", answers.teamName],
      ["人数", teamSize ? `${teamSize} 人（含当前营员）` : ""],
      ["其他成员", members.join("、")]
    ]);
  }

  return `${stepHead(step, index, total)}
  <div class="summary-grid">${cards}</div>
  <div class="${fieldClass("confirmInfo", validation)}" data-field="confirmInfo">
    <label class="check-field">
      <input type="checkbox" name="confirmInfo" ${
        answers.confirmInfo ? "checked" : ""
      } required ${a11y("confirmInfo", validation)}>
      <span class="check-text">我确认以上信息填写无误。</span>
    </label>
    ${errorMarkup("confirmInfo", validation)}
  </div>
  <div class="${fieldClass("confirmRisk", validation)}" data-field="confirmRisk">
    <label class="check-field">
      <input type="checkbox" name="confirmRisk" ${
        answers.confirmRisk ? "checked" : ""
      } required ${a11y("confirmRisk", validation)}>
      <span class="check-text">我了解本页为本地演示，提交不会上传数据。</span>
    </label>
    ${errorMarkup("confirmRisk", validation)}
  </div>`;
}

function stepMarkup(step, validation, index, total) {
  switch (step.id) {
    case "session":
      return sessionStep(step, validation, index, total);
    case "camper":
      return camperStep(step, validation, index, total);
    case "guardian":
      return guardianStep(step, validation, index, total);
    case "health":
      return healthStep(step, validation, index, total);
    case "team":
      return teamStep(step, validation, index, total);
    case "confirm":
      return confirmStep(step, validation, index, total);
    default:
      throw new Error(`Unknown step ${step.id}`);
  }
}

/* ------------------------------------------------------------------ */
/* error display                                                       */
/* ------------------------------------------------------------------ */

function renderErrorSummary(validation) {
  if (!validation || validation.valid) {
    els.errorSummary.hidden = true;
    els.errorSummary.innerHTML = "";
    return;
  }
  const messages = [
    ...new Set(validation.errors.map((entry) => ERROR_MESSAGES[entry.code] ?? entry.code))
  ];
  els.errorSummary.hidden = false;
  els.errorSummary.innerHTML = `<strong>还有 ${validation.errorCount} 项需要修正</strong><ul>${messages
    .map((message) => `<li>${esc(message)}</li>`)
    .join("")}</ul>`;
}

function refreshErrorSummaryFromDom() {
  const errors = Array.from(els.stepMount.querySelectorAll(".field-error"));
  if (errors.length === 0) {
    els.errorSummary.hidden = true;
    els.errorSummary.innerHTML = "";
    return;
  }
  const messages = [...new Set(errors.map((node) => node.textContent.trim()))];
  els.errorSummary.hidden = false;
  els.errorSummary.innerHTML = `<strong>还有 ${errors.length} 项需要修正</strong><ul>${messages
    .map((message) => `<li>${esc(message)}</li>`)
    .join("")}</ul>`;
}

function clearFieldError(key) {
  const field = els.stepMount.querySelector(`[data-field="${key}"]`);
  if (field) {
    field.classList.remove("has-error");
    field.querySelectorAll('[aria-invalid="true"]').forEach((input) => {
      input.setAttribute("aria-invalid", "false");
      input.removeAttribute("aria-errormessage");
      const described = (input.getAttribute("aria-describedby") ?? "")
        .split(/\s+/)
        .filter((id) => id && id !== `err-${key}`);
      if (described.length) input.setAttribute("aria-describedby", described.join(" "));
      else input.removeAttribute("aria-describedby");
    });
  }
  const error = els.stepMount.querySelector(`[data-error-for="${key}"]`);
  if (error) error.remove();
  refreshErrorSummaryFromDom();
}

/**
 * Member names are checked for uniqueness against each other, so editing one
 * input can make another input's error appear or disappear.  Refresh the
 * member error nodes in place so typing does not lose focus.
 */
function refreshTeamMemberErrors() {
  if (!state.showErrors || state.currentStepId !== "team") return;
  const validation = validateStep(content, currentStep(), state.answers);
  const count = teamMemberCount(content, state.answers);
  for (let index = 0; index < count; index += 1) {
    const key = `teamMember${index}`;
    const wrapper = els.stepMount.querySelector(`[data-field="${key}"]`);
    const input = wrapper?.querySelector(`[name="${key}"]`);
    if (!wrapper || !input) continue;
    const code = validation.errorMap[key];
    const described = (input.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .filter((id) => id && id !== `err-${key}`);
    if (code) {
      wrapper.classList.add("has-error");
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-errormessage", `err-${key}`);
      input.setAttribute(
        "aria-describedby",
        [...described, `err-${key}`].join(" ")
      );
      let error = wrapper.querySelector(`[data-error-for="${key}"]`);
      if (!error) {
        error = document.createElement("p");
        error.className = "field-error";
        error.id = `err-${key}`;
        error.setAttribute("data-error-for", key);
        wrapper.appendChild(error);
      }
      error.textContent = ERROR_MESSAGES[code] ?? "请检查这一项。";
    } else {
      wrapper.classList.remove("has-error");
      input.setAttribute("aria-invalid", "false");
      input.removeAttribute("aria-errormessage");
      if (described.length) input.setAttribute("aria-describedby", described.join(" "));
      else input.removeAttribute("aria-describedby");
      wrapper.querySelector(`[data-error-for="${key}"]`)?.remove();
    }
  }
  refreshErrorSummaryFromDom();
}

/* ------------------------------------------------------------------ */
/* rendering                                                           */
/* ------------------------------------------------------------------ */

function renderStep() {
  const step = currentStep();
  if (!step) return;
  const steps = currentSteps();
  const index = steps.findIndex((item) => item.id === step.id);
  const validation = state.showErrors
    ? validateStep(content, step, state.answers)
    : null;

  renderErrorSummary(validation);
  els.stepMount.innerHTML = `<div class="step-body">${stepMarkup(
    step,
    validation,
    index,
    steps.length
  )}</div>`;
  updateActions();
}

function updateActions() {
  if (!els?.actions) return;
  const previous = previousStepId(content, state.answers, state.currentStepId);
  const last = nextStepId(content, state.answers, state.currentStepId) === null;
  els.backBtn.disabled = !previous;
  els.nextLabel.textContent = last ? "提交报名" : "下一步";
}

function renderSuccess() {
  const code = state.confirmationCode;
  const name = state.answers.camperName || "营员";
  els.errorSummary.hidden = true;
  els.errorSummary.innerHTML = "";
  els.actions.hidden = true;
  if (els.clearDraftBtn) els.clearDraftBtn.disabled = true;
  els.stepMount.innerHTML = `<div class="success">
    <div class="success-badge" aria-hidden="true">
      <svg viewBox="0 0 44 44"><path d="M10 23.5 18.5 32 34.5 13"/></svg>
    </div>
    <h2 class="success-title" id="successTitle" tabindex="-1">报名信息已确认</h2>
    <p class="success-text">营员 ${esc(
      name
    )} 的报名信息已整理完成。回执只保存在本机，本页不会向任何服务器发送数据。</p>
    <p class="code-pill"><span>回执编号</span>${esc(code)}</p>
    <div class="success-actions">
      <button type="button" class="btn btn-primary" id="downloadReceipt">${DOWNLOAD_ICON}下载 SVG 回执</button>
      <button type="button" class="btn btn-ghost" id="restartBtn">开始新的报名</button>
    </div>
    <p class="success-note">回执包含营员、营期、监护人、队伍与提交时间；不包含邮箱与健康说明，手机号已掩码。当前为本地演示，不会创建真实报名。</p>
  </div>`;
  renderStepper();
  updateChrome({ animate: true });
  document.getElementById("successTitle")?.focus();
}

function focusStepTitle() {
  document.getElementById("stepTitle")?.focus();
}

function focusFirstInvalid() {
  const step = currentStep();
  if (!step) return;
  const validation = validateStep(content, step, state.answers);
  if (!validation.firstField) {
    focusStepTitle();
    return;
  }
  const field = els.stepMount.querySelector(
    `[data-field="${validation.firstField}"]`
  );
  field?.scrollIntoView({ block: "center" });
  els.stepMount
    .querySelector(`[name="${validation.firstField}"]`)
    ?.focus({ preventScroll: true });
}

function showStepErrors() {
  state.showErrors = true;
  renderStepper();
  renderStep();
  updateChrome({ animate: false });
  focusFirstInvalid();
  const validation = validateStep(content, currentStep(), state.answers);
  announce(`还有 ${validation.errorCount} 项需要修正。`);
}

/* ------------------------------------------------------------------ */
/* navigation and submit                                               */
/* ------------------------------------------------------------------ */

function navigateTo(
  stepId,
  { pushHistory = true, showErrors = false, focusMode = "title" } = {}
) {
  const steps = currentSteps();
  const target = steps.find((step) => step.id === stepId);
  if (!target) return;
  const targetIndex = steps.indexOf(target);
  const maxIndex = stepIndex(content, state.answers, state.maxReachedId);
  state.currentStepId = stepId;
  if (targetIndex > maxIndex) state.maxReachedId = stepId;
  state.showErrors = showErrors;

  if (pushHistory) {
    history.pushState({ step: stepId }, "", `#${stepId}`);
  } else {
    history.replaceState({ step: stepId }, "", `#${stepId}`);
  }

  renderStepper();
  renderStep();
  updateChrome({ animate: true });
  saveNow();

  if (focusMode === "field" && showErrors) focusFirstInvalid();
  else focusStepTitle();

  document.title = `${target.title} · ${content.event.title}`;
  announce(
    `第 ${targetIndex + 1} 步，${target.title}，当前进度 ${
      computeProgress(content, state.answers).percent
    }%。`
  );
}

function tryGoToStep(stepId) {
  if (state.submitted) return;
  const steps = currentSteps();
  const currentIndex = steps.findIndex((step) => step.id === state.currentStepId);
  const targetIndex = steps.findIndex((step) => step.id === stepId);
  if (currentIndex < 0 || targetIndex < 0) return;
  if (targetIndex === currentIndex) return;
  if (targetIndex < currentIndex) {
    navigateTo(stepId);
    return;
  }

  for (let index = currentIndex; index < targetIndex; index += 1) {
    const step = steps[index];
    const validation = validateStep(content, step, state.answers);
    if (!validation.valid) {
      if (step.id === state.currentStepId) {
        showStepErrors();
      } else {
        navigateTo(step.id, {
          showErrors: true,
          focusMode: "field",
          pushHistory: true
        });
      }
      return;
    }
  }
  navigateTo(stepId);
}

function handleSubmit(event) {
  event.preventDefault();
  if (state.submitted) return;

  const step = currentStep();
  if (!step) return;
  const validation = validateStep(content, step, state.answers);
  if (!validation.valid) {
    showStepErrors();
    return;
  }

  const next = nextStepId(content, state.answers, step.id);
  if (next) {
    navigateTo(next, { pushHistory: true });
    return;
  }

  const all = validateAll(content, state.answers);
  if (!all.valid) {
    const targetId = all.firstStepId;
    if (targetId === state.currentStepId) {
      showStepErrors();
      return;
    }
    navigateTo(targetId, {
      pushHistory: true,
      showErrors: true,
      focusMode: "field"
    });
    const result = all.results.find((entry) => entry.stepId === targetId);
    announce(`还有 ${result?.errorCount ?? 0} 项需要修正，已定位到第一个问题。`);
    return;
  }

  submitRegistration();
}

function makeCode() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  return `WL-${Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("")}`;
}

function submitRegistration() {
  state.submitted = true;
  state.showErrors = false;
  state.confirmationCode = makeCode();
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* no-op */
  }
  history.replaceState({ complete: true }, "", "#complete");
  els.wizardTitle.textContent = "报名已完成";
  renderSuccess();
  setSaveStatus("已提交 · 草稿已清除", "saved");
  announce(`报名信息已确认，回执编号 ${state.confirmationCode}。`);
  document.title = `报名已确认 · ${content.event.title}`;
}

function restartFlow() {
  clearDraftStorage();
  resetState();
  history.replaceState({ step: "session" }, "", "#session");
  els.wizardTitle.textContent = "填写营员信息";
  els.actions.hidden = false;
  if (els.clearDraftBtn) els.clearDraftBtn.disabled = false;
  setSaveStatus("草稿自动保存", "");
  renderStepper();
  renderStep();
  updateChrome({ animate: false });
  document.title = `${content.event.title} — ${content.event.org}`;
  focusStepTitle();
  announce("已开始新的报名。");
}

function handleDraftPop() {
  if (state.submitted) return;
  const stepId = parseHash(location.hash);
  if (!stepId) return;
  const steps = currentSteps();
  const index = steps.findIndex((step) => step.id === stepId);
  const maxIndex = stepIndex(content, state.answers, state.maxReachedId);
  if (index < 0 || index > maxIndex || stepId === state.currentStepId) return;
  state.currentStepId = stepId;
  state.showErrors = false;
  renderStepper();
  renderStep();
  updateChrome({ animate: true });
  saveNow();
  focusStepTitle();
  document.title = `${steps[index].title} · ${content.event.title}`;
  announce(
    `第 ${index + 1} 步，${steps[index].title}，当前进度 ${
      computeProgress(content, state.answers).percent
    }%。`
  );
}

function clearDraftFlow() {
  if (state.submitted) return;
  clearDraftStorage();
  resetState();
  resetArmed = false;
  if (resetTimer) {
    clearTimeout(resetTimer);
    resetTimer = null;
  }
  els.clearDraftBtn.textContent = "清空草稿";
  els.clearDraftBtn.classList.remove("is-armed");
  history.replaceState({ step: "session" }, "", "#session");
  renderStepper();
  renderStep();
  updateChrome({ animate: false });
  setSaveStatus("草稿已清空", "");
  document.title = `${content.event.title} — ${content.event.org}`;
  focusStepTitle();
  announce("本机草稿已清空。");
}

/* ------------------------------------------------------------------ */
/* field input                                                         */
/* ------------------------------------------------------------------ */

function setTeamMembersFromSize() {
  const count = teamMemberCount(content, state.answers);
  const members = (state.answers.teamMembers ?? []).slice(0, count);
  while (members.length < count) members.push("");
  state.answers.teamMembers = members;
}

function refreshTeamMembers() {
  const wrap = document.getElementById("teamMembers");
  if (!wrap) return;
  const count = teamMemberCount(content, state.answers);
  if (count === 0) {
    wrap.className = "member-empty";
    wrap.textContent = "先选择队伍总人数，再填写其他成员姓名。";
    return;
  }
  const validation = state.showErrors
    ? validateStep(content, currentStep(), state.answers)
    : null;
  wrap.className = "member-grid";
  wrap.innerHTML = memberFieldsMarkup(count, validation);
}

function toggleShirtField() {
  const field = document.getElementById("shirtField");
  if (!field) return;
  const show = state.answers.rental === "yes";
  field.hidden = !show;
  if (!show && state.showErrors) clearFieldError("shirtSize");
  const select = field.querySelector("select");
  if (select) {
    if (show) select.setAttribute("required", "");
    else select.removeAttribute("required");
  }
}

function updateNoteCount() {
  const counter = document.getElementById("noteCount");
  if (counter) counter.textContent = `${state.answers.healthNote.length} / 200`;
}

function answerNameIsKnown(name) {
  return name.startsWith("teamMember") || Object.hasOwn(state.answers, name);
}

function applyAnswer(name, value) {
  if (name.startsWith("teamMember")) {
    const index = Number(name.slice("teamMember".length));
    if (!Number.isInteger(index) || index < 0 || index > 4) return false;
    const members = state.answers.teamMembers.slice();
    members[index] = value;
    state.answers.teamMembers = members;
    return true;
  }
  if (!Object.hasOwn(state.answers, name)) return false;
  state.answers[name] = value;
  if (name === "healthNote") {
    state.answers.healthNote = value.slice(0, content.limits.healthNoteMax);
  }
  return true;
}

function afterFieldChange(name) {
  if (state.showErrors) clearFieldError(name);

  if (name === "registrationType") {
    state.maxReachedId = normalizeMaxReached(
      content,
      state.answers,
      state.maxReachedId
    );
    if (stepIndex(content, state.answers, state.currentStepId) < 0) {
      state.currentStepId = state.maxReachedId;
    }
  }
  if (name === "rental") toggleShirtField();
  if (name === "teamSize") refreshTeamMembers();
  if (name.startsWith("teamMember")) refreshTeamMemberErrors();

  if (state.showErrors) refreshErrorSummaryFromDom();
  renderStepper();
  updateChrome();
  scheduleSave();
}

function handleTextInput(element) {
  const name = element.name;
  if (!name || !answerNameIsKnown(name)) return;
  const applied = applyAnswer(name, element.value);
  if (!applied) return;
  if (name === "healthNote") updateNoteCount();
  afterFieldChange(name);
}

function handleControlChange(element) {
  const name = element.name;
  if (!name) return;
  let value;
  if (element instanceof HTMLInputElement && element.type === "radio") {
    if (!element.checked) return;
    value = element.value;
  } else if (element instanceof HTMLInputElement && element.type === "checkbox") {
    value = element.checked;
  } else if (element instanceof HTMLSelectElement) {
    value = element.value;
  } else {
    return;
  }
  if (!answerNameIsKnown(name)) return;
  const applied = applyAnswer(name, value);
  if (!applied) return;
  if (name === "teamSize") setTeamMembersFromSize();
  afterFieldChange(name);
}

/* ------------------------------------------------------------------ */
/* receipt                                                            */
/* ------------------------------------------------------------------ */

function downloadReceipt() {
  if (!state.submitted) return;
  const { svg } = buildReceiptSvg({
    content,
    answers: state.answers,
    code: state.confirmationCode,
    submittedAt: new Date()
  });
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = receiptFileName(state.confirmationCode);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  announce("回执已下载到本机。");
}

/* ------------------------------------------------------------------ */
/* events and boot                                                     */
/* ------------------------------------------------------------------ */

function bindEvents() {
  const skipLink = document.querySelector(".skip-link");
  skipLink?.addEventListener("click", (event) => {
    event.preventDefault();
    const main = document.getElementById("main");
    main?.focus();
    main?.scrollIntoView();
  });

  els.form.addEventListener("submit", handleSubmit);

  els.form.addEventListener("input", (event) => {
    const element = event.target;
    if (
      element instanceof HTMLTextAreaElement ||
      (element instanceof HTMLInputElement &&
        ["text", "tel", "email", "number"].includes(element.type))
    ) {
      handleTextInput(element);
    }
  });

  els.form.addEventListener("change", (event) => {
    const element = event.target;
    if (
      element instanceof HTMLSelectElement ||
      (element instanceof HTMLInputElement &&
        ["radio", "checkbox"].includes(element.type))
    ) {
      handleControlChange(element);
    }
  });

  els.backBtn.addEventListener("click", () => {
    if (state.submitted) return;
    const previous = previousStepId(content, state.answers, state.currentStepId);
    if (previous) navigateTo(previous, { pushHistory: true });
  });

  els.stepper.addEventListener("click", handleStepperClick);
  els.stepper.addEventListener("keydown", handleStepperKeydown);

  els.stepMount.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.edit) {
      tryGoToStep(button.dataset.edit);
      return;
    }
    if (button.id === "downloadReceipt") downloadReceipt();
    if (button.id === "restartBtn") restartFlow();
  });

  els.clearDraftBtn.addEventListener("click", () => {
    if (state.submitted) return;
    if (!resetArmed) {
      resetArmed = true;
      els.clearDraftBtn.textContent = "再点一次确认";
      els.clearDraftBtn.classList.add("is-armed");
      announce("再点一次将清空本机草稿。");
      if (resetTimer) clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        resetArmed = false;
        els.clearDraftBtn.textContent = "清空草稿";
        els.clearDraftBtn.classList.remove("is-armed");
        resetTimer = null;
      }, 4000);
      return;
    }
    clearDraftFlow();
  });

  window.addEventListener("popstate", handleDraftPop);
  window.addEventListener("hashchange", handleDraftPop);
  window.addEventListener("pagehide", () => {
    if (saveTimer !== null) saveNow();
  });
}

async function init() {
  cacheElements();
  try {
    content = await loadContent();
  } catch (error) {
    renderFatal(
      `请确认 reference/data/content.json 存在，并用本地静态服务器打开本页（${
        error?.message ?? "加载失败"
      }）。`
    );
    return;
  }

  applyContent();

  const draft = readDraft();
  if (draft) {
    state.answers = draft.answers;
    state.currentStepId = draft.currentStepId;
    state.maxReachedId = draft.maxReachedId;
  } else {
    resetState();
  }

  const hash = parseHash(location.hash);
  if (hash && !state.submitted) {
    const steps = currentSteps();
    const targetIndex = steps.findIndex((step) => step.id === hash);
    const maxIndex = stepIndex(content, state.answers, state.maxReachedId);
    if (targetIndex >= 0 && targetIndex <= maxIndex) {
      state.currentStepId = hash;
    }
  }
  if (stepIndex(content, state.answers, state.currentStepId) < 0) {
    state.currentStepId = state.maxReachedId;
  }
  history.replaceState({ step: state.currentStepId }, "", `#${state.currentStepId}`);

  bindEvents();
  renderStepper();
  renderStep();
  updateChrome({ animate: false });

  if (draft) {
    setSaveStatus(
      `已恢复草稿${draft.savedAt ? ` · ${formatTime(draft.savedAt)}` : ""}`,
      "saved"
    );
  } else {
    setSaveStatus("草稿自动保存", "");
  }
}

init();
