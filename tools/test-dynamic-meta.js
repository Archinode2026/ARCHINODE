/* 동적 메타 서버 주입 — netlify/edge-functions/dynamic-meta.js 를 **진짜 쪽의
   HTML 에** 돌려 본다 (오픈 점검 L2-1, 2026-12-02)

   ★ 왜 이 시험이 필요한가
     그 엣지 함수는 **배포돼야 돌아간다.** 노드는 밀지도 배포하지도 못하므로
     (승리님이 민다), 「정규식이 실제 `<head>` 에 맞는가」를 확인할 길이 시험밖에
     없다. 그리고 앵커(`id="ogTitle"` 같은 것)는 **쪽을 손질하면 조용히 깨진다**
     — 함수는 아무것도 바꾸지 않고 지나가고, 미리보기는 다시 공용 그림으로
     돌아간다. 오류도 안 난다. 그게 이 시험이 막는 것이다.

   ☆ 이음새: 그 파일의 `export const __test`. Netlify 는 `default`·`config` 만
     쓰므로 배포에 영향이 없다. 여기서는 `export` 를 떼고 vm 으로 돌린다
     (`tools/test-save-watchdog.js` 와 같은 꼴 — 모듈 체계를 건드리지 않는다). */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.dirname(__dirname);
const EF = path.join(ROOT, 'netlify', 'edge-functions', 'dynamic-meta.js');

let pass = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; return; }
  fails.push(name + (extra ? ' — ' + extra : ''));
}

/* ── 이음새를 vm 으로 꺼낸다 ─────────────────────────────────────────────── */
const raw = fs.readFileSync(EF, 'utf8');
const src = raw.replace(/\bexport default\b/, 'const __default =')
               .replace(/\bexport const\b/g, 'const');
const T = vm.runInNewContext(src + '\n__test', {
  fetch: () => { throw new Error('시험은 네트워크를 쓰지 않는다'); },
  AbortController: function () { this.signal = null; this.abort = () => {}; },
  setTimeout, clearTimeout, URL, Headers: function () {}, Response: function () {}
});

/* ── 1. 공개 값 **네 사본**이 같은가 ──────────────────────────────────────
   ☆ A-813 에서 `sitemap-live.js` 가 네 번째 사본이 됐다. 사본을 늘린 쪽이
     **세는 쪽도 같이 늘려야** 한다 — 안 늘리면 새 사본만 조용히 갈라진다. */
const cfg = fs.readFileSync(path.join(ROOT, 'firebase-config.js'), 'utf8');
const toml = fs.readFileSync(path.join(ROOT, 'netlify.toml'), 'utf8');
const cfgKey = (cfg.match(/apiKey:\s*"([^"]+)"/) || [])[1];
const tomlKey = (toml.match(/SECRETS_SCAN_SMART_DETECTION_OMIT_VALUES\s*=\s*"([^"]+)"/) || [])[1];
ok('firebase-config.js 에서 키를 읽었다', !!cfgKey);
ok('netlify.toml 에서 예외 값을 읽었다', !!tomlKey);
ok('엣지 함수의 키가 firebase-config.js 와 같다', T.WEB_API_KEY === cfgKey,
   'edge=' + T.WEB_API_KEY + ' config=' + cfgKey);
ok('netlify.toml 의 예외 값이 같다', tomlKey === cfgKey,
   'toml=' + tomlKey + ' config=' + cfgKey);
const cfgProj = (cfg.match(/projectId:\s*"([^"]+)"/) || [])[1];
ok('엣지 함수의 projectId 가 같다', T.PROJECT_ID === cfgProj,
   'edge=' + T.PROJECT_ID + ' config=' + cfgProj);

/* 네 번째 사본 — 사이트맵 엣지 함수(A-813). 글로 읽는다(vm 으로 돌리지 않는다):
   여기서 할 일은 **값이 같은가**뿐이고, 돌리는 쪽은 그 파일의 제 시험이 한다. */
