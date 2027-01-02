"""Self-contained browser tests. Creates a fresh profile and empty temporary DB."""

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def checks(page, root, t, scratch):
    errors = []
    count = 0

    def verify(test, desc):
        nonlocal count
        if not test:
            raise AssertionError(desc)
        count += 1
        print(count, desc, flush=True)

    def click(n):
        if n in ("第二份报价", "来源与覆盖", "持有成本", "现在买还是等"):
            if not page.get_by_role("button", name=n, exact=True).first.is_visible():
                group = "更多工具" if n in ("第二份报价", "来源与覆盖") else "更多分析"
                page.get_by_role("button", name=group + " +", exact=True).click()
        page.get_by_role("button", name=n, exact=True).first.click()

    def loc(q):
        return page.locator(q)

    def response(r):
        if r.status >= 400:
            errors.append(("http", r.status, r.url))

    page.on("pageerror", lambda e: errors.append(("script", str(e)[:120])))
    page.on("response", response)
    page.on("console", lambda m: errors.append(("console", m.text[:120])) if m.type == "error" else None)
    page.route(
        "**/*", lambda r: r.continue_() if r.request.url.startswith((root, "blob:", "data:")) else r.abort()
    )

    def nav(k):
        page.goto(root + "#" + k)
        page.wait_for_timeout(320)

    def close():
        loc('dialog [aria-label="关闭"]').click()
        expect(loc("dialog")).to_have_count(0)

    def save(title):
        click("保存配置")
        loc("dialog input").fill(title)
        loc("dialog button.primary").click()
        expect(loc("dialog")).to_have_count(0)
        page.wait_for_timeout(540)

    def amount():
        return int(re.sub(r"[^\d]", "", loc(".bill .costbar strong").inner_text()))

    try:
        page.goto(root)
        expect(loc(".wish")).to_be_visible()
        verify(loc(".watch").count() == 4, "首页有真实行情入口")
        verify(
            loc(".watch .dateLine").count() == 4
            and all("较 " in x.inner_text() for x in loc(".watch .dateLine").all()),
            "行情卡片注明各自参照日",
        )
        verify(
            "上次有价日" in loc(".lineTitle").first.inner_text()
            and all("隔" in item.inner_text() for item in loc(".watch .dateLine").all()),
            "各型号标注具体观察间隔",
        )
        # Batch movement, reduced motion and a real WebGL context loss.
        verify("渠道批次" in loc(".marketBrief").inner_text(), "首页标明报价批次和核对时间")
        loc(".marketBrief summary").click()
        verify(loc(".briefGrid tbody tr").count() == 10, "展开行情可逐类核对变化")
        page.set_viewport_size({"width": 390, "height": 890})
        loc(".marketBrief summary").click()
        loc(".marketBrief summary").click()
        expect(loc(".estimate > button")).to_be_in_viewport(ratio=1)
        page.wait_for_function("""() => document.querySelector('.estimate > button').getBoundingClientRect().top
              >= document.querySelector('header').getBoundingClientRect().bottom""")
        for width in (320, 390, 768, 1366):
            page.set_viewport_size({"width": width, "height": 840})
            verify(
                page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),
                f"{width} 行情明细无横向溢出",
            )
        with page.expect_download() as download:
            click("保存离线简报")
        brief = download.value.path().read_text("utf8")
        verify(
            "电脑配件渠道变动" in brief and "<script" not in brief and "diannaobaojia.com/p/" in brief,
            "只读简报带公开价和来源且无脚本",
        )
        click("降价")
        verify(
            loc(".tape .briefItem").count() > 0 and loc(".tape .rise").count() == 0, "按降幅筛选且方向一致"
        )
        loc(".categoryToggle").filter(has_text="处理器").click()
        verify(
            all("处理器" in r.inner_text() for r in loc(".tape .briefItem").all()), "选择处理器后只看处理器"
        )
        click("处理器 ×")
        click("待核")
        verify("30.0%" in loc(".tape").inner_text(), "异常波动单列复核")
        with page.expect_download() as export:
            click("导出批次差异")
        changes = json.loads(export.value.path().read_bytes())
        verify(
            len(changes["rows"]) == sum(v for k, v in changes["totals"].items() if k != "flat")
            and "desk" not in changes,
            "批次差异对账无个人数据",
        )
        loc(".marketBrief summary").click()
        verify(
            loc("#siteNav a:not(.smallNav)").all_text_contents() == ["装机", "查价", "决策"],
            "三组主导航，保留独立路由",
        )
        page.set_viewport_size({"width": 390, "height": 844})
        expect(loc(".estimateInfo .moneyValue")).to_be_visible()
        page.set_viewport_size({"width": 1366, "height": 840})
        trial_price = loc(".estimateInfo strong").inner_text()
        click("第一次装机？跟着做三步")
        verify("1 / 3" in loc(".tourSteps").inner_text(), "新手可以进入引导")
        click("生成配置")
        expect(loc(".rig canvas")).to_be_visible(timeout=20000)
        verify("2 / 3" in loc(".tourSteps").inner_text(), "生成后继续引导看清单")
        verify(trial_price == loc(".bill .costbar strong").inner_text(), "默认首页试配与清单合计相同")
        page.set_viewport_size({"width": 390, "height": 844})
        click("3D 整机")
        canvas = loc(".rig canvas")
        expect(canvas).to_be_visible()
        verify(canvas.evaluate("e=>getComputedStyle(e).touchAction") == "pan-y", "窄屏画布默认允许纵向滚动")
        click("开启旋转")
        verify(canvas.evaluate("e=>getComputedStyle(e).touchAction") == "none", "手动切换到旋转")
        click("结束旋转")
        canvas.evaluate("e=>e.dispatchEvent(new Event('webglcontextlost',{cancelable:true}))")
        expect(loc(".flatRig")).to_be_visible()
        verify("平面预览" in loc(".toast").inner_text(), "丢失 WebGL 上下文显式降级")
        page.set_viewport_size({"width": 1366, "height": 840})
        click("下一步，核对每件价格")
        expect(loc(".ledgerTotal")).to_be_visible()
        verify("3 / 3" in loc(".tourSteps").inner_text(), "最后一步核对报价")
        click("完成并保存配置")
        expect(loc("dialog")).to_be_visible()
        verify("保存" in loc("dialog").inner_text(), "新手最后一步直达另存，不自动写入")
        close()
        nav("home")
        # Read-only price inspection, safe export, budget pressure and undo.
        click("核对报价")
        expect(loc(".ledgerTotal")).to_be_visible()
        baseline = loc(".ledgerTotal").inner_text()
        verify(loc(".entry").count() == 8 and "¥" in baseline, "按待买件显示渠道合计")
        loc(".entry button.moneyLine").first.click()
        verify(
            loc(".lineMore a").first.get_attribute("href").startswith("https://diannaobaojia.com/p/cpu-")
            and loc(".lineMore .quotePair").count() >= 1,
            "处理器保留原条目和第二份标价",
        )
        with page.expect_download() as receipt:
            click("导出核价单")
        summary = Path(receipt.value.path()).read_text("utf8")
        verify(
            "渠道参考价" in summary and summary.count("diannaobaojia.com/p/") == 8 and baseline in summary,
            "逐项导出来源编号与未税说明",
        )
        click("第二份报价")
        page.get_by_label("查找第二份报价").fill("14600KF")
        expect(loc(".quotePair")).to_have_count(2)
        verify(
            {x.inner_text() for x in loc(".otherQuotes .pack").all()} == {"散片", "原盒"}, "包装分栏不混算"
        )
        page.get_by_label("查找第二份报价").fill("")
        page.get_by_label("第二份报价品类").select_option("hdd")
        verify(
            "未标报价日期" in loc(".otherQuotes").inner_text()
            and "¥" not in loc(".quotePair .other").inner_text(),
            "无日期来源仅可查看链接",
        )
        click("多店比价")
        verify(
            not loc(".winner").count() and "还缺" in loc(".orderPending").inner_text(), "缺门店报价不拼渠道价"
        )
        columns = [[665, 4750, 430, 1140, 615, 255, 83, 106], [710, 4630, 480, 1150, 605, 268, 79, 125]]
        for index, amounts in enumerate(columns):
            loc(".orderRow:not(.orderHead)").first.locator("input").nth(index).evaluate(
                """(el,text)=>{const data=new DataTransfer();data.setData('text/plain',text);
                el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));}""",
                "\r\n".join(map(str, amounts)),
            )
        expect(loc(".winner strong")).to_contain_text("8,044")
        verify(not loc(".splitControls").count(), "导入两列金额，确认可拆之前只算一家买齐")
        loc(".splitConfirm input").check()
        page.get_by_label("每多一家额外开销").fill("30")
        verify(
            "7,940" in loc(".winner").inner_text()
            and "104" in loc(".winner").inner_text()
            and loc(".orderLines").count() == 2,
            "分店成本包含额外费用并给出节省额",
        )
        with page.expect_download() as split_order:
            click("下载采购草稿")
        order = Path(split_order.value.path()).read_text("utf8")
        verify("店铺 A" in order and "店铺 B" in order and "7,940" in order, "分店采购草稿含两家拆分及合计")
        page.get_by_label("每多一家额外开销").fill("134")
        verify(
            loc(".orderLines").count() == 1 and "8,044" in loc(".winner").inner_text(),
            "拆单成本抵消优惠时优先单店",
        )
        click("来源与覆盖")
        click("多店比价")
        verify(
            page.get_by_label("第1家处理器到手价").input_value() == "665", "切换核价页内部选项可保留临时试填"
        )
        click("来源与覆盖")
        verify(loc("button.sourceLine").count() == 10, "十类价格覆盖可查")
        baseline_doc = json.loads((ROOT.parent / "docs/price-baselines.json").read_text("utf8"))
        if baseline_doc["different"] > 0:
            loc(".compareAudit summary").click()
            expect(loc("button.auditProduct")).to_have_count(baseline_doc["different"])
            row = baseline_doc["rows"][0]
            loc("button.auditProduct").first.click()
            expect(loc("dialog .basisNotice")).to_be_visible()
            info = loc("dialog .basisNotice").inner_text()
            verify(row["previousDay"] in info and "上一报价" in info, "逐笔展示来源差异，实际报价日优先")
            close()
        click("逐件核价")
        click("留出 200 元，还够买吗？")
        expect(loc(".stressPlot")).to_be_visible()
        verify(
            page.get_by_label("预留费用").input_value() == "200"
            and "超出预算" in loc(".storyHead").first.inner_text(),
            "核价进入压力测试时带入预留金额",
        )
        chart = loc(".stressPlot [role=slider]")
        chart.press("End")
        verify(baseline in loc(".readout").inner_text(), "方向键可查看最新共同报价日")
        chart.press("Home")
        verify(chart.get_attribute("aria-valuenow") == "1", "键盘可回到首日")
        click("不预留")
        verify(not loc(".option .primary").count(), "预算有余不推荐换件")
        page.get_by_label("预留费用").fill("8000")
        verify(
            "须小于" in loc(".pressure").inner_text() and not loc(".stressPlot").count(),
            "非法预留不沿用上一次图表",
        )
        click("留 200 元")
        click("设到价提醒")
        expect(loc(".watchAction")).to_contain_text("已设提醒")
        verify(loc(".option .swapRow").count() == 1, "目标价独立保存，换件仍需主动采用")
        click("采用这份备选")
        expect(loc(".bill")).to_be_visible()
        verify(loc(".bill .costbar strong").inner_text() != baseline, "采用同日对比备选改变采购价")
        click("撤销")
        verify(loc(".bill .costbar strong").inner_text() == baseline, "压力测试换件可撤销")
        nav("home")
        page.get_by_label("补充需求").fill("8000 元 2K 游戏 白色海景房 32GB内存")
        click("生成配置")
        expect(loc(".bill .costbar")).to_be_visible()
        verify(
            0 < amount() <= 8000
            and any(x in loc(".bill").inner_text() for x in ("AP202", "GT502", "小映像", "S920", "S980")),
            "需求约束与合价",
        )
        expect(loc(".rig canvas")).to_have_count(1, timeout=16000)
        click("拆解主机")
        click("合上侧板")
        verify(
            loc("canvas").evaluate("e=>e.width>270") and "重新组装" in loc(".rigCtl").first.inner_text(),
            "WebGL 拆解与侧板",
        )
        save("验收 A")
        old = amount()
        gpu_cost = int(re.sub(r"[^\d]", "", loc(".billrow").nth(1).locator(".val b").inner_text()))
        loc(".billrow").nth(1).get_by_text("标为已有").click()
        verify(amount() == old - gpu_cost and "已持有" in loc(".bill").inner_text(), "复用显卡扣款")
        click("导出")
        with page.expect_download() as held:
            click("分享 JSON")
        document = json.loads(Path(held.value.path()).read_bytes())
        verify(
            document["owned"]["gpu"] == document["items"]["gpu"] and "stores" not in document,
            "分享保留复用件标记且不含个人报价",
        )
        click("撤销")
        verify(amount() == old, "撤销还原")
        click("导出")
        with page.expect_download() as got:
            click("分享 JSON")
        js = Path(got.value.path()).read_bytes()
        chosen_case = json.loads(js)["items"]["case"]
        rules = json.loads((ROOT / "data/rules.json").read_text("utf8"))
        verify(
            rules[chosen_case]["white"] and rules[chosen_case]["style"] == "glass",
            "校验实际导出配置的白色海景房属性",
        )
        verify(len(json.loads(js)["items"]) == 8, "导出完整配置")
        click("导出")
        with page.expect_download() as got:
            click("长图 PNG")
        verify(Path(got.value.path()).read_bytes()[:4] == b"\x89PNG", "生成长图")
        click("导出")
        with page.expect_download() as card:
            click("配置卡 PNG")
        with Image.open(card.value.path()) as photo:
            verify(photo.size == (1200, 630), "生成 1200 × 630 的配置卡")
        click("导出")
        with page.expect_download() as book:
            click("Excel 表格")
        import openpyxl

        file_path = scratch / "export-test.xlsx"
        book.value.save_as(file_path)
        wt = openpyxl.load_workbook(file_path, read_only=True, data_only=False)
        ws = wt.active
        cells = list(ws.values)
        verify(
            cells[-3][4] == "=SUM(E2:E9)" and sum(e[4] for e in cells[1:-3]) == old, "Excel 行数、金额与公式"
        )
        wt.close()
        nav("check")
        loc("input[type=file]").set_input_files(file_path)
        expect(loc(".model select")).to_have_count(8)
        verify(all(x.input_value() for x in loc(".model select").all()), "真实表格回导")
        nav("build")
        expect(loc(".bill .costbar")).to_be_visible()
        click("模拟加预算")
        verify("实际" in loc(".simgrid").inner_text() or "省下" in loc(".simgrid").inner_text(), "增量分析")
        verify(loc(".decisionSteps button").count() >= 1, "预算曲线标出可行价格")
        before = loc(".simgrid .graph").get_attribute("aria-valuenow")
        loc(".simgrid .graph").focus()
        page.keyboard.press("Home")
        verify(
            loc(".simgrid .graph").get_attribute("aria-valuenow") == "1" and before is not None,
            "键盘查看预算曲线",
        )
        click("历史回放")
        verify(loc(".graph").count() > 0, "整机历史交集")
        graph = loc(".graph[role=slider]").first
        first_day = loc("main select").first.locator("option:checked").inner_text()
        verify(first_day in graph.get_attribute("aria-valuetext"), "回放选中日期和图表游标一致")
        page.set_viewport_size({"width": 360, "height": 810})
        page.wait_for_timeout(270)
        graph.press("End")
        graph.press("Enter")
        last_day = loc("main select").first.locator("option:checked").inner_text()
        verify(
            "持平" in loc("main").inner_text() and "变动 ¥0" not in loc("main").inner_text(),
            "同日回放显示持平",
        )
        verify(
            last_day != first_day and last_day in graph.get_attribute("aria-valuetext"),
            "方向键与回车可选择另一条价格记录",
        )
        for key in ("Home", "End"):
            graph.press(key)
            page.wait_for_timeout(70)
            verify(
                graph.evaluate("""e=>{const label=e.querySelector('.graphlabel').getBoundingClientRect();
              const svg=e.querySelector('svg'); const frame=e.getBoundingClientRect()
              return Math.abs(svg.viewBox.baseVal.width-svg.clientWidth)<1.5 &&
                label.left>=frame.left-2&&label.right<=frame.right+2&&
                parseFloat(getComputedStyle(svg.querySelector('text')).fontSize)>=12}"""),
                "窄屏图表字号与两端提示 " + key,
            )
        page.set_viewport_size({"width": 1440, "height": 900})
        verify(not loc("#simMore").is_visible(), "新手默认收起长期成本分析")
        click("持有成本")
        verify("每天" in loc("main").inner_text(), "持有成本")
        click("现在买还是等")
        verify("平衡点" in loc("main").inner_text(), "等待成本")
        nav("check")
        with page.expect_response(lambda r: r.url.endswith("/api/ocr"), timeout=45000) as ocr:
            loc("input[type=file]").set_input_files(ROOT.parent / "docs" / "examples" / "export.png")
        expect(loc(".model select")).to_have_count(8, timeout=12000)
        verify(
            ocr.value.status == 200 and len([x for x in loc(".model select").all() if x.input_value()]) == 8,
            "长图 OCR 样例回读八项",
        )
        click("试一份完整报价")
        verify(len([x for x in loc(".model select").all() if x.input_value()]) == 8, "完整报价自动匹配八项")
        verify("需调整" not in loc(".grade").inner_text(), "独立评估报价，不串工作台外观要求")
        draft = page.get_by_label("商家配置", exact=True)
        total = page.get_by_label("商家总价", exact=True)
        sample_text = draft.input_value()
        sample_total = total.input_value()
        expect(loc(".billMath")).to_contain_text("分项合计与商家总价一致")
        verify(
            loc(".sampleFlag").count() == 1 and not loc(".invoiceCheck").get_by_text("带到多店比价").count(),
            "公开渠道练习单不能直接充当商家报价",
        )
        draft.fill("\n".join(sample_text.splitlines()[:-1]))
        click("识别型号")
        verify(
            total.input_value() == "" and "高出" not in loc(".costbar").inner_text(), "新报价不沿用上一张总价"
        )
        draft.fill("商家报价 单号20261229\nCPU i5-12400F\n电源 750W\n总价 7999")
        click("识别型号")
        verify(total.input_value() == "7999", "单号不作总价")
        click("生成商家询价单")
        letter = page.get_by_label("发送前核对询价单").input_value()
        verify("750W" in letter and "20261229" not in letter and "电源" in letter, "询价单保留待核型号")
        click("查看备选")
        expect(loc(".bill .costbar")).to_be_visible()
        verify(
            amount() <= 7999 and page.get_by_label("调整预算金额").input_value() == "7999",
            "查看备选并重新核价",
        )
        loc('.billrow [title="替换显卡"]').click()
        known = loc("dialog .rankrow").count()
        page.get_by_label("仅有规则").uncheck()
        verify(
            loc("dialog .rankrow").count() > known or loc("dialog").get_by_text("显示更多").count(),
            "取消仅有规则后可查未核型号",
        )
        close()
        nav("home")
        for q, off in [("没有光追需求", "不要求光追"), ("没有WiFi需求", "不要求无线")]:
            page.get_by_label("补充需求").fill("预算8000元，2K游戏，" + q)
            verify(off in loc(".needPreview").inner_text(), q + "按不要求处理")
        draft_wish = "预算8000元，2K游戏，RGB灯效，要好看一点"
        page.get_by_label("补充需求").fill(draft_wish)
        expect(loc(".unhandled")).to_contain_text("RGB灯效")
        click("生成配置")
        expect(loc(".actionPrompt .outline")).to_be_focused()
        page.keyboard.press("Escape")
        expect(loc(".actionPrompt")).to_have_count(0)
        verify(page.get_by_label("补充需求").input_value() == draft_wish, "取消忽略后保留需求原文")
        click("生成配置")
        click("忽略后继续")
        expect(loc(".priorWish")).to_be_visible()
        loc(".priorWish summary").click()
        verify(draft_wish in loc(".priorWish").inner_text(), "生成后可查看未删改输入")
        click("重新编辑")
        expect(page.get_by_label("用文字填写装机需求")).to_have_value(draft_wish)
        click("重置")
        nav("home")
        page.get_by_label("补充需求").fill("预算七千，玩游戏")
        click("生成配置")
        expect(loc(".bill .costbar")).to_be_visible()
        verify(
            amount() <= 7000 and page.get_by_label("调整预算金额").input_value() == "7000",
            "中文七千按七千计算",
        )
        nav("home")
        page.get_by_label("整机预算", exact=True).fill("6000")
        page.get_by_label("补充需求").fill("预算八千 游戏")
        click("生成配置")
        verify(loc(".budgetChoice").is_visible() and not loc(".bill").count(), "两个预算冲突时停下确认")
        loc(".budgetChoice .outline").click()
        click("生成配置")
        expect(loc(".bill .costbar")).to_be_visible()
        verify(amount() <= 6000, "采用表单预算时没有被文字覆盖")
        nav("check")
        click("试试模糊报价")
        verify(any(not i.input_value() for i in loc(".model select").all()), "模糊报价留空")
        verify(
            "暂不可评分" in loc(".grade").inner_text()
            and "发现冲突" not in loc(".grade").inner_text()
            and "必须配独立显卡" not in loc("main").inner_text()
            and not loc(".breakdown").count(),
            "未确认型号不当作缺卡冲突，也不展示总分",
        )
        loc(".drop textarea").fill("CPU i5-12400F，主板 华硕PRIME B650M-K (D5)，总价 7999 元")
        click("识别型号")
        verify("LGA1700" in loc(".warning").first.inner_text(), "单行混合报价识别冲突")
        nav("auto")
        click("重置")
        page.get_by_label("调整预算金额").fill("500")
        expect(loc(".blank")).to_be_visible()
        verify("当前条件下没有" in loc(".blank").inner_text(), "预算不足提示")
        click("重置")
        nav("home")
        page.get_by_label("补充需求").fill(
            "预算 25000，2K游戏，含显示器 180Hz，2TB固态，4T机械盘，240 水冷，64GB内存"
        )
        click("生成配置")
        expect(loc(".bill .costbar")).to_be_visible()
        verify(
            "64 GB" in loc(".bill").inner_text()
            and "4 TB" in loc(".bill").inner_text()
            and amount() <= 25000,
            "双条内存和独立机械盘合价",
        )
        expect(loc(".fitLegend")).to_contain_text("240 mm")
        click("建议风道")
        verify("绿色进风" in loc(".rigLabel").inner_text(), "水冷和风道示意")
        click("导出")
        with page.expect_download() as book:
            click("Excel 表格")
        file_path = scratch / "extended-list.xlsx"
        book.value.save_as(file_path)
        for title, term in [("替换机箱", "PA401 木艺版"), ("替换显卡", "GAMING TRIO")]:
            loc('[title="' + title + '"]').first.click()
            loc("dialog input[type=search]").first.fill(term)
            safe_only = loc("dialog").get_by_label("仅看兼容")
            expect(safe_only).to_be_checked()
            if term == "GAMING TRIO":
                expect(loc("dialog").get_by_text("换成这款", exact=True)).to_have_count(0)
            safe_only.uncheck()
            loc("dialog").get_by_text("换成这款", exact=True).first.click()
        expect(loc(".fitLegend")).to_contain_text("超出 23 mm")
        price_before = amount()
        original = {r.get_attribute("data-kind"): r.get_attribute("data-sku") for r in loc(".billrow").all()}
        click("查看少换件方案")
        page.get_by_label("额外保留的配件").select_option("gpu")
        verify(
            "换机箱" in loc(".repair .sum").inner_text() and loc(".repair .change").count() == 1,
            "保留显卡时只换机箱",
        )
        click("试装预览")
        expect(loc(".trialNote")).to_be_visible()
        verify(
            "超出" not in loc(".fitLegend").inner_text() and amount() == price_before,
            "试装显示新余量但不修改清单金额",
        )
        click("返回原方案")
        verify("超出 23 mm" in loc(".fitLegend").inner_text(), "退出试装恢复原始碰撞")
        click("采用此方案")
        expect(loc(".repair")).to_have_count(0)
        after = {r.get_attribute("data-kind"): r.get_attribute("data-sku") for r in loc(".billrow").all()}
        verify(
            [k for k in original if original[k] != after.get(k)] == ["case"]
            and not loc(".fitLegend .collision").count(),
            "应用后其余九件不变且碰撞消失",
        )
        click("撤销")
        verify(
            "超出 23 mm" in loc(".fitLegend").inner_text() and amount() == price_before,
            "撤销同时还原空间和价格",
        )
        click("撤销")
        click("撤销")
        nav("check")
        loc("input[type=file]").set_input_files(file_path)
        expect(loc(".model select")).to_have_count(10)
        verify(
            any(x.input_value().endswith("-x2") for x in loc(".model select").all()), "64 GB 导出回导保留数量"
        )
        nav("auto")
        click("重置")
        save("验收 B")
        nav("saved")
        verify("版本对照" in loc("main").inner_text(), "双版本对照")
        page.reload()
        expect(page.get_by_text("验收 A", exact=True).first).to_be_visible()
        verify(page.get_by_text("验收 B", exact=True).count() > 0, "刷新后版本仍在")
        loc('[title="删除此版本"]').first.click()
        loc(".actionPrompt .primary").click()
        click("撤销删除")
        verify(loc('[title="删除此版本"]').count() == 2, "删除后五秒内从提示恢复原版本")
        nav("build")
        page.get_by_label("调整预算金额").fill("30000.25")
        verify(loc(".billBudget input[type=range]").input_value() == "30000.25", "工作台高预算精确到分")
        page.get_by_label("调整预算金额").fill("15000")
        expect(loc(".bill .costbar strong")).to_have_text("¥14,889")
        verify("2TB" in loc(".bill").inner_text(), "一万五千元均衡档使用两 TB 固态")
        page.get_by_label("调整预算金额").fill("20000")
        expect(loc(".surplus")).to_contain_text("固态从 2 TB 升至 4 TB")
        verify(
            amount() == 16869 and "光追 55.5" in loc(".surplus").inner_text(),
            "两万元扩容并明列性能档光追与容量取舍",
        )
        loc(".surplus button").first.click()
        verify(amount() == 18089, "两万元切换性能档后金额和显卡一起更新")
        click("均衡")
        page.get_by_label("调整预算金额").fill("8000")
        page.set_viewport_size({"width": 390, "height": 844})
        expect(loc(".mobileTabs")).to_be_visible()
        box = loc(".billrow").nth(3).bounding_box()
        verify(box["y"] + box["height"] <= loc(".billFoot").bounding_box()["y"], "手机首屏四件硬件完整可见")
        page.set_viewport_size({"width": 1366, "height": 840})
        nav("sim")
        click("预算变化")
        click("+2000")
        verify("34.5%" in loc(".simgrid .guide").first.inner_text(), "游戏加预算默认选择帧率提升")
        click("均衡对比")
        verify("1,810" in loc(".simgrid .guide").first.inner_text(), "均衡差价独立保留")
        nav("stress")
        expect(loc(".coverageNote")).to_contain_text("27 / 67")
        verify("固态硬盘" in loc(".coverageNote").inner_text(), "压力测试标明限制记录数量的配件")
        nav("parts")
        loc(".category button").filter(has_text="内存").click()
        baseline_rows = loc(".filters small.push").inner_text()
        loc(".filters").get_by_label("有商家比价记录").check()
        reduced = loc(".filters small.push").inner_text()
        page.get_by_label("最高价", exact=True).fill("1")
        expect(loc(".filters small.push")).to_have_text("0 条")
        click("清除筛选")
        verify(
            not loc(".filters input:checked").count()
            and reduced != baseline_rows
            and loc(".filters small.push").inner_text() == baseline_rows,
            "清空内存筛选后同时清除商家标记并恢复原列表",
        )
        nav("coverage")
        expect(loc(".dailyGrid li")).to_have_count(14)
        verify(loc(".dailyGrid .absent").count() == 4, "近14天缺失日期明示，不补价")
        click("当前清单")
        expect(loc("main")).to_contain_text("27 个共同报价日")
        verify(
            loc(".dailyStats").get_by_text("0 款", exact=True).count() == 3,
            "清单覆盖的3、7、14天连续性独立展示",
        )
        click("全库")
        page.set_viewport_size({"width": 1280, "height": 800})
        verify(
            loc(".coverageGrid").evaluate("e => e.scrollWidth <= e.clientWidth + 1"),
            "1280 像素桌面完整显示厂商与全部品类",
        )
        page.set_viewport_size({"width": 390, "height": 844})
        verify(
            loc(".coverageGrid").evaluate(
                "e => e.scrollWidth > e.clientWidth && document.documentElement.scrollWidth <= innerWidth"
            ),
            "手机端仅厂商表内部横滚",
        )
        page.set_viewport_size({"width": 1366, "height": 840})
        page.get_by_label("按厂商查询").fill("蓝宝石")
        expect(loc(".coverageGrid tbody tr")).to_have_count(1)
        verify("蓝宝石" in loc(".coverageGrid tbody").inner_text(), "无数据厂商保留缺口")
        nav("saved")
        # Replay real exported lists against the receiving browser's own prices.
        demos = ROOT.parent / "docs" / "examples"
        for filename, expected, owned in [
            ("01-八千元游戏主机", 8, 0),
            ("02-显卡过长", 10, 0),
            ("03-只换显卡", 8, 7),
        ]:
            sample = demos / (filename + ".json")
            obj = json.loads(sample.read_bytes())
            loc("main input[type=file]").set_input_files(sample)
            expect(loc(".billrow").first).to_be_visible()
            click("导出")
            with page.expect_download() as downloaded:
                click("分享 JSON")
            repeated = json.loads(downloaded.value.path().read_bytes())
            verify(
                obj == repeated and len(obj["items"]) == expected and len(obj["owned"]) == owned,
                filename + " 导入再分享时保留型号、预算和已有标记",
            )
            if filename.startswith("02"):
                expect(loc(".fitLegend")).to_contain_text("超出 23 mm")
            nav("saved")

        def import_share(value):
            loc("main input[type=file]").set_input_files(
                {"name": "reuse.json", "mimeType": "application/json", "buffer": json.dumps(value).encode()}
            )

        # A small CPU swap must not be rounded up to a full-machine budget.
        swap = json.loads((demos / "01-八千元游戏主机.json").read_bytes())
        swap["items"]["cpu"] = "cpu-20ab800960"
        swap["owned"] = {k: v for k, v in swap["items"].items() if k != "cpu"}
        swap.update(budget=490.25, use=1)
        import_share(swap)
        cap = page.get_by_label("调整预算金额")
        expect(cap).to_have_value("490.25")
        verify(
            amount() == 485 and "5.25" in loc(".costbar").inner_text(),
            "已有七件时保留低于五百元的新增预算和分角",
        )
        verify("沿用原显卡，无需再买" in loc(".bill").inner_text(), "复用显卡不显示零占比")
        cap.fill("490.50")
        cap.press("Tab")
        verify(float(cap.input_value()) == 490.5, "小额升级修改预算后不跳回整机下限")
        nav("sim")
        click("预算变化")
        loc(".page-sim input[type=number]").first.fill("0")
        expect(loc("main")).to_contain_text("新预算 ¥490.5")
        verify("当前预算 ¥490.5" in loc("main").inner_text(), "零差额模拟不把小额预算提高到五百")
        nav("saved")
        import_share({**swap, "budget": 490.253})
        expect(loc(".toast")).to_contain_text("分享文件的预算无效")
        verify(loc(".page-saved").is_visible(), "异常分享文件先校验再应用，保留当前工作台")
        loc("input[type=file]").set_input_files(
            {"name": "recipe.json", "mimeType": "application/json", "buffer": js}
        )
        expect(loc(".billrow").first).to_be_visible()
        verify(
            loc('.billrow[data-kind="case"]').get_attribute("data-sku") == chosen_case,
            "分享配置重新导入后机箱编号一致",
        )
        nav("parts")
        loc('.catalogrow button[title="收藏"]').first.click()
        for i in [0, 1]:
            loc('.catalogrow button[title="加入对比"]').nth(i).click()
        loc(".floatcompare button").first.click()
        verify(loc("dialog table thead th").count() == 3, "两件硬件参数对比")
        close()
        nav("market")
        loc(".markethead button.product").click()
        verify(loc("dialog .graph").count() == 1, "单品价格历史")
        loc("dialog input[type=number]").first.fill("99999")
        click("保存提醒")
        close()
        nav("saved")
        verify("已经达到目标价" in loc("main").inner_text(), "目标价提醒")
        nav("device")
        click("先看一台演示样机")
        expect(loc(".deviceLine").first).to_be_visible()
        verify("演示样机" in loc("main").inner_text(), "硬件报告演示有来源")
        loc(".deviceLine select").first.select_option(index=1)
        click("用已确认的配件试算升级")
        expect(loc(".deviceLine")).to_have_count(0)
        verify(sum(bool(i.input_value()) for i in loc(".rankrow select").all()) == 1, "只带入手动确认型号")
        verify(
            "未选" in loc(".partialAdvice").inner_text() and not loc(".metricLine").count(),
            "仅确认一个旧件时不估算升级收益",
        )
        nav("upgrade")
        click("试一台旧主机")
        verify(
            loc(".paths .model").count() == 6 and "带到工作台" in loc("main").inner_text(),
            "完整旧机可比较六条升级范围",
        )
        verify(
            "只换显卡" in loc(".routeHead").inner_text()
            and "7 件" in loc(".routeHead").inner_text()
            and "显存" in loc(".warnLine").inner_text(),
            "帧率方案明示复用件数与显存取舍",
        )
        page.get_by_label("保留显卡", exact=True).check()
        verify("只换显卡" not in loc(".routeHead").inner_text(), "勾选必须保留后不再换显卡")
        page.get_by_label("新增预算金额").fill("0")
        verify(
            "先留着" in loc(".unchanged").inner_text() and not loc(".offerBox").count(),
            "零新增预算不鼓励购买",
        )
        page.get_by_label("新增预算金额").fill("3500")
        loc(".paths summary").click()
        loc(".paths .routePick").first.click()
        plan_cost = loc(".routeHead strong").inner_text()
        click("带到工作台")
        expect(loc(".bill .costbar strong")).to_have_text(plan_cost)
        verify("已持有" in loc(".bill").inner_text(), "确认升级后工作台仅计新增金额")
        click("撤销")
        nav("lab")
        click("PCIe 5.0")
        verify("61.1 FPS" in loc("main").inner_text(), "实测数据切换")
        click("两卡对照")
        verify(
            loc(".slotCompare").count() == 2 and "综合参考" in loc("main").inner_text(), "清单内双显卡对照"
        )
        nav("extra")
        loc('button:has-text("预留")').first.click()
        verify("已选" in loc("main").inner_text(), "外设预留")
        verify(
            page.get_by_label("键盘到手价").input_value() == "" and "待询价" in loc("main").inner_text(),
            "外设没有未经核实的初始金额",
        )
        page.get_by_label("键盘到手价").fill("109.90")
        verify("待询价" not in loc("main").inner_text(), "外设按用户确认价计算")
        nav("home")
        click("切换明暗模式")
        page.wait_for_timeout(600)
        verify(loc("html").evaluate('e=>e.classList.contains("dark")'), "深色模式")
        click("切换明暗模式")
        nav("setup")
        verify("数据" in loc("main").inner_text(), "数据设置")
        with page.expect_download() as template:
            click("下载模板")
        csv_text = template.value.path().read_text("utf-8-sig")
        csv_file = scratch / "qa_personal.csv"
        csv_file.write_text(csv_text, "utf8")
        verify(all(row.split(",")[1] == "" for row in csv_text.splitlines()[1:]), "个人价模板第二列整表为空")
        csv_input = page.get_by_label("个人价格 CSV")
        csv_input.set_input_files(csv_file)
        expect(loc(".toast")).to_contain_text("没有填写")
        csv_file.write_text(csv_text.replace(",,", ",788.25,", 1), "utf8")
        csv_input.set_input_files(csv_file)
        expect(loc(".actionPrompt")).to_contain_text("新增 1 条")
        click("取消")
        csv_input.set_input_files(csv_file)
        click("确认导入")
        expect(loc("main")).to_contain_text("已导入 1 条")
        click("恢复全部渠道价")
        loc(".actionPrompt .primary").click()
        expect(loc("main")).to_contain_text("已恢复全部渠道价")
        verify(True, "单行导入可取消、确认及恢复")
        with page.expect_download() as backup:
            click("导出清单与偏好备份")
        backup_file = scratch / "desk-qa.json"
        backup.value.save_as(backup_file)
        data_copy = json.loads(backup_file.read_text("utf8"))
        data_copy["desk"]["builds"][0]["title"] = "恢复后名称"
        backup_file.write_text(json.dumps(data_copy, ensure_ascii=False), "utf8")
        loc('[aria-label="恢复个人备份文件"]').set_input_files(backup_file)
        loc(".actionPrompt .primary").click()
        page.wait_for_load_state("domcontentloaded")
        page.wait_for_timeout(700)
        nav("saved")
        verify("恢复后名称" in loc("main").inner_text(), "个人备份恢复后版本可查")
        nav("auto")
        click("重置")
        click("本地 AI")
        page.get_by_label("调整预算金额").fill("20000")
        loc(".memoryTool summary").click()
        loc(".memoryTool input").first.fill("32")
        click("设为 24 GB 显存起")
        verify("专业卡" in loc(".toast").first.inner_text(), "工作站卡须明确同意")
        page.get_by_label("也考虑专业卡（裸包）").check()
        click("设为 24 GB 显存起")
        expect(loc(".bill")).to_contain_text("工作站裸包卡")
        verify(amount() <= 20000 and "24GB" in loc(".bill").inner_text(), "模型估算与工作站预算联动")
        click("重置")
        nav("learn")
        click("选购小测")
        click("8 GB 还是 16 GB，以及具体型号")
        verify("答对了" in loc("main").inner_text(), "小测给出原因")
        click("验机核对表")
        loc(".receive input").first.check()
        verify("已核对 1 /" in loc("main").inner_text(), "验机进度随清单记录")
        page.set_viewport_size({"width": 390, "height": 844})
        nav("home")
        click("查看 3D 装机")
        expect(loc(".rig canvas")).to_have_count(1, timeout=16000)
        click("配置清单")
        expect(loc(".bill .costbar")).to_be_in_viewport()
        verify(loc(".billFoot").is_visible(), "小屏首屏显示总价和操作栏")
        click("3D 整机")
        expect(loc(".rig canvas")).to_have_count(1, timeout=16000)
        click("需求")
        expect(loc(".toolpanel")).to_be_visible()
        click("配置清单")
        verify(loc(".bill").is_visible() and not loc(".toolpanel").is_visible(), "小屏需求和清单可往返")
        nav("parts")
        loc(".foldToggle").click()
        verify(loc(".filters select").first.is_visible(), "小屏筛选可展开")
        for width, height in [(1366, 768), (360, 740), (820, 400)]:
            page.set_viewport_size({"width": width, "height": height})
            for k in [
                "home",
                "device",
                "auto",
                "build",
                "parts",
                "market",
                "prices",
                "brands",
                "rank",
                "check",
                "upgrade",
                "sim",
                "saved",
                "setup",
                "extra",
                "lab",
                "learn",
            ]:
                nav(k)
                if k == "home" and width == 360:
                    verify(
                        loc(".watch .mini svg").first.bounding_box()["height"] <= 44,
                        "手机行情迷你图保留紧凑比例",
                    )
                verify(
                    page.evaluate(
                        '()=>document.body.scrollWidth<=innerWidth+1 && document.querySelector("main").innerText.length>35'
                    ),
                    f"{width} {k} 内容与宽度",
                )
        page.set_viewport_size({"width": 1366, "height": 840})
        nav("auto")
        click("重置")
        old_total = amount()
        click("整单核价")
        expect(loc("#extraPricing")).to_have_count(1)
        if not loc("#extraPricing").is_visible():
            click("更多工具 +")
        click("单件查价")
        expect(loc(".plot")).to_be_visible()
        loc(".plot").focus()
        page.keyboard.press("ArrowLeft")
        verify(loc(".tooltip").count() == 1, "原走势图可用方向键查看实际报价")
        if os.environ.get("PICKPC_SHOTS"):
            page.screenshot(path=t / "radar-board.png")
        loc(".priceEvidence summary").click()
        verify("款可回测" in loc(".priceEvidence").inner_text(), "回测覆盖和不足说明")
        loc(".radar form input").first.fill("3399")
        click("记一笔")
        page.get_by_label("成色").select_option(label="二手")
        loc(".radar form input").first.fill("2750")
        click("记一笔")
        verify(loc(".radar").get_by_text("按此价装机").count() == 1, "只有全新个人价可应用")
        loc(".myOffers form details summary").click()
        page.get_by_label("商品标价").fill("3200")
        page.get_by_label("成色").select_option(label="全新")
        page.get_by_label("有效至").fill("2020-01-01")
        page.get_by_label("运费", exact=True).fill("25")
        page.get_by_label("确认可用的补贴和优惠").fill("30")
        click("记一笔")
        verify(
            "3,195" in loc(".myOffers").inner_text() and "已过期" in loc(".myOffers").inner_text(),
            "运费优惠按实价计算并标过期",
        )
        verify(
            loc(".myOffers").get_by_text("按此价装机").count() == 1 and loc(".offerRow").count() == 3,
            "同日同平台多笔保留且过期不参与",
        )
        click("多平台与二手模拟")
        expect(loc(".offers button")).to_have_count(4, timeout=18000)
        click("90天")
        verify(loc(".plot").get_attribute("aria-valuemax") == "90", "团队行情模块四渠道九十日")
        page.get_by_text("7 天模拟外推").click()
        verify(loc(".plot").get_attribute("aria-valuemax") == "97", "原图表与外推七天")
        page.get_by_label("查看模拟平台").select_option(label="闲鱼")
        expect(loc(".plot")).to_have_attribute("aria-valuemax", "90")
        page.get_by_text("允许二手处理器和显卡").click()
        expect(loc(".radar")).to_contain_text("请核对二手件")
        verify(loc(".radar .radGrid section").last.locator(".raditem").count() > 5, "模拟二手选配")
        if os.environ.get("PICKPC_SHOTS"):
            page.screenshot(path=t / "radar-demo.png")
        page.set_viewport_size({"width": 375, "height": 800})
        verify(page.evaluate("document.body.scrollWidth<=innerWidth+1"), "模拟窄屏不溢出")
        page.set_viewport_size({"width": 1366, "height": 840})
        click("我的清单与渠道价")
        expect(loc(".radar")).to_contain_text("暂不排名")
        verify("同条件最低" not in loc(".myOffers").inner_text(), "缺少库存与凭据不会显示最低价")
        verify("闲鱼" not in loc(".radar .costbar").inner_text(), "模拟不写回渠道价")
        click("按此价装机")
        loc(".actionPrompt .primary").click()
        expect(loc(".bill")).to_contain_text("3,399")
        verify(amount() != old_total, "清单报价回填后重算总价")
        page.wait_for_timeout(700)
        page.reload()
        expect(loc(".bill")).to_contain_text("3,399")
        click("整单核价")
        expect(loc("#extraPricing")).to_have_count(1)
        if not loc("#extraPricing").is_visible():
            click("更多工具 +")
        click("单件查价")
        expect(loc(".radar")).to_contain_text("暂不排名")
        verify("同条件最低" not in loc(".myOffers").inner_text(), "重开报价后仍不把缺资料价列为最低")
        verify(loc(".offerRow").count() == 3, "三条个人报价随清单持久化")
        click("多平台与二手模拟")
        expect(loc(".offers button")).to_have_count(4)
        loc(".radar .options input").fill("8000")
        loc(".radGrid section").last.locator("button.primary").click()
        loc(".actionPrompt .primary").click()
        expect(loc(".bill")).to_be_visible()
        verify(amount() <= 8000 and "模拟合计" not in loc(".bill").inner_text(), "模拟转实价重新求解")
        page.get_by_label("调整预算金额").fill("7600")
        expect(page.get_by_label("调整预算金额")).to_have_value("7600")
        loc(".helper").click()
        loc("dialog .modelMeta summary").click()
        click("离线演练")
        click("帮我配一台 8000 元的游戏电脑")
        click("2K 游戏")
        click("已有显示器")
        expect(loc("dialog .stepReadout")).to_be_visible()
        loc("dialog .stepReadout summary").click()
        verify(
            "按条件选配" in loc("dialog").inner_text() and "核对兼容与供电" in loc("dialog").inner_text(),
            "顾问多轮澄清与工具记录",
        )
        verify(loc("dialog").get_by_text("确认修改并重新搭配").is_visible(), "修改前必须确认")
        expect(page.get_by_label("调整预算金额")).to_have_value("7600")
        click("重新提问")
        click("显卡换成 N 卡 16G，看看价格走势")
        verify("2 步" in loc("dialog .stepReadout summary").inner_text(), "换件和价格查询串联")
        close()
        nav("radar")
        loc(".storeBook summary").click()
        with page.expect_download() as inquiry:
            click("下载整单模板")
        import csv
        import io

        rows = list(csv.reader(io.StringIO(Path(inquiry.value.path()).read_text("utf-8-sig"))))
        out = io.StringIO()
        sheet = csv.writer(out)
        sheet.writerow(rows[0])
        for index, r in enumerate(rows[1:]):
            r[3] = "课堂测试店"
            r[7] = str((index + 1) * 100)
            r[11] = "有货"
            sheet.writerow(r)
        sheet_file = scratch / "mock-seller.csv"
        sheet_file.write_text(out.getvalue(), encoding="gb18030", newline="")
        loc('[aria-label="选择门店 CSV"]').set_input_files(sheet_file)
        expect(loc(".quoteList")).to_be_visible()
        verify(
            "课堂测试店" not in loc(".storeDetails").all_inner_texts() and loc(".storeDetails").count() == 0,
            "整单报价预览不自动采用",
        )
        click("确认记录报价")
        expect(loc(".storeDetails")).to_contain_text("全新合计")
        verify(
            "课堂测试店" in loc(".storeDetails").inner_text() and len(rows) > 2, "同店同区域报齐后才展示合计"
        )
        page.keyboard.press("Control+k")
        expect(loc("dialog")).to_be_visible()
        close()
        verify(True, "全局搜索快捷键")
        click("分店买会更省吗？")
        expect(loc(".winner")).to_contain_text("一家买齐")
        verify(
            "课堂测试店" in loc(".orderLines").inner_text()
            and f"{sum(range(1, len(rows))) * 100:,}" in loc(".winner strong").inner_text(),
            "已存全套报价可按同店独立重算",
        )
        click("来源与覆盖")
        with page.expect_download() as packet:
            click("导出公开数据")
        payload = json.loads(Path(packet.value.path()).read_text("utf8"))
        verify(
            len(payload["items"]) == sum(r["total"] for r in payload["audit"]["categories"].values())
            and "课堂测试店" not in str(payload)
            and not {"desk", "stores", "custom", "offerKeys", "ai"}.intersection(payload),
            "公开数据导出不带个人报价、店铺或模型设置",
        )

        click("我的到手价")
        with page.expect_download() as offer_sheet:
            click("下载核价模板")
        items = list(csv.reader(io.StringIO(offer_sheet.value.path().read_text("utf-8-sig"))))
        verify(len(items) == 25 and len(items[0]) == 17, "按十类导出 24 款带核对条件的模板")
        items[1][3:] = [
            "验收虚构门店",
            "杭州",
            "全新",
            "盒装",
            "900",
            "50",
            "6",
            "0",
            "有货",
            "2099-01-01",
            "三年",
            "满 800 元",
            "https://example.org/test",
            "样本-001",
        ]
        example = io.StringIO()
        csv.writer(example).writerows(items[:2])
        loc(".retailBook input[type=file]").set_input_files(
            dict(name="人工核价.csv", mimeType="text/csv", buffer=example.getvalue().encode("utf8"))
        )
        expect(loc(".retailBook .quoteList")).to_contain_text("856")
        verify(
            loc(".retailBook article").filter(has_text="验收虚构门店").count() == 0, "导入预览不会提前写入"
        )
        loc(".retailBook").get_by_role("button", name="确认记录报价").click()
        expect(loc(".retailBook article").filter(has_text="验收虚构门店")).to_contain_text("满 800 元")
        verify(
            "856" in loc(".retailBook article").filter(has_text="验收虚构门店").inner_text(),
            "门店到手价按分计算并显示条件",
        )
        click("来源与覆盖")
        with page.expect_download() as clean_packet:
            click("导出公开数据")
        verify("验收虚构门店" not in clean_packet.value.path().read_text("utf8"), "公开数据不混入门店凭据")

        nav("check")
        draft = page.get_by_label("商家配置", exact=True)
        demo_items = sample_text.splitlines()[1:-1]
        draft.fill(
            "\n".join(
                demo_items
                + [
                    "运费 20元",
                    "装机费 80元",
                    "已确认优惠 50元",
                    "商家总价 " + str(int(float(sample_total)) + 80) + "元",
                ]
            )
        )
        click("识别型号")
        verify(
            "高 ¥30" in loc(".billMath").inner_text() and "待核价" in loc(".grade").inner_text(),
            "明细、费用、优惠与总价对不上时停止显示确定评分",
        )
        page.get_by_label("装机费金额").fill("110")
        verify("分项合计与商家总价一致" in loc(".billMath").inner_text(), "编辑单项后实时复算")
        page.get_by_label("第1行金额", exact=True).fill("12.999")
        verify("请检查金额" in loc(".billMath").inner_text(), "分项价格超过两位小数时拦截")
        sheet = openpyxl.Workbook()
        for row in [
            ["配件", "型号", "单价（元）"],
            ["处理器", "i5-12400F", 598.23],
            ["电源", "650W", 399],
            ["", "总价", 997.23],
        ]:
            sheet.active.append(row)
        buffer = io.BytesIO()
        sheet.save(buffer)
        loc(".drop input[type=file]").set_input_files(
            dict(
                name="带单价.xlsx",
                mimeType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                buffer=buffer.getvalue(),
            )
        )
        expect(loc(".invoiceCheck .billMath")).to_contain_text("997.23")
        verify(
            page.get_by_label("第1行金额", exact=True).input_value() == "598.23",
            "XLSX 按金额表头取值，不把处理器和瓦数当价格",
        )
        draft.fill("\n".join(sample_text.splitlines()[1:]))
        click("识别型号")
        click("带到多店比价")
        loc(".actionPrompt .primary").click()
        expect(loc(".winner")).to_be_visible()
        verify(
            "已核报价" in loc(".orderLines").inner_text()
            and page.get_by_label("第1家处理器到手价").input_value() != "",
            "人工确认的商家单价只进入多店试算草稿",
        )

        # Capability flags are independent: mock the OS and use the actual local OCR API.
        def fake_caps(ocr, device):
            def decorate(route):
                response = route.fetch()
                original = response.json()
                original.update(ocr=ocr, device=device)
                route.fulfill(response=response, json=original)

            return decorate

        endpoint = root + "api/data"
        page.route(endpoint, fake_caps(True, False))
        nav("device")
        page.reload()
        expect(page.get_by_role("button", name="截图或 TXT")).to_be_visible()
        verify(
            ".png" in loc(".probe input[type=file]").get_attribute("accept")
            and "同意并检测本机" not in loc("main").inner_text(),
            "不支持系统检测时仍按 OCR 能力开放识图",
        )
        from PIL import ImageDraw, ImageFont

        png = Image.new("RGB", (1000, 240), "white")
        face = next(
            (
                f
                for f in [
                    r"C:\Windows\Fonts\msyh.ttc",
                    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
                    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                ]
                if Path(f).exists()
            ),
            None,
        )
        font = ImageFont.truetype(face, 44) if face else ImageFont.load_default(size=44)
        draw = ImageDraw.Draw(png)
        draw.text((32, 30), "CPU     i5-12400F", fill="black", font=font)
        draw.text((32, 130), "GPU    RTX 5060", fill="black", font=font)
        buf = io.BytesIO()
        png.save(buf, "PNG")
        with page.expect_response("**/api/ocr", timeout=35000) as response:
            loc(".probe input[type=file]").set_input_files(
                dict(name="sample.png", mimeType="image/png", buffer=buf.getvalue())
            )
        verify(
            "12400" in response.value.json()["text"] and "5060" in response.value.json()["text"],
            "非探测环境截图调用本机 OCR 并读出两个型号",
        )
        page.unroute(endpoint)
        page.route(endpoint, fake_caps(False, True))
        page.reload()
        click("导入图吧报告")
        verify(
            loc(".probe input[type=file]").get_attribute("accept") == ".txt"
            and "选择 TXT" in loc("main").inner_text(),
            "可读硬件但缺少 OCR 时只接收 TXT",
        )
        loc(".probe input[type=file]").set_input_files(
            dict(
                name="board.txt",
                mimeType="text/plain",
                buffer="主板 华硕 PRIME H610M-K D4\n处理器 Intel Core i5-12400F".encode("gb18030"),
            )
        )
        expect(loc(".deviceLine")).to_have_count(2)
        verify("H610M-K" in loc(".deviceLine").first.inner_text(), "图吧 GB18030 报告正常匹配主板")
        page.unroute(endpoint)

        # Reproduce real-price interactions with fixtures, never contacting a storefront in CI.
        def enable_lookup(route):
            response = route.fetch()
            payload = response.json()
            page_catalog.append(payload["updated"])
            payload.update(liveDisabled=False, container=False)
            payload["sync"]["offline"] = False
            route.fulfill(response=response, json=payload)

        calls = []
        link = "https://item.jd.com/123456789.html"

        def fake_live(route):
            req = route.request.post_data_json
            calls.append(req)
            if req.get("url"):
                route.fulfill(json={"url": link, "product": {"title": "测试商品", "offer": None}})
                return
            if req["source"] == "compare":
                route.fulfill(
                    json={
                        "id": req["id"],
                        "channel": {"link": link, "price": 123, "checkedAt": "2026-12-30T13:21:00+08:00"},
                        "pc": {
                            "items": [
                                dict(link=link, price=99, family=True, candidate=req["id"], pack="系列参考")
                            ]
                        },
                        "jd": {"stale": True, "items": [dict(link=link, price=888, candidate=req["id"])]},
                    }
                )
                return
            row = dict(candidate=req["id"], title="浏览器测试专用", link=link, price=723.25)
            block = dict(checkedAt="2026-12-30T13:21:00+08:00", items=[row] if req["source"] == "jd" else [])
            route.fulfill(json={"id": req["id"], req["source"]: block})

        def fake_batch(route):
            if route.request.post_data_json.get("action") == "status":
                return route.fulfill(json={"running": False})
            key = "case-test"
            report = dict(
                catalog=page_catalog[0],
                finished="2026-12-30T23:55:00+08:00",
                merchantModels={key: ["jd"]},
                platformUnion=1,
                pages=2,
                cached=0,
                failed=0,
                platforms={
                    "jd": {"matched": 1, "cards": 2},
                    "pdd": {"matched": 0, "cards": 5, "missingShop": 4},
                },
            )
            route.fulfill(
                json=dict(
                    running=False,
                    report=report,
                    offers={
                        key: [
                            dict(
                                provider="jd",
                                title="浏览器核价样例",
                                url=link,
                                price=135,
                                read=report["finished"],
                            )
                        ]
                    },
                )
            )

        page_catalog = []
        page.route(root + "api/batch-prices", fake_batch)
        page.route(endpoint, enable_lookup)
        page.route(root + "api/live-prices", fake_live)
        nav("radar")
        page.reload()
        expect(loc(".liveQuotes article")).to_have_count(1)
        verify(
            loc(".crumbs").get_by_text("首页").count() == 1
            and loc(".subTabs [aria-current=page]").inner_text() == "实时查价",
            "面包屑与二级导航显示当前位置",
        )
        verify(
            loc("header .tools [aria-label=设置和数据]").count() == 1
            and not loc("button.feedBeacon").count(),
            "顶部只保留一个设置按钮",
        )
        verify(loc(".subRail .subTabs a").count() == 3, "查价分组只保留三个主入口")
        expect(loc(".liveQuotes")).to_contain_text("重新核价")
        expected = {"channel", "supplier", "jd", "east", "zol"}
        if calls[-1]["id"] in json.loads((ROOT / "data/store_links.json").read_bytes()):
            expected.add("store")
        verify({x["source"] for x in calls} == expected, "按型号独立加载来源，绑定商家时增查商品页")
        page.get_by_label("京东商品链接").fill(link)
        click("查链接")
        expect(loc(".linkResult")).to_contain_text("没有可确认的公开价")
        verify(not loc(".linkResult button").count(), "无主商品价格时不可使用其他商品代填")
        click("填入报价")
        loc(".actionPrompt .primary").click()
        expect(page.get_by_label("商品标价", exact=True)).to_have_value("723.25")
        verify(page.get_by_label("报价平台").input_value() == "京东", "确认后只预填报价草稿")
        before_refresh = len(calls)
        click("重新核价")
        expect(loc(".liveQuotes")).to_contain_text("重新核价")
        verify(
            {x["source"] for x in calls[before_refresh:] if x.get("refresh")} == expected, "手动复查全部来源"
        )
        nav("prices")
        click("联网查整单")
        expect(loc(".onlineBill")).to_contain_text("重新查整单")
        expect(loc(".onlineBill")).to_contain_text("外部候选 0 件")
        verify(
            loc(".onlineLine .baseQuote").count() > 0 and "系列参考" in loc(".onlineBill").inner_text(),
            "系列价单列，旧记录和系列价不抬高外部覆盖",
        )
        nav("parts")
        click("机箱")
        page.get_by_label("有商家比价记录").check()
        cards = loc(".catalogrow")
        expect(cards.first).to_be_visible()
        verify(
            cards.count() > 0 and cards.count() == loc(".catalogrow .shopLink button").count(),
            "商家记录筛选后均有核价入口",
        )
        page.set_viewport_size({"width": 390, "height": 844})
        price_button = loc(".catalogrow .shopLink button").first
        expect(price_button).to_be_visible()
        verify(
            page.evaluate("document.documentElement.scrollWidth <= innerWidth"),
            "手机商家入口可见，无横向溢出",
        )
        start = len(calls)
        price_button.click()
        expect(loc(".liveQuotes")).to_contain_text("重新核价")
        page.wait_for_timeout(900)
        verify(any(x.get("cat") == "case" for x in calls[start:]), "比价记录会重新查询当前机箱")
        nav("parts")
        click("机箱")
        click("全库批量核价")
        expect(loc(".scan")).to_contain_text("三平台合计 1 款")
        click("拼多多 0 款")
        verify("4 条缺少店名" in loc(".scan").inner_text(), "样本缺店名不能计作拼多多已核实价格")
        click("京东 1 款")
        loc(".scan details summary").click()
        expect(loc(".scan .offer")).to_have_count(1)
        verify(
            page.evaluate("document.documentElement.scrollWidth <= innerWidth"),
            "手机批量核价可筛选平台且不越界",
        )
        with page.expect_download() as receipt:
            click("导出核价记录")
        saved_report = json.loads(receipt.value.path().read_bytes())
        verify(
            set(saved_report) == {"report", "offers"} and "desk" not in saved_report,
            "只导出公开批次和来源报价",
        )
        # Test a complete buyer journey after resetting the earlier component restrictions.
        page.set_viewport_size({"width": 1366, "height": 850})
        nav("auto")
        click("重置")
        nav("home")
        page.get_by_label("补充需求").fill("预算25000配办公本")
        click("选笔记本")
        expect(loc(".bookPick")).to_be_visible()
        verify(
            page.get_by_label("笔记本预算", exact=True).input_value() == "25000" and not loc(".bill").count(),
            "办公本进入独立整机选购",
        )
        loc(".bookPick .offerList summary").click()
        expect(loc(".bookPick .offerList .quoteLine").first).to_be_visible()
        verify("条报价" in loc(".bookPick .offerList").inner_text(), "首选机型可查看原始报价明细")
        loc(".bookPick").get_by_role("button", name="加入对比", exact=True).click()
        loc(".bookActions .outline").first.click()
        loc(".bookPick").get_by_role("button", name="收藏", exact=True).click()
        expect(loc(".bookComparison")).to_contain_text("最大差价")
        verify(loc(".bookComparison th").count() >= 3, "笔记本横向比较包含两款配置")
        nav("home")
        click("学习办公")
        desktop = page.get_by_label("整机预算", exact=True)
        desktop.fill("150000.25")
        budget_slider = page.get_by_label("调整预算", exact=True)
        expect(budget_slider).to_have_value("150000.25")
        budget_slider.press("ArrowRight")
        expect(desktop).to_have_value("150100.25")
        verify(
            budget_slider.get_attribute("max") == "500000" and desktop.get_attribute("max") == "500000",
            "大额预算自动展开到五十万，键盘调整保留角分",
        )
        desktop.fill("5000")
        page.wait_for_timeout(470)
        low = loc(".estimateInfo strong").inner_text()
        desktop.fill("25000")
        page.wait_for_timeout(470)
        verify(low != loc(".estimateInfo strong").inner_text(), "高预算办公不再停在同一套低配")
        click("生成配置")
        expect(loc(".bill")).to_contain_text("64 GB")
        shade = page.get_by_label("机箱饰面")
        shade.select_option("light")
        page.get_by_label("机箱灯光").evaluate(
            """e=>{e.value='#abcded';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}"""
        )
        nav("notebooks")
        expect(loc(".bookComparison")).to_be_visible()
        nav("build")
        expect(shade).to_have_value("light")
        page.reload()
        expect(page.get_by_label("机箱灯光")).to_have_value("#abcded")
        verify(shade.input_value() == "light", "换页、刷新后保留机箱饰面与灯光")
        save("饰面验收")
        shade.select_option("dark")
        nav("saved")
        loc(".rankrow").filter(has_text="饰面验收").get_by_role("button", name="载入工作台").first.click()
        expect(shade).to_have_value("light")
        verify(page.get_by_label("机箱灯光").input_value() == "#abcded", "保存方案后独立恢复当时的外观")
        nav("auto")
        click("重置")
        nav("home")
        page.get_by_label("补充需求").fill("预算50000，4K游戏，RTX 5090")
        click("生成配置")
        expect(loc(".flagship")).to_contain_text("显卡最多可用")
        verify(not loc(".bill .costbar").count(), "5090 无公开单价不误报整机总价")
        page.get_by_label("5090 单卡到手价").fill("31111")
        click("按此价试配")
        expect(loc(".bill")).to_contain_text("5090 32GB")
        verify(31111 < amount() <= 50000, "按个人报价计算公版显卡与适配配件")
        click("调整显卡")
        click("已有这张卡")
        expect(loc(".bill")).to_contain_text("已持有")
        verify(amount() < 20000, "复用 5090 后不再重复计价")
        nav("home")
        page.get_by_label("补充需求").fill("预算8000，2K游戏")
        click("生成配置")
        expect(loc(".actionPrompt")).to_be_visible()
        loc(".actionPrompt").get_by_text("取消", exact=True).click()
        expect(page.get_by_label("补充需求")).to_have_value("预算8000，2K游戏")
        nav("build")
        expect(loc(".bill")).to_contain_text("已持有")
        verify("已持有" in loc(".bill").inner_text(), "取消新装机保留已有配件")
        verify(not errors, "无脚本和请求错误")
        print("PASS", count, flush=True)
    except Exception:
        print("browser", errors, page.url, loc("body").inner_text()[-220:])
        page.screenshot(path=t / "issue.png")
        raise


