#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
tools/check-key-limits.py — A-734

**`hasOnly` 에 적힌 키마다 길이 상한이 있는가.**

`check-public-write-limits.py:191` 이 묻는 것은 「상한이 **하나라도** 있는가」다:

    if '.size() <=' not in cl and '.size() <' not in cl:
        errors.append('... create 에 길이 상한이 하나도 없다')

A-700 이 바로 이 모양을 적어 뒀다 — 「지도를 하나만 등록하면 **「그 하나와 맞는가」만**
묻게 된다」. 그래서 `bim-requests` 가 키 23개 중 **다섯에 상한이 없는 채로** 모든 검사를
통과했다(브론즈 62차 B62-16): `productName`·`brandName`·`fileType`·`productId`·`brandId`.
형제인 `leads` 는 `leadFieldsWithinLimits()` 로 16개를 전부 막는데, `bim-requests` 의
주석은 「A-485: leads 와 같은 이유」라고 적어 놓고 **값이 안 따라왔다.**

## 왜 한 글자가 아니라 결함인가
① 문서 하나가 1MiB 까지 부풀 수 있다(A-485·A-477 이 막으려던 것)
② 그 값이 메일 제목에 들어가면 `subject.size() < 200` 에 걸려 **승인은 됐는데 안내
   메일이 거부**된다 — 손님은 링크 없이 기다린다(B62-4 와 맞물린다)

## 묻는 방법
`match /<컬렉션>/{...}` 블록의 `allow create` 절에서 `hasOnly([...])` 키를 뽑고,
각 키가 **그 절이 실제로 참조할 수 있는 글자** 안에서

  ① `.size() <=` / `.size() <` 로 상한을 받거나
  ② `== <고정값>` 으로 못 박히거나 (`status == 'pending'`)
  ③ 꼴이 못 박히거나 (`is bool` · `is list` · `is timestamp` · `== request.time` · `== null`)
  ④ **까닭과 함께** 면제 명부에 있는지

