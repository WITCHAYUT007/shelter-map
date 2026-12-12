"""สร้าง data.js (รายชื่อที่หลบภัย) จากชุดข้อมูล Shelter Now (isaachorowitz/shelters, data/shelters.json)

กฎคัดกรองด้านล่างคือการแก้ข้อมูลที่ทำไว้แล้วของเว็บนี้ (ตัดชั้นข้อมูลไฮฟาที่พิกัดเลื่อน,
ตัดแถวที่พิกัดขัดกับเมืองในที่อยู่, ติดป้ายสถานที่ที่เข้าไม่ได้เสมอ) ห้ามถอดออก
ข้อมูลต้นทางที่อัปเดตมาใหม่จึงต้องผ่านกฎชุดนี้ทุกครั้ง

Usage:
  python3 scripts/build_data.py SRC OUT [--log FILE] [--current data.js] [--date YYYY-MM-DD]
                                [--source LABEL] [--force]

  --current  data.js ตัวที่ใช้อยู่ ใช้เทียบ: ถ้าชุดแถวไม่เปลี่ยนจะไม่เขียนอะไร (exit 0, พิมพ์ UNCHANGED)
             และใช้เป็นฐานของด่านตรวจ (จำนวนแถวไม่ผิดปกติ, พิกัดไม่เลื่อนทั้งชุด)
  --force    ข้ามเฉพาะด่านเทียบกับ data.js เดิม (จำนวนแถว, พิกัดเลื่อน, สัดส่วนประเภท) ใช้หลังเจ้าของเว็บดูแล้วว่า
             การเปลี่ยนใหญ่นั้นถูกต้อง ส่วนด่านสัมบูรณ์ (ช่วงจำนวนแถว, พิกัดนอกอิสราเอล, รูปแบบไฟล์) ใช้เสมอ
Exit: 0 สำเร็จหรือไม่เปลี่ยน, 2 ข้อมูลไม่ผ่านด่านตรวจ (ไม่เขียนไฟล์)
"""
import argparse, collections, json, math, os, re, statistics, sys

KEEP_TYPES = {"public_shelter": 0, "bomb_shelter": 0, "reinforced_shelter": 0,
              "fortified_space": 1, "carmelit_station": 2}
DROP_SOURCES = {"arcgis_shelters_temporary_2025", "arcgis_הצבת_מקלטים_בשטח",
                "arcgis_FindMyShelter", "arcgis_מקלטים_במוסדות_חינוך", "google_places",
                # coordinates of this Haifa layer are ~2 km south-west of the same shelters in the other Haifa layers
                "haifa_datacity"}
CLOSED = ("סגור זמנית", "לא לפתיחה", "נעול", "לא תקין", "לא כשיר", "מושבת", "לא בשימוש")
HOURS = re.compile(r"\d{1,2}:\d{2}")
RESTRICTED = re.compile('בית ספר|בית הספר|בי"ס|ביה"ס|בי״ס|ביה״ס|גן ילדים|גני ילדים|מעון|משפחת|ממ"ד|ממ״ד|School', re.I)
# places that are usually locked outside opening hours or used as storage
ACCESS = re.compile('בית כנסת|בית־כנסת|ישיבה|מקווה|מועדון|נוער|נעורים|מתנ"ס|מרכז קהילתי|מחסן|מרתף|חנות|ארכיון|משרד')
NEARBY = re.compile(r"(ליד|מול|בסמוך)\s*(ה)?\s*$")      # "next to the club" is not the club
# sources that copy the city into the end of the address text
CITY_IN_ADDRESS = {"miklat_finder_d4g", "haifa_pdf"}
TYPED = {"ירושלים": (31.778, 35.22), "תל אביב": (32.0853, 34.7818), "חיפה": (32.8, 34.99), "באר שבע": (31.252, 34.791),
         "אשקלון": (31.669, 34.574), "אשדוד": (31.801, 34.65), "שדרות": (31.525, 34.596), "נתניה": (32.329, 34.857),
         "נהריה": (33.006, 35.095), "עפולה": (32.607, 35.29), "אילת": (29.556, 34.952)}

# ---- ด่านตรวจ (guards) ----
REQUIRED_KEYS = {"lat", "lng", "type", "sources", "confidence"}
MIN_INPUT_ROWS = 5000            # upstream has ~7,600
ABS_OUT_RANGE = (4000, 8000)     # when there is no current data.js to compare with
MAX_COUNT_CHANGE = 0.15          # new row count vs current row count
MAX_OUTSIDE_SHARE = 0.01         # rows outside Israel's box (same box as inIsrael() in app.js)
MAX_KIND_SHIFT = 0.10            # share of any one kind (0/1/2/3) may move by at most 10 points
MIN_STILL_THERE = 0.85           # share of current shelters that still have a new row within MATCH_M metres
MATCH_M = 30
BOX = (29.4, 33.4, 34.2, 35.95)  # lat min, lat max, lng min, lng max


class Reject(Exception):
    pass


def metres(a, b, c, d):
    return math.hypot((a - c) * 111000, (b - d) * 94500)