const smPath = path.join(ROOT, 'netlify', 'edge-functions', 'sitemap-live.js');
ok('sitemap-live.js 가 있다', fs.existsSync(smPath), smPath);
if (fs.existsSync(smPath)) {
  const sm = fs.readFileSync(smPath, 'utf8');
  const smKey = (sm.match(/WEB_API_KEY\s*=\s*'([^']+)'/) || [])[1];
  const smProj = (sm.match(/PROJECT_ID\s*=\s*'([^']+)'/) || [])[1];
  const smSite = (sm.match(/SITE\s*=\s*'([^']+)'/) || [])[1];
  ok('sitemap-live.js 의 키가 firebase-config.js 와 같다', smKey === cfgKey,
     'sitemap=' + smKey + ' config=' + cfgKey);
  ok('sitemap-live.js 의 projectId 가 같다', smProj === cfgProj,
     'sitemap=' + smProj + ' config=' + cfgProj);
  ok('sitemap-live.js 의 SITE 가 동적 메타와 같다', smSite === T.SITE,
     'sitemap=' + smSite + ' meta=' + T.SITE);
}

/* ── 2. config.path 와 SPECS 가 어긋나지 않는가 ──────────────────────────── */
const cfgPaths = (vm.runInNewContext(src + '\nconfig.path', {
  fetch: () => {}, AbortController: function () {}, setTimeout, clearTimeout,
  URL, Headers: function () {}, Response: function () {}
}) || []).slice().sort();
const specPaths = Object.keys(T.SPECS).slice().sort();
ok('config.path 와 SPECS 의 쪽 목록이 같다',
   JSON.stringify(cfgPaths) === JSON.stringify(specPaths),
   JSON.stringify(cfgPaths) + ' vs ' + JSON.stringify(specPaths));
ok('쪽이 셋이다', specPaths.length === 3, String(specPaths.length));

/* ── 3. esc · clean ──────────────────────────────────────────────────────── */
ok('esc 가 따옴표를 막는다', T.esc('a"b') === 'a&quot;b', T.esc('a"b'));
ok('esc 가 꺾쇠를 막는다', T.esc('<x>') === '&lt;x&gt;', T.esc('<x>'));
ok('esc 가 앰퍼샌드를 먼저 막는다', T.esc('&lt') === '&amp;lt', T.esc('&lt'));
ok('clean 이 태그를 걷는다', T.clean('<p>가<b>나</b></p>').indexOf('<') === -1,
   T.clean('<p>가<b>나</b></p>'));
ok('clean 이 공백을 모은다', T.clean('가   \n 나') === '가 나', T.clean('가   \n 나'));
ok('clean 이 160자에서 끊는다', T.clean('가'.repeat(400)).length === 160,
   String(T.clean('가'.repeat(400)).length));

/* ── 4. 진짜 쪽의 HTML 에 돌려 본다 ─────────────────────────────────────── */
const CASES = [
  { p: '/products/view.html', file: 'products/view.html',
    placeholder: 'Product | ARCHINODE',
    fields: { name: { stringValue: 'Kristall Pool Table' },
              brandName: { stringValue: 'TECKELL' },
              description: { stringValue: '<p>Hand-made glass billiard table.</p>' },
              imageUrl: { stringValue: 'https://example.com/a.jpg' } },
    want: 'Kristall Pool Table | TECKELL | ARCHINODE' },
  { p: '/brands/view.html', file: 'brands/view.html',
    placeholder: 'Brand | ARCHINODE',
    fields: { brandName: { stringValue: 'TECKELL' },
              tagline: { stringValue: 'Handcrafted luxury game tables' },
              logoUrl: { stringValue: 'https://example.com/logo.png' } },
    want: 'TECKELL | ARCHINODE' },
  { p: '/magazine/view.html', file: 'magazine/view.html',
    placeholder: 'Magazine | ARCHINODE',
    fields: { title: { stringValue: 'Salone 2026' },
              koTitle: { stringValue: '살로네 2026' },
              koExcerpt: { stringValue: '밀라노 현장 리포트' },
              coverImage: { stringValue: 'https://example.com/c.jpg' } },
    want: '살로네 2026 | ARCHINODE Magazine' }
];

