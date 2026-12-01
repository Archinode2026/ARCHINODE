#!/bin/bash
# ═══════════════════════════════════════
#  브라우저 검사 13개를 돌린다 (A-766, 2026-12-01)
#
#  A-733 이 「13개가 더 있고 이 기계에서는 한 번도 안 돈다」고 적었고, A-764 가
#  처음으로 전부 돌렸다. **그 방법을 여기 적어 둔다** — 다음 사람이 다시
#  찾아내지 않게.
#
#  ★ 승리님 기기에서는 안 돈다: `cdn.playwright.dev` 가 망 허용목록에 403 이라
#    크로미움을 못 받는다(A-587·A-733 에서 확인, 우회하지 않았다). 그럴 때 이
#    스크립트는 **까닭을 적고 0 으로 나간다** — 실패로 세지 않는다. 「돌 수 있는
#    것만 돌았다」와 「전부 통과」는 다른 말이다(A-733 의 교훈).
#
#  ☆ 왜 바깥 호스트를 막는가: 쪽마다 구글 폰트·reCAPTCHA·파이어베이스를 부르고
#    그것이 막힌 망에서는 **쪽당 20초**씩 기다린다. 248쪽을 재려면 시간을 넘긴다.
#    `/etc/hosts` 로 127.0.0.1 에 묶으면 **즉시 거절**이 되어 0.3초로 떨어진다.
#    쪽을 바꾸는 것이 아니라 **재는 환경**만 바꾸는 것이다.
#    → 그래도 `/etc/hosts` 를 건드리는 일이므로 `BC_EDIT_HOSTS=1` 을 줘야 한다.
#
#  쓰기:
#      bash tools/run-browser-checks.sh              # 있으면 돌리고, 없으면 까닭을 적는다
#      BC_EDIT_HOSTS=1 bash tools/run-browser-checks.sh
#      BC_PORT=8321 BC_BATCH=62 bash tools/run-browser-checks.sh
# ═══════════════════════════════════════
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${BC_PORT:-8321}"
BATCH="${BC_BATCH:-62}"
cd "$ROOT" || exit 9

# ── ① 크로미움이 있나 ──
# ★ 「있나」가 아니라 **「되나」**를 묻는다. `executable_path` 는 브라우저를 못 받은
#   기계에서도 **경로를 돌려준다** — 그래서 첫 판이 승리님 기기에서 건너뛰지 않고
#   검사를 돌려 전부 실패했다. `check-all.py` 의 `have_playwright()` 가 2026-11-09 에
#   이미 같은 함정을 적어 두었는데(「모듈만 깔고 브라우저는 못 받은 기계」) 내가
#   그 교훈을 적어 둔 파일 옆에서 같은 실수를 했다 — A-760 과 같은 모양이다.
if ! python3 -c "
import os, sys
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    p = pw.chromium.executable_path
sys.exit(0 if (p and os.path.exists(p)) else 1)
" >/dev/null 2>&1; then
  echo "건너뜀  이 기계에는 playwright 크로미움이 없다 — 브라우저 검사 13개를 못 돌린다."
  echo "        까닭: \`cdn.playwright.dev\` 가 망 허용목록에 403 이다(A-587·A-733)."
  echo "        돌리는 곳: 크로미움이 있는 컨테이너로 저장소를 옮겨서 돌린다."
  echo "          tar czf /tmp/site.tgz --exclude=.git --exclude=node_modules \\"
  echo "              --exclude=assets/photos ."
  echo "          # 사진은 **쪽이 참조하는 것만** 따로 (전체 585장 중 458장 · 60MB)"
  echo "        ★ 이것은 **실패가 아니라 건너뜀**이다. 「전부 통과」라고 적지 말 것."
  exit 0
fi

# ── ② 바깥 호스트를 즉시 거절로 ──
if ! getent hosts fonts.googleapis.com 2>/dev/null | grep -q '^127\.0\.0\.1'; then
  if [ "${BC_EDIT_HOSTS:-0}" = "1" ]; then
    {
      echo ""
      echo "# ARCHINODE 브라우저 검사 — 바깥 호스트를 즉시 거절로 (tools/run-browser-checks.sh)"
      grep -rhoE 'https?://[a-z0-9.-]+\.[a-z]{2,}' --include=*.html --include=*.js . 2>/dev/null \
        | sed 's|https\?://||' | sort -u | grep -v '127.0.0.1\|localhost\|archinode' \
        | while read -r h; do echo "127.0.0.1 $h"; done
      for h in www.google.com www.gstatic.com apis.google.com accounts.google.com \
               www.googletagmanager.com www.google-analytics.com recaptcha.net \
               www.recaptcha.net identitytoolkit.googleapis.com securetoken.googleapis.com \
               firestore.googleapis.com; do echo "127.0.0.1 $h"; done
    } >> /etc/hosts 2>/dev/null \
      && echo "  바깥 호스트를 /etc/hosts 로 묶었다" \
      || echo "  ! /etc/hosts 에 못 썼다 — 쪽마다 망 대기로 느릴 수 있다"
  else
    echo "  ! 바깥 호스트가 안 묶여 있다 — 쪽당 20초씩 기다려 시간을 넘길 수 있다."
    echo "    묶으려면: BC_EDIT_HOSTS=1 bash tools/run-browser-checks.sh"
  fi
fi

# ── ③ 서버 ──
unset HTTPS_PROXY HTTP_PROXY https_proxy http_proxy
export ARCHINODE_ROOT="$ROOT"
if ! curl -s -o /dev/null "http://127.0.0.1:$PORT/index.html"; then
  (python3 -m http.server "$PORT" >/tmp/bc-httpd.log 2>&1 &)
  sleep 2
fi
curl -s -o /dev/null -w "  서버 %{http_code} · 포트 $PORT\n" "http://127.0.0.1:$PORT/index.html"

