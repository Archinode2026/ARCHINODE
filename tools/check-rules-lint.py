#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""firestore.rules·storage.rules 의 **배포를 깨뜨릴 실수**를 미리 잡는다 (A-771)

왜 필요한가: 이 저장소에서 규칙은 **git push 로 올라가지 않는다** — 승리님이
`firebase deploy --only firestore:rules` 를 따로 돌려야 효력이 생긴다. 지금
게시 대기가 **9건**이다. 문법은 서버가 보긴 하지만(틀리면 아무것도 게시되지
않으므로 안전하다), 틀린 것을 **승리님이 알게 되는 것**은 배포를 눌러 본 뒤다.
그 왕복을 줄인다.

왜 에뮬레이터가 아닌가: `firebase-tools` 는 깔린다. 그런데 규칙을 **진짜로
컴파일하는 것은 에뮬레이터 jar** 이고, 그것은 `storage.googleapis.com` 에서
받아야 한다 — 이 컨테이너의 그물망이 막는다(403 request blocked). 그래서
서버가 보는 것을 흉내낼 수는 없고, **내가 낼 만한 실수**만 본다.

보는 것:
  ㄱ. 괄호 균형 — 주석을 걷고 센다(★ A-756: 주석 안의 중괄호가 셈을 망친다)
  ㄴ. 부르는 helper 가 **그 자리에서 보이는가**. 규칙의 함수는 **자기 match
      블록과 그 조상**에서만 보인다 — 형제 블록의 함수를 부르면 배포가 깨진다.
      이것이 내가 낼 가장 그럴듯한 실수다(A-771 의 `bcConsentHonest` 처럼
      새 helper 를 엉뚱한 블록에 두기).
  ㄷ. 아무도 안 부르는 helper — 지웠어야 할 것이 남았다는 신호
  ㄹ. `allow` 문이 `;` 로 끝나는가
  ㅁ. `rules_version` 선언