for (const c of CASES) {
  const html = fs.readFileSync(path.join(ROOT, c.file), 'utf8');

  /* 앵커가 그 쪽에 **있는가** — 이것이 이 시험의 핵심이다 */
  for (const id of ['pageTitle', 'ogTitle', 'ogDesc', 'metaDesc']) {
    ok(c.file + ' 에 id="' + id + '" 앵커가 있다',
       new RegExp('\\bid="' + id + '"').test(html));
  }
  ok(c.file + ' 에 canonical 앵커가 있다',
     /<link rel="canonical" href="[^"]*"/.test(html));
  ok(c.file + ' 에 og:image 앵커가 있다',
     /<meta property="og:image" content="[^"]*"/.test(html));

  const spec = T.SPECS[c.p];
  ok(c.p + ' 에 SPECS 가 있다', !!spec);
  if (!spec) continue;

  const m = spec.meta(c.fields);
  m.desc = T.clean(m.desc);
  const canonical = T.SITE + c.p + '?id=abc123';
  const out = T.inject(html, m, canonical);

  ok(c.file + ' 제목이 바뀐다',
     out.indexOf('<title id="pageTitle">' + c.want + '</title>') !== -1);
  ok(c.file + ' 에 자리글 제목이 남지 않는다',
     out.indexOf('<title id="pageTitle">' + c.placeholder + '</title>') === -1);
  ok(c.file + ' og:title 이 바뀐다',
     new RegExp('<meta[^>]*id="ogTitle"[^>]*content="' +
                c.want.replace(/[|]/g, '\\|') + '"').test(out));
  ok(c.file + ' og:description 이 바뀐다',
     new RegExp('<meta[^>]*id="ogDesc"[^>]*content="' + m.desc + '"').test(out));
  ok(c.file + ' meta description 이 바뀐다',
     new RegExp('<meta[^>]*id="metaDesc"[^>]*content="' + m.desc + '"').test(out));
  ok(c.file + ' 설명에 태그가 남지 않는다', m.desc.indexOf('<') === -1, m.desc);
  ok(c.file + ' canonical 이 지금 주소가 된다',
     out.indexOf('<link rel="canonical" href="' + canonical + '"') !== -1);
  ok(c.file + ' canonical 이 맨 주소로 남지 않는다',
     out.indexOf('<link rel="canonical" href="' + T.SITE + c.p + '"') === -1);
  ok(c.file + ' hreflang ko 도 따라간다',
     out.indexOf('hreflang="ko" href="' + canonical + '"') !== -1 ||
     !/hreflang="ko"/.test(html));
  ok(c.file + ' og:image 가 그 문서의 사진이 된다',
     out.indexOf('<meta property="og:image" content="' +
                 m.image + '"') !== -1, m.image);
  ok(c.file + ' 사진을 바꿀 때 크기 선언을 지운다',
     out.indexOf('og:image:width') === -1);
}

/* ── 5. 깨뜨려 본다 — 앵커가 사라지면 아무것도 바꾸지 않는가 ─────────────── */
const broken = fs.readFileSync(path.join(ROOT, 'products/view.html'), 'utf8')
                 .replace(/\sid="ogTitle"/, '');
const bm = T.SPECS['/products/view.html'].meta(CASES[0].fields);
bm.desc = T.clean(bm.desc);
const bout = T.inject(broken, bm, T.SITE + '/products/view.html?id=x');
ok('앵커가 없으면 그 태그는 그대로 남는다(터지지 않는다)',
   bout.indexOf('content="Product details on ARCHINODE') !== -1 ||
   bout.indexOf('og:title') !== -1);
ok('앵커 하나가 없어도 제목은 여전히 바뀐다',
   bout.indexOf('<title id="pageTitle">' + CASES[0].want + '</title>') !== -1);

/* ── 6. 못된 값이 속성을 깨뜨리지 않는가 ─────────────────────────────────── */
const nasty = T.SPECS['/brands/view.html'].meta({
  brandName: { stringValue: 'A" onload="alert(1)' },
  tagline: { stringValue: '<script>x</script>' }
});
nasty.desc = T.clean(nasty.desc);
const nout = T.inject(fs.readFileSync(path.join(ROOT, 'brands/view.html'), 'utf8'),
                      nasty, T.SITE + '/brands/view.html?id=x');
/* ★ 이 줄은 처음에 `nout.indexOf('onload="alert(1)"') === -1` 였는데,
   **esc 를 무력화해도 통과했다** — 심어진 글이 `onload="alert(1) | ARCHINODE"`
   라서 찾던 글자(`alert(1)"`)와 한 글자도 안 맞았다. 깨뜨려 보고서야 알았다
   (A-780 — 울어도, 통과해도 그 까닭을 본다).
   ☆ 제대로 묻는 법: 못된 따옴표가 속성을 **닫아 버리면** content 값이 거기서
     잘린다. 그래서 「content 값이 제목 **전체**와 같은가」를 묻는다. */
