#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""검사기의 눈을 가리는 글자를 막는다 (A-774, 2026-12-01)

무슨 일이 있었나: `brand-portal/dashboard.html` 의
    <input type="file" id="prodImage" accept="image/*">
안에 든 **`/*`** 가, 검사기들의 JS 주석 걷기(`/\\*.*?\\*/`)를 **열었다.** 그래서
다음 `*/` 까지 — 실측 **683~931줄, 248줄, 단추 11개** — 가 주석으로 읽혀
**통째로 사라졌다.** 그 범위에 있던 두 언어 짝 결함(거짓 울음이었지만)도,
진짜 결함이 있었다면 그것도, 아무 검사기에 보이지 않았다.

이 저장소의 **16개 검사기**가 같은 꼴로 HTML 에서 JS 주석을 걷는다. 하나하나
고치는 길도 있지만, 더 싼 울타리는 **애초에 그 글자를 못 쓰게** 하는 것이다 —
HTML 속성값 안의 `/*` 와 `*/` 는 검사기를 눈멀게 만드는 것 말고 쓸모가 없다.

보는 것: `<script>` 바깥의 HTML 속성값에 `/*` 또는 `*/` 가 있는가.
         그리고 `<style>` 바깥의 본문 글에 짝 없는 `/*` 가 있는가.

☆ 왜 검사기들을 고치지 않는가: 고쳐야 한다. 그런데 16곳을 한꺼번에 바꾸면
  어느 검사기가 **새로** 보게 된 글 때문에 우는지 가려내기 어렵다. 먼저 눈가림을
  막고(이 파일), 걷는 방식은 하나씩 옮긴다 — 그 빚을 대장에 적었다.
