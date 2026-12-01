#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""로그인한 사람이 쓰는 자리에 **열쇠 울타리가 있는가** (A-762, 2026-12-01)

A-485 가 「상한이 없으면 한 문서를 1MiB 까지 불릴 수 있다」를 적고 공개 폼을
막았다. A-569(`mail`)·A-696(구독·알림)·A-706(`inquiries`)·A-742(`brands` create)·
A-751(`brands` 본인 update) 가 같은 꼴을 차례로 막았다. 그런데 **그 다섯을 고치는
동안 아무도 「울타리가 없는 자리가 또 어디인가」를 세지 않았다.**

★ 오늘 `brands/{brandId}/internal/contact` 가 나왔다 — `allow read, write: if
  isAdmin() || 본인` 한 줄이고 `hasOnly` 도 상한도 **하나도 없었다.** 브랜드 본인이
  아무 키나 1MiB 까지 쓸 수 있었다. 왜 안 걸렸나: `check-key-limits.py` 는
  **공개 쓰기**만 보고, `check-brand-update-limits.py` 는 **본문서**만 본다 —
  하위 컬렉션이 **두 검사의 사이로 빠졌다.** 검사가 많다는 것과 덮여 있다는 것은
  다르다(A-552).

이 검사가 묻는 것: `allow create`·`allow update`·`allow write` 가 **어드민이 아닌
사람에게** 쓰기를 주는 블록마다 `keys().hasOnly(` 가 있는가. 없으면 `EXEMPT` 에
**까닭과 함께** 적어야 한다 — 적어 두면 명부가 되고, 명부는 센다
(A-734 의 「예외는 수를 세어 둬야 명부로 남는다」).
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 울타리가 없는 채로 **알고 남긴** 자리 — 까닭과 고칠 방법을 함께 적는다
EXEMPT = {
    'products/{productId}': (
        'A-762 가 발견했고 **일부러 미뤘다.** 포털이 보내는 칸이 많고(제품 이름·설명·'
        '소재·치수·디자이너·MOQ·리드타임·사진 여러 장) 잘못 조이면 **승인된 브랜드가 '
        '자기 제품을 못 올리게 잠긴다** — A-734·A-743 이 같은 까닭으로 미룬 것과 같은 '
        '판단이다. 고칠 때: ① 포털의 제품 payload 를 **기계로** 뽑는다 '
        '② `hasOnly` 보다 **길이 상한을 먼저** 넣는다(열쇠를 막는 쪽이 깨뜨릴 위험이 크다) '
        '③ 에뮬레이터로 재야 한다 — 이 기계에서는 못 돈다(`storage.googleapis.com` 차단)'),
    'articles/{articleId}': (
        'A-762: 위와 같은 자리. 브랜드가 제출하는 원고라 본문이 길다 — 상한을 잘못 '
        '잡으면 제출이 막힌다. 같은 순서로 고친다'),
    'brands/{brandId}': (
        'A-742 가 create 에 `hasOnly(13개)` 를, A-751 이 본인 update 에 `brandOwnerFieldsOk()` '
        '길이 상한 19칸 + `notChangingAny` 를 넣었다. `allow update` 쪽은 `hasOnly` 대신 '
        '**바꿀 수 없는 칸을 막는** 방식이다 — 포털이 칸을 더할 때 깨지지 않게 한 선택이고 '
        '`check-brand-update-limits.py` 가 포털과 **맞춰 본다**'),
    'products/{productId}/internal/{docId}': (
        'A-762 가 발견했다. 카탈로그·BIM·3D 파일의 **다운로드 URL** 자리이고(A-483) '
        '제품 등록이 본문서와 **한 묶음**으로 쓰므로 `getAfter` 로 부모를 본다. '
        '울타리를 넣으려면 그 묶음 쓰기의 payload 를 **기계로** 뽑아야 하고, '
        '잘못 조이면 제품 등록 전체가 깨진다 — 에뮬레이터 없이 밤에 혼자 하지 않는다 '
        '(A-734·A-743 과 같은 판단). ☆ 다만 이 문서는 **공개 읽기가 아니다** — '
        '울타리가 없어도 새는 것은 없고, 부풀리는 것만 가능하다'),
    'trend-submissions/{submissionId}': (
        'A-762 가 발견했다. 브랜드가 제출하는 **원고**라 본문이 길고(제목·본문·사진 여러 장) '
        '상한을 잘못 잡으면 제출이 막힌다. 고칠 때 `submit-trend.html` 의 payload 를 '
        '기계로 뽑아 길이 상한을 **먼저** 넣는다'),
    'users/{userId}': (
        'A-156 계열. 회원이 자기 문서에 쓰는 자리이고 칸이 적다 — 다음 회차에 센다'),
}


