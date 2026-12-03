/* ─────────────────────────────────────────────────────────────────────────
   view-leads.js — 고객 > 리드 인박스 (2026-09-12 어드민 개편 4a단계)
   정본: docs/회의/2026-09-12-구현계약서-어드민개편.md 3장 4단계 4a · 4-3절 · 5장 · 6장 리스크 1·4·8
   지시서: docs/회의/2026-09-12-작업지시-어드민개편-4a단계-리드인박스.md

   leads 컬렉션을 orderBy('createdAt','desc') 단일 필드로 200건씩 읽는다(「더 보기」 startAfter).
   유형·상태·브랜드 필터는 클라이언트(복합 색인 없음 — 리스크 8).
   「+ 수동 등록」 — 전화·메일로 온 리드를 어드민이 넣는다(공개 폼 4b 전까지 유일한 입구).
     create 는 규칙상 status 'new' 만 되므로, 폼에서 브랜드를 골랐으면 등록 뒤 배정을 한 번 더 쓴다.
   상세 모달 — 배정(승인 브랜드 select) → brandId·brandName·assignedAt·status 'assigned' + history
             + logAdmin('lead.assign') + mail 1통(list-your-brand.html 의 mail.add 패턴 그대로, 평문)
             / 상태 변경 + 메모 → history + logAdmin('lead.status') / adminNote 저장 / 이력 타임라인.
   ★ 전역 `var`/`function` 만 (const/let 전역 금지 — 리스크 5). 접두어 lead_/leads_.
   ★ 이름·회사·이메일·전화·본문·메모·브랜드명 전부 외부 입력 — 출력은 예외 없이 escapeHtml/escapeAttr
     (표시 시 이스케이프로 통일 — 리스크 4). onclick 문자열 주입 대신 data-* + 이벤트 위임.
   ★ 확인창(confirm/prompt/alert) 없음. 실패는 숨기지 않는다(토스트·폼 안 문구).
   ───────────────────────────────────────────────────────────────────────── */

var LEAD_PAGE_SIZE = 200;
var LEAD_PORTAL_URL = 'https://archinodekr.com/brand-portal/dashboard.html';   // 메일 본문 링크 — list-your-brand.html 과 같은 절대 주소 형식

// 유형 3종 (계약서 4-3)
// A-263: 사이트가 실제로 쓰는 키를 다 적는다. 전에는 'sourcing' 과 'sample-request' 가 빠져 있어
// 그 리드들이 유형 칸에 영문 키 그대로 나왔고, 유형 거르개에서도 고를 수 없었다(폴백이 가려 준 탓에 안 보였다).
var LEAD_TYPES = [
    { key: 'quote',          en: 'Quote request',     ko: '견적 요청',   cls: 'adm-type-quote' },
    { key: 'sample-request', en: 'Sample request',    ko: '샘플 요청',   cls: 'adm-type-sample' },
    { key: 'brand-inquiry',  en: 'Brand inquiry',     ko: '브랜드 문의', cls: 'adm-type-brand' },
    { key: 'sourcing',       en: 'Sourcing inquiry',  ko: '소싱 문의',   cls: 'adm-type-sourcing' },
    { key: 'dealer',         en: 'Dealer connection', ko: '딜러 연결',   cls: 'adm-type-dealer' }
];
// 상태 6종. 브랜드 포털은 assigned→contacted→shipped→closed 를 바꿀 수 있다(규칙 update 조건).
// A-728(브론즈 59차 ⓐ): A-722 가 `shipped` 를 배열에 끼우면서 이 줄을 두고 갔다.
//   다음에 읽는 사람이 규칙을 안 보고 주석을 믿는다 — 정본은 `firestore.rules:384·389·391`.
var LEAD_STATUSES = [
    { key: 'new',       en: 'New',       ko: '신규',   cls: 'status-new' },
    { key: 'assigned',  en: 'Assigned',  ko: '배정됨', cls: 'status-assigned' },
    { key: 'contacted', en: 'Contacted', ko: '연락함', cls: 'status-approved' },
    /* A-722: 샘플을 브랜드가 직접 보내므로 「발송함」이 필요하다. 어드민은 모든
       유형에서 이 값을 **볼 수** 있어야 한다 — 거르개에도 뜬다. */
    { key: 'shipped',   en: 'Shipped',   ko: '발송함', cls: 'status-approved' },
    { key: 'closed',    en: 'Closed',    ko: '종료',   cls: 'status-closed' },
    { key: 'spam',      en: 'Spam',      ko: '스팸',   cls: 'status-rejected' }
];
// 업종 — users.industry 와 같은 값 (auth/signup.html #signupIndustry 의 option 그대로)
var LEAD_INDUSTRIES = [
    { key: 'architect',    en: 'Architecture',           ko: '건축' },
    { key: 'interior',     en: 'Interior Design',        ko: '인테리어 디자인' },
    { key: 'landscape',    en: 'Landscape Architecture', ko: '조경' },
    { key: 'furniture',    en: 'Furniture Design',       ko: '가구 디자인' },
    { key: 'construction', en: 'Construction',           ko: '건설' },
    { key: 'dealer',       en: 'Dealer / Distributor',   ko: '딜러 / 유통' },
    { key: 'developer',    en: 'Real Estate Developer',  ko: '부동산 개발' },
    { key: 'student',      en: 'Student',                ko: '학생' },
    { key: 'other',        en: 'Other',                  ko: '기타' }
];
/* A-681(2026-11-24): 이 지도에 **`sourcing-page` 가 없었다.** 소싱 문의는 우리
   주 유입 경로인데(`sourcing-inquiry.html` 이 그 값을 담는다) 리드 목록에서
   경로가 영문 날글자로 떴다. 그리고 `contact` 는 아무도 담지 않는 추측 키인데
   수요 리포트는 같은 것을 `contact-page` 로 적고 있었다 — 추측이 두 쪽에서
   갈렸다. `-page` 로 통일한다(다른 셋이 그 꼴이다). 담는 값과 어드민의
   이름표는 함께 고친다(A-498). */
var LEAD_SOURCES = {
    'admin-manual':  { en: 'Manual (admin)',   ko: '수동 등록(어드민)' },
    'brand-page':    { en: 'Brand page',       ko: '브랜드 페이지' },
    'product-page':  { en: 'Product page',     ko: '제품 페이지' },
    'sourcing-page': { en: 'Sourcing enquiry', ko: '소싱 문의' },
    'contact-page':  { en: 'Contact form',     ko: '문의 폼' }
};
var LEAD_COLUMNS = [
    { en: 'Date',           ko: '날짜' },
    { en: 'Type',           ko: '유형' },
    { en: 'Name / Company', ko: '이름 / 회사' },
    { en: 'Contact',        ko: '연락처' },
    { en: 'Product',        ko: '제품' },
    { en: 'Assigned brand', ko: '배정 브랜드' },
    { en: 'Status',         ko: '상태' },
    { en: '',               ko: '' }
];

/* ── 리드 기한 (A-748) ───────────────────────────────────────────────
   ★ 약속한 것만 기한으로 센다. 유형마다 공개 쪽 약속이 다르다:
     · sourcing      → `sourcing-inquiry.html:147` 「**영업일 5일 이내**」 (유일한 확정 기한)
     · quote · sample-request · brand-inquiry · dealer
                     → 「접수했고 브랜드에 전달하겠다」뿐 — **기한 약속이 없다**
   기한 없는 유형에 기한을 붙이면 우리가 하지 않은 약속을 화면이 만들어 낸다.
   그래서 그쪽은 **경과 일수만** 중립으로 보인다.

   ★ 공휴일은 빼지 않는다(한국 공휴일 표가 없다). 그래서 경과 영업일이
     **살짝 많게** 세어지고, 기한 초과가 **조금 일찍** 뜬다 — 늦게 뜨는 것보다
     이 방향이 안전하다. 표에 공휴일을 넣으면 그 표가 썩는 쪽이 새 문제가 된다.

   ★ 아직 우리가 빚진 건만 센다. `contacted`(연락함)·`shipped`·`closed`·`spam` 은
     약속이 끝났거나 셀 일이 아니다. */
var LEAD_SLA_BIZDAYS = { sourcing: 5 };
var LEAD_OWING = { '': true, 'new': true, 'assigned': true };

/* ★ B68-8(브론즈 68차): `{seconds}` 가지에 **NaN 검사가 없었다.** `free-period.js` 의
   `fpToDate` 는 그 검사를 한다 — 그래서 `{seconds: NaN}` 에서 두 길이 갈렸다:
   이쪽은 **잘못된 Date**(truthy 인데 쓸 수 없다), 저쪽은 `null`. 주석이 「**같은
   기준**」이라고 적어 둔 자리에 사본 어긋남이 있었고 아무것도 맞춰 보지 않았다 —
   **적어 둔 약속일수록 재는 사람이 없다**(A-589). 이제 시험이 둘을 맞춰 본다.
   ☆ 잘못된 Date 가 흐르면 「영업일 NaN일」·「D-NaN」이 화면에 뜬다. `null` 은
     「셀 일 아님」으로 제대로 빠진다 — 그래서 `null` 이 맞다. */
function lead_toDate(v) {
    if (!v) return null;
    if (v.toDate) { try { var d0 = v.toDate(); return isNaN(d0.getTime()) ? null : d0; } catch (e) { return null; } }
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    if (typeof v === 'object' && typeof v.seconds === 'number') {
        var d1 = new Date(v.seconds * 1000);
        return isNaN(d1.getTime()) ? null : d1;
    }
    /* ★ B69-7(청동 69차): A-771 이 `fpToDate` 의 글자 길에 `fpAnchorTz` 를 넣었는데
       **이 사본은 맨 `new Date(v)` 로 남았다.** 그래서 시간대 없는 날짜·시각
       글자에서 두 가지가 갈렸다(TZ=UTC 실측: '2026-11-30T15:00:00' → 사본 12-01 ·
       실제 11-30). B68-8 이 「두 구현을 맞춰 본다」를 세워 둔 바로 그 자리를
       **한 커밋 만에** 뚫었고 조용했다 — 시험 사례에 그 꼴이 없었기 때문이다.
       ☆ 실려 있으면 정본을 쓴다. 없을 때만 같은 계산을 여기서 한다. */
    if (typeof v === 'string') {
        var da = new Date(lead_anchorTz(v));
        return isNaN(da.getTime()) ? null : da;
    }
    var d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
}

