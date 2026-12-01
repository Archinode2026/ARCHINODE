#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""규칙의 길이 상한이 **폼에도 적혀 있는가** (A-762, 2026-12-01)

브론즈 67차 B67-15 를 보다가 더 넓은 것이 나왔다: 브랜드 포털의 입력칸 **39개에
`maxlength` 가 하나도 없었다.** 규칙은 상한을 걸고 있으니 긴 값은 **서버에서**
거부되는데, 손님에게는 「permission-denied」 같은 알 수 없는 실패로 보인다.

★ A-742 가 「폼 칸 다섯에 `maxlength` 가 하나도 없어 **브라우저도 막아 주지
  않았다**」고 적었다. 그때는 다섯이었고, 포털 쪽은 아무도 세지 않았다.
★ 규칙과 폼에 **같은 수를 두 번 적는 자리**다 — A-498·A-720 이 「값을 두 군데
  적으면 갈라진다」고 적은 그 꼴이다. 그래서 이 검사가 **둘을 맞춰 본다.**
  규칙을 정본으로 보고, 폼의 `maxlength` 가 그것과 **같은 수**인지 묻는다.

☆ 읽기 전용 칸(`readonly`·`disabled`)은 면제다 — 손님이 못 치는 칸이다.
☆☆ 배열 원소 안쪽(`certifications` 의 `name`·`issuer`)은 **규칙이 못 본다**:
  Firestore 규칙에는 반복이 없어 `list[i]` 를 일일이 적어야 하고, 원소 50개 ×
  칸 4개면 규칙 복잡도 한계에 닿는다. 그래서 **폼에서만** 막고, 그 사실을
  `ARRAY_ONLY` 에 까닭과 함께 적어 둔다 — 적어 두면 명부가 되고, 명부는 센다
  (A-734 의 「예외는 수를 세어 둬야 명부로 남는다」).
  그 자리의 최후 방어선은 Firestore 자신의 **문서 1MiB 한계**다.
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# ★ A-768(브론즈 68차 B68-4): 전에는 **포털 한 파일만** 봤다. 그래서 A-762 가
#   포털에만 `maxlength` 를 넣고 **공개 신청서는 그대로 뒀다** — 그런데 A-762 가
#   같은 커밋에서 `internal/contact` 에 `phone <= 50` 을 **새로 만들었다.**
#   즉 그 상한을 넘기는 전화번호를 적은 유럽 브랜드는 신청이 거부되고,
#   A-699 가 적은 덫에 그대로 빠진다: Auth 계정이 **먼저** 만들어지고 → Firestore
#   쓰기가 막혀 성공 화면에 못 가고 → **임시 비밀번호를 한 번도 못 보고** →
#   다시 누르면 `email-already-in-use` → **고아 계정만 남고 영구히 막힌다.**
#   ☆ 울타리를 치면서 **그 울타리에 닿는 폼을 같이 보지 않았다.** A-546 의
#     「틈을 하나 메울 때 같은 모양의 틈이 어디 또 있는지 같이 센다」 그대로다.
FORMS = [
    'brand-portal/dashboard.html',
    'list-your-brand.html',        # 유럽 브랜드가 들어오는 **유일한 문**(A-699)
    'sourcing-inquiry.html',
    'request-consultation.html',
]
PORTAL = os.path.join(ROOT, 'brand-portal', 'dashboard.html')
RULES = os.path.join(ROOT, 'firestore.rules')

# 규칙이 못 보는 자리 — 폼에서만 막는다. 까닭과 기대 상한을 함께 적는다.
ARRAY_ONLY = {
    'certName': (200, 'certifications 는 맵의 배열이다. Firestore 규칙에는 반복이 없어 '
                      '원소마다 길이를 보려면 list[0]..list[49] 를 손으로 적어야 하고 '
                      '복잡도 한계에 닿는다. 최후 방어선은 문서 1MiB 한계'),
    'certIssuer': (200, '위와 같은 자리'),
}