"""
import io, os, re, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES = ('firestore.rules', 'storage.rules')
# 규칙 언어가 주는 것들 — 정의를 찾지 않는다
BUILTIN = {
    'hasOnly', 'hasAny', 'hasAll', 'keys', 'values', 'size', 'diff',
    'affectedKeys', 'addedKeys', 'removedKeys', 'changedKeys', 'unchangedKeys',
    'get', 'getAfter', 'exists', 'existsAfter', 'data', 'id', 'in',
    'matches', 'split', 'join', 'lower', 'upper', 'trim', 'replace',
    'toUtf8', 'toBase64', 'toSet', 'union', 'intersection', 'difference',
    'date', 'time', 'duration', 'value', 'year', 'month', 'day',
    'hours', 'minutes', 'seconds', 'nanos', 'dayOfWeek', 'dayOfYear',
    'toMillis', 'is', 'float', 'int', 'string', 'bool', 'list', 'map',
    'timestamp', 'latlng', 'path', 'bytes', 'set', 'contentType',
    'name', 'bucket', 'metadata', 'resource', 'request', 'auth', 'token',
    'uid', 'email', 'concat', 'abs', 'ceil', 'floor', 'round', 'sqrt',
    'pow', 'isInfinite', 'isNaN', 'distance', 'latitude', 'longitude',
    'range', 'at', 'index', 'insert', 'remove', 'removeAll', 'push',
    'firestore', 'storage', 'debug',
}


def strip_comments(t):
    """주석과 문자열을 **한 번의 훑기로** 같은 길이의 공백으로 바꾼다.

    ★ B69-10(청동 69차): 처음에는 ㄱ) 블록 주석 ㄴ) 줄 주석 ㄷ) 문자열 순서로
      따로 걷었다. 그러면 **문자열 안의 `//` 가 주석으로 읽혀** 그 줄의 나머지가
      지워진다 — 닫는 `}` 나 `;` 가 함께 지워지면 「균형 어긋남」·「allow 가 ; 로
      끝나지 않는다」로 **거짓failure** 가 난다. 지금 두 규칙 파일에 `//` 를 담은
      문자열은 0개라 잠복이었다. 같은 저장소의 `check-silent-write.py` 가 이미
      한 번 훑기로 옳게 처리하고 있었다(A-756 의 교훈이 그쪽에만 적용됐다).
    """
    out = list(t)
    i, n = 0, len(t)
    while i < n:
        c = t[i]
        if c == '/' and i + 1 < n and t[i + 1] == '/':
            j = t.find('\n', i)
            j = n if j < 0 else j
            for k in range(i, j):
                out[k] = ' '
            i = j
        elif c == '/' and i + 1 < n and t[i + 1] == '*':
            j = t.find('*/', i + 2)
            j = n if j < 0 else j + 2
            for k in range(i, j):
                if t[k] != '\n':
                    out[k] = ' '
            i = j
        elif c in '"\'':
            q, j = c, i + 1
            while j < n:
                if t[j] == '\\':
                    j += 2
                    continue
                if t[j] == q:
                    j += 1
                    break
                if t[j] == '\n':
                    break
                j += 1
            for k in range(i, min(j, n)):
                if t[k] != '\n':
                    out[k] = ' '
            i = min(j, n)
        else:
            i += 1
    return ''.join(out)


def scopes(t):
    """(함수이름 → 그 함수가 선언된 블록 경로) 와 (부르는 자리 → 블록 경로).

    블록 경로는 바깥 match 들의 여는 중괄호 자리를 쌓은 것이다. 함수는
    자기 블록과 **조상** 블록에서만 보인다."""
    defs = {}
    calls = []
    stack = []
    i, n = 0, len(t)
    while i < n:
        c = t[i]
        if c == '{':
            stack.append(i)
            i += 1
            continue
        if c == '}':
            if stack:
                stack.pop()
            i += 1
            continue
        m = re.match(r'function\s+([A-Za-z_]\w*)\s*\(', t[i:])
        if m:
            # 함수는 **지금 블록** 안에 선언된다 — 조상은 stack 그대로
            defs.setdefault(m.group(1), []).append(tuple(stack))
            i += m.end()
            continue
        m = re.match(r'([A-Za-z_]\w*)\s*\(', t[i:])
        if m:
            name = m.group(1)
            # `.foo(` 꼴은 메서드 — 앞 글자가 점이면 건너뛴다
            prev = t[i - 1] if i else ''
            if prev != '.' and name not in BUILTIN and not re.match(r'^(if|return|function|match|allow|in|is)$', name):
                calls.append((name, tuple(stack), t[:i].count('\n') + 1))
            i += m.end()
            continue
        i += 1
    return defs, calls


def main():
    bad = []
    seen = 0
    for rel in FILES:
        p = os.path.join(HERE, rel)
        if not os.path.exists(p):
            continue
        seen += 1
        raw = io.open(p, encoding='utf-8').read()
        t = strip_comments(raw)

        for a, b in (('{', '}'), ('(', ')'), ('[', ']')):
            if t.count(a) != t.count(b):
                bad.append('%s — %s%s 균형 어긋남 (%d : %d)'
                           % (rel, a, b, t.count(a), t.count(b)))

        # ★ 낱말 경계가 없으면 `xrules_version =` 도 통과한다 — 깨뜨리기가
        #   조용해서 알았다.
        if not re.search(r"\brules_version\s*=", t):
            bad.append('%s — rules_version 선언이 없다' % rel)

        # allow 문은 ; 로 끝난다.
        # ★ 첫 판은 `\ballow\b[^;{}]*` 로 긁고 그 다음 글자가 ';' 인지 봤다.
        #   그러면 `;` 를 지웠을 때 **다음 allow 의 `;`** 까지 넘어가 버려서
        #   깨뜨리기가 조용했다. 그래서 **다음 `allow` 에서도 멈춘다.**
        for m in re.finditer(r'\ballow\b', t):
            nxt = re.search(r';|\}|\ballow\b', t[m.end():])
            if not nxt or nxt.group(0) != ';':
                ln = t[:m.start()].count('\n') + 1
                bad.append('%s:%d — allow 문이 ; 로 끝나지 않는다' % (rel, ln))

        defs, calls = scopes(t)
        for name, stack, ln in calls:
            homes = defs.get(name)
            if not homes:
                bad.append('%s:%d — %s() 를 부르는데 정의가 없다' % (rel, ln, name))
                continue
            # 보이려면: 선언 블록이 부르는 자리의 조상(또는 같은 블록)이어야 한다
            if not any(stack[:len(h)] == h for h in homes):
                bad.append('%s:%d — %s() 가 **이 블록에서 안 보인다** '
                           '(형제 블록에 선언돼 있다)' % (rel, ln, name))
        called = set(c[0] for c in calls)
        for name in sorted(defs):
            if name not in called:
                bad.append('%s — function %s() 를 아무도 안 부른다' % (rel, name))

    if not seen:
        print('◀ 자체검사: 규칙 파일을 하나도 못 찾았다')
        return 1
    print('규칙 파일 %d개를 봤다' % seen)
    if bad:
        for b in bad:
            print('  ◀ ' + b)
        print('◀ %d건' % len(bad))
        return 1
    print('통과 — 배포를 깨뜨릴 꼴은 없다 '
          '(※ 서버가 보는 전부는 아니다 — 에뮬레이터 jar 를 받을 수 없다)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
