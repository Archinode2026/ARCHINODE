#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CSS 에 있는데 아무도 안 쓰는 선택자 — 역방향 (A-755, 2026-12-01)

`check-css-classes.py` 는 **한 방향만** 본다: 「마크업·JS 가 쓰는데 CSS 에
정의가 없는」 쪽이다. 반대 방향 — **CSS 에 있는데 아무도 안 쓰는** 쪽 — 은
어느 검사기도 세지 않았다(브론즈 66차 B66-7 · A-731 이 적은 「한 방향만 보는
검사는 반만 지킨다」와 같은 모양).

★ 왜 중요한가: 브론즈가 **거짓 발견 둘을 만들 뻔했다.** `.mag-filter-btn`
  (≈31px)과 `.pd-tab`·`.pd-select-btn` 을 터치 과녁 결함으로 올리려다
  **쓰는 자리가 0** 인 것을 발견해 스스로 걸렀다. 죽은 선택자는 결함을
  만들지 않지만 **결함처럼 보이는 것을 만든다** — 다음 사람의 시간을 먹는다.
  A-629 가 `.pd-lightbox` 로 「죽은 선택자를 지키는 척하며 자신감을 부풀렸다」
  고 적은 그 자리와 같다.

★ 브론즈는 199개를 셌지만 **수를 믿지 말라고 스스로 적었다** — 동적 조립과
  「나중을 위해 남김」을 못 가렸기 때문이다. 이 검사가 그 넷을 본다:
    ㄱ `'status-' + key` 처럼 **접두사로 이어 붙이는** 꼴
    ㄴ `cls: 'adm-kind-lead'` 처럼 **객체 속성**에 든 꼴
    ㄴ' `className = 'toast show' + ...` 처럼 변수로 붙는 꼴
    ㄷ `class="status status-${...}"` 처럼 **템플릿 보간**
    ㄹ `KEEP` 에 **까닭과 함께** 적어 둔 「나중을 위해 남김」
  접두사가 조립에 쓰이면 **그 접두사로 시작하는 모든 선택자**를 산 것으로 센다
  — 값까지 따라가 맞추려면 자료를 읽어야 하고, 그건 믿을 만하게 안 된다.
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {'.git', 'node_modules', 'docs', 'tests', '.netlify', 'dist', 'archi-diary'}
# 라이브러리 파일은 우리 것이 아니다 — 그 안의 선택자는 우리가 지울 수도 없다
SKIP_PATH = ('assets/vendor/',)

# ★ 울타리(ratchet). 오늘 남은 수다 — **늘면 우고, 줄면 이 수를 낮추라고 운다.**
#   한때 138개가 남은 상태로 검사를 그냥 실패로 두면 `check-all` 전제가 늘 붉은채가 되고,
#   그러면 다음 사람이 **검사 전제를 안 본다.** 그래서 「더 늘지 않는다」만 지킨다.
#   줄었을 때도 우는 까닭: 울타리가 제저로 훨렁해지면 울타리가 아니다(A-731).
BASELINE = 0

# 일부러 남긴 것 — **까닭과 함께**
KEEP = {
    'footer-social': 'A-316: 죽은 소셜 링크를 문의 한 줄로 바꾸며 규칙은 남겼다 — 계정이 생기면 되살린다 (style.css:4253)',
    'cta-free-tag':  'A-289·A-663 이 쓰는 자리를 정리했고 꾸밈은 남겼다 — 다시 쓸 자리가 정해지면 되살린다',
    'sr-only':       'style.css:2124 — 화면리더 전용 글자의 표준 유틸리티다. 지금 쓰는 자리가 없지만 지우면 다음 사람이 다시 만들게 된다 — 전통이므로 남긴다',
}
# 라이브러리·브라우저가 붙이는 클래스 — 우리 마크업에 안 나타난다
# ★ 따옴표 안의 글자 — **안에 반대쪽 따옴표가 들어도** 읽는다.
#   `'<i class="fas ' + x + ' adm-card-icon"></i>'` 의 뒤 조각이 그 꼴이었고,
#   첫 판이 `[^"'\n]` 로 묶어 놓아 그것을 놓치고 `adm-card-icon` 을 죽은 것으로
#   보고했다 — 쓰는 자리가 **있었다**.
QUOTED = re.compile(r'"([^"\n]{1,200})"' + r"|'([^'\n]{1,200})'")

