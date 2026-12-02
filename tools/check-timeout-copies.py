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
# ★ B74-1·B74-8(청동 74차): **8 → 12.** 네 쪽의 되돌림(admin/dashboard ·
#   auth/profile · brand-portal/dashboard · digital-products)은 파수꾼이 없을 때
#   정본을 **대신해 서는** 사실상의 사본인데, DEF 가 그 꼴을 못 봐서 세지 않았다.
#   B74-1 에서 그것들에 진짜 제한을 넣었으니 이제 뼈대와 기본값을 함께 본다.
BASELINE_COPIES = 12
SKIP_DIR = ('.git', 'node_modules', 'photos')
SKIP_PATH = ('assets/vendor/', 'tools/')
# ★ B71-12 둘째: `function` 꼴만 봤다. 아홉 번째 사본을
#   `const archinodeWithTimeout = (p, ms) => …` 나 `var … = function …` 로 쓰면
#   **깔축 8 이 울지 않고 뼈대 검사도 안 받았다** — 머리글의 「아홉 번째 사본은
#   못 들어온다」가 꼴 하나에만 성립했다.
# ★★ B74-8(청동 74차) 셋째: **`window.archinodeWithTimeout = function …` 꼴이
#   빠져 있었다** — 정본 자신과 네 쪽의 되돌림이 쓰는, 이 저장소에서 **가장 흔한
#   꼴**이다. 아홉 번째 사본을 그 꼴로 쓰면 깔축도 뼈대 검사도 피했다. B71-12 가
#   「아홉 번째 사본은 못 들어온다」를 닫았다고 적었는데 큰 문이 열려 있었다.
#   ☆ 정본은 아래 `p == CANON` 갈래가 먼저 가로채 `continue` 하므로 겹치지 않는다.
DEF = re.compile(r'function\s+archinodeWithTimeout\s*\('
                 r'|(?:const|let|var)\s+archinodeWithTimeout\s*='
                 r'|window\s*\.\s*archinodeWithTimeout\s*=')
# 뼈대 — 사본마다 꼭 있어야 하는 것들
BONES = (
    ('Promise.race', re.compile(r'Promise\s*\.\s*race')),
    ('setTimeout', re.compile(r'setTimeout')),
    ('reject', re.compile(r'\breject\s*\(')),
    ('ARCHINODE_TIMEOUT', re.compile(r'ARCHINODE_TIMEOUT')),
    # ★ B71-12(청동 71차): **기본 제한 시간**도 뼈대다. 사본 8개에 그것이 없어
    #   `archinodeWithTimeout(p)` 로 부르면 `setTimeout(fn, undefined)` = **0ms** 가
    #   되어 쓰기가 **매번 즉시** ARCHINODE_TIMEOUT 으로 실패한다. 지금 모든 호출이
    #   ms 를 넘겨 잠복이었고, 「같은 뼈대다」라고 찍으면서 그 차이를 안 봤다.
    ('기본 제한 시간', re.compile(r'ms\s*=\s*ms\s*\|\||ms\s*\|\|\s*\d|ARCHINODE_SAVE_TIMEOUT_MS')),
)


