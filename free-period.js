/* ───────────────────────────────────────
   free-period.js — 무료 기간 계산 (2026-11-26 A-726)

   승리님 결정(2026-11-26): 무료 기간은 **승인한 날부터 3개월**이다.
   그 전까지는 listing.freeUntil = '2026-12-31' 이라는 전역 고정일 하나를
   모든 브랜드가 나눠 쓰고 있었다 — 12월에 들어온 브랜드는 무료가 며칠뿐이고,
   그 날짜가 지나면 전원이 한꺼번에 유료가 된다. A-281 이 「전역 날짜 하나로
   표현할 수 없다」고 적어 두고 값은 그대로 뒀는데, 그 날짜가 이미 어긋났다.

   ★ 왜 승인일인가: 신청서를 낸 날로 잡으면 심사에 걸린 날이 무료 기간에서
     깎인다. 승인일은 브랜드가 실제로 포털을 쓸 수 있게 된 날이라 설명하기도
     쉽다(승리님 결정).

   ★ 왜 파일 하나인가: 이 저장소가 반복해 온 병이 사본 어긋남이다
     (A-348 · A-367 · A-393 · A-409 · A-688 · A-672). 어드민과 포털이 각자
     날짜를 계산하면 언젠가 다른 답을 낸다. 판단은 전부 여기 순수 함수에 두고
     양쪽이 이 파일을 싣는다. 시험(tools/test-free-period.js)이 여기를 센다.

   ★ 선언 규칙: 전역 function 선언만 쓴다 (admin-core.js 와 같은 까닭).
   ─────────────────────────────────────── */

/* 무료 개월 수. 바꾸려면 여기 한 곳. */
var FP_MONTHS = 3;

/* Firestore Timestamp · Date · ISO 문자열 · {seconds} 를 Date 로.
   못 읽으면 null — 「0일 남음」 같은 거짓말을 하지 않기 위해서다. */
function fpToDate(v) {
    if (!v) return null;
    try {
        if (typeof v.toDate === 'function') { var d0 = v.toDate(); return isNaN(d0.getTime()) ? null : d0; }
        if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
        if (typeof v === 'object' && typeof v.seconds === 'number') {
            var d1 = new Date(v.seconds * 1000); return isNaN(d1.getTime()) ? null : d1;
        }
        if (typeof v === 'number') {
            var d2 = new Date(v); return isNaN(d2.getTime()) ? null : d2;
        }
        if (typeof v === 'string') {
            var d3 = new Date(fpAnchorTz(v)); return isNaN(d3.getTime()) ? null : d3;
        }
    } catch (e) { return null; }
    return null;
}

/* ★ B67-1(브론즈 67차, 2026-12-01): **기준 시간대를 서울로 못 박는다.**
   전에는 `getDate()`·`getMonth()`·`getFullYear()` 를 썼다 — 즉 판정 기준이
   **보는 사람의 브라우저 시간대**였다. `approvedAt` 은 Firestore Timestamp,
   곧 고정된 UTC 순간인데, 어드민은 한국에서 보고 브랜드는 유럽에서 본다.
   브론즈 실측: 같은 Timestamp(`2026-08-31T17:00:00Z`)가
     서울  → 「2026-12-01까지 무료 (6일 남음)」
     로마  → 「2026-11-30까지 무료 (5일 남음)」
   날짜가 하루, 남은 날이 하루 달랐다. 한국 00:00~08:00 승인(하루의 1/3)은
   유럽에서 **전날**이 되고, 그 전날이 월말이면 아래 월말 끌어내림이 **다르게
   걸려** 차이가 더 벌어진다.
   ☆ 이 파일이 있는 까닭(위 주석)은 「어드민과 포털이 각자 계산하면 다른 답을
     낸다」였다. 한 파일에 두어도 **입력을 보는 사람의 시간대로 읽으면 같은 일이
     난다** — 사본 어긋남을 고치고 시간대 어긋남이 남아 있었다.
   ☆☆ 왜 서울인가: 약관·어드민·사업자 신고가 모두 한국 기준이다. 바꾸려면
     아래 한 줄만 고치면 된다 — 그래서 승리님이 정하기 쉽게 상수로 뽑았다.
   ☆☆☆ 서울은 서머타임이 없어 고정 오프셋으로 맞다. 서머타임이 있는 지역을
     기준으로 삼으려면 고정 분값으로는 안 되고 `Intl.DateTimeFormat` 이 필요하다. */
var FP_TZ_MIN = 9 * 60;   /* Asia/Seoul (UTC+09:00, 서머타임 없음) */