def _func_body(rules, name):
    """규칙 안 `function <name>() { … }` 의 몸통 — **짝 맞는 중괄호까지**

    이름이 아니라 꼴을 앵커로 쓴다. 다음 함수의 이름을 끝 앵커로 박으면
    그 함수의 이름이 바뀔 때 조용히 끊긴다(A-767 에서 실제로 끊겼다).
    """
    m = re.search(r'function\s+' + re.escape(name) + r'\s*\([^)]*\)\s*\{', rules)
    if not m:
        return ''
    depth, i = 0, m.end() - 1
    for j in range(i, len(rules)):
        if rules[j] == '{':
            depth += 1
        elif rules[j] == '}':
            depth -= 1
            if depth == 0:
                return rules[m.end():j]
    return ''


def rule_caps(rules):
    caps = {}
    for m in re.finditer(r"bCap\('([A-Za-z0-9_]+)',\s*(\d+)\)", rules):
        caps[m.group(1)] = int(m.group(2))
    for m in re.finditer(r"get\('koreanDealer', \{\}\)\.get\('([A-Za-z0-9_]+)', ''\)"
                         r"\.size\(\) <= (\d+)", rules):
        caps['koreanDealer.' + m.group(1)] = int(m.group(2))
    # ★ A-767: 전에는 끝 앵커로 **다음 함수의 이름**(`function bcOwnerFieldsOk`)을
    #   박아 뒀다. 그 함수를 `bcChangedOk` 로 바꾸자 슬라이스가 끊겨 상한을 0개로
    #   읽고 **멀쩡한 폼을 결함으로** 보고했다. 이름이 아니라 **꼴**을 앵커로 쓴다 —
    #   「이 함수의 `}` 까지」. ☆ 울어 준 것은 고맙다: 이름을 바꾼 순간 알았다.
    blk = _func_body(rules, 'bcCapsOk')
    for m in re.finditer(r"get\('([A-Za-z0-9_]+)', ''\)\.size\(\) <= (\d+)", blk):
        caps['contact.' + m.group(1)] = int(m.group(2))
    # ★ A-765: `products` 쪽 — 포털 제품 폼. `pCap('name', 200)` 꼴이다.
    #   전에는 `prodName`·`prodDesc` 같은 칸이 「규칙에 상한이 없는 칸」으로 조용히
    #   빠졌다 — 그때는 **정말 없었다**(A-765 가 넣었다). 이제 맞춰 본다.
    pb = _func_body(rules, 'productFieldsWithinLimits')
    for m in re.finditer(r"pCap\('([A-Za-z0-9_]+)',\s*(\d+)\)", pb):
        caps['product.' + m.group(1)] = int(m.group(2))
    # `leads` 쪽 — 포털 인박스가 `brandNote` 를 쓴다
    lb = _func_body(rules, 'leadFieldsWithinLimits')
    for m in re.finditer(r"get\('([A-Za-z0-9_]+)', ''\)\.size\(\) <= (\d+)", lb):
        caps['lead.' + m.group(1)] = int(m.group(2))
    # ★ `<` 꼴도 읽는다 — `subject.size() < 200` 은 **상한 199** 다. 처음엔 `<=` 만
    #   보아서, 이미 정확히 맞춰 둔 `supSubject`(199)·`supBody`(4999)를
    #   「규칙에 상한이 없다」고 보고했다. 꼴 하나를 모르면 멀쩡한 것을 결함으로 만든다.
    for m in re.finditer(r'request\.resource\.data\.([A-Za-z0-9_]+)\.size\(\)\s*(<=?)\s*(\d+)', rules):
        k, op, v = m.group(1), m.group(2), int(m.group(3))
        cap = v if op == '<=' else v - 1
        caps.setdefault('direct.' + k, cap)
        caps['direct.' + k] = min(caps['direct.' + k], cap)
    return caps


