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
        # ★ 주석을 **먼저** 걷는다. 안 걷으면 이어 붙인 문자열 사이에 주석이 끼는
        #   순간(실제로 B70-2 를 고치며 그렇게 됐다) GLUE 가 못 붙이고 판정이
        #   2 → 1 로 **조용히** 줄었다 — 깔축이 그것을 잡아 줬다.
        #   이 검사기는 `.js` 만 보므로 JS 주석 걷기가 맞다(HTML 속성값 걱정 없음).
        clean = re.sub(r'/\*.*?\*/', ' ', src, flags=re.S)
        clean = re.sub(r'(?m)^\s*//[^\n]*', ' ', clean)
        hits = FIXED_BOTTOM.findall(GLUE.sub('', clean))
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

    # ★★ B70-7(청동 70차) — **`.js` 만 보고 있었다.** 다섯 번째 결함은 CSS 나
    #   쪽 안 `<style>` 로 들어올 수 있고, 그 눈에는 안 보인다. 실제로 이 저장소의
    #   바닥 겹칩은 CSS 에도 있다(`.lang-switcher-floating` · `.scroll-top` ·
    #   admin 의 `.toast`). 지금 살아 있는 결함은 아니지만(층이 고지보다 아래이거나
    #   이미 `--cc-h` 로 비킨다) **범위**가 문제다 — 네 번째를 막으려고 만든
    #   검사기가 다섯 번째가 올 가장 그럴듯한 길을 안 보고 있었다.
    #   ☆ CSS 는 어느 쪽에 실리는지 알기 어렵다. 그래서 묻는 질문을 좁힌다:
    #     **고지(99999)보다 위에 있으면서 바닥에 고정된 CSS 규칙은 `--cc-h` 를
    #     써야 한다.** 고지 아래 층은 고지가 덮는 쪽이라 이 결함이 아니다.
    css_judged = 0
    for path in walk(('.css', '.html')):
        src = io.open(os.path.join(HERE, path), encoding='utf-8',
                      errors='replace').read()
        if path.endswith('.html'):
            blocks = re.findall(r'<style\b[^>]*>(.*?)</style>', src, re.S | re.I)
            blocks += [m.group(1) for m in
                       re.finditer(r'style="([^"]*)"', src)]
            src = '\n'.join(blocks)
        src = re.sub(r'/\*.*?\*/', ' ', src, flags=re.S)
        # 규칙 단위로 보려면 중괄호 블록을, 인라인 style 은 글 전체를 본다
        chunks = ([m.group(0) for m in re.finditer(r'\{[^{}]*\}', src)]
                  if '{' in src else [src])
        for ch in chunks:
            if not re.search(r'position\s*:\s*fixed', ch):
                continue
            mb = re.search(r'bottom\s*:\s*([^;}]+)', ch)
            mz = re.search(r'z-index\s*:\s*(\d+)', ch)
            if not mb or not mz:
                continue
            z = int(mz.group(1))
            if z <= 99999:
                continue                     # 고지 아래 — 이 결함이 아니다
            css_judged += 1
            v = mb.group(1).strip()
            if 'var(--cc-h' not in v:
                bad.append((path, v,
                            '고지(99999)보다 위(z-index %d)인데 고지를 비키지 '
                            '않는다 — CSS·style 쪽' % z))

    # ★★★ B71-1(청동 71차) — **기하로 비키는 것은 네 번째 요소에서 또 틀린다.**
    #   A-435: 「화면에 고정 요소가 셋인데 **둘만 보고 자리를 정했다**」. B70-2 가
    #   같은 좌표(84px)에서 같은 잘못을 반복했다. 그래서 규칙을 바꿨다 —
    #   **바닥 가운데는 한 번에 하나만 쓴다.**
    #   그 규칙을 지키는 두 방향을 잰다:
    #     ㄱ. 저장 실패 띠가 뜰 때 다른 바닥 알림을 치우는가(takeBottomSlot)
    #     ㄴ. 다른 바닥 알림이 뜰 때 띠를 치우는가(archinodeSaveClear)
    #   ㄴ 를 재는 것이 핵심이다 — 네 번째 알림이 **치우지 않고** 들어오면
    #   띠 뒤에 가려 **없는 글**이 된다.
    # ★★ B72-2·B72-8(청동 72차) — 처음에는 `NOTIFIERS` 를 **손으로 세 줄** 적었다.
    #   그런데 어드민 여섯 쪽이 `showToast` 를 **다시 선언**해(전역 함수라 뒤가
    #   이긴다) admin-core 의 치우기가 **죽은 줄**이었고, 검사기는 그 여섯 쪽을
    #   **묻지 않았다.** 「3종」이라는 숫자는 무엇을 셌는지가 아니라 **무엇을 적어
    #   뒀는지**였다(A-764 의 교훈 밖).
    #   ☆ 그래서 **사본을 전수로 찾는다** — 바닥 가운데에 알림을 그리는 함수를
    #     이름으로 찾고, 그 하나하나가 띠에 비키는지 본다.
    #   ☆☆ 그리고 **날문자열로 찾지 않는다**(B72-8): 주석·문자열을 걷고 센다.
    #     같은 커밋의 B71-9 가 `check-upload-limits.py` 에서 고친 것이 바로 이
    #     결함인데, 그 교훈을 적은 손이 **새로 만든 검사**에 적용하지 않았다.
    NOTIFIER_FN = re.compile(r'function\s+(showToast|pNote|showThrottleNotice)\s*\(')
    def code_of(path):
        """주석·문자열을 걷은 글 — 날문자열 검사를 피한다."""
        t = io.open(os.path.join(HERE, path), encoding='utf-8',
                    errors='replace').read()
        t = re.sub(r'/\*.*?\*/', ' ', t, flags=re.S)
        t = re.sub(r'(?m)^\s*//[^\n]*', ' ', t)
        t = re.sub(r'<!--.*?-->', ' ', t, flags=re.S)
        return re.sub(r'"[^"\n]*"|\'[^\'\n]*\'', ' ', t)

    # ★★ 파수꾼 쪽도 **날문자열로 보지 않는다.** 처음엔 원본을 그대로 봤는데,
    #   **내가 쓴 주석이 그 이름들을 담고 있어서** 치우기를 떼어 내도 조용했다
    #   — 같은 모양 **열한 번째**(A-492·A-531·A-604·A-606·A-703·A-717·A-753·
    #   A-756·A-774·A-775 그리고 이번). 교훈을 적은 바로 그 줄이 또 눈을 가렸다.
    wd = code_of('loading-watchdog.js')
    # 걷힌 글에서는 `getElementById(...)` 의 인자도 공백이 되므로 **이름으로** 본다
    wd_raw_ids = re.findall(r"getElementById\(\s*'([^']+)'", 
                            re.sub(r'/\*.*?\*/', ' ',
                                   io.open(os.path.join(HERE, 'loading-watchdog.js'),
                                           encoding='utf-8').read(), flags=re.S))
    for need, why in (('pNoteBox', '포털 pNote'),
                      ('toast', '어드민 토스트'),
                      ('archiFormThrottleNotice', '공개 쪽 폼 알림'),
                      ('scrollTop', '맨 위로')):
        if need not in wd_raw_ids:
            bad.append(('loading-watchdog.js', '-',
                        '띠가 뜰 때 %s 를 치우지 않는다 — 가려서 못 읽게 된다' % why))

    notifiers = []
    for path in walk(('.html', '.js')):
        if path == 'loading-watchdog.js':
            continue
        code = code_of(path)
        for m in NOTIFIER_FN.finditer(code):
            notifiers.append((path, m.group(1)))
            if 'archinodeSaveClear' not in code:
                bad.append((path, '-',
                            '%s() 를 세우는데 저장 실패 띠에 비키지 않는다 — '
                            '띠 뒤에 가려 **없는 글**이 된다' % m.group(1)))
    print('바닥 알림 사본 %d개가 띠에 비킨다 · ' % len(notifiers), end='')

    print('바닥 겹칩 판정 %d곳(JS) · %d곳(CSS·style) · '
          '고지와 함께 실리지 않아 묻지 않은 파일 %d개 · 면제 %d개'
          % (judged, css_judged, len(skipped_no_banner), len(EXEMPT)))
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
        # ★ 세 칸 묶음으로 **통일**한다. CSS 쪽을 처음에 문자열로 넣었더니 여기서
        #   풀다가 터졌고, 터지면 나감값이 1 이라 **발견처럼 보였다** — 깨뜨리기가
        #   「울었다」고 읽힐 수 있었다. 들어오는 꼴을 한 가지로 묶어 둔다.
        for item in bad:
            assert isinstance(item, tuple) and len(item) == 3, \
                '보고 항목은 (파일, bottom값, 까닭) 세 칸이어야 한다: %r' % (item,)
            print('  ◀ %s  bottom:%s  — %s' % item)
        return 1
    print('통과 — 바닥 겹칩이 모두 고지를 비킨다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
