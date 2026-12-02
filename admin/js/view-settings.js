/* ─────────────────────────────────────────────────────────────────────────
   view-settings.js — 운영 > 설정 화면 (2026-09-12 어드민 개편 3단계)
   정본: docs/회의/2026-09-12-구현계약서-어드민개편.md 3장 3단계 · 4-2절 · 2-3절 · 6장 리스크 4·5

   Firestore `settings/config` 문서 1개(읽기 공개·쓰기 어드민)를 탭 3개로 보여주고 고친다.
     ① 정책 값   — listing.* (요금 문구 EN/KO·리스팅 요금 문구·무료 종료일·미결 안건)
                   ★ pendingIssue 가 비어 있지 않으면 각 칸 옆에 빨간 「안건 1 결정 대기」 표시.
                     저장은 막지 않는다(계약서 2-3 "빨간 표시로 막는다" = 시각 표시). 공개 페이지 연동 전.
     ② 사이트 정보 — site.* + adminNotice(어드민끼리 메모 — 대시보드 상단, view-dashboard.js)
     ③ 카테고리·어드민 — 읽기 전용. 카테고리는 brand-portal/dashboard.html 의 SUBCATEGORIES 를
                   fetch 해 파싱한다(eval 없음, 그 파일은 손대지 않는다). 어드민 이메일은 ADMIN_EMAILS(firebase-config.js).
   「기본값 채우기」는 문서가 없을 때만 보인다 — SET_DEFAULTS 는 for-brands.html 의 실제 문구.
   저장 → updatedAt·updatedBy + logAdmin('settings.save', note: 바뀐 키). 실패는 토스트.
   ★ 전역 `var`/`function` 만 (const/let 전역 금지 — 리스크 5). 접두어 set_.
   ★ 문서 값은 전부 사용자 값 — 출력은 예외 없이 escapeHtml/escapeAttr. 확인창(confirm/alert) 없음.
   ───────────────────────────────────────────────────────────────────────── */

// 기본값 — 계약서 4-2. 문구는 for-brands.html 의 요금 표(`pt-highlight`) 칸과 글자 그대로 맞춘다.
// ★ 줄번호로 가리키지 마라 — 이전 주석은 752·757·501줄을 가리켰는데 편집으로 밀려 엉뚱한 자리를 가리키고 있었다 (A-281).
//   찾는 방법: for-brands.html 에서 `pt-highlight` 또는 `no upsell` 로 검색.
// ★ 정책 숫자를 여기서 새로 정하지 않는다 — 코드에 이미 박힌 문구를 옮긴 것. 통화·금액은 규정집 2부 안건 1 미결.
var SET_DEFAULTS = {
    listing: {
        freeUntilText_en: 'First 3 months free, then EUR 10 / month or EUR 100 / year',
        freeUntilText_ko: '처음 3개월 무료, 이후 월 EUR 10 또는 연 EUR 100',
        founderText_en:   'Included — one plan, no upsell',
        founderText_ko:   '기본 제공 — 요금제 하나, 추가 요금 없음',
        // A-726(2026-11-26): `freeUntil` 전역 날짜를 **없앴다**. A-281 이 「전역 날짜 하나로
        //   표현할 수 없다」고 적어 두고 값은 남겨 뒀는데, 그 2026-12-31 이 이미 어긋나
        //   있었다 — 12월에 들어온 브랜드는 무료가 며칠뿐이고, 그날이 지나면 전원이
        //   한꺼번에 유료가 된다. 승리님 결정(2026-11-26): **승인일 + 3개월**, 브랜드마다.
        //   계산은 /free-period.js 한 곳에 있고 어드민 상세·브랜드 포털이 그것만 쓴다.
        //   어드민이 손으로 고칠 날짜가 더는 없으므로 입력 칸도 함께 뺐다 —
        //   고쳐도 아무 데도 안 쓰이는 칸을 남겨 두면 고친 사람이 속는다.
        pendingIssue:     '안건 1'
    },
    site: {
        operator:   '비비들리바이브',
        ceo:        '박승리',
        bizNo:      '640-03-02879',
        email:      'office@archinode.org',
        euDirector: 'Silvia Vandone',
        euEmail:    'office@archinode.org',
        domain:     'archinodekr.com'
    },
    adminNotice: ''
};

// 입력 칸 정의 — key 는 문서 경로(group.field). type: text | date | textarea
var SET_FIELDS = {
    policy: [
        { key: 'listing.freeUntilText_en', en: 'Free-period text (EN)',   ko: '무료 기간 문구 (EN)',  type: 'text',  pending: true },
        { key: 'listing.freeUntilText_ko', en: 'Free-period text (KO)',   ko: '무료 기간 문구 (KO)',  type: 'text',  pending: true },
        { key: 'listing.founderText_en',   en: 'Listing-rate text (EN)',  ko: '리스팅 요금 문구 (EN)',  type: 'text',  pending: true },
        { key: 'listing.founderText_ko',   en: 'Listing-rate text (KO)',  ko: '리스팅 요금 문구 (KO)',  type: 'text',  pending: true },
        { key: 'listing.pendingIssue',     en: 'Pending rulebook issue',  ko: '미결 안건 (규정집 2부)', type: 'text',  pending: false,
          hint: { en: 'Leave empty once the issue is decided — the red marks disappear.', ko: '안건이 결정되면 비운다 — 빨간 표시가 사라진다.' } }
    ],
    site: [
        { key: 'site.operator',   en: 'Operator',            ko: '운영 주체',         type: 'text' },
        { key: 'site.ceo',        en: 'CEO',                 ko: '대표',              type: 'text' },
        { key: 'site.bizNo',      en: 'Business reg. no.',   ko: '사업자등록번호',    type: 'text' },
        { key: 'site.email',      en: 'Contact email',       ko: '연락 메일',         type: 'text' },
        { key: 'site.euDirector', en: 'EU Director',         ko: 'EU 디렉터',         type: 'text' },
        { key: 'site.euEmail',    en: 'EU Director email',   ko: 'EU 디렉터 메일',    type: 'text' },
        { key: 'site.domain',     en: 'Domain',              ko: '도메인',            type: 'text' },
        { key: 'adminNotice',     en: 'Admin notice (shown on Dashboard)', ko: '어드민 메모 (대시보드 상단 표시)', type: 'textarea' }
    ]
};

