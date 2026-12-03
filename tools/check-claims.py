# -*- coding: utf-8 -*-
"""숫자 대장 — 공개 쪽의 규모·비율·최상급 주장에 **출처가 있는지** 본다
   (검사 101번째, A-817, 2026-12-03)

★ 왜 있나: 2026-12-02 하루에 같은 실수를 **세 번** 했다.
   · 11-12  `USD 48B` 를 두고 「**인용한 사실입니다**」 — 인용처가 우리 자신이었다
   · 12-02 아침 `50,000` 등록 건축사를 hero 로 올리고 「**지어낸 수가 아니다**」
   · 12-02 저녁 「— ARCHINODE Market Research, 2026」 — **그런 조사는 없었다**
   세 번 같은 모양이면 고칠 자리는 주의력이 아니라 **규율**이다(A-760 과 같은 판단).

☆ 첫 판을 짜고 나서 **이 검사기가 정작 그 셋을 못 잡는다**는 것을 알았다 —
  `50,000+` 는 `<h2>50,000<span>+</span></h2>` 로 **마크업 안**에 있었고, 지어낸
  인용의 출처는 `<cite>` 였다. `data-en` 속성만 보면 둘 다 안 보인다. 그래서
  **속성과 함께 h1·h2·h3·cite·blockquote 의 글자도** 본다. 검사기를 믿기 전에
  **그 검사기가 과거의 그 건을 잡는지 확인한다**(A-808 의 교훈).

☆☆ 넓게 잡지 않는다. 공개 글의 모든 숫자에 울면 문구 하나 고칠 때마다 울고,
  그러면 아무도 안 보는 검사가 된다(A-618). 그래서
  ㄱ) 세면 나오는 것·우리가 정한 값·글 안에 조문이 있는 것은 아예 안 본다
  ㄴ) **매거진 기사에 실제로 들어 있는 문장은 넘긴다** — 기사 제목·발췌가
     목록 쪽에 실리는 것은 영업 주장이 아니라 저널리즘이다. 「목록 쪽을
     건너뛴다」가 아니라 「그 글이 기사 안에 있는지 확인한다」로 가른다.
  ㄷ) 대장의 **열쇠**로 맞춘다 — 문장을 다듬어도 열쇠가 남으면 통과한다.
     한 줄에 열쇠를 여러 개 `;` 로 적을 수 있다(영문·국문이 다른 말일 때).

☆☆☆ 두 방향으로 운다:
  ① 공개 쪽에 주장이 있는데 대장에 줄이 없다 → 등록 안 된 새 주장
  ② 대장 줄의 출처가 비었다 / `확인대기` 인데 기한이 없거나 지났다
  ②가 중요하다 — 출처 없이 줄만 적어 두면 대장이 알리바이가 된다.
"""
import datetime
import html
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER = os.path.join(ROOT, 'docs', '숫자-대장.md')
SKIP_DIRS = {'admin', 'brand-portal', 'auth', 'node_modules', '.git', 'docs',
             'archi-diary', 'tools', 'scripts', 'assets', 'netlify', 'downloads'}
# 저널리즘이 사는 곳 — 여기 글은 영업 주장이 아니다
EDITORIAL_DIRS = ('magazine', 'trend-report')
# ☆ 목록 쪽 둘도 저널리즘이다. 기사 **요약**이 실리는데 본문과 글자가 달라서
#   「기사 안에 있나」 로는 안 걸러진다. 그래서 쪽째로 넘긴다.
#   ★ 이 검사기가 **안 보는 것**: 이 두 쪽에 영업 주장이 섞여 들어오면 못 잡는다.
#     목록 쪽은 기사 카드만 싣는 자리이므로 받아들이는 위험이고, 여기 적어 둔다
#     (A-530 의 교훈 — 검사기는 **무엇을 안 보는지**를 적어 둬야 한다).
EDITORIAL_PAGES = ('magazine.html', 'trend-report.html')

