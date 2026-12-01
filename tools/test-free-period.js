/* tools/test-free-period.js — A-726
   무료 기간(승인일 + 3개월)의 순수 함수를 센다.

   ★ 왜 시험이 지켜야 하나: 이 숫자는 **돈**이다. 하루 틀리면 브랜드와의
     약속이 하루 틀린다. 그런데 어드민 상세와 브랜드 포털은 둘 다 로그인이
     있어야 열려 노드가 눈으로 못 본다(A-657·A-689 와 같은 사각지대).
     그래서 판단을 전부 free-period.js 의 순수 함수에 두고 여기서 센다.

   ★ 사본이 갈라지지 않는지도 센다 — 어드민과 포털이 **둘 다** free-period.js 를
     싣고, 자기 손으로 날짜 계산을 하지 않는지 글자로 확인한다. 이 저장소가
     반복해 온 병이 그것이다(A-348·A-367·A-393·A-409·A-688·A-672).
*/
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.dirname(__dirname);
const fp = require(path.join(ROOT, 'free-period.js'));

let pass = 0, fail = 0;
function ok(cond, name, got) {
    if (cond) { pass++; }
    else { fail++; console.log('  ◀ 실패: ' + name + (got !== undefined ? '  — 받은 값: ' + got : '')); }
}
function eq(a, b, name) { ok(String(a) === String(b), name, a); }

/* ★ B67-1(2026-12-01): 전에는 `new Date(y, m-1, d, h)` — **현지 성분**이었다.
   그러면 돌리는 기계의 시간대가 바뀔 때 **같은 시험이 다른 순간을 재게** 된다
   (UTC+14 에서 돌려 보니 `1/15 승인 → 4/14` 가 나왔다 — 모듈이 아니라
   시험 입력이 전날로 옮겨간 것이다). 이 모듈의 계약은 **서울 벽시계**이므로
   시험 입력도 서울 벽시계로 못 박는다. 그러면 어느 시간대에서 돌려도 같다. */
const SEOUL = (y, m, d, h) => new Date(Date.UTC(y, m - 1, d, (h || 0) - 9));
const D = SEOUL;
const txt = v => fp.fpDateText(v);

/* ── 1. 기본 계산 ── */
eq(txt(fp.fpFreeUntil(D(2026, 11, 26))), '2027-02-26', '11/26 승인 → 2/26');
eq(txt(fp.fpFreeUntil(D(2026, 1, 15))),  '2026-04-15', '1/15 승인 → 4/15');
eq(txt(fp.fpFreeUntil(D(2026, 10, 31))), '2027-01-31', '10/31 → 1/31 (31일이 있는 달)');

/* ── 2. 월말 — 다음 달에 그 날짜가 없을 때 끌어내린다 ── */
eq(txt(fp.fpFreeUntil(D(2026, 11, 30))), '2027-02-28', '11/30 → 2/28 (2월엔 30일이 없다)');
eq(txt(fp.fpFreeUntil(D(2026, 11, 29))), '2027-02-28', '11/29 → 2/28');
eq(txt(fp.fpFreeUntil(D(2027, 11, 30))), '2028-02-29', '윤년: 2027/11/30 → 2028/2/29');
eq(txt(fp.fpFreeUntil(D(2026, 12, 31))), '2027-03-31', '12/31 → 3/31 (넘김 없음)');
/* ★ 이 덫이 중요하다: setMonth 만 쓰면 11/30 이 3/2 로 넘어가 브랜드가 이틀을 더 받는다 */
ok(txt(fp.fpFreeUntil(D(2026, 11, 30))) !== '2027-03-02', '11/30 이 3월로 넘어가지 않는다');

/* ── 3. 승인일이 없거나 못 읽을 때 — 거짓말하지 않는다 ── */
eq(fp.fpStatus(null).state,       'none', '승인일 null');
eq(fp.fpStatus(undefined).state,  'none', '승인일 undefined');
eq(fp.fpStatus('').state,         'none', '승인일 빈 문자열');
eq(fp.fpStatus('아무말').state,    'none', '못 읽는 문자열');
eq(fp.fpStatus({}).state,         'none', '빈 객체');
ok(fp.fpFreeUntil(null) === null, '승인일 없으면 종료일도 null');
/* ★ 「0일 남음」으로 떨어지면 안 된다 — 승인 안 된 브랜드가 만료로 보인다 */
ok(fp.fpStatus(null).daysLeft === null, '승인일 없으면 daysLeft 는 null (0 아님)');

