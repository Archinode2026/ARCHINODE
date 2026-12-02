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
# ★ A-807(2026-12-02): 42 → 43 · try 28 → 29. 브랜드 로고 업로드 단추 하나가
#   늘었다. 그 자리는 `finally { restoreLogoBtn(); }` 로 규약을 지킨다(검사기가
#   발견 0 을 찍었다 — 깔축만 울었다).
BASELINE_LOCKS = 43      # `X.disabled = true` 자리 수
# ★ 청동 74차: **22 → 28.** 자[尺]를 「잠근 자리에서 600자」에서 **「잠근 자리를
#   품은 가장 안쪽 블록 안」**으로 바꿨다(위 설명). 글자 거리로 재던 동안 여덟
#   자리가 울타리 밖에 있었다 — 그중 여섯이 들어왔다(나머지 둘은 블록이 달랐다).
#   들어온 자리들을 하나씩 봐서 **실제 한 건**(admin/dashboard.html 의
#   importReviewSeed, B74-5)을 찾았고 나머지는 규약을 지키고 있었다.
BASELINE_TRY = 29        # 잠근 자리를 품은 블록 안에서 본 try 구문 수

LOCK = re.compile(r'\b([A-Za-z_$][\w$]*)\s*\.\s*disabled\s*=\s*true\b')
RETURN = re.compile(r'\breturn\b')
FN_HEAD = re.compile(r'\bfunction\b|=>')
SKIP_STR = '"\'`'


def _skip_string(t, i):
    """`t[i]` 가 따옴표일 때 그 문자열 **뒤** 자리. 짝이 없으면 i+1."""
    q, k, n = t[i], i + 1, len(t)
    while k < n:
        if t[k] == '\\':
            k += 2
            continue
        if t[k] == q:
            break
        if t[k] == '\n' and q != '`':
            break
        k += 1
    return (k + 1) if (k < n and t[k] == q) else (i + 1)