/* ★ B68-11(브론즈 68차, 2026-12-01) — **시간대 없는 글자는 보는 사람의
     시간대로 읽힌다.** B67-1 이 계산을 서울로 못 박았지만, `fpToDate` 가 글자를
     받는 길은 그대로 `new Date(v)` 였다. 자바스크립트는 그 글자를 꼴에 따라
     **다르게** 읽는다:
       '2026-11-30'            → UTC 자정
       '2026-11-30T00:00:00'   → **보는 사람의** 자정
       '2026/11/30'            → **보는 사람의** 자정
     그래서 같은 글자가 서울과 로마에서 다른 날이 됐다. 지금 저장소에서 이 길로
     글자를 넣는 자리는 **없다**(Firestore 는 Timestamp 를 주고, 어드민의
     `paidUntil` 은 제 손으로 '+09:00' 을 붙인다) — 그러나 B67-1 도 「아무도
     안 쓰는 길」이 아니었다. 비어 있는 동안 막는 것이 싸다.
   ☆ 오프셋 글자는 **`FP_TZ_MIN` 에서 만든다.** '+09:00' 을 손으로 적으면
     상수를 고칠 때 이 자리가 남아 **사본이 갈린다** — 이 저장소가 거듭 밟은 돌이다.
   ☆☆ 이미 시간대를 달고 있는 글자('...Z', '...+09:00')는 건드리지 않는다. */
function fpTzOffsetText() {
    var m = FP_TZ_MIN;
    var sign = m < 0 ? '-' : '+';
    var a = Math.abs(m);
    var hh = Math.floor(a / 60), mm = a % 60;
    return sign + (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
}

function fpAnchorTz(sv) {
    var t = String(sv).trim();
    if (!t) return t;
    /* 이미 시간대가 붙어 있나 — 'Z' 또는 날짜/시각 뒤의 ±HH:MM
       ★ 솔직히: 이 줄은 **아래 정규식이 닻(^…$)으로 걸려 있어 쓸모가 겹친다.**
         '…+09:00' 이나 '…Z' 는 아래 꼴에 애초에 안 걸려 그대로 돌아간다.
         떼어 보는 깨뜨리기가 **조용했고**, 시험으로 가릴 방법이 없다(닻 때문에
         둘을 구별하는 입력이 존재하지 않는다). 그래서 「시험이 지킨다」고 적지
         않는다 — 뜻을 밝히는 띠로만 둔다. 아래 꼴을 넓히는 날 이 줄이 일한다. */
    if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(t)) return t;
    /* ★ B69-8(청동 69차): 처음 꼴에 **소수점 초가 없었다** — '…T15:00:00.500' 은
       `!m` 으로 그대로 돌아가 보는 사람의 시간대로 읽혔다. 「비어 있는 동안 막는
       것이 싸다」로 넣은 울타리에 난 구멍이라 메운다. 소수점은 버린다(날 표식을
       만드는 데 쓰이므로 밀리초는 뜻이 없다). */
    var m = t.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/);
    if (!m) return t;                       /* 모르는 꼴은 그대로 둔다 */
    var p2 = function (x) { x = String(x); return x.length < 2 ? '0' + x : x; };
    return m[1] + '-' + p2(m[2]) + '-' + p2(m[3]) + 'T'
         + p2(m[4] || 0) + ':' + p2(m[5] || 0) + ':' + p2(m[6] || 0)
         + fpTzOffsetText();
}

/* 어떤 순간이든 **서울에서 그 날 0시**를 가리키는 「날 표식」으로 바꾼다.
   표식은 UTC 자정이므로 읽을 때 `getUTC*` 를 쓴다. 시·분을 버리므로
   「오늘이 만료일인가」가 접속 시각에 따라 갈리지 않는다. */
function fpDay(v) {
    var d = fpToDate(v);
    if (!d) return null;
    var t = new Date(d.getTime() + FP_TZ_MIN * 60000);
    return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
}

/* 승인일 + FP_MONTHS 개월.
   ★ 월말 처리: 11월 30일 승인 → 2월 30일은 없다. setMonth 는 3월 2일로 넘겨
     버리는데, 그러면 브랜드가 이틀을 더 받는다(작지만 설명할 수 없는 차이다).
     넘어가면 그 달의 마지막 날로 끌어내린다. */
function fpFreeUntil(approvedAt) {
    var start = fpDay(approvedAt);      /* B67-1: 서울 날 표식 */
    if (!start) return null;
    var day = start.getUTCDate();
    var end = new Date(start.getTime());
    end.setUTCMonth(end.getUTCMonth() + FP_MONTHS);
    if (end.getUTCDate() !== day) end.setUTCDate(0);
    return end;
}

