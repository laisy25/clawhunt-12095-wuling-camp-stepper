/**
 * Builds a standalone SVG receipt from the current answers.
 *
 * The receipt intentionally omits the guardian e-mail, the health note and
 * the full phone number: the phone is masked, so a downloaded file is a
 * little safer to keep or show.  The SVG contains no <script>, <image>,
 * <foreignObject> or external reference.
 */
import {
  isValidPhone,
  isValidSession,
  maskPhone,
  parseTeamSize
} from "./model.js";

export function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatDateTime(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function sessionName(content, answers) {
  const session = content.sessions.find((item) => item.id === answers.sessionId);
  return session ? `${session.name} · ${session.dates}` : "未选择";
}

function registrationLabel(content, answers) {
  return (
    content.options.registrationTypes.find(
      (type) => type.value === answers.registrationType
    )?.label ?? "未选择"
  );
}

/**
 * @param {object} input
 * @param {object} input.content parsed inputs/content.json
 * @param {object} input.answers current answers
 * @param {string} input.code confirmation code (WL-XXXXXX)
 * @param {Date} [input.submittedAt] defaults to now
 * @returns {{svg: string, height: number}}
 */
export function buildReceiptSvg({ content, answers, code, submittedAt = new Date() }) {
  const session = content.sessions.find((item) => item.id === answers.sessionId);
  const teamSize = parseTeamSize(content, answers.teamSize);
  const members = (answers.teamMembers ?? [])
    .map((name) => String(name ?? "").trim())
    .filter(Boolean);

  const sections = [
    {
      label: "营员",
      lines: [`${answers.camperName || "未填写"} · ${answers.camperAge || "—"} 岁`]
    },
    {
      label: "营期",
      lines: [
        isValidSession(content, answers.sessionId)
          ? sessionName(content, answers)
          : "未选择",
        session ? `${session.venue} · ${session.ages}` : "—"
      ]
    },
    { label: "报名方式", lines: [registrationLabel(content, answers)] },
    {
      label: "监护人",
      lines: [
        `${answers.guardianName || "未填写"}（${answers.relationship || "—"}）`,
        isValidPhone(answers.guardianPhone)
          ? maskPhone(answers.guardianPhone)
          : "—"
      ]
    }
  ];

  if (answers.registrationType === "group") {
    sections.push({
      label: "队伍",
      lines: [
        `${answers.teamName || "未填写"} · ${teamSize ?? "—"} 人`,
        members.length ? `其他成员：${members.join("、")}` : "其他成员：—"
      ]
    });
  }

  sections.push({
    label: "提交时间",
    lines: [formatDateTime(submittedAt)]
  });

  const startY = 318;
  let cursor = startY;
  let rows = "";
  for (const section of sections) {
    const rowHeight = Math.max(64, section.lines.length * 26 + 30);
    rows +=
      `<text x="56" y="${cursor}" font-size="12" letter-spacing="1.6" fill="#7a857b">${escapeXml(
        section.label
      )}</text>` +
      section.lines
        .map(
          (line, index) =>
            `<text x="168" y="${cursor + index * 26}" font-size="${index === 0 ? 18 : 15}" fill="${
              index === 0 ? "#1c2b23" : "#526157"
            }">${escapeXml(line)}</text>`
        )
        .join("") +
      `<line x1="56" y1="${cursor + rowHeight - 18}" x2="704" y2="${
        cursor + rowHeight - 18
      }" stroke="#e4dccb" stroke-width="1"/>`;
    cursor += rowHeight;
  }

  const height = cursor + 128;
  const season = content.event.season;
  const eventName = content.event.title;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="760" height="${height}" viewBox="0 0 760 ${height}" role="img" aria-labelledby="receiptTitle receiptDesc">
  <title id="receiptTitle">${escapeXml(eventName)} 报名回执</title>
  <desc id="receiptDesc">${escapeXml(
    season
  )}报名回执，回执编号 ${escapeXml(code)}。此文件由浏览器在本机生成。</desc>
  <rect width="760" height="${height}" fill="#fffdf7"/>
  <rect width="760" height="212" fill="#1d3d2e"/>
  <g fill="none" stroke="#e7dcc4" stroke-opacity="0.10" stroke-width="1.5">
    <path d="M420 212 C 520 120, 600 160, 700 80 C 740 46, 760 30, 790 10"/>
    <path d="M470 212 C 560 150, 640 190, 740 118 C 770 94, 790 76, 820 58"/>
    <path d="M520 212 C 600 176, 680 214, 780 146 C 800 130, 820 114, 850 100"/>
    <path d="M560 212 C 640 200, 700 236, 800 182"/>
  </g>
  <g font-family="'Iowan Old Style','Palatino Linotype',Georgia,'Songti SC','STSong',serif" fill="#fffdf7">
    <text x="56" y="60" font-size="16" fill="#f0e8d7" letter-spacing="2">${escapeXml(
      content.event.org
    )} · ${escapeXml(content.event.latin)}</text>
    <text x="56" y="116" font-size="36">营期报名回执</text>
    <text x="56" y="150" font-size="15" fill="#cfe0d3">${escapeXml(
      season
    )} · ${escapeXml(eventName)}</text>
  </g>
  <g font-family="system-ui,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif">
    <rect x="56" y="244" width="270" height="40" rx="20" fill="#f1e9d6"/>
    <text x="76" y="269" font-size="12" letter-spacing="1.4" fill="#66746a">回执编号</text>
    <text x="152" y="269" font-size="14" font-weight="600" fill="#2b5a43" font-family="'Cascadia Mono',Consolas,monospace">${escapeXml(
      code
    )}</text>
    <g transform="translate(622 120)">
      <circle cx="0" cy="0" r="50" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="9"/>
      <circle cx="0" cy="0" r="50" fill="none" stroke="#e2a76b" stroke-width="9" stroke-linecap="round" stroke-dasharray="314.16" stroke-dashoffset="0" transform="rotate(-90)"/>
      <text x="0" y="7" text-anchor="middle" font-size="24" fill="#fffdf7" font-family="'Iowan Old Style','Palatino Linotype',Georgia,serif">100%</text>
      <text x="0" y="28" text-anchor="middle" font-size="11" fill="#cfe0d3">已完成</text>
    </g>
    ${rows}
  </g>
  <rect x="0" y="${height - 96}" width="760" height="96" fill="#f1ebdd"/>
  <g font-family="system-ui,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif" font-size="12" fill="#6a766c">
    <text x="56" y="${height - 58}">本回执由浏览器在本机生成，未上传服务器；手机号已做掩码处理。</text>
    <text x="56" y="${height - 36}">雾岭自然教育为虚构示例机构，营期与人物均为合成数据。</text>
  </g>
</svg>
`;
  return { svg, height };
}

export function receiptFileName(code) {
  return `wuling-camp-receipt-${String(code).replace(/[^A-Za-z0-9-]/g, "")}.svg`;
}