TODAY = datetime.date.today()

# ☆☆ 브론즈 75차(3-A·3-B·3-C)가 이 자리의 구멍 셋을 찾았다 — `premier`(101쪽의
#   푸터!) · `finest` · `fastest way` 를 다 빠뜨렸다. 최상급을 **낱말 목록**으로
#   세면 늘 빠뜨린다. 그래서 「최상급을 만드는 꼴」로 센다:
#     ㄱ) 최상급 접미사 -est 가 붙은 낱말 (finest · fastest · largest …)
#     ㄴ) premier · leading · foremost · definitive 처럼 1등을 뜻하는 낱말
#     ㄷ) the only · no.1 · unmatched · unrivalled
#   ★ 그래도 다 못 센다. 못 세는 것이 있다는 사실 자체를 적어 둔다 — 이 검사가
#     통과하는 것은 「최상급이 없다」가 아니라 「**아는 꼴의 최상급이 없다**」다.
SUPER = re.compile(
    r"\b(?:finest|fastest|largest|biggest|greatest|best|highest|widest|broadest)\b"
    r"|\bpremier\b|\bforemost\b|\bpre-?eminent\b|\bdefinitive\b"
    r"|\bunmatched\b|\bunrivall?ed\b|\bunparalleled\b"
    r"|\bthe only\b|\bno\.? ?1\b|\bbest-in-class\b|\bworld'?s\b"
    r"|\ball in one place\b"
    r"|세계 최|국내 최|한국 최|국내 1위|한국 1위|세계 유일|국내 유일"
    r"|가장 빠르|가장 많|가장 큰|가장 좋|비교할 수 없|1위 브랜드|\d+위에 올랐"
    r"|연속 1위|으뜸|제일 ", re.I)

# 숫자 주장: 규모·비율. **맨 연도(1999·2026)는 주장이 아니다.**
NUM = re.compile(
    r"\b\d[\d,\.]*\s?(?:million|billion|trillion|percent)\b"
    r"|\d[\d,\.]*\s?%"
    r"|\b(?:USD|KRW|EUR)\s?\d[\d,\.]*\s?[BMK]?\b"
    r"|\d[\d,]*\s?(?:만|억|조)\s?(?:원|명|개|호|㎡)?\b"
    r"|\b\d{1,3}(?:,\d{3})+\+?\b"          # 13,222 · 1,910 — 쉼표가 있으면 연도가 아니다
    r"|\b\d{5,}\+?\b"                      # 50000 · 35000
    # ★ A-834: 「숫자+플러스」 꼴이 **사각지대였다.** `about.html` 통계 띠의
    #   「50+ 국가」가 `<h3>` 안에 있어 보는 자리였는데도, 쉼표도 `%` 도 단위도
    #   없어서 위 어느 갈래에도 안 걸렸다 — 승인 브랜드 0개인데 「50개국」이
    #   출처 없이 공개돼 있었다. `+` 는 **그 자체로 주장의 모양**이다(「이상」).
    r"|\b\d+\s?\+"                        # 50+ · 13+ · 100 +
    # ★ A-839: **경력·연수 주장**도 수다. 「10년 이상」이 대장에 등록돼 있는데
    #   `NUM` 의 어느 갈래에도 안 걸렸다 — 쉼표도 `%` 도 단위(만·억·조·명)도 없고
    #   다섯 자리도 아니다. 경력은 **출처가 필요한 전형적인 주장**이라 따로 본다.
    #   좁게 센다(「이상·경력·차」가 붙은 꼴만) — 그냥 「2026년」까지 세면 기사와
    #   법조문에서 소리만 커진다.
    r"|\b\d+\s?년\s?(?:이상|경력|차)"
    r"|\b\d+\+?\s?(?:years?|yrs?)\s?(?:of|\+)?"
    r"|\d[\d,]*\s?(?:명|개사)\b", re.I)