# ★★ B73-9(청동 73차) — 아래 「기본값 맞대기」가 **사본의 몸통이 아니라 파일
#   원문 전체**를 봤다. 그래서 주석에 옛 값이나 금지 예시(`전에는 ms = ms ||
#   10000 이었다`)를 적으면 **거짓failure** 가 났다 — 같은 커밋의 B72-8 이
#   「날문자열로 찾지 않는다 — 주석·문자열을 걷는다」고 적었는데 이 검사에만
#   적용되지 않았다. 그리고 뼈대 검사도 날몸통을 봐서, **주석 안의 낱말**로
#   뼈대가 있다고 통과할 수 있었다.
def no_comments(t):
    """주석만 걷고 **문자열은 남긴다** — 한 번 훑기.

    ☆ 문자열을 남기는 까닭: 뼈대 중 `ARCHINODE_TIMEOUT` 은 `new
      Error('ARCHINODE_TIMEOUT')` 처럼 **문자열 안에 있는 것이 정상**이다.
      문자열까지 지우면 정본조차 뼈대가 빠졌다고 울었을 것이다.
    ☆☆ 정규식 리터럴은 가리지 못한다(check-comment-blinders.py 와 같은 한계).
      짝이 없는 따옴표를 만나면 **그 하나만 넘긴다** — B73-7 에서 「줄 나머지를
      버리는」 꼴이 눈을 좁히는 것을 보았으므로 같은 되살림을 쓴다.
    """
    out, i, n = [], 0, len(t)
    while i < n:
        c = t[i]
        if c == '/' and i + 1 < n and t[i + 1] == '/':
            j = t.find('\n', i)
            i = n if j < 0 else j
        elif c == '/' and i + 1 < n and t[i + 1] == '*':
            j = t.find('*/', i + 2)
            i = n if j < 0 else j + 2
        elif c in '"\'`':
            q, j = c, i + 1
            while j < n:
                if t[j] == '\\':
                    j += 2
                    continue
                if t[j] == q:
                    break
                if t[j] == '\n' and q != '`':
                    break
                j += 1
            if j < n and t[j] == q:
                out.append(t[i:j + 1])
                i = j + 1
            else:
                out.append(c)
                i += 1
        else:
            out.append(c)
            i += 1
    return ''.join(out)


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
    bodies = []          # B73-9 — (파일, 주석 걷은 몸통). 값 맞대기는 이것만 본다.
    canon_ok = False
    for p in files:
        t = io.open(os.path.join(HERE, p), encoding='utf-8', errors='replace').read()
        if p == CANON:
            m = re.search(r'window\.archinodeWithTimeout\s*=\s*function\s*\(', t)
            if not m:
                bad.append('%s 에 정본(window.archinodeWithTimeout)이 없다' % CANON)
            else:
                # ★★ B74-7(청동 74차): **정본에만 `no_comments()` 를 안 썼다.**
                #   사본 쪽은 B73-9 에서 주석을 걷게 했는데 정본 갈래가 빠져,
                #   정본 몸통을 `return promise;` 로 비우고 그 옆 주석에 뼈대
                #   낱말 다섯 개를 적어 두면 **주석에서 다 잡혀 통과**했다.
                #   정본은 가장 지켜야 할 파일이다.
                b = no_comments(body_of(t, m.end()))
                miss = [n for n, r in BONES if not r.search(b)]
                if miss:
                    bad.append('정본에 뼈대가 빠졌다 — %s' % ', '.join(miss))
                else:
                    canon_ok = True
            continue
        for m in DEF.finditer(t):
            copies.append(p)
            # `const x = (a,b) => {` 꼴도 몸통을 중괄호로 자른다. 화살표 한 줄짜리
            # (`=> Promise.race(...)`)는 중괄호가 없으므로 문장 끝까지 본다.
            b = body_of(t, m.end())
            if not b:
                e = t.find(';', m.end())
                b = t[m.end():e if e > 0 else m.end() + 400]
            b = no_comments(b)          # B73-9 — 주석 안의 낱말로 뼈대를 채우지 못하게
            bodies.append((p, b))
            miss = [n for n, r in BONES if not r.search(b)]
            if miss:
                bad.append('%s 의 사본에 뼈대가 빠졌다 — %s (정본과 다른 일을 한다)'
                           % (p, ', '.join(miss)))

    # ★★ B72-12(청동 72차) — **뼈대만 보고 값은 맞대어 보지 않았다.** 「기본 제한
    #   시간」 정규식은 `ms = ms ||` 가 **있으면** 통과였다. 그래서 정본의 15000 을
    #   고치면 사본 8개는 옛 값에 남고 검사기는 「모두 정본과 같은 뼈대다」를 계속
    #   찍는다 — 이 저장소가 거듭 밟은 「사본이 갈린다」의 다음 판이 될 자리다.
    wd = io.open(os.path.join(HERE, CANON), encoding='utf-8').read()
    cm = re.search(r'ARCHINODE_SAVE_TIMEOUT_MS\s*=\s*(\d+)', wd)
    canon_ms = int(cm.group(1)) if cm else None
    if canon_ms is None:
        bad.append('정본에 ARCHINODE_SAVE_TIMEOUT_MS 값이 없다')
    else:
        # ★★ B73-9: ㄱ) **사본의 몸통만** 본다(파일 원문이 아니다 — 주석에 적은
        #   옛 값이 거짓failure 를 냈다). ㄴ) `ms = ms || N` 뿐 아니라
        #   **`ms || N`** 꼴도 본다. 뼈대 정규식은 두 꼴을 모두 받는데 값 맞대기만
        #   앞 꼴을 봤으므로, 사본을 `var limit = ms || 10000;` 로 다시 쓰면
        #   **뼈대는 통과하고 값 맞대기는 피했다** — B72-12 가 막겠다던 바로 그
        #   갈림이 검사기 안에 남아 있었다.
        MS_DEFAULT = re.compile(r'ms\s*=\s*ms\s*\|\|\s*(\d+)'
                                r'|\bms\s*\|\|\s*(\d+)')
        for q, b in bodies:
            for mm in MS_DEFAULT.finditer(b):
                v = mm.group(1) or mm.group(2)
                if int(v) != canon_ms:
                    bad.append('%s 의 사본 기본값이 %s — 정본은 %d (갈렸다)'
                               % (q, v, canon_ms))

    print('정본 %s(기본 %s) · 사본 %d개'
          % ('있음' if canon_ok else '◀ 없음', canon_ms, len(copies)))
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