def own_return(body):
    """`body` **자신의 층**에 `return` 이 있는가.

    ★★ B74-5 의 거짓양성(청동 74차): 날로 `\breturn\b` 를 찾으니 **중첩 함수
      안의 `return`** 까지 셌다. `list-your-brand.html` 의 큰 `try` 에는 주소를
      정규화하는 화살표 함수가 들어 있고 그 안에 `return` 이 셋 있는데, 그것들은
      **손잡이를 빠져나가지 못한다.** 그래서 「되돌리기가 catch 안에만 있다」를
      잘못 알렸다 — 그 자리는 규약을 지키고 있었다.
      A-780 의 「울어도 그 까닭을 본다」가 바로 이것이다. 중첩 함수의 몸통은
      통째로 건너뛰고 센다.
    """
    i, n = 0, len(body)
    while i < n:
        c = body[i]
        if c in SKIP_STR:
            i = _skip_string(body, i)
            continue
        m = FN_HEAD.match(body, i)
        if m:
            j = m.end()
            while j < n and body[j].isspace():
                j += 1
            if m.group(0) == '=>':
                if j < n and body[j] == '{':      # 중괄호 있는 화살표 몸통
                    e = block_end(body, j)
                    if e > 0:
                        i = e
                        continue
                i = m.end()                        # 한 줄 화살표 — `return` 이 없다
                continue
            b = body.find('{', m.end())            # function 의 몸통
            if b > 0 and ';' not in body[m.end():b]:
                e = block_end(body, b)
                if e > 0:
                    i = e
                    continue
            i = m.end()
            continue
        if body.startswith('return', i):
            after = body[i + 6:i + 7]
            before = body[i - 1:i] if i else ' '
            if not after.isalnum() and after not in '_$' \
                    and not before.isalnum() and before not in '_$.':
                return True
        i += 1
    return False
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
    ☆☆☆ B74-12(청동 74차): 주석을 **지우지 않고 공백으로 바꾼다** — 글자 수가
      그대로라 찾은 자리의 오프셋이 원문과 1:1 로 맞고, 줄 번호를 **파일 기준**
      으로 낼 수 있다. 전에는 지웠으므로 오프셋이 밀려, 날문자열 찾기로 번호를
      어림했다(간격이 조금만 달라도 번호가 아예 안 붙었다).
    """
    out, i, n = [], 0, len(t)
    while i < n:
        c = t[i]
        if c == '/' and i + 1 < n and t[i + 1] == '/':
            j = t.find('\n', i)
            j = n if j < 0 else j
            out.append(' ' * (j - i))          # B74-12 — 길이를 지킨다
            i = j
        elif c == '/' and i + 1 < n and t[i + 1] == '*':
            j = t.find('*/', i + 2)
            j = n if j < 0 else j + 2
            out.append(''.join('\n' if ch == '\n' else ' ' for ch in t[i:j]))
            i = j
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
    """`t[i]` 가 `{` 일 때 짝이 되는 `}` 의 **다음** 자리를 돌려준다.

    ★ B74-12(청동 74차): 중괄호를 **날로** 셌다. `no_comments()` 는 문자열을
      남기므로 `try { var s = '}'; … }` 처럼 **문자열 안의 중괄호**가 깊이를
      어긋내 구문이 엉뚱한 데서 끊겼고, 그 자리는 조용히 통과했다. 문자열은
      건너뛰며 센다.
    """
    if i >= len(t) or t[i] != '{':
        return -1
    d, j, n = 0, i, len(t)
    while j < n:
        c = t[j]
        if c in '"\'`':
            q, k = c, j + 1
            while k < n:
                if t[k] == '\\':
                    k += 2
                    continue
                if t[k] == q:
                    break
                if t[k] == '\n' and q != '`':
                    break
                k += 1
            j = (k + 1) if (k < n and t[k] == q) else (j + 1)
            continue
        if c == '{':
            d += 1
        elif c == '}':
            d -= 1
            if d == 0:
                return j + 1
        j += 1
    return -1


WS = re.compile(r'\s*')


def try_construct(code, at):
    """`try` 머리 자리 `at` 에서 구문 전체를 읽는다.

    돌려주는 것: (try 몸통, catch 몸통 또는 None, finally 몸통 또는 None,
    구문이 끝나는 자리) 또는 None.

    ★ B74-4·B74-5(청동 74차): 전에는 **`finally` 가 있는지만** 돌려줬다.
      그래서 ㄱ) `finally` 몸통에 되돌리기가 **없어도** 통과했고
      ㄴ) 되돌리기가 **`catch` 안에만** 있는 꼴(`return` 갈래는 똑같이 잠긴다)을
      아예 보지 못했다. 몸통을 돌려주고 **어디서 되돌리는지**를 본다.
    """
    i = code.find('{', at)
    if i < 0:
        return None
    end = block_end(code, i)
    if end < 0:
        return None
    body = code[i:end]
    cat = fin = None
    pos = end
    for _ in range(2):            # catch 와 finally 를 차례로
        m = WS.match(code, pos)
        pos2 = m.end()
        if code.startswith('catch', pos2) and cat is None:
            b = code.find('{', pos2)
            if b < 0:
                break
            e = block_end(code, b)
            if e < 0:
                break
            cat = code[b:e]
            pos = e
        elif code.startswith('finally', pos2):
            b = code.find('{', pos2)
            if b < 0:
                break
            e = block_end(code, b)
            if e < 0:
                break
            fin = code[b:e]
            pos = e
            break
        else:
            break
    return body, cat, fin, pos


def body_after(code, at):
    """`at` 뒤 첫 `{` 의 블록을 돌려준다(함수 정의의 몸통)."""
    i = code.find('{', at)
    if i < 0:
        return ''
    e = block_end(code, i)
    return code[i:e] if e > 0 else ''


def restores(code, text, var):
    """`text` 가 `var` 의 잠금을 **푸는가** — 직접이든, 부르는 함수를 통해서든.

    ★ B74-4: 이 저장소의 실제 꼴은 `finally { restoreCertBtn(); }` 처럼
      **호출 한 줄**이다. `btn.disabled = false` 라는 글자를 찾는 것만으로는
      그 자리를 본 적이 없게 된다 — 옛 자체 시험의 `AFTER` 가 저장소에 없는
      꼴이어서 「고친 뒤 모양에 조용하다」는 보증이 실제 코드와 무관했다.
      그래서 **부르는 함수의 정의를 찾아 그 몸통까지** 본다(한 겹).
    """
    direct = re.compile(re.escape(var) + r'\s*\.\s*disabled\s*=\s*false\b')
    if direct.search(text):
        return True
    for cm in re.finditer(r'\b([A-Za-z_$][\w$]*)\s*\(\s*\)', text):
        name = cm.group(1)
        dm = re.search(r'function\s+' + re.escape(name) + r'\s*\('
                       + r'|(?:const|let|var)\s+' + re.escape(name) + r'\s*=',
                       code)
        if dm and direct.search(body_after(code, dm.end())):
            return True
    return False


# ★★ B74-12 이은 것(청동 74차) — **글자 거리 울타리를 버렸다.**
#   전에는 「잠근 자리에서 600자 안의 try」·「구문 뒤 900자 안의 되돌리기」였다.
#   B74-12 를 고쳐 주석을 **공백으로** 남기자 거리가 늘어 **본 try 가 22 → 21**
#   로 줄었다(깔축이 잡아 줬다). 이 저장소의 주석은 함수보다 길 때가 많아서
#   「글자 거리」는 애초에 뜻이 없는 자[尺]였다 — 주석을 조금 더 적으면 눈이
#   좁아지는 검사기는 신뢰할 수 없다.
#   ☆ 그래서 **「잠근 자리를 품은 가장 안쪽 블록 안」**으로 바꾼다. 거의 언제나
#     그 손잡이 함수의 몸통이다. 자가 코드 구조를 따라가므로 주석 길이와
#     무관하고, 같은 변수 이름을 따라가는 정밀도는 그대로다.


def blocks_of(code):
    """`code` 의 모든 `{...}` 블록 범위 (시작, 끝) — 문자열은 건너뛴다."""
    out, stack, i, n = [], [], 0, len(code)
    while i < n:
        c = code[i]
        if c in '"\'`':
            q, k = c, i + 1
            while k < n:
                if code[k] == '\\':
                    k += 2
                    continue
                if code[k] == q:
                    break
                if code[k] == '\n' and q != '`':
                    break
                k += 1
            i = (k + 1) if (k < n and code[k] == q) else (i + 1)
            continue
        if c == '{':
            stack.append(i)
        elif c == '}' and stack:
            out.append((stack.pop(), i + 1))
        i += 1
    return out


def innermost_end(blocks, at):
    """`at` 를 품은 가장 안쪽 블록의 끝. 없으면 None."""
    best = None
    for s, e in blocks:
        if s < at < e and (best is None or s > best[0]):
            best = (s, e)
    return None if best is None else best[1]


def findings_in(code):
    """(발견 목록, 잠근 자리 수, 본 try 수). 발견은 (변수, 까닭, 오프셋)."""
    hits, locks, tries = [], 0, 0
    blocks = blocks_of(code)
    for m in LOCK.finditer(code):
        var = m.group(1)
        locks += 1
        stop = innermost_end(blocks, m.start())
        if stop is None:
            continue
        tm = re.compile(r'\btry\s*\{').search(code, m.end(), stop)
        if not tm:
            continue
        got = try_construct(code, tm.start())
        if not got:
            continue
        body, cat, fin, end = got
        tries += 1
        tail = code[end:stop]
        if fin is not None:
            # `finally` 가 있으면 **그 안에서 푸는지**를 본다(B74-4).
            if restores(code, fin, var):
                continue
            if restores(code, tail, var) or (cat and restores(code, cat, var)):
                hits.append((var, '`finally` 가 있는데 되돌리기가 그 안에 없다', m.start()))
            continue
        if not own_return(body):
            continue
        if restores(code, tail, var):
            hits.append((var, '되돌리기가 try/catch **밖**에 있다', m.start()))
        elif cat and restores(code, cat, var):
            # B74-5: `catch` 안에만 있으면 `return` 갈래는 똑같이 잠긴다.
            hits.append((var, '되돌리기가 `catch` **안에만** 있다', m.start()))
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
# ★ B74-4: 저장소의 **실제** 꼴 — `finally` 안은 호출 한 줄이고 되돌리기는
#   그 함수 안에 있다. 옛 자체 시험에는 이 꼴이 없어서, 검사기가 이 자리를
#   본 적이 없는데도 「고친 뒤 모양에 조용하다」가 통과했다.
AFTER_CALL = """
document.getElementById('addCertBtn').addEventListener('click', async () => {
    const btn = document.getElementById('addCertBtn');
    const restoreCertBtn = function () {
        btn.disabled = false;
        btn.innerHTML = btnHtml0;
    };
    btn.disabled = true;
    try {
        if (!ok) { pNote('...'); return; }
        await write();
    } catch (err) {
        console.error(err);
    } finally {
        restoreCertBtn();
    }
});
"""
# ★ B74-4: `finally` 는 있는데 그 안에서 풀지 않는다 — 단추는 영구히 잠긴다.
FINALLY_EMPTY = """
async function onClick() {
    btn.disabled = true;
    try {
        if (!ok) return;
        await write();
    } catch (e) {
    } finally {
        console.log('done');
    }
    btn.disabled = false;
}
"""
# ★ B74-5 의 거짓양성: `return` 이 **중첩 함수 안에만** 있으면 손잡이는
#   빠져나가지 못한다 — `catch` 안의 되돌리기로 충분하다. 울면 안 된다.
NESTED_RETURN = """
async function onClick() {
    submitBtn.disabled = true;
    try {
        const url = (function (t) {
            if (!t) return '';
            return 'https://' + t;
        })(raw);
        await write(url);
        hideForm();
    } catch (e) {
        submitBtn.disabled = false;
    }
}
"""
# ★ B74-5: 되돌리기가 `catch` 안에만 — `return` 갈래는 똑같이 잠긴다.
CATCH_ONLY = """
async function onClick() {
    btn.disabled = true;
    try {
        if (!ok) return;
        await write();
    } catch (e) {
        btn.disabled = false;
    }
}
"""
OTHER_BTN = """
async function onClick() {
    save.disabled = true;
    try { if (!ok) return; await write(); } catch (e) {}
    cancel.disabled = false;
}
"""


def self_test():
    out = []
    if not findings_in(no_comments(BEFORE))[0]:
        out.append('자체 시험: **고치기 전 모양(B73-2)을 못 잡는다** — 눈이 좁아졌다')
    if findings_in(no_comments(AFTER))[0]:
        out.append('자체 시험: `finally` 모양에 거짓으로 운다')
    if findings_in(no_comments(AFTER_CALL))[0]:
        out.append('자체 시험: **저장소의 실제 꼴**(`finally { restoreCertBtn(); }`)에 '
                   '거짓으로 운다 — 부르는 함수의 몸통까지 보지 못한다')
    if not findings_in(no_comments(FINALLY_EMPTY))[0]:
        out.append('자체 시험: **`finally` 가 있지만 그 안에서 풀지 않는 꼴**(B74-4)을 '
                   '못 잡는다 — `finally` 라는 낱말만 보고 있다')
    if not findings_in(no_comments(CATCH_ONLY))[0]:
        out.append('자체 시험: **되돌리기가 `catch` 안에만 있는 꼴**(B74-5)을 못 잡는다')
    if findings_in(no_comments(NESTED_RETURN))[0]:
        out.append('자체 시험: **중첩 함수 안의 `return`** 에 속아 거짓으로 운다 '
                   '— 그 `return` 은 손잡이를 빠져나가지 못한다')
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
            chunks = [(s.start(1), s.group(1)) for s in SCRIPT.finditer(raw)]
        else:
            chunks = [(0, raw)]
        for base, ch in chunks:
            code = no_comments(ch)
            hits, l, t = findings_in(code)
            locks += l
            tries += t
            for var, why, at in hits:
                if p in EXEMPT:
                    continue
                # B74-12: `no_comments()` 가 길이를 지키므로 오프셋이 원문과 맞는다.
                #   조각의 시작 자리를 더해 **파일 기준** 줄 번호를 낸다.
                ln = raw[:base + at].count('\n') + 1
                bad.append(
                    '%s%s — `%s` 를 잠근 뒤의 try 가 `return`·`throw` 로 빠져나갈 수 '
                    '있는데 %s. 그 길에서는 되돌리기에 닿지 못해 **단추가 영구히 '
                    '잠긴다**(B70-4·B73-2 의 모양). 되돌리기를 `finally` 안으로 '
                    '옮겨라' % (p, (':%d' % ln) if ln else '', var, why))

    for f in sorted(EXEMPT):
        print('     면제: %s — %s' % (f, EXEMPT[f]))
    print('잠근 자리 %d개 · 그 뒤의 try 구문 %d개를 봤다' % (locks, tries))
    # ★ B74-9(청동 74차): 머리글은 「늘어도 줄어도 본다」고 적었는데 코드는
    #   **한 방향만** 봤다 — A-779 의 「약속만 한 검사」 범주다.
    #   check-bottom-overlays.py:221 과 같이 `!=` 로 양쪽을 본다.
    if BASELINE_LOCKS is not None and locks != BASELINE_LOCKS:
        print('◀ 자체검사: 잠근 자리가 %d개 — 기준은 %d개. **줄었으면 검사기의 눈이 '
              '좁아진 것이 아닌지 먼저** 보고, **늘었으면 새 자리가 규약을 지키는지** '
              '본 뒤, 어느 쪽이든 기준을 그 수로 맞추고 까닭을 한 줄로 적어라'
              % (locks, BASELINE_LOCKS))
        return 1
    if BASELINE_TRY is not None and tries != BASELINE_TRY:
        print('◀ 자체검사: 본 try 구문이 %d개 — 기준은 %d개 (같은 규칙)'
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