NOISE = re.compile(
    r"All rights reserved|모든 권리 보유|&copy;|©"
    r"|Last updated|마지막 수정"
    r"|EUR ?\d|€ ?\d|\d+ ?(?:개월|months?) ?(?:무료|free)|무료입니다|First 3 Months"
    r"|\d+\s?(?:개)?\s?(?:카테고리|categories)|\d+개 세부|\d+ subcategor"
    r"|Open at full size|\d+ ?x ?\d+"
    r"|제\s?\d+(?:~\d+)?조|시행령|시행규칙|\bAct\b|Enforcement Rule|이용약관"
    r"|보유 기간|How long:|business days|영업일"
    r"|\b1372\b|소비자상담센터|한국소비자원"
    r"|\d+ ?(?:px|ms|KB|MB|MiB)\b")

# ★★ A-822(2026-12-03, 승리님 결정) — **모든 서비스는 프로젝트 단위다.**
#   「우리 사이트에서 시간당 금액을 받는 서비스는 없어 다 프로젝트 단위야.」
#   그 전날 내가 모집 자료에 「per hour」를 적었다 — 승리님이 말한 시간당
#   100유로는 **내가 원가를 따져 물은 질문의 답**이었고 고객 가격이 아니었다.
#   내부 계산을 고객 값으로 옮겨 적는 일은 숫자가 틀린 것(A-815)·출처를 지어낸
#   것(A-816)과 같은 뿌리다: **내가 적은 것이 어디서 왔는지 안 따진 것.**
#   그래서 공개 쪽에 시간당 요금이 들어오면 운다. 숫자나 통화가 가까이
#   있을 때만 센다 — 「시간 단위로 바뀐다」 같은 보통 말에는 울지 않는다.
HOURLY = re.compile(
    r'(?:시간당|시간 ?단위 ?요금|per hour|an hour|hourly rate|/ ?hr\b)'
    r'[^.。\n]{0,24}(?:[$€₩]|USD|EUR|KRW|\d)'
    r'|(?:[$€₩]\s?[\d,]+|(?:USD|EUR|KRW)\s?[\d,]+|\d[\d,]*\s?(?:원|만원))'
    r'[^.。\n]{0,24}(?:시간당|per hour|an hour|hourly|/ ?hr\b)', re.I)

ATTR = re.compile(r'data-(?:en|ko)(?:-html)?="([^"]{20,})"')
# ★★ 브론즈 75차(3-B)가 찾은 더 큰 구멍: **`<meta>` 의 `content` 를 안 봤다.**
#   그게 **구글 검색 결과와 공유 카드에 그대로 뜨는 글**이다 — 쪽을 열지 않아도
#   먼저 읽힌다. A-816 이 og:description 에서 USD 48B 를 걷은 바로 그 칸인데,
#   같은 날 만든 이 검사기가 그 칸을 안 보고 있었다. 「고친 자리를 검사기가
#   보는지」를 확인하지 않은 것이다(A-808 을 또 어겼다).
META = re.compile(
    r'<meta[^>]+(?:name|property)="(?:description|og:description|og:title|'
    r'twitter:description|twitter:title)"[^>]*content="([^"]{20,})"', re.I)
# ★★ 출처를 말하는 글은 **숫자가 없어도** 주장이다. 2026-12-02 에 찾은 가장 심한
#   것이 「— ARCHINODE Market Research, 2026」 였는데(그런 조사는 없다), 숫자가
#   맨 연도뿐이고 최상급도 없어서 첫 판의 검사기가 **못 잡았다**. 만든 검사기가
#   만든 까닭을 못 잡으면 만든 의미가 없다(A-808). 그래서 따로 본다.
CITATION = re.compile(
    r"Source\s*:|출처\s*:|자료\s*:|According to\b|에 따르면"
    r"|Research,? ?20\d\d|조사,? ?20\d\d|Survey,? ?20\d\d|Report,? ?20\d\d")