/* ★ B69-7(청동 69차) — **사본이 갈렸다.** A-771 이 `fpToDate` 의 글자 길에
   `fpAnchorTz` 를 넣었는데 이 파일의 사본은 맨 `new Date(v)` 로 남았다. 그래서
   시간대 없는 날짜·시각 글자에서 두 가지가 달라졌다(TZ=UTC 실측:
   '2026-11-30T15:00:00' → 사본 12-01 · 정본 11-30). **B68-8 이 「두 구현을 맞춰
   본다」를 세워 둔 바로 그 자리를 한 커밋 만에 뚫었고 조용했다** — 시험 사례
   목록에 그 꼴이 없었기 때문이다.
   ☆ 정본은 `free-period.js` 의 `fpAnchorTz` 다. 실려 있으면 그것을 쓴다.
     이 사본이 남아 있는 까닭은 위 `lead_dayKey` 주석과 같다 — 정본을 못 받은
     상태(사내 방화벽·광고 차단기)에서도 인박스가 날짜를 틀리게 보이지 않게.
   ☆☆ 갈라짐을 막는 것은 **시험**이다: `tools/test-lead-reply.js` 6절이 두 구현을
     10여 가지 입력 꼴로 맞춰 본다. 이번에 그 목록에 네 꼴을 더했다. */
function lead_anchorTz(sv) {
    /* `LEAD_TZ_MIN` 선언이 이 함수보다 **아래**에 있다. var 끌어올림 때문에
       이름은 보이고, 이 함수는 글을 다 돌린 **뒤에야** 불리므로 값도 들어 있다
       (시험 81건이 5개 시간대에서 그것을 확인한다). */
    if (typeof fpAnchorTz === 'function') return fpAnchorTz(sv);
    var t = String(sv).trim();
    if (!t) return t;
    if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(t)) return t;
    var m = t.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/);
    if (!m) return t;
    var p2 = function (x) { x = String(x); return x.length < 2 ? '0' + x : x; };
    var mi = LEAD_TZ_MIN, sign = mi < 0 ? '-' : '+', a = Math.abs(mi);
    return m[1] + '-' + p2(m[2]) + '-' + p2(m[3]) + 'T'
         + p2(m[4] || 0) + ':' + p2(m[5] || 0) + ':' + p2(m[6] || 0)
         + sign + p2(Math.floor(a / 60)) + ':' + p2(a % 60);
}

/* ★ A-760(B67-1 과 같은 뿌리, 2026-12-01): 어떤 순간이든 **서울에서 그 날 0시**를
   가리키는 날 표식으로 바꾼다. 전에는 `getFullYear()`·`getMonth()`·`getDate()` 로
   잘라서 **보는 사람의 시간대**가 날짜를 바꿨다 — 한국 토요일 01:00 접수가
   UTC 에서는 금요일이고, 그러면 영업일 세기가 하루 어긋난다. 브론즈 67차는
   「어드민도 한국이니 지금은 영향 없음」이라 적었고 그 말은 맞다. 그런데
   **시험이 그 틈 때문에 결정적이지 못했다**(컨테이너는 UTC 라 토→월이 0으로
   나왔다). 재는 곳의 시간대가 답을 바꾸면 재는 것을 믿을 수 없다.
   ☆ `free-period.js` 의 `fpDay` 와 **같은 기준**이다. 그 파일이 실려 있으면
     그것을 쓰고, 없으면 같은 계산을 여기서 한다 — 어드민은 늘 싣지만
     이 파일만 올려 시험하는 자리가 있어서다. */
var LEAD_TZ_MIN = 9 * 60;      /* Asia/Seoul — free-period.js 의 FP_TZ_MIN 과 같아야 한다 */
function lead_dayKey(v) {
    if (typeof fpDay === 'function') return fpDay(v);
    var d = lead_toDate(v);
    if (!d) return null;
    var t = new Date(d.getTime() + LEAD_TZ_MIN * 60000);
    return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
}

/* 제출일 **다음** 영업일부터 오늘까지 센다. 월요일 제출이면 화=1 … 월=5.
   요일도 서울 기준으로 본다(표식이 UTC 자정이므로 `getUTCDay`). */
function lead_bizDaysSince(from, now) {
    var cur = lead_dayKey(from);
    if (!cur) return null;
    var end = lead_dayKey(now || new Date());
    if (!end || end.getTime() < cur.getTime()) return 0;   // 미래 날짜 — 0 으로 둔다
    cur = new Date(cur.getTime());
    var n = 0, guard = 0;
    while (cur.getTime() < end.getTime() && guard++ < 4000) {
        cur.setUTCDate(cur.getUTCDate() + 1);
        var dow = cur.getUTCDay();
        if (dow !== 0 && dow !== 6) n++;
    }
    return n;
}

/* 돌려주는 것: {state, days, left, en, ko}
   state — 'none'(셀 일 아님) · 'aging'(기한 없는 유형) · 'ok' · 'due' · 'over' */
function lead_due(it, now) {
    if (!it || !LEAD_OWING[String(it.status || '')]) return { state: 'none' };
    var days = lead_bizDaysSince(it.createdAt, now);
    if (days === null) return { state: 'none' };
    var sla = LEAD_SLA_BIZDAYS[String(it.type || '')];
    if (!sla) {
        return { state: 'aging', days: days,
                 en: days + ' business day' + (days === 1 ? '' : 's') + ' open',
                 ko: '영업일 ' + days + '일 경과' };
    }
    var left = sla - days;
    if (left > 0)  return { state: 'ok',   days: days, left: left, en: 'D-' + left,          ko: 'D-' + left };
    if (left === 0) return { state: 'due',  days: days, left: 0,    en: 'due today',          ko: '오늘까지' };
    return { state: 'over', days: days, left: left,
             en: (-left) + ' business day' + (left === -1 ? '' : 's') + ' overdue',
             ko: '기한 ' + (-left) + '일 초과' };
}

var lead_state = { items: [], lastDoc: null, hasMore: false, loading: false, error: false,
                   type: '', status: '', brand: '', due: '', authHooked: false,   // A-748: due
                   brands: null, brandsLoading: false, saving: false };

// ── 메타 조회 ──
function lead_typeMeta(key)     { for (var i = 0; i < LEAD_TYPES.length; i++)      if (LEAD_TYPES[i].key === key)      return LEAD_TYPES[i];      return null; }
function lead_statusMeta(key)   { for (var i = 0; i < LEAD_STATUSES.length; i++)   if (LEAD_STATUSES[i].key === key)   return LEAD_STATUSES[i];   return null; }
function lead_industryMeta(key) { for (var i = 0; i < LEAD_INDUSTRIES.length; i++) if (LEAD_INDUSTRIES[i].key === key) return LEAD_INDUSTRIES[i]; return null; }
function lead_findItem(id)  { for (var i = 0; i < lead_state.items.length; i++) if (lead_state.items[i].id === id) return lead_state.items[i]; return null; }
function lead_findBrand(id) { var bs = lead_state.brands || []; for (var i = 0; i < bs.length; i++) if (bs[i].id === id) return bs[i]; return null; }
function lead_label(it) { return String(it.name || '') + (it.company ? ' / ' + String(it.company) : ''); }   // 활동 로그 target.label

// ── 뱃지 — 모르는 값은 원문 그대로(이스케이프) ──
function lead_typeBadge(type) {
    var m = lead_typeMeta(type);
    return m ? '<span class="adm-type ' + m.cls + '" ' + tAttr(m.en, m.ko) + '>' + escapeHtml(t(m.en, m.ko)) + '</span>'
             : '<span class="adm-type">' + escapeHtml(type || '-') + '</span>';
}
function lead_statusBadge(status) {
    var m = lead_statusMeta(status);
    return m ? '<span class="status ' + m.cls + '" ' + tAttr(m.en, m.ko) + '>' + escapeHtml(t(m.en, m.ko)) + '</span>'
             : '<span class="status">' + escapeHtml(status || '-') + '</span>';
}
/* A-701: `category` 는 글자 하나이거나 배열이다(공개 폼에 따라 다르다).
   어느 쪽이든 한 줄로 읽히게 한다. 값 자체는 이미 사람이 읽는 말이라
   (가구·욕실…) 따로 지도를 두지 않는다 — 지도를 두면 사본이 하나 더 는다. */
/* A-712: 동의 기록 한 줄. 담긴 이름이 둘이므로 둘 다 받는다. */
function lead_consentRow(it) {
    var at = it.consentAt || it.privacyConsentAt || null;
    if (it.privacyConsent === true) {
        return dd('Privacy consent', '개인정보 동의',
                  t('Agreed', '동의함') + (at ? ' · ' + fmtDate(at) : ''));
    }
    /* 동의 기록이 없는 줄은 **눈에 띄어야 한다** — 규칙이 요구하므로 공개 폼으로
       들어온 것이라면 있어야 하고, 없다면 어드민이 손으로 넣은 리드이거나
       규칙이 열려 있던 시절의 옛 줄이다. 어느 쪽인지 알아야 한다. */
    return '<dt>' + escapeHtml(t('Privacy consent', '개인정보 동의')) + '</dt>'
         + '<dd style="color:#8a2b2b;">'
         + escapeHtml(t('No consent record on this lead.', '이 리드에는 동의 기록이 없습니다.'))
         + '</dd>';
}

function lead_catLabel(v) {
    return (Array.isArray(v) ? v : [v])
        .map(function (x) { return String(x == null ? '' : x).trim(); })
        .filter(Boolean).join(' · ');
}
function lead_industryLabel(key) { var m = lead_industryMeta(key); return m ? t(m.en, m.ko) : String(key || ''); }
function lead_sourceLabel(key)   { var m = LEAD_SOURCES[key];     return m ? t(m.en, m.ko) : String(key || ''); }