def hav(a, b, c, d):
    r = math.pi / 180
    x = math.sin((c - a) * r / 2); y = math.sin((d - b) * r / 2)
    return 2 * 6371000 * math.asin(math.sqrt(x * x + math.cos(a * r) * math.cos(c * r) * y * y))


def clean(v):
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    v = str(v if v is not None else "").strip()
    if v.endswith(".0") and v[:-2].isdigit():
        v = v[:-2]
    return "" if v.lower() in ("unknown", "none", "null") else v


def build(rows, note):
    # pass 1: the same filters as before
    cands = []
    for r in sorted(rows, key=lambda r: r["confidence"] != "high"):
        if r["confidence"] == "low" or r["type"] not in KEEP_TYPES:
            continue
        srcs = set(r["sources"].split(","))
        if srcs & DROP_SOURCES:
            continue
        name, addr = clean(r.get("name")), clean(r.get("address"))
        if addr == name:
            addr = ""
        text = name + " " + addr
        if any(w in text for w in CLOSED) or HOURS.search(text):
            continue
        cands.append((r, srcs, name, addr, clean(r.get("city_he"))))

    # centres for the city check: the 11 named cities, plus the median of every other city that has 8+ rows
    C = dict(TYPED)
    byc = collections.defaultdict(list)
    for r, s, n, a, c in cands:
        if c and c not in C:
            byc[c].append((r["lat"], r["lng"]))
    for c, pts in byc.items():
        if len(pts) >= 8:
            C[c] = (statistics.median(p[0] for p in pts), statistics.median(p[1] for p in pts))
    limit = lambda c: 15000 if c in TYPED else 20000
    near_city = lambda c, lat, lng: hav(C[c][0], C[c][1], lat, lng) <= limit(c)

    def check_city(lat, lng, srcs, addr, city):
        """returns (action, city): keep / drop. Positions that contradict the city written in the address are dropped."""
        end = next((c for c in sorted(C, key=len, reverse=True) if addr == c or addr.endswith(" " + c)), None)
        if not city:
            if end and (srcs & CITY_IN_ADDRESS) and not near_city(end, lat, lng):
                return "drop", city
            return "keep", city
        if city not in C or near_city(city, lat, lng):
            return "keep", city
        if end and end != city and near_city(end, lat, lng):
            return "keep", end                                   # the address names the right city
        if "haifa_pdf" in srcs and near_city("חיפה", lat, lng):
            return "keep", "חיפה"
        if (end == city and srcs & CITY_IN_ADDRESS) or (city == "חיפה" and "haifa_pdf" in srcs):
            return "drop", city                                  # address says one city, coordinates are in another
        return "keep", ""                                        # the label was copied from a street name

    kept, grid = [], {}
    for r, srcs, name, addr, city in cands:
        lat, lng = r["lat"], r["lng"]
        act, new_city = check_city(lat, lng, srcs, addr, city)
        if act == "drop":
            note("DROP position/city conflict:", city, "|", name, "|", addr, "|", lat, lng, "|", r["sources"])
            continue
        if new_city != city:
            note("CITY", repr(city), "->", repr(new_city), "|", name, "|", addr)
            city = new_city
        key = (int(lat * 2000), int(lng * 2000))
        near = (p for i in (-1, 0, 1) for j in (-1, 0, 1) for p in grid.get((key[0] + i, key[1] + j), []))
        if any(metres(lat, lng, p[0], p[1]) < 15 for p in near):
            continue
        text = name + " " + addr
        kind = KEEP_TYPES[r["type"]]
        if RESTRICTED.search(text):
            kind = 3
        elif any(not NEARBY.search(text[max(0, m.start() - 12):m.start()]) for m in ACCESS.finditer(text)):
            if kind != 3:
                note("ACCESS flagged:", name, "|", addr, "|", city)
            kind = 3
        row = [round(lat, 6), round(lng, 6), kind, name, addr, city]
        kept.append(row)
        grid.setdefault(key, []).append(row)
    return kept


def rows_line(kept):
    return "window.SHELTERS=" + json.dumps(kept, ensure_ascii=False, separators=(",", ":")) + ";\n"


def read_current(path):
    """(rows_line, rows) of an existing data.js, or (None, None) when there is nothing usable."""
    try:
        with open(path, encoding="utf-8") as f:
            first = f.readline()
        m = re.fullmatch(r"window\.SHELTERS=(.*);\n", first, re.S)
        return first, json.loads(m.group(1)) if m else None
    except (OSError, ValueError):
        return None, None


def check_input(rows):
    if not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
        raise Reject("input is not a JSON list of objects")
    if len(rows) < MIN_INPUT_ROWS:
        raise Reject("input has only %d rows (expected at least %d); upstream file looks truncated" % (len(rows), MIN_INPUT_ROWS))
    bad = next((r for r in rows if not REQUIRED_KEYS <= r.keys()), None)
    if bad is not None:
        raise Reject("input rows are missing keys: %s (upstream format changed?)" % sorted(REQUIRED_KEYS - bad.keys()))
    if not all(isinstance(r["lat"], (int, float)) and isinstance(r["lng"], (int, float)) for r in rows):
        raise Reject("input has non-numeric coordinates")


