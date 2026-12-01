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
