#!/usr/bin/env bash
# อัปเดต data.js จากชุดข้อมูลต้นทาง (Shelter Now) ด้วยกฎคัดกรองของเว็บนี้ (scripts/build_data.py)
#   - ข้อมูลต้นทางไม่เปลี่ยน หรือเปลี่ยนแล้วชุดแถวเท่าเดิม: ไม่ทำอะไร
#   - ข้อมูลผิดปกติ (ไฟล์ขาด, พิกัดเลื่อนทั้งชุด, จำนวนแถวหรือสัดส่วนประเภทเปลี่ยนมาก): หยุดด้วย error, data.js ไม่ถูกแตะ
#   - ผ่านด่านตรวจและมีการเปลี่ยนจริง: เขียน data.js ใหม่ และ (ถ้า COMMIT=true) commit ไว้บนสาขา data-update
#     ไม่แตะ main เด็ดขาด การเอาเข้า main ทำผ่าน Pull Request ที่เจ้าของเว็บกดอนุมัติเอง (ดู scripts/open-pr.sh)
# ตัวแปร: UPSTREAM_URL (ค่าเริ่มต้น GitHub ของต้นทาง), FORCE=true (ข้ามด่านเทียบกับข้อมูลเดิม), COMMIT=true,
#         PR_BODY_FILE (ไฟล์ที่จะเขียนคำอธิบาย PR ลงไป), GITHUB_OUTPUT (ถ้ามี จะเขียน changed=true/false)
set -euo pipefail

UPSTREAM_URL="${UPSTREAM_URL:-https://github.com/isaachorowitz/shelters.git}"
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

out() { [ -n "${GITHUB_OUTPUT:-}" ] && echo "$1" >> "$GITHUB_OUTPUT" || true; }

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
  out "changed=false"
  exit 0
fi

cp "$tmp/data.js" data.js
echo "data.js updated from upstream $sha"

if [ "${COMMIT:-false}" = "true" ]; then
  git checkout -q -B data-update
  git add data.js
  git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
    commit --quiet -m "Update shelter data from upstream $sha" -m "$(grep -v '^WROTE' "$tmp/out.txt")"
  git log --oneline -1
  if [ -n "${PR_BODY_FILE:-}" ]; then
    {
      echo "ชุดข้อมูลต้นทาง isaachorowitz/shelters (commit \`$sha\`) ต่างจากรายชื่อที่หลบภัยบน main และผ่านด่านตรวจอัตโนมัติแล้ว"
      echo
      echo "**ก่อนกด Merge ให้ดูตัวเลขเหล่านี้ว่าสมเหตุสมผล:**"
      echo
      echo '```'
      grep -v '^WROTE' "$tmp/out.txt"
      echo '```'
      echo
      echo "- Merge แล้วข้อมูลใหม่จะไปถึงมือถือของพ่อเมื่อเปิดแอปตอนมีเน็ต (GitHub Pages สร้างเว็บใหม่ภายในไม่กี่นาที)"
      echo "- ถ้าไม่แน่ใจ ปิด PR นี้ไว้เฉยๆ ได้ ข้อมูลบนเว็บจะคงเดิม และรอบถัดไปจะสร้าง PR ใหม่ถ้าต้นทางยังต่าง"
      echo "- ดูรายการที่เปลี่ยนจริงในแท็บ Files changed (data.js เป็นไฟล์บรรทัดเดียว ให้ใช้ตัวเลขด้านบนเป็นหลัก)"
    } > "$PR_BODY_FILE"
  fi
  out "changed=true"
fi