var SET_SUBTABS = [
    { key: 'policy',     en: 'Policy values', ko: '정책 값' },
    { key: 'site',       en: 'Site info',     ko: '사이트 정보' },
    { key: 'categories', en: 'Categories · Admins', ko: '카테고리 · 어드민' }
];

var SET_PORTAL_PATH = '../brand-portal/dashboard.html';   // SUBCATEGORIES 정의가 있는 파일 (읽기만)

var set_state = { doc: null, exists: false, loading: false, saving: false, tab: 'policy', authHooked: false, cats: null };

// ── 화면 그리기. el = #tab-settings. 뼈대는 한 번만, 이후 호출은 다시 읽기만 ──
function set_render(el) {
    el = el || document.getElementById('tab-settings');
    if (!el) return;
    if (!document.getElementById('setForm')) {
        var html = '<div class="section-card adm-settings">'
            + '<div class="adm-subtabs" id="setSubtabs">' + set_subtabsHtml() + '</div>'
            + '<div class="adm-msg" id="setMsg"></div>'
            + '<form id="setForm" class="adm-set-form" novalidate>'
            + '<div class="adm-subpanel" data-panel="policy">'
            +   '<p class="adm-set-intro adm-set-warn" id="setPolicyIntro"></p>'
            +   set_fieldsHtml(SET_FIELDS.policy)
            + '</div>'
            + '<div class="adm-subpanel" data-panel="site">' + set_fieldsHtml(SET_FIELDS.site) + '</div>'
            + '<div class="adm-subpanel" data-panel="categories" id="setCatsPanel"><p class="adm-muted">' + tSpan('Loading…', '불러오는 중…') + '</p></div>'
            + '<div class="adm-set-actions" id="setActions">'
            +   '<button type="button" class="act-btn act-add" id="setDefaultsBtn" style="display:none;" ' + tAttr('Fill defaults', '기본값 채우기') + '>' + escapeHtml(t('Fill defaults', '기본값 채우기')) + '</button>'
            +   '<span class="adm-spacer"></span>'
            +   '<span class="adm-muted" id="setUpdated"></span>'
            +   '<button type="submit" class="act-btn act-approve" id="setSaveBtn" ' + tAttr('Save', '저장') + '>' + escapeHtml(t('Save', '저장')) + '</button>'
            + '</div>'
            + '</form>'
            + '</div>';
        el.innerHTML = html;

        document.getElementById('setSubtabs').addEventListener('click', function (e) {
            var b = e.target.closest('.adm-subtab');
            if (!b) return;
            set_showTab(b.dataset.tab);
        });
        document.getElementById('setForm').addEventListener('submit', function (e) { e.preventDefault(); set_save(); });
        document.getElementById('setDefaultsBtn').addEventListener('click', set_fillDefaults);
        var pend = set_input('listing.pendingIssue');
        if (pend) pend.addEventListener('input', set_drawPending);
    }
    set_showTab(set_state.tab);
    set_load();
    set_loadCategories();
}

function set_subtabsHtml() {
    var html = '';
    for (var i = 0; i < SET_SUBTABS.length; i++) {
        var s = SET_SUBTABS[i];
        html += '<button type="button" class="adm-subtab" data-tab="' + escapeAttr(s.key) + '" ' + tAttr(s.en, s.ko) + '>' + escapeHtml(t(s.en, s.ko)) + '</button>';
    }
    return html;
}

function set_showTab(key) {
    set_state.tab = key;
    var tabs = document.querySelectorAll('#setSubtabs .adm-subtab');
    for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('active', tabs[i].dataset.tab === key);
    var panels = document.querySelectorAll('#setForm .adm-subpanel');
    for (var j = 0; j < panels.length; j++) panels[j].classList.toggle('active', panels[j].dataset.panel === key);
    var actions = document.getElementById('setActions');
    if (actions) actions.style.display = key === 'categories' ? 'none' : '';   // 읽기 전용 탭에는 저장 버튼 없음
}

// ── 입력 칸 HTML — 라벨은 tAttr 짝, id 는 key 의 점을 밑줄로 ──
function set_fieldsHtml(fields) {
    var html = '';
    for (var i = 0; i < fields.length; i++) {
        var f = fields[i];
        var id = set_inputId(f.key);
        html += '<div class="adm-set-row">'
            + '<label for="' + escapeAttr(id) + '" ' + tAttr(f.en, f.ko) + '>' + escapeHtml(t(f.en, f.ko)) + '</label>'
            + '<div class="adm-set-ctl">'
            + (f.type === 'textarea'
                ? '<textarea id="' + escapeAttr(id) + '" data-key="' + escapeAttr(f.key) + '" rows="3"></textarea>'
                : '<input type="' + (f.type === 'date' ? 'date' : 'text') + '" id="' + escapeAttr(id) + '" data-key="' + escapeAttr(f.key) + '">')
            + (f.pending ? '<span class="adm-pending" data-pending style="display:none;" ' + tAttr('Pending decision — Rulebook issue 1', '안건 1 결정 대기 — 규정집 2부') + '>'
                + escapeHtml(t('Pending decision — Rulebook issue 1', '안건 1 결정 대기 — 규정집 2부')) + '</span>' : '')
            + (f.hint ? '<small class="adm-set-hint" ' + tAttr(f.hint.en, f.hint.ko) + '>' + escapeHtml(t(f.hint.en, f.hint.ko)) + '</small>' : '')
            + '</div></div>';
    }
    return html;
}
function set_inputId(key) { return 'set_' + String(key).replace(/\./g, '_'); }
function set_input(key) { return document.getElementById(set_inputId(key)); }