const ogTag = (nout.match(/<meta[^>]*\bid="ogTitle"[^>]*>/) || [''])[0];
const ogVal = (ogTag.match(/content="([^"]*)"/) || [, ''])[1];
ok('못된 이름이 속성을 닫지 못한다 (content 가 안 잘린다)',
   ogVal === T.esc(nasty.title), 'val=' + ogVal);
ok('못된 이름이 escape 된다', nout.indexOf('A&quot; onload=&quot;alert(1)') !== -1);
ok('설명의 script 태그가 걷힌다', nout.indexOf('<script>x</script>') === -1 ||
   /<script>x<\/script>/.test(fs.readFileSync(path.join(ROOT, 'brands/view.html'), 'utf8')));

async function section7() {
/* ── 7. 새 동작: 문가름 · 사진 빌리기 — 가짜 fetch 로 직접 잰다 ──────────────
   ★ 왜 가짜 fetch 인가: 문가름(A-688)과 사진 빌리기는 **Firestore 왕복이 있어야**
     돌아간다. 시험은 네트워크를 쓰지 않으므로, vm 바깥에서 `fetch` 를 끼워
     정해진 답을 돌려준다. 그러면 「브랜드를 못 읽으면 아무것도 안 바꾼다」를
     실제로 확인할 수 있다. */
function withFetch(handler) {
  const calls = [];
  const sandbox = {
    fetch: async (url, init) => {
      calls.push(String(url));
      const r = handler(String(url), init);
      if (!r) return { ok: false, status: 404, json: async () => null };
      return { ok: true, status: 200, json: async () => r };
    },
    AbortController: function () { this.signal = {}; this.abort = () => {}; },
    setTimeout, clearTimeout, URL,
    Headers: function () {}, Response: function () {}
  };
  return { T: vm.runInNewContext(src + '\n__test', sandbox), calls };
}
const S = (v) => ({ stringValue: v });
const PRODUCT_DOC = { fields: { name: S('Kristall'), brandName: S('TECKELL'),
  description: S('x'), imageUrl: S(''),
  images: { arrayValue: { values: [S(''), S('https://img/one.jpg')] } },
  brandId: S('BRAND1') } };

/* ㄱ) 브랜드가 승인돼 있으면 메타가 나온다 */
{
  const { T: T2, calls } = withFetch((u) => {
    if (u.indexOf('/documents/products/P1') !== -1) return PRODUCT_DOC;
    if (u.indexOf('/documents/brands/BRAND1') !== -1) return { fields: { brandName: S('TECKELL') } };
    return null;
  });
  const m = await (T2.buildMeta(T2.SPECS['/products/view.html'], 'P1'));
  ok('승인된 브랜드의 제품은 메타가 나온다', !!m && m.title.indexOf('Kristall') === 0,
     JSON.stringify(m));
  ok('빈 imageUrl 을 지나 images[0] 을 쓴다',
     !!m && m.image === 'https://img/one.jpg', m && m.image);
  ok('브랜드 문가름을 실제로 물어봤다',
     calls.some((u) => u.indexOf('/documents/brands/BRAND1') !== -1));
}
/* ㄴ) 브랜드를 못 읽으면 **아무것도 바꾸지 않는다** (A-688 의 문가름) */
{
  const { T: T2 } = withFetch((u) => {
    if (u.indexOf('/documents/products/P1') !== -1) return PRODUCT_DOC;
    return null;                       // 브랜드 읽기 실패 = 내려간 브랜드
  });
  const m = await (T2.buildMeta(T2.SPECS['/products/view.html'], 'P1'));
  ok('내려간 브랜드의 제품은 메타를 안 만든다 (null)', m === null, JSON.stringify(m));
}
/* ㄷ) brandId 가 없는 제품도 통과시키지 않는다 */
{
  const { T: T2 } = withFetch((u) => {
    if (u.indexOf('/documents/products/P2') !== -1) {
      return { fields: { name: S('X'), brandName: S('Y'), description: S('z') } };
    }
    return null;
  });
  ok('brandId 없는 제품은 메타를 안 만든다',
     await (T2.buildMeta(T2.SPECS['/products/view.html'], 'P2')) === null);
}
/* ㄹ) 브랜드 쪽은 로고가 없으면 제품 사진을 빌린다 */
{
  const { T: T2, calls } = withFetch((u) => {
    if (u.indexOf('/documents/brands/B9') !== -1) {
      return { fields: { brandName: S('TECKELL'), tagline: S('t') } };   // 로고 필드 없음
    }
    if (u.indexOf(':runQuery') !== -1) {
      return [{ document: { fields: { imageUrl: S('https://img/borrowed.jpg') } } }];
    }
    return null;
  });
  const m = await (T2.buildMeta(T2.SPECS['/brands/view.html'], 'B9'));
  ok('브랜드 쪽이 제품 사진을 빌린다',
     !!m && m.image === 'https://img/borrowed.jpg', m && m.image);
  ok('빌리려고 runQuery 를 썼다', calls.some((u) => u.indexOf(':runQuery') !== -1));
}
/* ㅁ) 제품이 없는 브랜드는 공용 그림이 남는다 (터지지 않는다) */
{
  const { T: T2 } = withFetch((u) => {
    if (u.indexOf('/documents/brands/B0') !== -1) return { fields: { brandName: S('새 브랜드') } };
    if (u.indexOf(':runQuery') !== -1) return [];
    return null;
  });
  const m = await (T2.buildMeta(T2.SPECS['/brands/view.html'], 'B0'));
  ok('제품 없는 브랜드도 메타는 나온다', !!m && m.title === '새 브랜드 | ARCHINODE');
  ok('사진은 비어 있다 (공용 그림이 남는다)', !!m && !m.image, m && m.image);
}
/* ㅂ) 쪽마다 문가름 설정이 쪽의 실제 동작과 같은가 */
ok('제품 쪽에 문가름이 걸려 있다', T.SPECS['/products/view.html'].gate === true);
ok('브랜드 쪽은 사진을 빌린다', T.SPECS['/brands/view.html'].imageFromProducts === true);
ok('매거진 쪽은 문가름이 없다 (쪽도 거르지 않는다)',
   !T.SPECS['/magazine/view.html'].gate);
ok('strOrFirst 가 빈 글자를 지나 배열 첫 값을 쓴다',
   T.strOrFirst({ a: S(''), b: { arrayValue: { values: [S(''), S('ok')] } } },
                ['a', 'b']) === 'ok');
ok('strOrFirst 는 없는 이름에 터지지 않는다', T.strOrFirst({}, ['x', 'y']) === '');
ok('왕복 상한이 1.5초 아래다 (두 번 왕복할 수 있으므로)', T.FETCH_MS <= 1200,
   String(T.FETCH_MS));
}

