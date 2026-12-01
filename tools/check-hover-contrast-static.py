#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""호버 규칙의 대비를 **코드만 보고** 잰다 (A-768, 2026-12-01 · 브론즈 68차 B68-1)

A-764 가 브라우저로 1,164개 요소를 재어 호버 대비 미달을 전부 고쳤다 — 고쳤다고
믿었다. 브론즈 68차가 **열 번째 자리**를 찾았다: `admin/admin.css:386` 의
`.adm-denied-btn-main:hover`. 왜 브라우저 쓸기가 못 봤나 — 그 화면은
`admin/js/admin-core.js:561` 이 **런타임에** 그리는 「접근 거부」 화면이고,
로그인하지 않고 쪽을 열어 재는 방식으로는 **닿지 못한다.**

★ 즉 A-764 의 「전수 9곳」은 CSS 안의 꼴 개수가 아니라 **브라우저가 닿은 자리**의
  개수였다. 「전수」라고 적을 때는 **무엇을 전수로 셌는지** 적어야 한다.
★★ 게다가 그 줄의 주석이 **「4.74」라고 적고 있었다** — 실제로 재면 3.71 이다.
  틀린 수가 주석에 박혀 있어 아무도 다시 안 쟀다. A-684 가 「내가 주석에 적은
  약속이 거짓이었다」고 적은 그 자리다.

이 검사는 브라우저가 **못 닿는 자리**를 본다: `:hover` 규칙이 배경과 글자색을
**둘 다 정적으로** 정하면, 그 둘의 대비가 4.5:1 이상인가. 둘 중 하나라도 코드에서
못 풀면 **판단하지 않고 그 수를 보고한다** — 모르는 것을 통과로도 실패로도 세지
않는다(A-686 의 「「없다」를 「모른다」로 읽지 말라」).

☆ 첫 판이 거짓 양성 셋을 냈다: `color: var(--x)` 만 보고 `color: #fff` 같은
  **리터럴**을 못 읽어, 호버 규칙이 직접 준 흰 글자를 못 보고 기본 규칙의 어두운
  글자를 끌어왔다(`body.home .hero-btn:hover`). 리터럴도 풀어야 한다.
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {'.git', 'node_modules', 'docs', 'tests', '.netlify', 'dist', 'archi-diary'}
SKIP_PATH = ('assets/vendor/', 'previews/')
MIN = 4.5          # WCAG AA 본문 글자

NAMED = {'white': '#ffffff', 'black': '#000000', 'transparent': None, 'inherit': None,
         'currentcolor': None, 'none': None}