def blocks(rules):
    """`match <경로> {` … 짝 맞는 `}` 까지를 (경로, 글) 로 돌려준다"""
    out = []
    # ★ 경로에 `{brandId}` 가 들어 있어, `[^\s{]+` 로 끊으면 **그 중괄호**를 블록
    #   시작으로 읽는다(첫 판이 그래서 0개를 찾았다). 블록 시작은 **줄 끝의 `{`** 다.
    for m in re.finditer(r'match\s+(\S+)\s*\{[ \t]*(?=\r?\n)', rules):
        i = m.end() - 1
        depth = 0
        for j in range(i, len(rules)):
            if rules[j] == '{':
                depth += 1
            elif rules[j] == '}':
                depth -= 1
                if depth == 0:
                    out.append((m.group(1), rules[m.end():j]))
                    break
    return out


def helper_bodies(rules):
    """규칙 안 `function 이름() { … }` 의 몸통 — 이름 → 글

    ★ 첫 판은 블록 **안**에서만 `hasOnly(` 를 찾았다. 그런데 오늘 넣은
      `bcKeysOk()` 는 블록 **밖 도우미**라 못 봤다 — 즉 **방금 막은 자리를
      안 막혔다고 보고했다.** 도우미를 펼쳐 봐야 한다.
      ☆ 이건 거짓 양성이고, 거짓 양성이 늘 뜨는 검사는 사람이 결국 무시한다
        (A-382 가 적은 그 말)."""
    out = {}
    for m in re.finditer(r'function\s+([A-Za-z0-9_]+)\s*\([^)]*\)\s*\{', rules):
        depth, i = 0, m.end() - 1
        for j in range(i, len(rules)):
            if rules[j] == '{':
                depth += 1
            elif rules[j] == '}':
                depth -= 1
                if depth == 0:
                    out[m.group(1)] = rules[m.end():j]
                    break
    return out


def expand(text, helpers, seen=None):
    """글 안에서 부르는 도우미의 몸통을 이어 붙인다(한 겹 더 들어간다)"""
    seen = seen or set()
    extra = []
    for name in re.findall(r'\b([A-Za-z0-9_]+)\s*\(', text):
        if name in helpers and name not in seen:
            seen.add(name)
            extra.append(helpers[name])
            extra.append(expand(helpers[name], helpers, seen))
    return text + ' ' + ' '.join(extra)


def main():
    raw = io.open(os.path.join(ROOT, 'firestore.rules'), encoding='utf-8').read()
    rules = re.sub(r'/\*[\s\S]*?\*/', ' ', raw)
    rules = re.sub(r'//[^\n]*', ' ', rules)
    helpers = helper_bodies(rules)

    bad, fenced, exempt_hit, skipped = [], 0, 0, 0
    for path, body in blocks(rules):
        # 자식 match 의 글은 그 자식 차례에 본다
        own = re.sub(r'match\s+/[^\s{]+\s*\{[\s\S]*?\n\s*\}', ' ', body)
        grants = re.findall(r'allow\s+([a-z,\s]*?):\s*if([^;]*);', own, re.S)
        writes = [(verbs, cond) for verbs, cond in grants
                  if re.search(r'\b(create|update|write)\b', verbs)]
        if not writes:
            continue
        # 어드민에게만 주는 자리는 울타리가 필요 없다
        nonadmin = []
        for verbs, cond in writes:
            c = re.sub(r'isAdmin\(\)', ' ', cond)
            if re.search(r'request\.auth|isSignedIn|isApprovedBrand|isOwner|request\.resource', c):
                nonadmin.append((verbs.strip(), cond))
        if not nonadmin:
            skipped += 1
            continue

        key = path.lstrip('/')
        full = expand(own, helpers)          # 도우미까지 펼쳐 본다
        has = ('keys().hasOnly(' in full) or ('.hasOnly([' in full)
        if has:
            fenced += 1
            continue
        if key in EXEMPT:
            exempt_hit += 1
            continue
        verbs = ', '.join(v for v, _ in nonadmin)
        bad.append('%s — 로그인한 사람에게 `%s` 를 주는데 `keys().hasOnly(` 가 없다. '
                   '아무 키나 써서 문서를 1MiB 까지 불릴 수 있다(A-485). '
                   '막거나, `EXEMPT` 에 **까닭과 함께** 적어라' % (key, verbs))

    total = fenced + exempt_hit + len(bad)
    if total < 8:
        print('실패: [자기검사] 자기-쓰기 블록을 %d개만 찾았다(최소 8). 탐지가 멈춘 것이다' % total)
        return 1

    print('자기-쓰기 울타리 — 울타리 있는 곳 %d · 까닭과 함께 면제 %d · 어드민 전용 %d'
          % (fenced, exempt_hit, skipped))
    if exempt_hit:
        print('   면제 명부: %s' % ', '.join(sorted(k for k in EXEMPT)))
    if bad:
        print('\n어긋난 것 %d건:' % len(bad))
        for b in bad:
            print('  ' + b)
        return 1
    print('결과: 통과 — 울타리가 없는 자리는 모두 까닭과 함께 명부에 있다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