// ── 문서 읽기. 없으면 「기본값 채우기」 버튼을 보인다 ──
function set_load() {
    if (set_state.loading) return;
    if (typeof db === 'undefined' || typeof auth === 'undefined' || !auth.currentUser) { set_waitAuth(); return; }   // 로그인 전 진입(#settings 직접 열기)
    set_state.loading = true;
    set_msg('Loading…', '불러오는 중…', false);
    db.collection('settings').doc('config').get().then(function (snap) {
        set_state.loading = false;
        set_state.exists = snap.exists;
        set_state.doc = snap.exists ? (snap.data() || {}) : {};
        set_fillForm(set_state.doc);
        /* A-293(2026-11-05): 전에는 문서가 없을 때만 이 버튼을 보였다. 그래서 2026-09-17 에
           저장된 옛 요금제가 그대로 남았는데도 되돌릴 길이 화면에 없었다 — 코드 기본값만
           두 번(A-278·A-281) 고치고 저장본은 그대로였다. 저장본이 코드 기본값을 **이긴다**.
           이제 항상 보인다. 이 버튼은 입력 칸만 채우고, 저장은 「저장」 버튼이 한다. */
        var btn = document.getElementById('setDefaultsBtn');
        if (btn) btn.style.display = '';
        // A-215: 조건부여서 t() 로 미리 고르면 lang.js 가 못 바꾼다 — 짝으로 넘긴다
        if (snap.exists) set_msg('', '', false);
        else set_msg('No settings document yet — press "Fill defaults" to create it from the current site text.',
                     '아직 설정 문서가 없습니다 — 「기본값 채우기」로 현재 사이트 문구에서 만듭니다.', false);
        set_drawUpdated();
    }).catch(function (err) {
        set_state.loading = false;
        console.error('[settings] read failed', err);
        var code = (err && err.code) || (err && err.message) || '';
        set_msg(code === 'permission-denied'
            ? t('Read failed (permission-denied) — check that the settings rule is published', '읽기 실패(permission-denied) — settings 규칙 게시 여부 확인')
            : t('Read failed: ', '읽기 실패: ') + code, true);
    });
}

// 로그인 완료를 한 번만 기다렸다가 다시 읽는다 (view-logs.js 의 logs_waitAuth 와 같은 방식)
function set_waitAuth() {
    if (set_state.authHooked || typeof auth === 'undefined') return;
    set_state.authHooked = true;
    set_msg('Sign in required', '로그인 필요', false);
    var un = auth.onAuthStateChanged(function (u) {
        if (!u) return;
        if (typeof un === 'function') un();
        set_state.authHooked = false;
        set_load();
    });
}

// ── 문서 → 입력 칸. value 는 속성이 아니라 .value 로 넣는다(이스케이프 불필요, HTML 로 해석되지 않음) ──
function set_fillForm(doc) {
    var all = SET_FIELDS.policy.concat(SET_FIELDS.site);
    for (var i = 0; i < all.length; i++) {
        var el = set_input(all[i].key);
        if (el) el.value = set_getPath(doc, all[i].key);
    }
    set_drawPending();
}
function set_getPath(obj, key) {
    var parts = String(key).split('.');
    var cur = obj;
    for (var i = 0; i < parts.length; i++) {
        if (cur == null || typeof cur !== 'object') return '';
        cur = cur[parts[i]];
    }
    return cur == null ? '' : String(cur);
}

// ── 안건 1 표시 — pendingIssue 칸이 비어 있지 않으면 정책 칸마다 빨간 표시 + 상단 안내 ──
function set_drawPending() {
    var pendEl = set_input('listing.pendingIssue');
    var issue = pendEl ? String(pendEl.value || '').trim() : '';
    var marks = document.querySelectorAll('#setForm [data-pending]');
    for (var i = 0; i < marks.length; i++) marks[i].style.display = issue ? '' : 'none';
    var intro = document.getElementById('setPolicyIntro');
    if (!intro) return;
    // A-215: textContent 만 쓰면 lang.js 가 나중에 바꿀 근거가 없다 — 짝을 함께 심는다
    var introEn, introKo;
    if (issue) {
        introEn = 'Pending decision: ' + issue + ' (Rulebook part 2). These values are stored here but the public pages do not read them yet — values are copied from the current site text; change them only after the decision.';
        introKo = '결정 대기: ' + issue + ' (규정집 2부). 이 값은 저장되지만 공개 페이지는 아직 읽지 않습니다(연동 전) — 현재 사이트 문구를 그대로 옮긴 것이라 결정 뒤에만 고칩니다.';
    } else {
        introEn = 'Public pages do not read these values yet (to be connected in a later step).';
        introKo = '공개 페이지는 아직 이 값을 읽지 않습니다(연동은 다음 단계).';
    }
    intro.style.display = '';
    intro.setAttribute('data-en', introEn);
    intro.setAttribute('data-ko', introKo);
    intro.textContent = admLang() === 'ko' ? introKo : introEn;
}

function set_drawUpdated() {
    var el = document.getElementById('setUpdated');
    if (!el) return;
    var d = set_state.doc || {};
    el.textContent = d.updatedAt ? t('Last saved ', '마지막 저장 ') + fmtDate(d.updatedAt) + (d.updatedBy ? ' · ' + String(d.updatedBy) : '') : '';
}

// ── 「기본값 채우기」 — 문서가 없을 때만. 입력 칸만 채우고 저장은 「저장」 버튼으로(set) ──
function set_fillDefaults() {
    set_fillForm(SET_DEFAULTS);
    set_msg(set_state.exists
        ? 'Inputs replaced with the current site text (for-brands.html). Nothing is saved until you press Save.'
        : 'Defaults filled from for-brands.html text — press Save to create the document.',
        set_state.exists
        ? '현재 사이트 문구(for-brands.html)로 입력 칸을 바꿨습니다. 「저장」을 눌러야 반영됩니다.'
        : 'for-brands.html 문구로 채웠습니다 — 「저장」을 누르면 문서가 만들어집니다.', false);
}

// ── 입력 칸 → 문서 객체 (listing·site·adminNotice 만 — 카테고리·어드민 이메일은 넣지 않는다, 계약서 2-3) ──
function set_collect() {
    var out = { listing: {}, site: {}, adminNotice: '' };
    var all = SET_FIELDS.policy.concat(SET_FIELDS.site);
    for (var i = 0; i < all.length; i++) {
        var el = set_input(all[i].key);
        var v = el ? String(el.value || '').trim() : '';
        var parts = all[i].key.split('.');
        if (parts.length === 2) out[parts[0]][parts[1]] = v; else out[parts[0]] = v;
    }
    return out;
}