// ── 화면 그리기. el = #tab-leads. 뼈대는 한 번만, 이후 호출은 다시 읽기만 ──
function leads_render(el) {
    el = el || document.getElementById('tab-leads');
    if (!el) return;
    if (!document.getElementById('leadTable')) {
        var html = '<div class="section-card adm-leads">'
            + '<div class="adm-toolbar">'
            + leads_selectHtml('leadType',   [{ key: '', en: 'All types',    ko: '전체 유형' }].concat(LEAD_TYPES),    lead_state.type)
            + leads_selectHtml('leadStatus', [{ key: '', en: 'All statuses', ko: '전체 상태' }].concat(LEAD_STATUSES), lead_state.status)
            /* A-748: 기한을 재기 시작했으니 **거를 수도 있어야** 한다 — 아니면
               어드민이 리드 수만큼 눈으로 훑어야 누가 늦었는지 안다(B65-10 과 같은 결). */
            + leads_selectHtml('leadDue', [
                  { key: '',      en: 'Any deadline',   ko: '기한 전체' },
                  { key: 'over',  en: 'Overdue only',   ko: '기한 초과만' },
                  { key: 'due',   en: 'Due today',      ko: '오늘까지' },
                  { key: 'aging', en: 'Open 5+ days',   ko: '5일 이상 경과' }
              ], lead_state.due)
            + '<select id="leadBrand"></select>'
            + '<div class="adm-spacer"></div>'
            + '<button type="button" class="act-btn act-add" id="leadNewBtn" ' + tAttr('+ Manual entry', '+ 수동 등록') + '>' + escapeHtml(t('+ Manual entry', '+ 수동 등록')) + '</button>'
            + '<button type="button" class="act-btn act-view" id="leadRefreshBtn" ' + tAttr('Refresh', '새로고침') + '>' + escapeHtml(t('Refresh', '새로고침')) + '</button>'
            + '</div>'
            + '<div class="adm-msg" id="leadMsg"></div>'
            /* ★★ A-752(브론즈 66차 B66-2, 2026-12-01): 이 표가 **가로 스크롤 상자 없이**
               그려졌다. `admin/dashboard.html` 의 손으로 쓴 표 **넷은 전부**
               `<div class="adm-table-wrap">` 안에 있고 `view-logs.js` 도 그렇다 —
               **JS 로 그리는 다섯 모듈만** 안 받았다(A-197 의 처방이 형제에 안 왔다).
               `.adm-table-wrap` 이 `overflow-x:auto` + `-webkit-overflow-scrolling:touch`
               + `overscroll-behavior-x:contain` 을 주는 유일한 자리다(`admin/admin.css:332-336`).
               없으면 `admin/admin.css:93-100`(R-072)이 이미 적어 둔 증상이 돌아온다 —
               **「폭 규칙이 없으면 어느 한 열이 1글자씩 세로로 쌓인다」**.
               승리님이 폰으로 보는 화면이고, 리드 표는 **8열**이다. */
            + '<div class="adm-table-wrap"><table><thead>' + leads_theadHtml() + '</thead><tbody id="leadTable"></tbody></table></div>'
            + '<div class="adm-more"><button type="button" class="act-btn act-add" id="leadMoreBtn" style="display:none;" ' + tAttr('Load more', '더 보기') + '>' + escapeHtml(t('Load more', '더 보기')) + '</button></div>'
            + '</div>';
        el.innerHTML = html;
        document.getElementById('leadType').addEventListener('change',   function () { lead_state.type = this.value;   leads_draw(); });
        document.getElementById('leadStatus').addEventListener('change', function () { lead_state.status = this.value; leads_draw(); });
        document.getElementById('leadDue').addEventListener('change',    function () { lead_state.due = this.value;    leads_draw(); });   // A-748
        document.getElementById('leadBrand').addEventListener('change',  function () { lead_state.brand = this.value;  leads_draw(); });
        document.getElementById('leadNewBtn').addEventListener('click', lead_openForm);
        document.getElementById('leadRefreshBtn').addEventListener('click', function () { leads_load(false); leads_loadBrands(true); });
        document.getElementById('leadMoreBtn').addEventListener('click', function () { leads_load(true); });
        // [보기] — onclick 문자열 대신 data-lead-view + 위임 (리스크 4 ①)
        document.getElementById('leadTable').addEventListener('click', function (e) {
            var b = e.target.closest('[data-lead-view]');
            if (b) lead_view(b.getAttribute('data-lead-view'));
        });
        leads_fillBrandFilter();
    }
    leads_load(false);
    leads_loadBrands(false);
}

// ── <select> — option 도 data-en/ko 짝 + 현재 언어 텍스트 (view-logs.js 와 같은 방식) ──
function leads_selectHtml(id, options, current) {
    var html = '<select id="' + escapeAttr(id) + '">';
    for (var i = 0; i < options.length; i++) {
        var o = options[i];
        html += '<option value="' + escapeAttr(o.key) + '"' + (o.key === current ? ' selected' : '') + ' ' + tAttr(o.en, o.ko) + '>' + escapeHtml(t(o.en, o.ko)) + '</option>';
    }
    return html + '</select>';
}

function leads_theadHtml() {
    var html = '<tr>';
    for (var i = 0; i < LEAD_COLUMNS.length; i++) {
        html += '<th ' + tAttr(LEAD_COLUMNS[i].en, LEAD_COLUMNS[i].ko) + '>' + escapeHtml(t(LEAD_COLUMNS[i].en, LEAD_COLUMNS[i].ko)) + '</th>';
    }
    return html + '</tr>';
}

// ── 승인 브랜드 목록 (배정 select · 브랜드 필터). 단일 where — 복합 색인 없음. 실패는 토스트 ──
function leads_loadBrands(force) {
    if (lead_state.brandsLoading) return;
    if (lead_state.brands && !force) { leads_fillBrandFilter(); return; }
    if (typeof db === 'undefined' || typeof auth === 'undefined' || !auth.currentUser) return;   // 로그인 전: leads_load 가 auth 를 기다린 뒤 다시 부른다
    lead_state.brandsLoading = true;
    db.collection('brands').where('status', '==', 'approved').get().then(function (snap) {
        /* A-480(2026-11-12): email 은 공개 브랜드 문서에서 빼고
           `brands/{id}/internal/contact` 로 옮겼다 — 병합해서 읽는다.
           못 읽은 브랜드는 email 이 빈 문자열로 남고, 배정 메일 쪽이 이미
           그 경우를 「메일 주소가 없습니다」로 말한다(이 파일 아래 lead_sendAssignMail). */
        var metas = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data() || {}); });
        return admMergeBrandContacts(metas).then(function (merged) {
            var list = merged.map(function (b) {
                return { id: b.id, name: String(b.brandName || ''), email: String(b.email || '') };
            });
            list.sort(function (a, b) { return a.name.localeCompare(b.name); });
            lead_state.brands = list;
            lead_state.brandsLoading = false;
            leads_fillBrandFilter();
        });
    }).catch(function (err) {
        lead_state.brandsLoading = false;
        console.error('[leads] brands read failed', err);
        showToast(t('Could not load approved brands: ', '승인 브랜드 목록 읽기 실패: ') + ((err && err.code) || ''), 'error');
    });
}

// 브랜드 필터 옵션: 전체 / 미배정 / 승인 브랜드 각각. 현재 선택은 유지
function leads_fillBrandFilter() {
    var sel = document.getElementById('leadBrand');
    if (!sel) return;
    var cur = lead_state.brand;
    var html = '<option value="" ' + tAttr('All brands', '전체 브랜드') + '>' + escapeHtml(t('All brands', '전체 브랜드')) + '</option>'
        + '<option value="__none"' + (cur === '__none' ? ' selected' : '') + ' ' + tAttr('Unassigned', '미배정') + '>' + escapeHtml(t('Unassigned', '미배정')) + '</option>';
    var bs = lead_state.brands || [];
    for (var i = 0; i < bs.length; i++) {
        html += '<option value="' + escapeAttr(bs[i].id) + '"' + (cur === bs[i].id ? ' selected' : '') + '>' + escapeHtml(bs[i].name || bs[i].id) + '</option>';
    }
    sel.innerHTML = html;
}

// 배정 select 옵션 (수동 등록 폼 · 상세 모달). value = brandId
function leads_brandOptionsHtml(current, noneEn, noneKo) {
    var html = '<option value="" ' + tAttr(noneEn, noneKo) + '>' + escapeHtml(t(noneEn, noneKo)) + '</option>';
    var bs = lead_state.brands || [];
    for (var i = 0; i < bs.length; i++) {
        html += '<option value="' + escapeAttr(bs[i].id) + '"' + (current === bs[i].id ? ' selected' : '') + '>' + escapeHtml(bs[i].name || bs[i].id) + '</option>';
    }
    return html;
}

// ── 읽기. more=true 면 마지막 문서 다음부터 200건 더 (startAfter) ──
function leads_load(more) {
    if (lead_state.loading) return;
    if (typeof db === 'undefined' || typeof auth === 'undefined' || !auth.currentUser) { leads_waitAuth(); return; }   // 로그인 전 진입(#leads 직접 열기)
    if (!more) { lead_state.items = []; lead_state.lastDoc = null; lead_state.hasMore = false; }
    var q = db.collection('leads').orderBy('createdAt', 'desc').limit(LEAD_PAGE_SIZE);   // 단일 필드 — 복합 색인 불필요
    if (more && lead_state.lastDoc) q = q.startAfter(lead_state.lastDoc);
    lead_state.loading = true;
    lead_state.error = false;
    leads_msg('Loading…', '불러오는 중…', false);
    q.get().then(function (snap) {
        snap.forEach(function (d) { lead_state.items.push(Object.assign({ id: d.id }, d.data())); });
        if (typeof admRegisterCache === 'function') admRegisterCache('leads', lead_state.items);   // 6단계 통합 검색 캐시(추가 읽기 없음)
        if (snap.size) lead_state.lastDoc = snap.docs[snap.docs.length - 1];
        lead_state.hasMore = snap.size === LEAD_PAGE_SIZE;
        lead_state.loading = false;
        leads_draw();
    }).catch(function (err) {
        lead_state.loading = false;
        lead_state.error = true;
        console.error('[leads] read failed', err);
        var code = (err && err.code) || (err && err.message) || '';
        leads_msg(code === 'permission-denied'
            ? t('Read failed (permission-denied) — check that the leads rule is published', '읽기 실패(permission-denied) — leads 규칙 게시 여부 확인')
            : t('Read failed: ', '읽기 실패: ') + code, true);
        leads_draw();   // 표는 비우되 오류문은 error 플래그로 유지
    });
}

// 로그인 완료를 한 번만 기다렸다가 다시 읽는다 (view-logs.js 의 logs_waitAuth 와 같은 방식)
function leads_waitAuth() {
    if (lead_state.authHooked || typeof auth === 'undefined') return;
    lead_state.authHooked = true;
    leads_msg('Sign in required', '로그인 필요', false);
    var un = auth.onAuthStateChanged(function (u) {
        if (!u) return;
        if (typeof un === 'function') un();
        lead_state.authHooked = false;
        leads_load(false);
        leads_loadBrands(false);
    });
}

// ── 클라이언트 필터: 유형 · 상태 · 브랜드('' 전체, '__none' 미배정, 그 외 brandId) ──
function leads_filtered() {
    var type = lead_state.type, status = lead_state.status, brand = lead_state.brand;
    var due = lead_state.due;                       // A-748
    var nowRef = new Date();                        // A-748: 한 번만 만든다 — 행마다 만들면 경계에서 답이 갈린다
    return lead_state.items.filter(function (it) {
        if (type && it.type !== type) return false;
        if (status && it.status !== status) return false;
        if (brand === '__none') { if (it.brandId) return false; }
        else if (brand && it.brandId !== brand) return false;
        /* A-748: 선택칸을 만들어 두고 여기 안 넣으면 **아무 일도 안 하는 거르개**가
           된다(`check-dead-buttons.py` 가 잡는 그 모양). 「5일 이상 경과」는
           기한 없는 유형(aging)과 초과한 건을 함께 본다 — 둘 다 오래 묵은 것이다. */
        if (due) {
            var d = lead_due(it, nowRef);
            if (due === 'over'  && d.state !== 'over') return false;
            if (due === 'due'   && d.state !== 'due')  return false;
            if (due === 'aging' && !((d.state === 'aging' && d.days >= 5) || d.state === 'over' || d.state === 'due')) return false;
        }
        return true;
    });
}

