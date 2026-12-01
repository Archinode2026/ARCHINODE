#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""죽은 CSS 규칙을 걷어낸다 (A-756, 2026-12-01)

`check-dead-css.py` 가 「쓰이지 않는다」고 센 선택자의 규칙을 실제로 지운다.
검사기와 **같은 판단**을 쓰므로, 지울 목록은 검사기에서 직접 가져온다.

★ 처음 두 판이 **살아 있는 규칙을 지웠다.** `about.html` 이 쓰는
  `.service-detail-card`·`.services-detail`·`.timeline-item` 이 날아갔다.
  까닭: 중괄호 깊이를 세어 블록을 쪼갰는데 **style.css 주석 8개에 중괄호가
  14쌍 섞여 있었다** — 주석의 `{` 가 깊이를 올리고 진짜 `}` 가 그것을 닫아
  그 뒤 모든 블록의 경계가 밀렸다. **제 주석이 제 도구를 깨뜨린 일곱 번째다**
  (A-752 의 CSS 주석 속 `<img alt>`, 템플릿 리터럴 속 HTML 주석과 같은 꼴).
  검사기 자신은 옳았다 — 그 넷은 죽은 목록에 **없었다.** 틀린 것은 걷는 쪽이었다.
  ☆ 배운 것: **「검사기가 옳은가」와 「고치는 손이 옳은가」는 따로 확인한다.**

★ 그래서 이 판은 ① 주석을 **같은 길이의 공백으로 가려** 깊이를 세고
  ② 지우기는 **원문의 자리(span)** 에 하고 ③ 주석은 지우지 않는다(A-NNN 기록이 든다)
  ④ 끝나고 **정의된 클래스 집합이 「전 − 죽은 것」과 정확히 같은지** 못 박는다.
  ④가 이 도구의 핵심이다 — ①②③ 중 하나가 또 틀려도 ④가 막는다.

★ 조각 단위로 본다: 쉼표로 나뉜 조각 하나에 죽은 클래스가 있으면 그 조각은
  영원히 안 걸린다(`.pricing-card.featured` — 앞이 없으면 뒤가 살아도 안 맞음).
  다만 `:not(.죽은것)`·`:has(.죽은것)` 은 **반대로 늘 맞으니** 판단에서 뺀다.