/* ── 4. 여러 꼴의 날짜를 받는다 ── */
eq(txt(fp.fpFreeUntil({ toDate: () => D(2026, 11, 26) })), '2027-02-26', 'Firestore Timestamp 꼴');
eq(txt(fp.fpFreeUntil({ seconds: Math.floor(D(2026, 11, 26).getTime() / 1000) })), '2027-02-26', '{seconds} 꼴');
eq(txt(fp.fpFreeUntil(D(2026, 11, 26).getTime())), '2027-02-26', '밀리초 숫자');

/* ── 5. 상태 경계 ── */
const a = D(2026, 11, 26);
eq(fp.fpStatus(a, D(2026, 11, 26, 1)).state, 'active',  '승인 당일은 무료 중');
eq(fp.fpStatus(a, D(2027,  2, 25)).state,    'active',  '하루 전은 무료 중');
/* ★ B67-5(2026-12-01): 전에는 **종료일 당일을 만료**로 봤다. 그런데 같은 상태에서
   `fpBilling` 은 `fpDayDiff` 로 날짜만 보아 그 날을 「0일 남음」으로 셌다 — 그래서
   어드민 모달에 「무료 기간 종료 2026-12-01」 바로 밑에 「유료 전환까지 0일
   (2026-12-01)」이 붙었다. 라벨이 「2026-12-01까지 무료」라고 적어 놓고 그 날
   00:00에 끝났다고 말한 것이다. **그 날은 아직 무료**로 바꿨다. */
eq(fp.fpStatus(a, D(2027,  2, 26)).state,    'active',  '종료일 당일은 아직 무료 (B67-5)');
eq(fp.fpStatus(a, D(2027,  2, 27)).state,    'expired', '종료일 다음 날부터 만료');
eq(fp.fpStatus(a, D(2027,  3,  1)).state,    'expired', '지난 뒤는 만료');
eq(fp.fpStatus(a, D(2027,  2, 26)).daysLeft, 0,         '종료일 당일은 daysLeft 0');
eq(fp.fpStatus(a, D(2027,  2, 27)).daysLeft, 0,         '만료면 daysLeft 0');
eq(fp.fpStatus(a, D(2027,  2, 24)).daysLeft, 2,         '이틀 전이면 2');

/* ── 6. 문구 — 두 언어가 **둘 다** 있고 비어 있지 않다 (A-492) ── */
[fp.fpLabel(fp.fpStatus(null)),
 fp.fpLabel(fp.fpStatus(a, D(2026, 12, 1))),
 fp.fpLabel(fp.fpStatus(a, D(2027, 5, 1)))].forEach((L, i) => {
    ok(!!L.en && L.en.trim().length > 0, '문구 ' + i + ' 영문 있음');
    ok(!!L.ko && L.ko.trim().length > 0, '문구 ' + i + ' 국문 있음');
    ok(L.en !== L.ko, '문구 ' + i + ' 두 언어가 다르다');
    ok(!/undefined|NaN|null/.test(L.en + L.ko), '문구 ' + i + ' 에 undefined/NaN 이 없다');
});
ok(/2027-02-26/.test(fp.fpLabel(fp.fpStatus(a, D(2026, 12, 1))).ko), '무료 중 문구에 종료일이 들어간다');
ok(/2027-02-26/.test(fp.fpLabel(fp.fpStatus(a, D(2027, 5, 1))).ko),  '만료 문구에도 종료일이 들어간다');

/* ── 7. 날짜 글자는 **서울 기준** (B67-1) ──
   전에는 `D(2026,11,26,23)` 처럼 **현지 성분**으로 만들어 재서, 돌리는 기계의
   시간대가 바뀌면 같은 시험이 다른 것을 재고 있었다. 실제 입력은 Firestore
   Timestamp 곧 **UTC 순간**이므로, 순간을 글자로 적어 못 박는다. */
