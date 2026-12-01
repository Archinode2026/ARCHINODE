/* 저장 실패 감시견 시험 (A-770 · 청동 68의 B68-5)
 *
 * 왜 시험인가: 정적 검사기(check-silent-write.py)는 **울타리가 있는지**를 본다.
 * 그러나 「어떤 거부에 띠를 띄우는가」는 성질이라 글만 봐서는 못 박힌다 —
 * `FS_CODES` 를 비우는 깨뜨리기에 검사기가 울지 않았다. 그 성질을 여기서 잰다.
 *
 * ★ 왜 좁게 띄우는가: SDK 가 막힌 환경(사내 방화벽, 그리고 **248쪽 브라우저
 *   검사가 도는 컨테이너**)에서는 코드 없는 TypeError 가 쏟아진다. 거기에도
 *   띠를 띄우면 멀쩡한 화면을 망치고 검사가 세는 수를 흔든다.
 *
 * 돌리기: node tools/test-save-watchdog.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
let pass = 0;
const fails = [];
function ok(c, what) { if (c) pass++; else fails.push(what); }
function eq(a, b, what) {
    if (a === b) pass++;
    else fails.push(what + '  — 받은 값: ' + JSON.stringify(a));
}

/* ── 아주 작은 DOM 흉내 ── */
function makeDom() {
    function node(tag) {
        return {
            tagName: String(tag).toUpperCase(),
            style: { cssText: '', _d: {} },
            children: [], attrs: {}, _text: '', className: '',
            parentNode: null,
            set textContent(v) { this._text = String(v); this.children.length = 0; },
            get textContent() {
                return this._text + this.children.map(function (c) { return c.textContent; }).join('');
            },
            setAttribute: function (k, v) { this.attrs[k] = String(v); },
            getAttribute: function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
            removeAttribute: function (k) { delete this.attrs[k]; },
            appendChild: function (c) { c.parentNode = this; this.children.push(c); return c; },
            removeChild: function (c) {
                const i = this.children.indexOf(c);
                if (i >= 0) { this.children.splice(i, 1); c.parentNode = null; }
                return c;
            },
            addEventListener: function (t, f) { (this._ev = this._ev || {})[t] = f; },
            focus: function () { dom._focused = this; },
            getBoundingClientRect: function () { return { height: 0 }; },
            querySelectorAll: function () { return []; }
        };
    }
    function find(n, id) {
        if (n.attrs && n.attrs.id === id) return n;
        if (n.id === id) return n;
        for (let i = 0; i < n.children.length; i++) {
            const r = find(n.children[i], id);
            if (r) return r;
        }
        return null;
    }
    const body = node('body');
    const dom = {
        _focused: null,
        documentElement: { lang: 'ko' },
        body: body,
        readyState: 'complete',
        createElement: function (t) {
            const n = node(t);
            /* ★ 실제 브라우저에서는 `el.type = 'button'`·`el.id = 'x'` 가
               **속성에 비친다**(reflected). 흉내가 그걸 안 비춰서
               `6 type="button"` 이 거짓으로 실패했다 — 시험이 맞고 흉내가
               틀렸다. 비치는 속성들을 attrs 와 묶어 둔다. */
            ['id', 'type'].forEach(function (k) {
                Object.defineProperty(n, k, {
                    get: function () { return this.attrs[k] || ''; },
                    set: function (v) { this.attrs[k] = String(v); }
                });
            });
            return n;
        },
        getElementById: function (id) { return find(body, id); },
        addEventListener: function () {}
    };
    return dom;
}

function load(lang) {
    const dom = makeDom();
    if (lang) dom.documentElement.lang = lang;
    const listeners = {};
    const ctxTimers = [];
    const ctx = {
        document: dom,
        console: { error: function () {}, warn: function () {}, log: function () {} },
        /* ★ `vm` 문맥은 **제 intrinsics** 를 쓴다 — 호스트의 `Date.now` 를 바꿔도
           문맥 안에는 안 먹는다(처음에 그렇게 썼다가 「묵은 띠」 시험이 실패했다).
           호스트의 Date 를 **같은 객체로** 넣어 주면 바꾸기가 통한다. */
        Date: Date,
        setTimeout: function (fn, ms) { ctxTimers.push([fn, ms]); return ctxTimers.length; },
        clearTimeout: function () {},
        getComputedStyle: function () { return { display: 'none', visibility: 'hidden' }; }
    };
    ctx.window = ctx;
    ctx.window.addEventListener = function (t, f) { listeners[t] = f; };
    ctx.window.getComputedStyle = ctx.getComputedStyle;
    ctx.window.location = { reload: function () {} };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'loading-watchdog.js'), 'utf8'),
                    ctx, { filename: 'loading-watchdog.js' });
    return { ctx: ctx, dom: dom, listeners: listeners, timers: ctxTimers };
}

