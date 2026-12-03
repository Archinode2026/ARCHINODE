#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""조용한 저장 실패를 막는다 (A-770 · 청동 68의 B68-5)

무엇을 보는가 — **`await` 가 붙은 Firestore 쓰기**(`.set(` `.update(` `.add(`
`.delete(`)가 전부 ㄱ) 같은 함수 안의 `try` 에 싸여 있고, ㄴ) 그 `catch` 가
**사람에게 말하는가**.

왜 두 가지인가: 빈 `catch {}` 는 울타리가 없는 것과 **똑같이 조용하다.**
규칙이 거부해도 사장님은 「저장」을 누른 뒤 아무것도 보지 못한다.

왜 「같은 함수 안」인가: 바깥 함수의 `try` 는 안쪽 `async` 함수가 돌려준
약속의 거부를 **잡지 못한다.** 그래서 중괄호를 거슬러 오를 때 함수 경계를
만나면 거기서 멈춘다 — 그러지 않으면 거짓통과가 된다.

☆ A-756 의 교훈: 중괄호로 글을 쪼개는 일은 **주석과 문자열 안의 중괄호에
  derail 된다.** 그래서 먼저 주석·문자열을 같은 길이의 공백으로 가리고,
  가린 글에서 세고, 보고할 때만 원본 자리를 쓴다.
☆ A-764 의 교훈: 「전수」는 무엇을 셌는지 말해야 한다. 여기서 센 것은
  **`await` 가 앞에 붙은 쓰기 호출**이다. `.then()` 으로 쓰는 자리나
  기다리지 않는(fire-and-forget) 쓰기는 이 검사가 세지 않는다 — 아래
  `BASELINE_NOT_COUNTED` 로 따로 못박아, 새 쓰기가 **처음부터 그늘로** 들어오면
  운다. (B70-6: 처음에는 머리글이 `NOT_COUNTED` 를 약속했는데 그 이름이
  **저장소에 없었다** — 출력 한 줄뿐이고 깔축이 없었다.)
