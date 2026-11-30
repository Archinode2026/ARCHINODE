#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""브랜드 본인 수정의 길이 상한 — 포털이 쓰는 칸과 규칙을 대조 (A-751, 2026-12-01)

A-742 가 `brands` **create** 에 키 울타리와 길이 상한을 넣었는데, 본인
**update** 에는 상한이 하나도 없었다 — 승인된 브랜드가 `description` 을
1MiB 로 고칠 수 있었다(A-743 에 열어 둔 항목).

`check-key-limits.py` 는 **create 의 `hasOnly` 목록**만 본다. 그래서
「79개 전부 통과」가 update 쪽을 보증하지 않았다. 이 검사가 그 틈을 센다.

★ 무엇을 묻는가: **포털이 `.update({...})` 로 보내는 모든 칸**이
  `brandOwnerFieldsOk()` 안에서 상한을 받는가. 포털에 칸을 하나 더 쓰면
  (브랜드 소개에 새 항목을 더하는 일은 자주 있다) 그 칸은 상한 없이
  지나간다 — 그때 이 검사가 운다.

★ 거울상도 본다: 규칙에만 있고 포털이 안 쓰는 칸도 알린다. 지워진 칸에
  상한이 남아 있으면 다음 사람이 「이 칸은 아직 쓰나」를 다시 세야 한다
  (A-658·A-711 과 같은 모양 — 까닭이 낡았을 때 알아보게 한다).

★ 중첩 맵(`koreanDealer`)은 안쪽 칸을 따로 센다 — 맵 하나에 상한을 걸어도
  안쪽 글자 수는 안 막힌다.
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RULES = os.path.join(ROOT, 'firestore.rules')
PORTAL = os.path.join(ROOT, 'brand-portal', 'dashboard.html')

# 보호 필드 — 본인이 못 바꾸므로 상한이 필요 없다(`notChangingAny` 가 막는다)
PROTECTED = {
    'status', 'createdAt', 'brandName', 'approvedAt', 'statusReason',
    'statusChangedAt', 'statusChangedBy', 'history',
    'plan', 'paidUntil', 'paymentLink', 'billingNoticeAt', 'billingExpiredAt',
}
# 좋아요 토글이 쓰는 칸 — 별도 갈래(`isLikeToggle`)가 꼴을 못 박는다
EXEMPT = {
    'likedBrands': '좋아요 토글 갈래(isLikeToggle)가 꼴을 못 박는다',
    'updatedAt':   '시각 칸 — 길이를 잴 값이 아니다',
}
# 중첩 맵의 안쪽 칸은 **손으로 적지 않는다** — 포털에서 읽는다.
# ★ 처음에는 `NESTED = {'koreanDealer': ['name', ...]}` 로 적어 뒀는데,
#   포털이 `koreanDealer.memo` 를 더하는 깨뜨리기에 **안 울었다.**
#   A-715 가 적은 그 모양이다 — 손으로 적은 명부는 과거를 지키고 현재를 안 본다.
#   지금은 포털의 `.update({...})` 안에서 **맵으로 쓰이는 칸**을 찾아
#   그 안쪽 열쇠까지 세고, 규칙의 `bDealerOk()` 가 그 전부를 덮는지 본다.


def portal_update_fields():
    """포털이 `collection('brands').doc(x).update({...})` 로 보내는 최상위 칸."""
    src = io.open(PORTAL, encoding='utf-8').read()
    found, nested = {}, {}
    for m in re.finditer(r"collection\('brands'\)\s*\.doc\([^)]*\)\s*\.update\(", src):
        k = src.find('{', m.end() - 1)
        if k < 0:
            continue
        d, i = 0, k
        while i < len(src):
            if src[i] == '{':
                d += 1
            elif src[i] == '}':
                d -= 1
                if d == 0:
                    break
            i += 1
        body = src[k + 1:i]
        line = src.count('\n', 0, m.start()) + 1
        # 한 줄짜리와 여러 줄짜리를 함께 본다. 중첩 맵 안쪽은 들여쓰기가 더 깊다.
        # 깊이 0 은 최상위 칸, 깊이 1 은 중첩 맵 안쪽. 바깥 칸 이름을 들고 내려간다.
        dd = 0
        outer = None
        pending = None     # 바로 앞에 본 열쇠 — 그 뒤가 `{` 면 그 열쇠가 맵이다
        for seg in re.finditer(r'[{}\[\]]|([A-Za-z_][A-Za-z0-9_]*)\s*:', body):
            tok = seg.group(0)
            if tok in '{[':
                if tok == '{' and dd == 0 and pending:
                    outer = pending
                dd += 1
                pending = None
            elif tok in '}]':
                dd -= 1
                if dd == 0:
                    outer = None
                pending = None
            elif seg.group(1):
                if dd == 0:
                    found.setdefault(seg.group(1), line)
                    pending = seg.group(1)
                elif dd == 1 and outer:
                    nested.setdefault(outer, {}).setdefault(seg.group(1), line)
                    pending = None
    return found, nested