VENDOR_PREFIX = ('fa-', 'fas', 'far', 'fab', 'swiper', 'leaflet', 'grecaptcha', 'g-recaptcha')


def files(exts):
    for dp, dn, fn in os.walk(ROOT):
        dn[:] = [d for d in dn if d not in SKIP_DIRS]
        for f in fn:
            if f.endswith(exts):
                rel = os.path.relpath(os.path.join(dp, f), ROOT).replace(os.sep, '/')
                if rel.startswith(SKIP_PATH):
                    continue
                yield rel


def css_sources():
    """CSS 가 사는 곳: .css 파일 + HTML 의 <style> 블록"""
    out = []
    for rel in files(('.css',)):
        out.append((rel, io.open(os.path.join(ROOT, rel), encoding='utf-8').read()))
    for rel in files(('.html',)):
        s = io.open(os.path.join(ROOT, rel), encoding='utf-8').read()
        for m in re.finditer(r'<style\b[^>]*>([\s\S]*?)</style\s*>', s):
            out.append((rel, m.group(1)))
    return out


def defined_classes():
    """CSS 가 정의한 클래스 → 그것이 사는 파일들"""
    out = {}
    for rel, css in css_sources():
        css = re.sub(r'/\*[\s\S]*?\*/', ' ', css)
        # ★ `url(x.jpg)` · `format('woff2')` 의 **확장자를 클래스로 읽는 버그**가 있었다 —
        #   첫 판이 `jpg`·`ttf`·`woff2` 를 「죽은 선택자」로 보고했다. 값 자리를 먼저 지운다.
        css = re.sub(r'url\([^)]*\)', ' ', css)
        css = re.sub(r'\bformat\([^)]*\)', ' ', css)
        css = re.sub(r'"[^"\n]*"', ' ', css)
        css = re.sub(r"'[^'\n]*'", ' ', css)
        for m in re.finditer(r'\.(-?[A-Za-z_][A-Za-z0-9_-]*)', css):
            out.setdefault(m.group(1), set()).add(rel)
    return out