/* 지금 상태.
   state: 'none'    — 승인된 적 없다(승인일이 없다). 무료 기간이 시작되지 않았다
          'active'  — 무료 기간 중
          'expired' — 무료 기간이 끝났다
   daysLeft: active 일 때 남은 날(올림). expired 면 0. none 이면 null */
function fpStatus(approvedAt, now) {
    var until = fpFreeUntil(approvedAt);
    if (!until) return { state: 'none', until: null, daysLeft: null };
    /* ★ B67-5: 전에는 **밀리초**로 비교했다. `fpDayDiff` 는 날짜만 보므로
       만료 당일 오후에 두 줄이 서로 모순됐다 —
       「무료 기간 종료 2026-12-01」 바로 밑에 「유료 전환까지 0일 (2026-12-01)」.
       「2026-12-01까지 무료」라고 적어 놓고 그 날 00:00에 끝났다고 말한 것이다.
       **그 날은 아직 무료**이고, 다음 날부터 끝난 것으로 센다. */
    var t = fpDay(now) || fpDay(new Date());
    if (t.getTime() > until.getTime()) return { state: 'expired', until: until, daysLeft: 0 };
    return { state: 'active', until: until, daysLeft: fpDayDiff(until, t) };
}

/* YYYY-MM-DD — **서울 벽시계 기준**(B67-1).
   날 표식(UTC 자정)과 생 Date(어드민의 `paidUntil` 등) 둘 다 올 수 있으므로
   들어온 순간을 서울로 옮겨 읽는다. 표식에 9시간을 더하면 같은 날 09:00 UTC 가
   되어 날짜가 그대로다. `toISOString` 은 UTC 라 한국에서 하루 밀린다. */
function fpDateText(d) {
    if (!d) return '';
    var t = new Date(d.getTime() + FP_TZ_MIN * 60000);
    var m = t.getUTCMonth() + 1, dd = t.getUTCDate();
    return t.getUTCFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
}

/* 화면에 쓸 두 언어 문구. {en, ko, state} 를 돌려준다 —
   심는 쪽이 data-en/data-ko 로 달 수 있게(A-492 두 언어 안내 규약). */
function fpLabel(st) {
    if (!st || st.state === 'none') {
        return { state: 'none',
                 en: 'Free period starts on approval',
                 ko: '승인 시 무료 기간 시작' };
    }
    var ds = fpDateText(st.until);
    if (st.state === 'expired') {
        return { state: 'expired',
                 en: 'Free period ended ' + ds,
                 ko: '무료 기간 종료 ' + ds };
    }
    return { state: 'active',
             en: 'Free until ' + ds + ' (' + st.daysLeft + ' days left)',
             ko: ds + '까지 무료 (' + st.daysLeft + '일 남음)' };
}

/* 브랜드 상태까지 보고 문구를 고른다.
   ★ A-728(브론즈 59차 ③): `fpLabel` 만 쓰면 **승인됐는데 `approvedAt` 이 없는 문서**에
     「승인 시 무료 기간 시작」이 뜬다 — 상태 딱지는 「승인됨」인데 바로 밑줄이
     「승인 시 시작」이라 **스스로 모순되는 두 줄**이 붙는다. 그런 문서가 실제로 있다:
     `tools/make-qa-user.js` 가 만드는 QA 브랜드가 `status:'approved'` 인데 승인일이 없다.
     옛 문서도 마찬가지다(A-726 전에는 그 필드를 안 찍은 길이 있었다).
   ★ 메우는 길: 어드민에서 그 브랜드를 **한 번 더 승인**하면 승인일이 찍힌다
     (`admin/dashboard.html` 의 `prevRead && !prevApprovedAt`). 그때까지는
     **모른다고 말한다** — 날짜를 지어내지 않는다. */
function fpLabelFor(status, approvedAt, now) {
    var st = fpStatus(approvedAt, now);
    if (st.state === 'none' && String(status || '').toLowerCase() === 'approved') {
        return { state: 'unknown',
                 en: 'Free period start date missing — please contact us',
                 ko: '무료 기간 시작일이 기록되지 않았습니다 — 문의해 주세요' };
    }
    return fpLabel(st);
}

/* A-750: 내보내기를 **파일 맨 끝으로** 옮겼다. 전에는 가운데 있었는데, 뒤에
   함수를 더하면 **그 함수가 내보내기에 안 담긴다** — 시험이 `fpBilling is not a
   function` 으로 멈춰서 알았다. 끝에 두면 앞으로 더하는 것이 자동으로 담긴다. */

