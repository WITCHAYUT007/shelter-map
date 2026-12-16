#!/usr/bin/env python3
"""ตรวจเว็บ shelter ก่อนส่งขึ้น main:  python3 scripts/check.py

ตรวจไฟล์ (ใช้ Python + node) แล้วเปิดเว็บจริงใน Chromium ด้วย GPS จำลอง (ใช้ Playwright)
ติดตั้ง Playwright ครั้งเดียว:  pip install playwright && playwright install chromium
ผลลัพธ์: exit 0 = ผ่านครบ, 1 = มีข้อไม่ผ่าน, 3 = ข้อที่รันได้ผ่าน แต่บางข้อถูกข้าม (ยังถือว่าตรวจไม่ครบ)
"""
import functools, http.server, pathlib, re, shutil, subprocess, sys, threading

sys.dont_write_bytecode = True
ROOT = pathlib.Path(__file__).resolve().parent.parent
failed, skipped = [], []


def check(name, ok, detail=""):
    print(("ผ่าน   " if ok else "ไม่ผ่าน ") + name + ("" if ok or not detail else "  -> " + str(detail)))
    if not ok:
        failed.append(name)


def static_checks():
    if shutil.which("node"):
        for f in ("app.js", "data.js", "places.js", "sw.js"):
            r = subprocess.run(["node", "--check", str(ROOT / f)], capture_output=True, text=True)
            check("ไวยากรณ์ " + f, r.returncode == 0, r.stderr.strip()[:300])
    else:
        skipped.append("ตรวจไวยากรณ์ (ไม่มี node)")

    sys.path.insert(0, str(ROOT / "scripts"))
    import build_data as b
    _, rows = b.read_current(str(ROOT / "data.js"))
    lo, hi = b.ABS_OUT_RANGE
    check("data.js อ่านได้", rows is not None)
    if rows is not None:
        check("จำนวนจุดอยู่ในช่วง %d-%d" % (lo, hi), lo <= len(rows) <= hi, len(rows))
        lat0, lat1, lng0, lng1 = b.BOX
        out = sum(1 for r in rows if not (lat0 < r[0] < lat1 and lng0 < r[1] < lng1))
        check("พิกัดทุกจุดอยู่ในอิสราเอล", out == 0, "%d จุดอยู่นอกกรอบ" % out)

    sw = (ROOT / "sw.js").read_text(encoding="utf-8")
    block = re.search(r"const ASSETS = \[(.*?)\];", sw, re.S)
    assets = {a[2:] for a in re.findall(r"'(\./[^']*)'", block.group(1))} if block else set()
    check("อ่านรายการ ASSETS ใน sw.js ได้", bool(assets))
    missing = sorted(a for a in assets if a and not (ROOT / a).is_file())
    check("ไฟล์ใน ASSETS มีอยู่จริง", not missing, missing)
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    refs = {u[2:] if u.startswith("./") else u
            for u in re.findall(r"<(?:script|link)\b[^>]*?\b(?:src|href)=\"([^\"]+)\"", html)
            if not re.match(r"(https?:|data:|#)", u)}
    uncached = sorted(refs - assets)
    check("ไฟล์ที่ index.html เรียกใช้ อยู่ใน ASSETS (ใช้ออฟไลน์ได้)", not uncached, uncached)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def restricted_spot():
    """จุดประเภท 3 (อาจเข้าไม่ได้) ที่มีที่หลบภัยประเภทอื่นอยู่ในระยะราว 300 ม."""
    import build_data as b
    _, rows = b.read_current(str(ROOT / "data.js"))
    others = [r for r in rows or [] if r[2] != 3]
    for r in rows or []:
        if r[2] == 3 and any(20 < b.metres(r[0], r[1], o[0], o[1]) < 300 for o in others) \
                and not any(b.metres(r[0], r[1], o[0], o[1]) <= 20 for o in others):
            return r[0], r[1]
    return None


def browser_checks():
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        skipped.append("ตรวจในเบราว์เซอร์ (ยังไม่ได้ติดตั้ง Playwright)")
        return
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = "http://127.0.0.1:%d/" % server.server_address[1]
    errors = []

    def open_at(browser, lat, lng):
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, permissions=["geolocation"],
                                  geolocation={"latitude": lat, "longitude": lng, "accuracy": 10})
        # ตัดอินเทอร์เน็ตภายนอก (แผนที่/เส้นทาง) เพื่อให้ผลเหมือนกันทุกครั้ง
        ctx.route(re.compile(r"^https?://(?!127\.0\.0\.1)"), lambda route: route.abort())
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url)
        return ctx, page

    def nearest_shown(page, label):
        try:
            page.wait_for_selector("#cDistBox", state="visible", timeout=10000)
        except Exception:
            check(label, False, "การ์ดไม่แสดงระยะ: " + page.inner_text("#card")[:200])
            return
        dist = page.inner_text("#cDist")
        check(label, bool(re.fullmatch(r"\d{1,3} ม\.|1\.0 กม\.", dist.strip())), dist)
        check(label + ": ไม่พาไปจุดที่อาจเข้าไม่ได้", "อาจไม่เปิดให้คนทั่วไป" not in page.inner_text("#cBadges"))

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as e:
            server.shutdown()
            server.server_close()
            skipped.append("ตรวจในเบราว์เซอร์ (Playwright เปิด Chromium ไม่ได้: " + str(e).splitlines()[0] + ")")
            return
        ctx, page = open_at(browser, 32.0853, 34.7818)  # กลางเทลอาวีฟ
        nearest_shown(page, "GPS ในเทลอาวีฟ เจอที่หลบภัยใกล้สุด")

        spot = restricted_spot()
        if spot:
            ctx3, near = open_at(browser, spot[0], spot[1])
            nearest_shown(near, "ยืนติดจุดที่อาจเข้าไม่ได้ ต้องเลือกจุดอื่นแทน")
            ctx3.close()
        else:
            skipped.append("ตรวจการเลี่ยงจุดที่อาจเข้าไม่ได้ (ไม่พบจุดตัวอย่างใน data.js)")

        ctx2, far = open_at(browser, 13.7563, 100.5018)  # กรุงเทพ
        far.wait_for_timeout(2000)
        check("GPS นอกอิสราเอล ไม่แสดงระยะ", not far.is_visible("#cDistBox"))
        check("GPS นอกอิสราเอล มีคำเตือน", "นอกอิสราเอล" in far.inner_text("#cWarn"))
        ctx2.close()

        page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=15000)
        page.wait_for_function("caches.match('./data.js').then(Boolean)", timeout=15000)
        server.shutdown()
        server.server_close()
        ctx.set_offline(True)
        try:
            page.reload()
            nearest_shown(page, "ไม่มีเน็ต เปิดซ้ำยังหาที่หลบภัยได้")
        except Exception as e:
            check("ไม่มีเน็ต เปิดซ้ำยังหาที่หลบภัยได้", False, str(e).splitlines()[0])
        browser.close()
    check("ไม่มี JavaScript error", not errors, errors[:3])


static_checks()
browser_checks()
for s in skipped:
    print("ข้าม    " + s)
print("\nสรุป: ไม่ผ่าน %d ข้อ, ข้าม %d รายการ" % (len(failed), len(skipped)))
sys.exit(1 if failed else 3 if skipped else 0)