# ★ 마크업 안의 글자도 본다 — `50,000+` 는 여기 있었다
TAGTEXT = re.compile(r'<(h1|h2|h3|cite|blockquote)\b[^>]*>(.*?)</\1>', re.S | re.I)
CITE_TAG = re.compile(r'<cite\b[^>]*>(.*?)</cite>', re.S | re.I)
STRIP = re.compile(r'<[^>]+>')


def pages():
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames
                       if d not in SKIP_DIRS and not d.startswith('.')]
        for fn in sorted(filenames):
            if fn.endswith('.html'):
                full = os.path.join(dirpath, fn)
                yield os.path.relpath(full, ROOT).replace(os.sep, '/')


def editorial_text():
    """매거진·트렌드리포트 **기사 본문**을 모은다. 목록 쪽에 실린 제목·발췌가
       기사 안에 있는지 확인하는 데 쓴다 — 저널리즘과 영업 주장을 가르는 자리.

    ★ 첫 판은 기사 파일을 **통째로** 모았고, 그래서 기사 쪽에도 붙어 있는
      **공용 꼬리말**까지 「저널리즘」이 됐다. 그 바람에 101쪽에 있는
      「The premier gateway…」가 조용히 통과했다(브론즈 75차 3-A 가 손으로
      찾았다 — 검사기가 아니라 사람이). 그래서 `<head>` 와 `<!-- FOOTER -->`
      **뒤**를 잘라 낸다: 기사 본문만 저널리즘이고, 모든 쪽에 같이 붙는
      껍데기는 저널리즘이 아니다.
    ☆ 배운 것: 「A 에 있으면 넘긴다」는 면제는, **A 에 무엇이 들어 있는지**를
      세어 본 뒤에만 안전하다. 안 세면 면제가 구멍이 된다.
    """
    buf = []
    for d in EDITORIAL_DIRS:
        base = os.path.join(ROOT, d)
        if not os.path.isdir(base):
            continue
        for fn in sorted(os.listdir(base)):
            if not fn.endswith('.html'):
                continue
            body = io.open(os.path.join(base, fn), encoding='utf-8').read()
            for marker in ('<!-- FOOTER -->', '<footer', 'class="footer-grid"'):
                cut = body.find(marker)
                if cut != -1:
                    body = body[:cut]
                    break
            head = body.find('</head>')
            if head != -1:
                body = body[head:]
            buf.append(body)
    return '\n'.join(buf)


CELL = re.compile(r'(?<!\\)\|')


def split_row(line):
    """표 한 줄을 칸으로 가른다.

    ★ `\|` 를 **escape 로 읽어야** 한다 — 출처 칸에 `grep -v x \| wc -l` 같은
      명령이 들어 있으면 그냥 `split('|')` 은 칸을 8개로 쪼개고, 그러면 그 줄이
      **조용히 버려진다.** 처음 판에서 실제로 10줄 중 9줄만 읽혔고, 버려진 줄은
      아무 말도 하지 않았다. 검사기가 자기 자료를 조용히 잃는 것이 검사기가
      틀리는 것보다 나쁘다 — 통과가 「봤다」를 뜻하지 않게 되기 때문이다.
    """
    inner = CELL.split(line.strip().strip('|'))
    return [c.strip().replace('\\|', '|') for c in inner]


