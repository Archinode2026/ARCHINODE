#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""「try 안에서 `return` 하는데 단추 되돌리기가 try/catch **밖**에 있다」

★★ 왜 그물이 필요한가 — **같은 자리에서 세 번 반복됐다.**
   ㄱ) B70-4(청동 70차): 인증서 추가의 세 `await` 에 시간 제한이 없어 `catch` 에
       닿지 못했다 → 단추가 「올리는 중...」으로 **영구히 잠겼다.**
   ㄴ) A-783: 그 try 안에 `return` 을 세 개 넣었다 → `return` 은 `catch` 를
       거치지 않으므로 try/catch **밖**의 `btn.disabled = false` 에 **또** 닿지
       못했다. 즉 ㄱ)을 고친 주석을 바로 위에 두고 같은 결함을 되살렸다.
   ㄷ) B73-2(청동 73차)가 그것을 잡았다.
   세 번이면 사람 눈으로 지킬 수 없다 — 모양이 **쉬우니** 그물로 지킨다.

★ 지키는 규약: 단추를 잠갔다면(`X.disabled = true`) 그 뒤의 `try` 가
  `return` 으로 빠져나갈 수 있는 한, 되돌리기는 **`finally` 안**에 있어야 한다.
  `finally` 는 `return`·`throw`·정상 종료 **어느 길로 나가도** 돈다.

☆ 어림짐작이 아니다 — 같은 변수 이름 `X` 를 따라간다(`X.disabled = true` →
  `try{… return …}` → 구문 **밖**의 `X.disabled = false`). 다른 단추를 되돌리는
  줄에는 울지 않는다.

☆☆ **스스로를 시험한다.** A-772 의 교훈: 「기준 0 이 통과하는 동안 검사기의 눈이
  좁아질 수 있다」. 그래서 매번 ㄱ) 고치기 **전** 모양을 넣어 **잡히는지**,
  ㄴ) `finally` 모양을 넣어 **안 잡히는지** 확인한다. 둘 중 하나라도 어긋나면
  실패한다 — 눈이 좁아지면 본 검사보다 자체 시험이 먼저 운다.
"""
import io
import os
import re
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIR = ('.git', 'node_modules', 'photos')
SKIP_PATH = ('assets/vendor/',)

# 두 쪽 깔축 — 늘어도 줄어도 본다(check-bottom-overlays.py 와 같은 규칙).
#   줄었으면 **검사기의 눈이 좁아진 것**이 아닌지 먼저 보라. 정당하게 줄었으면
#   기준을 그 수로 내리고 **왜 줄었는지 한 줄로 적어** 두라.
BASELINE_LOCKS = 42      # `X.disabled = true` 자리 수
BASELINE_TRY = 22        # 그 뒤 NEAR 안에서 본 try 구문 수

LOCK = re.compile(r'\b([A-Za-z_$][\w$]*)\s*\.\s*disabled\s*=\s*true\b')
RETURN = re.compile(r'\breturn\b')
SCRIPT = re.compile(r'<script\b[^>]*>(.*?)</script>', re.S | re.I)

# 까닭과 함께 면제 — 되돌릴 필요가 **없는** 자리만. 비워 두는 것이 정상이다.
EXEMPT = {}


def no_comments(t):
    """주석만 걷고 **문자열은 남긴다** — 한 번 훑기.

    ☆ B72-5·B73-7 의 교훈: 주석과 문자열은 서로를 가린다. 어느 쪽을 먼저
      걷느냐를 고르면 한쪽이 틀리므로 한 번에 훑는다. 짝 없는 따옴표를 만나면
      **그 하나만** 넘긴다(B73-7 — 줄 나머지를 버리면 눈이 좁아진다).
    ☆☆ 정규식 리터럴은 가리지 못한다. 여기서 찾는 꼴에는 따옴표가 없으므로
      손해가 없다.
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


def block_end(t, i):
    """`t[i]` 가 `{` 일 때 짝이 되는 `}` 의 **다음** 자리를 돌려준다."""
    if i >= len(t) or t[i] != '{':
        return -1
    d = 0
    for j in range(i, len(t)):
        if t[j] == '{':
            d += 1
        elif t[j] == '}':
            d -= 1
            if d == 0:
                return j + 1
    return -1


WS = re.compile(r'\s*')


def try_construct(code, at):
    """`try` 머리 자리 `at` 에서 구문 전체를 읽는다.

    돌려주는 것: (try 몸통, finally 있음?, 구문이 끝나는 자리) 또는 None.
    """
    i = code.find('{', at)
    if i < 0:
        return None
    end = block_end(code, i)
    if end < 0:
        return None
    body = code[i:end]
    has_finally = False
    pos = end
    for _ in range(2):            # catch 와 finally 를 차례로
        m = WS.match(code, pos)
        pos2 = m.end()
        if code.startswith('catch', pos2):
            b = code.find('{', pos2)
            if b < 0:
                break
            e = block_end(code, b)
            if e < 0:
                break
            pos = e
        elif code.startswith('finally', pos2):
            b = code.find('{', pos2)
            if b < 0:
                break
            e = block_end(code, b)
            if e < 0:
                break
            has_finally = True
            pos = e
            break
        else:
            break
    return body, has_finally, pos


