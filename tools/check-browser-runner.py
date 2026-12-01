#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""브라우저 검사 실행기가 **주소를 빠뜨리지 않는지** (A-777, 2026-12-01)

무슨 일이 있었나: `tools/run-browser-checks.sh` 는 `BC_PORT` 로 포트를 받고
그 포트에 서버를 띄운다. 그런데 **세 검사(XSS 출력 · 검색 오버레이 · 배지
그늘)에 그 주소를 넘기지 않았다.** 세 스크립트는 base URL 을 `sys.argv[1]`
로 받고 기본값이 8321 이라, 포트를 바꾸지 않는 동안은 멀쩡했다.
`BC_PORT=8322` 로 돌리자 셋이 모두 `ERR_CONNECTION_REFUSED` 로 **잰 것 0개**가
됐다(A-774 에서 실측).

다행히 세 검사 모두 「센 것이 없으면 통과가 아니다」(A-433·A-443)를 갖고 있어
**조용히 통과하지 않고 크게 울었다.** 그 울타리가 없었으면 포트를 바꾼 날부터
세 검사가 **아무것도 재지 않으면서 통과**했을 것이다.

묻는 질문: **base URL 을 `sys.argv[1]` 로 받는 scripts/ 의 검사 스크립트가
실행기에서 그 주소를 받는가.**

☆ 왜 검사기가 필요한가: 한 번 고쳤다고 끝이 아니다. 새 검사를 실행기에 더하는
  다음 사람이 같은 줄을 베끼면 같은 덫을 밟는다. A-589 가 적은 그 모양 —
  **적어 둔 약속일수록 재는 사람이 없다.**
"""
import io, os, re, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUNNER = os.path.join(HERE, 'tools', 'run-browser-checks.sh')
SCRIPTS = os.path.join(HERE, 'scripts')
# base URL 을 argv[1] 로 받는 꼴
WANTS_BASE = re.compile(
    r"(?:BASE|base)\s*=\s*\(?\s*sys\.argv\[1\]\s+if\s+len\(sys\.argv\)\s*>\s*1\s*else")


def main():
    if not os.path.exists(RUNNER):
        print('◀ 자체검사: 실행기를 못 찾았다')
        return 1
    runner = io.open(RUNNER, encoding='utf-8').read()
    # 주석을 걷는다 — 머리글의 쓰기 예시가 호출로 세이면 안 된다
    body = re.sub(r'^\s*#.*$', '', runner, flags=re.M)

    wants, called_with, called_bare, missing = [], [], [], []
    for f in sorted(os.listdir(SCRIPTS)):
        if not f.endswith('.py'):
            continue
        src = io.open(os.path.join(SCRIPTS, f), encoding='utf-8',
                      errors='replace').read()
        if not WANTS_BASE.search(src):
            continue
        wants.append(f)
        # 실행기가 이 스크립트를 부르는 줄들
        lines = [ln for ln in body.split('\n') if 'scripts/' + f in ln]
        if not lines:
            continue                 # 실행기가 안 부르는 스크립트는 묻지 않는다
        for ln in lines:
            after = ln.split('scripts/' + f, 1)[1]
            if re.search(r'https?://|\$PORT|\$\{?BC_PORT', after):
                called_with.append(f)
            else:
                called_bare.append(f)
                missing.append('%s — 실행기가 **주소를 안 넘긴다**: %s'
                               % (f, ln.strip()[:90]))

    print('base URL 을 받는 스크립트 %d개 · 실행기가 주소를 넘기는 호출 %d개'
          % (len(wants), len(called_with)))
    for f in wants:
        mark = '주소 넘김' if f in called_with else (
            '◀ 맨몸 호출' if f in called_bare else '실행기가 안 부른다')
        print('     %-34s %s' % (f, mark))

    if len(wants) < 3:
        print('◀ 자체검사: base URL 을 받는 스크립트가 %d개뿐 — 글을 못 읽고 있다'
              % len(wants))
        return 1
    if missing:
        for m in missing:
            print('  ◀ ' + m)
        print('◀ 포트를 바꾸면 이 검사들은 아무것도 재지 못한다 '
              '(A-774 에서 실측: 잰 것 0개)')
        return 1
    print('통과 — 주소를 받는 검사 모두가 실행기에서 주소를 받는다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