function leads_draw() {
    var tbody = document.getElementById('leadTable');
    if (!tbody) return;
    var list = leads_filtered();
    tbody.innerHTML = list.length
        ? leads_rowsHtml(list)
        : '<tr><td colspan="' + LEAD_COLUMNS.length + '" class="adm-muted">' + tSpan('No leads', '리드 없음') + '</td></tr>';
    var more = document.getElementById('leadMoreBtn');
    if (more) more.style.display = lead_state.hasMore ? '' : 'none';
    if (!lead_state.loading && !lead_state.error) {   // 오류 상태면 요약문으로 덮지 않는다
        /* A-748: 초과 건수는 **거르개를 안 걸어도** 보여야 한다 — 거르개는
           찾으러 간 사람만 쓴다. 불러온 것 전체에서 센다(화면에 보이는 것이 아니라). */
        var over = 0;
        for (var oi = 0; oi < lead_state.items.length; oi++) {
            if (lead_due(lead_state.items[oi], new Date()).state === 'over') over++;
        }
        leads_msg('Showing ' + list.length + ' of ' + lead_state.items.length + ' loaded'
            + (over ? ' · ' + over + ' overdue' : ''),
            '불러온 ' + lead_state.items.length + '건 중 ' + list.length + '건 표시'
            + (over ? ' · 기한 초과 ' + over + '건' : '')
            + (lead_state.hasMore ? t(' — more available', ' — 더 있음') : ''), false);
    }
}

function leads_msg(enOrText, koOrIsErr, maybeIsErr) {
    var el = document.getElementById('leadMsg');
    if (!el) return;
    var isErr;
    if (typeof koOrIsErr === 'string') {
        /* 이중언어 모드 (A-029 와 같은 꼴, R-029 = A-215 로 이 파일에도 추가).
           `t(en, ko)` 로 **미리 고른 한 문자열**을 넘기면 lang.js 가 나중에 바꿀 근거가
           없어, KO 로 그린 뒤 EN 으로 토글해도 한글이 그대로 남는다. 짝으로 넘겨야 한다. */
        var en = enOrText, ko = koOrIsErr;
        isErr = maybeIsErr;
        el.setAttribute('data-en', en);
        el.setAttribute('data-ko', ko);
        el.textContent = admLang() === 'ko' ? ko : en;
    } else {
        el.removeAttribute('data-en');
        el.removeAttribute('data-ko');
        el.textContent = enOrText || '';
        isErr = koOrIsErr;
    }
    el.classList.toggle('err', !!isErr);
}

/* A-748(2026-11-30): **경과를 재는 코드가 0곳이었다**(브론즈 65차 B65-6).
   `sourcing-inquiry.html:147` 이 「영업일 5일 이내」를 약속하는데, 이 표에는
   나이 표시도, 오래된 것 강조도, 나이 거르개도 없었다 — 어드민이 날짜를 손으로
   세지 않으면 약속을 지킬 방법이 없었다.
   2026-11-30 승리님: 「디데이가 어드민에 있거나 해야 카운트가 되지 않을까」 — 맞다.
   ★ 기한을 약속한 유형(`sourcing`)만 D-day 로, 나머지는 **경과만 중립으로** 보인다.
     없는 약속을 화면이 만들어 내지 않게 한다. */
function lead_dueHtml(it) {
    var d = lead_due(it, new Date());
    if (d.state === 'none') return '';
    var color = (d.state === 'over') ? '#b91c1c'
              : (d.state === 'due')  ? '#b45309'
              : (d.state === 'aging' && d.days >= 5) ? '#8a7a55'
              : '#6b6459';
    var weight = (d.state === 'over' || d.state === 'due') ? '700' : '400';
    var title = (d.state === 'aging')
        ? t('No response deadline was promised for this type.', '이 유형에는 약속한 응답 기한이 없습니다.')
        : t('Promised: within 5 business days (sourcing inquiry).', '약속: 영업일 5일 이내 (소싱 문의).');
    return '<small class="adm-log-sub" style="color:' + color + ';font-weight:' + weight + ';" title="'
        + escapeAttr(title) + '" ' + tAttr(d.en, d.ko) + '>' + escapeHtml(t(d.en, d.ko)) + '</small>';
}

/* ── 손님 답변 메일 (A-749) ─────────────────────────────────────────
   `admin/consultations.html` 의 `cons_sendAnswerMail`(A-735)·
   `admin/js/view-inquiries.js` 의 `inq_sendAnswerMail` 과 **같은 패턴**:
     · 평문 · `to` + `message.subject/text` 세 키만(A-569 가 규칙에서 못 박았다)
     · 제목은 190자에서 자른다(`subject.size() < 200`)
     · 실패하면 **토스트로 알린다**(A-577: 여기만 조용하면 어드민은 손님이 받은 줄 안다)
     · `replyTo` 는 담을 수 없으므로 본문에 `office@archinode.org` 를 적는다(A-737)
   ★ 성공 토스트를 **먼저** 띄우고 메일을 나중에 부른다 — 거꾸로 놓으면 경고가
     초록 토스트에 덮인다(A-740 ② 에서 자문 화면이 그랬다). */
var LEAD_REPLY_SUBJECT_MAX = 190;

/* ★ B67-13(브론즈 67차, 2026-12-01): 답변 칸·단추를 그리는 조건은
   **쓸 수 있는 이메일이 있나** 하나뿐인데(`leadReplyTo`), 그 안의 글은 전부
   **소싱 고정**이었다 — 제목 「Re: your sourcing inquiry」, 본문 「Thank you for
   your sourcing inquiry. Here is what we found:」, 어드민 안내 「영업일 5일 이내 회신」.
   `LEAD_TYPES` 는 다섯이고, 기한을 약속한 것은 `LEAD_SLA_BIZDAYS` 가 말하듯
   **소싱 하나뿐**이다. 그래서 샘플을 요청한 건축가가 「Re: your **sourcing
   inquiry**」를 받았다 — 자기가 보낸 것과 다른 이름으로 불리고, 「we found」가
   무엇을 찾았다는 것인지 맥락이 안 맞는다.
   ☆ **A-748 이 바로 이 파일에서 같은 실수를 피했다** — `lead_dueHtml` 은 기한 없는
     유형에 「이 유형에는 약속한 응답 기한이 없습니다」를 띄우고, A-748 줄이
     「**약속하지 않은 기한을 화면이 만들어 내지 않게 한다**」를 교훈으로 적었다.
     이틀 뒤 A-749 가 그 바로 위 18줄에 「영업일 5일 이내 회신」을 **모든 유형에**
     박았다. **교훈을 적어 둔 파일 안에서 교훈이 안 지켜졌다**(A-717 모양). */
var LEAD_REPLY_WORDS = {
    'quote':          { subj: 'Re: your quote request',
                        open: 'Thank you for your request for a quote. Here is what we have:' },
    'sample-request': { subj: 'Re: your sample request',
                        open: 'Thank you for your sample request. Here is where it stands:' },
    'brand-inquiry':  { subj: 'Re: your inquiry',
                        open: 'Thank you for your inquiry. Here is what we can tell you:' },
    'sourcing':       { subj: 'Re: your sourcing inquiry',
                        open: 'Thank you for your sourcing inquiry. Here is what we found:' },
    'dealer':         { subj: 'Re: your dealer enquiry',
                        open: 'Thank you for getting in touch about dealer coverage. Here is what we have:' }
};
/* 모르는 유형에는 **중립** 문구를 쓴다 — 지어낸 이름으로 부르지 않는다 */
var LEAD_REPLY_FALLBACK = { subj: 'Re: your message', open: 'Thank you for getting in touch. Here is our reply:' };
function lead_replyWords(it) {
    var k = String((it && it.type) || '');
    return LEAD_REPLY_WORDS[k] || LEAD_REPLY_FALLBACK;
}

function lead_replySubject(it) {
    var s = '[ARCHINODE] ' + lead_replyWords(it).subj;
    var c = String((it && (it.company || it.productName)) || '').replace(/\s+/g, ' ').trim();
    if (c) s += ' — ' + c;
    return s.length > LEAD_REPLY_SUBJECT_MAX ? s.slice(0, LEAD_REPLY_SUBJECT_MAX - 1) + '…' : s;
}
/* ★ B68-7(브론즈 68차): 답변 칸·단추를 그리는 조건이 `leadReplyTo`(쓸 수 있는
   이메일이 있나) **하나뿐**이라 상태를 보지 않았다. 그래서 `spam` 으로 표시한
   리드의 상세에도 「답변 보내기」가 떠 있고, 누르면 **스팸 주소로 메일이 나가고**
   `repliedAt` 이 찍혔다 — 스팸 발신자에게 **살아 있는 사람이 읽는 메일함**임을
   확인시켜 주는 일이다.
   ☆ `spam` 이 `LEAD_ORDER` 맨 뒤라 상태가 되살아나지는 않았다(그건 우연히 맞았다).
     뜻은 다르다: `spam` 은 **나중 단계가 아니라 옆가지**다. 그래서 차례가 아니라
     **「답하지 않는 상태」 집합**으로 따로 적는다 — 뜻과 같은 모양으로. */
var LEAD_NO_REPLY = { 'spam': true };

/* ★ 「답해도 되는가」를 **한 자리**로 모은다. 전에는 문지기가 둘(그리는 쪽과 보내는
   쪽)이었는데 **각자 판단**했다 — 하나를 떼도 다른 하나가 막아서 시험이 어느 쪽이
   살아 있는지 못 가렸다(깨뜨리기가 조용했다). 둘이 같은 함수를 부르면 그 함수 하나를
   재는 것으로 둘 다 덮인다. ☆ A-604 가 적은 「한 곳에 모으는 것은 그 한 곳이 모든
   쪽에 닿을 때만 고친 것이다」의 짝 — 모아야 **잴 수** 있다. */
function lead_canReply(it, to) {
    if (!it) return false;
    if (LEAD_NO_REPLY[String(it.status || '')]) return false;
    /* `to` 를 주면 **그 주소**를 본다 — `lead_sendReply(it, to)` 는 주소를 둘째
       인자로 받고(그리는 쪽이 `leadReplyTo` 로 미리 고른다), 안 주면 리드의 주소를
       본다. 두 자리가 **같은 함수**를 부르게 하려면 둘 다 받아야 한다. */
    /* ★ B69-6(청동 69차): 처음에는 `to === ''` 도 「안 준 것」으로 보고 `it.email`
       로 되돌아갔다. 그러면 `lead_canReply(it, '')` 가 **true** 를 내는데
       `lead_sendReply` 는 그 뒤 `to: to` 를 메일 문서에 그대로 쓴다 — **판단한
       주소와 보내는 주소가 다르다.** 빈 글자는 「주어졌고 쓸 수 없다」로 읽는다.
       (지금 그 길로 닿지는 않지만, A-769 의 목적이 「한 자리로 모아 **잴 수**
        있게」였고 그 한 자리를 홀로 재면 빈 받는이를 통과시켰다.) */
    var e = String((to === undefined || to === null) ? (it.email || '') : to).trim();
    return e.length > 5 && e.indexOf('@') > 0;
}