def rule_caps():
    """`brandOwnerFieldsOk()` 안에서 상한을 받는 칸, 그리고 중첩 맵 안쪽."""
    src = io.open(RULES, encoding='utf-8').read()
    src = re.sub(r'(?m)^\s*//.*$', ' ', src)
    src = re.sub(r'/\*[\s\S]*?\*/', ' ', src)
    m = re.search(r'function\s+brandOwnerFieldsOk\s*\(\s*\)\s*\{(.*?)\n\s*\}', src, re.S)
    if not m:
        return None, None
    body = m.group(1)
    caps = set(re.findall(r"bCap(?:List)?\(\s*'([A-Za-z0-9_]+)'", body))
    nested_called = bool(re.search(r'\bbDealerOk\s*\(\s*\)', body))

    inner = {}
    dm = re.search(r'function\s+bDealerOk\s*\(\s*\)\s*\{(.*?)\n\s*\}', src, re.S)
    if dm:
        inner['koreanDealer'] = set(re.findall(r"\.get\(\s*'([A-Za-z0-9_]+)'\s*,", dm.group(1)))
        inner['koreanDealer'].discard('koreanDealer')
    if nested_called:
        caps.add('koreanDealer')
    return caps, inner


def main():
    if not os.path.exists(PORTAL):
        print('실패: %s 를 못 찾았다 — 경로가 바뀌었으면 이 검사도 같이 고쳐야 한다'
              % os.path.relpath(PORTAL, ROOT))
        return 1
    fields, portal_nested = portal_update_fields()
    if len(fields) < 10:
        print('실패: [자기검사] 포털이 보내는 칸을 %d개만 찾았다(최소 10). '
              '탐지가 멈춘 것이다 — `.update({` 모양이 바뀌었는지 보라' % len(fields))
        return 1
    caps, inner = rule_caps()
    if caps is None:
        print('실패: `firestore.rules` 에서 `brandOwnerFieldsOk()` 를 못 찾았다 — '
              '규칙 꼴이 바뀌었으면 이 검사도 같이 고쳐야 한다')
        return 1

    missing, extra = [], []
    for f, line in sorted(fields.items()):
        if f in PROTECTED or f in EXEMPT:
            continue
        if f not in caps:
            missing.append((f, line))
    for f in sorted(caps):
        if f not in fields and f not in portal_nested:
            extra.append(f)
    # 중첩 맵 안쪽 — 포털이 실제로 보내는 열쇠만 센다(손으로 적은 명부가 아니다)
    nested_missing = []
    for outer, keys in portal_nested.items():
        have = inner.get(outer, set())
        for k, line in sorted(keys.items()):
            if k not in have:
                nested_missing.append('%s.%s (brand-portal/dashboard.html:%d)' % (outer, k, line))

    print('브랜드 본인 수정 — 포털이 보내는 칸 %d개 · 규칙이 상한을 건 칸 %d개'
          % (len(fields), len(caps)))
    for outer, keys in sorted(portal_nested.items()):
        print('   중첩 맵 `%s` — 포털이 보내는 안쪽 칸 %d개 · 규칙 상한 %d개'
              % (outer, len(keys), len(inner.get(outer, set()))))

    bad = False
    if missing:
        bad = True
        print('실패: **포털이 보내는데 상한이 없는 칸 %d개** — 1MiB 까지 부풀 수 있다' % len(missing))
        for f, line in missing:
            print('  · %s   (brand-portal/dashboard.html:%d)' % (f, line))
        print('  → `brandOwnerFieldsOk()` 에 `bCap(\'<칸>\', <상한>)` 을 더하거나,')
        print('     정당하면 이 검사의 EXEMPT 에 **까닭과 함께** 적는다.')
    if nested_missing:
        bad = True
        print('실패: 중첩 맵 안쪽에 상한이 없는 칸 — %s' % ', '.join(nested_missing))
        print('  → 맵 하나에 상한을 걸어도 안쪽 글자 수는 안 막힌다.')
    if extra:
        print('알림: 규칙에만 있고 포털이 안 쓰는 칸 — %s' % ', '.join(extra))
        print('  (지워진 칸이면 상한도 지운다. 다른 데서 쓰면 그 자리를 주석에 적는다.)')
    if bad:
        return 1
    print('결과: 통과 — 포털이 보내는 모든 칸이 상한이나 보호를 받는다 '
          '(보호 %d · 면제 %d)' % (len(PROTECTED), len(EXEMPT)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
