import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";

import {
  buildReceiptSvg,
  escapeXml,
  receiptFileName
} from "../src/receipt.js";
import { createEmptyAnswers } from "../src/model.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const content = JSON.parse(
  readFileSync(path.resolve(here, "../data/content.json"), "utf8")
);

const answers = {
  ...createEmptyAnswers(),
  sessionId: "A",
  registrationType: "group",
  camperName: "林小满",
  camperAge: "11",
  guardianName: "林岚",
  relationship: "母亲",
  guardianPhone: "13800138000",
  guardianEmail: "lin@example.com",
  rental: "yes",
  shirtSize: "M",
  diet: "素食",
  healthNote: "花粉过敏，随队携带抗过敏药。",
  teamName: "松针小队",
  teamSize: "3",
  teamMembers: ["陈一", "周舟"],
  confirmInfo: true,
  confirmRisk: true
};

test("receipt is a standalone SVG with the code and chosen session", () => {
  const { svg, height } = buildReceiptSvg({
    content,
    answers,
    code: "WL-ABC234",
    submittedAt: new Date(2026, 11, 30, 7, 5)
  });
  assert.match(svg, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  assert.match(svg, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.ok(svg.includes("WL-ABC234"));
  assert.ok(svg.includes("第一营期"));
  assert.ok(svg.includes("林小满"));
  assert.ok(svg.includes("松针小队"));
  assert.ok(svg.includes("陈一、周舟"));
  assert.ok(svg.includes("2026-12-30 07:05"));
  assert.ok(svg.includes("100%"));
  assert.ok(height > 850);
});

test("receipt masks the phone and omits e-mail and health notes", () => {
  const { svg } = buildReceiptSvg({
    content,
    answers,
    code: "WL-ABC234"
  });
  assert.ok(svg.includes("138****8000"));
  assert.ok(!svg.includes("13800138000"));
  assert.ok(!svg.includes("lin@example.com"));
  assert.ok(!svg.includes("花粉过敏"));
  assert.ok(!svg.includes("随队携带"));
});

test("receipt has no script, image, foreignObject or external reference", () => {
  const { svg } = buildReceiptSvg({
    content,
    answers,
    code: "WL-ABC234"
  });
  assert.ok(!/<script/i.test(svg));
  assert.ok(!/<image/i.test(svg));
  assert.ok(!/<foreignObject/i.test(svg));
  assert.ok(!/\shref\s*=/i.test(svg));
  assert.ok(!/\ssrc\s*=/i.test(svg));
  assert.ok(!/https?:\/\//i.test(svg.replace("http://www.w3.org/2000/svg", "")));
});

test("receipt escapes untrusted text", () => {
  const { svg } = buildReceiptSvg({
    content,
    answers: { ...answers, camperName: "<林&满>", teamName: 'A"B' },
    code: "WL-ABC234"
  });
  assert.ok(svg.includes("&lt;林&amp;满&gt;"));
  assert.ok(!svg.includes("<林&满>"));
  assert.ok(svg.includes("A&quot;B"));
});

test("escapeXml covers the five XML entities", () => {
  assert.equal(
    escapeXml(`< > & " '`),
    "&lt; &gt; &amp; &quot; &apos;"
  );
});

test("receipt file name is sanitised", () => {
  assert.equal(
    receiptFileName("WL-ABC234"),
    "wuling-camp-receipt-WL-ABC234.svg"
  );
  assert.equal(
    receiptFileName('WL-<x>../'),
    "wuling-camp-receipt-WL-x.svg"
  );
});