# 잠근 자리에서 try 까지의 거리 · 구문 뒤로 되돌리기를 찾는 거리
NEAR = 600
TAIL = 900


def findings_in(code):
    """(발견 목록, 잠근 자리 수, 본 try 수)."""
    hits, locks, tries = [], 0, 0
    for m in LOCK.finditer(code):
        var = m.group(1)
        locks += 1
        tm = re.compile(r'\btry\s*\{').search(code, m.end(), m.end() + NEAR)
        if not tm:
            continue
        got = try_construct(code, tm.start())
        if not got:
            continue
        body, has_finally, end = got
        tries += 1
        if has_finally:
            continue
        if not RETURN.search(body):
            continue
        back = re.compile(re.escape(var) + r'\s*\.\s*disabled\s*=\s*false\b')
        tail = code[end:end + TAIL]
        bm = back.search(tail)
        if bm:
            hits.append((var, m.start(), end + bm.start()))
    return hits, locks, tries


# ── 자체 시험 ────────────────────────────────────────────────────────────────
BEFORE = """
document.getElementById('addCertBtn').addEventListener('click', async () => {
    const btn = document.getElementById('addCertBtn');
    btn.disabled = true;
    try {
        const id0 = bpIdentity(null);
        if (!id0.ok) { pNote('...'); return; }
        await write();
    } catch (err) {
        console.error(err);
    }
    btn.disabled = false;
    btn.innerHTML = 'Add Certification';
});
"""
AFTER = """
document.getElementById('addCertBtn').addEventListener('click', async () => {
    const btn = document.getElementById('addCertBtn');
    btn.disabled = true;
    try {
        const id0 = bpIdentity(null);
        if (!id0.ok) { pNote('...'); return; }
        await write();
    } catch (err) {
        console.error(err);
    } finally {
        btn.disabled = false;
    }
});
"""
OTHER_BTN = """
    save.disabled = true;
    try { if (!ok) return; await write(); } catch (e) {}
    cancel.disabled = false;
"""


def self_test():
    out = []
    if not findings_in(no_comments(BEFORE))[0]:
        out.append('자체 시험: **고치기 전 모양(B73-2)을 못 잡는다** — 눈이 좁아졌다')
    if findings_in(no_comments(AFTER))[0]:
        out.append('자체 시험: `finally` 모양에 거짓으로 운다')
    if findings_in(no_comments(OTHER_BTN))[0]:
        out.append('자체 시험: **다른 단추**를 되돌리는 줄에 거짓으로 운다')
    # 주석 안의 모양에 속지 않는다 — B70-5·A-775 의 모양
    if findings_in(no_comments('/*' + BEFORE + '*/'))[0]:
        out.append('자체 시험: 주석 안의 모양에 속는다(주석을 걷지 못한다)')
    return out


def main():
    bad = self_test()
    if bad:
        for b in bad:
            print('  ◀ ' + b)
        return 1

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

    locks = tries = 0
    for p in files:
        raw = io.open(os.path.join(HERE, p), encoding='utf-8',
                      errors='replace').read()
        if p.endswith('.html'):
            chunks = [s.group(1) for s in SCRIPT.finditer(raw)]
        else:
            chunks = [raw]
        for ch in chunks:
            code = no_comments(ch)
            hits, l, t = findings_in(code)
            locks += l
            tries += t
            for var, _, _ in hits:
                if p in EXEMPT:
                    continue
                ln = ch[:ch.find(var + '.disabled = true')].count('\n') + 1 \
                    if (var + '.disabled = true') in ch else 0
                bad.append(
                    '%s%s — `%s` 를 잠근 뒤의 try 가 `return` 으로 빠져나갈 수 '
                    '있는데 `%s.disabled = false` 가 try/catch **밖**에 있다. '
                    '`return` 은 `catch` 를 거치지 않으므로 그 줄에 닿지 못해 '
                    '**단추가 영구히 잠긴다**(B70-4·B73-2 의 모양). '
                    '되돌리기를 `finally` 로 옮겨라'
                    % (p, (':%d' % ln) if ln else '', var, var))

    for f in sorted(EXEMPT):
        print('     면제: %s — %s' % (f, EXEMPT[f]))
    print('잠근 자리 %d개 · 그 뒤의 try 구문 %d개를 봤다' % (locks, tries))
    if BASELINE_LOCKS is not None and locks < BASELINE_LOCKS:
        print('◀ 자체검사: 잠근 자리가 %d개 — 기준은 %d개 이상. **줄었으면 검사기의 '
              '눈이 좁아진 것이 아닌지 먼저** 보라. 정당하게 줄었으면 기준을 그 '
              '수로 내리고 까닭을 한 줄로 적어라' % (locks, BASELINE_LOCKS))
        return 1
    if BASELINE_TRY is not None and tries < BASELINE_TRY:
        print('◀ 자체검사: 본 try 구문이 %d개 — 기준은 %d개 이상 (같은 규칙)'
              % (tries, BASELINE_TRY))
        return 1
    if bad:
        for b in bad:
            print('  ◀ ' + b)
        return 1
    print('통과 — 잠근 단추의 되돌리기가 모두 어느 길로 나가도 돈다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