function banner(dom) { return dom.getElementById('archinodeSaveBanner'); }

/* ── 1. 세우는 것들이 다 있나 ── */
{
    const { ctx, listeners } = load();
    eq(typeof ctx.window.archinodeSaveFailed, 'function', '1 archinodeSaveFailed 를 세운다');
    eq(typeof ctx.window.archinodeSaveClear, 'function', '1 archinodeSaveClear 를 세운다');
    eq(typeof ctx.window.archinodeLoadingFailed, 'function', '1 archinodeLoadingFailed 를 세운다');
    eq(typeof listeners['unhandledrejection'], 'function', '1 마지막 그물을 듣는다');
}

/* ── 2. 띠는 부를 때 생긴다 — 평소 DOM 에 없다 ──
   왜 중요한가: 브라우저 검사가 **초점 자리 735개·호버 1,164개**를 센다.
   띠가 늘 있으면 그 수가 흔들린다. */
{
    const { ctx, dom } = load();
    ok(!banner(dom), '2 평소엔 띠가 없다');
    ctx.window.archinodeSaveFailed({ code: 'permission-denied' }, '시험');
    const b = banner(dom);
    ok(!!b, '2 부르면 띠가 생긴다');
    eq(b.getAttribute('role'), 'alert', '2 띠는 role="alert" 이다');
    ctx.window.archinodeSaveClear();
    ok(!banner(dom), '2 지우면 사라진다');
}

/* ── 3. 두 번 불러도 띠는 하나 ── */
{
    const { ctx, dom } = load();
    ctx.window.archinodeSaveFailed({ code: 'unavailable' }, 'ㄱ');
    ctx.window.archinodeSaveFailed({ code: 'unavailable' }, 'ㄴ');
    eq(dom.body.children.filter(function (c) { return c.attrs.id === 'archinodeSaveBanner'; }).length,
       1, '3 띠는 하나만 쌓인다');
}

/* ── 4. 사유마다 다른 말 ── */
{
    const { ctx, dom } = load('ko');
    ctx.window.archinodeSaveFailed({ code: 'permission-denied' });
    const t1 = banner(dom).textContent;
    ok(t1.indexOf('권한') >= 0 || t1.indexOf('로그인') >= 0, '4 권한 거부는 로그인을 말한다');
    ctx.window.archinodeSaveFailed({ code: 'unavailable' });
    const t2 = banner(dom).textContent;
    ok(t2.indexOf('연결') >= 0, '4 닿지 못함은 연결을 말한다');
    ctx.window.archinodeSaveFailed(new TypeError('x'));
    const t3 = banner(dom).textContent;
    ok(t3.indexOf('저장된 것은 없습니다') >= 0, '4 그 밖은 「저장된 것 없음」을 말한다');
    ok(t1 !== t2 && t2 !== t3, '4 세 말이 서로 다르다');
}

/* ── 5. 두 언어 ── */
{
    const { ctx, dom } = load('en');
    ctx.window.archinodeSaveFailed({ code: 'permission-denied' });
    const b = banner(dom);
    const p = b.children.filter(function (c) { return c.tagName === 'P'; })[0];
    ok(!!p, '5 글 칸이 있다');
    ok(p.getAttribute('data-en') && p.getAttribute('data-ko'), '5 두 언어를 달고 있다');
    ok(p.textContent === p.getAttribute('data-en'), '5 영어 쪽에서는 영어가 보인다');
    const { ctx: c2, dom: d2 } = load('ko');
    c2.window.archinodeSaveFailed({ code: 'permission-denied' });
    const p2 = banner(d2).children.filter(function (c) { return c.tagName === 'P'; })[0];
    ok(p2.textContent === p2.getAttribute('data-ko'), '5 한국어 쪽에서는 한국어가 보인다');
}

/* ── 6. 닫기 단추 — 44px 이고, 누르면 사라진다 ──
   44px 은 이 저장소의 눌림 자리 기준(브라우저 검사가 잰다). */
{
    const { ctx, dom } = load();
    ctx.window.archinodeSaveFailed({ code: 'aborted' });
    const b = banner(dom);
    const btn = b.children.filter(function (c) { return c.tagName === 'BUTTON'; })[0];
    ok(!!btn, '6 닫기 단추가 있다');
    eq(btn.getAttribute('type'), 'button', '6 type="button" — 폼을 보내지 않는다');
    ok(/min-height:\s*44px/.test(btn.style.cssText), '6 단추 높이가 44px 이다');
    ok(!!btn.getAttribute('aria-label'), '6 단추에 이름이 있다');
    btn._ev['click']();
    ok(!banner(dom), '6 누르면 띠가 사라진다');
}

