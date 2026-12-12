#!/usr/bin/env bash
# ใช้ต่อจาก update-data.sh ใน GitHub Actions
#   bash scripts/open-pr.sh         ส่งสาขา data-update ขึ้น GitHub แล้วเปิด (หรืออัปเดต) Pull Request เข้า main
#   bash scripts/open-pr.sh close   ต้นทางไม่ต่างจาก main แล้ว: ปิด PR ค้างเก่าของสาขา data-update (กันคนกด Merge ของที่ล้าสมัย)
# ต้องมี: gh (มีในเครื่อง runner ของ GitHub), GH_TOKEN, PR_BODY_FILE (โหมดเปิด PR), GITHUB_REPOSITORY
# ไม่ merge อะไรเอง และไม่แตะ main
set -euo pipefail

BRANCH="${BRANCH:-data-update}"
BASE="${BASE:-main}"
existing="$(gh pr list --head "$BRANCH" --base "$BASE" --state open --json number --jq '.[0].number // empty')"

if [ "${1:-open}" = "close" ]; then
  if [ -n "$existing" ]; then
    gh pr close "$existing" --comment "ปิดอัตโนมัติ: ชุดข้อมูลต้นทางตอนนี้ไม่ต่างจากรายชื่อบน main แล้ว"
    echo "Closed stale PR #$existing"
  else
    echo "No open $BRANCH PR to close."
  fi
  exit 0
fi

: "${PR_BODY_FILE:?PR_BODY_FILE is not set}"
# สาขา data-update เป็นของบอทเท่านั้น: เขียนทับทุกรอบเพื่อให้ตรงกับ main ล่าสุด + ข้อมูลต้นทางล่าสุด
git push --force origin "HEAD:refs/heads/$BRANCH"
title="$(git log -1 --format=%s)"

if [ -n "$existing" ]; then
  gh pr edit "$existing" --title "$title" --body-file "$PR_BODY_FILE"
  echo "Updated PR #$existing"
elif gh pr create --base "$BASE" --head "$BRANCH" --title "$title" --body-file "$PR_BODY_FILE"; then
  echo "Opened a new PR"
else
  url="https://github.com/${GITHUB_REPOSITORY}/compare/${BASE}...${BRANCH}?expand=1"
  echo "::error::ส่งสาขา $BRANCH ขึ้นแล้ว แต่ GitHub ไม่ยอมให้ Actions เปิด PR เอง ให้เปิดเองที่ $url หรือเปิดสิทธิ์ที่ Settings > Actions > General > 'Allow GitHub Actions to create and approve pull requests'"
  echo "เปิด Pull Request ที่นี่: $url" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  exit 1
fi
