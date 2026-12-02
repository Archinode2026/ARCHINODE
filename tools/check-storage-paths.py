#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""올리는 경로가 `storage.rules` 에 **선언된 폴더**인가 (A-807, 2026-12-02)

★★ 왜 필요한가 — **어긋나면 조용히 403 이다.**
  `storage.rules` 의 맨 끝은
      match /{allPaths=**} { allow read, write: if false; }
  이고, 그 주석이 「새 기능이 규칙을 안 적고 올라가면 **조용히 열려 있는 것보다
  막히는 편이 낫다**」고 적고 있다. 맞는 결정이다. 그런데 그 결과로 **코드의
  경로에 오타가 하나 나거나, 새 폴더를 쓰면서 규칙을 안 적으면**, 올리기가
  `storage/unauthorized` 로 거부된다 — 빌드도, 검사도, 아무것도 울지 않는다.
  그 자리는 **손님이 파일을 올려 보는 순간에만** 드러난다.
  A-807 에서 `brands/{uid}` 를 새로 열며 이 구멍을 봤다: 쓰는 쪽(`storage.ref`)과
  허락하는 쪽(`match`)을 맞대어 보는 검사기가 **하나도 없었다**.

☆ 묻는 것은 하나다: `storage.ref('X/…')` 의 **첫 칸 X** 가 `storage.rules` 의
  `match /X/…` 로 선언돼 있는가.

☆☆ 반대 방향도 센다 — 선언됐는데 **아무도 안 쓰는** 폴더. 그 자체가 결함은
  아니지만(어드민 전용일 수 있다) 수가 움직이면 사람이 한 번 보게 된다.