/* ═══════════════════════════════════════════════════════════════════
   청구 (A-750, 2026-11-30) — 승리님 결정: **입점 요금을 받기 시작한다**

   무료 기간이 끝난 뒤가 비어 있었다(A-745 · 브론즈 64차 B64-1):
   받는 길이 코드에 0곳이고, 만료를 알리는 메일도 0곳이고, 약관 제5조 3항이
   약속한 「유료 전환 시 **최소 30일 전 사전 공지**」를 하는 코드도 0곳이었다.

   ★ 결제는 **PayPal 결제 링크**다(승리님 결정 2026-11-30 · A-501 선례).
     사이트에 SDK 를 붙이지 않는다 — 어드민이 PayPal 에서 링크를 만들어
     `paymentLink` 에 붙여 넣고, 그 링크가 메일로 나간다. 한국 사업자는
     Stripe 에 가입할 수 없다(`archi-diary/2026-05-14.md` · A-731).

   ★ **아무것도 막지 않는다.** A-726 의 승리님 결정이 그대로 유효하다 —
     「표시만 하고 연락은 사람이 한다. 결제 시스템이 없는데 화면이 먼저
     막으면 멀쩡한 브랜드가 잠긴다.」 지금은 결제 경로가 생겼지만, 자동
     차단은 여전히 넣지 않는다. 미납을 어떻게 할지는 따로 정할 일이다.

   ★ 왜 여기인가: 무료 기간과 **같은 파일**이어야 한다. 「언제까지 무료인지」와
     「언제부터 유료인지」가 이어진 하나의 선인데 두 파일이 각자 세면 언젠가
     경계에서 다른 답을 낸다 — 이 저장소가 여섯 번 겪은 사본 어긋남이다.

   칸 (전부 어드민만 쓴다 — `firestore.rules` 의 `notChangingAny` 가 막는다):
     plan              'monthly' | 'yearly' | null
     paidUntil         Timestamp — 이 날까지 결제됨
     paymentLink       어드민이 PayPal 에서 만든 링크
     billingNoticeAt   30일 전 사전 공지를 보낸 시각(두 번 보내지 않게)
     billingExpiredAt  만료 안내를 보낸 시각
   ═══════════════════════════════════════════════════════════════════ */

var FP_NOTICE_DAYS = 30;        /* 약관 제5조 3항 — 최소 30일 전 사전 공지 */
var FP_PRICE = { monthly: 'EUR 10 / month', yearly: 'EUR 100 / year' };
var FP_PRICE_KO = { monthly: '월 EUR 10', yearly: '연 EUR 100' };

/* 하루를 날 수로. 시각을 버리고 **날짜만** 센다 — 시·분이 섞이면
   「오늘이 만료일인가」가 접속 시각에 따라 갈린다. */
function fpDayDiff(a, b) {
    var x = fpDay(a), y = fpDay(b);     /* B67-1: 서울 날 표식 */
    if (!x || !y) return null;
    return Math.round((x.getTime() - y.getTime()) / 86400000);
}

/* 청구 상태. brand 문서 하나를 받아 **무료기간과 결제를 이어서** 판정한다.
   state:
     'none'          승인된 적 없다 — 청구할 것이 없다
     'free'          무료 기간 중이고, 끝나기까지 30일보다 많이 남았다
     'free-notice'   무료 기간 중인데 **30일 이내**로 끝난다 → 사전 공지할 때다
     'paid'          결제되어 있고 `paidUntil` 이 아직 안 지났다
     'paid-notice'   결제 기간이 **30일 이내**로 끝난다 → 갱신 안내할 때다
     'due'           무료기간·결제기간이 모두 지났다 → 받을 때다
   until      기준이 되는 끝 날짜(Date)
   days       그 날까지 남은 날(지났으면 음수)
   noticeSent 사전 공지를 이미 보냈나
*/
function fpBilling(brand, now) {
    var b = brand || {};
    var t = fpToDate(now) || new Date();
    var paidUntil = fpDay(b.paidUntil);   /* B67-1: 비교·표시 모두 서울 날 기준 */

    /* 결제가 무료기간보다 뒤까지 덮으면 결제 쪽이 기준이다 */
    var free = fpStatus(b.approvedAt, t);
    if (free.state === 'none' && !paidUntil) {
        return { state: 'none', until: null, days: null, noticeSent: false };
    }
    var freeUntil = free.until;
    var usePaid = !!(paidUntil && (!freeUntil || paidUntil.getTime() > freeUntil.getTime()));
    var until = usePaid ? paidUntil : freeUntil;
    if (!until) return { state: 'none', until: null, days: null, noticeSent: false };

    var days = fpDayDiff(until, t);
    var noticeSent = !!fpToDate(b.billingNoticeAt);
    if (days < 0) {
        return { state: 'due', until: until, days: days, noticeSent: noticeSent };
    }
    if (days <= FP_NOTICE_DAYS) {
        return { state: usePaid ? 'paid-notice' : 'free-notice', until: until, days: days, noticeSent: noticeSent };
    }
    return { state: usePaid ? 'paid' : 'free', until: until, days: days, noticeSent: noticeSent };
}

