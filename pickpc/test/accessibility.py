"""Run a local axe-core audit in the same isolated browser harness as browser.py."""

from pathlib import Path

from playwright.sync_api import expect

ROUTES = "home auto build check notebooks parts radar prices sim saved setup extra device upgrade market rank brands lab learn coverage".split()
STATES = [
    "home:装机顾问",
    "home:搜索配件",
    "device:先看一台演示样机",
    "prices:第二份报价",
    "prices:我的到手价",
    "setup:本机核价记录",
    "home:第一次装机？跟着做三步",
    "home:主流涨跌榜",
    "prices:多店比价",
    "prices:来源与覆盖",
    "check:试一份完整报价",
    "sim:预算压力测试:留 200 元",
    "sim:历史回放",
    "sim:持有成本",
    "sim:现在买还是等",
    "radar:多平台与二手模拟",
    "upgrade:试一台旧主机",
]
SCANNER = """async()=> {
 const audit = await window.axe.run(document, {
   runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}
 })
 return {
   version:audit.testEngine.version,
   violations:audit.violations.map(r=>[r.id,r.impact,r.nodes.length,
     r.nodes.slice(0,3).map(n=>[n.target.join(' '),n.failureSummary.slice(0,180)])]),
   manual:audit.incomplete.length
 }
}"""


def audit(page, root):
    page.add_init_script(path=Path(__file__).resolve().parents[1] / "node_modules/axe-core/axe.min.js")
    page.route(
        "**/*",
        lambda route: (
            route.continue_() if route.request.url.startswith((root, "blob:", "data:")) else route.abort()
        ),
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:150]))
    total = failed = manual = 0
    version = ""
    for width, dark in [(1366, False), (390, True)]:
        page.set_viewport_size({"width": width, "height": 890})
        page.goto(root + "#home")
        expect(page.locator("main")).to_be_visible()
        if dark:
            page.get_by_role("button", name="切换明暗模式", exact=True).click()
            expect(page.locator("html")).to_have_class("dark")
        for entry in ROUTES + STATES:
            if page.locator("dialog").count():
                page.keyboard.press("Escape")
            route, *buttons = entry.split(":")
            page.goto(root + "#" + route)
            expect(page.locator("main.page-" + route)).to_be_visible()
            expect(page.locator("main h1").first).to_be_visible()
            for name in buttons:
                if name == "本机核价记录":
                    page.locator(".syncLog summary").click()
                elif name == "主流涨跌榜":
                    page.locator(".marketBrief summary").click()
                else:
                    if name in ("第二份报价", "来源与覆盖", "持有成本", "现在买还是等"):
                        if not page.get_by_role("button", name=name, exact=True).first.is_visible():
                            label = "更多工具" if route == "prices" else "更多分析"
                            page.get_by_role("button", name=label + " +", exact=True).click()
                    page.get_by_role("button", name=name, exact=True).first.click()
            if entry.endswith("模拟"):
                expect(page.locator(".offers button")).to_have_count(4)
            page.mouse.move(1, 1)
            page.wait_for_timeout(180)
            if route == "device":
                # Check actual hit targets, including toolbar overlap after a viewport change.
                page.evaluate("() => document.fonts.ready")
                target = page.locator(".deviceHeading button")
                expect(target).to_be_visible()
                assert target.evaluate("""e=>{
                  const r=e.getBoundingClientRect();
                  return r.height>=44 && r.width>=44 && [4,r.height/2,r.height-4].every(y =>
                    e.contains(document.elementFromPoint(r.left+r.width/2,r.top+y)));
                }"""), "旧机升级按钮有遮挡"
            result = page.evaluate(SCANNER)
            total += 1
            version = result["version"]
            manual += result["manual"]
            if entry.endswith("跟着做三步"):
                page.get_by_role("button", name="结束引导", exact=True).click()
            for rule in result["violations"]:
                print("A11Y_FAIL", width, entry, rule, flush=True)
                failed += 1
            if page.evaluate("document.documentElement.scrollWidth>innerWidth+1"):
                print("OVERFLOW", width, entry, flush=True)
                failed += 1
        print("A11Y_SCREEN", width, len(ROUTES) + len(STATES), flush=True)
    if failed or errors:
        raise AssertionError((failed, errors))
    print("A11Y_PASS", total, "axe-core", version, "manual-review flags", manual, flush=True)