"""
import io, os, re, sys

BASELINE = 0          # 울타리·입 없는 쓰기. 늘면 **그리고 줄면** 운다.
# ★★ B69(청동 69차 뒤) — **센 것의 수에도 깔축을 건다.**
#   A-772 가 다섯 자리를 `await (window.archinodeWithTimeout || function (p) { return p; })(…)`
#   로 감쌌다. 그 되돌림 안의 **중괄호** 때문에 「await 가 앞에 붙었나」를 보는
#   `[^;{}]` 가 끊겨, 쓰기 4곳이 **조용히 「세지 않은 쓰기」로 넘어갔다**(38 → 34).
#   BASELINE 은 **나쁜 것의 수**만 보므로 0 을 그대로 유지하며 통과했다 — 즉
#   검사기가 보는 범위가 줄었는데 아무도 울지 않았다. 범위 자체를 못박는다.
#   ☆ 이것이 A-764 의 교훈(「전수는 무엇을 셌는지 말해야 한다」)의 다음 걸음이다:
#     말하는 것만으로는 모자라고, **그 수가 변하면 울어야** 한다.
# ★ A-807(2026-12-02): 41 → 42. 브랜드 로고 업로드가 `brands/{uid}` 에
#   `logoUrl` 한 칸을 쓰는 **정당한 새 쓰기** 하나다. 시간 제한·신원 두 번
#   확인·finally 되돌리기·실패 시 파일 치우기를 전부 갖췄다.
BASELINE_COUNTED = 44   # await 가 붙은 Firestore 쓰기 (A-824 에서 둘 늘었다)
BASELINE_NOT_COUNTED = 34   # 기다리지 않는 쓰기(.then 꼴 등) — B70-6
BASELINE_PAGES = 15     # 그런 쓰기가 있는 파일
BASELINE_WATCHDOG = 3   # archinodeSaveFailed 를 catch 에서 부르는 **쪽**(자리가 아니라 파일)
SKIP_DIR = ('.git', 'node_modules', 'photos')
SKIP_PATH = ('assets/vendor/',)
# tools/ 는 node 가 직접 돌려서 잡히지 않은 거부를 **크게** 찍고 0 아닌 값으로 죽는다.
SKIP_PREFIX = ('tools/',)
# ★ 처음에는 「말하는 방식」을 열거했다 — showToast·archinodeSaveFailed 만.
# 그러자 **멀쩡한 28곳이 울었다**: 쪽마다 제 방식으로 말한다(showMsg,
# errorMsg.textContent, err.innerHTML, msg.style.display…). 열거하는 쪽은
# 쪽이 늘 때마다 썩는다. 그래서 **뒤집었다** — 「침묵」을 정의한다.
# 아래 것들만 남은 catch 는 사람에게 아무 말도 하지 않는다. 그 밖에 뭐라도
# 남으면 말한다고 본다(거짓failure 쪽으로 기울이지 않는다 — 전역
# unhandledrejection 그물이 뒤를 받친다).
MUTE = (
    re.compile(r'\bconsole\s*\.\s*\w+\s*\([^()]*(\([^()]*\)[^()]*)*\)\s*;?'),
    re.compile(r'\breturn\b[^;}]*;?'),                       # 그냥 빠져나간다
    re.compile(r'\b[\w$.\[\]]*\bdisabled\s*=\s*[^;}]+;?'),   # 단추만 되살린다
    re.compile(r'\b[\w$.\[\]]*\b(classList\s*\.\s*remove)\s*\([^()]*\)\s*;?'),
    re.compile(r'[\s;]+'),
)
WRITE = re.compile(r'\.(update|set|add|delete)\s*\(')


def mask(t):
    """주석·문자열을 같은 길이의 공백으로 가린다. 길이와 자리는 그대로."""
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
        elif c in '"\'`':
            q, j = c, i + 1
            while j < n:
                if t[j] == '\\':
                    j += 2
                    continue
                if t[j] == q:
                    j += 1
                    break
                if t[j] == '\n' and q != '`':
                    break
                j += 1
            for k in range(i, min(j, n)):
                if t[k] != '\n':
                    out[k] = ' '
            i = min(j, n)
        else:
            i += 1
    return ''.join(out)


# ★ B69-9(청동 69차): 처음에는 `=>` 와 `function` 두 꼴만 봤다. 그래서
#   **ES6 메서드 축약**(`async inner(){`, 클래스 메서드, `get inner(){`)과
#   **기본값 인자**(`function f(a = g()){` — `[^()]*` 가 안쪽 괄호에서 끊긴다)를
#   함수 경계로 보지 못했다. 이 검사기의 핵심 보증이 「**같은 함수 안**의 try 를
#   찾는다」인데 그 문법에서는 성립하지 않았다(청동이 실측으로 거짓통과를 만들었다).
#   지금 저장소에 그 꼴은 0곳이라 BASELINE=0 은 정직했지만, 잠복은 메운다.
#   ☆ 괄호는 깊이로 넘는다 — 정규식으로 중첩 괄호를 읽으려 하지 않는다.
FN_END = (re.compile(r'=>\s*$'),
          re.compile(r'\bfunction\b'),                      # function … ( … ) {
          re.compile(r'(?:^|[;{}\s,])(?:async\s+|get\s+|set\s+|\*\s*)?'
                     r'[A-Za-z_$][\w$]*\s*\((?:[^()]|\([^()]*\))*\)\s*$'))


def _looks_like_fn_head(head):
    """블록을 여는 `{` 앞의 글이 **함수 머리**인가."""
    h = head.rstrip()
    if FN_END[0].search(h):
        return True
    # `) {` 꼴이면 그 괄호를 깊이로 거슬러 올라 그 앞의 이름을 본다
    if not h.endswith(')'):
        return False
    d = 0
    i = len(h)
    while i > 0:
        i -= 1
        if h[i] == ')':
            d += 1
        elif h[i] == '(':
            d -= 1
            if d == 0:
                break
    before = h[:i].rstrip()
    if re.search(r'\bfunction$', before):
        return True
    # 제어문은 함수가 아니다
    # ★ B70-9(청동 70차): `for await (const x of it) {` 은 `before` 가
    #   **`for await` 로 끝나** 아래 꼴에 안 걸렸고, 메서드 축약 규칙이 `await` 를
    #   이름으로 읽어 **함수 머리**로 판정했다. 그러면 `enclosing_try` 가 거기서
    #   멈춰 바깥의 멀쩡한 `try` 를 못 찾고 **거짓failure** 를 낸다. 0곳이라 잠복이었다.
    if re.search(r'\b(for\s+await|if|for|while|switch|catch|with)$', before):
        return False
    # ★ 계산된 이름 메서드(`[Symbol.iterator]() {`)는 `]` 로 끝나 어느 꼴에도 안 걸려
    #   「함수 아님」이 됐다 — 이쪽은 **거짓통과** 방향이다. 역시 0곳이지만 막아 둔다.
    if before.endswith(']'):
        return True
    # 메서드 축약: 이름(앞에 async/get/set/* 가 올 수 있다)
    return bool(re.search(r'(?:^|[;{}\s,:])(?:async\s+|get\s+|set\s+|\*\s*)?'
                          r'[A-Za-z_$][\w$]*$', before))


def enclosing_try(m, pos):
    """pos 를 감싸는 블록을 거슬러 올라, **같은 함수 안**의 try 를 찾는다.
    돌려주는 것: (찾았나, try 블록이 끝나는 자리) — catch 몸통을 읽기 위해."""
    depth = 0
    i = pos
    while i > 0:
        i -= 1
        c = m[i]
        if c == '}':
            depth += 1
        elif c == '{':
            if depth:
                depth -= 1
                continue
            head = m[max(0, i - 200):i]
            if re.search(r'\btry\s*$', head):
                return True, i
            if _looks_like_fn_head(head):
                return False, -1          # 함수 경계 — 더 오를 수 없다
    return False, -1


def block_end(m, open_brace):
    d = 0
    for j in range(open_brace, len(m)):
        if m[j] == '{':
            d += 1
        elif m[j] == '}':
            d -= 1
            if d == 0:
                return j
    return -1


def catch_body(m, orig, try_open):
    """try 블록 뒤의 catch 몸통을 원본에서 돌려준다."""
    e = block_end(m, try_open)
    if e < 0:
        return None
    tail = m[e + 1:e + 120]
    cm = re.match(r'\s*catch\s*(\([^)]*\))?\s*\{', tail)
    if not cm:
        return ''          # catch 가 없다(finally 만 등) — 말하는 입이 없다
    co = e + 1 + cm.end() - 1
    ce = block_end(m, co)
    return orig[co + 1:ce] if ce > 0 else ''


def is_mute(body):
    """이 catch 몸통이 사람에게 아무 말도 하지 않는가."""
    b = mask(body)
    prev = None
    while prev != b:                 # 지울 것이 더 없을 때까지
        prev = b
        for r in MUTE:
            b = r.sub(' ', b)
    return b.strip() == ''


def statement_before(m, pos):
    """pos 의 쓰기 호출이 속한 **문장**을 거슬러 올라 가져온다.

    ★★ B70-5(청동 70차) — 처음에는 **글자 거리**로 봤다:
         a = max(0, w.start() - 170); ctx = m[a:w.start()]
         re.search(r'\bawait\b[^;{}]{0,200}$', ctx)
      그래서 ㄱ) `await` 와 호출 사이에 **중괄호**가 들어오면 끊기고(A-772 가
      바로 그것에 걸려 38 → 34 가 됐다) ㄴ) 거리가 170자를 넘으면 빠졌다.
      `mask()` 는 주석·문자열을 **같은 길이의 공백**으로 바꾸므로 길이가 그대로
      남는다 — 즉 **주석 한 줄을 끼우거나 체인을 한 줄 더 쪼개는 것만으로** 쓰기가
      눈에서 사라졌다. 행동을 하나도 안 바꾸는 손질이 검사 범위를 줄인다.
      ☆ 그래서 거리를 버리고 **괄호 깊이**로 문장 경계를 찾는다. 거꾸로 걸으며
        닫는 괄호에서 깊이를 올리고 여는 괄호에서 내린다. 깊이 0 에서 만난
        `;` `{` `}` 가 문장의 시작이다 — 괄호 안의 중괄호(인라인 함수·객체)는
        깊이>0 이므로 멈추지 않는다.
    """
    d = 0
    i = pos
    while i > 0:
        i -= 1
        c = m[i]
        if c in ')]':
            d += 1
        elif c in '([':
            if d:
                d -= 1
            # ★ 깊이 0 에서 만난 여는 괄호는 **우리를 감싸는 호출**의 것이다.
            #   `await window.archinodeWithTimeout( db.collection(..).update(` 처럼
            #   `await` 가 그 **밖**에 있으므로 멈추면 안 된다 — 처음에 멈추게
            #   했다가 센 것이 38 → 16 으로 떨어져 깔축이 잡아 줬다. 넘어간다.
        elif c == '}':
            # ★ B71-5(청동 71차): 전에는 `}` 가 **언제나** 깊이를 올렸다. 그래서
            #   거꾸로 걸으며 앞선 블록(`try { … } catch(e){}`)을 통째로 지나
            #   **그 안의 `await` 를 주워** 왔다. 깊이 0 에서 만난 `}` 는 우리
            #   문장보다 **앞에서 끝난 블록**이므로 거기서 멈춘다.
            if d == 0:
                break
            d += 1
        elif c == '{':
            if d:
                d -= 1
            else:
                break
        elif d == 0 and c == ';':
            break
            # ★★ 처음에는 `,` `?` `:` 도 여기서 멈추게 했다 — 청동 71차가
            #   `ok ? await x() : db…set(z)` 와 `await a(), db…set(e);` 를
            #   과잉계수로 짚었기 때문이다. 그런데 **진짜 기다리는 쓰기 8곳이
            #   빠졌다**(index·magazine·trend-report·digital-products 의 구독
            #   쓰기): 거기서는 삼항이 `await archinodeWithTimeout(…)` 의 **인자**이고,
            #   `(cond)` 가 닫혔다 열려 깊이가 0 으로 돌아온 **뒤에** `?` 가 온다.
            #   즉 「깊이 0」이 「문장 최상위」를 뜻하지 않는다. 그래서 거두었다.
            #   ☆ 남는 과잉계수(`,` `?` `:` · ASI)는 **해롭지 않은 방향**이다 —
            #     ★★ B72-4(청동 72차): 처음에 여기 「**거짓통과는 만들 수 없다**」고
            #     적었는데 **틀렸다.** 깊이 0 에서 만난 **여는 괄호는 넘어가므로**,
            #     감싸는 호출의 `(` 를 지나기 **전에** 그 호출의 **다른 인자**에 있는
            #     `}` 를 깊이 0 에서 만나 거기서 멈춘다. 실측:
            #       `await wt(merge({a:1}, db…doc(i).set(v)))` → **기다리지 않는 쓰기**
            #       `await wt(run(() => { x(); }, db…doc(i).update(v)))` → 같음
            #     그러면 울타리·입 검사를 **아예 안 받는다.** 지금 그 꼴은 0곳이지만
            #     (세지 않은 쓰기 34곳 전수 확인) 구조로 열려 있다.
            #     ☆ 파서 없이 닫을 수 없으므로 **깔축의 안내를 바꿨다** —
            #       `not_counted` 가 늘면 「기준을 올려라」가 아니라
            #       「왜 그늘에 들어갔는지 먼저 보라」고 한다.
    return m[i:pos]


def main():
    files = []
    for root, ds, fs in os.walk('.'):
        ds[:] = [d for d in ds if d not in SKIP_DIR]
        for f in fs:
            if not f.endswith(('.html', '.js')):
                continue
            p = os.path.join(root, f).replace('\\', '/')
            if p.startswith('./'):
                p = p[2:]
            if any(s in p for s in SKIP_PATH):
                continue
            if any(p.startswith(s) for s in SKIP_PREFIX):
                continue
            files.append(p)
    files.sort()

    counted = 0
    not_counted = 0
    bad = []
    pages_that_write = set()
    needs_watchdog = set()
    mail_quiet = 0
    progress_quiet = 0

    for p in files:
        orig = io.open(p, encoding='utf-8', errors='replace').read()
        m = mask(orig)
        for w in WRITE.finditer(m):
            stmt = statement_before(m, w.start())
            chain = stmt + m[w.start():w.start() + 40]
            if not re.search(r'\.\s*collection\s*\(|\.\s*doc\s*\(', chain):
                continue
            if not re.search(r'\bawait\b', stmt):
                not_counted += 1
                continue
            counted += 1
            pages_that_write.add(p)
            ok, topen = enclosing_try(m, w.start())
            ln = orig[:w.start()].count('\n') + 1
            if not ok:
                bad.append((p, ln, w.group(1), '울타리 없음'))
                continue
            body = catch_body(m, orig, topen)
            if body is None:
                bad.append((p, ln, w.group(1), 'try 가 안 닫힌다'))
            elif is_mute(body):
                # ★ `chain` 은 **가린 글**이라 문자열이 공백이다 — 이름은 보이지
                #   않는다(처음엔 여기서 찾다가 「mail 면제 0곳」이 나왔다).
                #   가리기는 중괄호를 세는 데만 쓰고, **이름은 원본에서** 읽는다.
                raw = orig[max(0, w.start() - 170):w.start() + 40]
                if re.search(r"""\.\s*collection\s*\(\s*['"]mail['"]\s*\)""", raw):
                    # ★ 면제 — `mail` 컬렉션은 **일부러** 조용하다. 본 저장(신청·구독)은
                    #   이미 끝났고, 알림 메일이 실패했다고 손님에게 「제출 실패」라고
                    #   말하면 **거짓말**이 된다. 다만 콘솔에는 적어야 한다.
                    #   ※ 남는 위험: 이러면 어드민 알림이 조용히 안 갈 수 있다.
                    #     그것은 「저장이 조용히 실패한다」와 다른 문제이고,
                    #     admin/bim-requests.html 의 주석이 같은 모양을 이미 적어 뒀다.
                    mail_quiet += 1
                    if 'console' not in mask(body):
                        bad.append((p, ln, w.group(1), 'mail 실패를 콘솔에도 안 적는다'))
                    continue
                if re.search(r"""\.\s*collection\s*\(\s*['"]signup-progress['"]\s*\)""", raw):
                    # ★ 면제 — `signup-progress` 는 **우리 편의를 위한 표시**다(A-824).
                    #   끊긴 입점 신청을 어드민이 볼 수 있게 남기는 것이고, 신청자가
                    #   받는 것은 아무것도 없다. 이 쓰기가 실패했다고 신청자에게
                    #   「제출 실패」라고 말하면 **거짓말**이고, 겁만 준다 — 본 신청은
                    #   아직 진행 중이거나 이미 끝났다.
                    #   ※ 남는 위험: 표시가 안 남으면 **끊긴 신청을 또 못 보게** 된다.
                    #     그건 이 변경 전과 **같은 상태**이므로 후퇴가 아니다. 그래서
                    #     이 쓰기 때문에 신청을 막지 않는 쪽을 골랐다(A-791 의 반대쪽
                    #     판단 — 할 수 있는 일만 약속한다).
                    #   그래도 콘솔에는 적어야 한다.
                    progress_quiet += 1
                    if 'console' not in mask(body):
                        bad.append((p, ln, w.group(1),
                                    'signup-progress 실패를 콘솔에도 안 적는다'))
                    continue
                why = '빈 catch' if not body.strip() else 'catch 가 입을 다문다'
                bad.append((p, ln, w.group(1), why))
            elif 'archinodeSaveFailed' in body:
                needs_watchdog.add(p)

    # ★ `archinodeSaveFailed` 를 **부르는** 쪽은 파수꾼을 읽어야 한다. 「쓰면
    #   무조건 읽어라」로 두었더니 멀쩡한 공개 쪽 8곳이 울었다 — 그 쪽들은 제
    #   방식으로 이미 말한다. 없는 함수를 부르는 것만 잘못이다.
    nowatch = []
    for p in sorted(needs_watchdog):
        t = io.open(p, encoding='utf-8', errors='replace').read()
        if p.endswith('.js'):
            continue              # js 는 제 쪽이 읽어 주는지 여기서 알 수 없다
        if 'loading-watchdog.js' not in t:
            nowatch.append(p)

    # ★ 쪽이 파수꾼을 **읽는지**만 보면 모자란다 — 그 함수를 **세우는 파일**을
    #   읽는지도 봐야 한다. 부르는 자리는 모두
    #   `if (window.archinodeX) window.archinodeX(...)` 꼴이라, 이름이 바뀌거나
    #   세우는 파일을 안 읽으면 **조용한 빈 동작**이 된다(깨뜨리기로 확인:
    #   `archinodeSaveFailed` 를 `...XX` 로 바꿨더니 검사기가 울지 않았다).
    #   ★ 처음엔 「전부 loading-watchdog.js 에 있다」고 가정했다가
    #     `window.archinodeLang`(lang.js 가 세운다)에서 거짓failure 가 났다.
    #     세우는 자리는 **저장소 전체에서** 찾는다.
    # ★★ B71 대비(청동 71차가 의심한 자리) — **되돌림은 「세우는 자리」가 아니다.**
    #   A-778 이 세 쪽 머리에 `window.X = window.X || function(){…}` 네 줄을
    #   넣었다(파수꾼을 못 받아도 조용해지지 않게). 그런데 그것을 정의로 세면
    #   그 쪽이 **자기 자신을 세우는 파일**이 되어, 아래 「부르는데 세우는 파일을
    #   읽지 않는다」가 **영영 안 운다** — A-770 이 세운 보증이 무력해진다.
    #   (실측: 지금은 `archinodeLoadingFailed` 가 되돌림에 없어서 **우연히**
    #    울었다. 우연에 기대면 안 된다.)
    #   ☆ 그래서 `X = X || …` 꼴은 건너뛴다. 되돌림은 진짜가 없을 때를 위한
    #     것이고, 진짜가 어디 있는지는 여전히 물어야 한다.
    DEF = re.compile(r'window\.(archinode\w+)\s*=\s*(?!=)')
    FALLBACK = re.compile(r'window\.(archinode\w+)\s*=\s*window\.\1\s*\|\|')
    defined_in = {}
    for q in files:
        t = io.open(q, encoding='utf-8', errors='replace').read()
        fb = set(m2.group(1) for m2 in FALLBACK.finditer(t))
        for mm in DEF.finditer(t):
            if mm.group(1) in fb and FALLBACK.match(t, mm.start()):
                continue                 # 되돌림 — 세우는 자리가 아니다
            defined_in.setdefault(mm.group(1), set()).add(q)

    called = {}
    for q in files:
        t = io.open(q, encoding='utf-8', errors='replace').read()
        for mm in re.finditer(r'window\.(archinode\w+)\s*\(', t):
            called.setdefault(mm.group(1), set()).add(q)

    for name in sorted(called):
        homes = defined_in.get(name)
        if not homes:
            bad.append(('(저장소)', 0, name, '부르는 데가 있는데 세우는 데가 없다'))
            continue
        for caller in sorted(called[name]):
            if caller in homes:
                continue                      # 제 파일에서 세운다
            if not caller.endswith('.html'):
                continue                      # .js 는 어느 쪽이 읽는지 여기서 모른다
            page = io.open(caller, encoding='utf-8', errors='replace').read()
            srcs = re.findall(r'src="([^"?]+)', page)
            base = os.path.dirname(caller)
            got = set()
            for sr in srcs:
                got.add(os.path.normpath(os.path.join(base, sr)).replace('\\', '/'))
            if not (homes & got):
                bad.append((caller, 0, name,
                            '부르는데 세우는 파일(%s)을 읽지 않는다' % ', '.join(sorted(homes))))

    # 마지막 그물 자체가 있는지 — 떼어도 위 검사들은 모두 조용했다(깨뜨리기로 확인).
    wd = io.open('loading-watchdog.js', encoding='utf-8').read()
    if not re.search(r"""addEventListener\s*\(\s*['"]unhandledrejection['"]""", wd):
        bad.append(('loading-watchdog.js', 0, 'unhandledrejection',
                    '마지막 그물이 없다 — 잡히지 않은 거부가 다시 조용해진다'))

    print('기다리는 쓰기 %d곳(세지 않은 쓰기 %d곳) · 쓰는 쪽 %d · 파수꾼 부르는 쪽 %d · '
          'mail 면제 %d곳 · 진행표시 면제 %d곳 · 파수꾼 함수 %d개'
          % (counted, not_counted, len(pages_that_write), len(needs_watchdog),
             mail_quiet, progress_quiet, len(called)))
    for p, ln, k, why in bad:
        print('  ◀ %s:%d  .%s(  — %s' % (p, ln, k, why))
    for p in nowatch:
        print('  ◀ %s — archinodeSaveFailed 를 부르는데 loading-watchdog.js 를 읽지 않는다' % p)

    # 제 발 저리기: 셀 것이 아예 없으면 검사기가 고장난 것이다
    if not called:
        print('◀ 자체검사: window.archinode* 를 부르는 자리가 하나도 없다 — 검사기 고장')
        return 1
    # ★★ B70-6(청동 70차) — **셋 중 하나를 빼놓았다.** `counted` 만 못박혀 있으면
    #   「세던 것이 세지 않는 쪽으로 넘어가는」 방향(A-772 가 낸 38→34)은 잡지만,
    #   **반대 방향(새 쓰기가 처음부터 세지 않는 쪽으로 들어오는 것)은 조용하다.**
    for got, want, what in ((counted, BASELINE_COUNTED, 'await 가 붙은 쓰기'),
                            (not_counted, BASELINE_NOT_COUNTED, '기다리지 않는 쓰기'),
                            (len(pages_that_write), BASELINE_PAGES, '쓰는 파일'),
                            (len(needs_watchdog), BASELINE_WATCHDOG, '파수꾼 부르는 쪽')):
        if got != want:
            print('◀ 자체검사: %s 가 %d — 기준은 %d.' % (what, got, want))
            if what == '기다리지 않는 쓰기':
                print('   ★ 이 수가 **늘었다면 기준을 올리기 전에** 그 쓰기가 '
                      '정말 기다리지 않는지 보라. B72-4: 감싸는 호출의 다른 '
                      '인자에 중괄호가 있으면(`await wt(f({…}), db…set(v))`) '
                      '기다리는 쓰기가 **그늘로 빠진다** — 그때 기준만 올리면 '
                      '그 쓰기는 영구히 검사 밖이다.')
            else:
                print('   늘었으면 기준을 올리고, 줄었으면 **왜 검사기 눈에서 '
                      '빠졌는지** 먼저 보라.')
            return 1
    n = len(bad) + len(nowatch)
    if n != BASELINE:
        print('◀ 조용한 쓰기 %d곳 — 기준은 %d' % (n, BASELINE))
        return 1
    print('통과 — 조용히 실패하는 저장이 없다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
