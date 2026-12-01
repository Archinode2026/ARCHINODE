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
# ★★ B71-7(청동 71차): 처음 꼴은 **기본값이 있는 한 가지**만 봤다
#   (`base = sys.argv[1] if len(sys.argv) > 1 else '…'`). 그래서 기본값 없이
#   `base = sys.argv[1].rstrip('/')` 로 받는 셋을 **눈 밖에 두고** 「4개」라고
#   찍었다 — A-777 의 머리글이 세운 보증이 셋에 대해 성립하지 않았고,
#   A-764 의 교훈(무엇을 셌는지 말한다)에 그 숫자 자체가 어긋났다.
#   그 셋은 포트를 바꾼 날 IndexError 로 터지므로 조용하지는 않지만,
#   **실행기가 주소를 넘기는지**는 여전히 물어야 한다.
WANTS_BASE = re.compile(
    r"(?:BASE|base)\s*=\s*\(?\s*sys\.argv\[1\]")


def main():
    if not os.path.exists(RUNNER):
        print('◀ 자체검사: 실행기를 못 찾았다')
        return 1
    runner = io.open(RUNNER, encoding='utf-8').read()
    # 주석을 걷는다 — 머리글의 쓰기 예시가 호출로 세이면 안 된다
    body = re.sub(r'^\s*#.*$', '', runner, flags=re.M)

    wants, called_with, called_bare, missing = [], [], [], []
    not_called = []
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
            # ★ B71-7ㄴ: 전에는 **아무 말 없이** 건너뛰었다. 같은 저장소의
            #   check-bottom-overlays.py 는 「묻지 않음: …」을 적어 두는데
            #   이쪽은 적지 않아, 「약속만 한 검사」를 잡으려 만든 커밋에서
            #   같은 모양이 남았다.
            not_called.append(f)
            continue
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
    for f in not_called:
        print('     묻지 않음: %s (실행기가 이름으로 부르지 않는다 — '
              '묶음 반복문일 수 있다)' % f)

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
