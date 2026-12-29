#!/usr/bin/env python3
"""Browser QA for the Wuling camp registration reference implementation.

Usage (from the project root):
    python qa/browser_check.py --url http://127.0.0.1:4210/
    python qa/browser_check.py --url http://127.0.0.1:4210/ --browser firefox
    python qa/browser_check.py --url http://127.0.0.1:4210/ --browser webkit

Requires Python 3.10+ and Playwright (pip install -r qa/requirements.txt).
For chromium the script prefers a system Chrome when one is found; otherwise
it uses Playwright's bundled Chromium.  Firefox/WebKit use Playwright builds.
Results are written to --output (qa/qa-results.json by default), screenshots
and the downloaded receipt to --artifacts.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
SVG_NS = "{http://www.w3.org/2000/svg}"

RECEIPT_TITLE = "报名信息已确认"


class Session:
    def __init__(self, browser_name: str, artifact_dir: Path):
        self.browser_name = browser_name
        self.artifact_dir = artifact_dir
        self.rows: list[dict] = []
        self.console_errors: list[str] = []
        self.page_errors: list[str] = []
        self.bad_responses: list[str] = []
        self.external_requests: list[str] = []

    def check(self, check_id: str, title: str, ok: bool, detail: str = "") -> bool:
        row = {
            "id": check_id,
            "title": title,
            "ok": bool(ok),
            "detail": str(detail)[:400],
        }
        self.rows.append(row)
        marker = "PASS" if ok else "FAIL"
        print(f"[{marker}] {check_id} · {title}" + (f" · {detail}" if detail else ""))
        return bool(ok)

    def fail(self, check_id: str, title: str, detail: str) -> None:
        self.check(check_id, title, False, detail)

    def attach(self, page, base_origin: str) -> None:
        page.on(
            "console",
            lambda message: self.console_errors.append(f"{message.type}: {message.text}")
            if message.type == "error"
            else None,
        )
        page.on("pageerror", lambda error: self.page_errors.append(str(error)))
        page.on(
            "response",
            lambda response: self.bad_responses.append(
                f"{response.status} {response.url}"
            )
            if response.status >= 400
            else None,
        )

        def on_request(request):
            url = request.url
            if url.startswith(base_origin) or url.startswith("data:") or url.startswith("blob:"):
                return
            self.external_requests.append(url)

        page.on("request", on_request)

    def screenshot(self, page, name: str) -> None:
        page.evaluate("window.scrollTo(0, 0)")
        path = self.artifact_dir / f"{name}-{self.browser_name}.png"
        page.screenshot(path=str(path), full_page=True)


def wait_step(page, title: str, timeout: int = 6000) -> None:
    page.wait_for_function(
        "(t) => (document.querySelector('.step-title')?.textContent || '').trim() === t",
        arg=title,
        timeout=timeout,
    )


def wait_percent(page, value: int, timeout: int = 4000) -> None:
    page.wait_for_function(
        "(v) => (document.getElementById('ringPercent')?.textContent || '').trim() === String(v)",
        arg=value,
        timeout=timeout,
    )


def wait_saved(page, timeout: int = 4000) -> str:
    page.wait_for_function(
        "() => (document.getElementById('saveText')?.textContent || '').startsWith('已保存')",
        timeout=timeout,
    )
    return page.locator("#saveText").inner_text()


def fresh(page, url: str) -> None:
    page.goto(url, wait_until="networkidle")
    page.evaluate("localStorage.clear()")
    page.reload(wait_until="networkidle")
    page.wait_for_selector(".step-title")


def choose(page, name: str, value: str) -> None:
    page.locator(
        f'label.choice:has(input[name="{name}"][value="{value}"])'
    ).click()
    page.wait_for_timeout(80)


def next_step(page, title: str) -> None:
    page.locator("#nextBtn").click()
    wait_step(page, title)
    page.wait_for_timeout(80)


def fill_camper(page, name: str = "林小满", age: str = "11") -> None:
    page.locator("#f-camperName").fill(name)
    page.locator("#f-camperAge").fill(age)


def fill_guardian(page) -> None:
    page.locator("#f-guardianName").fill("林岚")
    page.locator("#f-relationship").select_option("母亲")
    page.locator("#f-guardianPhone").fill("13800138000")
    page.locator("#f-guardianEmail").fill("lin@example.com")


def find_chrome(explicit: str | None) -> str | None:
    if explicit:
        return explicit
    env = os.environ.get("CHROME_PATH")
    if env:
        return env
    for candidate in [
        shutil.which("chrome"),
        shutil.which("google-chrome"),
        shutil.which("chromium"),
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    ]:
        if candidate and Path(candidate).exists():
            return candidate
    return None


def launch(pw, browser_name: str, chrome: str | None):
    if browser_name == "chromium":
        path = find_chrome(chrome)
        if path:
            return pw.chromium.launch(executable_path=path, headless=True)
        return pw.chromium.launch(headless=True)
    if browser_name == "firefox":
        return pw.firefox.launch(headless=True)
    if browser_name == "webkit":
        return pw.webkit.launch(headless=True)
    raise SystemExit(f"Unknown browser: {browser_name}")


def receipt_checks(session: Session, svg_text: str, expected: dict, artifacts: Path) -> None:
    try:
        root = ET.fromstring(svg_text)
        parse_ok = root.tag == f"{SVG_NS}svg"
    except ET.ParseError as error:
        parse_ok = False
        session.fail("receipt.xml", "下载回执是合法 XML/SVG", f"XML parse error: {error}")
    else:
        session.check("receipt.xml", "下载回执是合法 XML/SVG", parse_ok)

    tags = {element.tag.replace(SVG_NS, "") for element in root.iter()} if parse_ok else set()
    session.check(
        "receipt.no-active-content",
        "回执 SVG 不含 script、image、foreignObject",
        not (tags & {"script", "image", "foreignObject"}),
        f"tags={sorted(tags & {'script', 'image', 'foreignObject'})}",
    )

    href_attrs = [
        (element.get("href"), element.get("src"))
        for element in root.iter()
        if element.get("href") or element.get("src")
    ] if parse_ok else []
    session.check(
        "receipt.no-external-refs",
        "回执 SVG 不含 href/src 外部引用",
        not href_attrs,
        f"refs={href_attrs[:3]}",
    )

    allowed = svg_text.replace("http://www.w3.org/2000/svg", "")
    session.check(
        "receipt.no-http",
        "回执 SVG 除命名空间外不含 http(s) URL",
        not re.search(r"https?://", allowed),
    )
    session.check(
        "receipt.code",
        "回执包含本次回执编号",
        expected["code"] in svg_text,
        expected["code"],
    )
    session.check(
        "receipt.phone-masked",
        "回执中手机号已掩码，且不含完整手机号",
        "138****8000" in svg_text and "13800138000" not in svg_text,
    )
    session.check(
        "receipt.private-fields",
        "回执不含邮箱与健康说明",
        "lin@example.com" not in svg_text
        and "花粉过敏" not in svg_text
        and "抗过敏药" not in svg_text,
    )
    for label, value in expected.get("includes", []):
        session.check(
            f"receipt.{label}",
            f"回执包含 {value}",
            value in svg_text,
        )
    for label, value in expected.get("excludes", []):
        session.check(
            f"receipt.{label}",
            f"回执不含 {value}",
            value not in svg_text,
        )


def completion_and_submit_checks(
    session: Session, page, expected_steps: int
) -> None:
    session.check(
        "success.title",
        "有效提交后显示完成页",
        page.locator(".success-title").inner_text().strip() == RECEIPT_TITLE,
    )
    code_text = page.locator(".code-pill").inner_text().strip()
    code_match = re.search(r"WL-[A-Z2-9]{6}", code_text)
    session.check(
        "success.code",
        "生成 WL-XXXXXX 格式回执编号",
        bool(code_match),
        code_text.replace("\n", " "),
    )
    done = page.locator("#stepper button[data-state='complete']").count()
    session.check(
        "success.stepper",
        f"完成页 {expected_steps} 个步骤全部为完成态",
        done == expected_steps,
        f"{done}/{expected_steps}",
    )
    session.check(
        "success.current",
        "完成页没有 aria-current 步骤",
        page.locator("#stepper [aria-current='step']").count() == 0,
    )
    session.check(
        "success.actions-hidden",
        "完成页隐藏表单操作栏",
        page.locator("#actions").get_attribute("hidden") is not None,
    )
    wait_percent(page, 100)
    session.check("success.percent", "完成页进度为 100%", True)
    session.check(
        "success.focus",
        "完成页将焦点移到标题",
        page.evaluate("document.activeElement && document.activeElement.id") == "successTitle",
    )
    session.check(
        "success.storage",
        "提交后清除本机草稿",
        page.evaluate("localStorage.getItem('wuling-camp-draft-v1')") is None,
    )
    session.check(
        "success.hash",
        "提交后 URL 标记为 #complete",
        page.evaluate("location.hash") == "#complete",
        page.evaluate("location.hash"),
    )
    session.check(
        "success.save-status",
        "提交后状态提示草稿已清除",
        "已提交" in page.locator("#saveText").inner_text(),
        page.locator("#saveText").inner_text(),
    )


def run_load_and_validation(session: Session, browser, url: str, base_origin: str):
    ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
    page = ctx.new_page()
    session.attach(page, base_origin)
    fresh(page, url)
    session.check(
        "load.title",
        "页面加载并显示题目标题",
        "山野三日" in page.title() and page.locator(".step-title").inner_text() == "选择营期",
    )
    session.check(
        "load.steps",
        "个人报名默认显示 5 步",
        page.locator("#stepper button").count() == 5,
    )
    session.check(
        "load.initial-percent",
        "初始加权进度为 0%",
        page.locator("#ringPercent").inner_text() == "0",
    )
    session.check(
        "load.initial-meta",
        "初始必填项为 0 / 12",
        page.locator("#progressMeta").inner_text() == "已填 0 / 12 个必填项",
        page.locator("#progressMeta").inner_text(),
    )
    session.check(
        "load.aria-current",
        "初始步骤条只标记第 1 步为 aria-current",
        page.locator("#stepper [aria-current='step']").count() == 1
        and page.locator("#stepper [aria-current='step']").first.get_attribute("data-step-id")
        == "session",
    )
    session.check(
        "load.future-disabled",
        "尚未到达的 4 个步骤按钮为 disabled",
        page.locator("#stepper button:disabled").count() == 4,
        f"disabled={page.locator('#stepper button:disabled').count()}",
    )
    session.check(
        "load.no-overflow-1440",
        "1440 宽无整页横向溢出",
        page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
    )
    session.check(
        "load.progressbar-aria",
        "进度环提供 progressbar 角色与数值",
        page.locator("#ring").get_attribute("role") == "progressbar"
        and page.locator("#ring").get_attribute("aria-valuemin") == "0"
        and page.locator("#ring").get_attribute("aria-valuemax") == "100"
        and page.locator("#ring").get_attribute("aria-valuenow") == "0",
    )

    page.locator("#nextBtn").click()
    page.wait_for_selector("#errorSummary:not([hidden])")
    summary = page.locator("#errorSummary").inner_text()
    session.check(
        "validation.empty-next",
        "空表单点击下一步被拦截，摘要列出 2 项错误",
        "还有 2 项需要修正" in summary
        and "请选择一个营期" in summary
        and "请选择报名方式" in summary
        and page.locator(".step-title").inner_text() == "选择营期",
        summary.replace("\n", " | "),
    )
    session.check(
        "validation.focus-first",
        "校验失败后焦点落在第一个无效字段",
        page.evaluate("document.activeElement && document.activeElement.name") == "sessionId",
        page.evaluate("document.activeElement && document.activeElement.name"),
    )
    session.check(
        "validation.stays-0",
        "校验失败不会改变进度",
        page.locator("#ringPercent").inner_text() == "0",
    )

    choose(page, "sessionId", "A")
    wait_percent(page, 10)
    session.check(
        "progress.session-only",
        "只选营期时为 10%（1 / 12 必填项）",
        page.locator("#progressMeta").inner_text() == "已填 1 / 12 个必填项",
        page.locator("#progressMeta").inner_text(),
    )
    choose(page, "registrationType", "individual")
    wait_percent(page, 21)
    session.check(
        "progress.individual-session",
        "选完营期与个人报名为 21%（2 / 12）",
        page.locator("#progressMeta").inner_text() == "已填 2 / 12 个必填项"
        and page.locator("#ring").get_attribute("aria-valuenow") == "21"
        and "加权完成度 21%" in (page.locator("#ring").get_attribute("aria-valuetext") or ""),
        page.locator("#progressMeta").inner_text(),
    )

    next_step(page, "营员信息")
    session.check(
        "navigation.next",
        "有效下一步进入第 2 步",
        page.locator("#stepCounter").inner_text() == "第 2 / 5 步"
        and page.locator("#stepper [aria-current='step']").get_attribute("data-step-id")
        == "camper",
    )
    session.check(
        "navigation.focus-title",
        "切换步骤后焦点移到步骤标题",
        page.evaluate("document.activeElement && document.activeElement.id") == "stepTitle",
    )
    page.wait_for_function(
        "() => (document.getElementById('liveStatus')?.textContent || '').includes('第 2 步')"
    )
    session.check(
        "navigation.live",
        "步骤切换通过 live region 播报",
        "营员信息" in page.locator("#liveStatus").inner_text(),
    )

    page.locator("#f-camperName").fill("A")
    page.locator("#f-camperAge").fill("7")
    page.wait_for_timeout(450)
    session.check(
        "progress.invalid-not-counted",
        "无效姓名与年龄不计入进度，仍为 21%",
        page.locator("#ringPercent").inner_text() == "21"
        and page.locator("#progressMeta").inner_text() == "已填 2 / 12 个必填项",
        page.locator("#progressMeta").inner_text(),
    )
    page.locator("#nextBtn").click()
    page.wait_for_selector("#errorSummary:not([hidden])")
    summary = page.locator("#errorSummary").inner_text()
    session.check(
        "validation.camper-summary",
        "营员步骤校验报告 2 项错误并停留",
        "还有 2 项需要修正" in summary
        and page.locator(".step-title").inner_text() == "营员信息",
    )
    session.check(
        "validation.inline-errors",
        "姓名与年龄都显示带 id 的行内错误",
        page.locator("#err-camperName").count() == 1
        and page.locator("#err-camperAge").count() == 1,
    )
    session.check(
        "validation.aria-invalid",
        "无效字段设置 aria-invalid",
        page.locator("#f-camperName").get_attribute("aria-invalid") == "true"
        and page.locator("#f-camperAge").get_attribute("aria-invalid") == "true",
    )
    session.check(
        "validation.error-focus",
        "校验失败聚焦第一个无效字段 camperName",
        page.evaluate("document.activeElement && document.activeElement.name") == "camperName",
    )

    page.locator("#f-camperName").fill("林小满")
    page.wait_for_function("() => !document.getElementById('err-camperName')")
    session.check(
        "validation.inline-clears",
        "修正姓名后该字段错误即时移除，年龄错误仍在",
        page.locator("#err-camperAge").count() == 1
        and "还有 1 项需要修正" in page.locator("#errorSummary").inner_text(),
        page.locator("#errorSummary").inner_text().replace("\n", " | "),
    )
    wait_percent(page, 33)
    page.locator("#f-camperAge").fill("11")
    wait_percent(page, 44)
    page.wait_for_function("() => document.getElementById('errorSummary').hidden")
    session.check(
        "validation.summary-clears",
        "修正全部错误后错误摘要自动隐藏",
        True,
    )
    session.check(
        "progress.camper-fixed",
        "营员信息完整后为 44%（4 / 12）",
        page.locator("#progressMeta").inner_text() == "已填 4 / 12 个必填项",
        page.locator("#progressMeta").inner_text(),
    )
    ctx.close()


def run_individual_submit(session: Session, browser, url: str, base_origin: str):
    ctx = browser.new_context(
        viewport={"width": 1440, "height": 1000}, accept_downloads=True
    )
    page = ctx.new_page()
    session.attach(page, base_origin)
    fresh(page, url)

    choose(page, "sessionId", "A")
    choose(page, "registrationType", "individual")
    wait_percent(page, 21)
    next_step(page, "营员信息")
    fill_camper(page)
    wait_percent(page, 44)
    next_step(page, "监护人信息")
    fill_guardian(page)
    wait_percent(page, 70)
    session.check(
        "guardian.progress",
        "监护人 4 项完成后为 70%（8 / 12）",
        page.locator("#progressMeta").inner_text() == "已填 8 / 12 个必填项",
        page.locator("#progressMeta").inner_text(),
    )
    session.check(
        "guardian.select-arrow",
        "自定义下拉箭头按 12×8 像素渲染",
        page.evaluate(
            "getComputedStyle(document.getElementById('f-relationship')).backgroundSize"
        )
        == "12px 8px",
    )
    session.screenshot(page, "guardian-1440")

    page.locator("#f-guardianPhone").fill("123")
    page.locator("#nextBtn").click()
    page.wait_for_selector("#errorSummary:not([hidden])")
    session.check(
        "validation.phone",
        "无效手机号被拦截并聚焦 guardianPhone",
        "请输入以 1 开头的 11 位手机号" in page.locator("#errorSummary").inner_text()
        and page.evaluate("document.activeElement && document.activeElement.name")
        == "guardianPhone",
    )
    page.locator("#f-guardianPhone").fill("13800138000")
    page.locator("#nextBtn").click()
    wait_step(page, "健康与装备")
    page.wait_for_timeout(80)

    choose(page, "rental", "yes")
    page.wait_for_selector("#shirtField:not([hidden])")
    session.check(
        "health.release-shirt",
        "选择租借后出现上衣尺码字段",
        page.locator("#shirtField").is_visible()
        and page.locator("#f-shirtSize").get_attribute("required") is not None,
    )
    page.locator("#f-shirtSize").select_option("M")
    page.locator("#f-diet").select_option("素食")
    page.locator("#f-healthNote").fill("花粉过敏，需携带抗过敏药。")
    page.wait_for_function(
        "() => document.getElementById('noteCount').textContent.trim() === '13 / 200'"
    )
    wait_percent(page, 86)
    session.check(
        "health.conditional-progress",
        "租借尺码计入后为 86%（11 / 13）",
        page.locator("#progressMeta").inner_text() == "已填 11 / 13 个必填项",
        page.locator("#progressMeta").inner_text(),
    )
    session.check(
        "health.note-counter",
        "健康说明字数计数器随输入更新",
        page.locator("#noteCount").inner_text() == "13 / 200",
    )
    next_step(page, "确认提交")
    session.screenshot(page, "confirm-1440")
    summary_text = page.locator(".summary-grid").inner_text()
    session.check(
        "confirm.summary",
        "确认页汇总营期、营员、监护人、装备与饮食",
        all(
            value in summary_text
            for value in [
                "第一营期",
                "个人报名",
                "林小满",
                "林岚",
                "13800138000",
                "lin@example.com",
                "租借营地装备",
                "素食",
            ]
        ),
        summary_text.replace("\n", " | ")[:300],
    )

    page.locator("#nextBtn").click()
    page.wait_for_selector("#errorSummary:not([hidden])")
    session.check(
        "confirm.errors",
        "未勾选确认时提交被拦截并列出 2 项",
        "还有 2 项需要修正" in page.locator("#errorSummary").inner_text()
        and page.locator(".step-title").inner_text() == "确认提交",
    )
    page.locator('input[name="confirmInfo"]').check()
    wait_percent(page, 93)
    page.locator('input[name="confirmRisk"]').check()
    wait_percent(page, 100)
    page.wait_for_function("() => document.getElementById('errorSummary').hidden")
    session.check(
        "confirm.complete",
        "两项确认完成后进度为 100%，错误摘要消失",
        page.locator("#progressMeta").inner_text() == "已填 13 / 13 个必填项",
        page.locator("#progressMeta").inner_text(),
    )

    with page.expect_download() as download_info:
        page.locator("#nextBtn").click()
        page.wait_for_selector(".success-title")
        page.wait_for_timeout(500)
        session.screenshot(page, "success-1440")
        completion_and_submit_checks(session, page, 5)
        page.locator("#downloadReceipt").click()
    download = download_info.value
    filename = download.suggested_filename
    receipt_path = session.artifact_dir / f"receipt-individual-{session.browser_name}.svg"
    download.save_as(str(receipt_path))
    svg_text = receipt_path.read_text(encoding="utf-8")
    session.check(
        "receipt.filename",
        "回执文件名含 WL 回执编号",
        bool(re.match(r"wuling-camp-receipt-WL-[A-Z2-9]{6}\.svg$", filename)),
        filename,
    )
    code = re.search(r"WL-[A-Z2-9]{6}", page.locator(".code-pill").inner_text()).group(0)
    receipt_checks(
        session,
        svg_text,
        {
            "code": code,
            "includes": [
                ("camper", "林小满"),
                ("session", "第一营期"),
                ("guardian", "林岚"),
            ],
            "excludes": [("team", "队伍：")],
        },
        session.artifact_dir,
    )

    page.locator("#restartBtn").click()
    wait_step(page, "选择营期")
    wait_percent(page, 0)
    session.check(
        "restart.reset",
        "开始新的报名恢复到第 1 步与 0%",
        page.locator("#stepper button").count() == 5
        and page.locator("#progressMeta").inner_text() == "已填 0 / 12 个必填项"
        and page.locator("#actions").get_attribute("hidden") is None
        and page.locator(".wizard-title").inner_text() == "填写营员信息"
        and page.evaluate("localStorage.getItem('wuling-camp-draft-v1')") is None,
    )
    ctx.close()


def run_group_branch(session: Session, browser, url: str, base_origin: str):
    ctx = browser.new_context(
        viewport={"width": 1440, "height": 1000}, accept_downloads=True
    )
    page = ctx.new_page()
    session.attach(page, base_origin)
    fresh(page, url)

    choose(page, "sessionId", "B")
    choose(page, "registrationType", "group")
    wait_percent(page, 18)
    session.check(
        "group.steps",
        "集体报名显示 6 步，初始进度 18%",
        page.locator("#stepper button").count() == 6
        and page.locator("#stepTotal").inner_text() == "6"
        and page.locator("#progressMeta").inner_text() == "已填 2 / 14 个必填项",
        page.locator("#progressMeta").inner_text(),
    )
    next_step(page, "营员信息")
    fill_camper(page)
    wait_percent(page, 38)
    next_step(page, "监护人信息")
    fill_guardian(page)
    wait_percent(page, 60)
    next_step(page, "健康与装备")
    choose(page, "rental", "no")
    page.locator("#f-diet").select_option("无特殊要求")
    wait_percent(page, 74)
    next_step(page, "队伍成员")
    session.check(
        "group.team-step",
        "集体报名在健康与装备后进入队伍成员步骤",
        page.locator("#stepper button").count() == 6
        and page.locator("#stepper [aria-current='step']").get_attribute("data-step-id")
        == "team",
    )
    page.locator("#f-teamName").fill("松针小队")
    page.locator("#f-teamSize").select_option("3")
    page.wait_for_function("() => document.querySelectorAll('#teamMembers input').length === 2")
    session.check(
        "team.dynamic-rows",
        "队伍人数为 3 时生成 2 个其他成员输入框",
        page.locator("#teamMembers input").count() == 2,
    )
    page.locator('#teamMembers input[name="teamMember0"]').fill("陈一")
    page.locator('#teamMembers input[name="teamMember1"]').fill("陈一")
    page.wait_for_timeout(450)
    session.check(
        "team.duplicate-not-counted",
        "重名成员不计入完成度（81%）",
        page.locator("#ringPercent").inner_text() == "81",
        page.locator("#ringPercent").inner_text(),
    )
    page.locator("#nextBtn").click()
    page.wait_for_selector("#errorSummary:not([hidden])")
    session.check(
        "team.duplicate-errors",
        "重名提交被拦截，两个字段都显示重复错误",
        "还有 2 项需要修正" in page.locator("#errorSummary").inner_text()
        and page.locator("#err-teamMember0").count() == 1
        and page.locator("#err-teamMember1").count() == 1
        and page.locator(".step-title").inner_text() == "队伍成员",
    )
    page.locator('#teamMembers input[name="teamMember1"]').fill("周舟")
    page.wait_for_function("() => !document.getElementById('err-teamMember0')")
    session.check(
        "team.duplicate-clears-both",
        "修正一个重名后两个成员错误都即时移除",
        page.locator("#err-teamMember0").count() == 0
        and page.locator("#err-teamMember1").count() == 0
        and page.locator("#errorSummary").is_hidden(),
    )
    wait_percent(page, 88)
    session.check(
        "team.progress",
        "3 人队伍补齐后为 88%（14 / 16，未确认前）",
        page.locator("#progressMeta").inner_text() == "已填 14 / 16 个必填项",
        page.locator("#progressMeta").inner_text(),
    )
    page.locator("#nextBtn").click()
    wait_step(page, "确认提交")
    wait_percent(page, 88)
    session.check(
        "group.before-confirm",
        "确认页初始为 88%（14 / 16，6 步）",
        page.locator("#progressMeta").inner_text() == "已填 14 / 16 个必填项"
        and page.locator("#stepper button").count() == 6,
        page.locator("#progressMeta").inner_text(),
    )
    page.locator('input[name="confirmInfo"]').check()
    wait_percent(page, 94)
    page.locator('input[name="confirmRisk"]').check()
    wait_percent(page, 100)
    with page.expect_download() as download_info:
        page.locator("#nextBtn").click()
        page.wait_for_selector(".success-title")
        page.wait_for_timeout(500)
        session.screenshot(page, "group-success-1440")
        completion_and_submit_checks(session, page, 6)
        page.locator("#downloadReceipt").click()
    download = download_info.value
    receipt_path = session.artifact_dir / f"receipt-group-{session.browser_name}.svg"
    download.save_as(str(receipt_path))
    svg_text = receipt_path.read_text(encoding="utf-8")
    code = re.search(r"WL-[A-Z2-9]{6}", page.locator(".code-pill").inner_text()).group(0)
    receipt_checks(
        session,
        svg_text,
        {
            "code": code,
            "includes": [
                ("team-name", "松针小队"),
                ("team-members", "陈一、周舟"),
                ("session", "第二营期"),
            ],
            "excludes": [("email", "lin@example.com")],
        },
        session.artifact_dir,
    )
    ctx.close()


def run_draft_and_history(session: Session, browser, url: str, base_origin: str):
    ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
    page = ctx.new_page()
    session.attach(page, base_origin)
    fresh(page, url)

    choose(page, "sessionId", "A")
    choose(page, "registrationType", "individual")
    next_step(page, "营员信息")
    page.locator("#f-camperName").fill("林小满")
    saved = wait_saved(page)
    session.check(
        "draft.saved-indicator",
        "输入后自动保存并显示时间",
        bool(re.match(r"已保存 \d{2}:\d{2}$", saved)),
        saved,
    )
    draft = page.evaluate("JSON.parse(localStorage.getItem('wuling-camp-draft-v1'))")
    session.check(
        "draft.storage",
        "草稿写入当前步骤、第 2 步与姓名",
        draft["version"] == 1
        and draft["currentStepId"] == "camper"
        and draft["maxReachedId"] == "camper"
        and draft["answers"]["camperName"] == "林小满",
        json.dumps(draft, ensure_ascii=False)[:200],
    )

    page.reload(wait_until="networkidle")
    page.wait_for_selector(".step-title")
    wait_step(page, "营员信息")
    session.check(
        "draft.restore-step",
        "刷新后恢复到第 2 步",
        page.locator("#stepper [aria-current='step']").get_attribute("data-step-id")
        == "camper",
    )
    session.check(
        "draft.restore-value",
        "刷新后恢复已填姓名",
        page.locator("#f-camperName").input_value() == "林小满",
    )
    session.check(
        "draft.restore-status",
        "刷新后提示已恢复草稿",
        page.locator("#saveText").inner_text().startswith("已恢复草稿"),
        page.locator("#saveText").inner_text(),
    )
    wait_percent(page, 33)

    page.go_back()
    wait_step(page, "选择营期")
    page.wait_for_timeout(120)
    session.check(
        "history.back",
        "浏览器后退回到第 1 步且保留数据",
        page.evaluate("location.hash") == "#session"
        and page.locator('input[name="sessionId"]:checked').get_attribute("value") == "A"
        and page.locator('input[name="registrationType"]:checked').get_attribute("value")
        == "individual",
    )
    page.go_forward()
    wait_step(page, "营员信息")
    page.wait_for_timeout(120)
    session.check(
        "history.forward",
        "浏览器前进回到第 2 步且输入保留",
        page.evaluate("location.hash") == "#camper"
        and page.locator("#f-camperName").input_value() == "林小满",
    )

    page.locator("#clearDraftBtn").click()
    page.wait_for_timeout(80)
    session.check(
        "draft.clear-armed",
        "清空草稿需要二次确认",
        page.locator("#clearDraftBtn").inner_text() == "再点一次确认",
    )
    page.locator("#clearDraftBtn").click()
    wait_step(page, "选择营期")
    wait_percent(page, 0)
    session.check(
        "draft.clear-done",
        "二次确认后清空草稿并回到第 1 步",
        page.locator("#saveText").inner_text() == "草稿已清空"
        and page.locator("#progressMeta").inner_text() == "已填 0 / 12 个必填项"
        and page.evaluate("localStorage.getItem('wuling-camp-draft-v1')") is None
        and page.locator("#clearDraftBtn").inner_text() == "清空草稿",
    )
    ctx.close()


def run_branch_switch(session: Session, browser, url: str, base_origin: str):
    ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
    page = ctx.new_page()
    session.attach(page, base_origin)
    fresh(page, url)

    choose(page, "sessionId", "A")
    choose(page, "registrationType", "group")
    next_step(page, "营员信息")
    fill_camper(page)
    next_step(page, "监护人信息")
    fill_guardian(page)
    next_step(page, "健康与装备")
    choose(page, "rental", "no")
    page.locator("#f-diet").select_option("无特殊要求")
    next_step(page, "队伍成员")
    session.check(
        "branch.at-team",
        "集体报名可到达队伍成员步骤",
        page.locator("#stepper button").count() == 6,
    )

    page.locator('button[data-step-id="session"]').click()
    wait_step(page, "选择营期")
    choose(page, "registrationType", "individual")
    page.wait_for_timeout(200)
    session.check(
        "branch.removes-team",
        "改回个人报名后队伍步骤移除，剩 5 步",
        page.locator("#stepper button").count() == 5
        and page.locator('button[data-step-id="team"]').count() == 0
        and page.locator("#stepTotal").inner_text() == "5",
    )
    session.check(
        "branch.reachability",
        "切换到个人报名后确认步骤重新变为不可达",
        page.locator('button[data-step-id="confirm"]').is_disabled()
        and not page.locator('button[data-step-id="health"]').is_disabled(),
    )
    page.locator('button[data-step-id="health"]').click()
    wait_step(page, "健康与装备")
    page.wait_for_timeout(150)
    session.check(
        "branch.forward-validates",
        "点击已到达的健康步骤会校验并跳转",
        page.evaluate("location.hash") == "#health"
        and page.locator("#stepper [aria-current='step']").get_attribute("data-step-id")
        == "health",
    )
    ctx.close()


def run_keyboard_aria(session: Session, browser, url: str, base_origin: str):
    ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
    page = ctx.new_page()
    session.attach(page, base_origin)
    fresh(page, url)

    if session.browser_name == "webkit":
        # WebKit/Safari's default tab order skips links until the user enables
        # "Tab to highlight each item"; focus() still verifies the control.
        page.locator(".skip-link").focus()
        page.wait_for_timeout(280)
    else:
        page.keyboard.press("Tab")
        page.wait_for_timeout(280)
    focused = page.evaluate(
        "document.activeElement ? document.activeElement.className : ''"
    )
    session.check(
        "a11y.skip-link-tab",
        "跳过链接可接收键盘焦点（Chromium/Firefox 为 Tab 首焦点；WebKit 用 focus 验证）",
        "skip-link" in focused,
        focused,
    )
    skip_visible = page.evaluate(
        "(() => { const s = getComputedStyle(document.querySelector('.skip-link')); return s.transform; })()"
    )
    session.check(
        "a11y.skip-link-visible",
        "跳过链接获得焦点时可见",
        page.locator(".skip-link").bounding_box()["y"] >= 0,
        skip_visible,
    )
    page.keyboard.press("Enter")
    page.wait_for_timeout(150)
    session.check(
        "a11y.skip-focus-main",
        "跳过链接把焦点移到 main 且不破坏步骤 URL",
        page.evaluate("document.activeElement && document.activeElement.id") == "main"
        and page.evaluate("location.hash") == "#session",
    )

    choose(page, "sessionId", "A")
    choose(page, "registrationType", "individual")
    page.locator("#nextBtn").focus()
    page.keyboard.press("Enter")
    wait_step(page, "营员信息")
    page.wait_for_timeout(120)
    session.check(
        "keyboard.enter-next",
        "键盘 Enter 激活下一步",
        page.evaluate("document.activeElement && document.activeElement.id") == "stepTitle",
    )
    session.check(
        "keyboard.stepper-arrow",
        "步骤条方向键可移动焦点",
        page.evaluate(
            """(() => {
                const a = document.querySelector('button[data-step-id="session"]');
                a.focus();
                a.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true}));
                return document.activeElement && document.activeElement.dataset.stepId;
            })()"""
        )
        == "camper",
    )
    page.evaluate(
        """document.querySelector('button[data-step-id="session"]').focus()"""
    )
    page.keyboard.press("ArrowRight")
    session.check(
        "keyboard.stepper-arrow-real",
        "真实 ArrowRight 在步骤条中移动焦点",
        page.evaluate("document.activeElement && document.activeElement.dataset.stepId")
        == "camper",
    )
    page.keyboard.press("ArrowLeft")
    page.keyboard.press("Enter")
    wait_step(page, "选择营期")
    session.check(
        "keyboard.stepper-enter",
        "步骤按钮可用 Enter 返回上一步",
        page.evaluate("location.hash") == "#session",
    )

    page.locator("#nextBtn").focus()
    page.keyboard.press("Enter")
    wait_step(page, "营员信息")
    page.wait_for_timeout(80)
    page.locator("#nextBtn").focus()
    page.keyboard.press("Enter")
    page.wait_for_selector("#errorSummary:not([hidden])")
    session.check(
        "keyboard.validation-focus",
        "键盘提交无效步骤后聚焦第一个错误字段",
        page.evaluate("document.activeElement && document.activeElement.name")
        == "camperName",
    )
    session.check(
        "aria.required",
        "必填字段保留 HTML required 与关联 label",
        page.locator("#f-camperName").get_attribute("required") is not None
        and page.locator('label[for="f-camperName"]').count() == 1,
    )
    session.check(
        "aria.describedby",
        "年龄输入关联提示文本",
        "hint-camperAge" in (page.locator("#f-camperAge").get_attribute("aria-describedby") or ""),
    )
    session.check(
        "aria.stepper-labels",
        "步骤按钮带步骤状态的可读名称",
        all(
            "第" in (button.get_attribute("aria-label") or "")
            for button in page.locator("#stepper button").all()
        ),
    )
    ctx.close()


def run_reduced_motion(session: Session, browser, url: str, base_origin: str):
    ctx = browser.new_context(
        viewport={"width": 1440, "height": 1000}, reduced_motion="reduce"
    )
    page = ctx.new_page()
    session.attach(page, base_origin)
    fresh(page, url)
    choose(page, "sessionId", "A")
    choose(page, "registrationType", "individual")
    page.wait_for_timeout(50)
    session.check(
        "motion.no-count-up",
        "减少动态时进度数值立即到 21%",
        page.locator("#ringPercent").inner_text() == "21",
        page.locator("#ringPercent").inner_text(),
    )
    duration = page.evaluate(
        "getComputedStyle(document.querySelector('.step-body')).animationDuration"
    )
    session.check(
        "motion.minimal",
        "减少动态时步骤进场动画缩短到 0.01ms 级",
        "*" not in duration and float(duration.replace("s", "")) <= 0.001,
        duration,
    )
    pulse = page.evaluate(
        "getComputedStyle(document.querySelector('.step-btn.is-current .node'), '::after').animationName"
    )
    session.check(
        "motion.no-pulse",
        "减少动态时当前步骤脉冲动画关闭",
        pulse == "none",
        pulse,
    )
    ctx.close()


def run_responsive(session: Session, browser, url: str, base_origin: str):
    for width, height in [(1440, 1000), (1024, 900), (768, 900), (390, 844)]:
        ctx = browser.new_context(viewport={"width": width, "height": height})
        page = ctx.new_page()
        session.attach(page, base_origin)
        fresh(page, url)
        overflow = page.evaluate(
            "document.documentElement.scrollWidth - window.innerWidth"
        )
        session.check(
            f"responsive.{width}.no-overflow",
            f"{width} 宽无整页横向溢出",
            overflow <= 1,
            f"overflow={overflow}",
        )
        offenders = page.evaluate(
            """(() => {
                const out = [];
                for (const el of document.querySelectorAll('body *')) {
                    const style = getComputedStyle(el);
                    if (style.display === 'none' || style.visibility === 'hidden') continue;
                    const rect = el.getBoundingClientRect();
                    if (rect.width > 0 && (rect.right > window.innerWidth + 1 || rect.left < -1)) {
                        out.push((el.id ? '#' + el.id : el.tagName.toLowerCase()) + '.' + el.className);
                    }
                }
                return out.slice(0, 6);
            })()"""
        )
        session.check(
            f"responsive.{width}.inside",
            f"{width} 宽没有可见元素越出视口",
            len(offenders) == 0,
            json.dumps(offenders, ensure_ascii=False),
        )
        flow = page.evaluate("getComputedStyle(document.querySelector('.stepper')).gridAutoFlow")
        session.check(
            f"responsive.{width}.stepper",
            f"{width} 宽步骤条方向为 {'纵向' if width <= 720 else '横向'}",
            flow == ("row" if width <= 720 else "column"),
            flow,
        )
        session.screenshot(page, f"step-1-{width}")
        ctx.close()


def run_console_integrity(session: Session):
    session.check(
        "global.console-clean",
        "全部测试页面无 console error 与 pageerror",
        not session.console_errors and not session.page_errors,
        " | ".join((session.console_errors + session.page_errors)[:3]),
    )
    session.check(
        "global.no-external-requests",
        "全部测试页面无外部网络请求",
        not session.external_requests,
        " | ".join(session.external_requests[:3]),
    )
    session.check(
        "global.no-bad-responses",
        "全部测试页面没有 4xx/5xx 响应",
        not session.bad_responses,
        " | ".join(session.bad_responses[:3]),
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:4210/")
    parser.add_argument(
        "--browser", choices=["chromium", "firefox", "webkit"], default="chromium"
    )
    parser.add_argument("--chrome", default=None)
    parser.add_argument("--output", default=str(ROOT / "qa-results.json"))
    parser.add_argument("--artifacts", default=str(ROOT / "artifacts"))
    args = parser.parse_args()

    base_origin = f"{urlsplit(args.url).scheme}://{urlsplit(args.url).netloc}"
    artifacts = Path(args.artifacts)
    artifacts.mkdir(parents=True, exist_ok=True)
    output = Path(args.output)

    session = Session(args.browser, artifacts)
    started = time.time()
    with sync_playwright() as pw:
        browser = launch(pw, args.browser, args.chrome)
        try:
            for name, runner in [
                ("load-and-validation", run_load_and_validation),
                ("individual-submit", run_individual_submit),
                ("group-branch", run_group_branch),
                ("draft-and-history", run_draft_and_history),
                ("branch-switch", run_branch_switch),
                ("keyboard-and-aria", run_keyboard_aria),
                ("reduced-motion", run_reduced_motion),
                ("responsive", run_responsive),
            ]:
                try:
                    runner(session, browser, args.url, base_origin)
                except Exception as error:  # keep other cases running
                    session.fail(
                        f"case.{name}",
                        f"用例 {name} 未出现异常",
                        f"{type(error).__name__}: {error}",
                    )
            run_console_integrity(session)
        finally:
            browser.close()

    failed = [row for row in session.rows if not row["ok"]]
    payload = {
        "url": args.url,
        "browser": args.browser,
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "duration_seconds": round(time.time() - started, 2),
        "total": len(session.rows),
        "passed": len(session.rows) - len(failed),
        "failed": len(failed),
        "results": session.rows,
    }
    output.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
        newline="\n",
    )
    print(
        f"\n{args.browser}: {payload['passed']}/{payload['total']} passed, "
        f"{payload['failed']} failed in {payload['duration_seconds']}s"
    )
    print(f"Results: {output}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