를 본다. ★ 참조할 수 있는 글자에는 **블록 밖 전역 도우미**가 포함된다 —
`leadFieldsWithinLimits()` 가 파일 앞쪽(55행)에 산다. 블록만 보면 `leads` 가
통째로 거짓 양성이 된다(브론즈도 처음에 그렇게 읽고 「25개 구멍」이라 했다가 정정했다).
"""
from __future__ import annotations
import io, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RULES = os.path.join(ROOT, 'firestore.rules')

# 상한이 없어도 되는 키 — **까닭과 함께**
EXEMPT = {
    ('consultations', 'category'):
        '선택칸에서 고르는 값이라 임의 문자열이 아니다. 폼이 닫힌 목록을 준다',

    # ★ A-753(2026-12-01): **확인 대기를 닫았다.** A-734 가 「공개 폼이 이 칸들을
    #   보내는가」를 확인 대기로 뒀고, 오늘 payload 를 직접 읽어 답을 얻었다 —
    #   **보낸다.** 그래서 걷으면 폼이 깨진다. 보내는 값이 전부 고정이라
    #   (`updatedAt` 은 `serverTimestamp()`, 나머지는 `null`) 규칙에서 **값을 못 박았다**.
    #   이제 이 검사가 그 꼴을 `== request.time`·`== null` 로 인정하므로 면제가 필요 없다.
}

# 길이를 재지 않아도 되는 꼴
TYPE_PINNED = re.compile(r"\bis\s+(bool|list|timestamp|number|int|float|map)\b")


def strip_comments(s: str) -> str:
    s = re.sub(r'/\*[\s\S]*?\*/', ' ', s)
    return re.sub(r'(?m)//.*$', ' ', s)


def _func_map(code: str) -> dict:
    """최상위 `function 이름(...) { ... }` → 몸통. 중괄호 깊이로 끝을 찾는다."""
    out = {}
    for m in re.finditer(r'function\s+(\w+)\s*\([^)]*\)\s*\{', code):
        i, depth = m.end(), 1
        while i < len(code) and depth:
            if code[i] == '{':
                depth += 1
            elif code[i] == '}':
                depth -= 1
            i += 1
        out[m.group(1)] = code[m.start():i]
    return out


def main() -> int:
    try:
        raw = io.open(RULES, encoding='utf-8').read()
    except OSError as e:
        print('firestore.rules 를 못 읽었다: %s' % e)
        return 1
    code = strip_comments(raw)

    # 전역 도우미(블록 밖)도 참조할 수 있다 — `leadFieldsWithinLimits()` 가 파일 앞쪽에 산다.
    # ★ 첫 판은 여기에 **파일 전체**를 넣었다. 그러면 `leads` 의 `brandName` 상한이
    #   `bim-requests` 의 `brandName` 을 대신 만족시켜, 오늘 넣은 상한을 되돌려도
    #   **깨뜨리기가 안 울었다** — A-708 이 경고한 「통과하지만 아무것도 안 잡는 검사」다.
    #   `function …() { … }` 몸통만 모은다: 도우미는 보이고 **남의 match 블록은 안 보인다**.
    FUNCS = _func_map(code)

    blocks = []
    # ★ 첫 판은 `match /brands/{` 뒤에서 깊이를 세기 시작했는데, 그 `{` 는 블록이 아니라
    #   **경로 조각 `{brandId}`** 의 여는 괄호였다. 그래서 몸통이 `brandId}` 한 조각이 되고
    #   조건에 걸려 **블록 0개**가 됐다 — 「통과」가 아니라 **아무것도 안 본 것**이었다.
    #   경로를 통째로 건너뛰고 **그 다음** `{` 부터 센다.
    # ★ A-742(2026-11-28): **뿌리 경로가 컬렉션으로 세어지고 있었다.**
    #   `match /databases/{database}/documents {` 도 이 정규식에 걸리고, 그 몸통은
    #   **파일 전체**다. 그래서 안쪽에서 처음 만나는 `hasOnly` 를 자기 것처럼 주워
    #   「블록 8개」라고 셌다 — 같은 키 13개가 두 번 보고됐다.
    #   전에는 가려져 있었다: 파일 순서상 첫 `allow create` 가 `brands`(:166)이고
    #   그때는 `hasOnly` 가 없어서 뿌리 블록도 키 0개로 건너뛰어졌다. `brands` 에
    #   울타리를 치는 순간 뿌리가 그것을 주워 왔다.
    #   **지어낸 블록이 하나 섞이면 이 검사기의 수는 믿을 수 없다**(A-736 과 같은 종류:
    #   세는 쪽이 조용히 틀리면 「통과」가 거짓이 된다). 뿌리는 컬렉션이 아니므로 뺀다.
    ROOT_PATH = '/databases/{database}/documents'
    for m in re.finditer(r'match\s+(/[\w\-/{}]+)\s*\{', code):
        path = m.group(1)
        if path == ROOT_PATH:
            continue
        coll = path.strip('/').split('/')[0]          # 면제 명부가 쓰는 이름
        name = path.strip('/').replace('{', '<').replace('}', '>')   # 사람이 읽을 이름
        start = m.end()
        depth = 1
        i = start
        while i < len(code) and depth:
            if code[i] == '{':
                depth += 1
            elif code[i] == '}':
                depth -= 1
            i += 1
        blocks.append((coll, name, code[start:i]))

    bad, seen = [], []
    for coll, name, body in blocks:
        cm = re.search(r'allow\s+create\s*:([\s\S]*?);', body)
        if not cm:
            continue
        clause = cm.group(1)
        hm = re.search(r'hasOnly\(\s*\[([\s\S]*?)\]\s*\)', clause)
        if not hm:
            continue
        keys = re.findall(r"'([\w-]+)'", hm.group(1))
        if not keys:
            continue
        # 이 절이 볼 수 있는 글자: 절 자체 + **그 절이 실제로 부르는 도우미**.
        # ★ 두 번 틀렸다. ① 처음엔 파일 전체를 넣어 `leads` 의 상한이 `bim-requests` 를
        #   대신 만족시켰다. ② 그래서 「도우미 몸통 전부」로 줄였는데, 그래도
        #   `leadFieldsWithinLimits()` 안의 `brandName` 상한이 **부르지도 않는 블록**을
        #   만족시켰다. 깨뜨리기가 둘 다 조용해서 알았다 — **부르는 것만** 본다.
        called = set(re.findall(r'\b(\w+)\s*\(', clause))
        scope = clause + '\n' + '\n'.join(FUNCS[f] for f in called if f in FUNCS)
        missing = []
        for k in keys:
            if (coll, k) in EXEMPT:
                continue
            ek = re.escape(k)
            # `.size() ==` 도 상한이다 — 정확한 크기로 못 박은 것이 더 조인 것이다
            #   (`inquiries.history.size() == 1`). A-570 이 `<` 도 상한이라고 적은 것과 같은 결.
            SZ = r"\.size\(\)\s*(?:<|==)"
            ABSENT = r"!\(\s*'" + ek + r"'\s+in\s+request\.resource\.data\s*\)"
            ABSENT_ALONE = ABSENT + r"(?!\s*\|\|)"
            # `|| ` 뒤에 **같은 키**의 못 박음(고정값·닫힌 목록·길이 상한·꼴)이 와야 인정한다
            RHS = (r"(?:request\.resource\.data|resource\.data)\." + ek
                   + r"(?:\s*==|\s+in\s*\[|[^\n]{0,80}?" + SZ + r"|\s+" + TYPE_PINNED.pattern + r")")
            ABSENT_OR_PINNED = ABSENT + r"\s*\|\|\s*" + RHS
            # ★ `!('k' in d) || isAdmin()` 는 **키 못 박음이 아니라 권한 검사**다.
            #   「공개 생성은 이 칸을 담을 수 없고, 어드민이면 담아도 된다」는 뜻이라
            #   공개 쪽에는 「아예 없어야」와 같다. `leads.history` 가 이 꼴이고
            #   (`firestore.rules` 의 `(!('history' in …) || isAdmin())`), 전에는
            #   느슨한 패턴이 **우연히** 통과시켰다. 엄격해진 뒤 드러나서 **일부러**
            #   인정한다 — 우연히 통과하는 것과 까닭을 알고 인정하는 것은 다르다.
            ABSENT_OR_ADMIN = ABSENT + r"\s*\|\|\s*isAdmin\s*\(\s*\)"
            pats = [
                r"\[\s*'" + ek + r"'\s*\][^\n]{0,80}?" + SZ,          # data['k'].size() <
                r"\.data\." + ek + r"[^\n]{0,80}?" + SZ,               # data.k.size() <
                r"get\(\s*'" + ek + r"'[^\n]{0,80}?" + SZ,             # get('k','').size() <
                r"\.data\." + ek + r"\s*==",                                    # data.k == 고정값
                r"get\(\s*'" + ek + r"'[^)]*\)\s*==",
                r"\.data\." + ek + r"\s+in\s*\[",                          # data.k in ['a','b'] — 닫힌 목록
                r"\[\s*'" + ek + r"'\s*\]\s+in\s*\[",
                # ★★ A-753(2026-12-01): 이 꼴이 **거짓 통과를 냈다.**
                #   전에는 `!('k' in request.resource.data)` 가 보이면 「생성 때 아예
                #   없어야」로 보고 통과시켰다. 그런데 A-753 이 쓴 꼴은
                #     `(!('k' in d) || d.k == null)` — 「없거나, 있으면 null」이다.
                #   뒤쪽 `== null` 을 떼도 앞쪽만 보고 **통과했다**(실제로는 `|| true` 가
                #   되어 제약이 0인데도). 깨뜨리기 네 방향 중 **셋이 안 울어서** 알았다.
                #   그래서 둘로 나눈다:
                #     ㄱ. 뒤에 `||` 가 **없는** `!('k' in d)` — 진짜 「없어야」다
                #     ㄴ. `(!('k' in d) || <같은 키의 못 박음>)` — 그 못 박음까지 본다
                #   `||` 뒤에 아무 못 박음이 없으면 둘 다 안 맞아 운다.
                ABSENT_ALONE,
                ABSENT_OR_PINNED,
                ABSENT_OR_ADMIN,
                r"\.data\." + ek + r"\s+" + TYPE_PINNED.pattern,
                r"\[\s*'" + ek + r"'\s*\]\s+" + TYPE_PINNED.pattern,
            ]
            if any(re.search(p, scope) for p in pats):
                continue
            missing.append(k)
        seen.append((name, len(keys), len(missing)))
        if missing:
            bad.append((name, keys, missing))

    print('키마다 길이 상한 — 공개 create 블록 %d개를 봤다' % len(seen))
    for name, nk, nm in seen:
        mark = '✓' if not nm else '✗'
        print('  %s %-26s 키 %2d개 · 상한 없는 키 %d개' % (mark, name, nk, nm))

    for name, _, _ in [(n, 0, 0) for (n, k) in EXEMPT]:
        pass
    if EXEMPT:
        print('  · 까닭 적고 면제한 키: %s' % ', '.join('%s.%s' % k for k in EXEMPT))

    if bad:
        print('')
        print('  ✗ **`hasOnly` 에 적어 두고 상한을 안 건 키가 있다**')
        for name, keys, missing in bad:
            print('     %s — %s' % (name, ', '.join(missing)))
        print('')
        print('  까닭: 상한이 없으면 ① 문서가 1MiB 까지 부풀고(A-485·A-477)')
        print('        ② 그 값이 메일 제목에 들어가면 `subject.size() < 200` 에 걸려')
        print('           **승인은 됐는데 안내 메일이 거부**된다(A-734 B62-4).')
        print('  길 둘: ① 규칙에 `.size() <= N` 을 더한다 ② 정당하면 EXEMPT 에 **까닭과 함께**')
        return 1

    print('결과: 통과 — 적어 둔 키마다 상한이나 못 박힌 꼴이 있다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