/* 화면 문구 — {en, ko, state} (A-492 두 언어 규약)
   ★ B67-2(브론즈 67차, 2026-12-01): 셋째 인자 `opts.internal` 이 **없으면
     어드민 전용 꼬리를 붙이지 않는다.** 전에는 꼬리가 늘 붙었고 포털이 이 글을
     **그대로** 손님에게 보여 줬다 — 브랜드가 자기 화면에서 「**공지 안 보냄**」을
     읽었다. 뜻을 모르면 영문을 모를 글이고, 뜻을 안다면 더 나쁘다: 약관 제5조
     3항이 약속한 사전 공지를 **아키노드가 안 했다고 아키노드 화면이 적는** 꼴이다.
     반대로 보낸 뒤에는 「공지 보냄」이 떠서, 무슨 공지인지 모르는 브랜드가
     못 받은 메일을 찾는다.
   ☆ 왜 **옵트인**인가: 기본값을 「안 붙인다」로 두면 **새로 부르는 쪽이 저절로
     안전하다.** 기본이 「붙인다」였기 때문에 포털이 그냥 쓰다가 샜다.
     A-750 이 ⑤에서 「브랜드가 모르면 공지가 아니다」라며 포털에 **같은 라벨을
     재사용**한 것이 뿌리다 — 재사용은 좋았고, 라벨이 두 청중을 구분하지 않은 것이
     문제였다. */
function fpBillingLabel(brand, now, opts) {
    var r = fpBilling(brand, now);
    var d = fpDateText(r.until);
    if (r.state === 'none')  return { state: r.state, en: 'Not billable yet',       ko: '청구 대상 아님' };
    if (r.state === 'free')  return { state: r.state, en: 'Free until ' + d,         ko: d + ' 까지 무료' };
    if (r.state === 'paid')  return { state: r.state, en: 'Paid until ' + d,         ko: d + ' 까지 결제됨' };
    if (r.state === 'due')   return { state: r.state, en: 'Payment due since ' + d,  ko: d + ' 부터 미납' };
    /* 사전 공지할 때 — 보냈는지까지 문구에 담는다. 안 담으면 어드민이
       보냈는지 모르고 또 보낸다(B64-11 이 배운 「담은 것은 읽어야 한다」). */
    var head = (r.state === 'paid-notice')
        ? { en: 'Renewal in ' + r.days + ' days (' + d + ')', ko: '갱신까지 ' + r.days + '일 (' + d + ')' }
        : { en: 'Paid period starts in ' + r.days + ' days (' + d + ')', ko: '유료 전환까지 ' + r.days + '일 (' + d + ')' };
    if (!(opts && opts.internal)) return { state: r.state, en: head.en, ko: head.ko };
    var tail = r.noticeSent
        ? { en: ' — notice sent', ko: ' — 공지 보냄' }
        : { en: ' — notice NOT sent', ko: ' — 공지 안 보냄' };
    return { state: r.state, en: head.en + tail.en, ko: head.ko + tail.ko };
}

/* 시험에서도 쓰도록 — ★ 이 블록은 **파일 맨 끝**에 있어야 한다(위 A-750 주석 참조). */
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        FP_MONTHS: FP_MONTHS, FP_NOTICE_DAYS: FP_NOTICE_DAYS,
        FP_PRICE: FP_PRICE, FP_PRICE_KO: FP_PRICE_KO,
        FP_TZ_MIN: FP_TZ_MIN,
        fpToDate: fpToDate, fpDay: fpDay, fpFreeUntil: fpFreeUntil, fpStatus: fpStatus,
        fpAnchorTz: fpAnchorTz, fpTzOffsetText: fpTzOffsetText,   /* B68-11 */
        fpDateText: fpDateText, fpLabel: fpLabel, fpLabelFor: fpLabelFor,
        fpDayDiff: fpDayDiff, fpBilling: fpBilling, fpBillingLabel: fpBillingLabel
    };
}
