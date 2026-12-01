#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""바닥에 뜨는 겹칩은 쿠키 고지를 비켜야 한다 (B69-2 · 청동 69차, 2026-12-01)

이 저장소는 **같은 자리를 세 번 고쳤다**:
  A-633 — 층: 알림이 고지와 **같은 층(99999)** 이어서 고지 단추를 가렸다.
  A-636 — 자리: 층을 올렸더니 320x568 에서 고지의 「**필수만」만** 덮었다.
          (「모두 수락」은 멀쩡 — **거절 쪽만 막히는** 더 나쁜 모양이다.)
  A-639 — 울타리: 고지를 비키게 했더니 **창이 짧으면 화면 위로 잘렸다**
          (320x400 에서 85px 중 32px 만 남았다).
그리고 네 번째로 A-770 의 저장 실패 띠가 `bottom:20px` 맨값으로 들어왔다.

까닭은 분명하다 — `check-overlay-layers.py` 는 **층(z-index)만** 본다. 자리를
재는 검사기가 없어서, 교훈이 세 줄이나 적혀 있는데도 네 번째가 들어왔다.
A-717 이 적은 모양(「교훈을 적어 둔 파일 옆에서 그 교훈을 깬다」)이다.

묻는 질문: **바닥에 고정된 겹칩을 만드는 JS 가, 쿠키 고지와 함께 실리는 쪽에
쓰이는가. 그렇다면 그 `bottom` 이 `--cc-h` 와 짧은 창 울타리를 쓰는가.**
정본은 `form-throttle.js` 의
    bottom:min(calc(24px + var(--cc-h, 0px)), calc(100vh - 96px))

☆ 함께 실리지 않으면 묻지 않는다 — 포털·어드민은 고지를 싣지 않으므로
  `portal-ui.js` 의 `pNote`(bottom:96px) 는 **결함이 아니다.** 「무엇을 막나」만
  묻고 「어디에 걸리나」를 안 물으면 멀쩡한 코드가 운다(A-770 에서 배웠다).
"""
import io, os, re, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIR = ('.git', 'node_modules', 'photos')
SKIP_PATH = ('assets/vendor/', 'tools/')
BANNER_JS = 'cookie-consent.js'

# 까닭과 함께 면제
EXEMPT = {
    'cookie-consent.js': '이 파일이 **고지 자신**이다 — 자기를 비킬 수는 없다',
}

BASELINE_JUDGED = 2   # form-throttle.js(알림) · loading-watchdog.js(저장 실패 띠)
FIXED_BOTTOM = re.compile(r'position\s*:\s*fixed[^\'"`]*?bottom\s*:\s*([^;\'"`]+)')
# ★ 이어 붙인 문자열 토막을 먼저 붙인다. 안 붙이면 `'position:fixed;…' + 'bottom:…'`
#   꼴에서 사이에 든 따옴표 때문에 못 읽는다 — 첫 판이 **판정 1곳**만 내놓아
#   알았다(두 파일 중 하나를 조용히 빠뜨렸다). ☆ 「전수」는 무엇을 셌는지 말해야
#   하므로 아래에서 **판정한 파일 이름을 적는다**(A-764).
GLUE = re.compile(r"['\"`]\s*\+\s*['\"`]")


def walk(exts):
    out = []
    for root, ds, fs in os.walk(HERE):
        ds[:] = [d for d in ds if d not in SKIP_DIR]
        for f in fs:
            if not f.endswith(exts):
                continue
            p = os.path.relpath(os.path.join(root, f), HERE).replace('\\', '/')
            if any(s in p for s in SKIP_PATH):
                continue
            out.append(p)
    return sorted(out)


def scripts_of(page):
    t = io.open(os.path.join(HERE, page), encoding='utf-8', errors='replace').read()
    base = os.path.dirname(page)
    got = set()
    for sr in re.findall(r'src="([^"?]+)', t):
        if sr.startswith('http'):
            continue
        got.add(os.path.normpath(os.path.join(base, sr)).replace('\\', '/'))
    return got


def main():
    pages = walk(('.html',))
    loads = {p: scripts_of(p) for p in pages}
    with_banner = set(p for p in pages if any(s.endswith(BANNER_JS) for s in loads[p]))

    bad = []
    judged = 0
    judged_files = []
    skipped_no_banner = []
    for js in walk(('.js',)):
        src = io.open(os.path.join(HERE, js), encoding='utf-8', errors='replace').read()
        hits = FIXED_BOTTOM.findall(GLUE.sub('', src))
        if not hits:
            continue
        if js in EXEMPT:
            continue
        users = sorted(p for p in with_banner if js in loads[p])
        if not users:
            skipped_no_banner.append(js)
            continue
        judged_files.append(js)
        for val in hits:
            judged += 1
            v = val.strip()
            if 'var(--cc-h' not in v:
                bad.append((js, v, '고지를 비키지 않는다(--cc-h 없음) — %s 에서 겹친다'
                            % users[0]))
            elif '100vh' not in v:
                bad.append((js, v, '짧은 창 울타리가 없다(A-639) — calc(100vh - …) 를 쓴다'))

    print('바닥 겹칩 판정 %d곳 · 고지와 함께 실리지 않아 묻지 않은 파일 %d개 · 면제 %d개'
          % (judged, len(skipped_no_banner), len(EXEMPT)))
    for js in sorted(judged_files):
        print('     판정: %s' % js)
    for js in skipped_no_banner:
        print('     묻지 않음: %s (고지를 싣는 쪽에서 쓰이지 않는다)' % js)
    for js in sorted(EXEMPT):
        print('     면제: %s — %s' % (js, EXEMPT[js]))

    # 제 발 저리기 — 셀 것이 **줄어도** 운다.
    # ★ `position:fixed` 를 `absolute` 로 바꾸는 깨뜨리기가 **조용했다**: 판정이
    #   2 → 1 로 줄었는데 「0곳일 때만 운다」였기 때문이다. 이 저장소의 다른
    #   깔축(check-dead-css.py)처럼 **늘어도 줄어도** 운다.
    if judged != BASELINE_JUDGED:
        print('◀ 자체검사: 판정한 바닥 겹칩이 %d곳 — 기준은 %d곳. '
              '겹칩을 더했으면 기준을 올리고, 없앴으면 내린다(까닭을 함께 적는다)'
              % (judged, BASELINE_JUDGED))
        return 1
    if bad:
        for js, v, why in bad:
            print('  ◀ %s  bottom:%s  — %s' % (js, v, why))
        return 1
    print('통과 — 바닥 겹칩이 모두 고지를 비킨다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
