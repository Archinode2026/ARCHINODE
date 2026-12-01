#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""브라우저가 Storage 규칙보다 더 허용하는가 (A-774, 2026-12-01)

`check-portal-maxlength.py` 가 글자 칸에 묻는 질문을 **파일 업로드**에 묻는다.
규칙은 서버에서 막는다 — 그런데 화면이 더 느슨하면 손님은 **고를 수 있고,
올리다가 막히고**, (A-770 전에는) 아무 말도 듣지 못했다.

실제로 그랬다: `prodImage` 의 `accept` 가 `image/*` 였고 `storage.rules` 는
`image/(jpeg|png|webp)` 만 받는다. 가장 잦은 길이 **아이폰 사진**이다 —
기본이 HEIC 이고 보통 3~8MB 라 형식·용량 두 울타리에 다 걸린다.
화면 글은 처음부터 「JPG · PNG, 최대 5MB」라고 **맞게** 적혀 있었다.

보는 것:
  ㄱ. 규칙의 용량 상한(`underImageLimit`·`underFileLimit`)과 화면의 상수가 같은가
  ㄴ. 규칙의 형식 명단(`isImage`·`isCertFile`)과 화면의 상수·`accept` 가 같은가
  ㄷ. 규칙이 막는 렌더 가능 형식(`notRenderable`)을 화면도 막는가
  ㄹ. `accept` 가 규칙보다 **넓지** 않은가 (`image/*` 같은 와일드카드 금지)

☆ 「같아야 한다」가 아니라 「화면이 더 넓으면 안 된다」를 묻는다 — 화면이 더
  좁은 것은 결함이 아니다(A-765 에서 배운 것과 같은 꼴).