function lead_sendReply(it, to) {
    if (!lead_canReply(it, to)) {
        showToast(t('No reply is sent for this lead.',
                    '이 리드에는 답변을 보내지 않습니다.'), 'warn');
        return;
    }
    var ta = document.getElementById('ldReply');
    var body = ta ? String(ta.value || '').trim() : '';
    if (!body) { showToast(t('Write the reply first.', '답변 내용을 먼저 적어 주세요.'), 'warn'); return; }
    var btn = document.getElementById('ldReplyBtn');
    if (lead_state.replying) return;                 // A-747 과 같은 재진입 깃발
    lead_state.replying = true;
    if (btn) btn.disabled = true;
    function unlock() { lead_state.replying = false; if (btn) btn.disabled = false; }

    var lines = ['Dear ' + String((it && it.name) || 'there') + ',', ''];
    lines.push(lead_replyWords(it).open);     /* B67-13: 유형에 맞는 첫 줄 */
    lines.push('');
    lines.push(body);
    lines.push('', 'If you have further questions, write to office@archinode.org.', '',
               'Best regards,', 'ARCHINODE Team', 'https://archinodekr.com');

    /* 보낸 사실을 **리드에도 남긴다** — 안 남기면 어드민이 같은 답을 두 번 보낸다.
       `repliedAt` 은 어드민만 쓸 수 있는 칸이다(공개 create 의 `hasOnly` 밖). */
    var ref = db.collection('leads').doc(it.id);
    var batch = db.batch();
    batch.set(db.collection('mail').doc(), {
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        to: to,
        message: { subject: lead_replySubject(it), text: lines.join('\n') }
    });
    /* ★ B67-14(브론즈 67차): 전에는 **지금 상태를 안 보고** `contacted` 로 못 박았다.
       `LEAD_STATUSES` 차례는 `new → assigned → contacted → shipped → closed → spam` 이다.
       그래서 `shipped`(샘플 발송함) 리드에 답변을 보내면 상태가 **뒤로 갔다** —
       「발송함」이라는 사실이 지워지고, 배정 브랜드가 포털에서 보는 상태도 뒤로 간다.
       A-722 가 넣은 `shipped` 의 뜻이 사라진다.
       ☆ 포털 쪽은 A-730 ②ⓐ 로 「지금 상태가 선택지에 남는가」를 유형×상태 전수로
         막아 뒀는데 **어드민의 이 길은 그 밖이었다.**
       ☆☆ `contacted` 보다 **앞선** 상태일 때만 올린다. 뒤선 상태(`shipped`·`closed`·
         `spam`)는 그대로 둔다 — 답변을 보낸 사실은 `repliedAt` 이 말한다. */
    /* ★ B68-6(브론즈 68차): 전에는 여기에 상태 차례를 **손으로 베낀 둘째 사본**이
       있었다. 바로 위 주석이 「`LEAD_STATUSES` 차례는 …」이라고 적어서 읽는 사람은
       파생된 값이라고 믿는데, 묶는 장치가 없었다. 구체적 고장: `LEAD_STATUSES`
       중간에 상태를 하나 끼우면(A-722 가 `shipped` 로 **실제로 했던 일** — 그때
       주석도 안 따라와 A-728 이 잡았다) `indexOf` 가 −1 → `curIdx = 0` →
       `advance = true` → **그 리드가 `contacted` 로 뒤로 간다.** B67-14 가 고친
       결함이 「상태를 더한다」는 다른 입구로 되살아난다.
       ☆ 한 줄로 **갈라질 수 없게** 만든다 — 정본에서 뽑는다. */
    var LEAD_ORDER = LEAD_STATUSES.map(function (x) { return x.key; });
    var curIdx = LEAD_ORDER.indexOf(String((it && it.status) || 'new'));
    /* ☆ 모르는 값은 **올리지 않는다.** 전에는 맨 앞(0)으로 떨어뜨려 `contacted` 로
       올렸는데, 모르는 상태를 아는 상태로 바꾸는 것은 **자료를 지어내는 것**이다.
       A-686 의 「「없다」를 「모른다」로 읽지 말라」와 같은 자리다. */
    if (curIdx < 0) curIdx = LEAD_ORDER.length;
    var upd = {
        repliedAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    var advance = curIdx < LEAD_ORDER.indexOf('contacted');
    if (advance) upd.status = 'contacted';
    batch.update(ref, upd);
    batch.commit().then(function () {
        unlock();
        if (advance) it.status = 'contacted';
        it.repliedAt = new Date(); it.updatedAt = new Date();
        showToast(t('Reply sent to the customer', '손님에게 답변을 보냈습니다'), 'success');
        closeModal();
        leads_draw();
    }).catch(function (err) {
        console.error('[lead] 답변 메일 실패', err);
        unlock();
        showToast(t('Could not send the reply: ', '답변을 보내지 못했습니다: ') + ((err && err.message) || ''), 'error');
    });
}

// ── 행 HTML — 모든 값 escapeHtml/escapeAttr (연락처·본문은 외부 입력) ──
function leads_rowsHtml(list) {
    var html = '';
    for (var i = 0; i < list.length; i++) {
        var it = list[i] || {};
        html += '<tr>'
            + '<td class="adm-nowrap">' + escapeHtml(fmtDate(it.createdAt)) + lead_dueHtml(it) + '</td>'
            + '<td>' + lead_typeBadge(it.type) + '</td>'
            + '<td>' + escapeHtml(it.name || '-') + (it.company ? '<small class="adm-log-sub">' + escapeHtml(it.company) + '</small>' : '') + '</td>'
            + '<td>' + escapeHtml(it.email || '-') + (it.phone ? '<small class="adm-log-sub">' + escapeHtml(it.phone) + '</small>' : '') + '</td>'
            + '<td>' + escapeHtml(it.productName || '-') + (it.productId ? '<small class="adm-log-sub">' + escapeHtml(it.productId) + '</small>' : '') + '</td>'
            + '<td>' + escapeHtml(it.brandName || '-') + '</td>'
            + '<td>' + lead_statusBadge(it.status)
            /* A-618: 알림이 안 들어간 표시가 **상세 화면에만** 있었다. 목록에서는
               안 보이니, 메일이 안 왔을 때 어느 건이 그런지 리드를 하나씩 열어
               봐야만 알 수 있었다. 알림 실패는 목록에서 바로 보여야 한다 —
               손님은 보냈다고 믿고 기다리고 있다. */
            + (it.notifyPending
                ? ' <span class="adm-badge" style="background:#8a2b2b;color:#fff;" title="'
                    + escapeAttr(t('Admin e-mail was NOT queued for this lead.', '이 리드는 알림 메일이 들어가지 않았습니다.'))
                    + '">' + escapeHtml(t('no e-mail', '알림 실패')) + '</span>'
                : '')
            + '</td>'
            + '<td><button type="button" class="act-btn act-view" data-lead-view="' + escapeAttr(it.id) + '" ' + tAttr('View', '보기') + '>' + escapeHtml(t('View', '보기')) + '</button></td>'
            + '</tr>';
    }
    return html;
}

// ── 입력값 읽기 (trim). 없으면 '' ──
function lead_val(id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; }
function lead_showErr(id, text) { var el = document.getElementById(id); if (!el) return; el.textContent = text || ''; el.style.display = text ? 'block' : 'none'; }

// ── [+ 수동 등록] 폼 (admin-core.js openModal 재사용) ──
function lead_openForm() {
    var field = function (id, en, ko, tag, extra) {
        return '<label for="' + id + '" ' + tAttr(en, ko) + '>' + escapeHtml(t(en, ko)) + '</label>'
            + (tag === 'textarea' ? '<textarea id="' + id + '"></textarea>' : '<input type="' + (tag || 'text') + '" id="' + id + '"' + (extra || '') + '>');
    };
    var html = '<h2 ' + tAttr('Register a lead', '리드 수동 등록') + '>' + escapeHtml(t('Register a lead', '리드 수동 등록')) + '</h2>'
        + '<p class="adm-set-intro">' + escapeHtml(t('For leads that arrived by phone or email. Saved as status "new"; pick a brand below to assign it right away.',
                                                    '전화·메일로 들어온 리드용. 상태 "신규"로 저장되며, 아래에서 브랜드를 고르면 바로 배정합니다.')) + '</p>'
        + '<div class="adm-form">'
        + '<div class="adm-grid2">'
        +   '<div><label for="lf_type" ' + tAttr('Type *', '유형 *') + '>' + escapeHtml(t('Type *', '유형 *')) + '</label>' + leads_selectHtml('lf_type', LEAD_TYPES, 'quote') + '</div>'
        +   '<div><label for="lf_industry" ' + tAttr('Industry', '업종') + '>' + escapeHtml(t('Industry', '업종')) + '</label>'
        +     leads_selectHtml('lf_industry', [{ key: '', en: 'Select industry', ko: '업종 선택' }].concat(LEAD_INDUSTRIES), '') + '</div>'
        + '</div>'
        + '<div class="adm-grid2">'
        +   '<div>' + field('lf_name', 'Name *', '이름 *') + '</div>'
        +   '<div>' + field('lf_company', 'Company', '회사') + '</div>'
        + '</div>'
        + '<div class="adm-grid2">'
        +   '<div>' + field('lf_email', 'Email *', '이메일 *', 'email') + '</div>'
        +   '<div>' + field('lf_phone', 'Phone', '전화', 'tel') + '</div>'
        + '</div>'
        + field('lf_message', 'Message *', '본문 *', 'textarea')
        + '<div class="adm-grid2">'
        +   '<div>' + field('lf_productName', 'Product name (optional)', '제품명 (선택)') + '</div>'
        +   '<div>' + field('lf_productId', 'Product doc id (optional)', '제품 문서 id (선택)') + '</div>'
        + '</div>'
        + '<label for="lf_brand" ' + tAttr('Assign to brand (optional)', '배정 브랜드 (선택)') + '>' + escapeHtml(t('Assign to brand (optional)', '배정 브랜드 (선택)')) + '</label>'
        + '<select id="lf_brand">' + leads_brandOptionsHtml('', '— not now —', '— 나중에 —') + '</select>'
        + '<div class="adm-err" id="lfErr"></div>'
        + '<div class="adm-form-actions">'
        +   '<button type="button" class="act-btn adm-btn-cancel" id="lfCancelBtn" ' + tAttr('Cancel', '취소') + '>' + escapeHtml(t('Cancel', '취소')) + '</button>'
        +   '<button type="button" class="act-btn act-add" id="lfSaveBtn" ' + tAttr('Save', '저장') + '>' + escapeHtml(t('Save', '저장')) + '</button>'
        + '</div>'
        + '</div>';
    openModal(html);
    document.getElementById('lfCancelBtn').addEventListener('click', closeModal);
    document.getElementById('lfSaveBtn').addEventListener('click', lead_saveManual);
    document.getElementById('lf_name').focus();
}

// ── 수동 등록 저장 — status 'new' · source 'admin-manual' · createdAt serverTimestamp(규칙 == request.time) · history 첫 줄 ──
function lead_saveManual() {
    if (lead_state.saving) return;
    if (typeof db === 'undefined' || typeof auth === 'undefined' || !auth.currentUser) { showToast(t('Sign in required', '로그인 필요'), 'error'); return; }
    var data = {
        type: lead_val('lf_type'), name: lead_val('lf_name'), company: lead_val('lf_company'),
        email: lead_val('lf_email'), phone: lead_val('lf_phone'), industry: lead_val('lf_industry'),
        message: lead_val('lf_message'), productName: lead_val('lf_productName'), productId: lead_val('lf_productId')
    };
    var brandId = lead_val('lf_brand');
    var problems = [];
    if (!lead_typeMeta(data.type)) problems.push(t('Type is required.', '유형을 고르세요.'));
    if (!data.name) problems.push(t('Name is required.', '이름을 입력하세요.'));
    if (!(data.email.length > 5 && data.email.indexOf('@') > 0)) problems.push(t('A valid email is required.', '올바른 이메일을 입력하세요.'));   // 규칙: email.size() > 5
    if (!data.message) problems.push(t('Message is required.', '본문을 입력하세요.'));
    if (data.industry && !lead_industryMeta(data.industry)) data.industry = '';
    if (problems.length) { lead_showErr('lfErr', problems.join('\n')); return; }
    lead_showErr('lfErr', '');
    var by = auth.currentUser.email || '';
    var at0 = new Date().toISOString();
    var entry = { status: 'new', byRole: 'admin', at: at0 };                                  // A-481 문서용(뼈대)
    var privEntry0 = { status: 'new', by: by, at: at0, note: 'manual entry' };                // internal/admin 용
    var doc = {
        type: data.type, status: 'new',
        brandId: '', brandName: '',                       // 배정은 별도 update (create 는 규칙상 'new' 만)
        productId: data.productId, productName: data.productName,
        name: data.name, company: data.company, email: data.email, phone: data.phone, industry: data.industry, message: data.message,
        source: 'admin-manual', userId: '', brandNote: '',   // A-481: adminNote 는 internal/admin 에
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        assignedAt: null,
        history: [entry]
    };
    var btn = document.getElementById('lfSaveBtn');
    lead_state.saving = true;
    if (btn) btn.disabled = true;
    db.collection('leads').add(doc).then(function (ref) {
        lead_state.saving = false;
        // A-481: 어드민 이메일이 든 이력은 서브컬렉션으로. 실패해도 리드 등록 자체는 살린다
        ref.collection('internal').doc('admin')
           .set({ notes: [privEntry0] }, { merge: true })
           .catch(function (e) { console.warn('[leads] internal/admin 기록 실패', e && e.code); });
        logAdmin({ action: 'lead.create', target: { col: 'leads', id: ref.id, label: lead_label(data) }, from: '', to: 'new', note: 'admin-manual · ' + data.type });
        showToast(t('Lead registered', '리드를 등록했습니다'), 'success');
        closeModal();
        if (brandId) {
            // 폼에서 브랜드를 골랐으면 바로 배정 — 목록에 없는 새 문서라 로컬 객체를 넘긴다
            var item = Object.assign({ id: ref.id }, doc, { createdAt: new Date(), updatedAt: new Date(), history: [entry] });
            lead_assignTo(item, brandId, function () { leads_load(false); });
        } else {
            leads_load(false);
        }
    }).catch(function (err) {
        lead_state.saving = false;
        if (btn) btn.disabled = false;
        console.error('[leads] create failed', err);
        var code = (err && err.code) || (err && err.message) || '';
        lead_showErr('lfErr', code === 'permission-denied'
            ? t('Save failed (permission-denied) — check that the leads rule is published', '저장 실패(permission-denied) — leads 규칙 게시 여부 확인')
            : t('Save failed: ', '저장 실패: ') + code);
    });
}

// ── 상세 모달 — 연락처·본문·유형·출처 · 배정 · 상태 변경 + 메모 · adminNote · 이력 ──
/* A-481(2026-11-12): 어드민 메모와 어드민이 남긴 상태 메모·어드민 이메일은
   `leads/{id}/internal/admin` 으로 옮겼다. 배정된 브랜드는 리드 문서를 **통째로**
   읽을 수 있어서(필드 단위 읽기가 없다) 전에는 그 둘이 그대로 넘어갔다.
   여기서 한 번 읽어 `it._internal` 에 달아 둔다(문서에 저장되는 값이 아니다). */
async function lead_view(id) {
    var it = lead_findItem(id);
    /* A-749: 쓸 수 있는 주소인지 **그리기 전에** 판정한다 — 없으면 단추를 아예 만들지
       않고 까닭을 보인다. 단추를 만들어 두고 누를 때 거절하면 어드민은 답을 적고
       나서야 보낼 수 없다는 것을 안다(A-740 ②가 배운 「먼저 알린다」). */
    var leadReplyTo = (function () {
        /* ★ B68-7: 스팸으로 표시한 리드에는 **칸 자체를 안 그린다.** 단추를 만들어
           두고 누를 때 거절하면 어드민은 답을 적고 나서야 안다 — 위 A-749 주석이
           적은 그 원칙(「먼저 알린다」)을 **상태에도** 적용한다. `lead_sendReply` 의
           문지기는 그대로 둔다: 화면과 손 둘 다 막아야 한다(A-535 의 「화면에 세우고
           코드가 안 읽으면 장식이다」의 거울상 — 코드만 막고 화면이 권하면 혼란이다). */
        return lead_canReply(it) ? String(it.email || '').trim() : '';
    })();
    if (!it) return;
    var internal = {};
    var internalFailed = false;
    try {
        /* 못 열리는 모달을 만들지 않는다 — 8초 안에 못 읽으면 못 읽은 것으로 간다.
           (A-475 와 같은 원칙: 성공 경로만 손질하면 실패 경로가 영원히 돈다.) */
        var isnap = await Promise.race([
            db.collection('leads').doc(id).collection('internal').doc('admin').get(),
            new Promise(function (_, rj) { setTimeout(function () { rj(new Error('timeout')); }, 8000); })
        ]);
        if (isnap.exists) internal = isnap.data() || {};
    } catch (e) {
        console.warn('[leads] internal/admin 읽기 실패', (e && e.code) || (e && e.message));
        internalFailed = true;
    }
    it._internal = internal;
    it._internalFailed = internalFailed;
    var dd = function (en, ko, val) { return '<dt ' + tAttr(en, ko) + '>' + escapeHtml(t(en, ko)) + '</dt><dd>' + escapeHtml(val || '-') + '</dd>'; };
    /* 어드민 쪽 이력은 internal/admin.notes 에, 브랜드 쪽 이력은 문서의 history 에 있다.
       어드민 화면은 둘을 합쳐 본다(브랜드 화면은 history 만 본다 — 그게 분리의 요점이다). */
    var hist = (Array.isArray(it.history) ? it.history : [])
        .filter(function (h) { return h && h.byRole !== 'admin'; })
        .concat((Array.isArray(internal.notes) ? internal.notes : [])
            .map(function (n) { return Object.assign({ byRole: 'admin' }, n); }))
        .sort(function (a, b) { return String(b.at || '').localeCompare(String(a.at || '')); });
    var histHtml = '';
    for (var i = 0; i < hist.length; i++) {
        var h = hist[i] || {};
        histHtml += '<li>' + lead_statusBadge(h.status) + ' <small>' + escapeHtml(fmtDate(h.at)) + ' · ' + escapeHtml(h.by || '-') + (h.byRole ? ' (' + escapeHtml(h.byRole) + ')' : '') + '</small>'
            + (h.note ? '<div>' + escapeHtml(h.note) + '</div>' : '') + '</li>';
    }
    if (!histHtml) histHtml = '<li class="adm-muted">' + tSpan('No history yet', '이력 없음') + '</li>';
    /* ★ A-728(브론즈 59차 ⓑ): 포털은 **샘플 요청이 아니면 `shipped` 를 뺀다**
       (`brand-portal/dashboard.html` 의 `inbox_allowedNext`). 어드민만 거르개 없이
       전부 돌려서, 「딜러 연결」 리드에 「발송함」을 걸 수 있었다 — 규칙상 어드민
       쓰기는 막히지 않는다. 그러면 그 리드는 포털에서 `shipped → ['shipped','closed']`
       에 갇혀 **「종료」 말고는 못 간다.** 「발송」이라는 말이 없는 유형에 발송 상태가
       붙는 쪽이 먼저 이상하다. 두 화면이 같은 규칙을 보게 한다. */
    var statusOpts = '';
    for (var s = 0; s < LEAD_STATUSES.length; s++) {
        var sm = LEAD_STATUSES[s];
        if (sm.key === 'shipped' && it.type !== 'sample-request' && it.status !== 'shipped') continue;
        statusOpts += '<option value="' + escapeAttr(sm.key) + '"' + (sm.key === it.status ? ' selected' : '') + ' ' + tAttr(sm.en, sm.ko) + '>' + escapeHtml(t(sm.en, sm.ko)) + '</option>';
    }
    var html = '<h2 class="adm-lead-h2">' + escapeHtml(it.name || '-') + ' ' + lead_typeBadge(it.type) + ' ' + lead_statusBadge(it.status) + '</h2>'
        + '<div class="adm-lead-detail">'
        + '<dl class="adm-dl">'
        + dd('Company', '회사', it.company)
        + dd('Email', '이메일', it.email)
        + dd('Phone', '전화', it.phone)
        + dd('Industry', '업종', lead_industryLabel(it.industry))
        /* ── A-701(2026-11-25) ──────────────────────────────────────────────
           **손님이 무엇을 찾는지**가 어느 화면에도 안 나왔다. 소싱 폼은
           `category` 를 받는데(`sourcing-inquiry.html:484·534`), 그 값을 읽어
           **보여 주는** 코드가 저장소 전체에 0곳이었다 — 접수 알림 메일 한 통과
           수요 집계에만 있었다. 그 메일을 지나치거나 며칠 뒤 인박스에서 처리하면
           **어느 품목 문의인지 알 길이 없다.** 배정할 브랜드를 고르는 바로 그
           판단의 근거가 화면에 없었던 셈이다.
           A-491(배송지)과 같은 종류다 — 받아 놓고 아무도 못 보는 칸. */
        + (it.category ? dd('Category', '품목', lead_catLabel(it.category)) : '')
        + dd('Product', '제품', (it.productName || '') + (it.productId ? ' (' + it.productId + ')' : ''))
        /* A-722: 샘플 요청의 프로젝트 칸. 브랜드가 운임을 내고 직접 보내므로
           **실제 설계 건인지**를 어드민도 보고 배정해야 한다. 비어 있으면 안 그린다 —
           샘플 요청이 아닌 건에는 뜻이 없는 줄이다. */
        + (it.projectName     ? dd('Project name', '프로젝트명',   it.projectName)     : '')
        + (it.projectType     ? dd('Project type', '프로젝트 유형', it.projectType)     : '')
        + (it.projectTimeline ? dd('Needed by',    '필요 시기',     it.projectTimeline) : '')
        + dd('Source', '출처', lead_sourceLabel(it.source) + (it.userId ? ' · uid ' + it.userId : ''))
        + dd('Received', '접수', fmtDate(it.createdAt))
        /* ★ A-712(2026-11-25, 브론즈 57차 ④): 개인정보 **동의 기록**을 공개 폼
           여섯 곳이 담는데(`privacyConsent`·`consentAt`), 그 값을 보여 주는 코드가
           저장소에 **0곳**이었다. 규칙은 그 칸을 **요구**한다(`firestore.rules:346-347`) —
           즉 없으면 접수가 거부된다. 받아 놓고 꺼내 볼 길만 없었다.
           손님이 「동의한 적 없다」고 하거나 삭제를 요구할 때, 어드민 상세를 열어도
           **동의했는지·언제 했는지가 없어** 콘솔이나 파이어스토어를 직접 봐야 했다.
           A-535 가 이 칸을 넣으며 「받아 놓고 버리면 나중에 증명할 수 없다」고 적었는데,
           지금은 **담아 놓고 못 꺼내는** 상태였다 — A-491(배송지)·A-701(품목)과 같은 꼴.
           ※ 이름이 갈려 있다: 여섯 중 다섯은 `consentAt`, `list-your-brand.html:915` 만
             `privacyConsentAt` 이다. 이름을 맞추는 것은 담긴 데이터를 손대는 일이라
             승리님 결정이고(A-712b), **읽는 쪽은 둘 다 받게** 해 둔다. */
        + lead_consentRow(it)
        + dd('Assigned brand', '배정 브랜드', it.brandName ? it.brandName + (it.assignedAt ? ' · ' + fmtDate(it.assignedAt) : '') : '')
        /* A-491(2026-11-12): 샘플 요청의 배송지(`shippingAddress`)는 **담기기만 하고
           아무 화면에도 안 나왔다** — 전수로 세니 저장소에서 그 키를 읽는 코드가 0곳,
           쓰는 코드만 1곳이었다. 받아 놓고 아무도 못 보니 샘플을 보낼 수가 없다. */
        + dd('Message', '본문', it.message)
        + (it.shippingAddress ? dd('Shipping address', '배송지', it.shippingAddress) : '')
        /* A-490: 접수는 됐는데 알림 메일이 안 들어간 건. 묶음이 거부된 경우에만 박힌다. */
        + (it.notifyPending ? '<dt>' + escapeHtml(t('Notification', '알림')) + '</dt><dd style="color:#8a2b2b;">'
             + escapeHtml(t('Admin e-mail was NOT queued for this lead.', '이 리드는 알림 메일이 들어가지 않았습니다.')) + '</dd>' : '')
        + (it.brandNote ? dd('Brand note', '브랜드 메모', it.brandNote) : '')
        + '</dl>'
        // 배정 — 승인 브랜드 select
        + '<div class="adm-bar">'
        +   '<label ' + tAttr('Assign', '배정') + '>' + escapeHtml(t('Assign', '배정')) + '</label>'
        +   '<select id="ldBrand">' + leads_brandOptionsHtml(it.brandId || '', '— select brand —', '— 브랜드 선택 —') + '</select>'
        +   '<button type="button" class="act-btn act-approve" id="ldAssignBtn" ' + tAttr('Assign', '배정') + '>' + escapeHtml(t('Assign', '배정')) + '</button>'
        + '</div>'
        // 상태 변경 + 메모
        + '<div class="adm-bar">'
        +   '<label ' + tAttr('Status', '상태') + '>' + escapeHtml(t('Status', '상태')) + '</label>'
        +   '<select id="ldStatus">' + statusOpts + '</select>'
        +   '<input type="text" id="ldNote" maxlength="200" placeholder="' + escapeAttr(t('Note (optional)', '메모 (선택)')) + '" data-en-placeholder="Note (optional)" data-ko-placeholder="메모 (선택)">'
        +   '<button type="button" class="act-btn act-add" id="ldStatusBtn" ' + tAttr('Save status', '상태 저장') + '>' + escapeHtml(t('Save status', '상태 저장')) + '</button>'
        + '</div>'
        // 어드민 메모
        /* ★ A-749(2026-11-30): **손님에게 답이 가는 길이 없었다.**
           `sourcing-inquiry.html:147` 이 「영업일 5일 이내 회신」을 약속하고
           성공 화면이 「저희 팀이 맞는 브랜드를 비공개로 소개해 드릴게요」라고
           말하는데, `leads` 의 `email` 로 나가는 메일은 **저장소에 0곳**이었다
           (브론즈 65차 B65-6 · 메일 쓰기 17자리 전수). 배정 메일은 브랜드에게만 갔다.
           승리님 결정(2026-11-30): 보낸다.
           ★ 어드민 메모(`internal/admin`)와 **다른 칸**이다 — 메모는 우리끼리 보는
             것이고 이건 손님이 받는 글이다. 같은 칸을 쓰면 언젠가 메모가 손님에게 간다. */
        + '<div class="adm-bar">'
        +   '<label ' + tAttr('Reply to the customer (goes to their e-mail)', '손님에게 보낼 답변 (이메일로 나갑니다)') + '>'
        +     escapeHtml(t('Reply to the customer (goes to their e-mail)', '손님에게 보낼 답변 (이메일로 나갑니다)')) + '</label>'
        +   '<textarea id="ldReply" rows="5" maxlength="4000" placeholder="'
        +     escapeAttr(t('Korean distribution / alternative brands / lead time / rough unit price',
                           '한국 유통 여부 · 대안 브랜드 · 리드타임 · 개략 단가')) + '"></textarea>'
        /* B67-13: 기한을 **약속한 유형에만** 적는다. `LEAD_SLA_BIZDAYS` 가 정본이다 —
           수를 글자로 또 적으면 갈라진다(A-498·A-720). */
        +   (LEAD_SLA_BIZDAYS[String(it.type || '')]
               ? ('<small class="adm-log-sub">'
                  + escapeHtml(t('Promised on the public page: a reply within '
                                   + LEAD_SLA_BIZDAYS[String(it.type || '')] + ' business days.',
                                 '공개 페이지가 약속한 것: 영업일 '
                                   + LEAD_SLA_BIZDAYS[String(it.type || '')] + '일 이내 회신.')) + '</small>')
               : '')
        /* A-749: **담은 것은 읽어야 한다.** `resolutionType` 을 담고 어느 화면도
           안 읽어서 「메일이 나갔나」를 사후에 못 보던 일이 있었다(브론즈 64차 B64-11).
           같은 실수를 하지 않는다 — 보낸 사실과 시각을 여기서 보인다. */
        +   (it.repliedAt
               ? '<small class="adm-log-sub" style="color:#065f46;">'
                 + escapeHtml(t('Replied ', '답변 보냄 ') + fmtDate(it.repliedAt))
                 + escapeHtml(t(' — sending again will deliver a second e-mail.', ' — 다시 보내면 손님에게 두 번째 메일이 갑니다.'))
                 + '</small>'
               : '')
        +   (leadReplyTo
               ? '<button type="button" class="act-btn act-approve" id="ldReplyBtn" ' + tAttr('Send reply', '답변 보내기') + '>'
                 + escapeHtml(t('Send reply', '답변 보내기')) + '</button>'
               : '<small class="adm-err-inline" style="color:#991b1b;">'
                 + escapeHtml(t('No usable e-mail on this lead — cannot send.', '이 리드에 쓸 수 있는 이메일이 없어 보낼 수 없습니다.'))
                 + '</small>')
        + '</div>'
        + '<div class="adm-bar">'
        +   '<label ' + tAttr('Admin note', '어드민 메모') + '>' + escapeHtml(t('Admin note', '어드민 메모')) + '</label>'
        +   '<textarea id="ldAdminNote" rows="2" maxlength="1000"' + (internalFailed ? ' readonly' : '') + '>'
        +     escapeHtml(internalFailed ? '' : (internal.adminNote || '')) + '</textarea>'
        +   (internalFailed
               ? '<small class="adm-err-inline" style="color:#991b1b;">'
                 + escapeHtml(t('Could not read the admin note — not editable now (saving would erase it).',
                                '어드민 메모를 읽지 못했습니다 — 지금은 수정할 수 없습니다(저장하면 지워집니다).'))
                 + '</small>'
               : '')
        +   '<button type="button" class="act-btn act-view" id="ldNoteBtn"' + (internalFailed ? ' disabled' : '') + ' ' + tAttr('Save note', '메모 저장') + '>' + escapeHtml(t('Save note', '메모 저장')) + '</button>'
        + '</div>'
        + '<div class="adm-err" id="ldErr"></div>'
        + '<div class="adm-hist-head" ' + tAttr('History', '이력') + '>' + escapeHtml(t('History', '이력')) + '</div>'
        + '<ul class="adm-hist">' + histHtml + '</ul>'
        + '</div>';
    openModal(html);
    if (leadReplyTo) {
        document.getElementById('ldReplyBtn').addEventListener('click', function () { lead_sendReply(it, leadReplyTo); });
    }
    document.getElementById('ldAssignBtn').addEventListener('click', function () { lead_assignTo(it, lead_val('ldBrand'), function () { lead_view(it.id); }); });
    document.getElementById('ldStatusBtn').addEventListener('click', function () { lead_saveStatus(it); });
    document.getElementById('ldNoteBtn').addEventListener('click', function () { lead_saveNote(it); });
}

// ── 배정 — brandId·brandName·assignedAt·status 'assigned' + history + logAdmin('lead.assign') + mail 1통 ──
//    item 은 목록의 객체(같은 참조라 로컬 반영이 곧 표 갱신) 또는 수동 등록 직후의 로컬 객체. onDone 은 성공 뒤 호출.
function lead_assignTo(item, brandId, onDone) {
    if (lead_state.saving) return;
    var brand = lead_findBrand(brandId);
    if (!brand) { lead_showErr('ldErr', t('Select an approved brand first.', '승인 브랜드를 먼저 고르세요.')); showToast(t('Select an approved brand', '승인 브랜드를 선택하세요'), 'error'); return; }
    if (typeof db === 'undefined' || typeof auth === 'undefined' || !auth.currentUser) { showToast(t('Sign in required', '로그인 필요'), 'error'); return; }
    lead_showErr('ldErr', '');
    var by = auth.currentUser.email || '';
    var at = new Date().toISOString();
    // A-481: 문서에는 **뼈대만**(브랜드도 읽는다) · 어드민 이메일과 메모는 internal/admin 에
    var entry = { status: 'assigned', byRole: 'admin', at: at };
    var privEntry = { status: 'assigned', by: by, at: at, note: 'assigned to ' + brand.name };
    var btn = document.getElementById('ldAssignBtn');
    lead_state.saving = true;
    if (btn) btn.disabled = true;
    var lref = db.collection('leads').doc(item.id);
    var batch = db.batch();
    batch.update(lref, {
        brandId: brand.id,
        brandName: brand.name,
        assignedAt: firebase.firestore.FieldValue.serverTimestamp(),
        status: 'assigned',
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        history: firebase.firestore.FieldValue.arrayUnion(entry)
    });
    batch.set(lref.collection('internal').doc('admin'),
        { notes: firebase.firestore.FieldValue.arrayUnion(privEntry) }, { merge: true });
    batch.commit().then(function () {
        lead_state.saving = false;
        logAdmin({ action: 'lead.assign', target: { col: 'leads', id: item.id, label: lead_label(item) }, from: item.brandName || '', to: brand.name, note: String(item.status || '') + ' → assigned' });
        // 로컬 반영 (다시 읽지 않는다)
        item.brandId = brand.id; item.brandName = brand.name; item.assignedAt = new Date(); item.status = 'assigned'; item.updatedAt = new Date();
        item.history = (Array.isArray(item.history) ? item.history : []).concat([entry]);
        showToast(t('Assigned to ' + brand.name, brand.name + ' 에 배정했습니다'), 'success');
        lead_sendAssignMail(item, brand);
        leads_draw();
        if (onDone) onDone();
    }).catch(function (err) {
        lead_state.saving = false;
        if (btn) btn.disabled = false;
        console.error('[leads] assign failed', err);
        var code = (err && err.code) || (err && err.message) || '';
        var msg = code === 'permission-denied'
            ? t('Assign failed (permission-denied) — check that the leads rule is published', '배정 실패(permission-denied) — leads 규칙 게시 여부 확인')
            : t('Assign failed: ', '배정 실패: ') + code;
        lead_showErr('ldErr', msg);
        showToast(msg, 'error');
    });
}

// ── 배정 알림 메일 1통 — list-your-brand.html 의 mail.add 패턴 그대로 (to + message.subject/text, 평문).
//    본문에 리드 유형·이름·회사·메시지 요약 + 포털 링크. 연락처는 넣지 않는다(포털에서 본다). 실패는 토스트(조용한 실패 방지).
//    ★ 문서 저장 성공 ≠ 발송 — 다만 Trigger Email Extension 은 설치돼 있고 실제로 나간다(2026-11-05 라이브 확인: mail 문서의 delivery.state 가 SUCCESS).
//    보내는 것은 Resend 이고 **FROM 은 archinodekr.com** 이다 — archinode.org 는 도메인 검증이 안 돼 550 으로 거절됐다(2026-11-02 실제 실패 기록). 그래도 발송 실패는 조용히 일어나므로 저장 실패는 토스트로 알린다.
function lead_sendAssignMail(item, brand) {
    if (!brand.email) {
        /* ★ A-826(브론즈 77차 A-77-2) — 전에는 둘을 한 말로 묶었다. `_contactUnread`
           는 `admMergeBrandContact` 가 **못 읽었을 때만** 붙인다(A-194 를 지키면서
           사실을 남긴다). 어드민이 할 일이 다르다. */
        if (brand._contactUnread) {
            showToast(t('Assigned — but the brand contact could not be read (' + brand._contactUnread
                        + '), so no notification was queued. This is a rules or connection problem, not a missing address.',
                        '배정됨 — 브랜드 연락처를 읽지 못해(' + brand._contactUnread
                        + ') 알림 메일을 넣지 못했습니다. 주소가 없는 것이 아니라 규칙·연결 문제입니다'), 'error');
        } else {
            showToast(t('Assigned — but the brand has no email on file, so no notification was queued. Fill in the brand contact, then notify them yourself.',
                        '배정됨 — 이 브랜드에 연락처 이메일이 없어 알림 메일을 넣지 못했습니다. 브랜드 연락처를 채운 뒤 직접 알려 주세요'), 'warn');
        }
        return;
    }
    var typeMeta = lead_typeMeta(item.type);
    var msg = String(item.message || '');
    var summary = msg.length > 300 ? msg.slice(0, 300) + '…' : msg;
    var lines = [
        'Dear ' + brand.name + ' team,',
        '',
        'A new lead has been assigned to your brand on ARCHINODE.',
        '',
        'Type: ' + (typeMeta ? typeMeta.en : String(item.type || '')),
        'Name: ' + String(item.name || '') + (item.company ? ' (' + String(item.company) + ')' : '')
    ];
    if (item.productName) lines.push('Product: ' + String(item.productName));
    lines = lines.concat([
        'Message: ' + summary,
        '',
        'Open your Brand Portal Inbox to see the full details and update the status:',
        LEAD_PORTAL_URL,
        '',
        'Best regards,',
        'ARCHINODE Team',
        'https://archinodekr.com'
    ]);
    return db.collection('mail').add({
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),  // 2026-11-02 QA: 발송 추적용 생성시각
        to: brand.email,
        message: {
            subject: 'New lead assigned — ARCHINODE',
            text: lines.join('\n')
        }
    }).catch(function (err) {
        console.warn('[leads] assign mail skipped:', err);
        showToast(t('Assigned — but the notification email could not be queued', '배정됨 — 알림 메일을 큐에 넣지 못했습니다'), 'warn');
    });
}

