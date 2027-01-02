"""Run using the project environment. All state is isolated. No cloud requests."""

import io
import json
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Thread
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


class NotebookPriceTests(unittest.TestCase):
    def test_catalog_identity_and_source_allowlist(self):
        import notebook_prices as p

        rows = p.catalog()
        self.assertEqual(list(rows), json.loads(p.DATA.with_name("notebook-ids.json").read_text("utf8")))
        self.assertEqual(len(rows), len(json.loads(p.DATA.read_text("utf8"))["models"]))
        for row in rows.values():
            self.assertTrue(
                p.source_url(row).startswith(
                    (
                        p.APPLE,
                        p.DELL,
                        p.ZOL,
                        p.stores.HP,
                        p.stores.MI,
                        p.stores.MS,
                        p.stores.MECH,
                        p.stores.HONOR,
                    )
                )
            )
            if row["provider"] in p.stores.SHOPS:
                self.assertEqual(row["url"], p.source_url(row))
                self.assertIn(row["sku"], row["variants"])
            for offer in row.get("snapshot", {}).get("offers", []):
                self.assertTrue(p.amount(offer["price"]))
                self.assertIn(offer["kind"], ("direct", "dealer", "platform"))
                self.assertTrue(offer["link"].startswith("https://"))
        for invalid in ["https://example.com", None, "../", []]:
            with self.assertRaises(ValueError):
                p.prices.lookup(invalid)

    def test_mi_live_price_must_match_goods_and_stock(self):
        import notebook_prices as p
        from notebook_stores import proof

        item = dict(
            goods_id=1234567890,
            product_id=23472,
            name="样本 16GB",
            sku=23,
            is_stock=True,
            is_sale=True,
            price="6950",
            market_price="6950",
        )
        row = dict(
            id="mi-unit", slug="23472", provider="mi", variants={"1234567890": proof(23, item["name"])}
        )
        data = dict(product_id=item["goods_id"], price={"price": 6950})

        def quote():
            pages = (
                json.dumps(dict(code=200, data={"goods_list": [{"goods_info": item}]})),
                json.dumps(dict(code=200, data={"1234567890": {"first": {"price": data}}})),
            )
            return p.observe(row, pages, p.datetime.now(p.CN))

        self.assertEqual(quote()["offers"][0]["variant"], "1234567890")
        item["is_stock"] = False
        self.assertFalse(quote()["offers"])
        item["is_stock"] = True
        data["price"]["price"] = 6700
        self.assertFalse(quote()["offers"])
        data["price"]["price"] = 6950
        data["product_id"] = 1111111111
        self.assertFalse(quote()["offers"])
        data["product_id"] = item["goods_id"]
        item["market_price"] = "7200"
        self.assertTrue(quote()["conditional"])
        self.assertFalse(quote()["offers"])
        item["name"] = "样本 32GB"
        with self.assertRaises(ValueError):
            quote()

    def test_disagreeing_initial_sellers_are_held_for_review(self):
        import notebook_prices as p

        row = {"id": "sample", "provider": "zol", "title": "测试机型", "sku": "1234567"}
        page = '<h1 class="product-model__name">测试机型比价</h1>/1234567/price.shtml'
        with patch.object(
            p, "local_offers", return_value=[dict(kind="dealer", price=4500), dict(kind="dealer", price=6900)]
        ):
            result = p.observe(row, page, p.datetime.now(p.CN))
            self.assertEqual(result["held"], 2)
            self.assertFalse(result["offers"])

    def test_hp_in_stock_and_cart_price_scoped_to_laptop(self):
        import notebook_stores as s

        row = dict(provider="hp", slug="sample-abcdefg")
        body = (
            '<link rel="canonical" href="' + s.source(row) + '" />'
            '<h1 class="page-title">测试电脑</h1><div itemprop="sku">ABCDEFG</div>'
            '<div class="stock available"><span>有货</span></div><div data-stock="有现货可选购">'
            '<input type="hidden" name="product" value="123">'
            '<span id="product-price-999" data-price-amount="1200" data-price-type="finalPrice"><span class="price">¥1200</span></span>'
            '<span id="product-price-123" data-price-amount="7899" data-price-type="finalPrice"><span class="price">¥7899</span></span>'
        )
        row["variants"] = {"ABCDEFG": s.hp_details(body)[3]}
        self.assertEqual(s.hp_offers(row, body)[0][1], "7899")
        for a, b in [("有现货可选购", "即将到货"), ("¥7899", "¥6789"), ('value="123"', 'value="222"')]:
            self.assertFalse(s.hp_offers(row, body.replace(a, b)))

    def test_honor_inventory_and_discounts(self):
        import notebook_prices as p
        import notebook_stores as s

        code = "10086513875759"
        r = dict(
            id="sample", provider="honor", slug="10086518268449", variants={code: s.proof("11", "测试配置")}
        )
        html = (
            '<link rel="canonical" href="' + s.source(r) + '" />'
            'ec.product.setSku("' + code + '" , { code : "11", price : "6000", originPrice : "6000", '
            'name : "测试配置", type : "normal", buttonMode : "1", isProm : false, isEasyBuy : "0", handPrice : "" });'
        )
        stock = json.dumps(dict(prdSKUList=[dict(id=code, state=True)]))
        self.assertEqual(len(s.honor_offers(r, html, stock)), 1)
        self.assertFalse(s.honor_offers(r, html, stock.replace("true", "false")))
        self.assertFalse(s.honor_offers(r, html, stock.replace(code, "000")))
        offer = p.observe(
            r, (html.replace('originPrice : "6000"', 'originPrice : "6500"'), stock), p.datetime.now(p.CN)
        )
        self.assertFalse(offer["offers"])
        self.assertEqual(offer["conditional"][0]["price"], 6000)

    def test_mech_uses_sku_price_and_deducts_locked_stock(self):
        import notebook_stores as s

        product = dict(
            id=89,
            name="演示机型",
            price=1999,
            publishStatus=1,
            deleteStatus=0,
            previewStatus=0,
            promotionType=0,
        )
        item = dict(
            id=295,
            productId=89,
            skuCode="A",
            skuName="32G RTX 5070 Ti",
            parameters=[],
            price=15000,
            educationPrice=8888,
            stock=2,
            lockStock=1,
        )
        row = dict(slug="89", variants={"295": s.mech_identity(product, item)})

        def read():
            return s.mech_offers(
                row, json.dumps(dict(code=200, data=dict(product=product, skuStockList=[item])))
            )

        self.assertEqual(read()[0][1], 15000)
        item["lockStock"] = 2
        self.assertFalse(read())
        item["lockStock"] = 1
        item["parameters"] = [dict(title="显卡", value="5060")]
        with self.assertRaises(ValueError):
            read()

    def test_ms_repeated_part_is_not_multiple_offers(self):
        import notebook_stores as s

        row = dict(provider="ms", slug="surface-laptop-15-inch")
        url = s.source(row) + "#MIC1234"
        variant = {
            "@type": "Product",
            "sku": "MIC1234",
            "@id": url,
            "name": "测试机型",
            "additionalProperty": [],
        }
        row["variants"] = {"MIC1234": s.ms_identity(variant)}
        offer = {
            "@type": "Offer",
            "seller": {"name": s.SHOPS["ms"]},
            "price": 12300,
            "url": url,
            "priceCurrency": "CNY",
            "availability": "https://schema.org/InStock",
            "itemCondition": "https://schema.org/NewCondition",
        }

        def read(price):
            obj = {
                "@type": "ProductGroup",
                "hasVariant": [
                    {**variant, "offers": offer},
                    {**variant, "offers": {**offer, "price": price}},
                ],
            }
            return s.ms_offers(row, '<script type="application/ld+json">' + json.dumps(obj) + "</script>")

        self.assertEqual(len(read(12300)), 1)
        with self.assertRaises(ValueError):
            read(10300)
        offer["availability"] = "https://schema.org/OutOfStock"
        self.assertFalse(read(12300))

    def test_seller_scope_timestamp_and_cross_year(self):
        import notebook_prices as p

        now = p.datetime(2027, 1, 1, 12, tzinfo=p.CN)
        page = (
            '<span>￥1500</span><div id="js_merchantList">价格更新时间：12-31 23:50'
            '<div class="clearfix merchant__item" data-mid="77">'
            '<h3><a href="//s.zol.com.cn/shop_77/23.html">测试商户</a></h3>'
            '<a href="//s.zol.com.cn/shop_77/23.html" class="price-href buy-btn">￥6200</a>'
        )
        self.assertEqual(p.local_offers(page, now)[0]["price"], 6200)
        for a, b in [
            ("12-31", "12-30"),
            ("12-31", "01-01"),
            ("shop_77", "shop_11"),
            ("23.html", "999.html"),
            ("测试商户", "二手店"),
        ]:
            self.assertFalse(p.local_offers(page.replace(a, b, 1), now))
        with self.assertRaises(ValueError):
            p.observe(p.catalog()["z-2127515"], page, now)

    def test_dell_selected_sku_price_stock_and_cache(self):
        import notebook_prices as p

        row = {**p.catalog()["x14"], "proof": p.fingerprint("16GB")}
        obj = {
            "@type": "Product",
            "sku": row["sku"],
            "offers": {
                "priceCurrency": "CNY",
                "price": "24500",
                "url": p.source_url(row),
                "availability": "https://schema.org/InStock",
                "itemCondition": "https://schema.org/NewCondition",
            },
        }
        html = (
            '<script type="application/ld+json">' + json.dumps(obj) + "</script>"
            '<span class="sale-price">￥24,500</span><span class="option-title-collapsed d-none">16GB</span>'
        )
        self.assertEqual(p.dell_offer(row, html)[0]["price"], 24500)
        for a, b in [("InStock", "OutOfStock"), ("CNY", "USD"), ("24,500", "21,500")]:
            self.assertFalse(p.dell_offer(row, html.replace(a, b)))
        with self.assertRaises(ValueError):
            p.dell_offer(row, html.replace("16GB", "32GB"))
        book = p.PriceBook()
        with patch.dict(p.catalog(), {"x14": row}):
            orig = book.lookup("x14", read=lambda _: html)
            self.assertEqual(orig["offers"][0]["price"], 24500)
            self.assertEqual(book.lookup("x14", True, read=lambda _: None), {**orig, "cached": True})
            self.assertEqual(len(book.recent()), 1)

    def test_apple_retail_part_and_full_price(self):
        import notebook_prices as p

        r = next(v for v in p.catalog().values() if v["provider"] == "apple")
        item = {"partNumber": r["sku"] + "CH/A", "sku": r["sku"], "price": {"fullPrice": 10000}}
        opt = {
            "type": "PRECONFIGURED_BTR",
            "priceKey": r["option"],
            "btrOrFdPartNumber": item["partNumber"],
            "isComingSoon": False,
        }
        html = (
            '<link rel="canonical" href="' + p.source_url(r) + '" />'
            '<script type="application/json" id="metrics">'
            + json.dumps({"data": {"products": [item], "currency": "CNY"}})
            + "</script>"
            "productSelectionData: "
            + json.dumps({"products": [opt]})
            + ";"
            + json.dumps(
                {r["option"]: {"amount": 10000, "currentPrice": {"raw_amount": "10000.00"}}},
                separators=(",", ":"),
            )
        )
        self.assertEqual(p.apple_offer(r, html)[0]["price"], 10000)
        self.assertFalse(p.apple_offer(r, html.replace("10000.00", "9900.00")))
        self.assertFalse(p.apple_offer(r, html.replace("PRECONFIGURED_BTR", "CONFIGURABLE")))
        with self.assertRaises(ValueError):
            p.apple_offer(r, html.replace("CH/A", "US/A"))

    def test_platform_needs_review_and_abnormal_price_withheld(self):
        import notebook_prices as p

        r = {"provider": "zol", "id": "test", "sku": "1234567", "title": "样本", "anchor": 5000}
        page = (
            '<h1 class="product-model__name">样本比价</h1>/1234567/price.shtml'
            '<div id="brand-seller-jd"><p class="info-link"><a href="https://union-click.jd.com/jdc?e=jd_12345678&x">型号甲</a></p><span class="price">￥5400</span>'
        )
        now = p.datetime.now(p.CN)
        self.assertFalse(p.observe(r, page, now)["offers"])
        r["jd"] = {"12345678": p.fingerprint("型号甲")}
        self.assertEqual(len(p.observe(r, page, now)["offers"]), 1)
        self.assertFalse(p.observe(r, page.replace("型号甲", "型号乙"), now)["offers"])
        self.assertEqual(p.observe(r, page.replace("5400", "8900"), now)["held"], 1)