/* ── 6b. B69-2 — **띠는 쿠키 고지를 비킨다** ──
   이 저장소가 같은 자리를 세 번 고쳤다(A-633 층 · A-636 자리 · A-639 짧은 창).
   네 번째로 A-770 이 `bottom:20px` 맨값으로 들어왔다. 정본은 form-throttle.js.
   ★ 정적 검사기(check-bottom-overlays.py)도 이것을 보지만, 거기서는 **글자**를
     보고 여기서는 **실제로 심어진 style** 을 본다 — 이어 붙인 문자열이 엉키는
     꼴에서 둘의 답이 갈릴 수 있다. */
{
    const { ctx, dom } = load();
    ctx.window.archinodeSaveFailed({ code: 'permission-denied' });
    const css = banner(dom).style.cssText;
    ok(css.indexOf('position:fixed') >= 0, 'B69-2 띠는 화면에 고정된다');
    ok(css.indexOf('var(--cc-h') >= 0, 'B69-2 bottom 이 --cc-h 로 고지를 비킨다');
    ok(/calc\(100vh\s*-\s*96px\)/.test(css), 'B69-2 짧은 창 울타리가 있다(A-639)');
    ok(/z-index:\s*1000(0[2-9]|1\d)/.test(css), 'B69-2 층이 모달(100001) 위다');
}

/* ── 6c. B69-4 — **오프라인 쓰기를 풀어 주는 시간 제한** ──
   A-010 실측: Firestore 쓰기는 오프라인에서 **reject 없이 무한 대기**한다.
   거부가 없으면 catch 도 전역 그물도 못 탄다 — A-770 이 고치려 한 「조용한
   저장」의 절반이 그대로 남아 있었다(청동 69차 B69-4). */
{
    const { ctx } = load();
    eq(typeof ctx.window.archinodeWithTimeout, 'function',
       'B69-4 archinodeWithTimeout 을 공통 파일이 세운다');
    ok(ctx.window.ARCHINODE_SAVE_TIMEOUT_MS > 0, 'B69-4 기본 제한 시간이 있다');
}

/* ── 6d. B72-1 — **방금 뜬 띠에는 덮어 말하지 않는다** ──
   A-781 이 「새 말이 이긴다」로 알림 셋이 띠를 치우게 했다. 그런데 B69-1 의 흐름은
   「띠가 자세히 말하고 → 다시 던지고 → 부르는 자리가 짧게 말한다」였다. 그래서
   **짧은 쪽이 자세한 쪽을 같은 틱에 지웠다**(B72-1). 규칙을 좁혔다:
     · `archinodeSaveClear()`            — 언제나 지운다(성공 갈래)
     · `archinodeSaveClear({onlyStale})` — 방금 뜬 띠면 **false 를 돌려주고 비킨다**
   ★ 정적 검사기로는 이 성질을 못 잡는다 — `return false` 를 떼는 깨뜨리기가
     조용했다. 그래서 여기서 잰다. */
{
    const { ctx, dom } = load();
    ctx.window.archinodeSaveFailed({ code: 'permission-denied' });
    ok(!!banner(dom), 'B72-1 띠가 떴다');
    eq(ctx.window.archinodeSaveClear({ onlyStale: true }), false,
       'B72-1 방금 뜬 띠에는 비킨다(false)');
    ok(!!banner(dom), 'B72-1 비켰으니 띠가 그대로 있다');
    eq(ctx.window.archinodeSaveClear(), true,
       'B72-1 성공 갈래는 언제나 지운다(true)');
    ok(!banner(dom), 'B72-1 지워졌다');
    eq(ctx.window.archinodeSaveClear({ onlyStale: true }), true,
       'B72-1 띠가 없으면 비킬 것도 없다(true)');
}

/* ── 6e. B72-1 — **묵은 띠는 치운다** ──
   1.5초가 지난 띠는 「같은 사건의 말」로 볼 수 없다. 흉내의 시계를 앞으로 돌린다. */
{
    const { ctx, dom } = load();
    const realNow = Date.now;
    ctx.window.archinodeSaveFailed({ code: 'permission-denied' });
    ok(!!banner(dom), 'B72-1 띠가 떴다(묵히기 전)');
    try {
        Date.now = () => realNow() + 5000;          // 5초 뒤
        eq(ctx.window.archinodeSaveClear({ onlyStale: true }), true,
           'B72-1 묵은 띠는 치운다(true)');
    } finally { Date.now = realNow; }
    ok(!banner(dom), 'B72-1 묵은 띠가 치워졌다');
}

