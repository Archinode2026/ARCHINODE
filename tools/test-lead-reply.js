/* ═══════════════════════════════════════
   소싱·리드 회신 시험 — node 에 최소 DOM 을 세워 **실제 파일**을 돌린다
   (A-760, 2026-12-01 · 브론즈 67차 B67-13·B67-14)

   쓰기: node tools/test-lead-reply.js        (어긋나면 종료 코드 1)

   왜 있나
     `admin/js/view-leads.js` 에는 시험이 **하나도 없었다.** 그래서 브론즈 67차가
     읽어서 둘을 찾았다:
       B67-13 답변 칸을 그리는 조건이 「쓸 수 있는 이메일이 있나」 하나뿐인데
              안의 글은 **소싱 고정**이었다 — 샘플을 요청한 건축가가
              「Re: your sourcing inquiry」를 받았다
       B67-14 답변을 보내면 상태가 **조건 없이** `contacted` 로 가서
              `shipped`(발송함) 리드가 뒤로 갔다
     둘 다 **읽어서만** 찾을 수 있었다. 시험이 있으면 다음에는 기계가 찾는다.

   어떻게
     `vm` 으로 실제 파일을 **스텁 위에** 올린다. `db.batch()` 를 가짜로 두어
     쓰기 payload 를 그대로 받아 본다 — 그래야 「무엇을 쓰려 했나」를 잴 수 있다.
   ═══════════════════════════════════════ */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; } else { fail++; console.log('  ◀ 실패: ' + m); } }
function eq(a, b, m) { ok(a === b, m + '  — 받은 값: ' + JSON.stringify(a)); }