// 바뀐 키 목록 (활동 로그 note 용)
function set_changedKeys(before, after) {
    var keys = [];
    var all = SET_FIELDS.policy.concat(SET_FIELDS.site);
    for (var i = 0; i < all.length; i++) {
        var k = all[i].key;
        if (set_getPath(before, k) !== set_getPath(after, k)) keys.push(k);
    }
    return keys;
}

// ── 저장 — set(merge) + updatedAt/updatedBy. 성공 시 logAdmin('settings.save'). 실패는 토스트(조용한 실패 방지) ──
function set_save() {
    if (set_state.saving) return;
    if (typeof db === 'undefined' || typeof auth === 'undefined' || !auth.currentUser) { showToast(t('Sign in required', '로그인 필요'), 'error'); return; }
    var data = set_collect();
    var changed = set_changedKeys(set_state.doc || {}, data);
    if (!changed.length && set_state.exists) { showToast(t('Nothing changed', '바뀐 것이 없습니다')); return; }
    var btn = document.getElementById('setSaveBtn');
    set_state.saving = true;
    if (btn) btn.disabled = true;
    var payload = {
        listing: data.listing,
        site: data.site,
        adminNotice: data.adminNotice,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedBy: auth.currentUser.email || ''
    };
    db.collection('settings').doc('config').set(payload, { merge: true }).then(function () {
        set_state.saving = false;
        if (btn) btn.disabled = false;
        var wasNew = !set_state.exists;
        set_state.exists = true;
        set_state.doc = Object.assign({}, set_state.doc || {}, data, { updatedAt: new Date(), updatedBy: payload.updatedBy });
        var dbtn = document.getElementById('setDefaultsBtn');
        if (dbtn) dbtn.style.display = 'none';
        set_drawUpdated();
        set_msg('', false);
        showToast(t('Settings saved', '설정을 저장했습니다'), 'success');
        logAdmin({ action: 'settings.save', target: { col: 'settings', id: 'config', label: 'config' }, from: '', to: '',
                   note: (wasNew ? 'created; ' : '') + changed.join(', ') });
        if (typeof dash_renderNotice === 'function') dash_renderNotice(data.adminNotice);   // 대시보드 상단 메모 즉시 반영
    }).catch(function (err) {
        set_state.saving = false;
        if (btn) btn.disabled = false;
        console.error('[settings] save failed', err);
        var code = (err && err.code) || (err && err.message) || '';
        showToast(code === 'permission-denied'
            ? t('Save failed (permission-denied) — check that the settings rule is published', '저장 실패(permission-denied) — settings 규칙 게시 여부 확인')
            : t('Save failed: ', '저장 실패: ') + code, 'error');
    });
}

function set_msg(enOrText, koOrIsErr, maybeIsErr) {
    var el = document.getElementById('setMsg');
    if (!el) return;
    var isErr;
    if (typeof koOrIsErr === 'string') {
        // bilingual mode (A-029): logs_msg(en, ko, isErr)
        var en = enOrText, ko = koOrIsErr;
        isErr = maybeIsErr;
        el.setAttribute('data-en', en);
        el.setAttribute('data-ko', ko);
        el.textContent = admLang() === 'ko' ? ko : en;
    } else {
        // single-string mode (backward compat)
        el.removeAttribute('data-en');
        el.removeAttribute('data-ko');
        el.textContent = enOrText || '';
        isErr = koOrIsErr;
    }
    el.classList.toggle('err', !!isErr);
}

// ── ③ 카테고리·어드민 (읽기 전용) — brand-portal/dashboard.html 을 fetch 해 SUBCATEGORIES 를 정규식으로 파싱 ──
//    eval/new Function 없음. 대분류 한국어명은 같은 파일의 <option value="X" data-ko="…"> 에서. 실패는 숨기지 않는다.
function set_loadCategories() {
    var panel = document.getElementById('setCatsPanel');
    if (!panel) return;
    if (set_state.cats) { panel.innerHTML = set_categoriesHtml(set_state.cats); return; }
    fetch(encodeURI(SET_PORTAL_PATH)).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
    }).then(function (src) {
        var cats = set_parseCategories(src);
        if (!cats.mains.length) throw new Error('SUBCATEGORIES not found');
        set_state.cats = cats;
        panel.innerHTML = set_categoriesHtml(cats);
        /* A-754: 그린 뒤에 엮는다. 선택칸·단추를 만들어 두고 리스너를 안 붙이면
           **아무 일도 안 하는 단추**가 된다 — A-750 에서 거르개로 같은 실수를
           했고 `check-dead-buttons.py` 가 잡는 그 모양이다. */
        unescBind();
    }).catch(function (err) {
        console.error('[settings] categories load failed', err);
        panel.innerHTML = '<p class="adm-msg err">' + escapeHtml(t('Could not read categories from ', '카테고리를 읽지 못했습니다: ') + SET_PORTAL_PATH + ' — ' + ((err && err.message) || '')) + '</p>'
            + set_adminsHtml();
    });
}