def srgb(h):
    h = h.lstrip('#')
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    if len(h) != 6:
        return None
    try:
        return [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    except ValueError:
        return None


def lum(h):
    c = srgb(h)
    if c is None:
        return None
    f = lambda x: x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    r, g, b = [f(x) for x in c]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def ratio(a, b):
    la, lb = lum(a), lum(b)
    if la is None or lb is None:
        return None
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def tokens(css):
    """`:root` 의 변수 — **나중에 나온 정의가 이긴다**(쪽수가 같으면 뒤가 이긴다)"""
    out = {}
    for m in re.finditer(r'(--[A-Za-z0-9-]+)\s*:\s*([^;}]+)', css):
        # ★ `rstrip('!important')` 는 **글자 집합**으로 깎는다 — `#a07c4a` 가
        #   `#a07c4` 가 된다(`a` 가 그 글자들 안에 있다). 그래서 `--accent`·
        #   `--navy-gold` 가 **못 풀리는 값**이 되어 조용히 「못 잼」으로 빠졌고,
        #   이 검사가 **만들어진 까닭인 그 자리를 못 잡았다**(깨뜨리기가 알려 줬다).
        #   ☆ 깨뜨리기를 안 돌렸으면 「통과」를 믿었을 것이다.
        v = re.sub(r'\s*!\s*important\s*$', '', m.group(2).strip()).strip()
        out[m.group(1)] = v
    return out


def resolve(val, toks, depth=0):
    """색 값을 `#rrggbb` 로. 못 풀면 None"""
    if val is None or depth > 4:
        return None
    v = re.sub(r'\s*!\s*important\s*', ' ', val).strip().rstrip(';').strip()
    v = v.lower()
    if v in NAMED:
        return NAMED[v]
    m = re.match(r'var\(\s*(--[A-Za-z0-9-]+)\s*(?:,\s*([^)]+))?\)$', v)
    if m:
        got = toks.get(m.group(1))
        if got is None and m.group(2):
            got = m.group(2)
        return resolve(got, toks, depth + 1)
    if re.fullmatch(r'#[0-9a-f]{3}|#[0-9a-f]{6}', v):
        return v
    m = re.fullmatch(r'rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([0-9.]+)\s*)?\)', v)
    if m:
        if m.group(4) is not None and float(m.group(4)) < 0.999:
            return None          # 반투명은 밑바탕을 알아야 한다 — 판단하지 않는다
        return '#%02x%02x%02x' % tuple(int(m.group(i)) for i in (1, 2, 3))
    return None


def css_blobs():
    out = []
    for dp, dn, fn in os.walk(ROOT):
        dn[:] = [d for d in dn if d not in SKIP_DIRS]
        for f in sorted(fn):
            if not f.endswith(('.css', '.html')):
                continue
            rel = os.path.relpath(os.path.join(dp, f), ROOT).replace(os.sep, '/')
            if rel.startswith(SKIP_PATH):
                continue
            raw = io.open(os.path.join(ROOT, rel), encoding='utf-8', errors='replace').read()
            if rel.endswith('.css'):
                out.append((rel, raw))
            else:
                for m in re.finditer(r'<style\b[^>]*>([\s\S]*?)</style\s*>', raw):
                    out.append((rel, m.group(1)))
    return out


def main():
    blobs = css_blobs()
    # 변수는 **저장소 전체**에서 모은다 — 쪽이 style.css 를 싣고 자기 것으로 덮는다
    toks = {}
    for _rel, css in blobs:
        toks.update(tokens(re.sub(r'/\*[\s\S]*?\*/', ' ', css)))

    bad, judged, unknown = [], 0, 0
    for rel, raw in blobs:
        css = re.sub(r'/\*[\s\S]*?\*/', ' ', raw)
        rules = {}
        for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', css):
            for part in m.group(1).split(','):
                rules.setdefault(' '.join(part.split()), []).append(m.group(2))
        for sel, bodies in rules.items():
            if not sel.endswith(':hover'):
                continue
            body = ' '.join(bodies)
            bg = re.search(r'background(?:-color)?\s*:\s*([^;}]+)', body)
            if not bg:
                continue
            fg = re.search(r'(?:^|[;{\s])color\s*:\s*([^;}]+)', body)
            if not fg:
                base = sel[:-len(':hover')].strip()
                for b in rules.get(base, []):
                    fg = re.search(r'(?:^|[;{\s])color\s*:\s*([^;}]+)', b)
                    if fg:
                        break
            if not fg:
                unknown += 1
                continue
            b_, f_ = resolve(bg.group(1), toks), resolve(fg.group(1), toks)
            if not b_ or not f_:
                unknown += 1
                continue
            r_ = ratio(f_, b_)
            if r_ is None:
                unknown += 1
                continue
            judged += 1
            if r_ < MIN:
                bad.append('%s — `%s` 의 호버가 %s on %s = **%.2f** (기준 %.1f)'
                           % (rel, sel[:52], f_, b_, r_, MIN))

    if judged < 15:
        print('실패: [자기검사] 잰 호버 규칙이 %d개뿐이다(최소 15). 탐지가 멈춘 것이다' % judged)
        return 1

    print('호버 대비(정적) — 잰 규칙 %d개 · 못 잰 규칙 %d개(색을 코드에서 못 풀었다)'
          % (judged, unknown))
    if bad:
        print('\n어긋난 것 %d건:' % len(bad))
        for b in bad:
            print('  ' + b)
        print('\n  브라우저 쓸기(A-764)는 **런타임에 그려지는 화면에 닿지 못한다** —')
        print('  이 검사는 그 자리를 본다. 둘 다 있어야 덮인다.')
        return 1
    print('결과: 통과 — 정적으로 풀 수 있는 호버 규칙은 모두 %.1f:1 이상' % MIN)
    return 0


if __name__ == '__main__':
    sys.exit(main())