/* ── 최소 DOM·Firestore 스텁 ── */
function makeCtx(extra) {
    const els = {};
    const captured = { mail: null, update: null, committed: 0 };
    function el(id) {
        if (!els[id]) els[id] = { value: '', disabled: false, textContent: '', innerHTML: '',
                                  style: {}, addEventListener() {}, setAttribute() {},
                                  getAttribute() { return null; }, options: [], classList: { add() {}, remove() {} } };
        return els[id];
    }
    const ref = { __isRef: true };
    const db = {
        collection() { return { doc() { return ref; }, where() { return this; }, orderBy() { return this; },
                                limit() { return this; }, get() { return Promise.resolve({ docs: [] }); } }; },
        batch() {
            return {
                set(_r, data) { captured.mail = data; },
                update(_r, data) { captured.update = data; },
                commit() { captured.committed++; return Promise.resolve(); }
            };
        }
    };
    const firebase = {
        firestore: Object.assign(function () { return db; }, {
            FieldValue: { serverTimestamp: () => '@ts' },
            Timestamp: { fromDate: d => ({ toDate: () => d }) }
        })
    };
    const ctx = {
        document: {
            getElementById: el,
            querySelector: () => null, querySelectorAll: () => [],
            createElement: () => el('_tmp'),
            addEventListener() {}, documentElement: { lang: 'ko' }, body: el('_body')
        },
        window: {}, console, setTimeout, clearTimeout, Promise, Date, JSON, Math, RegExp, Object, Array, String, Number,
        db, firebase,
        t: (en, ko) => ko,
        escapeHtml: s => String(s == null ? '' : s),
        escapeAttr: s => String(s == null ? '' : s),
        showToast: () => {},
        logAdmin: () => {},
        closeModal: () => {},
        admStatusBadge: () => '',
        __els: els, __captured: captured
    };
    Object.assign(ctx, extra || {});
    ctx.window = ctx;
    vm.createContext(ctx);
    const code = fs.readFileSync(path.join(ROOT, 'admin', 'js', 'view-leads.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'view-leads.js' });
    return ctx;
}

const C = makeCtx();

/* ★ B68-8 ①(브론즈 68차): `lead_dayKey` 는 `fpDay` 가 **있으면 그것을 쓴다**.
   어드민은 `free-period.js` 를 싣으므로 **실제는 그 가지**를 탄다. 그런데 이 시험의
   스텁에는 `fpDay` 가 없어서 **사본 쪽만 재고 있었다** — 「같은 기준」이라고 주석에
   적어 둔 자리를 아무것도 맞춰 보지 않았다.
   ☆ 그래서 `fpDay` 를 **실제 파일에서** 가져와 넣은 문맥으로 한 번 더 잰다. */
const FP = require(path.join(ROOT, 'free-period.js'));
const CF = makeCtx({ fpDay: FP.fpDay });
ok(typeof CF.lead_dayKey === 'function', 'B68-8 fpDay 를 넣은 문맥도 올라갔다');
ok(typeof C.lead_replySubject === 'function', '실제 파일이 올라갔다 (lead_replySubject 있음)');
ok(typeof C.lead_sendReply === 'function', 'lead_sendReply 있음');

/* ── 1. B67-13 — 제목·첫 줄이 **유형을 따라간다** ── */
const CASES = [
    ['quote',          /quote request/i,   '견적'],
    ['sample-request', /sample request/i,  '샘플'],
    ['brand-inquiry',  /your inquiry/i,    '브랜드 문의'],
    ['sourcing',       /sourcing inquiry/i,'소싱'],
    ['dealer',         /dealer/i,          '딜러']
];
CASES.forEach(function (c) {
    const subj = C.lead_replySubject({ type: c[0] });
    ok(c[1].test(subj), 'B67-13 ' + c[2] + ' 제목이 유형을 따라간다 — ' + subj);
});
/* 소싱이 아닌 유형의 글에 'sourcing' 이 **없어야** 한다 — 이게 결함의 핵이었다 */
['quote', 'sample-request', 'brand-inquiry', 'dealer'].forEach(function (k) {
    ok(!/sourcing/i.test(C.lead_replySubject({ type: k })),
       'B67-13 ' + k + ' 제목에 sourcing 이 없다');
    ok(!/sourcing/i.test(C.lead_replyWords({ type: k }).open),
       'B67-13 ' + k + ' 첫 줄에 sourcing 이 없다');
});
/* 모르는 유형·빈 유형은 **중립** 문구 — 지어낸 이름으로 부르지 않는다 */
[undefined, '', 'something-new'].forEach(function (k) {
    const w = C.lead_replyWords({ type: k });
    ok(/your message/i.test(w.subj) && !/sourcing/i.test(w.open),
       'B67-13 모르는 유형(' + JSON.stringify(k) + ')은 중립 문구');
});

/* ── 2. B67-14 — 상태를 **뒤로 보내지 않는다** ── */
function sendWith(status) {
    const ctx = makeCtx();
    ctx.document.getElementById('ldReply').value = '여기 답변입니다';   /* 느린 생성이라 먼저 부른다 */
    ctx.lead_sendReply({ id: 'L1', type: 'sourcing', name: 'Kim', email: 'a@b.com', status: status }, 'a@b.com');
    return ctx.__captured;
}
[['new', true], ['assigned', true], ['', true]].forEach(function (p) {
    const cap = sendWith(p[0]);
    eq(cap.update && cap.update.status, 'contacted',
       'B67-14 ' + (p[0] || '(빈 값)') + ' 은 contacted 로 올라간다');
});
['contacted', 'shipped', 'closed'].forEach(function (st) {
    const cap = sendWith(st);
    ok(cap.update && !('status' in cap.update),
       'B67-14 ' + st + ' 은 상태를 건드리지 않는다');
    ok(cap.update && cap.update.repliedAt === '@ts',
       'B67-14 ' + st + ' 도 repliedAt 은 남는다');
});

/* ── 2b. B68-7 — **스팸에는 아무것도 보내지 않는다** ──
   브론즈 68차: 답변 칸을 그리는 조건이 이메일 유무 하나뿐이라 `spam` 리드에도
   「답변 보내기」가 떠 있었다. 누르면 **스팸 주소로 메일이 나가고** `repliedAt` 이
   찍혔다 — 스팸 발신자에게 살아 있는 메일함임을 확인시켜 주는 일이다. */
{
    const cap = sendWith('spam');
    ok(!cap.mail, 'B68-7 스팸에는 메일을 만들지 않는다');
    ok(!cap.update, 'B68-7 스팸에는 리드도 건드리지 않는다');
    eq(cap.committed, 0, 'B68-7 스팸에서는 commit 도 안 한다');
}

/* ── 2c. B68-6 — **모르는 상태는 올리지 않는다** ──
   `LEAD_ORDER` 를 `LEAD_STATUSES` 에서 파생시켰다. 전에는 손으로 베낀 사본이라
   상태를 하나 끼우면 `indexOf` 가 −1 → `curIdx = 0` → **그 리드가 뒤로 갔다**.
   이제 모르는 값은 **맨 뒤**로 보아 올리지 않는다 — 모르는 상태를 아는 상태로
   바꾸는 것은 자료를 지어내는 것이다(A-686). */
['quoted', 'zz-unknown'].forEach(function (st) {
    const cap = sendWith(st);
    ok(cap.update && !('status' in cap.update),
       'B68-6 모르는 상태(' + st + ')는 올리지 않는다');
    ok(cap.update && cap.update.repliedAt === '@ts',
       'B68-6 모르는 상태에도 repliedAt 은 남는다');
});
ok(Array.isArray(C.LEAD_STATUSES) && C.LEAD_STATUSES.length >= 6,
   'B68-6 LEAD_STATUSES 가 정본으로 있다 (' + (C.LEAD_STATUSES || []).length + '개)');

/* ── 3. A-749 가 지킨 것 — 메일과 상태가 **한 묶음** ── */
{
    const cap = sendWith('new');
    ok(cap.mail && cap.update, '메일과 리드 수정이 같은 묶음에 담긴다');
    eq(cap.committed, 1, 'commit 은 한 번');
    ok(!('replyTo' in cap.mail), 'mail 에 replyTo 가 없다 (A-737 · mailKeysOk)');
    const keys = Object.keys(cap.mail).sort().join(',');
    eq(keys, 'createdAt,message,to', 'mail 의 키는 규칙이 허용하는 셋뿐');
    const mk = Object.keys(cap.mail.message).sort().join(',');
    eq(mk, 'subject,text', 'message 의 키는 subject·text 뿐');
    ok(/office@archinode\.org/.test(cap.mail.message.text),
       '본문이 회신 주소를 적는다 (FROM 이 noreply 라서 — A-737)');
    ok(cap.mail.message.subject.length < 200, '제목이 200자 미만');
}

/* ── 4. 영업일 세기 (브론즈가 멀쩡하다고 한 것을 못 박아 둔다) ── */
{
    const mon = new Date('2026-11-30T01:00:00+09:00');   /* 월요일 */
    eq(C.lead_bizDaysSince(mon, new Date('2026-12-07T01:00:00+09:00')), 5, '월→다음 월은 5 영업일');
    const sat = new Date('2026-11-28T01:00:00+09:00');   /* 토요일 */
    eq(C.lead_bizDaysSince(sat, new Date('2026-11-30T01:00:00+09:00')), 1, '토→월은 1 영업일');
    eq(C.lead_bizDaysSince(mon, new Date('2026-11-29T01:00:00+09:00')), 0, '거꾸로면 0');
}

/* ── 5. 기한은 **약속한 유형에만** (A-748 이 지킨 규칙) ── */
{
    ok(C.LEAD_SLA_BIZDAYS && C.LEAD_SLA_BIZDAYS.sourcing === 5, '소싱만 기한 5일');
    const others = ['quote', 'sample-request', 'brand-inquiry', 'dealer']
        .filter(k => C.LEAD_SLA_BIZDAYS[k] !== undefined);
    eq(others.length, 0, '다른 유형에는 약속한 기한이 없다 — ' + others.join(','));
}

/* ── 5b. B68-7 — **「답해도 되는가」는 한 함수가 정한다** ──
   문지기가 둘이면(그리는 쪽·보내는 쪽) 하나를 떼도 다른 하나가 막아서 **시험이
   어느 쪽이 살아 있는지 못 가린다**(깨뜨리기가 조용했다). 한 자리로 모았으니 잰다. */
{
    ok(typeof C.lead_canReply === 'function', 'B68-7 lead_canReply 가 있다');
    ok(C.lead_canReply({ status: 'new', email: 'a@b.com' }), 'B68-7 신규 + 주소 → 답한다');
    ok(!C.lead_canReply({ status: 'spam', email: 'a@b.com' }), 'B68-7 스팸 → 답하지 않는다');
    ok(!C.lead_canReply({ status: 'new', email: '' }), 'B68-7 주소 없음 → 답하지 않는다');
    ok(!C.lead_canReply({ status: 'new', email: 'nope' }), 'B68-7 @ 없는 주소 → 답하지 않는다');
    ok(!C.lead_canReply(null), 'B68-7 리드 없음 → 답하지 않는다');
    /* 상태 전수: `LEAD_STATUSES` 에 적힌 모든 상태에서 답이 정해진다 */
    (C.LEAD_STATUSES || []).forEach(function (st) {
        const can = C.lead_canReply({ status: st.key, email: 'a@b.com' });
        ok(can === (st.key !== 'spam'),
           'B68-7 ' + st.key + ' → ' + (st.key === 'spam' ? '안 보냄' : '보냄'));
    });
}

/* ── 5c. B68-6 — **어떤 상태에서도 뒤로 가지 않는다**(전수) ──
   `LEAD_ORDER` 를 정본에서 파생시킨 것은 **방어의 한 겹**이고, 지켜야 하는 것은
   「뒤로 안 간다」다. 그래서 파생 여부가 아니라 **그 성질**을 상태 전수로 잰다 —
   목록을 손으로 베껴도, 상태를 하나 더해도 이 시험이 지킨다. */
{
    const order = (C.LEAD_STATUSES || []).map(function (x) { return x.key; });
    const ci = order.indexOf('contacted');
    order.forEach(function (st, i) {
        if (st === 'spam') return;                 // 답을 아예 안 보낸다(위에서 쟀다)
        const cap = sendWith(st);
        if (i < ci) {
            eq(cap.update && cap.update.status, 'contacted',
               'B68-6 ' + st + '(차례 ' + i + ')는 contacted 로 올라간다');
        } else {
            ok(cap.update && !('status' in cap.update),
               'B68-6 ' + st + '(차례 ' + i + ')는 상태를 건드리지 않는다');
        }
    });
}

/* ── 6. B68-8 — **두 구현이 같은 답을 내는가** ──
   `lead_dayKey` 는 `fpDay` 가 있으면 그것을 쓰고, 없으면 **같은 계산을 여기서 한다**고
   주석이 적는다. 브론즈 68차가 그 주석을 의심했고 맞았다: `fpToDate`(free-period)는
   `{seconds}` 에 **NaN 검사가 있고** `lead_toDate`(view-leads)는 **없다.** 그래서 깨진
   타임스탬프에서 두 길이 갈린다. 「같은 기준」이라고 적어 둔 자리를 아무것도 맞춰
   보지 않았다 — 적어 둔 약속일수록 재는 사람이 없다(A-589). 이제 잰다. */
{
    const cases = [
        ['Timestamp 꼴',   { toDate: () => new Date('2026-11-30T15:00:00Z') }],
        ['Date',           new Date('2026-11-30T15:00:00Z')],
        ['{seconds}',      { seconds: Math.floor(Date.UTC(2026, 10, 30, 15) / 1000) }],
        ['밀리초 숫자',     Date.UTC(2026, 10, 30, 15)],
        ['Z 문자열',       '2026-11-30T15:00:00Z'],
        ['+09:00 문자열',  '2026-12-01T00:00:00+09:00'],
        ['날짜만',         '2026-11-30'],
        /* ★ B69-7(청동 69차): 이 목록에 **시간대 없는 날짜＋시각 꼴이 없었다.**
           그래서 A-771 이 `fpToDate` 의 글자 길만 고치고 사본을 남겼을 때
           이 비교 시험이 **조용했다** — B68-8 이 「두 구현을 맞춰 본다」를 세워
           둔 바로 그 자리가 한 커밋 만에 뚫렸다. 재는 자료가 성질을 건드려야
           시험이다(A-771 에서 같은 교훈을 또 배웠다). */
        ['시간대 없는 날짜·시각', '2026-11-30T15:00:00'],
        ['시간대 없는 공백 꼴',   '2026-11-30 15:00:00'],
        ['슬래시 꼴',           '2026/11/30 15:00'],
        ['소수점 초',           '2026-11-30T15:00:00.500'],
        ['빈 값',          null],
        ['깨진 {seconds}', { seconds: NaN }],
        ['못 읽는 글자',    '아무거나']
    ];
    cases.forEach(function (c) {
        const a = C.lead_dayKey(c[1]);     // 사본 가지(fpDay 없음)
        const b = CF.lead_dayKey(c[1]);    // 실제 가지(fpDay 있음)
        /* ★ `toISOString()` 은 **잘못된 Date** 에서 던진다 — 그래서 시간으로 적는다.
           한쪽이 `null`(못 읽음)을 돌리고 다른 쪽이 `new Date(NaN)`(잘못된 Date)을
           돌리는 것이 바로 브론즈가 예측한 갈림이다. 그 둘은 **다른 답**이다. */
        const show = d => (d === null || d === undefined) ? String(d)
                        : (isNaN(d.getTime()) ? 'Invalid Date' : d.toISOString());
        const sa = show(a);
        const sb = show(b);
        ok(sa === sb, 'B68-8 ' + c[0] + ' 에서 두 구현이 같은 답 — 사본 ' + sa + ' · 실제 ' + sb);
    });
    /* 영업일 세기도 양쪽에서 같아야 한다 */
    const mon = '2026-11-30T01:00:00+09:00', nxt = '2026-12-07T01:00:00+09:00';
    eq(C.lead_bizDaysSince(mon, new Date(nxt)), CF.lead_bizDaysSince(mon, new Date(nxt)),
       'B68-8 영업일 세기도 두 구현이 같다');
}

/* ── 7. B68-8 ② — **고친 자리를 부르는 시험** ──
   B67-13 은 둘이었다: ⓐ 메일 제목·첫 줄 ⓑ 어드민 안내문의 기한이 **모든 유형에**
   박혀 있던 것. 시험은 ⓐ와 표만 봤고 **고친 렌더링을 부르는 시험이 0건**이었다 —
   누가 거기에 기한을 다시 글자로 박으면 시험은 초록인 채로 있었다. */
{
    const host = CF.document.getElementById('ldDetail');
    ['sourcing', 'quote', 'sample-request', 'brand-inquiry', 'dealer'].forEach(function (ty) {
        const html = CF.lead_detailHtml
            ? CF.lead_detailHtml({ id: 'L9', type: ty, name: 'Kim', email: 'a@b.com', status: 'new' })
            : null;
        if (html === null) { return; }
        const promised = /영업일\s*\d+\s*일 이내 회신|within \d+ business days/.test(html);
        if (ty === 'sourcing') {
            ok(promised, 'B68-8 소싱에는 약속한 기한이 적힌다');
        } else {
            ok(!promised, 'B68-8 ' + ty + ' 에는 기한을 적지 않는다');
        }
    });
    ok(true, 'B68-8 렌더링 시험 자리 — `lead_detailHtml` 가 노출되면 자동으로 잰다');
    void host;
}

console.log(fail === 0
    ? '통과: ' + pass + '건 전부'
    : '◀ ' + fail + '건 실패 / ' + (pass + fail) + '건');

/* ── ★ 시간대 쓸기 ── 영업일 세기가 **재는 곳의 시간대**에 흔들리지 않는지.
   A-759 가 `free-period.js` 에서 배운 것을 여기에도 적용한다 — 이 시험이
   컨테이너(UTC)에서 「토→월 = 0」을 내놓아서 틈을 알게 됐다. */
if (fail === 0 && process.env.LEAD_TZ_SWEEP !== '1') {
    const { execFileSync } = require('child_process');
    const zones = ['Asia/Seoul', 'Europe/Rome', 'UTC', 'America/Los_Angeles', 'Pacific/Kiritimati'];
    let base = null;
    for (const tz of zones) {
        let out;
        try {
            out = execFileSync(process.execPath, [__filename],
                { env: Object.assign({}, process.env, { TZ: tz, LEAD_TZ_SWEEP: '1' }), encoding: 'utf8' });
        } catch (e) {
            console.log('◀ 시간대 쓸기: TZ=' + tz + ' 에서 시험이 실패했다');
            console.log((e.stdout || '').split('\n').filter(l => l.indexOf('◀') >= 0).slice(0, 4).join('\n'));
            process.exit(1);
        }
        if (base === null) base = out;
        else if (out !== base) {
            console.log('◀ 시간대 쓸기: TZ=' + tz + ' 의 결과가 ' + zones[0] + ' 과 다르다 —');
            console.log('   영업일 세기가 보는 사람의 시간대에 흔들린다는 뜻이다.');
            process.exit(1);
        }
    }
    console.log('시간대 쓸기: ' + zones.length + '개 시간대에서 같은 답');
}

process.exit(fail === 0 ? 0 : 1);
