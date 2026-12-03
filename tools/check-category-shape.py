#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""카테고리 79쪽의 **차례**가 손님 쪽인가 (검사 104번째, A-837, 2026-12-04)

★ 왜 있나 — A-835(브론즈 78차 중-2): 제품 그릇(`#dynamicProducts`)이 79쪽 전부에서
  **쪽 맨 끝**, 「브랜드를 등록하세요」 CTA 보다 **아래**, main 닫기 바로 앞에
  있었다. 의자를 찾아 들어온 손님은 히어로 → 「가구 더 보기」 사진 격자 → 입점
  CTA 를 다 지나간 뒤에야 제품 자리를 만났다. 히어로 바로 뒤로 옮겼다.
  ☆ 그런데 이 79쪽은 **똑같은 모양으로 찍혀 나온 쪽들**이다(실측: 네 절의 차례가
    79쪽 전부 동일했다). 그런 쪽은 템플릿이나 생성 스크립트로 다시 만들면
    **조용히 옛 차례로 돌아간다** — 고친 것이 되돌아간 자리를 이 저장소는 여러 번
    겪었다(A-730 · A-802 · A-832 가 「처방이 한쪽에만 갔다」로 적은 그 모양).
    그래서 차례 자체를 못 박는다.

☆☆ 지키는 규약: 카테고리 쪽은 **page-hero → 제품 → subcategories → cta-listing**
  차례여야 하고, 제품 그릇은 **정확히 하나**여야 한다.
  「제품이 입점 CTA 보다 앞」이 핵심이다 — 찾으러 온 사람에게 먼저 보여야 하는
  것은 제품이고, 팔러 오라는 말은 그 뒤다(A-343 · A-510 · A-832 와 같은 결).

☆☆☆ **주석을 먼저 걷고 센다.** A-835 에서 내가 쓴 주석 안에 main 닫는 태그를
  글자 그대로 적었더니, 그것을 세던 내 검증 스크립트가 **158건 어긋남**을
  보고했다 — HTML 은 멀쩡했고 세는 눈이 틀렸다. A-775 · A-728 과 같은 함정이라
  여기서는 처음부터 걷고 센다. 자기 시험이 그 함정을 실제로 돌려 본다.
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATDIR = os.path.join(ROOT, 'categories')

HTML_COMMENT = re.compile(r'<!--[\s\S]*?-->')
WANT = ['page-hero', '제품', 'subcategories', 'cta-listing']
MARK = re.compile(
    r'<section[^>]*class="(page-hero|subcategories|cta-listing)"'
    r'|<div id="dynamicProducts"')


def strip_comments(t):
    return HTML_COMMENT.sub(' ', t)


def order_of(text):
    """주석을 걷은 글에서 네 자리의 차례를 뽑는다."""
    out = []
    for m in MARK.finditer(text):
        out.append('제품' if 'dynamicProducts' in m.group(0) else m.group(1))
    return out


def pages():
    out = []
    for dp, dn, fn in os.walk(CATDIR):
        for f in fn:
            if f.endswith('.html'):
                out.append(os.path.join(dp, f))
    return sorted(out)


def selftest():
    """깨뜨려 본다 — 안 울면 이 검사도 눈이 아니다."""
    bad = []
    good = ('<section class="page-hero">x</section>'
            '<div id="dynamicProducts"></div>'
            '<section class="subcategories">y</section>'
            '<section class="cta-listing">z</section>')
    if order_of(strip_comments(good)) != WANT:
        bad.append('맞는 차례를 맞다고 못 읽는다')
    # ㄱ) 옛 차례(제품이 꼬리)를 잡아야 한다
    old = ('<section class="page-hero">x</section>'
           '<section class="subcategories">y</section>'
           '<section class="cta-listing">z</section>'
           '<div id="dynamicProducts"></div>')
    if order_of(strip_comments(old)) == WANT:
        bad.append('옛 차례(제품이 꼬리)를 통과시킨다')
    # ㄴ) **주석 안의 글자에 속지 않아야 한다** — A-835 가 실제로 밟은 함정
    with_comment = ('<!-- 제품 그릇은 <div id="dynamicProducts"></div> 였다 -->' + good)
    if order_of(strip_comments(with_comment)) != WANT:
        bad.append('주석 안의 그릇을 세어 속는다 (A-835 의 함정)')
    # ㄷ) 그릇이 둘이면 잡아야 한다
    dup = good + '<div id="dynamicProducts"></div>'
    if strip_comments(dup).count('id="dynamicProducts"') != 2:
        bad.append('그릇을 두 개로 못 센다')
    return bad


def main():
    bad = selftest()
    if bad:
        print('◀ 이 검사 자신이 깨져 있다 — 고치기 전에는 결과를 믿을 수 없다:')
        for b in bad:
            print('  ◀ ' + b)
        return 1

    ps = pages()
    if len(ps) < 50:
        print('◀ 카테고리 쪽을 %d개만 찾았다 — 경로가 바뀐 것 같다' % len(ps))
        return 1

    problems = []
    for p in ps:
        rel = os.path.relpath(p, ROOT).replace(os.sep, '/')
        t = strip_comments(io.open(p, encoding='utf-8').read())
        n = t.count('id="dynamicProducts"')
        if n != 1:
            problems.append('%s — 제품 그릇이 %d개 (하나여야 한다)' % (rel, n))
            continue
        got = order_of(t)
        if got != WANT:
            problems.append('%s — 차례가 %s' % (rel, ' → '.join(got) or '(없음)'))

    print('검사함  카테고리 쪽 %d개 · 바라는 차례 %s' % (len(ps), ' → '.join(WANT)))
    if problems:
        print('')
        print('◀ 차례가 어긋난 쪽 %d개:' % len(problems))
        for x in problems[:12]:
            print('  ◀ ' + x)
        if len(problems) > 12:
            print('  … 그리고 %d개 더' % (len(problems) - 12))
        print('')
        print('찾으러 온 손님에게 먼저 보여야 하는 것은 **제품**이고, 입점 CTA 는 그 뒤다.')
        return 1
    print('카테고리 쪽 차례 — 제품이 입점 CTA 보다 앞에 있다 (주석은 걷고 셌다)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