"""
import io, os, re, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RULES = os.path.join(HERE, 'storage.rules')
PORTAL = os.path.join(HERE, 'brand-portal', 'dashboard.html')
# 화면이 쓰는 경로 → 규칙이 요구하는 것
WILDCARD = re.compile(r'[a-z]+/\*')


def read(p):
    """JS 주석까지 걷은 글 — **상수를 읽는 데만** 쓴다."""
    t = read_html(p)
    return re.sub(r'/\*.*?\*/', lambda m: '\n' * m.group(0).count('\n'), t, flags=re.S)


def read_html(p):
    """HTML 주석만 걷은 글 — **태그를 읽는 데** 쓴다.

    ★★ 아홉 번째로 같은 모양에 걸렸다: `accept="image/*"` 안에 **`/*` 가 있다.**
      그래서 JS 주석 걷기가 거기서 주석이 시작된 줄 알고 **태그 뒤를 통째로
      지웠고**, 와일드카드 검사가 조용했다(깨뜨려 보고 알았다). 바로 그 와일드카드를
      찾는 검사기가 그 와일드카드 때문에 눈이 멀었다.
      ☆ 교훈: **걷는 범위는 읽으려는 것에 맞춰야 한다.** 상수는 JS 글이고 태그는
        HTML 글이다 — 한 번에 걷지 않는다.
    """
    t = io.open(p, encoding='utf-8', errors='replace').read()
    return re.sub(r'<!--.*?-->', lambda m: '\n' * m.group(0).count('\n'), t, flags=re.S)


def rule_size(rules, fn):
    m = re.search(r'function\s+' + fn + r'\s*\(\s*\)\s*\{[^}]*?size\s*<\s*([0-9*\s]+)', rules)
    if not m:
        return None
    return eval(m.group(1).strip(), {'__builtins__': {}}, {})


def rule_types(rules, fn):
    """`matches('image/(jpeg|png|webp)')` 같은 꼴에서 형식 목록을 꺼낸다."""
    m = re.search(r'function\s+' + fn + r"\s*\(\s*\)\s*\{[^}]*?matches\s*\(\s*'([^']+)'", rules)
    if not m:
        return None
    pat = unesc(m.group(1))
    pat = re.sub(r'\(;\.\*\)\?$', '', pat)
    return sorted(set(expand_alt(pat)))


def unesc(pat):
    """규칙 글 안의 역슬래시 탈출을 걷는다.

    ★ `storage.rules` 에는 `application/xhtml\\+xml` 처럼 **역슬래시가 둘** 적혀
      있다(JS 문자열 안의 정규식이라). 한 번만 걷으면 토큰에 역슬래시가 남아
      화면 상수와 안 맞고 **거짓failure** 가 난다 — 첫 판이 그랬다.
    """
    return pat.replace('\\\\', '\\').replace('\\+', '+').replace('\\.', '.')


def expand_alt(pat):
    """`(a|b(c|d))` 같은 **중첩 괄호**를 풀어 낱낱의 형식으로 만든다.

    ★ 첫 판은 `^\(?([^()]*)\(([^()]+)\)([^()]*)\)?$` 한 꼴만 읽어
      `isCertFile` 의 `(application/pdf|image/(jpeg|png|webp))` 를 못 풀고
      **멀쩡한 화면을 울렸다.** 괄호는 깊이로 다룬다.
    """
    pat = pat.strip()
    # 바깥을 통째로 감싼 괄호 한 겹 벗기기
    while pat.startswith('(') and pat.endswith(')'):
        d = 0
        whole = True
        for i, c in enumerate(pat):
            if c == '(':
                d += 1
            elif c == ')':
                d -= 1
                if d == 0 and i != len(pat) - 1:
                    whole = False
                    break
        if not whole:
            break
        pat = pat[1:-1].strip()
    # 바깥 깊이의 `|` 로 쪼개기
    parts, d, cur = [], 0, ''
    for c in pat:
        if c == '(':
            d += 1
        elif c == ')':
            d -= 1
        if c == '|' and d == 0:
            parts.append(cur)
            cur = ''
        else:
            cur += c
    parts.append(cur)
    if len(parts) > 1:
        out = []
        for q in parts:
            out.extend(expand_alt(q))
        return out
    # 쪼갤 `|` 가 없다 — 안쪽 괄호 하나를 펼친다
    i = pat.find('(')
    if i < 0:
        return [pat.strip()] if pat.strip() else []
    d, j = 0, i
    while j < len(pat):
        if pat[j] == '(':
            d += 1
        elif pat[j] == ')':
            d -= 1
            if d == 0:
                break
        j += 1
    head, mid, tail = pat[:i], pat[i + 1:j], pat[j + 1:]
    # ★ 괄호 뒤에 `?` 가 붙으면 **선택**이다 — 있는 쪽과 없는 쪽 둘로 펼친다.
    #   첫 판이 `(text|application)/(x-)?javascript` 에서 `x-?javascript` 를
    #   내놓아 멀쩡한 화면을 울렸다.
    opt = tail.startswith('?')
    if opt:
        tail = tail[1:]
    alts = expand_alt(mid)
    if opt:
        alts = alts + ['']
    out = []
    for q in alts:
        out.extend(expand_alt(head + q + tail))
    return out


def js_list(portal, name):
    m = re.search(r'const\s+' + name + r'\s*=\s*\[(.*?)\]', portal, re.S)
    if not m:
        return None
    return sorted(set(re.findall(r"'([^']+)'", m.group(1))))


def js_num(portal, name):
    m = re.search(r'const\s+' + name + r'\s*=\s*([0-9*\s]+);', portal)
    if not m:
        return None
    return eval(m.group(1).strip(), {'__builtins__': {}}, {})


def main():
    if not (os.path.exists(RULES) and os.path.exists(PORTAL)):
        print('◀ 자체검사: storage.rules 또는 포털 화면을 못 찾았다')
        return 1
    rules = read(RULES)
    portal = read(PORTAL)
    bad = []
    seen = 0

    # ── ㄱ 용량 ──
    pairs = [
        ('underImageLimit', 'UP_IMG_MAX', '제품 사진'),
        ('underFileLimit', 'UP_FILE_MAX', '자료 파일'),
    ]
    for fn, const, what in pairs:
        want = rule_size(rules, fn)
        got = js_num(portal, const)
        if want is None:
            bad.append('storage.rules 의 %s() 에서 용량 상한을 못 읽었다' % fn)
            continue
        if got is None:
            bad.append('화면에 %s 상수가 없다 — %s 용량을 브라우저가 안 본다' % (const, what))
            continue
        seen += 1
        if got > want:
            bad.append('%s: 화면 %d > 규칙 %d — **브라우저가 더 허용한다**'
                       % (what, got, want))

    # ── ㄴ 형식 ──
    for fn, const, what in (('isImage', 'UP_IMG_TYPES', '제품 사진'),
                            ('isCertFile', 'UP_CERT_TYPES', '인증서')):
        want = rule_types(rules, fn)
        got = js_list(portal, const)
        if not want:
            bad.append('storage.rules 의 %s() 에서 형식 명단을 못 읽었다' % fn)
            continue
        if got is None:
            bad.append('화면에 %s 상수가 없다' % const)
            continue
        seen += 1
        extra = [x for x in got if x not in want]
        if extra:
            bad.append('%s: 화면이 규칙에 없는 형식을 허용한다 — %s'
                       % (what, ', '.join(extra)))

    # ── ㄷ 렌더 가능 형식 ──
    nr = re.search(r'function\s+notRenderable\s*\(\s*\)\s*\{(.*?)\n    \}', rules, re.S)
    if not nr:
        bad.append('storage.rules 의 notRenderable() 을 못 읽었다')
    else:
        blocked_rule = set()
        body = nr.group(1)
        gm = re.search(r"matches\s*\(\s*'([^']+)'", body)
        if gm:
            pat = unesc(gm.group(1))
            pat = re.sub(r'^\(\?i\)', '', pat)
            pat = re.sub(r'\.\*$', '', pat)
            for tok in expand_alt(pat):
                tok = tok.strip().strip('/')
                if '/' in tok and '*' not in tok:
                    blocked_rule.add(tok)
        got = js_list(portal, 'UP_BLOCKED') or []
        seen += 1
        missing = [x for x in sorted(blocked_rule) if x not in got]
        if missing:
            bad.append('화면이 안 막는 렌더 가능 형식: %s' % ', '.join(missing))

    # ── ㄹ accept 와일드카드 ──
    tags_src = read_html(PORTAL)
    file_tags = re.findall(r'<input[^>]*type="file"[^>]*>', tags_src)
    if len(file_tags) < 3:
        print('◀ 자체검사: type="file" 입력칸이 %d개뿐 — 태그를 못 읽고 있다'
              % len(file_tags))
        return 1
    # 규칙이 형식을 **좁게** 묶는 입력칸은 accept 가 **있어야** 하고 그 명단 안이어야 한다.
    # ★ 처음에는 와일드카드만 봤다. 그래서 `accept` 를 **통째로 떼거나** `*/*` 로
    #   두는 깨뜨리기가 조용했다 — 없는 accept 는 「전부 허용」이라 가장 넓다.
    MUST = {'prodImage': 'isImage', 'certFile': 'isCertFile'}
    for m in re.finditer(r'<input[^>]*type="file"[^>]*>', tags_src):
        tag = m.group(0)
        ident = (re.search(r'id="([^"]+)"', tag) or [None, '?'])[1]
        acc = re.search(r'accept="([^"]*)"', tag)
        raw = acc.group(1) if acc else ''
        if '*' in raw:
            bad.append('입력칸 %s 의 accept 에 와일드카드가 있다(%s) — 규칙은 좁다'
                       % (ident, raw))
            continue
        if ident not in MUST:
            continue
        want = rule_types(rules, MUST[ident]) or []
        if not acc:
            bad.append('입력칸 %s 에 accept 가 없다 — 브라우저가 **전부** 허용한다'
                       '(규칙은 %s 만 받는다)' % (ident, ', '.join(want)))
            continue
        picked = [x.strip().lower() for x in raw.split(',') if x.strip()]
        extra = [x for x in picked if x not in want]
        if extra:
            bad.append('입력칸 %s 의 accept 가 규칙에 없는 형식을 고르게 한다 — %s'
                       % (ident, ', '.join(extra)))
        if not picked:
            bad.append('입력칸 %s 의 accept 가 비어 있다' % ident)

    # ★★ B70-11(청동 70차) — **상수가 쓰이는지도 봐야 한다.** A-774 는
    #   `UP_CERT_TYPES` 를 선언만 하고 아무 데서도 쓰지 않았고, 실제 인증서
    #   문지기는 따로 있던 `CERT_OK` 였다. 즉 이 검사기가 **검사용 가짜 상수**를
    #   보고 통과했고 진짜 문지기는 눈 밖에 있었다. 쓰이지 않는 상수는 울린다.
    # ★ B71-9(청동 71차): `read()` 는 `/* … */` 만 걷는다. 그래서 **`//` 줄 주석과
    #   문자열**의 언급이 사용으로 세여, `// UP_CERT_TYPES 는 …` 한 줄만 적으면
    #   아무도 안 쓰는 상수가 **거짓통과**했다 — B70-11 이 잡으려던 「검사용 가짜
    #   상수」가 주석 한 줄로 되살아나는 길이었다. 둘 다 걷고 센다.
    code_only = re.sub(r'(?m)^\s*//[^\n]*', ' ', portal)
    code_only = re.sub(r'"[^"\n]*"|\'[^\'\n]*\'', ' ', code_only)
    for const in ('UP_IMG_TYPES', 'UP_CERT_TYPES', 'UP_IMG_MAX',
                  'UP_FILE_MAX', 'UP_BLOCKED'):
        uses = len(re.findall(r'\b' + const + r'\b', code_only))
        if uses <= 1:
            bad.append('%s 는 **선언만 되고 쓰이지 않는다** — 검사기를 만족시키는 '
                       '가짜 상수이고 진짜 문지기는 눈 밖에 있다' % const)

    # ★ B70-11: 규칙에는 쓰기 경로가 넷인데 이 검사기는 포털 한 쪽만 읽었다.
    #   `articles/{uid}` 로 올리는 쪽(article-editor.js)도 같은 질문을 받는다.
    ed = os.path.join(HERE, 'brand-portal', 'article-editor.js')
    if os.path.exists(ed):
        e = read(ed)
        seen += 1
        img_want = rule_types(rules, 'isImage') or []
        acc = re.search(r"accept\s*=\s*'([^']*)'", e)
        if not acc:
            bad.append('article-editor.js 에 accept 목록이 없다 — 기사 사진이 '
                       '규칙보다 넓게 골라진다')
        else:
            picked = [x.strip().lower() for x in acc.group(1).split(',') if x.strip()]
            extra = [x for x in picked if x not in img_want]
            if extra:
                bad.append('article-editor.js 의 accept 가 규칙에 없는 형식을 '
                           '고르게 한다 — %s' % ', '.join(extra))
        img_max = rule_size(rules, 'underImageLimit')
        # 압축 **뒤** 크기를 다시 보는지 — 그것이 규칙과 맞물리는 울타리다
        if not re.search(r'blob\.size\s*>\s*5\s*\*\s*1024\s*\*\s*1024', e):
            bad.append('article-editor.js 가 **압축 뒤** 크기를 규칙 상한(%d)과 '
                       '맞춰 보지 않는다' % (img_max or 0))

    print('맞춰 본 울타리 %d개 · 파일 입력칸 %d개' % (seen, len(file_tags)))
    if seen < 5:
        print('◀ 자체검사: 맞춰 본 울타리가 %d개뿐 — 검사기가 글을 못 읽고 있다' % seen)
        return 1
    if bad:
        for b in bad:
            print('  ◀ ' + b)
        return 1
    print('통과 — 브라우저가 Storage 규칙보다 더 허용하지 않는다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