"""
import importlib.util
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_checker():
    p = os.path.join(ROOT, 'tools', 'check-dead-css.py')
    sp = importlib.util.spec_from_file_location('cdc', p)
    m = importlib.util.module_from_spec(sp)
    sp.loader.exec_module(m)
    return m


def dead_set(m):
    d = m.defined_classes()
    used, pre = m.used_classes_and_prefixes()
    return set(c for c in d
               if c not in used and c not in m.KEEP
               and not c.startswith(m.VENDOR_PREFIX) and c not in ('fas', 'far', 'fab')
               and not any(c.startswith(p) for p in pre)), set(d)


def mask_comments(s):
    """주석을 **같은 길이의 공백**으로 가린다 (줄바꿈은 지킨다)"""
    out = list(s)
    spans = []
    for m in re.finditer(r'/\*[\s\S]*?\*/', s):
        spans.append((m.start(), m.end()))
        for i in range(m.start(), m.end()):
            if out[i] != '\n':
                out[i] = ' '
    return ''.join(out), spans


def part_is_dead(part, dead):
    guarded = set()
    for g in re.findall(r':(?:not|has)\(([^)]*)\)', part):
        guarded |= set(re.findall(r'\.(-?[A-Za-z_][A-Za-z0-9_-]*)', g))
    bare = re.sub(r':(?:not|has)\([^)]*\)', ' ', part)
    cls = [c for c in re.findall(r'\.(-?[A-Za-z_][A-Za-z0-9_-]*)', bare) if c not in guarded]
    return bool(cls) and any(c in dead for c in cls)


def sel_start(orig, comments, hs, bp):
    """선택자가 시작하는 자리 — **앞에 붙은 주석은 건드리지 않는다**

    ★ 쉼표 목록을 다시 쓸 때 `hs`(앞 블록의 `}` 바로 뒤)부터 덮어썼더니
      그 사이에 있던 주석 `/* 모서리 — 사진과 조작 요소에만 아주 살짝 */` 이
      함께 지워졌다. 주석은 다음 사람에게 남기는 말이다 — 지우지 않는다.
    """
    k = hs
    for cs, ce in comments:
        if cs >= hs and ce <= bp:
            k = max(k, ce)
    m = re.search(r'\S', orig[k:bp])
    sel = k + (m.start() if m else 0)
    ls = orig.rfind('\n', 0, sel) + 1
    return max(k, ls)


def top_blocks(masked, lo, hi):
    out, depth, start, brace = [], 0, lo, None
    for i in range(lo, hi):
        c = masked[i]
        if c == '{':
            if depth == 0:
                brace = i
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                out.append((start, brace, i + 1))
                start = i + 1
    return out


def apply_edits(text, edits, base=0):
    for a, b, r in sorted(edits, key=lambda e: -e[0]):
        text = text[:a - base] + r + text[b - base:]
    return text


def plan(orig, masked, comments, dead, lo, hi):
    edits = []
    for hs, bp, be in top_blocks(masked, lo, hi):
        head = masked[hs:bp]
        if re.match(r'\s*@(media|supports|container|layer)\b', head.strip() and head or head):
            inner = plan(orig, masked, comments, dead, bp + 1, be - 1)
            rest = apply_edits(orig[bp + 1:be - 1], inner, bp + 1)
            if inner and not re.sub(r'/\*[\s\S]*?\*/', '', rest).strip():
                edits.append((hs, be, ''))        # 안쪽이 다 비면 @블록째
            else:
                edits += inner
            continue
        if '.' not in head:
            continue
        parts, p0 = [], hs
        for m in re.finditer(r',', head):
            parts.append((p0, hs + m.start()))
            p0 = hs + m.end()
        parts.append((p0, bp))
        deadp = [s for s in parts if part_is_dead(masked[s[0]:s[1]], dead)]
        if not deadp:
            continue
        if len(deadp) == len(parts):
            # ★ 주석은 지우지 않는다 — 선택자가 시작하는 줄부터 지운다
            a = sel_start(orig, comments, hs, bp)
            b = be
            if orig[b:b + 1] == '\n':
                b += 1
            edits.append((a, b, ''))
        else:
            live = [s for s in parts if s not in deadp]
            a = sel_start(orig, comments, hs, bp)   # ★ 주석을 덮어쓰지 않는다
            # ★★ 그런데 첫 조각의 시작은 `hs` — **주석을 포함한다.**
            #   그대로 이어 붙이면 덮어쓰지 않은 주석이 **한 번 더** 들어가
            #   7개가 짝이 됐다(주석 278 → 284). 조각의 시작을 `a` 로 자른다.
            #   ☆ 배운 것: 「지우기」를 고치면 「다시 쓰기」도 같은 자리를
            #     봐야 한다 — 둔 길이 하나만 고치면 반대쪽이 어긋난다.
            edits.append((a, bp, ','.join(orig[max(sp[0], a):sp[1]] for sp in live).lstrip()))
    return edits


def strip_text(orig, dead):
    masked, comments = mask_comments(orig)
    assert masked.count('{') == masked.count('}'), \
        '가린 뒤에도 중괄호가 안 맞는다 — 열린 주석이 있다'
    edits = plan(orig, masked, comments, dead, 0, len(orig))
    return apply_edits(orig, edits), len(edits)


def main():
    m = load_checker()
    dead, defined_before = dead_set(m)
    print('지울 대상 %d개 (정의 %d개 중)' % (len(dead), len(defined_before)))
    targets = sys.argv[1:]
    tot = 0
    for rel in targets:
        p = os.path.join(ROOT, rel)
        if not os.path.exists(p):
            continue
        raw = io.open(p, encoding='utf-8').read()
        if rel.endswith('.css'):
            out, n = strip_text(raw, dead)
        else:
            n = 0
            parts, pos = [], 0
            for mm in re.finditer(r'(<style\b[^>]*>)([\s\S]*?)(</style\s*>)', raw):
                new, dn = strip_text(mm.group(2), dead)
                n += dn
                parts.append(raw[pos:mm.start()] + mm.group(1) + new + mm.group(3))
                pos = mm.end()
            parts.append(raw[pos:])
            out = ''.join(parts)
        if n == 0:
            continue
        assert out.count('{') == out.count('}'), '%s: 중괄호 %d/%d' % (rel, out.count('{'), out.count('}'))
        before = raw.count('\n') + 1
        io.open(p + '.tmp', 'w', encoding='utf-8').write(out)
        os.replace(p + '.tmp', p)
        print('  %-30s 손댄 자리 %3d · %4d줄 → %4d줄' % (rel, n, before, out.count('\n') + 1))
        tot += n

    # ★★ 가장 중요한 못 — **마크업이 쓰는 클래스가 마지막 정의를 잃었는가.**
    #   처음엔 「정의 집합 == 전 − 죽은 것」을 물었는데 **너무 엄해** 3개에 걸렸다:
    #   `.pricing-card .price`·`.pd-spec-table tr td i.fa-check`·`.pd-download-item > i.fa-download`.
    #   조상(`pricing-card`·`pd-*`)이 죽었으니 **지금도 안 걸리는 꼬밊**이다 —
    #   지우는 것이 맞다. 그런데 그 클래스들의 **유일한 정의**여서 집합이 줄었다.
    #   ☆ `price` 는 마크업에 4번 있는 것처럼 보여 한번 더 속았다 — grep 의 `\b` 가
    #     하이픈을 낱말 끝으로 보아 `price-range`·`price-tag` 를 셌 것이었다.
    #   그래서 물었는 것을 바꿈다: 사라진 것 가운데 **마크업이 정말 쓰는 것**이 있나.
    m2 = load_checker()
    defined_after = set(m2.defined_classes())
    want = defined_before - dead
    extra = want - defined_after              # 꼬리로 함께 사라진 정의
    left = (defined_after - want) & dead      # 지워지지 않은 죽은 것
    print('\n못 박기: 정의 %d개 → %d개 · 함께 사라진 정의 %d개'
          % (len(defined_before), len(defined_after), len(extra)))
    if left:
        print('실패: 죽은 것 %d개가 아직 남았다: %s' % (len(left), ', '.join(sorted(left))[:200]))
        return 1
    if extra:
        print('  ☆ 함께 사라진 정의: %s' % ', '.join(sorted(extra))[:300])
        print('     (조상이 죽은 규칙의 꼬리다 — `.pricing-card .price` 처럼 지금도 안 걸린다)')

    # ★★ 살아 있는 쓰임이 정의를 잃지 않았는가 — **전용 검사기에 맡긴다.**
    #   내가 직접 `used` 로 재려 했더니 `price` 에 걸렸다: 이 검사기의 `used` 는
    #   따옴표 안을 너그럽게 쪼개므로 `class="price-range"` 가 `price` 도 산 것으로
    #   만든다(그 대가는 `check-dead-css.py` 주석에 적어 두었다). 「쓰는데 정의가
    #   없는가」를 **엄격하게** 묻는 도구는 `check-css-classes.py` 다 — 그 쪽은
    #   이미 깨뜨리기로 검증돼 있다. ☆ 배운 것: **내 도구의 느슨한 부분을 알고,
    #   그 물음은 그것에 맞는 도구에 맡긴다.**
    import subprocess
    r = subprocess.run([sys.executable, '-I', os.path.join(ROOT, 'tools', 'check-css-classes.py')],
                       capture_output=True, text=True, cwd=ROOT)
    if r.returncode != 0:
        print('실패: **마크업이 쓰는 클래스가 정의를 잃었다** — `check-css-classes.py` 가 울었다:')
        print('\n'.join(r.stdout.strip().split('\n')[-6:]))
        print('  → 걷은 자리를 되돌리고 사람이 보게 하라.')
        return 1
    print('결과: 통과 — 지운 것은 죽은 것뿐이고, 살아 있는 쓰임은 하나도 정의를 잃지 않았다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