// ── 상태 변경 + 메모 → history + logAdmin('lead.status') ──
function lead_saveStatus(it) {
    if (lead_state.saving) return;
    if (typeof db === 'undefined' || typeof auth === 'undefined' || !auth.currentUser) { showToast(t('Sign in required', '로그인 필요'), 'error'); return; }
    var status = lead_val('ldStatus');
    var note = lead_val('ldNote');
    if (!lead_statusMeta(status)) return;
    if (status === it.status && !note) { showToast(t('Nothing changed', '바뀐 것이 없습니다')); return; }
    lead_showErr('ldErr', '');
    var by = auth.currentUser.email || '';
    var at = new Date().toISOString();
    // A-481: 메모 본문과 어드민 이메일은 internal/admin 에만 — 배정된 브랜드가 문서를 통째로 읽는다
    var entry = { status: status, byRole: 'admin', at: at };
    var privEntry = { status: status, by: by, at: at, note: note };
    var btn = document.getElementById('ldStatusBtn');
    lead_state.saving = true;
    if (btn) btn.disabled = true;
    var sref = db.collection('leads').doc(it.id);
    var sbatch = db.batch();
    sbatch.update(sref, {
        status: status,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        history: firebase.firestore.FieldValue.arrayUnion(entry)
    });
    sbatch.set(sref.collection('internal').doc('admin'),
        { notes: firebase.firestore.FieldValue.arrayUnion(privEntry) }, { merge: true });
    sbatch.commit().then(function () {
        lead_state.saving = false;
        logAdmin({ action: 'lead.status', target: { col: 'leads', id: it.id, label: lead_label(it) }, from: it.status || '', to: status, note: note });
        it.status = status; it.updatedAt = new Date();
        it.history = (Array.isArray(it.history) ? it.history : []).concat([entry]);
        if (it._internal) it._internal.notes = (Array.isArray(it._internal.notes) ? it._internal.notes : []).concat([privEntry]);
        showToast(t('Status saved', '상태를 저장했습니다'), 'success');
        leads_draw();
        lead_view(it.id);   // 갱신된 상태·이력으로 다시 그림 (확인창 없음)
    }).catch(function (err) {
        lead_state.saving = false;
        if (btn) btn.disabled = false;
        console.error('[leads] status save failed', err);
        var code = (err && err.code) || (err && err.message) || '';
        lead_showErr('ldErr', t('Save failed: ', '저장 실패: ') + code);
    });
}