eq(txt(new Date('2026-11-26T14:00:00Z')), '2026-11-26', '서울 23:00 은 그날로 적힌다');
eq(txt(new Date('2026-11-26T15:30:00Z')), '2026-11-27', '서울 00:30 은 다음 날로 적힌다');
eq(txt(new Date('2026-11-26T00:00:00Z')), '2026-11-26', '서울 09:00 은 그날');
eq(txt(new Date('2026-01-05T03:00:00Z')), '2026-01-05', '한 자리 달·일에 0을 채운다');

/* ── 8. 사본이 갈라지지 않는지 — 쓰는 쪽을 글자로 센다 ── */
const USERS = ['admin/dashboard.html', 'brand-portal/dashboard.html'];

/* ★ 주석을 먼저 걷어낸다. 2026-11-26 에 이 시험을 만들면서 안 걷었더니,
   「계산은 ../free-period.js 한 곳에서만 한다」는 **주석 한 줄** 때문에
   script 태그를 통째로 빼도 시험이 통과했다 — 깨뜨리기가 울지 않아서야
   알았다. A-668·A-672·A-678 이 같은 덫을 적어 뒀는데 또 밟았다. */
function stripComments(src) {
    /* ★ A-728: 두 번 틀렸다.
       ① 처음엔 HTML 에도 `/* … *\/` 를 걷었다 — **속성 안의 `image/*` 가 블록 주석
          시작으로 읽혀** brand-portal 의 680~926행 16,865자가 통째로 지워졌고,
          923행의 script 태그가 사라져 시험이 거짓으로 실패했다.
          (같은 덫이 tools/check-stale-dates.py 에도 있었다 — 그쪽은 **거짓 통과**였다.)
       ② 그래서 `<script>…</script>` 를 통째로 지웠더니 이번엔 **`<script src=…>` 태그
          자체**가 사라졌다. 찾으려던 바로 그것을 지운 꼴이다.
       답: HTML 주석을 걷고, JS 주석은 **script 블록 안에서만** 걷는다. 태그는 남는다. */
    return src
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script\s*>)/g,
            (m, open, body, close) => open +
                body.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ') +
                close);
}


