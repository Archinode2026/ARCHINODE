#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""조회만 하고 **요소에 붙이는 자리가 없는** 선택자 (A-763, 2026-12-01)

브론즈 67차 B67-16 이 찾은 꼴이다. `check-dead-css.py` 는 이것을 **구조적으로
못 본다**: 쓰임을 셀 때 따옴표 안을 토큰으로 쪼개므로 `'.product-wish'` 라는
**조회 문자열 자체**가 「쓰임」으로 세어진다. 그 대가는 그 파일 주석에 적어 두었고
(「한 낱말 이름은 거의 다 산 것으로 보인다 — 알고 받았다」) 받아들인 것이지만,
`product-wish` 는 **이어붙인 이름**인데도 샜다 — 규칙 ⑥ 이 아니라 **조회 문자열**로
새는 길이 따로 있었다.

★ `querySelector` 는 **참조**이고 쓰임이 아니다. 조회해서 아무것도 안 나오는
  선택자는 **죽은 선택자의 정의 + 죽은 코드**다. 실제로 `.product-wish` 는
  `class="product-wish"` 가 **0곳**인데 「WISHLIST TOGGLE」 블록이 **81쪽**에서
  빈 NodeList 를 돌고 있었다. 화면은 안 깨진다 — 그래서 아무도 몰랐다.

이 검사가 묻는 것: `querySelector(All)`·`closest`·`matches` 가 찾는 클래스마다
**요소에 그 클래스를 붙이는 자리**(`class=` 속성 · `classList.add/toggle` ·
`className` 대입 · `cls:` · 접두사 조립)가 하나라도 있는가.

☆ A-629 가 `.pd-lightbox` 로 「죽은 선택자를 지키는 척하며 자신감을 부풀렸다」고
  적은 그 자리이고, A-755 가 「죽은 선택자는 결함을 만들지 않지만 **결함처럼
  보이는 것**을 만든다」고 적은 그 자리다.
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {'.git', 'node_modules', 'docs', 'tests', '.netlify', 'dist', 'archi-diary'}
SKIP_PATH = ('assets/vendor/',)
# ☆ A-821(브론즈 76차 A-7): `check-dead-css.py:56` 과 **같은 목록이어야 한다.**
#   거기에는 `fas`·`far`·`fab` 이 있고 여기에는 없었다 — Font Awesome 의 세 글꼴
#   클래스를 이 검사기만 라이브러리로 안 봤다. 두 벌을 맞춘다.
VENDOR_PREFIX = ('fa-', 'fas', 'far', 'fab', 'swiper', 'leaflet', 'grecaptcha', 'g-recaptcha')

# 조회만 하는 것이 **맞는** 자리 — 까닭과 함께
KEEP = {
    'toast': '토스트는 `className = "toast …"` 로 붙이고 조회로 지운다 — 양쪽이 다 있다',
}


def files():
    for dp, dn, fn in os.walk(ROOT):
        dn[:] = [d for d in dn if d not in SKIP_DIRS]
        for f in sorted(fn):
            if not f.endswith(('.html', '.js')):
                continue
            rel = os.path.relpath(os.path.join(dp, f), ROOT).replace(os.sep, '/')
            if rel.startswith(SKIP_PATH):
                continue
            yield rel


def main():
    queried = {}      # 클래스 → 조회하는 파일들
    applied = set()   # 요소에 붙이는 클래스
    prefixes = set()

    for rel in files():
        raw = io.open(os.path.join(ROOT, rel), encoding='utf-8', errors='replace').read()
        s = re.sub(r'<!--[\s\S]*?-->', ' ', raw)
        s = re.sub(r'/\*[\s\S]*?\*/', ' ', s)

        # 조회하는 자리
        for m in re.finditer(r'(?:querySelector(?:All)?|closest|matches)\s*\(\s*'
                             r'(["\'])([^"\']+)\1', s):
            for c in re.findall(r'\.(-?[A-Za-z_][A-Za-z0-9_-]*)', m.group(2)):
                queried.setdefault(c, []).append(rel)

        # 붙이는 자리 — `class=` 속성(원문에서도 본다)
        for m in re.finditer(r'class\s*=\s*\\?(["\'])([^"\'\\]*)', raw):
            for c in m.group(2).split():
                if '${' not in c:
                    applied.add(c.strip())
        for m in re.finditer(r'classList\.(?:add|toggle)\s*\(([^)]*)\)', s):
            for lit in re.findall(r'["\']([^"\']+)["\']', m.group(1)):
                for c in lit.split():
                    applied.add(c)
        for m in re.finditer(r'className\s*(?:\+)?=\s*([^;\n]+)', s):
            for lit in re.findall(r'["\']([^"\']+)["\']', m.group(1)):
                for c in lit.split():
                    applied.add(c.strip())
        for m in re.finditer(r'\b(?:cls|klass|cssClass|classes)\s*:\s*["\']([^"\']+)["\']', s):
            for c in m.group(1).split():
                applied.add(c)
        # 동적 조립의 접두사 — 그 접두사로 시작하면 붙일 수 있다고 본다
        for m in re.finditer(r'["\']([A-Za-z][A-Za-z0-9_-]*-)["\']\s*\+', s):
            prefixes.add(m.group(1))
        for m in re.finditer(r'([A-Za-z][A-Za-z0-9_-]*-)\$\{', s):
            prefixes.add(m.group(1))

    # 자기검사
    if len(queried) < 30:
        print('실패: [자기검사] 조회하는 클래스를 %d개만 찾았다(최소 30). 탐지가 멈춘 것이다'
              % len(queried))
        return 1
    if len(applied) < 400:
        print('실패: [자기검사] 붙이는 클래스를 %d개만 찾았다(최소 400). 탐지가 멈춘 것이다'
              % len(applied))
        return 1

    dead = []
    for c, where in sorted(queried.items()):
        if c in applied or c in KEEP:
            continue
        if c.startswith(VENDOR_PREFIX):
            continue
        if any(c.startswith(p) for p in prefixes):
            continue
        dead.append((c, where))

    print('조회만 하는 선택자 — 조회되는 클래스 %d개 · 붙이는 클래스 %d개 · '
          '동적 접두사 %d개 · 일부러 남긴 것 %d개'
          % (len(queried), len(applied), len(prefixes), len(KEEP)))
    if not dead:
        print('결과: 통과 — 조회하는 선택자는 모두 붙이는 자리가 있다')
        return 0
    print('\n어긋난 것 %d건:' % len(dead))
    for c, where in dead:
        print('  .%s — 조회하는 곳 %d쪽(%s …) 인데 **요소에 붙이는 자리가 0곳**이다. '
              '그 조회는 늘 빈 결과를 돌려주므로 그 뒤 코드는 죽은 코드다'
              % (c, len(where), where[0]))
    print('\n  `querySelector` 는 **참조**이고 쓰임이 아니다 — 화면은 안 깨지므로 아무도 모른다.')
    print('  A-629·A-755 가 적은 그 자리다: 죽은 선택자는 **결함처럼 보이는 것**을 만든다.')
    return 1


if __name__ == '__main__':
    sys.exit(main())