"""
import io
import os
import re
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RULES = os.path.join(HERE, 'storage.rules')
SKIP_DIR = ('.git', 'node_modules', 'photos')
SKIP_PATH = ('assets/vendor/',)

# 두 쪽 깔축 — 늘어도 줄어도 본다.
#   줄었으면 **검사기의 눈이 좁아진 것이 아닌지 먼저** 보라(경로를 날문자열이
#   아닌 꼴로 쓰면 이 검사기가 못 본다 — 아래 ☆☆☆).
BASELINE_USED = 5        # 코드가 쓰는 첫 칸의 종류 수
BASELINE_DECLARED = 5    # storage.rules 가 선언한 폴더 수(맨 끝 catch-all 제외)

# 까닭과 함께 면제 — 선언됐지만 코드가 올리지 않는 폴더
EXEMPT_UNUSED = {}

# `storage.ref('brands/' + uid + …)` · `storage.ref(`brands/${uid}/…`)` 둘 다
REF = re.compile(r"""storage\s*\.\s*ref\s*\(\s*(['"`])([^'"`$]*)""")
# match /brands/{uid}/{allPaths=**}  — 첫 칸이 변수인 catch-all 은 뺀다
MATCH = re.compile(r'match\s+/([A-Za-z][\w-]*)\s*/')
# ☆☆☆ 첫 칸이 **변수**인 올리기: 이 저장소에는 공용 업로더가 있다 —
#   `storage.ref(`${folder}/${uid}/…`)` 에 `uploadFile(file, 'products')` 처럼
#   폴더를 **인자로** 넘긴다. 날문자열 앞칸이 없으므로 위 REF 로는 안 보인다.
#   그런 파일에서는 **그 파일 안의 낱말 문자열 중 규칙에 선언된 폴더 이름과
#   같은 것**을 쓰는 것으로 본다. 어림짐작이라 여기 적어 둔다 —
#   폴더 이름을 변수에 담아 다른 파일에서 넘기면 이 검사기는 못 본다.
DYN = re.compile(r"""storage\s*\.\s*ref\s*\(\s*[`'"]?\s*(?:\$\{|['"]\s*\+)""")
WORD = re.compile(r"""['"]([a-z][\w-]{1,40})['"]""")
# 버킷 껍데기 — 폴더가 아니다: `match /b/{bucket}/o { … }`
NOT_A_FOLDER = ('b',)


def code_files():
    out = []
    for root, ds, fs in os.walk(HERE):
        ds[:] = [d for d in ds if d not in SKIP_DIR]
        for f in fs:
            if not f.endswith(('.html', '.js')):
                continue
            p = os.path.relpath(os.path.join(root, f), HERE).replace('\\', '/')
            if any(s in p for s in SKIP_PATH):
                continue
            out.append(p)
    out.sort()
    return out


def main():
    bad = []
    if not os.path.exists(RULES):
        print('◀ storage.rules 가 없다')
        return 1
    rules = io.open(RULES, encoding='utf-8').read()
    declared = sorted(set(MATCH.findall(rules)) - set(NOT_A_FOLDER))

    used, guessed = {}, {}
    for p in code_files():
        t = io.open(os.path.join(HERE, p), encoding='utf-8', errors='replace').read()
        for m in REF.finditer(t):
            head = m.group(2).lstrip('/').split('/')[0].strip()
            if not head:
                continue
            ln = t[:m.start()].count('\n') + 1
            used.setdefault(head, []).append('%s:%d' % (p, ln))
        if DYN.search(t):
            for w in set(WORD.findall(t)):
                if w in declared and w not in used:
                    guessed.setdefault(w, []).append(p)

    for head in sorted(used):
        if head not in declared:
            bad.append('`%s/` 에 올리는데 storage.rules 에 그 폴더가 **없다** — '
                       '맨 끝 `allow read, write: if false` 가 받아 **조용히 403** 이 '
                       '된다. 쓰는 자리: %s'
                       % (head, ', '.join(used[head][:3])))

    for w in guessed:
        used.setdefault(w, []).append(guessed[w][0] + ' (변수 꼴 — 어림)')
    unused = [d for d in declared if d not in used and d not in EXEMPT_UNUSED]

    for f in sorted(EXEMPT_UNUSED):
        print('     면제: %s — %s' % (f, EXEMPT_UNUSED[f]))
    print('쓰는 폴더 %d종 %s · 선언된 폴더 %d종 %s%s%s'
          % (len(used), sorted(used), len(declared), declared,
             (' · 변수 꼴로 어림한 것: ' + str(sorted(guessed))) if guessed else '',
             (' · 선언만 된 것: ' + str(unused)) if unused else ''))

    # ★★ A-807 의 깨뜨리기에서 배운 것: 전에는 **깔축이 발견보다 먼저** 돌아서
    #   `return 1` 로 빠져나갔다. 그래서 오타를 심어 보니 「조용히 403 이 된다」는
    #   **정작 중요한 말이 한 번도 찍히지 않고** 「기준을 올려라」만 나왔다 —
    #   그걸 본 사람은 까닭을 모른 채 기준만 올리고 넘어갈 수 있다.
    #   **발견을 먼저 찍는다.** 깔축은 그 뒤다 (A-780 — 울어도 그 까닭을 본다).
    rc = 0
    if bad:
        for b in bad:
            print('  ◀ ' + b)
        print('  ※ storage.rules 는 git push 로 올라가지 않는다 — '
              '`firebase deploy --only storage --project archinode-8ab04`')
        rc = 1

    # ☆☆☆ 자체검사: 경로를 날문자열로 안 쓰면 이 검사기가 못 본다.
    if len(used) < BASELINE_USED:
        print('◀ 자체검사: 쓰는 폴더가 %d종 — 기준은 %d종. **줄었으면 경로를 '
              '날문자열이 아닌 꼴로 쓴 자리가 생긴 것이 아닌지** 먼저 보라 '
              '(그러면 이 검사기의 눈이 좁아진다). 정당하게 줄었으면 기준을 내려라'
              % (len(used), BASELINE_USED))
        rc = 1
    elif len(used) > BASELINE_USED:
        print('◀ 자체검사: 쓰는 폴더가 %d종 — 기준은 %d종. **위 발견을 먼저 보라** — '
              '새 폴더가 오타일 수도 있다. 오타가 아니면 storage.rules 에 선언하고 '
              '**게시**한 뒤 기준을 올려라' % (len(used), BASELINE_USED))
        rc = 1
    if len(declared) != BASELINE_DECLARED:
        print('◀ 자체검사: 선언된 폴더가 %d종 — 기준은 %d종. **위 발견을 먼저 보라** — '
              '쓰는 폴더가 선언에서 빠졌으면 그쪽이 먼저다'
              % (len(declared), BASELINE_DECLARED))
        rc = 1

    if rc:
        return rc
    print('통과 — 올리는 경로가 모두 선언돼 있다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
