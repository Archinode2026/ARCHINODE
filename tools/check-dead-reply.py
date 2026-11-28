#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""막힌 길로 안내하는 메일 문구 검사  (A-737, 2026-11-28)

보내는 메일의 FROM 은 `noreply@archinodekr.com` 이고, `firestore.rules` 의
`mailKeysOk()` 는 `to`·`message`·`createdAt` 세 키만 허용한다(A-569). 그래서
`replyTo` 를 담을 수 없다 — **손님이 회신하면 아무 데도 닿지 않는다.**

그런데 메일 본문 세 곳이 「본 메일로 회신 주세요」라고 안내하고 있었다
(브론즈 62차 B62-1). 가장 나쁜 쪽은 `admin/bim-requests.html` 이었다 —
샘플·기술사양·RFQ 로 가는 **다음 영업 단계 전체**가 회신에 걸려 있었다.

★ 두 방향으로 본다 (A-731 의 교훈 — 한 방향만 보는 검사는 반만 지킨다):
  (1) 메일을 쓰는 파일의 **코드**에 회신 안내 문구가 없어야 한다.
  (2) 규칙이 `replyTo` 를 여전히 막고 있어야 한다. 누군가 나중에 `replyTo` 를
      열면 (1)은 더 이상 문제가 아니므로, 이 검사는 스스로 비켜야 한다.
      규칙이 열렸는데 이 검사가 그대로면 고칠 수 있는 것을 못 고치게 막는다.

★ 주석은 보지 않는다. 왜 뺐는지 적으려면 문구를 인용해야 하는데, 그걸 금지하면
  설명을 쓸 수 없다. A-726·727·731·737 에서 내 주석이 내 검사를 네 번 깼다.
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {'.git', 'node_modules', 'docs', 'tests', '.netlify', 'dist'}

# 메일 본문에서 손님에게 답장하라고 안내하는 꼴
PHRASES = [
    ('본 메일로 회신', 'ko'),
    ('이 메일로 회신', 'ko'),
    ('본 메일에 답장', 'ko'),
    ('reply to this email', 'en'),
    ('reply to this e-mail', 'en'),
    ('replying to this email', 'en'),
    ('reply directly to this', 'en'),
]


def strip_comments(src, is_html):
    """주석을 지운다. ★ HTML 은 `<script>` 안쪽만 — 전역으로 `/* */` 를 지우면
    속성값의 `image/*` 가 블록 주석을 열어 파일을 삼킨다(A-727 가 그렇게 깨졌다)."""
    if is_html:
        s = re.sub(r'<!--[\s\S]*?-->', ' ', src)

        def inner(m):
            b = re.sub(r'/\*[\s\S]*?\*/', ' ', m.group(2))
            b = re.sub(r'(?m)^\s*//.*$', ' ', b)
            return m.group(1) + b + m.group(3)
        return re.sub(r'(<script\b[^>]*>)([\s\S]*?)(</script\s*>)', inner, s)
    s = re.sub(r'/\*[\s\S]*?\*/', ' ', src)
    return re.sub(r'(?m)^\s*//.*$', ' ', s)


def reply_to_is_blocked():
    """(2) 규칙이 아직 `replyTo` 를 막고 있는가. 막고 있으면 True."""
    p = os.path.join(ROOT, 'firestore.rules')
    if not os.path.exists(p):
        return None
    src = io.open(p, encoding='utf-8').read()
    src = re.sub(r'(?m)^\s*//.*$', ' ', src)
    m = re.search(r"message\.keys\(\)\.hasOnly\(\[([^\]]*)\]\)", src)
    if not m:
        return None
    keys = re.findall(r"'([^']+)'", m.group(1))
    return 'replyTo' not in keys, keys


def main():
    blocked = reply_to_is_blocked()
    if blocked is None:
        print('실패: `firestore.rules` 에서 `message.keys().hasOnly([...])` 를 못 찾았다 — '
              '규칙 꼴이 바뀌었으면 이 검사도 같이 고쳐야 한다')
        return 1
    is_blocked, keys = blocked
    if not is_blocked:
        print('건너뜀: 규칙이 이제 `replyTo` 를 허용한다(message 키: %s). '
              '회신 안내는 더 이상 막힌 길이 아니므로 이 검사는 비킨다. '
              '다만 메일을 보내는 쪽이 실제로 `replyTo` 를 채우는지는 따로 봐야 한다.'
              % ', '.join(keys))
        return 0

    hits = []
    nfile = 0
    for dp, dn, fn in os.walk(ROOT):
        dn[:] = [d for d in dn if d not in SKIP_DIRS]
        for f in fn:
            if not f.endswith(('.html', '.js')):
                continue
            rel = os.path.relpath(os.path.join(dp, f), ROOT).replace(os.sep, '/')
            try:
                src = io.open(os.path.join(dp, f), encoding='utf-8').read()
            except Exception:
                continue
            nfile += 1
            code = strip_comments(src, rel.endswith('.html'))
            low = code.lower()
            for ph, lang in PHRASES:
                needle = ph if lang == 'ko' else ph.lower()
                start = 0
                while True:
                    i = (low if lang == 'en' else code).find(needle, start)
                    if i < 0:
                        break
                    start = i + 1
                    line = code.count('\n', 0, i) + 1
                    hits.append((rel, line, ph))

    if hits:
        print('실패: 회신하라고 안내하는 문구 %d곳 — FROM 은 noreply@ 이고 '
              '규칙이 replyTo 를 막는다(message 키: %s). 회신은 아무 데도 닿지 않는다.'
              % (len(hits), ', '.join(keys)))
        for rel, line, ph in hits:
            print('  %s:%d  「%s」' % (rel, line, ph))
        print('  → office@archinode.org 로 메일 달라고 적는다.')
        return 1

    print('통과: 메일 본문이 회신하라고 안내하지 않는다 '
          '(검사한 쪽 %d개 · 금지 문구 %d종 · 주석은 보지 않는다)' % (nfile, len(PHRASES)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