# 폼 칸 id 가 규칙 칸 이름과 다른 자리 — 손으로 맞춘다(수는 규칙에서 읽는다)
ID_TO_FIELD = {
    'inboxNote': 'lead.brandNote',       # 포털 인박스가 배정 건에 적는 메모
    'supSubject': 'direct.subject',      # 1:1 문의 — `inquiries` 의 subject
    'supBody': 'direct.body',            # 1:1 문의 — `inquiries` 의 body
    # A-768: 소싱 폼은 id 에 `src` 접두사를 붙인다 — `leads` 의 칸 이름과 다르다
    'srcName': 'direct.name', 'srcCompany': 'lead.company',
    'srcEmail': 'direct.email', 'srcPhone': 'lead.phone',
    'srcMessage': 'direct.message',
}


# A-765: 제품 폼의 id → 규칙 칸. `brand-portal/dashboard.html` 의 `form` 객체와 같다.
PROD_ID_TO_FIELD = {
    'prodName': 'name', 'prodCollection': 'collection', 'prodDesc': 'description',
    'prodCategory': 'category', 'prodSubcategory': 'subcategory',
    'prodMaterials': 'materials', 'prodDimensions': 'dimensions',
    'prodDesigner': 'designer', 'prodPrice': 'priceRange',
    'prodMoq': 'moq', 'prodLeadTime': 'leadTime', 'prodSupplyType': 'supplyType',
}


def cap_for(input_id, caps):
    if input_id in ID_TO_FIELD:
        return caps.get(ID_TO_FIELD[input_id])
    if input_id in PROD_ID_TO_FIELD:
        return caps.get('product.' + PROD_ID_TO_FIELD[input_id])
    n = input_id[4:] if input_id.startswith('edit') else input_id
    if n.startswith('Dealer'):
        k = n[6].lower() + n[7:]
        return caps.get('koreanDealer.' + k)
    k = n[0].lower() + n[1:] if n else ''
    # ★ A-768: 마지막으로 **직접 꼴**(`request.resource.data.X.size() <= N`)도 본다.
    #   `consultations`·`leads` 는 그 꼴을 쓰고, 그 폼들의 id 가 칸 이름과 같다.
    #   ☆ 대가: `direct.*` 는 **규칙 파일 전체**에서 모으고 같은 이름이 여러 절에
    #     있으면 **가장 작은 값**을 쓴다. 그래서 어떤 절의 상한이 더 느슨하면 이
    #     검사가 **더 조이게** 요구한다 — 폼을 조이는 쪽이라 안전한 방향이다.
    #     느슨하게 요구하는 일(브라우저가 서버보다 더 허용하게)은 생기지 않는다.
    return caps.get(k) or caps.get('contact.' + k) or caps.get('direct.' + k)