/* ── 끝 ──────────────────────────────────────────────────────────────────── */
function finish() {
  if (fails.length) {
    console.log('◀ 동적 메타 주입 — 실패 ' + fails.length + '건 / 통과 ' + pass + '건');
    for (const f of fails) console.log('  ◀ ' + f);
    process.exit(1);
  }
  console.log('통과: ' + pass + '건 — 앵커·치환·문가름·사진 빌리기 · 손잡이의 표시와 ETag');
}

/* ── 8. 손잡이(default)를 **진짜로 돌린다** — 표시와 ETag ────────────────────
   ★ 왜 8절이 필요한가(A-828): 1~7절은 `__test` 이음새만 돌려서 **손잡이를 한 번도
     돌리지 않았다.** 그런데 응답 헤더를 정하는 곳은 손잡이뿐이다. 그 결과:
     ㄱ) 밖에서 이 함수가 도는지 알 길이 없었고(표시가 없었다)
     ㄴ) 본문을 고치고도 원본 **ETag 를 그대로 내보내는 결함**이 아무 눈에도 안
        걸렸다 — 사이트맵에서 A-818 로 고친 바로 그 결함인데 **처방이 이쪽에는
        오지 않았다**(A-730 과 같은 모양).
   ☆ 그래서 `Headers`·`Response` 를 흉내 내어 손잡이를 실제로 부른다. 1~7절의
     모래상자는 이 둘을 빈 함수로 두므로 **손잡이를 부르면 터진다** — 즉 「시험이
     있었다」가 아니라 「시험이 그 자리를 안 봤다」였다. */