/* ── 6f. B72-3·B72-9 — **띠가 바닥 가운데를 차지한다** ── */
{
    const { ctx, dom } = load();
    /* 이웃 넷을 미리 심어 둔다 */
    const mk = (id) => { const e = dom.createElement('div'); e.id = id; dom.body.appendChild(e); return e; };
    const pn = mk('pNoteBox');
    const th = mk('archiFormThrottleNotice');
    const tst = mk('toast'); tst.className = 'toast show';
    tst.classList = { remove: function () { tst._removed = true; } };
    const st = mk('scrollTop');
    ctx.window.archinodeSaveFailed({ code: 'permission-denied' });
    ok(!dom.getElementById('pNoteBox'), 'B72-1 pNote 를 치웠다');
    ok(!dom.getElementById('archiFormThrottleNotice'), 'B72-3 공개 쪽 폼 알림을 치웠다');
    ok(tst._removed === true, 'B72-1 어드민 토스트의 show 를 뗐다');
    /* 흉내의 폭은 0 이라 「좁은 화면」으로 읽혀 맨 위로를 감춘다 */
    eq(st.style.display, 'none', 'B72-9 좁은 화면에서는 맨 위로를 감춘다');
    ctx.window.archinodeSaveClear();
    eq(st.style.display, '', 'B72-9 치우면 맨 위로가 돌아온다');
}

/* ── 7. ★ 마지막 그물은 **Firestore 코드일 때만** 띠를 띄운다 ──
   이 절이 `FS_CODES` 를 못박는다. 정적 검사기는 이 목록을 비워도 울지 않았다. */
{
    const CODED = ['permission-denied', 'unauthenticated', 'unavailable',
                   'failed-precondition', 'resource-exhausted', 'deadline-exceeded',
                   'aborted', 'invalid-argument', 'not-found', 'already-exists',
                   'out-of-range', 'internal', 'data-loss', 'cancelled', 'unimplemented'];
    CODED.forEach(function (code) {
        const { dom, listeners } = load();
        listeners['unhandledrejection']({ reason: { code: code, message: 'x' } });
        ok(!!banner(dom), '7 ' + code + ' → 띠를 띄운다');
    });
    /* 코드 없는 거부들 — 띠를 띄우면 안 된다 */
    const QUIET = [
        new TypeError('firebase is not defined'),
        new Error('보통 오류'),
        { message: '코드 없는 사물' },
        { code: 'some-other-thing' },
        'glass',
        null,
        undefined
    ];
    QUIET.forEach(function (r, i) {
        const { dom, listeners } = load();
        listeners['unhandledrejection']({ reason: r });
        ok(!banner(dom), '7 코드 없는 거부 ' + i + ' → 조용하다(콘솔만)');
    });
}

/* ── 8. 그물은 콘솔에는 **언제나** 적는다 ── */
{
    const seen = [];
    const { ctx, listeners } = load();
    ctx.console.error = function () { seen.push(Array.prototype.slice.call(arguments)); };
    listeners['unhandledrejection']({ reason: new TypeError('x') });
    ok(seen.length >= 1, '8 코드가 없어도 콘솔에는 적는다');
    const n0 = seen.length;
    listeners['unhandledrejection']({ reason: { code: 'permission-denied' } });
    ok(seen.length > n0, '8 코드가 있으면 콘솔에도 적는다');
}

/* ── 9. 손잡이가 터지지 않는다 — 괴상한 값에도 ── */
{
    const { ctx, dom } = load();
    [null, undefined, 0, '', [], { code: null }, { code: 123 }].forEach(function (v, i) {
        let threw = null;
        try { ctx.window.archinodeSaveFailed(v, 'x'); } catch (e) { threw = e; }
        ok(!threw, '9 괴상한 값 ' + i + ' 에도 던지지 않는다');
    });
    ok(!!banner(dom), '9 그래도 띠는 생긴다');
}

if (fails.length) {
    fails.forEach(function (f) { console.log('  ◀ 실패: ' + f); });
    console.log('통과 ' + pass + '건 · 실패 ' + fails.length + '건');
    process.exit(1);
}
console.log('통과: ' + pass + '건 전부');