"""
import io, os, re, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIR = ('.git', 'node_modules', 'photos')
SKIP_PATH = ('assets/vendor/',)
# B72-5 — 이 아래로 내려가면 눈이 좁아진 것이다.
# ★ 세 가지 수를 비교해 두면 기준의 뜻이 분명하다:
#     9498 — A-782 전, 원본을 그대로 훑던 꼴(주석 안의 글까지 **문자열로 셌다**)
#     9097 — A-782 후, `//` 를 먼저 걷던 꼴(문자열 안의 `//` 에 속아 **401개를 잃었다**)
#     9115 — 지금, 한 번 훑기(주석을 건너뛰고 **진짜 문자열만**)
#   즉 9498 은 과대, 9097 은 과소였고 9115 가 정직한 수다.
# ★★ B73-7·B73-8(청동 73차) — **9115 → 8936.** 두 가지가 겹쳐 바뀌었다:
#     ㄱ) 짝 없는 따옴표에서 줄 나머지를 버리던 것을 고쳐 **45개를 되찾았다**
#         (같은 셈법으로 9115 → 9160).
#     ㄴ) 면제를 셈보다 앞으로 옮겨 면제 파일(test-digital-products.js)의
#         **224개를 더 이상 세지 않는다**(9160 → 8936).
#   즉 **되찾은 것은 +45, 빠진 것은 면제 하나뿐**이다. 이제 이 수는
#   「훑다 나온 것」이 아니라 **「검사기가 실제로 본 것」**의 수다.
BASELINE_JS_STRINGS = 8936

# 까닭과 함께 면제 — 정규식 리터럴 안의 백틱 때문에 스캐너가 **파일 끝까지** 삼킨다
# (백틱은 개행에서 끊기지 않으므로 손실이 그 줄이 아니라 그 뒤 전체다).
# ★ B74-14(청동 74차): 이 주석이 「**두 파일 모두**」·「**16개** 검사기」라고 적고
#   있었는데 면제는 **한 항목**이고 검사는 **96개**다. **수를 적어 둔 주석은 묵는다**
#   — 셀 수 있는 것은 코드가 찍게 두고(아래 출력), 주석은 **까닭**만 적는다.
# 면제한 파일은 **시험 파일**이고 어느 검사기도 읽지 않으므로 눈가림이 되지 않는다.
# 스캐너가 정규식을 가릴 수 있게 되면 지울 면제다.
# ☆ B74-13(청동 74차)의 맞바꿈을 적어 둔다: 위 `i += 1` 되살림은 짝 없는 따옴표
#   뒤에 **유령 문자열**을 만든다(전수 33곳). 그래서 이 수는 「본 것」이 아니라
#   「짝지은 것」이고, 유령 구간에 `/*` 가 들어오는 줄에서는 **거짓failure** 가 날
#   수 있다 — 고치기 전에는 줄 나머지를 버려 유령이 아예 안 생겼다(거짓음성).
#   **되돌리지 않는다**: 거짓양성은 사람이 보고 넘길 수 있지만 거짓음성은
#   보이지 않는다. 정규식을 제대로 가리려면 나눗셈과 구별해야 하고, 그것은
#   A-782 에서 어림짐작으로 시도해 **진짜 문자열 27개를 잃었던** 길이다.
STR_EXEMPT = {
    'tools/test-digital-products.js':
        '정규식 리터럴 안의 백틱(`!/terms\\.html` … `/.test(SRC)`) — '
        '시험 파일이고 어느 검사기도 읽지 않는다',
}
SCRIPT = re.compile(r'<script\b.*?</script>', re.S | re.I)
# 문자열 하나 — 줄을 넘지 않는 꼴만 본다(템플릿 리터럴은 따로 다루지 않는다)
# ★ B71-11(청동 71차): 백틱이 빠져 템플릿 리터럴을 못 봤다 — 실제 1건이 있었다
#   (`tools/fix-magazine-blank.js` 의 glob 글자). `check-silent-write.py` 의
#   `mask()` 는 백틱을 다루는데 이쪽만 빠져 있었다.
JS_STR = re.compile(r'"(?:[^"\\\n]|\\.)*"' + r"|'(?:[^'\\\n]|\\.)*'"
                    + r'|`(?:[^`\\]|\\.)*`')
STYLE = re.compile(r'<style\b.*?</style>', re.S | re.I)
HTML_COMMENT = re.compile(r'<!--.*?-->', re.S)
ATTR = re.compile(r'''([A-Za-z_:][-\w:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')''')


def js_strings_of(t):
    """JS 글을 **한 번 훑어** 문자열만 돌려준다 — 주석 안은 건너뛴다.

    ★ B72-5: 주석과 문자열은 **서로를 가린다.** 따로 걷는 순서를 고르면 어느
      한쪽이 틀린다(`//` 먼저 → 문자열 안의 `//` 에 속고, 문자열 먼저 → 주석
      안의 따옴표에 속는다). 한 번 훑기는 그 선택 자체를 없앤다.
      `check-silent-write.py` 의 `mask()` 와 같은 꼴이다.
    ☆☆ **정규식 리터럴은 못 가린다.** 가려 보려고 앞 글자 어림짐작을 넣었다가
      **진짜 문자열 27개를 잃었다**(9115 → 9088, 깔축이 잡아 줬다). 어림짐작으로
      나눗셈과 정규식을 가릴 수 없다. 그래서 거두고, 그 때문에 우는 두 자리를
      **까닭과 함께 면제**한다(아래 STR_EXEMPT). `mask()` 와 같은 한계다.
    """
    out = []
    i, n = 0, len(t)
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
                out.append((t[i + 1:j], i))
                i = j + 1
            else:
                # ★★ B73-7(청동 73차) — **짝이 없을 때 그 줄 나머지를 통째로
                #   버렸다.** `i = j + 1` 의 `j` 는 개행 자리라, 짝 없는 따옴표를
                #   만나면 거기서 **줄 끝까지 건너뛰었다.** 그래서
                #   `.replace(/"/g, '&quot;').replace(/'/g, '&#39;')` 같은 흔한
                #   줄에서 **뒤따르는 진짜 문자열들이 세어지지도, 검사되지도**
                #   않았다(실측: 짝 깨짐 15개 파일 28곳, 생산 파일 6개 —
                #   admin-core.js:23·354, view-settings.js:393, auth-ui.js:40,
                #   category-products.js:54, cookie-consent.js:71·72,
                #   search.js:452). 그 자리에 `/*` 가 들어오면 이 검사기는
                #   **거짓통과**했다 — 막으려는 바로 그 결함이다.
                #   ☆ 짝이 없으면 **그 따옴표 하나만** 넘기고 같은 줄을 계속
                #     읽는다. 정규식 리터럴을 가리지는 못해도(위 ☆☆ 그대로),
                #     그것 때문에 **눈이 좁아지지는** 않게 된다.
                i += 1
        else:
            i += 1
    return out


def blank(m):
    return ''.join('\n' if c == '\n' else ' ' for c in m.group(0))


def main():
    files, js_files = [], []
    for root, ds, fs in os.walk(HERE):
        ds[:] = [d for d in ds if d not in SKIP_DIR]
        for f in fs:
            if not f.endswith(('.html', '.js')):
                continue
            p = os.path.relpath(os.path.join(root, f), HERE).replace('\\', '/')
            if any(s in p for s in SKIP_PATH):
                continue
            (files if f.endswith('.html') else js_files).append(p)
    files.sort()
    js_files.sort()

    bad = []
    attrs_seen = 0
    comments_seen = 0
    for p in files:
        raw = io.open(os.path.join(HERE, p), encoding='utf-8', errors='replace').read()

        # ★★ A-774 둘째 판 — **HTML 주석 안도 봐야 한다.**
        #   첫 판은 「주석 안은 봐도 소용없다」고 적었다. **틀렸다.** 검사기들이
        #   걷는 **순서가 다르다**: 실측으로 HTML 주석을 먼저 걷는 것이 9개,
        #   **JS 주석을 먼저 걷는 것이 6개**다(check-bilingual-messages ·
        #   check-css-cascade · check-firebase-tdz · check-overlay-layers ·
        #   check-reduced-motion · check-rules-required). 뒤쪽 여섯에게는 **HTML
        #   주석 안의 `/*` 도 주석을 연다.**
        #   그리고 이것을 가르쳐 준 것은 내가 A-774 에서 **방금 쓴 주석**이었다:
        #   `accept 가 \`image/*\` 였다` 라고 적는 순간 brand-portal/dashboard.html
        #   의 **252줄(683~935)이 여섯 눈에서 다시 사라졌다.** 눈가림을 막는
        #   검사기를 만들면서 그 설명문으로 눈가림을 만든 것이다 — **열 번째**로
        #   같은 돌을 밟았다(A-492·A-531·A-604·A-606·A-703·A-717·A-753·A-756·A-774).
        #   ☆ 교훈을 더 좁혀 적으면: **글로 토큰을 말하지 말고 이름으로 말하라**
        #     (「별표 와일드카드」, 「블록 주석 여는 기호」).
        for cm in HTML_COMMENT.finditer(raw):
            comments_seen += 1
            body = cm.group(0)
            ln = raw[:cm.start()].count('\n') + 1
            # ★ B70-10ㄷ(청동 70차): 처음에는 **개수만** 비교했다. 그러면
            #   `*/ … /*` 처럼 **순서가 뒤집힌** 주석(개수는 1:1)이 지나가고,
            #   JS 주석을 먼저 걷는 여섯에게는 그 주석 **끝의 여는 기호**가
            #   그대로 열린다. 그래서 개수가 아니라 **흐름**을 본다 — 왼쪽부터
            #   읽어 가며 열린 채 끝나거나, 열리지 않은 채 닫히면 운다.
            depth = 0
            trouble = ''
            for tk in re.finditer(r'/\*|\*/', body):
                if tk.group(0) == '/*':
                    depth += 1
                else:
                    depth -= 1
                    if depth < 0:
                        trouble = '열리지 않은 채 닫는 기호가 먼저 나온다'
                        break
            if not trouble and depth > 0:
                trouble = '여는 기호가 닫히지 않은 채 주석이 끝난다'
            if trouble:
                bad.append('%s:%d — HTML 주석 안의 블록 주석 기호가 어긋난다 — %s. '
                           'JS 주석을 **먼저** 걷는 검사기 6개에게는 여기서 주석이 '
                           '열려 뒤쪽 글이 사라진다. 토큰을 적지 말고 이름으로 말하라'
                           % (p, ln, trouble))

        t = HTML_COMMENT.sub(blank, raw)       # 아래 속성 훑기에서는 주석 안을 뺀다
        t = SCRIPT.sub(blank, t)               # 스크립트 안은 **진짜** JS 다
        t = STYLE.sub(blank, t)                # CSS 주석도 진짜다
        for m in ATTR.finditer(t):
            val = m.group(2) if m.group(2) is not None else (m.group(3) or '')
            attrs_seen += 1
            if '/*' in val or '*/' in val:
                ln = t[:m.start()].count('\n') + 1
                bad.append('%s:%d — 속성 %s 의 값에 「%s」가 있다 — 검사기들의 JS 주석 '
                           '걷기를 열어 뒤쪽 글을 삼킨다 (값: %s)'
                           % (p, ln, m.group(1), '/*' if '/*' in val else '*/', val[:40]))

        # ★ B70-10ㄱ(청동 70차): 머리글이 「`<style>` 바깥의 본문 글에 짝 없는
        #   여는 기호가 있는가」도 본다고 **약속했는데 그 검사가 코드에 없었다.**
        #   눈에 보이는 글에 여는 기호 하나만 있으면 16개 검사기가 그 뒤를 삼킨다.
        #   (지금 0건이지만, 머리글이 「본다」고 말하는 것은 사람을 안심시킨다.)
        # ★ B71-10(청동 71차): 두 가지가 머리글과 달랐다.
        #   ㄱ) 머리글은 「**짝 없는**」을 본다고 적었는데 코드는 하나라도 있으면
        #      울렸다 — 설명 목적으로 **짝 맞춰** 적은 본문도 운다(멀쩡한 글을
        #      막는 방향). HTML 주석 쪽은 흐름을 보는데 본문 쪽만 안 받았다.
        #   ㄴ) 태그를 공백 **한 칸**으로 바꿔 줄바꿈을 지워, 보고하는 줄 번호가
        #      실제보다 작았다. 속성 쪽은 `blank()` 로 줄을 보존한다.
        text_only = re.sub(r'<[^>]*>', blank, t)
        depth = 0
        trouble, where = '', 0
        for tk in re.finditer(r'/\*|\*/', text_only):
            if tk.group(0) == '/*':
                depth += 1
                where = tk.start()
            else:
                depth -= 1
                if depth < 0:
                    trouble, where = '열리지 않은 채 닫는 기호가 먼저 나온다', tk.start()
                    break
        if not trouble and depth > 0:
            trouble = '여는 기호가 닫히지 않은 채 끝난다'
        if trouble:
            ln = text_only[:where].count('\n') + 1
            bad.append('%s:%d — **본문 글**의 블록 주석 기호가 어긋난다 — %s. '
                       '눈에 보이는 글이 검사기의 주석 걷기를 연다' % (p, ln, trouble))

    # ★ B70-10ㄴ: `.js` 의 **문자열 안**도 본다. 16개 검사기 중 `.js` 도 걷는 것이
    #   있으므로, `'image/*'` 같은 문자열이 똑같이 눈을 가린다. 문자열 밖의
    #   진짜 주석은 건드리지 않는다.
    js_strings = 0
    for p in js_files:
        # ★ B73-7: 면제는 **셈보다 앞**에 둔다. 전에는 `js_strings += 1` 이 면제
        #   검사보다 앞이라 **면제한 파일의 엉터리 문자열까지 수에 들어갔다** —
        #   깔축이 「본 것의 수」가 아니라 「훑다 나온 것의 수」를 지키고 있었다.
        if p in STR_EXEMPT:
            continue
        raw = io.open(os.path.join(HERE, p), encoding='utf-8', errors='replace').read()
        # ★★ B72-5(청동 72차) — **주석을 문자열보다 먼저 걷던 것이 문자열 401개를
        #   눈에서 빼앗았다.** `//` 를 먼저 걷으면 `'https://…'` 안의 `//` 가 줄
        #   주석으로 읽혀 그 줄 뒷부분이 통째로 지워지고, 따옴표 짝이 깨져 그 줄의
        #   문자열들을 못 본다(실측: A-782 전 9498개 → 후 9097개, **4.2%**).
        #   B71-11 이 고치려던 거짓failure 5건은 없어졌지만 **셀 것이 줄었고**,
        #   이 검사기에는 그것을 잡는 깔축이 없었다. A-772/B70-5 가 바로
        #   「검사기 눈에서 쓰기를 빼앗았다」였는데 **같은 날 다른 검사기에서
        #   같은 모양이 반복됐다.**
        #   ☆ 그래서 **한 번 훑기**로 문자열과 주석을 함께 가린다 — 어느 쪽을
        #     먼저 걷느냐를 고를 필요가 없어진다(A-756 의 교훈 그대로).
        for val, at in js_strings_of(raw):
            js_strings += 1
            if '/*' in val or '*/' in val:
                ln = raw[:at].count('\n') + 1
                bad.append('%s:%d — JS 문자열 안에 블록 주석 기호가 있다 (%s)'
                           % (p, ln, val[:40]))

    for f in sorted(STR_EXEMPT):
        print('     문자열 면제: %s — %s' % (f, STR_EXEMPT[f]))
    print('HTML %d개 · 속성값 %d개 · HTML 주석 %d개 · JS %d개의 문자열 %d개를 봤다'
          % (len(files), attrs_seen, comments_seen, len(js_files), js_strings))
    # ★ B72-5: **센 것의 수에도 깔축**을 건다. 문자열 401개가 조용히 빠진 것을
    #   잡는 눈이 없었다 — check-bottom-overlays.py 는 「늘어도 줄어도 운다」를
    #   이미 적어 뒀는데 이쪽만 없었다.
    if js_strings < BASELINE_JS_STRINGS:
        print('◀ 자체검사: JS 문자열이 %d개 — 기준은 %d개 이상. '
              '**줄었으면 무엇이 눈에서 빠졌는지 먼저** 보라(B72-5 의 모양). '
              '본 뒤 **정당하게 줄어든 것이 맞으면 기준을 그 수로 내린다** — '
              '문자열 하나를 지우는 손질에도 이 깔축은 운다(B73-8). '
              '내릴 때는 **왜 줄었는지를 한 줄로 적어** 두라'
              % (js_strings, BASELINE_JS_STRINGS))
        return 1
    if attrs_seen < 500:
        print('◀ 자체검사: 속성값이 %d개뿐 — 검사기가 글을 못 읽고 있다' % attrs_seen)
        return 1
    if bad:
        for b in bad:
            print('  ◀ ' + b)
        return 1
    print('통과 — 검사기의 눈을 가리는 글자가 없다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
