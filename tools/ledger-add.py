#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""검수대장에 한 줄 더한다 — **칸 수를 손으로 세지 않는다** (A-760, 2026-12-01)

★ 왜 있나: 오늘 하루에 줄을 적으면서 **칸 수를 세 번 틀렸다**(12칸을 적고
  13 필드 못에 걸렸다). 쓰기 전에 걸렸으니 자료는 안 깨졌지만, 그때마다 글을
  다시 쓰고 다시 붙였다 — 같은 실수를 세 번 하면 **고치는 자리가 사람이 아니라
  도구**다. 머리글에서 칸 이름을 읽어 **개수를 맞추고**, `|` 를 escape 하고,
  13 필드 못을 박아 준다.

쓰기 (stdin 으로 JSON 11칸):
    python3 -I tools/ledger-add.py <<'J'
    {"번호":"A-761", "등록일":"2026-12-01", "화면":"…", "무엇을 눌렀나":"…",
     "기대":"…", "실제":"…", "문제":"…", "우선":"중", "상태":"확인완료",
     "개발 메모":"…", "이력":"…"}
    J
"""
import io
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER = os.path.join(ROOT, 'docs', '검수대장.md')


def main():
    raw = sys.stdin.read()
    try:
        row = json.loads(raw)
    except ValueError as e:
        print('실패: stdin 이 JSON 이 아니다 — %s' % e)
        return 1

    row_opts = {}
    for k in list(row):
        if k.startswith('allow_'):
            row_opts[k] = row.pop(k)

    text = io.open(LEDGER, encoding='utf-8').read()
    lines = text.split('\n')
    heads = [l for l in lines if l.startswith('| 번호 |')]
    if not heads:
        print('실패: 머리글 줄(`| 번호 |`)을 못 찾았다')
        return 1
    cols = [c.strip() for c in heads[0].strip().strip('|').split('|')]

    missing = [c for c in cols if c not in row]
    extra = [k for k in row if k not in cols]
    if missing or extra:
        if missing:
            print('실패: 빠진 칸 %d개 — %s' % (len(missing), ', '.join(missing)))
        if extra:
            print('실패: 머리글에 없는 칸 %d개 — %s' % (len(extra), ', '.join(extra)))
        print('   머리글의 칸 %d개: %s' % (len(cols), ' | '.join(cols)))
        return 1

    # ★ B68-10(브론즈 68차): escape 와 못이 **같은 가정**을 공유해서, 값이 진짜로
    #   `\|`(역슬래시+파이프)를 담으면 둘 다 조용히 지나간다 — 57행의 `(?<!\\)` 가
    #   건너뛰고 자기검사도 같은 정규식으로 쪼개므로 「13 필드」를 세고 통과시킨다.
    #   결과는 표가 깨지는 것이 아니라 **값의 왜곡**이다: GFM 이 표 칸의 `\|` 를
    #   「탈출한 파이프」로 읽어 `|` 로 그린다. 그래서 `&\|amp;` 라고 적으면 화면에
    #   `&|amp;` 가 뜬다 — A-761 줄에서 **실제로 여섯 곳이 그렇게 깨졌다**(B68-9).
    #   아이러니하게 그 줄의 주제가 「엔티티가 조용히 바뀌면 안 된다」였다.
    #   ☆ 정규식을 적는 자리(`grep 'a\|b'`)는 진짜로 필요하다 — 그래서 막지 않고
    #     **보여 주고 옵트인**을 요구한다. 「경고를 찍고 넘어가면 아무도 안 읽는다」
    #     (A-382·A-733 의 교훈)이므로 기본값은 **실패**다.
    suspicious = []
    for c in cols:
        raw_v = str(row[c])
        for m in re.finditer(r'.{0,24}\\\|.{0,24}', raw_v):
            suspicious.append('%s: …%s…' % (c, m.group(0)))
    if suspicious and not row_opts.get('allow_escaped_pipe'):
        print('실패: 값 안에 `\\|`(역슬래시+파이프)가 %d곳 있다. GFM 은 그것을 `|` 로 '
              '그리므로 **적은 글자와 다른 것이 보인다**(B68-9 에서 실제로 깨졌다):'
              % len(suspicious))
        for x in suspicious[:8]:
            print('  ' + x)
        print('  → 엔티티를 보이려면 역따옴표 안에서 `&amp;` 처럼 적어라(코드 칸은 '
              '엔티티를 글자로 그린다). 정규식을 적는 것이 **맞다면** JSON 에 '
              '`"allow_escaped_pipe": true` 를 더해라.')
        return 1

    vals = []
    for c in cols:
        v = ' '.join(str(row[c]).split())          # 줄바꿈을 눕힌다 — 표가 깨진다
        v = re.sub(r'(?<!\\)\|', r'\\|', v)        # ★ 본문의 `|` 는 escape (전에 두 번 깨졌다)
        vals.append(' ' + v + ' ')
    line = '|' + '|'.join(vals) + '|'

    n = len(re.split(r'(?<!\\)\|', line))
    if n != len(cols) + 2:
        print('실패: [자기검사] 필드가 %d개다(%d 이어야 한다)' % (n, len(cols) + 2))
        return 1

    nums = [i for i, l in enumerate(lines) if re.match(r'^\| A-\d{3} ', l)]
    if not nums:
        print('실패: 기존 A-NNN 줄을 못 찾았다')
        return 1
    if ('| %s ' % row['번호']) in text:
        print('실패: %s 가 이미 있다' % row['번호'])
        return 1
    lines.insert(nums[-1] + 1, line)
    io.open(LEDGER + '.tmp', 'w', encoding='utf-8').write('\n'.join(lines))
    os.replace(LEDGER + '.tmp', LEDGER)
    print('%s 적음 — 칸 %d개 · 대장 %d줄'
          % (row['번호'], len(cols), sum(1 for l in lines if re.match(r'^\| A-\d{3} ', l))))
    return 0


if __name__ == '__main__':
    sys.exit(main())