find . -name '*.html' | sed 's|^\./||' | grep -v '^previews/' | sort > /tmp/bc-pages.txt
TOTAL=$(wc -l < /tmp/bc-pages.txt)
echo "  쪽 $TOTAL 개 · 묶음 크기 $BATCH"

FAIL=0
run() {   # run <이름> <명령...>
  local name="$1"; shift
  printf '━━━ %s ━━━\n' "$name"
  if "$@" 2>&1 | tail -4; then :; fi
  local rc=${PIPESTATUS[0]}
  [ "$rc" != "0" ] && FAIL=$((FAIL+1))
  return 0
}
batched() {  # batched <이름> <스크립트> <추가인자...>
  local name="$1" script="$2"; shift 2
  local a=1
  while [ "$a" -le "$TOTAL" ]; do
    local b=$((a+BATCH-1))
    printf '━━━ %s (%s~%s) ━━━\n' "$name" "$a" "$b"
    # shellcheck disable=SC2046
    python3 -I "$script" "$@" $(sed -n "${a},${b}p" /tmp/bc-pages.txt | tr '\n' ' ') 2>&1 | tail -3
    [ "${PIPESTATUS[0]}" != "0" ] && FAIL=$((FAIL+1))
    a=$((b+1))
  done
}

run "좁은 폭"        python3 -I scripts/check_narrow_width.py --base "http://127.0.0.1:$PORT" --widths 322,360,390
run "초점 고리"      python3 -I scripts/check_focus_visible.py
# ★★ A-774(2026-12-01) — **BC_PORT 가 일부 검사에만 먹었다.** 이 셋은 base URL 을
#   `sys.argv[1]` 로 받는데 실행기가 **안 넘겨 줬다.** 기본값이 8321 이라 포트를
#   바꾸지 않는 동안은 멀쩡했고, `BC_PORT=8322` 로 돌리자 셋이 모두
#   `ERR_CONNECTION_REFUSED` 로 **잰 것 0개**가 됐다.
#   ☆ 다행히 세 검사 모두 「센 것이 없으면 통과가 아니다」(A-433·A-443)를 갖고 있어
#     **조용히 통과하지 않고 크게 울었다.** 그 울타리가 없었으면 포트를 바꾼 날부터
#     세 검사가 **아무것도 재지 않으면서 통과**했을 것이다.
#   ☆☆ 쓰기 예시(머리글)에 BC_PORT 를 적어 두었으니, 넘기지 않는 것은 덫이다.
run "XSS 출력"       python3 -I scripts/check_xss_output.py "http://127.0.0.1:$PORT"
run "검색 오버레이"   python3 -I scripts/check_search_overlay.py "http://127.0.0.1:$PORT"
run "확대 넘침"      python3 -I scripts/check_zoom_reflow.py "http://127.0.0.1:$PORT"
run "확대 자체시험"   python3 -I scripts/test_zoom_reflow.py
run "인쇄 대비"      python3 -I scripts/check_print_contrast.py "http://127.0.0.1:$PORT"
run "어두운 배경"     python3 -I scripts/check-dark-contrast.py .
run "배지 그늘"      python3 -I scripts/check_badge_shadow.py "http://127.0.0.1:$PORT"
run "배지 자체시험"   python3 -I scripts/test_badge_shadow.py
batched "인쇄 사진위글" scripts/check-print-over-image.py "http://127.0.0.1:$PORT"
batched "인쇄 백지"    scripts/check-print-hidden-content.py "http://127.0.0.1:$PORT"
# 호버는 **쪽을 스스로 고른다**(위험한 쪽 + 폴더 대표) — 11쪽씩 나눠 준다
echo "━━━ 호버 대비 ━━━ (이 검사는 쪽을 스스로 고른다 — 11쪽씩)"
python3 -I - <<'PY' > /tmp/bc-hov.txt
import re, glob, os
risky=[]; by_dir={}
for q in sorted(glob.glob('**/*.html', recursive=True)):
    rel=q.replace(os.sep,'/')
    if rel.startswith('previews/'): continue
    raw=re.sub(r'<!--.*?-->','',open(q,encoding='utf-8',errors='replace').read(),flags=re.S)
    css='\n'.join(m.group(1) for m in re.finditer(r'<style[^>]*>(.*?)</style>',raw,re.S))
    hov=re.findall(r'([^{}]*:hover[^{}]*)\{([^}]*)\}',css)
    ch=[1 for _s,b in hov if re.search(r'(?:^|[;{\s])(?:color|background(?:-color)?|border-color)\s*:',b)]
    has=bool(re.search(r"""href\s*=\s*['"][^'"]*style\.css""",raw))
    if ch or not has: risky.append(rel)
    else:
        d=rel.split('/')[0] if '/' in rel else '.'
        by_dir.setdefault(d,rel)
print('\n'.join(risky+[v for v in by_dir.values() if v not in risky]))
PY
HN=$(wc -l < /tmp/bc-hov.txt); a=1
while [ "$a" -le "$HN" ]; do
  b=$((a+10))
  printf '  (%s~%s)\n' "$a" "$b"
  # shellcheck disable=SC2046
  python3 -I scripts/check_hover_contrast.py $(sed -n "${a},${b}p" /tmp/bc-hov.txt | tr '\n' ' ') 2>&1 | tail -2
  [ "${PIPESTATUS[0]}" != "0" ] && FAIL=$((FAIL+1))
  a=$((b+1))
done

echo
if [ "$FAIL" = "0" ]; then
  echo "결과: 브라우저 검사 13개 전부 통과 (쪽 $TOTAL 개)"
else
  echo "결과: 실패 $FAIL 묶음 — 위를 보라"
fi
exit "$FAIL"
