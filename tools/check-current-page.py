#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""내비가 자기 쪽을 가리키면 **「여기」라고 말해야 한다** (A-757, 2026-12-01)

A-655 를 보다가 나왔다. 그 줄은 `list-your-brand.html` 머리글에 같은 모양 단추가
둘 떴다는 이야기였는데, 둘레를 전수로 재 보니 더 큰 것이 있었다:

★ **저장소 전체에 `aria-current` 가 0건이었다.** 현재 쪽 표시는 `.active-nav`
  (`color` + `font-weight: 700`)와 `.active-cat` 뿐이다 — **눈으로만 보이는 표시**다.
  화면리더로 듣는 손님은 17쪽 어디에서도 **자기가 어느 쪽에 서 있는지 듣지 못했다.**
  A-466 이 「사진 없는 자리가 아무 말도 안 했다」고 적은 것과 같은 모양이다 —
  보는 사람에게만 말하는 표시는 **반만 말하는 표시**다.

★ 꾸밈만으로 「여기」를 말하면 색을 못 가리는 손님에게도 안 들린다.
  `aria-current="page"` 는 그 말을 **기계가 읽을 수 있게** 적는 표준 방법이다.

이 검사가 묻는 것: 내비 안에 **자기 쪽을 가리키는 링크**가 있으면 그 링크에
`aria-current="page"` 가 있는가. 꾸밈(`active-nav`/`active-cat`)은 **요구하지 않는다** —
`sourcing-inquiry.html` 의 자기 링크는 `nav-cta` 단추여서 거기에 현재 쪽 꾸밈을
얹으면 A-655 가 고친 **「같은 모양 단추 둘」이 되살아난다.** 그 쪽에는 들리는
표시만 준다. ☆ 꾸밈과 들림은 **다른 물음**이다 — 하나로 묶으면 둘 다 어긋난다.
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP = {'.git', 'node_modules', 'docs', 'tests', '.netlify', 'dist', 'archi-diary', 'assets'}

# 꾸밈을 **일부러 주지 않는** 쪽 — 까닭과 함께
NO_VISUAL = {
    'sourcing-inquiry.html': 'A-655: 자기 링크가 `nav-cta` 단추다. 현재 쪽 꾸밈을 얹으면 '
                             '「SOURCING INQUIRY」와 「LIST YOUR BRAND」가 나란히 떴던 그 문제가 '
                             '되살아난다 — 들리는 표시(`aria-current`)만 준다',
}


def pages():
    for dp, dn, fn in os.walk(ROOT):
        dn[:] = [d for d in dn if d not in SKIP]
        for f in sorted(fn):
            if f.endswith('.html'):
                yield os.path.relpath(os.path.join(dp, f), ROOT).replace(os.sep, '/')


def main():
    bad, n_self, n_mark, n_pages = [], 0, 0, 0
    for rel in pages():
        s = io.open(os.path.join(ROOT, rel), encoding='utf-8', errors='replace').read()
        m = re.search(r'<nav\b[\s\S]*?</nav\s*>', s)
        if not m:
            continue
        n_pages += 1
        nav = m.group(0)
        me = os.path.basename(rel)
        pat = r'href="(?:\./)?(?:\.\./)*%s(?:[?#]|")' % re.escape(me)
        hits = [a for a in re.findall(r'<a\b[^>]*>', nav) if re.search(pat, a)]
        if not hits:
            continue
        n_self += len(hits)
        if len(hits) > 1:
            bad.append('%s — 내비가 자기 쪽을 %d번 가리킨다(하나여야 한다)' % (rel, len(hits)))
            continue
        tag = hits[0]
        if 'aria-current="page"' not in tag:
            bad.append('%s — 자기 쪽 링크에 `aria-current="page"` 가 없다 — '
                       '화면리더 손님은 어디에 서 있는지 듣지 못한다: %s' % (rel, tag[:110]))
            continue
        if 'active-nav' in tag or 'active-cat' in tag:
            n_mark += 1
        elif rel not in NO_VISUAL:
            bad.append('%s — 들리는 표시는 있는데 **보이는 표시**가 없다. '
                       '`active-nav` 를 더하거나, 안 주는 까닭을 `NO_VISUAL` 에 적어라: %s'
                       % (rel, tag[:90]))

    # 자기검사 — 탐지가 멈추면 「어긋난 것 없음」이 거짓이 된다
    if n_pages < 100:
        print('실패: [자기검사] 내비가 있는 쪽을 %d개만 찾았다(최소 100). 탐지가 멈춘 것이다' % n_pages)
        return 1
    if n_self < 15:
        print('실패: [자기검사] 자기 쪽 링크를 %d개만 찾았다(최소 15). 탐지가 멈춘 것이다' % n_self)
        return 1

    print('현재 쪽 표시 — 내비 있는 쪽 %d개 · 자기 쪽 링크 %d개 · 보이는 표시 %d개 · '
          '꾸밈 면제 %d개' % (n_pages, n_self, n_mark, len(NO_VISUAL)))
    if bad:
        print('\n어긋난 것 %d건:' % len(bad))
        for b in bad:
            print('  ' + b)
        print('\n  보는 사람에게만 말하는 표시는 **반만 말하는 표시**다(A-466 과 같은 모양).')
        return 1
    print('결과: 통과 — 자기 쪽을 가리키는 링크는 모두 「여기」라고 말한다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