class Tests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="机选测试 ")
        self.addCleanup(tmp.cleanup)
        server.USER = Path(tmp.name)
        server.initialize()
        server.chat_cache.clear()

    def test_live_price_links_do_not_accept_other_hosts_or_tracking(self):
        from live_prices import product_url

        url = "https://item.jd.com/product/AbCd_56789.html"
        self.assertEqual(product_url(url + "?track=demo#detail"), url)
        for bad in [
            "http://item.jd.com/123456.html",
            "https://item.jd.com.other.cn/12345.html",
            "https://user@item.jd.com/100000.html",
            "https://item.jd.com/abc/456.html",
            "https://item.jd.com:8080/100000.html",
        ]:
            with self.assertRaises(ValueError):
                product_url(bad)

    def test_live_price_own_offer_must_have_same_identity(self):
        from live_prices import Retail

        url = "https://item.jd.com/100000.html"
        head = f'<title>商品 - 京东</title><link rel="canonical" href="{url}">'
        p = Retail(url)
        p.feed(
            head
            + '<a class="item youLikeItem" href="//item.jd.com/200000.html"><h5 title="其他型号"></h5><span class="takePrice"><i>780.50</i></span></a>'
        )
        self.assertIsNone(p.result()["product"]["offer"])
        self.assertEqual(p.result()["items"][0]["price"], 780.5)
        offer = {
            "@type": "Product",
            "offers": {"@type": "Offer", "url": url, "priceCurrency": "CNY", "price": "999.99"},
        }
        p.feed('<script type="application/ld+json">' + json.dumps(offer) + "</script>")
        self.assertEqual(p.result()["product"]["offer"]["price"], 999.99)
        p = Retail(url)
        p.feed(head.replace("100000", "100001"))
        with self.assertRaises(ValueError):
            p.result()

    def test_live_prices_never_request_in_offline_mode(self):
        from live_prices import query

        with patch("live_prices.download") as fetch, patch("sources.fetch") as channel:
            for request in [{"cat": "cpu"}, {"cat": "cpu", "url": "https://item.jd.com/12345.html"}]:
                with self.assertRaises(ValueError):
                    query(request, server.ids, server.catalog["date"], offline=True)
            with self.assertRaises(ValueError):
                query(request, server.ids, server.catalog["date"], container=True)
            fetch.assert_not_called()
            channel.assert_not_called()

    def test_live_price_history_is_same_link_and_never_mutates_workbench(self):
        from datetime import datetime, timedelta

        import live_prices as live

        now = datetime.now(live.quality.ZONE)
        key = "cpu-161fb4102b"

        def block(at, price, sku=key):
            return {
                "id": sku,
                "jd": {
                    "checkedAt": at.isoformat(timespec="seconds"),
                    "items": [
                        dict(
                            candidate=sku,
                            title="同一条目",
                            link="https://item.jd.com/123456.html",
                            price=price,
                        )
                    ],
                },
            }

        with server.db() as c:
            baseline = c.execute("select count(*) from prices").fetchone()[0]
            self.assertGreater(baseline, 0)
            a = block(now - timedelta(hours=1), 899.99)
            live.remember_public(c, a)
            live.remember_public(c, a)
            b = block(now, 895)
            live.remember_public(c, b)
            self.assertEqual(b["jd"]["items"][0]["previousPrice"], 899.99)
            self.assertEqual(c.execute("select count(*) from public_quote").fetchone()[0], 2)
            self.assertEqual(c.execute("select count(*) from prices").fetchone()[0], baseline)
            self.assertEqual(c.execute("select count(*) from retail_observation").fetchone()[0], 0)
            err = {"id": key, "jd": {"error": "网络中断"}}
            live.restore_public(c, err)
            self.assertTrue(err["jd"]["stale"])
            self.assertEqual(err["jd"]["items"][0]["price"], 895)
            miss = {"id": "other", "jd": {"error": "网络中断"}}
            live.restore_public(c, miss)
            self.assertNotIn("items", miss["jd"])

    def test_live_price_stock_and_tax_order(self):
        from live_prices import Supplier

        for kind, cols, values in [
            ("/monitor", ["含税单价", "单价"], [420, 399]),
            ("/gcard", ["单价", "含税单价"], [399, 420]),
        ]:
            p = Supplier(kind)
            head = '<span class="search-time">报价更新时间：2024-01-31 10:03</span><tr><th>型号</th>'
            p.feed(
                head
                + "".join(f"<th>{v}</th>" for v in cols)
                + '<th>库存</th></tr><tr><td class="model-col">Example</td>'
                + "".join(f"<td>¥{v}</td>" for v in values)
                + '<td class="stock-col">订货</td><td><a href="/index'
                + kind
                + '/detail?id=8">详情</a></td></tr>'
            )
            self.assertEqual(
                (p.items[0]["price"], p.items[0]["taxed"], p.items[0]["stock"]), (399, 420, "订货")
            )

    def test_live_quote_cache_does_not_refresh_timestamp_on_failure(self):
        import live_prices as live

        url = "https://item.jd.com/155555.html"
        with (
            patch.dict(live.CACHE, {}, clear=True),
            patch(
                "live_prices.download",
                return_value=f'<title>样例-京东</title><link rel="canonical" href="{url}">',
            ) as fetch,
        ):
            data = live.fetch(url)
            self.assertTrue(live.fetch(url)["cached"])
            self.assertEqual(fetch.call_count, 1)
            live.CACHE[url] = (live.time.monotonic() - 400, data)
            fetch.side_effect = ValueError("来源变更")
            old = live.fetch(url)
            self.assertTrue(old["stale"])
            self.assertEqual(data["checkedAt"], old["checkedAt"])

    def test_live_channel_conflicting_model_is_not_repriced(self):
        import live_prices as live

        key = "cpu-161fb4102b"
        raw = dict(
            server.ids[key], name="错配", date=server.catalog["date"], updated_at=server.catalog["updated"]
        )
        with patch("sources.fetch", return_value=raw):
            r = live.query({"source": "channel", "id": key, "cat": "cpu"}, server.ids, server.catalog["date"])
            self.assertIn("error", r["channel"])

    def test_public_model_suffix_revision_and_memory(self):
        import public_sources as ps

        self.assertEqual(ps.identify("cpu", "酷睿I5-13400F"), "cpu-161fb4102b")
        self.assertNotEqual(ps.identify("cpu", "酷睿I5-13400"), "cpu-161fb4102b")
        self.assertIsNone(ps.identify("cpu", "i5 13400F/13600KF"))
        for variant in [
            "ATS-RX9070-O12G",
            "ATS-RX9070GRE-O12G-V2",
            "二手ATS-RX9070GRE-O12G",
            "ATS-RX9070GRE-O16G",
        ]:
            self.assertNotEqual(ps.identify("gpu", variant), "gpu-dd88b62597")
        self.assertEqual(ps.identify("gpu", "ATS-RX9070GRE-O12G 黑色三风扇"), "gpu-dd88b62597")
        self.assertNotEqual(ps.identify("ram", "复仇者 16G DDR4 3200"), "ram-f8b4e2f14c")
        self.assertNotEqual(ps.identify("mb", "PRIME H610M-K D4 ARGB H+M.2"), "mb-815ac99da5")
        self.assertIsNone(ps.identify("ssd", "三星990 PRO 1TB/2TB"))
        self.assertIsNone(ps.identify("hdd", "ST2000DM008 4TB"))
        self.assertIsNone(ps.identify("hdd", "ST2000DM008 2TB OEM"))

    def test_public_feed_is_data_only(self):
        import public_sources as ps

        page = '<script src="/data/quotes.abc12345.js"></script>'
        row = dict(c="显卡", n="ATS-RX9070GRE-O12G 黑色三风扇", p=4550)

        def parse(rows, total=1, html=page):
            data = dict(updated_at="2024-01-01 12:00:00", parts=rows, total=total)
            return ps.parse_east(html, lambda _: "window.DJPC_QUOTES = " + json.dumps(data) + ";")

        self.assertTrue(parse([row])["stale"])
        self.assertEqual(parse([row])["items"][0]["price"], 4550)
        for p in [False, 0, -1, 3072, 12000, 1.001]:
            self.assertFalse(parse([{**row, "p": p}])["items"])
        with self.assertRaises(ValueError):
            parse([row], total=2)
        with self.assertRaises(ValueError):
            parse([row], html=page.replace("/data/", "https://example.org/data/"))
        with self.assertRaises(ValueError):
            ps.parse_east(page, lambda _: "window.DJPC_QUOTES = alert(1);")

    def test_public_duplicate_price_or_changed_identity(self):
        import public_sources as ps

        key = "gpu-dd88b62597"
        row = dict(candidate=key, title="A", price=4550, link=ps.BUILDER)
        for ids, items in [
            (server.ids, [row, dict(row, price=4580)]),
            ({key: dict(server.ids[key], name="B")}, [row]),
        ]:
            self.assertEqual(ps.selected({"items": items}, ids, key)["items"], [])

    def test_public_media_only_single_stick_exact_price(self):
        import public_sources as ps

        page = (
            'ZOL<h3><a href="/memory/index1380238.shtml">海盗船复仇者LPX 32GB DDR4 3200 '
            '<span>单条（32GB）</span></a></h3>参考价：</span><span class="price price-normal">'
            '<b class="price-sign">￥</b><b class="price-type">910</b></span>'
        )
        self.assertEqual(ps.parse_zol(page, "ram")["items"][0]["candidate"], "ram-f8b4e2f14c")
        for changed in [
            page.replace("单条（32GB）", "套装（2×16GB）"),
            page.replace("910", "399-910"),
            page.replace("3200", "3600"),
            page.replace("1380238", "1161691"),
        ]:
            self.assertFalse(ps.parse_zol(changed, "ram")["items"])

    def test_public_family_cannot_count_as_exact(self):
        import public_sources as ps

        page = '<title>Tt启航者F4价格_报价</title><dt>参考价：</dt><dd><span class="r-price fc-red" id="nowPrice"><em>￥</em>149</span>'
        self.assertTrue(ps.parse_special(page, ps.CASE)["items"][0]["family"])
        with self.assertRaises(ValueError):
            ps.parse_special(page.replace("F4", "F4 S"), ps.CASE)
        with self.assertRaises(ValueError):
            ps.parse_special(page, ps.PROMO)

    def test_public_channel_fallback_must_verify_history(self):
        import live_prices as lp

        key = "cpu-161fb4102b"
        day = server.catalog["date"]
        item = server.ids[key]
        row = dict(
            item, date=day, updated_at=server.catalog["updated"], history=[dict(d=day, p=item["price"])]
        )
        with (
            patch.object(lp, "preferred", lp.CHANNEL_HOSTS[0]),
            patch("sources.fetch", side_effect=[lp.sources.DownloadError("offline"), row]),
        ):
            self.assertEqual(lp.direct(item, day)["via"], lp.CHANNEL_HOSTS[1])
        row["history"][0]["p"] += 1
        with patch("sources.fetch", return_value=row), self.assertRaises(lp.quality.FeedError):
            lp.direct(item, day)

    def test_public_offline_and_feed_whitelist(self):
        import live_prices as lp

        for name in lp.public.EXTRA:
            with self.assertRaises(ValueError):
                lp.query({"cat": "cpu", "source": name}, server.ids, server.catalog["date"], offline=True)
        with self.assertRaises(lp.sources.DownloadError):
            lp.sources.fetch(host="example.org")

    def test_merchant_reviewed_map_consistency(self):
        from urllib.parse import urlsplit

        import store_quotes as sq

        cards = {}
        for k, entry in sq.links().items():
            item = server.ids[k]
            self.assertTrue(sq.active(item))
            self.assertFalse(sq.active(dict(item, name=item["name"] + " V2")))
            for rule in entry["offers"]:
                url = urlsplit(sq.url_for(rule))
                self.assertIn(url.netloc, {"rmperday.com", "item.jd.com"})
                self.assertEqual(url.scheme, "https")
                self.assertRegex(rule["titleHash"], "^[0-9a-f]{64}$")
                self.assertEqual(cards.setdefault(rule["card"], k), k)
                self.assertNotIn("price", rule)
                if rule["site"] == "jd":
                    self.assertRegex(rule["card"], "^[A-Za-z0-9_-]{22}$")
                    if rule.get("fallback"):
                        sq.url_for({**rule, "page": rule["fallback"]})
                else:
                    self.assertRegex(rule["card"], "^p_[0-9a-f]{32}$")
                    self.assertTrue(rule["shop"])
        audit = sq.audit(server.ids)
        self.assertTrue(set(audit["models"]) <= set(server.ids))
        for cat in ("case", "cooler", "psu"):
            self.assertTrue(any(k.startswith(cat + "-") for k in audit["models"]))

    def test_merchant_named_card_strict_identity_and_age(self):
        from datetime import datetime, timedelta

        import store_quotes as sq

        now = datetime(2026, 12, 30, 20, 0, tzinfo=sq.quality.ZONE)
        card = "p_" + "a" * 32
        v = dict(
            platform="tb",
            shop="示例店",
            sku=card,
            price=249,
            observed="2026-12-30 19:00",
            title="白色 650W",
            ambiguous=False,
            spec="",
            stale=False,
            url="/out/" + card + "?source=deals",
        )
        rule = dict(
            site="rm",
            category="psu",
            query="示例",
            card=card,
            shop=v["shop"],
            titleHash=sq.title_hash(v["title"]),
        )
        item = dict(id="psu-demo", price=250)

        def parse(row):
            text = (
                '<article class="quote-card"><div class="quote-card-price">¥249 <small>展示价</small></div>'
                '<div class="quote-card-title">白色 650W</div><div>店铺：示例店</div><div>采集：2026-12-30 19:00</div>'
                "<input data-product='" + json.dumps(row) + "'></article>"
            )
            return sq.parse_market(text)["items"]

        row = parse(v)[0]
        self.assertEqual(sq.match(rule, row, item, now)["seller"], v["shop"])
        for kwargs in [
            dict(ambiguous=True),
            dict(stale=True),
            dict(platform="unknown"),
            dict(shop="未提供"),
            dict(price=159),
            dict(spec="多款"),
        ]:
            self.assertFalse(parse(dict(v, **kwargs)))
        for kwargs in [
            dict(title="黑色 650W"),
            dict(sku="other"),
            dict(shop="不同店"),
            dict(price=0),
            dict(observed="无日期"),
        ]:
            self.assertIsNone(sq.match(rule, dict(row, **kwargs), item, now))
        for offset in [47, -2]:
            self.assertIsNone(sq.match(rule, row, item, now + timedelta(hours=offset)))

    def test_merchant_backup_requires_original_product(self):
        import store_quotes as sq

        item = {"id": "case-demo", "brand": "品牌", "name": "款式", "price": 800}
        rule = dict(
            site="jd", page="a" * 22, fallback="b" * 22, card="c" * 22, titleHash=sq.title_hash("白色机箱")
        )
        original = sq.url_for(rule)
        alt = sq.url_for({**rule, "page": rule["fallback"]})
        card = dict(
            sku=rule["card"], source=alt, link=sq.JD + rule["card"] + ".html", title="白色机箱", price=789
        )
        data = {original: {"items": [], "checkedAt": "first"}, alt: {"items": [card], "checkedAt": "second"}}

        def load(url, refresh):
            return data[url]

        with patch.object(sq, "links", return_value={"case-demo": dict(item, offers=[rule])}):
            self.assertEqual(sq.check(item, load)["items"][0]["readAt"], "second")
            data[original]["conflicts"] = [rule["card"]]
            self.assertFalse(sq.check(item, load)["items"])
            data[original]["conflicts"] = []
            data[alt]["stale"] = True
            self.assertFalse(sq.check(item, load)["items"])
            data[alt]["stale"] = False
            for x in [dict(title="黑色机箱"), dict(source=original), dict(link=original)]:
                data[alt]["items"] = [dict(card, **x)]
                self.assertFalse(sq.check(item, load)["items"])

    def test_merchant_conflicting_card_prices_drop(self):
        from live_prices import Retail

        url = "https://item.jd.com/123456.html"
        p = Retail(url)
        p.feed('<title>商品 - 京东</title><link rel="canonical" href="' + url + '">')
        for price in (399, 699, 399):
            p.feed(
                f'<a class="youLikeItem" href="//item.jd.com/999999.html"><h5 title="示例"></h5><span class="takePrice"><i>{price}</i></span></a>'
            )
        result = p.result()
        self.assertEqual(result["conflicts"], ["999999"])
        self.assertFalse(result["items"])

    def test_merchant_offline_blocks_lookup(self):
        import live_prices as live

        with patch("store_quotes.check") as checked, self.assertRaises(ValueError):
            live.query(
                {"source": "store", "cat": "psu", "id": "psu-e6c252ed29"},
                server.ids,
                server.catalog["date"],
                offline=True,
            )
        checked.assert_not_called()

    def test_batch_deduplicates_and_keeps_checked_time(self):
        from threading import Event

        import batch_prices as bp

        calls = []

        def fetch(url, _force):
            calls.append(url)
            return dict(items=[], checkedAt="before", cached=True, scanned={"pdd": 3}, noSeller={"pdd": 2})

        run = bp.Round(Event(), fetch)
        with ThreadPoolExecutor(4) as pool:
            values = list(pool.map(run.read, ["https://example.org/a"] * 5))
        self.assertEqual((len(calls), run.scanned["pdd"], run.no_seller["pdd"], run.cached), (1, 3, 2, 1))
        self.assertTrue(all(v["checkedAt"] == "before" for v in values))

    def test_batch_platform_binding_and_pages(self):
        from datetime import datetime

        import store_quotes as st

        rule = dict(
            site="rm",
            platform="pdd",
            category="psu",
            pageNo=1,
            shop="示例",
            titleHash=st.title_hash("型号"),
            card="p_" + "a" * 32,
        )
        row = dict(
            platform="pdd",
            sku=rule["card"],
            title="型号",
            price=320,
            shop="示例",
            observed="2026-12-30 10:00",
        )
        item = dict(id="test", price=325)
        now = datetime(2026, 12, 30, 10, 1, tzinfo=st.quality.ZONE)
        self.assertIn("platform=pdd", st.url_for(rule))
        self.assertEqual("pdd", st.match(rule, row, item, now)["market"])
        self.assertIsNone(st.match(rule, dict(row, platform="tb"), item, now))
        for kwargs in (
            {"category": "//example.org"},
            {"platform": "x"},
            {"pageNo": True},
            {"pageNo": 0},
            {"pageNo": 51},
        ):
            with self.assertRaises(ValueError):
                st.url_for(dict(rule, **kwargs))

    def test_batch_disabled_or_stopped_does_not_contact_source(self):
        from threading import Event

        import batch_prices as bp

        job = bp.Batch()
        with self.assertRaises(ValueError):
            job.request("start", server.catalog, True)
        with self.assertRaises(ValueError):
            job.request("unexpected", server.catalog, False)
        stop = Event()
        stop.set()
        with patch.object(bp.live, "fetch") as f, self.assertRaises(bp.Interrupted):
            bp.measure(server.catalog, stop=stop)
        f.assert_not_called()
        self.assertFalse(job.request("status", server.catalog, False)["running"])

    def test_batch_does_not_replace_success_after_cancellation(self):
        import batch_prices as bp

        batch = bp.Batch()
        previous = {"catalog": server.catalog["updated"]}
        batch.status = dict(running=True, report=previous, offers={"id": []})
        self.assertNotIn("report", batch.request("stop", server.catalog, False))
        batch.run(server.catalog)
        self.assertEqual(batch.status["report"], previous)
        self.assertIn("停止", batch.status["message"])
        self.assertNotIn("report", batch.request("status", dict(updated="other"), False))

    def test_batch_counts_products_once_and_rejects_price_conflicts(self):
        import batch_prices as bp

        row = next(x for x in server.catalog["items"] if x["cat"] == "cpu")
        key = row["id"]

        def sample(amount):
            return dict(
                candidate=key,
                title="样本",
                price=amount,
                link="https://item.jd.com/123456.html",
                seller=None,
                market="jd",
                readAt="time",
            )

        def fetch(*args):
            return dict(items=[], checkedAt="time", scanned={"pdd": 1}, noSeller={"pdd": 1})

        with (
            patch.object(bp.live, "START", {"cpu": "example"}),
            patch.object(bp.live, "retailer", return_value=dict(items=[sample(300)], checkedAt="time")),
            patch.object(bp.live, "supplier", return_value=dict(items=[], checkedAt="time")),
            patch.object(bp.stores, "active", return_value=True),
            patch.object(bp.stores, "check") as product,
        ):
            for price, expected in [(300, 1), (320, 0)]:
                product.return_value = dict(items=[sample(price)], checkedAt="time")
                result, proof = bp.measure(dict(items=[row], updated="test"), fetch=fetch)
                self.assertEqual(len(proof), expected)
                self.assertEqual(result["platformUnion"], expected)
                self.assertEqual(result["platforms"]["pdd"]["matched"], 0)
                self.assertEqual(result["classes"]["cpu"]["shopOrSupply"], expected)
                self.assertEqual(result["classes"]["cpu"]["external"], expected)

    def test_scheduled_daily_check_respects_user_and_uses_catalog_only(self):
        from datetime import datetime, timedelta

        from scripts import daily_sync

        now = datetime.now(server.quality.ZONE).replace(hour=12, minute=5)
        if now.date().isoformat() <= server.catalog["date"]:
            now = datetime.fromisoformat(server.catalog["date"]).replace(
                hour=12, tzinfo=server.quality.ZONE
            ) + timedelta(days=1)

        class Clock(datetime):
            @classmethod
            def now(cls, tz=None):
                return now

        today = now.date().isoformat()
        new = {**server.catalog, "date": today, "updated": today + " 11:01:02", "checkedAt": now.isoformat()}
        with (
            patch.dict(server.os.environ, {"PICKPC_AUTO_SYNC": "1"}),
            patch.object(daily_sync, "datetime", Clock),
            patch.object(server, "datetime", Clock),
            patch.object(server.quality, "stamp", return_value=now.isoformat()),
            patch("sources.catalog", return_value=new) as fetch,
            patch("sources.history", side_effect=AssertionError("no detail reads")),
        ):
            server.set_auto(False)
            self.assertEqual(daily_sync.run(scheduled=True), 0)
            fetch.assert_not_called()
            server.set_auto(True)
            self.assertEqual(daily_sync.run(scheduled=True), 0)
            self.assertEqual(daily_sync.run(scheduled=True), 0)
            self.assertEqual(fetch.call_count, 1)
            self.assertEqual(server.audit_trail()["schedule"]["message"], "已有当天报价")
            self.assertEqual(server.catalog["date"], today)
            with server.db() as conn:
                self.assertEqual(
                    conn.execute("select count(*) from prices where day=?", (today,)).fetchone()[0],
                    sum(not i["ask"] for i in new["items"]),
                )

    def test_verified_archive_bootstrap_and_gap_repair(self):
        doc = server.catalog
        key = next(x["id"] for x in doc["items"] if not x["ask"])
        with server.db() as c:
            expected = server.load("receipt.json")["archive"]["points"]
            self.assertEqual(c.execute("select count(*) from prices").fetchone()[0], expected)
            self.assertEqual(
                c.execute("select count(*) from prices where day=?", (doc["date"],)).fetchone()[0],
                sum(not x["ask"] for x in doc["items"]),
            )
            c.execute("delete from prices where id=? and day=?", (key, doc["date"]))
        server.initialize()
        with server.db() as c:
            self.assertEqual(c.execute("select count(*) from prices").fetchone()[0], expected)
            c.execute("update prices set price=123 where id=? and day=?", (key, doc["date"]))
        server.initialize()
        with server.db() as c:
            self.assertEqual(
                c.execute("select price from prices where id=? and day=?", (key, doc["date"])).fetchone()[0],
                123,
            )
            self.assertEqual(c.execute("select count(*) from feed").fetchone()[0], 0)

    def test_feed_retention_and_projection(self):
        from datetime import date, timedelta

        from scripts.backfill_history import project

        doc = server.catalog
        first = doc["items"][0]
        day = date.fromisoformat(doc["date"])
        with server.db() as conn:
            # Simulate a pre-upgrade local DB containing only the two old observations.
            conn.execute("DELETE FROM prices")
            for age in [399, 400]:
                key = str(day - timedelta(days=age))
                conn.execute("INSERT INTO feed VALUES (?,?)", (key, b"bad"))
                conn.execute("INSERT INTO prices VALUES (?,?,?)", (first["id"], key, 1))
            server.trim_feed(conn, doc["date"])
            self.assertEqual(conn.execute("SELECT count(*) FROM feed").fetchone()[0], 1)
            self.assertEqual(conn.execute("SELECT count(*) FROM prices").fetchone()[0], 2)
            conn.execute("INSERT INTO feed VALUES (?,?)", (doc["date"], server.encode(doc)))
            conn.execute("INSERT INTO prices VALUES (?,?,?)", (first["id"], doc["date"], 1))
            self.assertEqual(project(conn, doc), (1, 1, sum(not x["ask"] for x in doc["items"]) - 1))
            self.assertEqual(project(conn, doc), (1, 1, 0))
            self.assertEqual(
                conn.execute(
                    "SELECT price FROM prices WHERE day=? AND id=?", (doc["date"], first["id"])
                ).fetchone()[0],
                1,
            )

    def test_price_incomplete_rollback(self):
        original = server.catalog
        with server.db() as conn:
            baseline = conn.execute("select count(*) from prices").fetchone()
        first = original["items"][0]
        for candidate in [
            dict(original, items=original["items"] + [first]),
            dict(original, items=[r for r in original["items"] if r["cat"] != "hdd"]),
            dict(original, items=[dict(first, price=-1), *original["items"][1:]]),
            dict(original, items=[dict(first, ask="缺货"), *original["items"][1:]]),
            dict(original, items=[dict(first, name="换型号"), *original["items"][1:]]),
            dict(original, date="2020-01-01", updated="2020-01-01 10:00:00"),
        ]:
            with patch("sources.catalog", return_value=candidate):
                server.update()
            self.assertEqual(server.sync_status()["state"], "error")
            self.assertIs(original, server.catalog)
            with server.db() as conn:
                self.assertEqual(conn.execute("select count(*) from prices").fetchone(), baseline)
                self.assertEqual(conn.execute("select count(*) from feed").fetchone(), (0,))

    def test_catalog_rejects_partial_paging(self):
        import price_quality as pq

        doc = server.catalog
        groups = pq.summarize(doc)
        meta = dict(
            date=doc["date"],
            updated_at=doc["updated"],
            cats=[dict(id=k, n=r["total"], min=r["low"], max=r["high"]) for k, r in groups.items()],
        )

        def page(cat, n):
            rows = [x for x in doc["items"] if x["cat"] == cat]
            return dict(
                page=n,
                total=len(rows),
                size=200,
                list=rows[(n - 1) * 200 : n * 200],
                has_more=len(rows) > n * 200,
                date=doc["date"],
            )

        self.assertEqual(pq.summarize(pq.assemble(meta, page)), groups)
        for override in [dict(list=[]), dict(has_more=False, total=1), dict(page=2), dict(date="2000-01-01")]:
            with self.assertRaises(pq.FeedError):
                pq.assemble(meta, lambda c, n, update=override: {**page(c, n), **update})
        meta["cats"][0]["max"] += 1
        with self.assertRaises(pq.FeedError):
            pq.assemble(meta, page)

    def test_detail_day_identity_and_amount(self):
        import price_quality as pq

        first = server.catalog["items"][0]
        day = server.catalog["date"]
        row = dict(first, date=day, history=[dict(d="2025-01-01", p=0), dict(d="2025-02-01", p=5.25)])
        self.assertEqual(pq.parse_detail(row, first, day), [("2025-02-01", 5.25), (day, first["price"])])
        for override in [
            dict(id="cpu-abcd"),
            dict(date="2025-10-10"),
            dict(brand="other"),
            dict(price=0),
            dict(history=[dict(d=day, p=1)]),
            dict(history=[dict(d="2025-02-30", p=42)]),
            dict(history=row["history"] * 2),
            dict(history=[dict(d=day, p=-5)]),
        ]:
            with self.assertRaises(pq.FeedError):
                pq.parse_detail({**row, **override}, first, day)

    def test_same_day_sold_out_drops_price(self):
        doc = server.catalog
        first = doc["items"][0]
        key = first["id"]
        day = doc["date"]
        unavailable = dict(first, price=0, prev=None, ask="缺货")
        updated = dict(doc, items=[unavailable, *doc["items"][1:]], checkedAt=server.quality.stamp())
        with patch("sources.catalog", return_value=updated):
            server.update()
        self.assertEqual(server.sync_status()["state"], "ok")
        for _ in range(2):
            self.assertNotIn(day, server.history.get(key, {}))
            self.assertEqual(server.ids[key]["price"], 0)
            server.initialize()

    def test_bad_legacy_cache_is_never_advertised(self):
        original = server.catalog
        day = original["date"]
        with server.db() as conn:
            conn.execute("insert into feed values(?,?)", (day, b"invalid-json"))
            conn.execute("insert into prices values(?,?,?)", (original["items"][0]["id"], "2025-02-29", 2))
        server.initialize()
        self.assertEqual(original["items"], server.catalog["items"])
        self.assertIn("缓存", server.index()["audit"]["warning"])
        self.assertNotIn("2025-02-29", server.history[original["items"][0]["id"]])

    def test_sync_once_and_stable_readers(self):
        import time
        from threading import Event

        active, release = Event(), Event()

        def feed(progress, **kwargs):
            progress("cpu", 100)
            active.set()
            release.wait(5)
            return dict(server.catalog, checkedAt=server.quality.stamp())

        with patch("sources.catalog", side_effect=feed) as mock:
            first = server.sync_status(start=True)
            self.assertTrue(active.wait(3))
            try:
                with ThreadPoolExecutor(8) as pool:
                    states = list(pool.map(lambda _: server.sync_status(start=True), range(40)))
                self.assertEqual(first["count"], 0)
                self.assertTrue(all(s["state"] == "busy" and s["count"] == 100 for s in states))
            finally:
                release.set()
            for _ in range(300):
                if server.sync_status()["state"] != "busy":
                    break
                time.sleep(0.01)
            self.assertEqual(server.sync_status(start=True)["state"], "ok")
            self.assertEqual(mock.call_count, 1)
            self.assertTrue(all(s["state"] == "busy" for s in states))

    def test_beijing_deadline_and_next_day_recovery(self):
        from datetime import datetime, timedelta

        from price_quality import ZONE

        for offset in range(7):
            at = datetime(2026, 12, 27, 11, 5, tzinfo=ZONE) + timedelta(days=offset)
            day, prior = at.date().isoformat(), (at.date() - timedelta(days=1)).isoformat()
            self.assertEqual(server.next_check(at - timedelta(minutes=3), prior, {}), at)
            self.assertEqual(server.next_check(at, prior, {}), at)
            self.assertEqual(server.next_check(at, day, {}), at + timedelta(days=1))
            status = dict(day=day, failures=1, retry=(at + timedelta(minutes=15)).isoformat())
            self.assertEqual(server.next_check(at, prior, status), at + timedelta(minutes=15))
            status["failures"] = 6
            self.assertEqual(server.next_check(at, prior, status), at + timedelta(days=1))
            self.assertEqual(server.next_check(at + timedelta(days=1), prior, status), at + timedelta(days=1))

    def test_offline_and_disabled_have_no_automatic_requests(self):
        with patch("sources.catalog") as read, patch.object(server, "OFFLINE", True):
            self.assertTrue(server.sync_status(start=True)["offline"])
            server.sync_status(start=True, automatic=True)
            read.assert_not_called()
            with self.assertRaises(ValueError):
                server.set_auto(True)
        with patch.dict(server.os.environ, {"PICKPC_AUTO_SYNC": "0"}), patch("sources.catalog") as read:
            self.assertFalse(server.sync_status(start=True, automatic=True)["auto"])
            read.assert_not_called()

    def test_auto_setting_and_failure_survive_relaunch(self):
        with patch.dict(server.os.environ, {"PICKPC_AUTO_SYNC": "1"}):
            server.set_auto(False)
            server.initialize()
            self.assertFalse(server.sync_status()["auto"])
            server.set_auto(True)

            def fail(progress, cache, report):
                report(cat="gpu", page=2, count=315, attempt=3)
                raise server.sources.DownloadError("连接或读取超时")

            with patch("sources.catalog", side_effect=fail):
                server.update()
            server.initialize()
            status = server.sync_status()
            self.assertTrue(status["auto"])
            self.assertEqual(
                (status["state"], status["cat"], status["page"], status["failures"]), ("error", "gpu", 2, 1)
            )
            self.assertIn("超时", status["message"])
            self.assertEqual(status["next"], status["retry"])
            with patch("sources.catalog") as read:
                server.sync_status(start=True, automatic=True)
                read.assert_not_called()

    def test_automatic_publication_advances_one_valid_day(self):
        from datetime import datetime, timedelta

        import price_quality as pq

        now = datetime.fromisoformat(server.catalog["updated"]).replace(tzinfo=pq.ZONE) + timedelta(
            days=1, minutes=40
        )
        day = now.date().isoformat()
        fresh = {**server.catalog, "date": day, "updated": day + " 11:01:00", "checkedAt": now.isoformat()}

        class FakeClock(datetime):
            @classmethod
            def now(cls, zone=None):
                return now.astimezone(zone)

        class Immediate:
            def __init__(self, target, **kwargs):
                self.target = target

            def start(self):
                scheduled.append(self.target)

        scheduled = []
        with (
            patch("server.datetime", FakeClock),
            patch("price_quality.stamp", return_value=now.isoformat()),
            patch.dict(server.os.environ, {"PICKPC_AUTO_SYNC": "1"}),
            patch("server.threading.Thread", Immediate),
            patch("sources.catalog", return_value=fresh) as feed,
        ):
            server.sync_status(start=True, automatic=True)
            self.assertEqual(len(scheduled), 1)
            scheduled.pop()()
            self.assertEqual(server.index()["date"], day)
            self.assertEqual(server.sync_status(start=True, automatic=True)["state"], "ok")
            self.assertFalse(scheduled)
            self.assertEqual(feed.call_count, 1)
            server.initialize()
            self.assertEqual(server.index()["audit"]["movement"]["date"], day)
            self.assertEqual(server.sync_status()["checkedAt"], now.isoformat())

    def test_exclusive_listener_and_fallback(self):
        # The old Windows listener permitted a second bind with SO_REUSEADDR.
        with server.ThreadingHTTPServer(("127.0.0.1", 0), server.Page) as old:
            with server.bind_local(old.server_port) as new:
                self.assertNotEqual(new.server_port, old.server_port)
                self.assertEqual(new.server_address[0], "127.0.0.1")
                with self.assertRaises(OSError):
                    with server.ThreadingHTTPServer(new.server_address, server.Page):
                        pass

    def test_ephemeral_ports_are_independent(self):
        one, p1 = server.start_local(0)
        with one:
            two, p2 = server.start_local(0)
            with two:
                self.assertNotEqual(p1, p2)
                self.assertFalse((server.USER / "ports").exists())

    def test_fallback_reused_only_by_matching_version(self):
        with server.bind_local(0) as occupied:
            preferred = occupied.server_port
            http, port = server.start_local(preferred)
            with http:
                http.host = f"127.0.0.1:{port}"
                thread = Thread(target=http.serve_forever, daemon=True)
                thread.start()
                try:
                    self.assertNotEqual(preferred, port)
                    self.assertEqual(server.start_local(preferred), (None, port))
                    with patch.object(server, "INSTANCE", "another-copy"):
                        other, p2 = server.start_local(preferred)
                        with other:
                            self.assertNotIn(p2, (preferred, port))
                finally:
                    http.shutdown()
                    thread.join(2)
        # Stale port cache must not prevent returning to the preferred port.
        restarted, actual = server.start_local(preferred)
        with restarted:
            self.assertEqual(actual, preferred)

    def test_stale_or_invalid_port_record(self):
        with server.bind_local(0) as occupied:
            preferred = occupied.server_port
            with server.launch_record(preferred) as record:
                record.write(b"999999")
            with patch.object(server, "still_running") as probe:
                http, actual = server.start_local(preferred)
                with http:
                    self.assertNotEqual(actual, preferred)
                    probe.assert_not_called()

    def test_foreign_http_service_does_not_redirect_startup(self):
        from http.server import BaseHTTPRequestHandler

        calls = []

        class Other(BaseHTTPRequestHandler):
            def do_GET(self):
                calls.append((self.path, self.headers.get("X-Desk")))
                self.send_response(302)
                self.send_header("Location", "/elsewhere")
                self.end_headers()

            def log_message(self, *args):
                pass

        with server.LocalServer(("127.0.0.1", 0), Other) as other:
            thread = Thread(target=other.serve_forever, daemon=True)
            thread.start()
            try:
                with server.launch_record(other.server_port) as record:
                    record.write(str(other.server_port).encode("ascii"))
                http, actual = server.start_local(other.server_port)
                with http:
                    self.assertNotEqual(actual, other.server_port)
                    self.assertEqual(calls, [("/api/health", None)])
            finally:
                other.shutdown()
                thread.join(2)

    def test_bind_unrelated_errors_propagate(self):
        import errno

        with patch.object(server, "LocalServer", side_effect=OSError(errno.EMFILE, "resources")) as bind:
            with self.assertRaises(OSError):
                server.bind_local(8456)
            bind.assert_called_once()

    def test_public_hosts_only(self):
        from email.message import Message
        from types import SimpleNamespace

        for port in (80, 8456):
            for origin in ("127.0.0.1", "localhost"):
                host = origin + ("" if port == 80 else ":" + str(port))
                req = SimpleNamespace(
                    headers=Message(), path="/api/data", server=SimpleNamespace(host="127.0.0.1:" + str(port))
                )
                req.headers["Host"] = host
                req.headers["Origin"] = "http://" + host
                req.headers["X-Desk"] = server.TOKEN
                self.assertTrue(server.Page.allowed(req, True))
                req.headers.replace_header("Origin", "http://example.org")
                self.assertFalse(server.Page.allowed(req, True))
                for bad in ["127.0.0.1.example.org", "localhost:8856", "localhost.example.org", "0.0.0.0"]:
                    req.headers.replace_header("Host", bad)
                    self.assertFalse(server.Page.allowed(req))

    def test_validated_money_all_writes(self):
        for section in ("alerts", "custom"):
            for invalid in [0, 1_000_000, -1, True, 1.001, "25.99"]:
                with self.assertRaises(ValueError):
                    server.save(dict(rev=0, desk={section: {"gpu-1234": invalid}}))
        self.assertEqual(server.save(dict(rev=0, desk={"custom": {"cpu-1234": 999999.99}}))["rev"], 1)

    def test_small_cpu_and_model_fences(self):
        import planner
        import runner

        with patch.object(runner.os, "process_cpu_count", create=True, return_value=2):
            self.assertEqual(runner.cpu_threads(), ("1", "1"))
        plan = dict(tools=["solve_build"], constraints=dict(wifi=False, quiet=True))
        fenced = "<think>routing</think>\n" + "\x60" * 3 + "json\n" + json.dumps(plan) + "\n" + "\x60" * 3
        self.assertEqual(planner.validate(fenced, "不需要 WiFi，希望安静"), plan)
        self.assertEqual(planner.validate(fenced, "普通办公")["constraints"], {})
        with self.assertRaises(ValueError):
            planner.validate("extra " + fenced)
        self.assertNotIn("delta", planner.SCHEMA["properties"])
        self.assertEqual(set(planner.OPTIONS), {"wifi", "white", "monitor", "rt", "quiet", "cuda"})

    def test_storage(self):
        old = server.index()
        server.save(dict(rev=old["rev"], desk={"builds": ["foo"]}))
        with self.assertRaises(ValueError):
            server.save(dict(rev=old["rev"], desk={"builds": ["bar"]}))
        server.initialize()
        self.assertEqual(server.index()["desk"]["builds"], ["foo"])

    def test_two_retail_observations(self):
        rows = [
            dict(channel="京东", condition="全新", date="2026-12-29", price=1350.01, shop="甲"),
            dict(channel="京东", condition="全新", date="2026-12-29", price=1299, shop="乙"),
        ]
        server.save({"rev": 0, "desk": {"stores": {"test": rows}}})
        server.initialize()
        self.assertEqual(server.index()["desk"]["stores"]["test"], rows)
        with server.db() as conn:
            self.assertEqual(
                conn.execute("select sum(paid_fen) from retail_observation").fetchone()[0], 264901
            )
        with self.assertRaises(ValueError):
            server.save({"rev": 1, "desk": {"stores": {"test": [dict(rows[0], price=-1)]}}})
        self.assertEqual(server.index()["rev"], 1)
        self.assertEqual(server.index()["desk"]["stores"]["test"], rows)
        server.save({"rev": 1, "desk": {"stores": {}}})
        self.assertFalse(server.index()["desk"].get("stores"))

    def test_race(self):
        def submit(i):
            try:
                server.save(dict(rev=0, desk={"builds": [i]}))
                return 1
            except ValueError:
                return 0

        with ThreadPoolExecutor(4) as pool:
            self.assertEqual(sum(pool.map(submit, range(6))), 1)

    def test_host(self):
        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Page)
        self.addCleanup(http.server_close)
        self.addCleanup(http.shutdown)
        http.host = "127.0.0.1:" + str(http.server_port)
        pool = Thread(target=http.serve_forever, daemon=True)
        pool.start()
        url = "http://" + http.host
        opener = build_opener(ProxyHandler({}))
        with self.assertRaises(HTTPError) as bad:
            opener.open(url + "/api/data")
        self.assertEqual(bad.exception.code, 403)
        bad.exception.close()
        headers = {"X-Desk": server.TOKEN}
        with self.assertRaises(HTTPError) as bad:
            opener.open(Request(url + "/api/save", b"{}", headers))
        self.assertEqual(bad.exception.code, 403)
        bad.exception.close()
        with opener.open(Request(url + "/api/data", headers=headers)) as ok:
            self.assertEqual(ok.status, 200)
            self.assertNotIn("AI_API_KEY", ok.read().decode("utf8"))

    def test_failed_sync(self):
        key = server.catalog["items"][0]["id"]
        with patch("sources.catalog", side_effect=OSError("no external network")):
            server.update()
        self.assertEqual(server.sync["state"], "error")
        self.assertEqual(key, server.catalog["items"][0]["id"])

    def test_detail_disagreement_never_overwrites_dated_prices(self):
        key = next(k for k, series in server.history.items() if len(series) > 2 and server.ids[k]["price"])
        old = server.history[key].copy()
        first = min(old)
        with patch("sources.history", return_value=[(first, old[first] + 1)]):
            with self.assertRaisesRegex(ValueError, "同日报价不一致"):
                server.detail(key)
        self.assertEqual(server.history[key], old)
        with server.db() as conn:
            self.assertEqual(conn.execute("select count(*) from looked where id=?", (key,)).fetchone()[0], 0)

    def test_sync_log_bounded_newest_first_and_persisted(self):
        for i in range(33):
            server.finish_sync(count=i)
        server.initialize()
        events = server.audit_trail()["events"]
        self.assertEqual([e["count"] for e in events], list(range(32, 2, -1)))
        self.assertFalse({"desk", "offers", "custom", "token", "link"}.intersection(events[0]))

    def test_history_cache(self):
        key = server.catalog["items"][0]["id"]
        with patch("sources.history", return_value=[["2026-06-01", 230]]) as probe:
            server.detail(key)
            server.detail(key)
            self.assertEqual(probe.call_count, 1)
            self.assertIn(["2026-06-01", 230], [list(t) for t in server.detail(key)["series"]])

    def test_docker_probe_checks_host_status_and_mode(self):
        import healthcheck

        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Page)
        self.addCleanup(http.server_close)
        self.addCleanup(http.shutdown)
        http.host = "127.0.0.1:18456"
        Thread(target=http.serve_forever, daemon=True).start()
        with patch.object(server, "CONTAINER", True):
            self.assertTrue(healthcheck.probe(http.server_port, 18456))
            self.assertFalse(healthcheck.probe(http.server_port, 8456))
        with patch.object(server, "CONTAINER", False):
            self.assertFalse(healthcheck.probe(http.server_port, 18456))
        with self.assertRaises(ValueError):
            healthcheck.probe(http.server_port, "0")

    def test_container_api(self):
        import os
        import subprocess

        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Page)
        self.addCleanup(http.server_close)
        self.addCleanup(http.shutdown)
        http.host = "127.0.0.1:" + str(http.server_port)
        Thread(target=http.serve_forever, daemon=True).start()
        with patch.object(server, "CONTAINER", True):
            subprocess.run(
                [
                    sys.executable,
                    "-B",
                    "-X",
                    "utf8",
                    str(Path(__file__).resolve().parents[2] / "scripts" / "verify-container.py"),
                ],
                env={**os.environ, "RADAR_LOCAL_PORT": str(http.server_port)},
                timeout=30,
                check=True,
            )

    def test_hardware_filter(self):
        data = server.hardware.normalize(
            {
                "cpu": [{"Name": "Demo CPU", "NumberOfCores": 6, "ProcessorId": "PRIVATE"}],
                "gpu": [{"Name": "Example GPU", "DeviceID": "PRIVATE"}],
                "ram": [
                    {
                        "PartNumber": "Example",
                        "Capacity": 17179869184,
                        "SMBIOSMemoryType": 34,
                        "SerialNumber": "PRIVATE",
                    }
                ],
                "chassis": [{"ChassisTypes": [10]}],
                "system": [{"Caption": "Windows", "UserName": "PRIVATE"}],
            }
        )
        self.assertTrue(data["portable"])
        self.assertIn("DDR5", data["items"][2]["spec"])
        self.assertEqual(data["items"][2]["capacity"], 16)
        self.assertNotIn("PRIVATE", json.dumps(data))

    def test_graphics_memory(self):
        data = {"gpu": [{"Name": "Card", "AdapterRAM": 4294967295}]}
        result = server.hardware.normalize(data, [["Card", 16 * 2**30]])
        self.assertIn("16,384 MiB", result["items"][0]["spec"])
        self.assertIn(
            "16,384 MiB", server.hardware.normalize(data, [["Card", 16 * 2**30]] * 3)["items"][0]["spec"]
        )
        for unknown in ([], [["Card", 2**30], ["Card", 2**31]], [["Other", 2**30]]):
            self.assertNotIn("MiB", server.hardware.normalize(data, unknown)["items"][0]["spec"])
        with patch("subprocess.run", side_effect=OSError()):
            self.assertEqual(server.hardware._memory_rows(), [])

    def test_hardware_consent(self):
        with patch.object(server.hardware, "available", return_value=True), patch("subprocess.run") as run:
            for request in [{}, {"consent": False}, {"consent": 1}, {"consent": True, "path": "x"}]:
                with self.assertRaises(ValueError):
                    server.hardware.detect(request)
            run.assert_not_called()
        with patch.object(server.hardware, "available", return_value=False), self.assertRaises(ValueError):
            server.hardware.detect({"consent": True})
        self.assertNotIn("hardware", server.index()["desk"])

    def test_agent_schema(self):
        import planner

        result = planner.validate(
            '{"tools":["check_conflicts"],"constraints":{"budget":8000,"res":1,"ram":16},"delta":2000}',
            "检查电源",
        )
        self.assertEqual(result["constraints"], {})
        self.assertNotIn("delta", result)
        for invalid in [
            '{"tools":["shell"],"constraints":{}}',
            '{"tools":["solve_build"],"constraints":{"use":true}}',
            '{"tools":["check_conflicts"],"constraints":{"budget":-1}}',
            '{"tools":["check_conflicts","solve_build","query_price_trend","find_alternatives"],"constraints":{}}',
            '{"tools":["check_conflicts"],"constraints":{},"price":1}',
            "not json",
        ]:
            with self.assertRaises(ValueError):
                planner.validate(invalid)

    def test_cloud_config_and_limits(self):
        settings = {
            "AI_API_KEY": "test-only",
            "AI_MODEL": "sample",
            "AI_BASE_URL": "https://example.invalid",
            "AI_DAILY_BUDGET": "",
            "AI_INPUT_PER_M": "0.6",
            "AI_OUTPUT_PER_M": "1.5",
        }
        with patch("requests.Session.post") as send, patch.object(server, "config", return_value=settings):
            request = dict(mode="cloud", consent=True, question="核对主板")
            with self.assertRaisesRegex(ValueError, "格式"):
                server.ask(request)
            settings["AI_DAILY_BUDGET"] = "0.000001"
            with self.assertRaisesRegex(ValueError, "不足"):
                server.ask(request)
            send.assert_not_called()

    def test_mock_ai(self):
        with (
            patch("requests.Session.post") as send,
            patch.object(
                server,
                "config",
                return_value=dict(
                    AI_BASE_URL="https://example.invalid/v1",
                    AI_MODEL="test",
                    AI_INPUT_PER_M="1",
                    AI_OUTPUT_PER_M="1",
                    AI_DAILY_BUDGET="1",
                    AI_API_KEY="test-only",
                ),
            ),
        ):
            req = dict(mode="cloud", question="现在买？")
            with self.assertRaises(ValueError):
                server.ask(req)
            self.assertFalse(send.called)
            req.update(consent=True)
            send.return_value.status_code = 200
            send.return_value.json.return_value = {
                "choices": [{"message": {"content": "price"}}],
                "usage": {"prompt_tokens": 32, "completion_tokens": 1},
            }
            self.assertEqual(server.ask(req)["route"], "price")
            self.assertTrue(server.ask(req)["cached"])
            self.assertEqual(send.call_count, 1)
            with self.assertRaises(ValueError):
                server.ask(dict(req, consent=False))
            self.assertEqual(server.index()["ai"]["usage"][:3], [1, 32, 1])
            send.return_value.json.return_value = {
                "choices": [{"message": {"content": "9999元，你的显卡有问题"}}]
            }
            with self.assertRaises(ValueError):
                server.ask(dict(req, question="有风险吗"))
            self.assertNotIn("test-only", json.dumps(server.index(), ensure_ascii=False))

    def test_xlsx(self):
        import openpyxl

        w = openpyxl.Workbook()
        w.active.append(["主板", "B650M-K", 650])
        w.active.append(["CPU", "7500F"])
        b = io.BytesIO()
        w.save(b)
        w.close()
        self.assertEqual(server.spreadsheet(b.getvalue())["text"], "主板 B650M-K 650\nCPU 7500F")

    def test_ocr(self):
        from PIL import Image, ImageDraw, ImageFont

        image = Image.new("RGB", (1050, 270), "white")
        face = next(
            (
                p
                for p in [
                    "C:/Windows/Fonts/msyh.ttc",
                    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
                    "/System/Library/Fonts/PingFang.ttc",
                    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                ]
                if Path(p).exists()
            ),
            None,
        )
        font = ImageFont.truetype(face, 40) if face else ImageFont.load_default(size=40)
        draw = ImageDraw.Draw(image)
        draw.text((45, 40), "CPU     i5-12400F", fill="black", font=font)
        draw.text((45, 130), "GPU    RTX 5060", fill="black", font=font)
        tmp = io.BytesIO()
        image.save(tmp, "PNG")
        text = server.recognize(tmp.getvalue())["text"]
        self.assertIn("12400", text)
        self.assertIn("5060", text)
        with self.assertRaises(ValueError):
            server.recognize(b"not supported")


if __name__ == "__main__":
    unittest.main(verbosity=2)
