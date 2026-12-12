#!/usr/bin/env bash
# อัปเดต data.js จากชุดข้อมูลต้นทาง (Shelter Now) ด้วยกฎคัดกรองของเว็บนี้ (scripts/build_data.py)
#   - ข้อมูลต้นทางไม่เปลี่ยน หรือเปลี่ยนแล้วชุดแถวเท่าเดิม: ไม่ทำอะไร
#   - ข้อมูลผิดปกติ (ไฟล์ขาด, พิกัดเลื่อนทั้งชุด, จำนวนแถวเปลี่ยนเกิน 15%): หยุดด้วย error, data.js ไม่ถูกแตะ
#   - ผ่านด่านตรวจและมีการเปลี่ยนจริง: เขียน data.js ใหม่ และ (ถ้า COMMIT=true) commit ให้
# ตัวแปร: UPSTREAM_URL (ค่าเริ่มต้น GitHub ของต้นทาง), FORCE=true (ข้ามด่านเทียบกับข้อมูลเดิม), COMMIT=true
set -euo pipefail

UPSTREAM_URL="${UPSTREAM_URL:-https://github.com/isaachorowitz/shelters.git}"
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

git clone --quiet --depth 1 "$UPSTREAM_URL" "$tmp/up"
sha="$(git -C "$tmp/up" rev-parse --short=7 HEAD)"
test -f "$tmp/up/data/shelters.json" || { echo "REJECTED: data/shelters.json not found in upstream (layout changed?)" >&2; exit 2; }

extra=()
[ "${FORCE:-false}" = "true" ] && extra+=(--force)

python3 scripts/build_data.py "$tmp/up/data/shelters.json" "$tmp/data.js" \
  --current data.js --date "$(TZ=Asia/Jerusalem date +%F)" --source "isaachorowitz/shelters@$sha" \
  --log "$tmp/build.log" ${extra[@]+"${extra[@]}"} | tee "$tmp/out.txt"

if [ ! -f "$tmp/data.js" ]; then
  echo "No change: data.js stays as it is."
  exit 0
fi

cp "$tmp/data.js" data.js
echo "data.js updated from upstream $sha"

if [ "${COMMIT:-false}" = "true" ]; then
  git add data.js
  git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
    commit --quiet -m "Update shelter data from upstream $sha" -m "$(grep -v '^WROTE' "$tmp/out.txt")"
  git log --oneline -1
fi