def used_classes_and_prefixes():
    """마크업·JS 가 **쓰는** 클래스와, 동적 조립의 **접두사**"""
    used, prefixes = set(), set()
    for rel in files(('.html', '.js')):
        raw = io.open(os.path.join(ROOT, rel), encoding='utf-8').read()
        s = raw
        # HTML 주석과 JS 블록 주석은 쓰임이 아니다
        s = re.sub(r'<!--[\s\S]*?-->', ' ', s)
        s = re.sub(r'/\*[\s\S]*?\*/', ' ', s)
        # <style> 안은 정의이지 쓰임이 아니다
        s = re.sub(r'<style\b[^>]*>[\s\S]*?</style\s*>', ' ', s)

        # ★ `<style>` 을 지운 글에서만 보면, **자기 파일 안의 마크업**을 놓칠 위험이 있다
        #   (`brand-portal/dashboard.html` 의 `.inbox-table` 정의와 `<table class="inbox-table">`
        #    가 같은 파일에 있었고, 첫 판이 그것을 죽은 것으로 보고했다).
        #   그래서 `class=` 는 **원문에서도** 한 번 더 긁는다 — 정의 자리에는 `class=` 가
        #   없으므로 섞일 염려가 없다.
        for m in re.finditer(r'class\s*=\s*(["\'])([^"\']*)\1', raw):
            for c in m.group(2).split():
                if '${' not in c and '+' not in c:
                    used.add(c.strip())
        # ① class="a b c" / class='a b'
        for m in re.finditer(r'class\s*=\s*(["\'])([^"\']*)\1', s):
            for c in m.group(2).split():
                if '${' not in c and '+' not in c:
                    used.add(c.strip())
        # ② JS 문자열 안의 class=\" ... \"
        for m in re.finditer(r'class=\\?["\']([^"\'\\]*)', s):
            for c in m.group(1).split():
                if '${' not in c:
                    used.add(c.strip())
        # ③ classList.add/remove/toggle('x') · className = 'x y'
        for m in re.finditer(r'classList\.(?:add|remove|toggle|contains)\s*\(([^)]*)\)', s):
            for lit in re.findall(r'["\']([^"\']+)["\']', m.group(1)):
                for c in lit.split():
                    used.add(c)
        for m in re.finditer(r'className\s*=\s*([^;\n]+)', s):
            for lit in re.findall(r'["\']([^"\']+)["\']', m.group(1)):
                for c in lit.split():
                    used.add(c)
        # ④ 객체 속성에 든 클래스 — `cls: 'adm-kind-lead'`
        for m in re.finditer(r'\b(?:cls|klass|cssClass|classes)\s*:\s*["\']([^"\']+)["\']', s):
            for c in m.group(1).split():
                used.add(c)
        # ⑤ querySelector('.x') · closest('.x')
        for m in re.finditer(r'(?:querySelector(?:All)?|closest|matches)\s*\(\s*["\']([^"\']+)["\']', s):
            for c in re.findall(r'\.(-?[A-Za-z_][A-Za-z0-9_-]*)', m.group(1)):
                used.add(c)
        # ⑥ ★ **따옴표 안의 글자가 클래스 이름과 똑같으면 쓰인 것으로 센다.**
        #   `showToast(msg, 'error')` → `className = 'toast show' + ' ' + type` 처럼
        #   값이 **인자나 조회표**로 들어오는 자리가 많다
        #   (`BUDGET_FLAG_CLASS[d.budget]` · `cls: '...'` · `prio` 표).
        #   첫 판이 `error`·`success`·`warn`·`flag-budget-300` 을 죽은 것으로 보고했는데
        #   전부 그렇게 쓰이고 있었다. **정확함이 recall 보다 중요하다** — 죽었다고
        #   잘못 말하면 다음 사람 시간을 먹는다(B66-7 이 바로 그 피해였다).
        #   ★ 따옴표 안을 **공백으로 쪼갠다** — `' adm-card-icon"` 처럼 앞에 공백이
        #     붙은 조각, `'fas fa-x adm-card-icon'` 처럼 여럿이 든 조각을 놓쳤다.
        for m in re.finditer(QUOTED, s):
            # ★ 조각을 **클래스 이름에 쓰지 못하는 글자로 쪼갠다.**
            #   `' adm-card-icon"></i>'` 같은 조각은 공백만으로는 안 말리고,
            #   앞뒤 깎기로도 안 된다 — `"></i>` 의 `i` 가 클래스 글자라서
            #   꼬리가 한 글자만 깎여 `adm-card-icon"></i` 가 남았다(세 번 헛따라다녔다).
            #   ★ 대가: `class="fas` 가 `class`·`fas` 로 쪼여 글자 속 낱말까지
            #     「쓰인」으로 세어진다. 그래서 `art`·`error` 처럼 **한 낱말 이름**은
            #     거의 다 산 것으로 보인다. 그것을 받는다 — 이 검사의 값은
            #     「지워도 되는 것을 빠뜨림없이 골라주는 것」이 아니라
            #     「죽었다고 말한 것은 정말 죽었다」여야 하기 때문이다.
            #     이어붙인 이름(`editorial-card` 들)은 낱말로 나타나지 않으니
            #     그대로 걸러진다 — 실제 찾은 것 대부분이 그 꼴이다.
            for tok in re.split(r'[^A-Za-z0-9_-]+', m.group(1) or m.group(2) or ''):
                if re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]{1,60}', tok or ''):
                    used.add(tok)
        # ⑦ ★ 동적 조립의 접두사 — `'status-' + key` · `status-${...}` · `'tab-' + x`
        for m in re.finditer(r'["\']([A-Za-z][A-Za-z0-9_-]*-)["\']\s*\+', s):
            prefixes.add(m.group(1))
        for m in re.finditer(r'([A-Za-z][A-Za-z0-9_-]*-)\$\{', s):
            prefixes.add(m.group(1))
    return used, prefixes


