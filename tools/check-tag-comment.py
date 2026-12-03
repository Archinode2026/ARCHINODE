#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""주석이 **시작 태그 안**에 들어갔는가 (검사 105번째, A-840, 2026-12-04)

★ 왜 있나 — 브론즈 79차 상-9: `submit-trend.html` 의 한 `<p>` 시작 태그 **안**에
  주석이 들어가 있었다. 시작 태그 안에서는 `<!--` 가 주석이 아니라 **속성 이름**
  으로 읽히고, `-->` 의 `>` 가 **태그를 닫는다.** 그래서 뒤에 있던
  `data-en`·`data-ko` 가 속성이 아니라 **화면에 보이는 글자**가 됐다
  (파서로 확인: 속성 이름이 `style` · `<!--` · `☆` · `a-820(브론즈` …).
  「무료 시작일을 제대로 적겠다」고 단 주석(A-820)이 그 줄을 깨뜨리면서 들어갔다.

☆☆ 검사 104개가 이것을 놓친 까닭이 교훈이다:
  · `check-lang-contract.py` 의 「안에든글」은 **`data-en`/`data-ko` 를 가진**
    요소의 안쪽 글을 본다. 이 `<p>` 는 그 속성을 **잃어버렸으므로** 규칙 밖이었다.
  · 문법 검사기들은 **인라인 스크립트**만 본다(HTML 마크업은 안 본다).
  즉 **망가진 결과가 규칙의 전제를 지워서** 아무도 안 울었다.

☆☆☆ 라이브는 멀쩡했다 — A-827 의 배포 때 주석 걷기가 **그 잘못 놓인 주석을
  걷어서** 태그가 우연히 멀쩡해졌기 때문이다. 그러니 이 결함은
  ㄱ) A-820(12-03)부터 A-827 배포까지 **손님에게 보였고**
  ㄴ) 지금은 배포본에서만 가려져 있고 **저장소에는 남아 있었고**
  ㄹ) 주석 걷기를 끄면 **다시 보인다.**
  **가려진 결함은 고쳐진 결함이 아니다.**

두 방향으로 센다(A-772 의 두 겹):
  ㄱ) 속성 이름에 `<` 가 들어가거나 `--` 로 시작하는가 (태그 안 주석의 흔적)
  ㄴ) 눈에 보이는 글에 `data-en="`·`data-ko="` 같은 **마크업이 글자로** 남았는가
     (같은 결함을 결과 쪽에서 본다 — 다른 원인으로 생겨도 잡는다)
"""
import io
import os
import sys
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {'.git', 'node_modules', 'tools', 'scripts', 'docs', 'assets', 'downloads'}
LEAK = ('data-en="', "data-en='", 'data-ko="', "data-ko='", 'data-lang-only=')


class Scan(HTMLParser):
    def __init__(self):
        HTMLParser.__init__(self, convert_charrefs=True)
        self.in_tag_comment = []
        self.leaked = []
        # ★ `<script>`·`<style>` 안의 글은 **눈에 보이는 글이 아니다.** 처음엔
        #   이것을 안 세어서, JS 문자열에 든 `data-en="…"` 가 「글자로 샌 마크업」
        #   으로 18곳 거짓 경보가 났다(HTMLParser 는 스크립트 본문도 `handle_data`
        #   로 준다). 그 자리들은 **정상**이다 — 화면을 그리는 코드가 속성을
        #   글자로 만드는 것이 일이니까.
        self.raw = 0

    def handle_endtag(self, tag):
        if tag in ('script', 'style') and self.raw:
            self.raw -= 1

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.raw += 1
        for name, _ in attrs:
            if '<' in name or name.startswith('--'):
                self.in_tag_comment.append((self.getpos()[0], tag, name[:40]))
                break

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)

    def handle_data(self, data):
        if self.raw:
            return
        for m in LEAK:
            if m in data:
                self.leaked.append((self.getpos()[0], data.strip()[:90]))
                break


def pages():
    out = []
    for dp, dn, fn in os.walk(ROOT):
        dn[:] = [d for d in dn if d not in SKIP_DIRS]
        for f in fn:
            if f.endswith('.html'):
                out.append(os.path.join(dp, f))
    return sorted(out)


def selftest():
    bad = []
    broken = ('<p style="x" <!-- note --> data-en="A" data-ko="B">A</p>')
    s = Scan()
    s.feed(broken)
    if not s.in_tag_comment:
        bad.append('태그 안 주석을 못 잡는다')
    if not s.leaked:
        bad.append('글자로 샌 마크업을 못 잡는다')
    ok_html = '<!-- note --><p style="x" data-en="A" data-ko="B">A</p>'
    s2 = Scan()
    s2.feed(ok_html)
    if s2.in_tag_comment or s2.leaked:
        bad.append('멀쩡한 쪽에 운다 — %s %s' % (s2.in_tag_comment, s2.leaked))
    # 주석 **안**의 속성 꼴에는 울지 않아야 한다
    s3 = Scan()
    s3.feed('<!-- 전에는 data-en="A" 였다 --><p data-en="A">A</p>')
    if s3.leaked or s3.in_tag_comment:
        bad.append('주석 안의 속성 이야기에 속는다')
    # ★ `<script>` 안의 JS 문자열에는 울지 않아야 한다 (거짓 경보 18곳을 낸 자리)
    s4 = Scan()
    s4.feed('<script>var h = \'<p data-en="A">x</p>\';</script><p data-en="A">A</p>')
    if s4.leaked:
        bad.append('script 안의 JS 를 보이는 글로 센다 — %s' % s4.leaked[:1])
    # 그래도 script 태그 **자신**의 시작 태그 안 주석은 잡아야 한다
    s5 = Scan()
    s5.feed('<script <!-- x --> src="a.js"></script>')
    if not s5.in_tag_comment:
        bad.append('script 시작 태그 안의 주석을 못 잡는다')
    return bad


def main():
    bad = selftest()
    if bad:
        print('◀ 이 검사 자신이 깨져 있다 — 고치기 전에는 결과를 믿을 수 없다:')
        for b in bad:
            print('  ◀ ' + b)
        return 1

    problems = []
    n = 0
    for p in pages():
        n += 1
        rel = os.path.relpath(p, ROOT).replace(os.sep, '/')
        s = Scan()
        try:
            s.feed(io.open(p, encoding='utf-8').read())
        except Exception as e:
            problems.append('%s — 파서가 터졌다: %s' % (rel, e))
            continue
        for line, tag, name in s.in_tag_comment:
            problems.append('%s:%d — <%s> **시작 태그 안에 주석**이 있다 '
                            '(속성 이름으로 읽힌 글자: %r)' % (rel, line, tag, name))
        for line, txt in s.leaked:
            problems.append('%s:%d — 눈에 보이는 글에 **마크업이 글자로** 남았다: %r'
                            % (rel, line, txt))

    print('검사함  쪽 %d개 — 시작 태그 안의 주석 · 글자로 샌 마크업' % n)
    if problems:
        print('')
        print('◀ 어긋난 자리 %d곳:' % len(problems))
        for x in problems[:12]:
            print('  ◀ ' + x)
        print('')
        print('시작 태그 안에서는 `<!--` 가 **속성 이름**으로 읽히고 `-->` 의 `>` 가 '
              '태그를 닫는다 — 뒤의 속성이 전부 화면 글자가 된다. 주석은 태그 **밖**에 둔다.')
        return 1
    print('태그 안 주석 — 없다 (글자로 샌 마크업도 없다)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