USERS.forEach(rel => {
    const raw  = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const code = stripComments(raw);
    /* 싣는지는 **script 태그**로 본다 — 이름이 어디 적혀 있는지가 아니라 */
    const tagRe = /<script[^>]+src=["'][^"']*free-period\.js[^"']*["']/;
    ok(tagRe.test(code), rel + ' 가 free-period.js 를 script 태그로 싣는다');
    /* ★ A-728(브론즈 59차 ①-C): 전에는 **있는지**만 봤다. 포털은 그 태그가 쓰는 자리보다
       **뒤**에 있는데, 지금은 `auth.onAuthStateChanged` 콜백(비동기)에서만 불려서 우연히
       맞는다. 누가 그 호출을 동기로 바꾸면 **시험은 통과한 채로 포털이 깨진다.**
       태그가 뒤라면, 쓰는 자리가 전부 비동기 콜백 안인지까지 본다. */
    if (tagRe.test(code)) {
        /* ★ A-728(브론즈 59차 ①-C): 전에는 태그가 **있는지**만 봤다. 포털은 그 태그가
           쓰는 자리보다 **뒤**(2512행)에 있는데 1181행에서 썼다 — 지금은 호출이
           비동기 콜백 안이라 우연히 맞았다. 누가 동기로 바꾸면 **시험은 통과한 채로
           포털이 깨진다.** 타이밍을 따지지 않고 **순서 자체**를 센다. */
        const tagAt = code.search(tagRe);
        const firstUse = code.search(/fpLabelFor\s*\(/);
        ok(firstUse === -1 || tagAt < firstUse,
           rel + ' 의 script 태그가 쓰는 자리보다 앞이다');
    }

    /* 상태까지 보는 함수를 거치는가 — `fpLabel` 만 쓰면 승인됐는데 승인일 없는
       문서에 「승인 시 시작」이 떠서 상태 딱지와 모순된다 (A-728 ③) */
    ok(/fpLabelFor\s*\(/.test(code), rel + ' 가 fpLabelFor 를 쓴다');
    ok(!/[^A-Za-z.]fpLabel\s*\(/.test(code), rel + ' 가 fpLabel 을 직접 부르지 않는다');

    /* ★ 자기 손으로 날짜를 더하지 않는다 — 그 순간 두 답이 생긴다.
       지금 두 쪽 다 setMonth 를 한 번도 안 쓴다. 날짜 산술이 필요하면
       free-period.js 에 함수를 더하는 것이 맞고 여기서 하면 안 된다. */
    ok(!/\bsetMonth\s*\(/.test(code), rel + ' 가 직접 setMonth 로 달을 더하지 않는다');
    ok(!/\bsetFullYear\s*\(/.test(code), rel + ' 가 직접 setFullYear 를 쓰지 않는다');
    ok(!/90\s*\*\s*24\s*\*\s*60/.test(code), rel + ' 가 직접 90일을 세지 않는다');
    ok(!/FP_MONTHS\s*=/.test(code), rel + ' 가 FP_MONTHS 를 다시 정하지 않는다');
});

/* ── 9. 폐기된 전역 날짜가 되살아나지 않는다 ── */
const vs = fs.readFileSync(path.join(ROOT, 'admin/js/view-settings.js'), 'utf8');
const vsCode = vs.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
ok(!/freeUntil\s*:/.test(vsCode), 'view-settings 에 freeUntil 기본값이 없다');
ok(!/listing\.freeUntil'/.test(vsCode), 'view-settings 에 freeUntil 입력 칸이 없다');
/* 문구 칸 둘은 남아 있어야 한다 — 없어지면 어드민이 가격 문구를 못 고친다 */
ok(/freeUntilText_en/.test(vsCode) && /freeUntilText_ko/.test(vsCode), '무료 기간 **문구** 칸은 남아 있다');

/* ── 10. 개월 수가 한 곳에만 있다 ── */
eq(fp.FP_MONTHS, 3, 'FP_MONTHS 는 3');
const fpSrc = fs.readFileSync(path.join(ROOT, 'free-period.js'), 'utf8');
const fpCode = fpSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
eq((fpCode.match(/FP_MONTHS/g) || []).length >= 2, 'true', '계산이 FP_MONTHS 를 쓴다(숫자를 박지 않는다)');
ok(!/getMonth\(\)\s*\+\s*3\b/.test(fpCode), '3 을 코드에 직접 박지 않았다');

/* ── 11. 청구 (A-750) ──────────────────────────────────────────
   「언제까지 무료인지」와 「언제부터 유료인지」는 이어진 하나의 선이다.
   경계에서 답이 갈리면 어드민과 브랜드가 다른 날짜를 본다. */
const BD = (y, m, d) => SEOUL(y, m, d, 0);   /* B67-1: 서울 벽시계 */
const B = (o) => Object.assign({}, o);

/* 승인 2026-09-01 → 무료는 2026-12-01 까지 */
const ap = BD(2026, 9, 1);

eq(fp.fpBilling({}, BD(2026, 11, 30)).state, 'none', '승인일·결제 둘 다 없으면 none');
eq(fp.fpBilling(B({ approvedAt: ap }), BD(2026, 10, 1)).state, 'free', '무료 중 · 30일보다 많이 남음 → free');
eq(fp.fpBilling(B({ approvedAt: ap }), BD(2026, 11, 20)).state, 'free-notice', '무료 끝까지 30일 이내 → free-notice');
eq(fp.fpBilling(B({ approvedAt: ap }), BD(2026, 11, 1)).state, 'free-notice', '정확히 30일 남음도 free-notice');
eq(fp.fpBilling(B({ approvedAt: ap }), BD(2026, 10, 31)).state, 'free', '31일 남으면 아직 free');
eq(fp.fpBilling(B({ approvedAt: ap }), BD(2026, 12, 2)).state, 'due', '무료가 지났고 결제 없으면 due');

/* 결제가 무료기간보다 뒤까지 덮으면 결제 쪽이 기준 */
eq(fp.fpBilling(B({ approvedAt: ap, paidUntil: BD(2027, 6, 1) }), BD(2026, 12, 2)).state, 'paid',
   '결제가 덮으면 paid');
eq(fp.fpBilling(B({ approvedAt: ap, paidUntil: BD(2027, 6, 1) }), BD(2027, 5, 20)).state, 'paid-notice',
   '결제 끝까지 30일 이내 → paid-notice');
eq(fp.fpBilling(B({ approvedAt: ap, paidUntil: BD(2027, 6, 1) }), BD(2027, 6, 2)).state, 'due',
   '결제도 지나면 due');
/* 결제가 무료기간보다 **앞**이면 무료 쪽이 기준 — 뒤로 가지 않는다 */
eq(fp.fpBilling(B({ approvedAt: ap, paidUntil: BD(2026, 10, 1) }), BD(2026, 11, 1)).state, 'free-notice',
   '결제가 무료기간보다 앞이면 무료 쪽이 기준');
/* 승인 없이 결제만 있는 경우(수동 등록) */
eq(fp.fpBilling(B({ paidUntil: BD(2027, 6, 1) }), BD(2026, 12, 2)).state, 'paid', '승인일 없고 결제만 있어도 paid');

/* 못 읽는 값은 안전한 쪽으로 — 날짜를 지어내지 않는다 */
eq(fp.fpBilling(B({ approvedAt: ap, paidUntil: '아무거나' }), BD(2026, 12, 2)).state, 'due',
   '못 읽는 paidUntil 은 없는 것으로 본다');
eq(fp.fpBilling(B({ approvedAt: '아무거나' }), BD(2026, 12, 2)).state, 'none',
   '못 읽는 approvedAt 은 none');

/* 공지 보냈는지가 **문구에 드러나야** 한다 */
ok(/공지 안 보냄/.test(fp.fpBillingLabel(B({ approvedAt: ap }), BD(2026, 11, 20), { internal: true }).ko),
   '공지 안 보냈으면 문구가 그렇게 말한다');
ok(/공지 보냄/.test(fp.fpBillingLabel(B({ approvedAt: ap, billingNoticeAt: BD(2026, 11, 15) }), BD(2026, 11, 20), { internal: true }).ko),
   '공지 보냈으면 문구가 그렇게 말한다');

/* 날 세기는 **날짜만** 본다 — 시·분이 섞이면 접속 시각에 답이 갈린다 */
eq(fp.fpDayDiff(new Date('2026-12-01T00:00:00+09:00'),
                new Date('2026-11-30T23:59:00+09:00')), 1, '하루 차이는 시각과 무관하게 1');
eq(fp.fpDayDiff(new Date('2026-12-01T00:01:00+09:00'),
                new Date('2026-12-01T23:59:00+09:00')), 0, '같은 날은 0');

/* 가격 문구는 한 곳에만 */
const fpCode2 = fpCode;
ok(/FP_PRICE/.test(fpCode2), '가격 문구가 상수로 있다');
ok(!/EUR 10 \/ month['"][\s\S]{0,400}EUR 10 \/ month/.test(fpCode2), '가격 문구를 두 번 박지 않았다');

/* 두 언어 짝이 빠지지 않았다 */
['none','free','free-notice','paid','paid-notice','due'].forEach(function (st) {
    const sample = st === 'none' ? {} : B({ approvedAt: ap, paidUntil: (st.indexOf('paid') === 0 ? BD(2027, 6, 1) : null) });
    const when = st === 'due' ? BD(2028, 1, 1)
               : st === 'paid-notice' ? BD(2027, 5, 20)
               : st === 'free-notice' ? BD(2026, 11, 20)
               : st === 'paid' ? BD(2026, 12, 2)
               : st === 'free' ? BD(2026, 10, 1) : BD(2026, 11, 30);
    const L = fp.fpBillingLabel(sample, when);
    ok(!!L.en && !!L.ko, st + ' 문구에 두 언어가 다 있다');
});

/* ── 13b. B68-11 — **시간대 없는 글자도 서울로 읽는다** ──
   같은 「벽시계 시각」을 다섯 꼴로 적었을 때 **모두 같은 날 표식**이 나와야 한다.
   그리고 이 시험 파일은 5개 시간대에서 **글자 하나까지 같은 출력**을 요구하므로
   (아래 시간대 쓸기), 이 절이 「보는 사람의 시간대로 읽히는 길」을 막는다.
   ★ 지금 이 길로 글자를 넣는 자리는 **없다** — 그래도 B67-1 도 그랬다. */
{
    /* 서울 2026-11-30 00:00 = UTC 2026-11-29 15:00 */
    const want = fp.fpDay(new Date(Date.UTC(2026, 10, 29, 15, 0)));
    eq(want.toISOString(), '2026-11-30T00:00:00.000Z', 'B68-11 바라는 날 표식');
    [
        '2026-11-30',
        '2026-11-30T00:00:00',
        '2026-11-30 00:00:00',
        '2026-11-30T00:00',
        '2026/11/30',
        '2026/11/30 00:00',
        '2026-11-30T00:00:00+09:00',
        ' 2026-11-30 '
    ].forEach(function (shape) {
        const got = fp.fpDay(shape);
        ok(!!got, 'B68-11 「' + shape + '」를 읽는다');
        eq(got && got.toISOString(), want.toISOString(),
           'B68-11 「' + shape + '」 → 서울 2026-11-30');
    });

    /* 이미 시간대를 달고 있으면 건드리지 않는다 — UTC 자정은 서울로는 그날 09시 */
    eq(fp.fpDay('2026-11-30T00:00:00Z').toISOString(), '2026-11-30T00:00:00.000Z',
       'B68-11 Z 가 붙은 글자는 그대로 읽는다');
    /* UTC 2026-11-29T20:00Z 는 서울 11-30 05:00 → 11-30 */
    eq(fp.fpDay('2026-11-29T20:00:00Z').toISOString(), '2026-11-30T00:00:00.000Z',
       'B68-11 Z 글자도 서울 날로 접는다');
    /* ★★ **경계 시각**이 없으면 이 절은 아무것도 못 잡는다. 0시 꼴은 보는 사람의
       시간대로 읽어도 +9h 를 더하면 같은 서울 날로 접히기 때문이다(로마는 8시간
       차이뿐이다). 깨뜨리기가 네 방향에서 조용해서 알았다 — **시험 자료가 성질을
       건드려야 시험이다.** 23시 꼴은 읽는 시간대마다 서울 날이 갈린다:
         서울 읽기 → 11-30T14:00Z → 11-30
         로마 읽기 → 11-30T22:00Z → 12-01
         LA  읽기 → 12-01T07:00Z → 12-01
         키리티마티 → 11-30T09:00Z → 11-30  (0시 꼴은 여기서 11-29 가 된다) */
    const lateWant = '2026-11-30T00:00:00.000Z';
    [
        '2026-11-30T23:00:00',
        '2026-11-30 23:00:00',
        '2026/11/30 23:00',
        '2026-11-30T23:00'
    ].forEach(function (shape) {
        const got = fp.fpDay(shape);
        eq(got && got.toISOString(), lateWant,
           'B68-11 경계 「' + shape + '」 → 서울 11-30');
    });
    /* 서울 0시 꼴 — 동쪽 시간대에서 전날로 밀리는 쪽 */
    eq(fp.fpDay('2026-11-30T00:30:00').toISOString(), '2026-11-30T00:00:00.000Z',
       'B68-11 경계 서울 00:30 → 11-30');
    /* 이미 오프셋이 붙은 23시 — 덮어쓰면 답이 바뀐다 */
    eq(fp.fpDay('2026-11-30T23:00:00+01:00').toISOString(), '2026-12-01T00:00:00.000Z',
       'B68-11 +01:00 이 붙은 23시는 서울 12-01 이다');

    /* 모르는 꼴은 그대로 넘긴다 — 터지지 않는다 */
    eq(fp.fpDay('그냥 글자'), null, 'B68-11 모르는 글자는 null');
    eq(fp.fpDay(''), null, 'B68-11 빈 글자는 null');

    /* ☆ 오프셋 글자는 FP_TZ_MIN 에서 **나온다** — 손으로 적은 '+09:00' 이 아니다.
       ★ 처음엔 `fpAnchorTz('…').indexOf(fpTzOffsetText()) > 0` 로 쟀다. 그런데
         지금 FP_TZ_MIN 이 9*60 이라 **손으로 '+09:00' 을 박아도 같은 답**이 나와
         깨뜨리기가 조용했다. 상수를 바꿔 끼운 사본을 돌려야 성질이 드러난다
         (A-769 의 교훈: 파생 여부가 아니라 **성질**을 잰다). */
    eq(fp.fpTzOffsetText(), '+09:00', 'B68-11 지금 기준은 +09:00');
    {
        const vm = require('vm');
        const src = fs.readFileSync(path.join(ROOT, 'free-period.js'), 'utf8');
        [[1 * 60, '+01:00'], [-8 * 60, '-08:00'], [5 * 60 + 30, '+05:30'],
         [0, '+00:00'], [14 * 60, '+14:00'], [-(3 * 60 + 30), '-03:30']]
        .forEach(function (pair) {
            const min = pair[0], want = pair[1];
            const bent = src.replace('var FP_TZ_MIN = 9 * 60;',
                                     'var FP_TZ_MIN = ' + min + ';');
            if (bent === src) { ok(false, 'B68-11 상수를 바꿔 끼울 수 없다'); return; }
            const ctx = { module: { exports: {} }, console: console };
            ctx.window = ctx;
            vm.createContext(ctx);
            vm.runInContext(bent, ctx, { filename: 'free-period.js(바꿔 끼움)' });
            const m = ctx.module.exports;
            eq(m.fpTzOffsetText(), want, 'B68-11 FP_TZ_MIN=' + min + ' → ' + want);
            ok(m.fpAnchorTz('2026-11-30').slice(-6) === want,
               'B68-11 FP_TZ_MIN=' + min + ' 이면 붙는 오프셋도 ' + want);
        });
    }
}

/* ── 14b. B67-2 — **어드민 전용 꼬리는 옵트인이다** ──
   포털이 이 라벨을 그대로 손님에게 보여 주므로, 기본값이 「붙인다」면 샌다. */
{
    const nb = B({ approvedAt: ap });
    const plain = fp.fpBillingLabel(nb, BD(2026, 11, 20));
    ok(!/공지/.test(plain.ko),  'B67-2 기본값에는 공지 꼬리가 없다 (한국어)');
    ok(!/notice/i.test(plain.en), 'B67-2 기본값에는 공지 꼬리가 없다 (영어)');
    const sent = B({ approvedAt: ap, billingNoticeAt: BD(2026, 11, 15) });
    ok(!/공지/.test(fp.fpBillingLabel(sent, BD(2026, 11, 20)).ko),
       'B67-2 보낸 뒤에도 기본값에는 꼬리가 없다');
    ok(/공지 보냄/.test(fp.fpBillingLabel(sent, BD(2026, 11, 20), { internal: true }).ko),
       'B67-2 internal 을 주면 꼬리가 있다');
    /* 어드민 전용 낱말이 포털 쪽 글에 하나도 없어야 한다 */
    ['free', 'free-notice', 'paid', 'paid-notice', 'due', 'none'].forEach(function (st) {
        const sample = st === 'none' ? {}
            : B({ approvedAt: ap, billingNoticeAt: BD(2026, 11, 15),
                  paidUntil: (st.indexOf('paid') === 0 ? BD(2027, 6, 1) : null) });
        const when = st === 'due' ? BD(2028, 1, 1)
                   : st === 'paid-notice' ? BD(2027, 5, 20)
                   : st === 'free-notice' ? BD(2026, 11, 20)
                   : st === 'paid' ? BD(2026, 12, 2)
                   : st === 'free' ? BD(2026, 10, 1) : BD(2026, 11, 30);
        const L = fp.fpBillingLabel(sample, when);
        ok(!/공지|notice/i.test(L.ko + ' ' + L.en),
           'B67-2 ' + st + ' 의 기본 문구에 어드민 낱말이 없다');
    });
}

/* ── 15. B67-1 — **같은 순간은 어느 시간대에서 봐도 같은 날이어야 한다** ──
   브론즈 67차가 찾은 결함: 판정이 `getDate()` 로 되어 있어 어드민(서울)과
   브랜드(유럽)가 같은 Timestamp 에서 **하루 다른 날짜**를 봤다. 그 순간을
   그대로 못 박는다 — 2026-08-31T17:00:00Z = 서울 9/1 02:00 승인. */
{
    const inst = new Date('2026-08-31T17:00:00Z');
    eq(txt(inst), '2026-09-01', 'B67-1 UTC 17시는 서울에서 다음 날이다');
    eq(txt(fp.fpFreeUntil(inst)), '2026-12-01', 'B67-1 무료 종료일은 서울 기준 12-01');
    const r = fp.fpBilling({ approvedAt: inst }, new Date('2026-11-25T02:00:00Z'));
    eq(fp.fpDateText(r.until), '2026-12-01', 'B67-1 청구 기준일도 같다');
    eq(r.days, 6, 'B67-1 남은 날도 같다');
    /* {seconds} 꼴(Firestore 가 돌려주는 생 모양)도 같은 답 */
    eq(txt(fp.fpDay({ seconds: Math.floor(inst.getTime() / 1000) })), '2026-09-01',
       'B67-1 {seconds} 꼴도 같은 날');
}

/* ── 16. B67-5 — 만료 당일에 **두 줄이 서로 모순되지 않는다** ──
   어드민 모달은 `fpLabel`(무료기간 줄)과 `fpBillingLabel`(청구 줄)을 **바로 붙여**
   그린다. 같은 날 한 줄은 「끝났다」, 다른 줄은 「0일 남았다」면 읽는 사람이
   무엇을 믿어야 할지 모른다. */
{
    const ap2 = new Date('2026-09-01T05:00:00Z');       /* 서울 14:00 승인 */
    const onDay = new Date('2026-12-01T11:00:00Z');     /* 서울 20:00, 만료 당일 */
    const st2 = fp.fpStatus(ap2, onDay);
    const bl2 = fp.fpBilling({ approvedAt: ap2 }, onDay);
    eq(st2.state, 'active', 'B67-5 만료 당일 오후도 무료 중');
    eq(bl2.state, 'free-notice', 'B67-5 청구 쪽도 아직 끝나지 않았다고 본다');
    ok(bl2.days >= 0, 'B67-5 두 줄이 모순되지 않는다 (days ' + bl2.days + ')');
    const next = new Date('2026-12-02T11:00:00Z');
    eq(fp.fpStatus(ap2, next).state, 'expired', 'B67-5 다음 날은 끝났다');
    eq(fp.fpBilling({ approvedAt: ap2 }, next).state, 'due', 'B67-5 청구 쪽도 미납으로 간다');
}

console.log(fail === 0
    ? '통과: ' + pass + '건 전부'
    : '◀ ' + fail + '건 실패 / ' + (pass + fail) + '건');

/* ── ★ 시간대 쓸기 ── 위 시험 전부가 **네 시간대에서 똑같은 답**을 내는지 본다.
   B67-1 의 뿌리는 「돌리는 기계의 시간대가 답을 바꾼다」였고, 시험 87건은 모든
   날짜를 현지 성분으로 만들어 그것을 **구조적으로 볼 수 없었다**(서울·로마·UTC
   에서 똑같이 87건 통과했다). 그래서 시험이 스스로 시간대를 바꿔 돌린다. */
if (fail === 0 && process.env.FP_TZ_SWEEP !== '1') {
    const { execFileSync } = require('child_process');
    const zones = ['Asia/Seoul', 'Europe/Rome', 'UTC', 'America/Los_Angeles', 'Pacific/Kiritimati'];
    const seen = {};
    for (const tz of zones) {
        let out;
        try {
            out = execFileSync(process.execPath, [__filename],
                { env: Object.assign({}, process.env, { TZ: tz, FP_TZ_SWEEP: '1' }),
                  encoding: 'utf8' });
        } catch (e) {
            console.log('◀ 시간대 쓸기: TZ=' + tz + ' 에서 시험이 실패했다');
            console.log((e.stdout || '').split('\n').filter(l => l.indexOf('◀') >= 0).slice(0, 4).join('\n'));
            process.exit(1);
        }
        seen[tz] = out;
    }
    const base = seen[zones[0]];
    for (const tz of zones.slice(1)) {
        if (seen[tz] !== base) {
            console.log('◀ 시간대 쓸기: TZ=' + tz + ' 의 결과가 ' + zones[0] + ' 과 다르다 —');
            console.log('   같은 순간이 보는 사람의 시간대에 따라 다른 날로 읽힌다는 뜻이다(B67-1).');
            process.exit(1);
        }
    }
    console.log('시간대 쓸기: ' + zones.length + '개 시간대에서 같은 답 (B67-1 울타리)');
}

process.exit(fail === 0 ? 0 : 1);