def main():
    defined = defined_classes()
    used, prefixes = used_classes_and_prefixes()

    # 자기검사 — 탐지가 멈추면 「죽은 것 0개」가 거짓이 된다
    if len(defined) < 500:
        print('실패: [자기검사] CSS 정의를 %d개만 찾았다(최소 500). 탐지가 멈춘 것이다' % len(defined))
        return 1
    if len(used) < 400:
        print('실패: [자기검사] 쓰는 클래스를 %d개만 찾았다(최소 400). 탐지가 멈춘 것이다' % len(used))
        return 1
    if not prefixes:
        print('실패: [자기검사] 동적 조립 접두사를 하나도 못 찾았다 — '
              "`'status-' + key` 꼴이 사라졌거나 탐지가 멈춘 것이다")
        return 1

    dead = []
    for c, where in sorted(defined.items()):
        if c in used or c in KEEP:
            continue
        # ☆ A-821: 전에는 `or c in ('fas','far','fab')` 가 붙어 있었다. 그 셋은
        #   이미 VENDOR_PREFIX 에 들어 있고 `startswith('fas')` 가 `'fas'` 를
        #   맞추므로 **죽은 가지**였다 — 목록에 넣을 때 옛 조건을 안 걷은 흔적.
        if c.startswith(VENDOR_PREFIX):
            continue
        if any(c.startswith(p) for p in prefixes):
            continue                      # 동적 조립이 만들 수 있다
        dead.append((c, sorted(where)))

    print('죽은 선택자 — CSS 정의 %d개 · 쓰는 클래스 %d개 · 동적 접두사 %d개(%s)'
          % (len(defined), len(used), len(prefixes), ', '.join(sorted(prefixes))))
    print('   일부러 남긴 것 %d개 · 라이브러리 접두사 %d종' % (len(KEEP), len(VENDOR_PREFIX)))
    # ★ 전에는 여기서 바로 통과를 돌려 **울타리를 지나치는 길**이 있었다 —
    #   줄었는데도 BASELINE 을 낮추라고 울지 않았다. 막았다.
    if not dead and BASELINE == 0:
        print('결과: 통과 — 쓰이지 않는 선택자가 없다')
        return 0
    # ★ 울타리 — 늘었는지 줄었는지만 본다
    if len(dead) > BASELINE:
        print('\n실패: 쓰이지 않는 선택자가 %d개 → %d개로 **늘었다.** '
              '아래 목록에서 새로 생긴 것을 찾아 지우거나, '
              '일부러 남긴 것이면 KEEP 에 **까닭과 함께** 적어라.'
              % (BASELINE, len(dead)))
    elif len(dead) < BASELINE:
        print('\n실패: 쓰이지 않는 선택자가 %d개 → %d개로 **줄었다.** '
              '잘한 일이다 — `BASELINE = %d` 으로 낮춰라. '
              '낮지 않으면 울타리가 제 자리를 잃는다.'
              % (BASELINE, len(dead), len(dead)))
    else:
        print('\n결과: 통과 — 쓰이지 않는 선택자 %d개는 '
              '**오늘의 울타리와 같다**(늘지 않았다).' % BASELINE)
    byfile = {}
    for c, where in dead:
        byfile.setdefault(where[0], []).append(c)
    if not dead:
        return 0
    print('\n쓰이지 않는 선택자 %d개 — 파일별:' % len(dead))
    for f in sorted(byfile, key=lambda k: -len(byfile[k])):
        cs = byfile[f]
        print('  %-38s %d개' % (f, len(cs)))
        print('     %s' % ', '.join(cs[:14]) + (' …' if len(cs) > 14 else ''))
    print('\n  죽은 선택자는 결함을 만들지 않지만 **결함처럼 보이는 것**을 만든다 —')
    print('  브론즈 66차가 이것 때문에 거짓 발견 둘을 올리려다 멈췄다(B66-7).')
    print('  지울지, 나중을 위해 남길지는 **까닭과 함께** KEEP 에 적어 정한다.')
    return 0 if len(dead) == BASELINE else 1


if __name__ == '__main__':
    sys.exit(main())