// ── adminNote 저장 (활동 로그 없음 — 계약서 4-1 예약 action 은 lead.status·lead.assign(+create) 뿐) ──
function lead_saveNote(it) {
    if (lead_state.saving) return;
    if (typeof db === 'undefined' || typeof auth === 'undefined' || !auth.currentUser) { showToast(t('Sign in required', '로그인 필요'), 'error'); return; }
    if (it._internalFailed) {   // 읽지 못한 값을 빈 문자열로 덮어쓰지 않는다
        showToast(t('Could not read the admin note — reopen this lead.', '어드민 메모를 읽지 못했습니다 — 리드를 다시 열어 주세요'), 'error');
        return;
    }
    var note = lead_val('ldAdminNote');
    var prev = (it._internal && it._internal.adminNote) || '';
    if (note === String(prev)) { showToast(t('Nothing changed', '바뀐 것이 없습니다')); return; }
    lead_showErr('ldErr', '');
    var btn = document.getElementById('ldNoteBtn');
    lead_state.saving = true;
    if (btn) btn.disabled = true;
    // A-481: 어드민 메모는 리드 문서가 아니라 internal/admin 에 — 한 묶음으로 쓴다
    var nref = db.collection('leads').doc(it.id);
    var nbatch = db.batch();
    nbatch.set(nref.collection('internal').doc('admin'), {
        adminNote: note,
        adminNoteBy: (auth.currentUser && auth.currentUser.email) || '',
        adminNoteAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    nbatch.update(nref, { updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
    nbatch.commit().then(function () {
        lead_state.saving = false;
        if (btn) btn.disabled = false;
        if (!it._internal) it._internal = {};
        it._internal.adminNote = note; it.updatedAt = new Date();
        showToast(t('Note saved', '메모를 저장했습니다'), 'success');
    }).catch(function (err) {
        lead_state.saving = false;
        if (btn) btn.disabled = false;
        console.error('[leads] note save failed', err);
        var code = (err && err.code) || (err && err.message) || '';
        lead_showErr('ldErr', t('Save failed: ', '저장 실패: ') + code);
    });
}
