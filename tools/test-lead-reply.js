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
function makeCtx() {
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
    ctx.window = ctx;
    vm.createContext(ctx);
    const code = fs.readFileSync(path.join(ROOT, 'admin', 'js', 'view-leads.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'view-leads.js' });
    return ctx;
}

const C = makeCtx();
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
    ctx.lead_sendReply({ id: 'L1', type: 'sourcing', name: 'Kim', status: status }, 'a@b.com');
    return ctx.__captured;
}
[['new', true], ['assigned', true], ['', true]].forEach(function (p) {
    const cap = sendWith(p[0]);
    eq(cap.update && cap.update.status, 'contacted',
       'B67-14 ' + (p[0] || '(빈 값)') + ' 은 contacted 로 올라간다');
});
['contacted', 'shipped', 'closed', 'spam'].forEach(function (st) {
    const cap = sendWith(st);
    ok(cap.update && !('status' in cap.update),
       'B67-14 ' + st + ' 은 상태를 건드리지 않는다');
    ok(cap.update && cap.update.repliedAt === '@ts',
       'B67-14 ' + st + ' 도 repliedAt 은 남는다');
});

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
