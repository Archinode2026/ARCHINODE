#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""바람개비를 켠 쪽은 **끄는 길**이 있는가 (검사 103번째, A-831, 2026-12-03)

★ 왜 있나 — 브론즈 78차 상-2: `trend-report.html` 의 「아티클을 불러오는 중…」
  바람개비가 **끝까지 돌 수 있었다.** 까닭은 `if (!grid || typeof db ===
  'undefined') return;` 이 **감시 타이머를 거는 줄보다 앞**에 있어서, Firebase
  가 안 내려오는 길에서는 타이머도 안 걸리고 바람개비를 끄는 `artSettle()` 도
  안 불렸기 때문이다. 오류 상자도, 빈 상태도 안 떴다.
  그리고 같은 모양이 `products/bim-download.html` 에도 있었다 — `#bdLoading` 은
  **감시견도 자기 타이머도 없었다.**

☆ 이 검사가 지키는 규약: 바람개비 요소마다 **끄는 길이 하나는 있어야 한다.**
  두 길 중 하나면 된다.
    ㄱ) `loading-watchdog.js` 의 IDS 명단에 그 id 가 있고, **그 쪽이 감시견을
        실제로 `<script src>` 로 싣는다** (주석에 이름만 있는 것은 안 센다 —
        `trend-report.html` 이 정확히 그랬다)
    ㄴ) 그 쪽(또는 그 쪽이 싣는 우리 .js)이 **자기 타이머**를 둔다:
        5초 이상의 `setTimeout` 과, 그 바람개비를 숨기거나 오류를 띄우는 길.

☆☆ **양쪽으로 센다**(A-772 의 교훈): 명단에 있는데 **어느 쪽에도 없는 id** 도
  운다. `profileLoading` 이 그런 죽은 항목이었다 — 명단은 셋인데 실제로 지키는
  것은 둘이었고, 아무도 몰랐다. 죽은 이름이 있으면 명단을 읽는 사람이 「세 개를
  지킨다」고 잘못 믿는다.

☆☆☆ 스스로를 깨뜨려 본다. 하나라도 어긋나면 본 검사보다 먼저 운다.
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SPINNER_ID = re.compile(r'id="([A-Za-z_-]*(?:oading|pinner)[A-Za-z_-]*)"')
SCRIPT_SRC = re.compile(r'<script[^>]+src="([^"]+)"')
# [^;] 를 쓰면 `setTimeout(function(){ x(); }, 12000)` 의 세미콜론에 걸려
# **12초 타이머를 못 집는다** — 이 파일의 자기 시험이 그것을 잡았다.
BIG_TIMEOUT = re.compile(r'setTimeout\s*\([\s\S]{0,300}?,\s*(\d{4,})\s*\)', re.S)

# 바람개비가 아닌 것 — 이름에 oading/pinner 가 들어가도 상태 표시가 아닌 자리
NOT_SPINNER = set([
    'loadingStyle',      # 혹시 생기면
])


def read(p):
    return io.open(p, encoding='utf-8').read()


def pages():
    out = []
    for dp, dn, fn in os.walk(ROOT):
        dn[:] = [d for d in dn if d not in ('.git', 'node_modules', 'tools', 'scripts', 'docs')]
        for f in fn:
            if f.endswith('.html'):
                out.append(os.path.join(dp, f))
    return sorted(out)


def watchdog_ids():
    t = read(os.path.join(ROOT, 'loading-watchdog.js'))
    m = re.search(r'var IDS = \[([^\]]+)\]', t)
    if not m:
        return None
    return [x.strip().strip("'\"") for x in m.group(1).split(',') if x.strip()]


def own_timer(page_text, page_path, sid):
    """그 쪽 또는 그 쪽이 싣는 우리 .js 가 자기 타이머를 두는가."""
    texts = [page_text]
    for src in SCRIPT_SRC.findall(page_text):
        if src.startswith('http'):
            continue
        rel = src.split('?')[0]
        cand = os.path.normpath(os.path.join(os.path.dirname(page_path), rel))
        if os.path.isfile(cand):
            try:
                texts.append(read(cand))
            except Exception:
                pass
    for t in texts:
        if BIG_TIMEOUT.search(t) and (sid in t):
            return True
    return False


def audit():
    ids = watchdog_ids()
    problems = []
    if ids is None:
        return ['loading-watchdog.js 의 IDS 명단을 못 읽었다'], 0, set()

    seen_ids = set()
    checked = 0
    for p in pages():
        t = read(p)
        rel = os.path.relpath(p, ROOT).replace(os.sep, '/')
        found = set(SPINNER_ID.findall(t)) - NOT_SPINNER
        for sid in sorted(found):
            checked += 1
            seen_ids.add(sid)
            # ㄱ) 감시견 — 명단에 있고, **실제로 script 로 싣는가**
            loads = any('loading-watchdog.js' in s for s in SCRIPT_SRC.findall(t))
            if sid in ids and loads:
                continue
            # ㄴ) 자기 타이머
            if own_timer(t, p, sid):
                continue
            why = []
            if sid not in ids:
                why.append('감시견 명단에 없다')
            elif not loads:
                why.append('감시견 명단에는 있는데 그 쪽이 감시견을 안 싣는다')
            why.append('자기 타이머(5초 이상)도 없다')
            problems.append('%s — #%s: %s' % (rel, sid, ' · '.join(why)))

    # 양쪽 — 명단에 있는데 어느 쪽에도 없는 id
    for sid in ids:
        if sid not in seen_ids:
            problems.append('loading-watchdog.js 의 명단에 #%s 가 있는데 **어느 쪽에도 없다** '
                            '(죽은 항목 — 명단을 읽는 사람이 지키는 수를 잘못 믿는다)' % sid)
    return problems, checked, seen_ids


def selftest():
    """깨뜨려 본다 — 안 울면 이 검사도 눈이 아니다."""
    bad = []
    # ㄱ) 바람개비를 찾는 눈
    if not SPINNER_ID.findall('<div id="articlesLoading">'):
        bad.append('바람개비 id 를 못 집는다')
    if SPINNER_ID.findall('<div id="grid">'):
        bad.append('바람개비가 아닌 id 를 집는다')
    # ㄴ) 큰 타이머를 찾는 눈
    if not BIG_TIMEOUT.search('_t = setTimeout(function(){ x(); }, 12000)'):
        bad.append('12초 타이머를 못 집는다')
    if BIG_TIMEOUT.search('setTimeout(f, 300)'):
        bad.append('짧은 타이머를 큰 것으로 센다')
    # ㄷ) 명단을 읽는 눈
    ids = watchdog_ids()
    if not ids or 'loadingScreen' not in ids:
        bad.append('감시견 명단을 못 읽는다')
    return bad


def main():
    bad = selftest()
    if bad:
        print('◀ 이 검사 자신이 깨져 있다 — 고치기 전에는 결과를 믿을 수 없다:')
        for b in bad:
            print('  ◀ ' + b)
        return 1

    problems, checked, seen = audit()
    print('검사함  쪽 %d개 · 바람개비 자리 %d곳 · 서로 다른 id %d개 (%s)'
          % (len(pages()), checked, len(seen), ', '.join(sorted(seen))))
    print('감시견 명단: %s' % ', '.join(watchdog_ids() or []))
    if problems:
        print('')
        print('◀ 끄는 길이 없는 바람개비 %d곳:' % len(problems))
        for x in problems:
            print('  ◀ ' + x)
        return 1
    print('바람개비 — 켠 자리마다 끄는 길이 있다 (양쪽 다 셌다)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