// 소스 문자열 → { mains:[{key,en,ko,subs:[{slug,en,ko}]}], subCount }
function set_parseCategories(src) {
    var mains = [];
    var koNames = {};
    var optRe = /<option value="([A-Za-z]+)" data-en="[^"]*" data-ko="([^"]*)">/g;
    var m;
    while ((m = optRe.exec(src)) !== null) koNames[m[1]] = m[2];

    var start = src.indexOf('const SUBCATEGORIES = {');
    if (start === -1) return { mains: [], subCount: 0 };
    var end = src.indexOf('\n};', start);
    if (end === -1) return { mains: [], subCount: 0 };
    var block = src.slice(start, end);

    var lineRe = /^\s*([A-Za-z]+):\s*\[|\{\s*slug:\s*'([^']*)',\s*en:\s*'([^']*)',\s*ko:\s*'([^']*)'\s*\}/gm;
    var cur = null;
    var subCount = 0;
    while ((m = lineRe.exec(block)) !== null) {
        if (m[1]) {
            cur = { key: m[1], en: m[1], ko: koNames[m[1]] || m[1], subs: [] };
            mains.push(cur);
        } else if (cur) {
            cur.subs.push({ slug: m[2], en: m[3], ko: m[4] });
            subCount++;
        }
    }
    return { mains: mains, subCount: subCount };
}

function set_categoriesHtml(cats) {
    // A-215: 문장은 data-en/ko 짝을 가진 span 안에, 개수는 그 밖에 둔다 —
    //        안 그러면 lang.js 가 다시 칠할 때 개수가 사라진다.
    var catIntroEn = 'Fixed in code — 1:1 with the static category pages (categories/). Source: brand-portal/dashboard.html SUBCATEGORIES. ';
    var catIntroKo = '코드 고정 — 정적 카테고리 페이지(categories/)와 1:1. 출처: brand-portal/dashboard.html SUBCATEGORIES. ';
    var html = '<p class="adm-set-intro"><span ' + tAttr(catIntroEn, catIntroKo) + '>'
        + escapeHtml(t(catIntroEn, catIntroKo)) + '</span>'
        + escapeHtml(String(cats.mains.length) + ' + ' + String(cats.subCount)) + '</p>'
        /* A-752(B66-2): 가로 스크롤 상자. 이 표는 3열뿐이지만 둘째 열이
           서브카테고리를 쉼표로 이어 붙여 **한 칸이 매우 길다** — 폰에서
           상자가 없으면 쪽 전체가 밀린다. 까닭은 `view-leads.js` 주석 참조. */
        + '<div class="adm-table-wrap"><table class="adm-cat-table"><thead><tr>'
        + '<th ' + tAttr('Category', '대분류') + '>' + escapeHtml(t('Category', '대분류')) + '</th>'
        + '<th ' + tAttr('Subcategories', '서브카테고리') + '>' + escapeHtml(t('Subcategories', '서브카테고리')) + '</th>'
        + '</tr></thead><tbody>';
    for (var i = 0; i < cats.mains.length; i++) {
        var c = cats.mains[i];
        var subs = '';
        for (var j = 0; j < c.subs.length; j++) {
            var s = c.subs[j];
            subs += '<span class="adm-cat-sub" title="' + escapeAttr(s.slug) + '" ' + tAttr(s.en, s.ko) + '>' + escapeHtml(t(s.en, s.ko)) + '</span>';   // A-215 — 데이터가 이중언어다
        }
        html += '<tr><td class="adm-nowrap"><strong>' + escapeHtml(c.en) + '</strong><small class="adm-log-sub">' + escapeHtml(c.ko) + ' · ' + escapeHtml(String(c.subs.length)) + '</small></td>'
            + '<td>' + subs + '</td></tr>';
    }
    html += '</tbody></table></div>' + set_adminsHtml()
        + unescToolHtml();   // A-754: 일회성 정리 도구
    return html;
}

// 어드민 이메일 — firebase-config.js ADMIN_EMAILS(= firestore.rules isAdmin() 과 같은 2개). 규칙 파일 고정, 여기서 못 바꾼다.
function set_adminsHtml() {
    var admIntroEn = 'Fixed in the rules file (firestore.rules isAdmin() + firebase-config.js ADMIN_EMAILS) — cannot be changed here.';
    var admIntroKo = '규칙 파일 고정(firestore.rules isAdmin() + firebase-config.js ADMIN_EMAILS) — 여기서는 못 바꿉니다.';   // A-215
    var list = (typeof ADMIN_EMAILS !== 'undefined' && ADMIN_EMAILS && ADMIN_EMAILS.length) ? ADMIN_EMAILS : [];
    var html = '<h4 class="adm-set-h4" ' + tAttr('Admin accounts', '어드민 계정') + '>' + escapeHtml(t('Admin accounts', '어드민 계정')) + '</h4>'
        + '<p class="adm-set-intro" ' + tAttr(admIntroEn, admIntroKo) + '>' + escapeHtml(t(admIntroEn, admIntroKo)) + '</p><ul class="adm-set-list">';
    for (var i = 0; i < list.length; i++) html += '<li>' + escapeHtml(list[i]) + '</li>';
    if (!list.length) html += '<li class="adm-muted">' + escapeHtml(t('ADMIN_EMAILS not loaded', 'ADMIN_EMAILS 미로드')) + '</li>';
    return html + '</ul>';
}

/* ═══════════════════════════════════════════════════════════════════
   이스케이프 되돌리기 — 일회성 정리 도구 (A-754, 2026-12-01)

   A-708 이 찾고 승리님이 2026-12-01 에 결정했다: **걷기 + 이미 담긴 자료
   정리를 한 번에.** 걷기는 공개 폼 셋에서 끝냈다(18칸). 그런데 **그 전에
   담긴 줄들은 escape 된 채 남아** 새 줄과 섞인다 — `Smith &amp; Co.` 와
   `Smith & Co.` 가 같은 목록에 나란히 선다.

   ★ 왜 스크립트가 아니라 어드민 화면인가: 서버 쪽 자격증명이 없다.
     어드민 로그인으로 규칙이 허용하는 `update` 를 쓰는 것이 유일한 길이고,
     그게 더 안전하다(비밀키를 만들지 않는다).

   ★ **미리보기가 먼저다.** 무엇이 어떻게 바뀌는지 전부 보여 주고, 그 다음에
     「실행」이 열린다. 실 데이터를 고치는 일이라 한 번에 돌리지 않는다
     (대장의 「실 데이터는 승리님 확인 뒤에」 규율).

   ★ 되돌리기는 **한 번만** 해야 한다. 두 번 돌리면 `&amp;amp;` 가 `&amp;` 로
     풀리듯 **한 겹 더 벗겨진다** — 그래서 `&amp;`·`&lt;`·`&gt;`·`&quot;`·
     `&#039;` **다섯 꼴이 하나도 없으면 「바꿀 것 없음」**으로 세고, 실행 뒤
     미리보기를 다시 돌려 0건이 되는 것으로 확인한다.
   ═══════════════════════════════════════════════════════════════════ */

/* 걷었던 18칸과 **같은 칸들**만 본다. 다른 칸을 건드리면 되돌릴 근거가 없다. */
var UNESC_TARGETS = [
    { col: 'brands',        fields: ['brandName', 'productType', 'description'] },
    { col: 'bim-requests',  fields: ['name', 'company', 'title', 'phone',
                                     'projectName', 'projectType', 'projectTimeline', 'projectScale'] },
    { col: 'consultations', fields: ['companyName', 'contactName', 'phone', 'country', 'timing'] }
];
/* `brands/{id}/internal/contact` 의 두 칸 — 공개 문서가 아니라 서브컬렉션이다 */
var UNESC_CONTACT_FIELDS = ['contactName', 'position'];

/* 다섯 꼴만 되돌린다. `escapeHtml` 이 만든 것이 정확히 그 다섯이다
   (`&` → `&amp;` 가 **마지막에** 풀려야 한다 — 먼저 풀면 `&amp;lt;` 가
    `&lt;` 로 바뀌고 다음 치환이 그것을 `<` 로 또 풀어 한 겹 더 벗겨진다). */
function unescOnce(v) {
    if (typeof v !== 'string') return v;
    return v
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;/g, "'")
        .replace(/&amp;/g, '&');
}
function unescHasEntity(v) {
    return typeof v === 'string' && /&(?:amp|lt|gt|quot|#0?39);/.test(v);
}

var unescPlan = null;   // 미리보기 결과를 들고 있는다 — 실행은 이것만 쓴다
/* B67-8: 이 화면에서 한 번이라도 돌렸나 — 돌린 뒤에는 단추를 다시 열지 않는다 */
var unescRan = false;
/* B67-11: 실패·건너뜀을 화면에 남긴다(콘솔은 탭을 닫으면 사라진다) */
var unescLastTrouble = [];

async function unescScan() {
    var out = { rows: [], docs: 0, fields: 0, err: [] };
    for (var i = 0; i < UNESC_TARGETS.length; i++) {
        var t = UNESC_TARGETS[i];
        var snap;
        try {
            snap = await db.collection(t.col).get();
        } catch (e) {
            out.err.push(t.col + ': ' + ((e && e.message) || e));
            continue;
        }
        for (var j = 0; j < snap.docs.length; j++) {
            var doc = snap.docs[j], d = doc.data() || {}, changes = {};
            for (var k = 0; k < t.fields.length; k++) {
                var f = t.fields[k];
                if (unescHasEntity(d[f])) changes[f] = { from: d[f], to: unescOnce(d[f]) };
            }
            if (Object.keys(changes).length) {
                out.rows.push({ col: t.col, id: doc.id, label: d.brandName || d.companyName || d.name || doc.id, changes: changes });
                out.docs++; out.fields += Object.keys(changes).length;
            }
            /* brands 는 서브컬렉션도 본다 */
            if (t.col === 'brands') {
                var cdoc = null;
                try { cdoc = await db.collection('brands').doc(doc.id).collection('internal').doc('contact').get(); }
                catch (e) { out.err.push('brands/' + doc.id + '/internal/contact: ' + ((e && e.message) || e)); }
                if (cdoc && cdoc.exists) {
                    var cd = cdoc.data() || {}, cch = {};
                    for (var m = 0; m < UNESC_CONTACT_FIELDS.length; m++) {
                        var cf = UNESC_CONTACT_FIELDS[m];
                        if (unescHasEntity(cd[cf])) cch[cf] = { from: cd[cf], to: unescOnce(cd[cf]) };
                    }
                    if (Object.keys(cch).length) {
                        out.rows.push({ col: 'brands/' + doc.id + '/internal', id: 'contact', parent: doc.id,
                                        label: (d.brandName || doc.id) + ' (담당자)', changes: cch });
                        out.docs++; out.fields += Object.keys(cch).length;
                    }
                }
            }
        }
    }
    return out;
}

function unescRenderPlan(plan) {
    var host = document.getElementById('unescResult');
    if (!host) return;
    if (plan.err.length) {
        host.innerHTML = '<p class="adm-err-inline" style="color:#991b1b;">'
            + escapeHtml(t('Could not read some collections — the plan below is incomplete: ',
                           '일부 컬렉션을 읽지 못했습니다 — 아래 계획은 불완전합니다: '))
            + escapeHtml(plan.err.join(' / ')) + '</p>';
    } else {
        host.innerHTML = '';
    }
    if (!plan.rows.length) {
        host.innerHTML += '<p>' + escapeHtml(t('Nothing to change — no stored value contains an HTML entity.',
                                               '바꿀 것이 없습니다 — 엔티티가 남은 저장값이 없습니다.')) + '</p>';
        var rb0 = document.getElementById('unescRunBtn');
        if (rb0) rb0.disabled = true;
        return;
    }
    var h = '<p><strong>' + escapeHtml(t('Documents to change: ', '바꿀 문서: ')) + plan.docs + '</strong> · '
          + escapeHtml(t('fields: ', '칸: ')) + plan.fields + '</p>'
          + '<div class="adm-table-wrap"><table><thead><tr>'
          + '<th>' + escapeHtml(t('Collection', '컬렉션')) + '</th><th>' + escapeHtml(t('Document', '문서')) + '</th>'
          + '<th>' + escapeHtml(t('Field', '칸')) + '</th><th>' + escapeHtml(t('Now', '지금')) + '</th>'
          + '<th>' + escapeHtml(t('After', '바뀐 뒤')) + '</th></tr></thead><tbody>';
    for (var i = 0; i < plan.rows.length; i++) {
        var r = plan.rows[i], ks = Object.keys(r.changes);
        for (var j = 0; j < ks.length; j++) {
            var c = r.changes[ks[j]];
            h += '<tr><td class="adm-nowrap">' + escapeHtml(r.col) + '</td>'
               + '<td>' + escapeHtml(r.label) + '</td>'
               + '<td class="adm-nowrap">' + escapeHtml(ks[j]) + '</td>'
               + '<td>' + unescCell(c.from) + '</td>'
               + '<td>' + unescCell(c.to) + '</td></tr>';
        }
    }
    host.innerHTML += h + '</tbody></table></div>';
    var rb = document.getElementById('unescRunBtn');
    /* ★ B67-8(브론즈 67차, 2026-12-01): 전에는 **늘** 단추를 다시 열었다. 실행 끝에
       재스캔을 부르므로(`unescRun` 마지막 줄), 남은 줄이 있으면 화면이 **또 누르라고
       권했다.** 그런데 남는 것이 정상인 경우가 있다: 브랜드가 폼에 `&amp;amp; Co.` 라는
       **글자를 그대로 적었던** 줄이다(HTML 에서 복사하면 흔하다). 옛 폼이 그것을
       `&amp;amp;amp; Co.` 로 담았고, 한 번 돌리면 `&amp;amp; Co.` — **그게 브랜드가 적은
       정답**이다. 그런데 `unescHasEntity` 는 여전히 참이라 계획에 다시 오른다.
       한 번 더 누르면 `&amp; Co.` 로 **브랜드의 글자가 한 겹 벗겨진다**(되돌릴 수 없다).
       ☆ 「한 번만」을 지키는 장치가 **확인창의 문장 하나**뿐이었다. 화면이 반대로
         말하고 있었다 — 안내문과 흐름이 어긋나면 사람은 흐름을 따른다. */
    if (rb) rb.disabled = !!unescRan;
    if (unescLastTrouble.length) {
        var tl = '<p class="adm-log-sub" style="color:#8a2b2b;"><strong>'
               + escapeHtml(t('Last run — failed or skipped ' + unescLastTrouble.length,
                              '지난 실행에서 실패·건너뜀 ' + unescLastTrouble.length + '건'))
               + '</strong></p><ul class="adm-log-sub" style="margin:4px 0 10px 16px;">';
        for (var q = 0; q < unescLastTrouble.length && q < 40; q++) {
            tl += '<li><code>' + escapeHtml(unescLastTrouble[q]) + '</code></li>';
        }
        if (unescLastTrouble.length > 40) {
            tl += '<li>' + escapeHtml(t('… and ' + (unescLastTrouble.length - 40) + ' more (console)',
                                        '… 그리고 ' + (unescLastTrouble.length - 40) + '건 더 (콘솔)')) + '</li>';
        }
        host.innerHTML += tl + '</ul>';
    }
    if (unescRan && plan.docs) {
        host.innerHTML += '<p class="adm-log-sub" style="color:#8a2b2b;">'
            + escapeHtml(t('Already run once in this session. Rows still listed above are probably '
                           + 'correct as they are — a brand may have typed the entity text itself. '
                           + 'Running again would strip a layer the brand actually wrote. '
                           + 'Fix any remaining row by hand.',
                           '이 화면에서 이미 한 번 돌렸습니다. 위에 남은 줄은 **그대로가 맞을 수 '
                           + '있습니다** — 브랜드가 엔티티 글자를 직접 적었을 수 있습니다. 또 '
                           + '돌리면 브랜드가 적은 글이 한 겹 벗겨집니다. 남은 줄은 손으로 고쳐 주세요.'))
            + '</p>';
    }
}

/* ★ B67-9(브론즈 67차): 전에는 `.slice(0, 120)` 이었다. `description` 은 상한
   5000자, `brandStory` 는 20000자다. 「실행 전에 미리보기 줄을 확인해 주십시오」라고
   적어 두었는데 **121자 뒤는 화면에 없었다** — 긴 소개글에 든 `&amp;amp;amp;` 를
   어드민이 볼 방법이 없었다. 이 도구의 설계 근거(「승리님이 보고 멈출 수 있어야
   한다」)가 긴 칸에서는 성립하지 않았다. 길면 **접이문으로 전체**를 담는다. */
function unescCell(v) {
    var full = String(v == null ? '' : v);
    if (full.length <= 160) return '<code>' + escapeHtml(full) + '</code>';
    return '<details><summary><code>' + escapeHtml(full.slice(0, 160)) + '…</code> '
         + escapeHtml(t('(' + full.length + ' chars — open)', '(전체 ' + full.length + '자 — 펼치기)'))
         + '</summary><code style="white-space:pre-wrap;word-break:break-all;">'
         + escapeHtml(full) + '</code></details>';
}

async function unescPreview() {
    var btn = document.getElementById('unescScanBtn');
    if (btn) btn.disabled = true;
    showToast(t('Scanning…', '훑는 중…'), 'success');
    try {
        unescPlan = await unescScan();
        unescRenderPlan(unescPlan);
    } catch (e) {
        console.error('[unesc] 미리보기 실패', e);
        showToast(t('Preview failed: ', '미리보기 실패: ') + ((e && e.message) || ''), 'error');
    }
    if (btn) btn.disabled = false;
}

async function unescRun() {
    if (!unescPlan || !unescPlan.rows.length) {
        showToast(t('Run the preview first.', '미리보기를 먼저 돌려 주세요.'), 'warn');
        return;
    }
    if (unescPlan.err.length) {
        showToast(t('Some collections could not be read — fix that first.',
                    '읽지 못한 컬렉션이 있습니다 — 그것을 먼저 해결해 주세요.'), 'error');
        return;
    }
    var ok = await admConfirm(t('Un-escape stored values', '저장값 되돌리기'),
        t('This rewrites ' + unescPlan.docs + ' documents (' + unescPlan.fields + ' fields). '
          + 'It cannot be undone. Run it only once.',
          unescPlan.docs + '개 문서(' + unescPlan.fields + '칸)를 고칩니다. '
          + '되돌릴 수 없고, **한 번만** 돌려야 합니다.'));
    if (!ok) return;
    var btn = document.getElementById('unescRunBtn');
    if (btn) btn.disabled = true;
    var done = 0, failed = [], stale = [];
    for (var i = 0; i < unescPlan.rows.length; i++) {
        var r = unescPlan.rows[i], upd = {}, ks = Object.keys(r.changes);
        try {
            /* ★ B67-10(브론즈 67차): 전에는 미리보기 때 뜬 `to` 를 **그대로** 썼다.
               `.update()` 는 버전 가드가 없으므로, 어드민이 표를 읽는 사이 브랜드가
               포털에서 `description` 을 고치면 **그 새 글을 옛 글의 되돌린 판으로
               덮어썼다.** 브랜드는 자기 수정이 사라진 것을 보고, 어디에도 기록이 없다.
               그래서 쓰기 직전에 **다시 읽어** 값이 그대로인지 본다. 바뀌었으면
               건너뛰고 사람에게 알린다 — 덮어쓰기보다 안 하는 쪽이 낫다. */
            var ref = r.parent
                ? db.collection('brands').doc(r.parent).collection('internal').doc('contact')
                : db.collection(r.col).doc(r.id);
            var fresh = await ref.get();
            if (!fresh.exists) { stale.push(r.col + '/' + r.id + ' — 문서가 사라졌다'); continue; }
            var cur = fresh.data() || {};
            var moved = [];
            for (var j = 0; j < ks.length; j++) {
                if (String(cur[ks[j]] == null ? '' : cur[ks[j]]) !== String(r.changes[ks[j]].from)) {
                    moved.push(ks[j]);
                } else {
                    upd[ks[j]] = r.changes[ks[j]].to;
                }
            }
            if (moved.length) {
                stale.push(r.col + '/' + r.id + ' — 그 사이 바뀐 칸: ' + moved.join(', '));
            }
            if (!Object.keys(upd).length) continue;
            if (r.parent) {
                await ref.set(upd, { merge: true });
            } else {
                await ref.update(upd);
            }
            done++;
        } catch (e) {
            failed.push(r.col + '/' + r.id + ': ' + ((e && e.message) || e));
        }
    }
    unescRan = true;   /* B67-8: 이 화면에서 한 번 돌렸다 */
    if (typeof logAdmin === 'function') {
        /* ★ B67-11(브론즈 67차): 전에는 `note` 가 「실패 3」뿐이었고 **어느 문서가**
           실패했는지는 `console.error` 에만 있었다 — 탭을 닫으면 사라진다.
           A-725 가 배운 「사람에게 시키는 검사도 파일을 직접 읽는 것과 같은 기준이어야
           한다」와 같은 자리다. 기록에 **이름을 남긴다**(칸 길이 상한이 있으니 자른다). */
        var noteBits = [];
        if (failed.length) noteBits.push('실패 ' + failed.length + ': ' + failed.slice(0, 5).join(' / '));
        if (stale.length)  noteBits.push('건너뜀 ' + stale.length + ': ' + stale.slice(0, 5).join(' / '));
        logAdmin({ action: 'data.unescape', target: { col: 'multiple', id: '-', label: 'A-754' },
                   from: '', to: String(done), note: noteBits.join(' · ').slice(0, 480) });
    }
    /* B67-11: 실패·건너뜀을 **화면에** 남긴다 — 콘솔은 탭을 닫으면 사라진다 */
    unescLastTrouble = failed.concat(stale);
    if (failed.length || stale.length) {
        console.error('[unesc] 실패/건너뜀', failed, stale);
        showToast(t('Rewrote ' + done + ' · failed ' + failed.length + ' · skipped ' + stale.length,
                    done + '건 고침 · ' + failed.length + '건 실패 · ' + stale.length + '건 건너뜀'), 'error');
    } else {
        showToast(t('Rewrote ' + done + ' documents', done + '개 문서를 고쳤습니다'), 'success');
    }
    unescPlan = null;
    await unescPreview();   // 다시 훑어 0건이 되는지 확인한다
}

function unescToolHtml() {
    var introEn = 'One-off cleanup (A-754). Values stored before 2026-12-01 kept HTML entities '
                + '(&amp;amp; for &, &amp;#039; for ’) because the public forms escaped on write. '
                + 'The forms no longer do. This rewrites the old rows to match. Preview first; run once.';
    var introKo = '일회성 정리(A-754). 2026-12-01 이전에 담긴 값은 공개 폼이 저장할 때 escape 해서 '
                + '엔티티가 글자로 남아 있습니다(& 가 &amp;amp; 로, ’ 가 &amp;#039; 로). '
                + '폼은 이제 그러지 않습니다. 옛 줄을 거기에 맞춰 고칩니다. 미리보기를 먼저 보시고, 실행은 한 번만.';
    return '<h4 class="adm-set-h4" ' + tAttr('Un-escape stored values', '저장값 이스케이프 되돌리기') + '>'
         + escapeHtml(t('Un-escape stored values', '저장값 이스케이프 되돌리기')) + '</h4>'
         + '<p class="adm-set-intro" ' + tAttr(introEn, introKo) + '>' + escapeHtml(t(introEn, introKo)) + '</p>'
         /* ★ 한 가지 한계를 **미리보기에서 밝힌다.** 되돌리기는 글자만 보고 하므로,
            원래 글에 `&amp;` 라는 **글자가 진짜** 들어 있었다면(HTML 을 설명하는 글 등)
            그것도 `&` 로 바뀐다. 아주 드물지만 일어날 수 있고, 미리보기가 모든 변경을
            보여 주니 승리님이 보고 멈출 수 있다. 숨기지 않고 적는다. */
         + '<p class="adm-set-intro" style="color:#b45309;" '
         +   tAttr('Limit: if a value really contained the text &amp;amp; (for example writing about HTML), it becomes & too. Check the preview rows before running.',
                   '한계: 원래 글에 &amp;amp; 라는 글자가 **진짜** 들어 있었다면 그것도 & 로 바뀝니다(HTML 을 설명하는 글 등). 실행 전에 미리보기 줄을 확인해 주십시오.') + '>'
         +   escapeHtml(t('Limit: if a value really contained the text &amp; (for example writing about HTML), it becomes & too. Check the preview rows before running.',
                          '한계: 원래 글에 &amp; 라는 글자가 진짜 들어 있었다면 그것도 & 로 바뀝니다(HTML 을 설명하는 글 등). 실행 전에 미리보기 줄을 확인해 주십시오.'))
         + '</p>'
         + '<div class="adm-set-actions">'
         +   '<button class="act-btn act-view" id="unescScanBtn">' + escapeHtml(t('Preview', '미리보기')) + '</button>'
         +   '<button class="act-btn act-approve" id="unescRunBtn" disabled>' + escapeHtml(t('Run (once)', '실행 (한 번만)')) + '</button>'
         + '</div>'
         + '<div id="unescResult" style="margin-top:14px;font-size:0.85rem;"></div>';
}

/* A-754: 손잡이 엮기. 패널이 다시 그려질 때마다 불린다 — 요소가 새로 생기므로
   매번 붙여야 한다(옛 요소에 붙인 리스너는 같이 사라진다). */
function unescBind() {
    var sb = document.getElementById('unescScanBtn');
    var rb = document.getElementById('unescRunBtn');
    if (sb) sb.addEventListener('click', unescPreview);
    if (rb) rb.addEventListener('click', unescRun);
}
