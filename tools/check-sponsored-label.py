#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""약속한 스폰서 라벨이 **실제로 그려지는가** (검사 106번째, A-842, 2026-12-04)

★ 왜 있나 — 브론즈 79차 상-4: `for-brands.html` 이 **두 번** 「브랜드 아티클은
  **언제나** 스폰서 라벨이 붙는다」고 적어 두고, 저장소 전체에 그 라벨이 **0건**
  이었다. 바로 같은 문단이 「우리 편집 기사는 팔지 않는다, 그래서 한국 건축사가
  읽는다」고 신뢰를 세우는데 **그 신뢰를 지탱하는 라벨이 없었다** — 브랜드에게는
  「내 기사가 광고로 표시된다」는 기대를, 독자에게는 **표시되지 않은 광고**를
  남긴다.

☆☆ 이것은 이 저장소에 없던 **종류**의 검사다: 지금까지의 검사는 「코드가 서로
  맞는가」·「값이 사본끼리 같은가」를 보았는데, 이것은 **「공개 쪽이 약속한 것이
  실제로 그려지는가」**를 본다. 약속과 구현은 **다른 파일에 살기 때문에** 따로
  고쳐지고, 한쪽만 고쳐지면 아무도 모른다(A-730·A-802·A-832 가 적은 「처방이
  한쪽에만 갔다」의 가장 비싼 판).

☆☆☆ **세 방향으로** 센다:
  ㄱ) 약속이 공개 쪽에 있는가 — 없으면 라벨 요구가 사라진 것이니 **말해 준다**
     (조용히 약해지지 않게)
  ㄴ) Firestore `articles` 를 그리는 **공개** 쪽마다 라벨이 있는가
  ㄹ) 라벨이 **두 언어로** 있는가(영어 `Sponsored` · 한국어 「브랜드 제공」) —
     한쪽만 있으면 한 언어의 독자에게는 라벨이 없는 것과 같다

왜 「articles 컬렉션 = 브랜드 글」인가: `docs/articles-schema.md` 가 `brandId` 를
필수로 두고 `create` 를 `brandId === auth.uid` 로 강제한다. 편집 기사 130편은
정적 파일이고 featured 한 편은 쪽에 박혀 있어 이 컬렉션에 없다.
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PRIVATE = ('admin/', 'brand-portal/', 'auth/')
READS = re.compile(r"collection\('articles'\)")
LABEL_EN = 'Sponsored'
LABEL_KO = '브랜드 제공'
PROMISE = ('labelled as sponsored', '라벨이 붙습니다', '라벨이 붙는')
HTML_COMMENT = re.compile(r'<!--[\s\S]*?-->')


def pages():
    out = []
    for dp, dn, fn in os.walk(ROOT):
        dn[:] = [d for d in dn if d not in ('.git', 'node_modules', 'tools', 'scripts',
                                            'docs', 'assets', 'downloads', 'archi-diary')]
        for f in fn:
            if f.endswith('.html'):
                out.append(os.path.join(dp, f))
    return sorted(out)


def rel(p):
    return os.path.relpath(p, ROOT).replace(os.sep, '/')


def main():
    # 자기 시험 — 주석을 걷고 세는지, 두 언어를 함께 보는지
    probe = '<!-- Sponsored 라벨을 걷었다 --><p>x</p>'
    if LABEL_EN in HTML_COMMENT.sub(' ', probe):
        print('◀ 이 검사 자신이 깨져 있다 — 주석 안의 라벨에 속는다')
        return 1

    promised = []
    renders = []
    labelled = []
    half = []

    for p in pages():
        r = rel(p)
        raw = io.open(p, encoding='utf-8').read()
        # ★ 주석을 걷고 센다 — 「라벨을 걷었다」고 적은 주석이 라벨로 세어지면
        #   정반대로 틀린 말이 된다(A-839 에서 그 함정을 실제로 밟았다).
        text = HTML_COMMENT.sub(' ', raw)
        if any(s in text for s in PROMISE):
            promised.append(r)
        if r.startswith(PRIVATE):
            continue
        if READS.search(text):
            renders.append(r)
            has_en = LABEL_EN in text
            has_ko = LABEL_KO in text
            if has_en and has_ko:
                labelled.append(r)
            elif has_en or has_ko:
                half.append('%s — %s 쪽 라벨만 있다' % (r, '영어' if has_en else '한국어'))

    problems = []
    if not promised:
        problems.append('공개 쪽에 **스폰서 라벨 약속이 없다** — 약속을 걷었다면 이 검사도 '
                        '같이 정리해야 한다(조용히 약해지지 않게 여기서 운다)')
    missing = [r for r in renders if r not in labelled and
               not any(r in h for h in half)]
    for r in missing:
        problems.append('%s — `articles` 를 그리는데 **스폰서 라벨이 없다**' % r)
    problems.extend(half)

    print('검사함  약속한 쪽 %d개(%s) · `articles` 를 그리는 공개 쪽 %d개 · 라벨 있는 쪽 %d개'
          % (len(promised), ', '.join(promised) or '없음', len(renders), len(labelled)))
    if not renders:
        problems.append('`articles` 를 그리는 공개 쪽을 **하나도 못 찾았다** — 경로나 '
                        '읽는 꼴이 바뀐 것 같다(이 검사가 눈을 감은 것일 수 있다)')
    if problems:
        print('')
        print('◀ 어긋난 것 %d건:' % len(problems))
        for x in problems:
            print('  ◀ ' + x)
        print('')
        print('**`for-brands.html` 이 「언제나 라벨이 붙는다」고 약속한다.** 약속과 구현은 '
              '다른 파일에 살아서 따로 고쳐진다 — 한쪽만 고치지 않는다.')
        return 1
    print('스폰서 라벨 — 약속한 대로 그리는 쪽마다 두 언어로 붙어 있다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