def check_output(kept, current_rows, force):
    """returns a list of facts to print; raises Reject when the new data must not go live without a person looking."""
    facts = []
    lat0, lat1, lng0, lng1 = BOX
    inside = [r for r in kept if lat0 < r[0] < lat1 and lng0 < r[1] < lng1]
    outside = len(kept) - len(inside)
    if kept and outside / len(kept) > MAX_OUTSIDE_SHARE:
        raise Reject("%d of %d rows are outside Israel's box (limit %.0f%%)" % (outside, len(kept), MAX_OUTSIDE_SHARE * 100))
    if outside:
        facts.append("dropped %d row(s) outside Israel's box" % outside)
    n = len(inside)
    # absolute limits always apply (also with --force): yesterday's file is not a safe yardstick when it changes a little every day
    if not ABS_OUT_RANGE[0] <= n <= ABS_OUT_RANGE[1]:
        raise Reject("%d rows after filtering; expected %d-%d (edit ABS_OUT_RANGE in scripts/build_data.py if this is intended)" % ((n,) + ABS_OUT_RANGE))
    kinds = collections.Counter(r[2] for r in inside)
    facts.append("kinds (0 public, 1 fortified, 3 may be locked): " + ", ".join("%d=%d" % (k, kinds[k]) for k in sorted(kinds)))
    facts.append("rows without name: %d, without address: %d" % (sum(1 for r in inside if not r[3]), sum(1 for r in inside if not r[4])))
    if current_rows is None:
        return inside, facts
    old = len(current_rows)
    change = (n - old) / old
    facts.append("rows: %d -> %d (%+.1f%%)" % (old, n, change * 100))
    old_kinds = collections.Counter(r[2] for r in current_rows)
    facts.append("kinds before: " + ", ".join("%d=%d" % (k, old_kinds[k]) for k in sorted(old_kinds)))
    worst = max(abs(kinds[k] / n - old_kinds[k] / old) for k in set(kinds) | set(old_kinds))
    # how many of today's shelters still exist (same spot, within MATCH_M metres)?
    grid = {}
    for r in inside:
        grid.setdefault((int(r[0] * 1000), int(r[1] * 1000)), []).append(r)
    kept_old = sum(1 for o in current_rows
                   if any(metres(o[0], o[1], p[0], p[1]) <= MATCH_M
                          for i in (-1, 0, 1) for j in (-1, 0, 1)
                          for p in grid.get((int(o[0] * 1000) + i, int(o[1] * 1000) + j), [])))
    share = kept_old / old
    facts.append("current shelters still present within %d m: %.1f%%" % (MATCH_M, share * 100))
    if not force:
        if abs(change) > MAX_COUNT_CHANGE:
            raise Reject("row count changed %+.1f%% (limit %.0f%%)" % (change * 100, MAX_COUNT_CHANGE * 100))
        if share < MIN_STILL_THERE:
            raise Reject("only %.1f%% of current shelters are still where they were (limit %.0f%%): coordinates moved?" % (share * 100, MIN_STILL_THERE * 100))
        if worst > MAX_KIND_SHIFT:
            raise Reject("the mix of shelter kinds shifted by %.0f points (limit %.0f): labels changed?" % (worst * 100, MAX_KIND_SHIFT * 100))
    return inside, facts


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("src"); ap.add_argument("out")
    ap.add_argument("--log"); ap.add_argument("--current"); ap.add_argument("--date"); ap.add_argument("--source")
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args(argv)
    if a.date and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", a.date):
        ap.error("--date must look like 2026-12-10")
    if a.source and not re.fullmatch(r"[\w./@-]{1,80}", a.source):
        ap.error("--source may only contain letters, digits and . / @ _ -")
    log = open(a.log, "w", encoding="utf-8") if a.log else None
    note = (lambda *x: print(*x, file=log)) if log else (lambda *x: None)
    try:
        with open(a.src, encoding="utf-8") as f:
            rows = json.load(f)
        check_input(rows)
        kept = build(rows, note)
        cur_line, cur_rows = read_current(a.current) if a.current else (None, None)
        kept, facts = check_output(kept, cur_rows, a.force)
    except (Reject, ValueError, KeyError, TypeError) as e:
        print("REJECTED: %s" % e, file=sys.stderr)
        return 2
    print("input rows: %d -> kept %d" % (len(rows), len(kept)))
    for f in facts:
        print(" ", f)
    line = rows_line(kept)
    if cur_line is not None and line == cur_line:
        print("UNCHANGED: the shelter list is identical to %s, nothing written" % a.current)
        return 0
    info = ""
    if a.date:
        info = "window.SHELTERS_INFO=" + json.dumps({"built": a.date, "source": a.source or ""}, separators=(",", ":")) + ";\n"
    tmp = a.out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(line + info)
    os.replace(tmp, a.out)
    print("WROTE %s (%d rows%s)" % (a.out, len(kept), ", built " + a.date if a.date else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
