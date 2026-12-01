#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""`archinodeWithTimeout` 사본이 갈라지지 않게 (A-776, 2026-12-01)

A-010(2026-11-03)이 실측으로 적은 성질: 「Firestore 쓰기는 오프라인·연결
불안정 시 **reject 없이 큐에서 무한 대기**한다」. 그래서 공개 쪽들은 쓰기를
`archinodeWithTimeout` 으로 감싼다. 그런데 그 함수가 **8개 파일에 사본**으로
적혀 있었고, A-770 이 울타리를 친 세 쪽(어드민·내 계정·포털)에는 **하나도
없었다** — 그래서 B69-4 가 났다(고치려던 것의 절반만 고쳤다).

A-772 가 정본을 `loading-watchdog.js` 에 뒀다. 사본 8개를 거기로 모으려면
공개 쪽들에 파수꾼 script 를 더해야 하는데, 그러면 **248쪽 브라우저 검사의
수가 흔들린다** — 그 일은 따로 한다. 그동안 이 검사기가 두 가지를 지킨다:

  ㄱ. 사본의 **수**가 늘지 않는다(깔축). 아홉 번째 사본은 못 들어온다.
  ㄴ. 사본들이 정본과 **같은 일**을 한다. 글자를 고르는 방식이 아니라
      **뼈대**(Promise.race · setTimeout · reject · 오류 이름)를 본다.

☆ 「같은 글자」를 요구하지 않는 까닭: 사본마다 들여쓰기와 주석이 다르고,
  그것까지 맞추라고 하면 멀쩡한 손질에도 운다. 뼈대가 같으면 같은 일을 한다.
"""
import io, os, re, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CANON = 'loading-watchdog.js'
BASELINE_COPIES = 8
SKIP_DIR = ('.git', 'node_modules', 'photos')
SKIP_PATH = ('assets/vendor/', 'tools/')
DEF = re.compile(r'function\s+archinodeWithTimeout\s*\(')
# 뼈대 — 사본마다 꼭 있어야 하는 것들
BONES = (
    ('Promise.race', re.compile(r'Promise\s*\.\s*race')),
    ('setTimeout', re.compile(r'setTimeout')),
    ('reject', re.compile(r'\breject\s*\(')),
    ('ARCHINODE_TIMEOUT', re.compile(r'ARCHINODE_TIMEOUT')),
)


def body_of(text, at):
    """`function` 머리 뒤의 몸통을 중괄호 깊이로 잘라 온다."""
    i = text.find('{', at)
    if i < 0:
        return ''
    d = 0
    for j in range(i, len(text)):
        if text[j] == '{':
            d += 1
        elif text[j] == '}':
            d -= 1
            if d == 0:
                return text[i:j + 1]
    return text[i:]


def main():
    files = []
    for root, ds, fs in os.walk(HERE):
        ds[:] = [d for d in ds if d not in SKIP_DIR]
        for f in fs:
            if not f.endswith(('.html', '.js')):
                continue
            p = os.path.relpath(os.path.join(root, f), HERE).replace('\\', '/')
            if any(s in p for s in SKIP_PATH):
                continue
            files.append(p)
    files.sort()

    bad = []
    copies = []
    canon_ok = False
    for p in files:
        t = io.open(os.path.join(HERE, p), encoding='utf-8', errors='replace').read()
        if p == CANON:
            m = re.search(r'window\.archinodeWithTimeout\s*=\s*function\s*\(', t)
            if not m:
                bad.append('%s 에 정본(window.archinodeWithTimeout)이 없다' % CANON)
            else:
                b = body_of(t, m.end())
                miss = [n for n, r in BONES if not r.search(b)]
                if miss:
                    bad.append('정본에 뼈대가 빠졌다 — %s' % ', '.join(miss))
                else:
                    canon_ok = True
            continue
        for m in DEF.finditer(t):
            copies.append(p)
            b = body_of(t, m.end())
            miss = [n for n, r in BONES if not r.search(b)]
            if miss:
                bad.append('%s 의 사본에 뼈대가 빠졌다 — %s (정본과 다른 일을 한다)'
                           % (p, ', '.join(miss)))

    print('정본 %s · 사본 %d개' % ('있음' if canon_ok else '◀ 없음', len(copies)))
    for p in copies:
        print('     사본: %s' % p)
    if len(copies) != BASELINE_COPIES:
        bad.append('사본이 %d개 — 기준은 %d개. **늘었으면** 정본'
                   '(loading-watchdog.js)을 쓰고, 줄였으면 기준을 내린다'
                   % (len(copies), BASELINE_COPIES))
    if not canon_ok:
        return 1
    if bad:
        for b in bad:
            print('  ◀ ' + b)
        return 1
    print('통과 — 사본이 늘지 않았고, 모두 정본과 같은 뼈대다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