def read_ledger():
    if not os.path.exists(LEDGER):
        return None, []
    rows = []
    malformed = []
    lines = io.open(LEDGER, encoding='utf-8').read().split('\n')
    # ☆ 대장 표는 `| 열쇠 |` 머리글로 시작한다. 그 **위**에도 표가 있다(왜 이
    #   파일이 있는지 설명하는 3칸 표) — 머리글을 찾아 그 아래만 읽는다.
    #   아무 `|` 줄이나 읽으면 설명 표를 「망가진 대장 줄」로 잘못 운다.
    start = None
    for n, line in enumerate(lines, 1):
        if line.startswith('| 열쇠 |'):
            start = n
            break
    if start is None:
        return None, ['`docs/숫자-대장.md` 에 `| 열쇠 |` 머리글이 없다 — '
                      '이 검사는 그 머리글 아래를 대장 표로 읽는다']
    for n, line in enumerate(lines[start:], start + 1):
        if not line.startswith('|'):
            continue
        cells = split_row(line)
        if cells and set(cells[0]) <= set('-: '):
            continue
        if len(cells) != 6:
            # ☆ 버리지 **않고** 말한다
            malformed.append('docs/숫자-대장.md:%d — 칸이 6개가 아니라 %d개다. '
                             '칸 안에 파이프를 쓰려면 `\\|` 로 적어라 (지금 글: %s…)'
                             % (n, len(cells), line.strip()[:60]))
            continue
        key, where, kind, claim, source, due = cells
        rows.append({'열쇠': [k.strip() for k in key.split(';') if k.strip()],
                     '쪽': where, '종류': kind, '주장': claim,
                     '출처': source, '기한': due, '줄': n})
    return rows, malformed


def check_rows(rows):
    bad = []
    KINDS = {'시장', '내부', '법', '우리값', '경험', '포부', '확인대기'}
    for r in rows:
        at = 'docs/숫자-대장.md:%d  열쇠 `%s`' % (r['줄'], ' ; '.join(r['열쇠']))
        if r['종류'] not in KINDS:
            bad.append('%s — 종류 `%s` 가 정해진 일곱이 아니다 (%s)'
                       % (at, r['종류'], ' · '.join(sorted(KINDS))))
        if len(r['출처']) < 10:
            bad.append('%s — **출처 칸이 비었다.** 출처 없이 줄만 적으면 이 대장이 '
                       '알리바이가 된다' % at)
        if r['종류'] == '시장' and 'http' not in r['출처']:
            bad.append('%s — 종류가 `시장` 인데 출처에 URL 이 없다' % at)
        if r['종류'] == '확인대기':
            if not re.match(r'^\d{4}-\d{2}-\d{2}$', r['기한']):
                bad.append('%s — `확인대기` 인데 기한이 없다. 기한 없는 예외는 '
                           '영구 면제가 된다 (A-732)' % at)
            else:
                due = datetime.date(*(int(x) for x in r['기한'].split('-')))
                if due < TODAY:
                    bad.append('%s — **기한 %s 이 지났다.** 근거를 대거나, 그 문장을 '
                               '공개 쪽에서 걷어라' % (at, r['기한']))
    return bad


def unesc(s):
    """HTML 엔티티를 풀어서 본다.

    ★ `world&#x27;s finest` 는 `world's finest` 와 **같은 말**인데 글자로는 다르다.
      풀지 않으면 열쇠가 안 맞고, 더 나쁘게는 `&euro;10` 같은 값이 `€10` 규칙을
      빠져나간다. 엔티티로 숨은 주장은 숨은 채로 손님에게 보인다.
    """
    return html.unescape(s)


def candidates(text):
    """한 쪽에서 주장 후보를 뽑는다 — 속성과 마크업 글자 양쪽에서."""
    text = re.sub(r'<!--.*?-->', lambda m: '\n' * m.group(0).count('\n'),
                  text, flags=re.S)
    lines = text.split('\n')
    for n, line in enumerate(lines, 1):
        for claim in ATTR.findall(line):
            yield n, unesc(claim)
        for claim in META.findall(line):
            yield n, unesc(claim)
    for m in TAGTEXT.finditer(text):
        inner = STRIP.sub('', m.group(2))
        inner = re.sub(r'\s+', ' ', unesc(inner)).strip()
        if inner:
            yield text.count('\n', 0, m.start()) + 1, inner