if __name__ == "__main__":
    t = Path(os.environ.get("PICKPC_SHOTS", os.environ.get("TEMP", ".")))
    exe = ROOT / (".venv/Scripts/python.exe" if os.name == "nt" else ".venv/bin/python")
    with TemporaryDirectory(prefix="PickPC QA ") as path, sync_playwright() as p:
        env = {**os.environ, "PICKPC_HOME": path}
        env.pop("PYTHONPATH", None)
        env.pop("PICKPC_DEPLOYMENT", None)
        env["PICKPC_AUTO_SYNC"] = "0"
        env["PICKPC_LIVE_QUOTES"] = "0"
        app = subprocess.Popen(
            [str(exe if exe.is_file() else sys.executable), "-X", "utf8", "-B", "server.py", "--no-browser"],
            cwd=ROOT,
            env=env,
            stdout=subprocess.PIPE,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        try:
            root = app.stdout.readline().decode().split()[-1]
            b = p.chromium.launch(
                executable_path=os.environ.get(
                    "CHROME",
                    next(
                        (
                            exe
                            for exe in [
                                shutil.which("google-chrome"),
                                shutil.which("chromium"),
                                shutil.which("chromium-browser"),
                                r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                                r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                                "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                            ]
                            if exe and Path(exe).is_file()
                        ),
                        None,
                    ),
                ),
                headless=True,
                args=["--enable-unsafe-swiftshader"],
            )
            try:
                pg = b.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
                pg.set_default_timeout(7500)
                if "--accessibility" in sys.argv[1:]:
                    from accessibility import audit

                    audit(pg, root)
                else:
                    checks(pg, root, t, Path(path))
            finally:
                b.close()
        finally:
            app.terminate()
            app.wait(timeout=10)