async function section8() {
  function FakeHeaders(init) {
    this.m = new Map();
    if (init && init.m) init.m.forEach((v, k) => { this.m.set(k, v); });
  }
  FakeHeaders.prototype.get = function (k) {
    const v = this.m.get(String(k).toLowerCase());
    return v === undefined ? null : v;
  };
  FakeHeaders.prototype.set = function (k, v) {
    this.m.set(String(k).toLowerCase(), String(v));
  };
  FakeHeaders.prototype.delete = function (k) { this.m.delete(String(k).toLowerCase()); };

  function FakeResponse(body, init) {
    this.body = body;
    this.status = (init && init.status) || 200;
    this.statusText = (init && init.statusText) || '';
    this.headers = (init && init.headers) || new FakeHeaders();
  }
  FakeResponse.prototype.text = async function () { return this.body; };

  /* 진짜 쪽의 머리를 쓴다 — 앵커가 바뀌면 여기서도 운다 */
  const realHead = fs.readFileSync(path.join(ROOT, 'products', 'view.html'), 'utf8');

  function build(fetchHandler) {
    const sandbox = {
      fetch: async (url) => {
        const r = fetchHandler(String(url));
        if (r === 'throw') throw new Error('그물이 끊겼다');
        if (!r) return { ok: false, status: 404, json: async () => null };
        return { ok: true, status: 200, json: async () => r };
      },
      AbortController: function () { this.signal = {}; this.abort = () => {}; },
      setTimeout, clearTimeout, URL,
      Headers: FakeHeaders, Response: FakeResponse
    };
    return vm.runInNewContext(src + '\n({ __test: __test, __default: __default })', sandbox);
  }

  async function run(fetchHandler, opts) {
    const o = opts || {};
    const mod = build(fetchHandler);
    const h = new FakeHeaders();
    h.set('content-type', o.ct || 'text/html; charset=utf-8');
    h.set('etag', 'W/"original-stamp"');
    h.set('content-length', '12345');
    h.set('content-md5', 'abc==');
    const body = o.body !== undefined ? o.body : realHead;
    const res = new FakeResponse(body, { status: 200, statusText: 'OK', headers: h });
    const out = await mod.__default(
      { url: 'https://archinodekr.com' + (o.path || '/products/view.html?id=P1') },
      { next: async () => res });
    return { out, before: body };
  }

  const S = (v) => ({ stringValue: v });
  const PROD = { fields: { name: S('Kristall'), brandName: S('TECKELL'),
    description: S('멋진 탁자'), imageUrl: S('https://img/a.jpg'),
    brandId: S('BRAND1') } };
  const okBrand = (u) => {
    if (u.indexOf('/documents/products/P1') !== -1) return PROD;
    if (u.indexOf('/documents/brands/BRAND1') !== -1) return { fields: { brandName: S('TECKELL') } };
    return null;
  };

  /* ㄱ) 승인된 브랜드 → 심고, 표시는 patched, **ETag 를 지운다** */
  {
    const { out, before } = await run(okBrand);
    ok('8ㄱ 표시가 patched 다', out.headers.get('x-archinode-meta') === 'patched',
       String(out.headers.get('x-archinode-meta')));
    ok('★ 8ㄱ 본문을 고쳤으면 ETag 를 지운다', out.headers.get('etag') === null,
       String(out.headers.get('etag')));
    ok('8ㄱ content-md5 도 지운다', out.headers.get('content-md5') === null);
    ok('8ㄱ content-length 를 지운다', out.headers.get('content-length') === null);
    ok('8ㄱ 본문이 실제로 바뀌었다', out.body !== before);
    ok('8ㄱ 제품 이름이 들어갔다', out.body.indexOf('Kristall') !== -1);
  }

  /* ㄴ) A-688 문에 막힘 → 안 고치고, 까닭을 적고, **ETag 는 남긴다** */
  {
    const { out, before } = await run((u) =>
      u.indexOf('/documents/products/P1') !== -1 ? PROD : null);
    ok('8ㄴ 표시가 nopatch gated 다',
       out.headers.get('x-archinode-meta') === 'nopatch gated',
       String(out.headers.get('x-archinode-meta')));
    ok('★ 8ㄴ 안 고쳤으면 ETag 를 남긴다 (캐시를 살린다)',
       out.headers.get('etag') === 'W/"original-stamp"',
       String(out.headers.get('etag')));
    ok('8ㄴ 본문이 글자 하나까지 같다', out.body === before);
  }

  /* ㄷ) 문서가 없음 */
  {
    const { out } = await run(() => null);
    ok('8ㄷ 표시가 nopatch no-doc 다',
       out.headers.get('x-archinode-meta') === 'nopatch no-doc',
       String(out.headers.get('x-archinode-meta')));
    ok('8ㄷ ETag 를 남긴다', out.headers.get('etag') === 'W/"original-stamp"');
  }

  /* ㄹ) 앵커가 없는 HTML → 심을 것은 있는데 꽂을 자리가 없다.
     ★ 이것이 「m 이 있으면 심었다」로 판정하면 **거짓으로 patched 가 되는** 자리다. */
  {
    const { out, before } = await run(okBrand,
      { body: '<!doctype html><html><head><title>x</title></head><body>y</body></html>' });
    ok('★ 8ㄹ 앵커를 못 찾으면 patched 라 하지 않는다',
       out.headers.get('x-archinode-meta') === 'nopatch anchors',
       String(out.headers.get('x-archinode-meta')));
    ok('8ㄹ 본문이 그대로다', out.body === before);
    ok('8ㄹ ETag 를 남긴다', out.headers.get('etag') === 'W/"original-stamp"');
  }

  /* ㅁ) Firestore 가 터짐 */
  {
    const { out, before } = await run(() => 'throw');
    const mk = String(out.headers.get('x-archinode-meta'));
    ok('8ㅁ 터지면 까닭을 적는다', mk === 'nopatch error' || mk === 'nopatch no-doc', mk);
    ok('8ㅁ 터져도 쪽은 그대로 나간다', out.body === before);
    ok('8ㅁ 터져도 ETag 를 남긴다', out.headers.get('etag') === 'W/"original-stamp"');
  }

  /* ㅂ) id 가 없으면 원본 응답을 **그대로** 돌려준다 (표시도 안 붙는다) */
  {
    const { out } = await run(okBrand, { path: '/products/view.html' });
    ok('8ㅂ id 가 없으면 원본 응답 그대로다', out.headers.get('x-archinode-meta') === null,
       String(out.headers.get('x-archinode-meta')));
    ok('8ㅂ content-length 도 손대지 않는다', out.headers.get('content-length') === '12345');
  }

  /* ㅅ) HTML 이 아니면 손대지 않는다 */
  {
    const { out } = await run(okBrand, { ct: 'application/json', body: '{}' });
    ok('8ㅅ HTML 이 아니면 원본 그대로다', out.headers.get('x-archinode-meta') === null);
  }

  /* ㅇ) 깨뜨리기 — ETag 를 **지우지 않는 쪽으로** 되돌리면 ㄱ이 울어야 한다 */
  {
    /* 지우는 줄을 **아무 일도 안 하는 줄**로 바꾼다. 주석으로 바꾸면 그 문자열에
       주석 기호가 들어가 `check-comment-blinders.py`(A-775)가 운다 — 면제 대신
       기호를 안 쓰는 쪽을 고른다(A-822). */
    const broken = src.replace("    headers.delete('etag');", '    void 0;');
    ok('8ㅇ 깨뜨리기 — etag 지우는 줄을 찾았다', broken !== src);
    const sandbox = {
      fetch: async (u) => {
        const r = okBrand(String(u));
        if (!r) return { ok: false, status: 404, json: async () => null };
        return { ok: true, status: 200, json: async () => r };
      },
      AbortController: function () { this.signal = {}; this.abort = () => {}; },
      setTimeout, clearTimeout, URL, Headers: FakeHeaders, Response: FakeResponse
    };
    const mod = vm.runInNewContext(broken + '\n({ __default: __default })', sandbox);
    const h = new FakeHeaders();
    h.set('content-type', 'text/html');
    h.set('etag', 'W/"original-stamp"');
    const res = new FakeResponse(realHead, { status: 200, headers: h });
    const out = await mod.__default({ url: 'https://archinodekr.com/products/view.html?id=P1' },
                                    { next: async () => res });
    ok('★ 8ㅇ 깨뜨린 쪽에서는 ETag 가 남는다 — 8ㄱ 이 진짜로 그것을 본다',
       out.headers.get('etag') === 'W/"original-stamp"',
       String(out.headers.get('etag')));
  }
}

section7().then(section8).then(finish).catch((e) => {
  fails.push('7·8절이 터졌다 — ' + (e && e.message) + '\n' + (e && e.stack));
  finish();
});