def main():
    rules = io.open(RULES, encoding='utf-8').read()
    caps = rule_caps(rules)
    html = ''
    for rel in FORMS:
        fp = os.path.join(ROOT, rel)
        if os.path.exists(fp):
            html += '\n<!-- ' + rel + ' -->\n' + io.open(fp, encoding='utf-8').read()

    bad, checked, exempt_ro, exempt_arr, nocap = [], 0, 0, 0, []
    for m in re.finditer(r'<(input|textarea)\b([^>]*?)>', html):
        attrs = m.group(2)
        if re.search(r'type="(checkbox|radio|file|hidden|number|date)"', attrs):
            continue
        mid = re.search(r'id="([A-Za-z0-9_]+)"', attrs)
        if not mid:
            continue
        iid = mid.group(1)
        ml = re.search(r'maxlength="(\d+)"', attrs)

        if iid.startswith('hp_') or iid.startswith('src_hp') or iid == 'hp':
            exempt_ro += 1          # 허니팟 — 손님이 채우면 안 되는 칸이다
            continue
        if iid in ARRAY_ONLY:
            exempt_arr += 1
            want = ARRAY_ONLY[iid][0]
            if not ml:
                bad.append('%s — 규칙이 못 보는 자리인데 폼에도 `maxlength` 가 없다 '
                           '(기대 %d · 까닭: %s)' % (iid, want, ARRAY_ONLY[iid][1]))
            elif int(ml.group(1)) != want:
                bad.append('%s — 폼 `maxlength=%s` 가 `ARRAY_ONLY` 의 %d 와 다르다'
                           % (iid, ml.group(1), want))
            continue

        if 'readonly' in attrs or 'disabled' in attrs:
            exempt_ro += 1
            continue

        cap = cap_for(iid, caps)
        if cap is None:
            # ★ 깨뜨리기로 알았다: 규칙 상한을 **떼면** 그 칸이 조용히 여기로 빠져
            #   검사가 안 울었다 — 「검사기가 안 울면 검사기를 의심한다」(A-753).
            #   폼에 `maxlength` 가 있는데 규칙에 상한이 없으면 **둘 중 하나가
            #   사라진 것**이다: 규칙 상한을 잃었거나, 근거 없는 `maxlength` 다.
            #   어느 쪽이든 사람이 봐야 한다.
            if ml:
                bad.append('%s — 폼에 `maxlength=%s` 가 있는데 **규칙에 상한이 없다**. '
                           '규칙 상한이 사라졌는지, 아니면 근거 없이 적은 수인지 보라'
                           % (iid, ml.group(1)))
            else:
                nocap.append(iid)
            continue
        checked += 1
        if not ml:
            bad.append('%s — 규칙 상한 %d 인데 폼에 `maxlength` 가 없다. '
                       '긴 값이 서버에서 거부되고 손님에게는 알 수 없는 실패로 보인다'
                       % (iid, cap))
        elif int(ml.group(1)) > cap:
            # ★ 묻는 것은 「같은가」가 아니라 **「브라우저가 서버보다 더 허용하지 않는가」**다.
            #   더 조인 것은 괜찮다 — `inboxNote` 는 규칙 1000 인데 폼 200 이다(표 칸에
            #   들어가는 메모라 짧게 받는 것이 맞다). **해로운 방향은 한쪽뿐이다**:
            #   브라우저가 받아 주고 서버가 거부하면 손님은 알 수 없는 실패를 본다.
            bad.append('%s — 폼 `maxlength=%s` 가 규칙 상한 %d 보다 **크다**. '
                       '브라우저가 받아 주고 서버가 거부한다'
                       % (iid, ml.group(1), cap))

    # 자기검사 — 탐지가 멈추면 「어긋난 것 없음」이 거짓이 된다
    if len(caps) < 20:
        print('실패: [자기검사] 규칙에서 상한을 %d개만 읽었다(최소 20). '
              '`bCap` 꼴이 바뀌었거나 탐지가 멈춘 것이다' % len(caps))
        return 1
    if checked < 15:
        print('실패: [자기검사] 맞춰 본 칸이 %d개뿐이다(최소 15). 탐지가 멈춘 것이다' % checked)
        return 1

    print('폼 길이 상한 — 폼 %d개 · 규칙에서 읽은 상한 %d개 · 맞춰 본 칸 %d개 · '
          '면제(읽기전용·허니팟) %d개 · 배열 면제 %d개'
          % (len(FORMS), len(caps), checked, exempt_ro, exempt_arr))
    if nocap:
        print('   규칙에 상한이 없는 칸 %d개(쓰기에 안 들어가거나 상한이 아직 없다): %s'
              % (len(nocap), ', '.join(nocap)))
    if bad:
        print('\n어긋난 것 %d건:' % len(bad))
        for b in bad:
            print('  ' + b)
        print('\n  규칙과 폼에 같은 수를 두 번 적는 자리다 — 한쪽만 고치면 갈라진다(A-498·A-720).')
        return 1
    print('결과: 통과 — 규칙이 막는 길이를 폼도 막는다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