def main():
    rows, malformed = read_ledger()
    if rows is None:
        print('실패: `docs/숫자-대장.md` 가 없다 — 이 검사는 그 파일을 읽는다')
        return 1
    ed = editorial_text()

    unregistered = {}
    seen_keys = set()
    scanned = 0
    # A-839: 열쇠가 **쪽에 글자로 있는지**를 따로 센다 — 「후보로 안 잡힌다」와
    #   「아예 없다」는 다음에 할 일이 다르다(앞은 이 검사의 사각지대, 뒤는 걷힌 것).
    all_public_text = []
    for rel in pages():
        if rel.split('/')[0] in EDITORIAL_DIRS or rel in EDITORIAL_PAGES:
            continue
        text = io.open(os.path.join(ROOT, rel), encoding='utf-8').read()
        scanned += 1
        # ★★ A-839: **주석을 걷고 모은다.** 처음엔 날글을 그대로 넣었더니,
        #   걷힌 문장을 **설명하는 주석**(「A-823 이 이 최상급을 걷었다」 같은 줄)
        #   때문에 그 열쇠가 「쪽에 있다」로 셌다 — 정반대로 틀린 말이 된다.
        #   이 세션에서 주석에 속은 네 번째 자리다(A-827 블록 주석 끊김 ·
        #   A-835 검증 스크립트 · A-838 안내문 · 여기). 규칙은 하나다:
        #   **세기 전에 주석을 걷어라.**
        all_public_text.append(unesc(re.sub(r'<!--[\s\S]*?-->', ' ', text)))
        # `<cite>` 는 숫자가 없어도 전부 후보다 — 출처를 말하는 자리이므로
        cites = set()
        for cm in CITE_TAG.finditer(re.sub(r'<!--.*?-->', '', text, flags=re.S)):
            inner = re.sub(r'\s+', ' ', unesc(STRIP.sub('', cm.group(1)))).strip()
            if inner:
                cites.add(inner)
        for n, claim in candidates(text):
            # ★ 시간당 요금은 **잡음 걸러내기보다 먼저** 본다. `NOISE` 는
            #   `EUR ?\d` 를 「우리가 정한 요금」으로 넘기는데, 시간당 요금은
            #   바로 그 꼴로 들어온다 — 먼저 걸러지면 영원히 안 보인다.
            #   (처음엔 뒤에 뒀고, 깨뜨려 보니 영문 `EUR 100 per hour` 가
            #    조용히 통과했다. 막는 자를 면제 뒤에 두면 막지 못한다.)
            if HOURLY.search(claim):
                unregistered.setdefault(
                    '[시간당 요금] ' + claim, []).append('%s:%d' % (rel, n))
                continue
            if NOISE.search(claim):
                continue
            kinds = []
            if SUPER.search(claim):
                kinds.append('최상급')
            if NUM.search(claim):
                kinds.append('숫자')
            if CITATION.search(claim) or claim in cites:
                kinds.append('출처주장')
            if not kinds:
                continue
            hit = None
            matched_all = []
            for r in rows:
                matched = [key for key in r['열쇠'] if key in claim]
                if matched:
                    matched_all.extend(matched)
                    if hit is None:
                        hit = matched[0]
                    # ★ A-839: **맞은 줄의 형제 열쇠도 함께** 본 것으로 센다.
                    #   전에는 첫 열쇠에서 `break` 해서, 한 문장에 두 수가 든 줄
                    #   (예: 「전체 주택의 27.0%, 전체 아파트의 33.1%」)의 둘째
                    #   열쇠가 **영원히 「안 보이는 열쇠」**로 남았다. 그 목록을 보고
                    #   「주장이 사라졌다」고 읽어 대장 줄을 지우면 공개 쪽의 주장이
                    #   **출처를 잃는다.**
            # ★★ A-839: 한 문장에 **서로 다른 줄의 열쇠**가 들어 있을 수 있다 —
            #   `about.html` 의 미션 한 문장에 「세계 최고」(한 줄)와
            #   「definitive platform」(다른 줄)이 같이 있었다. 줄 하나에서 `break`
            #   하면 다른 줄의 열쇠가 영원히 「안 보인다」로 남는다. **문장에 든
            #   모든 열쇠를 다 센다** — 등록 여부는 어느 한 줄만 맞아도 통과다.
            seen_keys.update(matched_all)
            if not hit:
                unregistered.setdefault(claim, []).append('%s:%d' % (rel, n))

    # ★★ 저널리즘과 **공용 껍데기**를 가른다. 「기사 안에 있으면 넘긴다」만 쓰면
    #   기사 쪽에도 붙어 있는 꼬리말이 저널리즘이 되어, 101쪽에 있는
    #   「The premier gateway…」가 조용히 통과했다(브론즈 75차 3-A 가 사람 손으로
    #   찾았다 — 검사기가 아니라). 그래서 자를 하나 더 둔다:
    #     · 기사 본문에 있고 **몇 쪽에만** 있다 → 기사 제목·발췌다. 넘긴다.
    #     · 기사 본문에 있어도 **여러 쪽에 똑같이** 있다 → 껍데기다. 센다.
    #   마크업 관례(`<!-- FOOTER -->` 가 있는지)에 기대지 않는 것이 요점이다 —
    #   매거진 쪽에는 그 주석이 아예 없었다.
    CHROME_MIN = 8
    for claim in list(unregistered):
        probe = claim[:40]
        if len(probe) >= 20 and probe in ed and len(unregistered[claim]) < CHROME_MIN:
            del unregistered[claim]

    bad = check_rows(rows) + malformed

    if unregistered:
        print('\n등록 안 된 주장 %d건 — `docs/숫자-대장.md` 에 줄을 더하거나, '
              '그 문장을 걷어라:' % len(unregistered))
        for claim, where in unregistered.items():
            more = '' if len(where) == 1 else '  (+%d곳)' % (len(where) - 1)
            print('  · %s%s' % (where[0], more))
            print('      %s' % claim[:170])
    if bad:
        print('\n대장 자신의 문제 %d건:' % len(bad))
        for b in bad:
            print('  · ' + b)

    all_keys = [k for r in rows for k in r['열쇠']]
    stale = [k for k in all_keys if k not in seen_keys]
    print('\n검사함  공개 쪽 %d개 · 대장 %d줄 · 열쇠 %d개 중 %d개가 공개 쪽에서 보인다'
          % (scanned, len(rows), len(all_keys), len(seen_keys)))

    all_public_text = '\n'.join(all_public_text)
    if stale:
        present = [k for k in stale if k in all_public_text]
        gone = [k for k in stale if k not in all_public_text]
        if present:
            print('참고    쪽에는 **있는데** 후보로 안 잡히는 열쇠 — %s' % ', '.join(present))
            print('        → 주장은 **살아 있다.** 이 검사가 그 문장을 후보로 안 집는다는 뜻이다'
                  '(숫자도 최상급도 인용도 아닌 꼴). **대장 줄을 지우지 마라** — '
                  '지우면 공개 쪽의 주장이 출처를 잃는다. 이것이 이 검사가 **못 보는 자리**다')
        if gone:
            print('참고    어느 공개 쪽에도 **없는** 열쇠 — %s' % ', '.join(gone))
            print('        → 문장을 걷었거나 비공개 쪽으로 옮겼을 수 있다. 대장 줄의 비고를 '
                  '확인하라(걷은 것은 그렇게 적혀 있다)')
        print('        (둘 다 이것만으로는 울지 않는다)')

    n = len(unregistered) + len(bad)
    if n:
        print('\n숫자 대장 — 어긋난 것 %d건' % n)
        return 1
    print('숫자 대장 — 공개 쪽의 주장 전부가 출처를 달고 있다 (대장 %d줄)' % len(rows))
    return 0


if __name__ == '__main__':
    sys.exit(main())
