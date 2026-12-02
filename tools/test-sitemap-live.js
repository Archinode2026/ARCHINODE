/* 살아 있는 사이트맵 — netlify/edge-functions/sitemap-live.js 를 돌려 본다
   (A-813, 2026-12-02)

   ★ 왜 이 시험이 필요한가
     이 함수는 **크롤러만 읽는다.** 사람이 안 보므로 조용히 비어도, 조용히
     정적 227줄을 날려도 아무도 모른다. 게다가 노드는 배포를 못 하고, 지금
     라이브에는 **승인 브랜드가 0개**라서 성공 경로를 라이브에서 잴 수도 없다
     (실측 2026-12-02: 승인 브랜드 0 · 승인 제품 2건은 전부 옛 시험 데이터).
     그래서 가짜 `fetch` 로 **다섯 갈래를 전부 깨뜨려** 본다.

   ☆ 제일 중요한 두 가지
     ① Firestore 를 못 읽으면 정적 사이트맵이 **글자 하나 안 틀리고** 나간다.
     ② A-688 문가름 — 승인 브랜드의 제품만 올라간다. 감추는 쪽을 사이트맵에
        올리면 안 올리는 것보다 **나쁘다**. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.dirname(__dirname);
const EF = path.join(ROOT, 'netlify', 'edge-functions', 'sitemap-live.js');

let pass = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; return; }
  fails.push(name + (extra ? ' — ' + extra : ''));
}

const raw = fs.readFileSync(EF, 'utf8');
const src = raw.replace(/\bexport default\b/, 'const __default =')
               .replace(/\bexport const\b/g, 'const');

/* ── 샌드박스: Headers·Response 를 **쓸 만큼만** 흉내낸다 ─────────────────── */
/* 두 번 돌리면 모듈이 두 벌이 되므로, **한 샌드박스에서 둘 다** 꺼낸다. */
function load(fetchHandler) {
  const calls = [];
  function FakeHeaders(init) {
    this._m = new Map();
    if (init && init._m) for (const [k, v] of init._m) this._m.set(k, v);
  }
  FakeHeaders.prototype.set = function (k, v) { this._m.set(String(k).toLowerCase(), String(v)); };
  FakeHeaders.prototype.get = function (k) { const v = this._m.get(String(k).toLowerCase()); return v === undefined ? null : v; };
  FakeHeaders.prototype.delete = function (k) { this._m.delete(String(k).toLowerCase()); };
  function FakeResponse(body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || new FakeHeaders(); }
  const sandbox = {
    fetch: async (url, init) => {
      calls.push(String(url));
      const r = fetchHandler(String(url), init);
      if (r === null || r === undefined) return { ok: false, status: 503, json: async () => null };
      return { ok: true, status: 200, json: async () => r };
    },
    AbortController: function () { this.signal = {}; this.abort = () => {}; },
    setTimeout, clearTimeout, URL,
    Headers: FakeHeaders, Response: FakeResponse
  };
  const got = vm.runInNewContext(src + '\n({ T: __test, D: __default })', sandbox);
  return { T: got.T, D: got.D, calls, FakeHeaders };
}

/* ☆ A-818 — 여기 `NONE` 이라는 그물을 만들어 놓고 **아무 갈래에도 걸지
   않았다**(브론즈 75차 2-E). 쓰지 않는 그물은 「세었다」는 착각만 남기므로
   걷었다. 왕복 수를 세는 일은 `3-ㄴ` 의 `calls.length === 1` 이 맡는다. */
const base = load(() => null);
const T = base.T;

/* ── 1. 공개 값과 설정 ───────────────────────────────────────────────────── */
ok('1-1 config.path 가 /sitemap.xml 하나다', T.config && T.config.path === '/sitemap.xml',
   JSON.stringify(T.config));
ok('1-2 SITE 가 운영 도메인이다', T.SITE === 'https://archinodekr.com', T.SITE);
ok('1-3 상한이 사이트맵 규격(50000)보다 낮다', T.MAX_BRANDS < 50000 && T.MAX_PRODUCTS < 50000);
ok('1-4 FS 주소가 프로젝트를 가리킨다', T.FS.indexOf(T.PROJECT_ID) !== -1);

/* ── 2. 잔 부품 ──────────────────────────────────────────────────────────── */
ok('2-1 docId 가 마지막 조각을 뽑는다',
   T.docId('projects/p/databases/(default)/documents/brands/ABC') === 'ABC');
ok('2-2 lastmod 가 날짜만 남긴다',
   T.lastmod({ updateTime: '2026-11-10T04:05:06.123456Z' }) === '2026-11-10');
ok('2-3 lastmod 가 모양이 다르면 빈 글자다', T.lastmod({ updateTime: 'nope' }) === '');
ok('2-4 lastmod 가 updateTime 없으면 createTime 을 본다',
   T.lastmod({ createTime: '2026-01-02T00:00:00Z' }) === '2026-01-02');
ok('2-5 fieldStr 가 stringValue 만 받는다',
   T.fieldStr({ fields: { brandId: { stringValue: 'B1' } } }, 'brandId') === 'B1' &&
   T.fieldStr({ fields: { brandId: { integerValue: '3' } } }, 'brandId') === '' &&
   T.fieldStr({}, 'brandId') === '');
ok('2-6 xmlEsc 가 다섯 글자를 막는다',
   T.xmlEsc('a&b<c>d"e\'f') === 'a&amp;b&lt;c&gt;d&quot;e&apos;f', T.xmlEsc('a&b<c>d"e\'f'));
ok('2-7 urlBlock 이 lastmod 없으면 그 줄을 빼고 쓴다',
   T.urlBlock('https://x/y', '', 'weekly', '0.7').indexOf('lastmod') === -1 &&
   T.urlBlock('https://x/y', '2026-01-01', 'weekly', '0.7').indexOf('<lastmod>2026-01-01</lastmod>') !== -1);
ok('2-8 approvedQuery 가 status=approved 로 묶는다', (() => {
  const q = T.approvedQuery('brands', 10, ['__name__']);
  const f = q.structuredQuery.where.fieldFilter;
  return f.field.fieldPath === 'status' && f.op === 'EQUAL' &&
         f.value.stringValue === 'approved' && q.structuredQuery.limit === 10 &&
         q.structuredQuery.select.fields[0].fieldPath === '__name__';
})());
ok('2-9 approvedQuery 는 select 를 안 주면 넣지 않는다',
   T.approvedQuery('brands', 5).structuredQuery.select === undefined);

/* ── 3. 가짜 Firestore 로 liveUrls 를 깨뜨린다 ───────────────────────────── */
const DOC = (col, id, upd, fields) => ({ document: Object.assign(
  { name: 'projects/p/databases/(default)/documents/' + col + '/' + id, updateTime: upd },
  fields ? { fields } : {}) });
const S = (v) => ({ stringValue: v });

async function section3() {
  /* ㄱ. 브랜드를 못 읽으면 **null = 「모른다」** */
  {
    /* ☆ A-818 — 전에는 `u.indexOf('runQuery') !== -1 ? null : null` 이었다.
       조건의 **양쪽이 똑같아서** 아무것도 가르지 않았다(브론즈 75차 2-E).
       이제 주소가 정말 `:runQuery` 인지도 함께 센다. */
    const asked = [];
    const { T: t } = load((u) => { asked.push(u); return null; });
    const r = await t.liveUrls();
    ok('3-ㄱ 브랜드를 못 읽으면 null 을 준다 (「없다」가 아니라 「모른다」)', r === null,
       JSON.stringify(r));
    ok('3-ㄱ 물어본 주소가 :runQuery 다', asked.length === 1 &&
       asked[0].indexOf(':runQuery') !== -1, asked[0]);
    ok('3-ㄱ 공개 키를 붙여 묻는다', asked[0].indexOf('key=' + T.WEB_API_KEY) !== -1);
  }
  /* ㄴ. 승인 브랜드 0개 → 제품 질의를 **아예 하지 않는다** */
  {
    const { T: t, calls } = load(() => [{ readTime: '2026-12-02T00:00:00Z' }]);
    const r = await t.liveUrls();
    ok('3-ㄴ 승인 브랜드 0개면 빈 배열이다', r && r.blocks.length === 0 && r.brands === 0);
    ok('3-ㄴ 승인 브랜드 0개면 제품 질의를 하지 않는다 (왕복 한 번)', calls.length === 1,
       '질의 ' + calls.length + '번');
  }
  /* ㄷ. 브랜드 1개 + 제품 3개 — 문가름이 둘을 떨어뜨린다 */
  {
    let nth = 0;
    const { T: t } = load(() => {
      nth += 1;
      if (nth === 1) return [DOC('brands', 'B1', '2026-11-01T00:00:00Z')];
      return [
        DOC('products', 'P-good', '2026-11-10T00:00:00Z', { brandId: S('B1') }),
        DOC('products', 'P-suspended', '2026-11-11T00:00:00Z', { brandId: S('B-OTHER') }),
        DOC('products', 'P-nobrand', '2026-11-12T00:00:00Z', { brandId: S('') })
      ];
    });
    const r = await t.liveUrls();
    const all = r.blocks.join('');
    ok('3-ㄷ 브랜드 주소가 올라간다', all.indexOf('/brands/view.html?id=B1') !== -1);
    ok('3-ㄷ 승인 브랜드의 제품은 올라간다', all.indexOf('/products/view.html?id=P-good') !== -1);
    ok('★ 3-ㄷ 정지 브랜드의 제품은 올라가지 않는다 (A-688 문가름)',
       all.indexOf('P-suspended') === -1, all);
    ok('3-ㄷ brandId 가 빈 제품은 올라가지 않는다', all.indexOf('P-nobrand') === -1);
    ok('3-ㄷ 센 숫자가 맞는다', r.brands === 1 && r.products === 1, JSON.stringify(r));
    ok('3-ㄷ 제품 lastmod 가 문서 시각이다', all.indexOf('<lastmod>2026-11-10</lastmod>') !== -1);
  }
  /* ㄹ. 브랜드는 읽혔고 제품만 못 읽었다 → 브랜드만, products=null */
  {
    let nth = 0;
    const { T: t } = load(() => {
      nth += 1;
      return nth === 1 ? [DOC('brands', 'B1', '2026-11-01T00:00:00Z')] : null;
    });
    const r = await t.liveUrls();
    ok('3-ㄹ 제품만 못 읽으면 브랜드만 올리고 products=null 로 적는다',
       r && r.blocks.length === 1 && r.products === null, JSON.stringify(r));
  }
  /* ㅁ. 문서 id 에 XML 특수문자가 있어도 안전하다 */
  {
    let nth = 0;
    const { T: t } = load(() => {
      nth += 1;
      return nth === 1 ? [DOC('brands', 'a&b<c>', '2026-11-01T00:00:00Z')] : [];
    });
    const r = await t.liveUrls();
    const all = r.blocks.join('');
    ok('3-ㅁ id 의 특수문자가 주소에서 인코딩된다',
       all.indexOf('a&b<c>') === -1 && all.indexOf('a%26b%3Cc%3E') !== -1, all);
  }
}

/* ── 4. 손잡이(handler) — 정적 사이트맵을 어떻게 다루나 ─────────────────── */
const STATIC = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  '  <url>\n    <loc>https://archinodekr.com/index.html</loc>\n  </url>\n' +
  '</urlset>\n';

function fakeNext(body, FakeHeaders) {
  const h = new FakeHeaders();
  h.set('content-length', String(body.length));
  h.set('content-type', 'application/xml');
  return { status: 200, headers: h, text: async () => body };
}

async function section4() {
  /* ㄱ. 살아 있는 주소가 </urlset> **앞**에 들어간다 */
  {
    let nth = 0;
    const { D, FakeHeaders } = load(() => {
      nth += 1;
      return nth === 1 ? [DOC('brands', 'B1', '2026-11-01T00:00:00Z')]
                       : [DOC('products', 'P1', '2026-11-10T00:00:00Z', { brandId: S('B1') })];
    });
    const res = await D(null, { next: async () => fakeNext(STATIC, FakeHeaders) });
    const b = res.body;
    ok('4-ㄱ 원래 주소가 그대로 남는다', b.indexOf('/index.html') !== -1);
    ok('4-ㄱ 브랜드·제품 주소가 더해졌다',
       b.indexOf('?id=B1') !== -1 && b.indexOf('?id=P1') !== -1);
    ok('4-ㄱ 더한 것이 </urlset> 앞이다',
       b.indexOf('?id=P1') < b.lastIndexOf('</urlset>'));
    ok('4-ㄱ </urlset> 이 하나다', b.split('</urlset>').length - 1 === 1);
    ok('4-ㄱ content-length 를 지운다', res.headers.get('content-length') === null);
    ok('4-ㄱ 머리글에 몇 개 더했는지 적는다',
       /brands=1 products=1 added=2/.test(res.headers.get('x-archinode-sitemap') || ''),
       res.headers.get('x-archinode-sitemap'));
  }
  /* ★ ㄴ. Firestore 를 못 읽으면 **글자 하나 안 틀리고** 원본이 나간다 */
  {
    const { D, FakeHeaders } = load(() => null);
    const res = await D(null, { next: async () => fakeNext(STATIC, FakeHeaders) });
    ok('★ 4-ㄴ 못 읽으면 원본이 글자 그대로 나간다', res.body === STATIC,
       JSON.stringify(res.body.slice(0, 60)));
    ok('4-ㄴ 머리글이 모른다고 적는다',
       res.headers.get('x-archinode-sitemap') === 'live=unavailable');
  }
  /* ㄷ. </urlset> 이 없는 모양이면 손대지 않는다 */
  {
    let nth = 0;
    const { D, FakeHeaders } = load(() => {
      nth += 1;
      return nth === 1 ? [DOC('brands', 'B1', '2026-11-01T00:00:00Z')] : [];
    });
    const weird = '<html>사이트맵이 아니다</html>';
    const res = await D(null, { next: async () => fakeNext(weird, FakeHeaders) });
    ok('4-ㄷ 모양이 다르면 아무것도 바꾸지 않는다', res.body === weird);
  }
  /* ㄹ. 이미 정적 파일에 있는 주소는 두 번 넣지 않는다 */
  {
    let nth = 0;
    const { D, FakeHeaders } = load(() => {
      nth += 1;
      return nth === 1 ? [DOC('brands', 'DUP', '2026-11-01T00:00:00Z')] : [];
    });
    const withDup = STATIC.replace('</urlset>',
      '  <url>\n    <loc>https://archinodekr.com/brands/view.html?id=DUP</loc>\n  </url>\n</urlset>');
    const res = await D(null, { next: async () => fakeNext(withDup, FakeHeaders) });
    const n = res.body.split('?id=DUP').length - 1;
    ok('4-ㄹ 이미 있는 주소를 두 번 넣지 않는다', n === 1, '나온 횟수 ' + n);
  }
  /* ★★ ㅁ. A-818 — 여기 있던 시험은 **이름이 거짓이었다.** 「질의가 터져도
     원본이 나간다」고 적고 `indexOf('<urlset')` 만 봤는데, 끼워 넣은 본문에도
     `<urlset` 은 당연히 있다. 실제로 일어나는 일은 이렇다: `fetch` 안의 throw 는
     `getJson` 의 `try` 가 **먹어서** `null` 이 되고, 그래서 브랜드는 그대로
     들어간다 — **원본이 나가지 않는다.** 보증이라고 적힌 줄이 보증을 세지
     않았다(브론즈 75차 2-A 가 코드 경로를 손으로 따라가 찾았다).
     셋으로 가른다: 첫 질의가 터지면 원본 그대로 · 두 번째만 터지면 브랜드만 ·
     그리고 **한 번도 지나간 적 없던 손잡이의 `catch`**. */
  {
    const { D, FakeHeaders } = load(() => { throw new Error('첫 질의가 터졌다'); });
    const res = await D(null, { next: async () => fakeNext(STATIC, FakeHeaders) });
    ok('★ 4-ㅁ 첫 질의가 터지면 원본이 **글자 그대로** 나간다', res.body === STATIC,
       String(res.body).slice(0, 60));
    ok('4-ㅁ 그때 머리글은 모른다고 적는다',
       res.headers.get('x-archinode-sitemap') === 'live=unavailable');
  }
  {
    let nth = 0;
    const { D, FakeHeaders } = load(() => {
      nth += 1;
      if (nth === 1) return [DOC('brands', 'B1', '2026-11-01T00:00:00Z')];
      throw new Error('제품 질의가 터졌다');
    });
    const res = await D(null, { next: async () => fakeNext(STATIC, FakeHeaders) });
    ok('4-ㅂ 제품 질의만 터지면 브랜드는 들어간다', res.body.indexOf('?id=B1') !== -1);
    ok('4-ㅂ 머리글이 products=null 이라고 적는다',
       /products=null/.test(res.headers.get('x-archinode-sitemap') || ''),
       res.headers.get('x-archinode-sitemap'));
  }
  {
    /* ★ 손잡이의 `catch` — 이 그물을 지나간 시험이 **하나도 없었다**.
       글자를 받은 **뒤에** 터지게 만든다: `res.text()` 가 글자가 아닌 것을
       주면 `xml.lastIndexOf` 가 터지고, 그때 catch 가 원본을 내보내야 한다. */
    let nth = 0;
    const { D, FakeHeaders } = load(() => {
      nth += 1;
      return nth === 1 ? [DOC('brands', 'B1', '2026-11-01T00:00:00Z')] : [];
    });
    const weird = { notAString: true };
    const res = await D(null, {
      next: async () => ({ status: 200, headers: new FakeHeaders(),
                           text: async () => weird })
    });
    ok('★ 4-ㅅ 글자를 받은 뒤 터져도 손잡이가 던지지 않는다 (catch 가 받는다)',
       res && res.body === weird);
    ok('4-ㅅ 그때 머리글은 모른다고 적는다',
       res.headers.get('x-archinode-sitemap') === 'live=unavailable');
  }
  {
    /* 상한에 닿으면 머리글에 적는다 (브론즈 75차 2-D) */
    const many = [];
    for (let i = 0; i < T.MAX_BRANDS; i += 1) {
      many.push(DOC('brands', 'B' + i, '2026-11-01T00:00:00Z'));
    }
    let nth = 0;
    const { D, FakeHeaders } = load(() => {
      nth += 1;
      return nth === 1 ? many : [];
    });
    const res = await D(null, { next: async () => fakeNext(STATIC, FakeHeaders) });
    ok('4-ㅇ 상한에 닿으면 머리글에 truncated 를 적는다',
       /truncated=brands/.test(res.headers.get('x-archinode-sitemap') || ''),
       res.headers.get('x-archinode-sitemap'));
  }
  {
    /* 본문과 어긋나는 머리글을 지운다 (브론즈 75차 2-C) */
    let nth = 0;
    const { D, FakeHeaders } = load(() => {
      nth += 1;
      return nth === 1 ? [DOC('brands', 'B1', '2026-11-01T00:00:00Z')] : [];
    });
    const res = await D(null, {
      next: async () => {
        const h = new FakeHeaders();
        h.set('content-length', String(STATIC.length));
        h.set('etag', '"old-body-etag"');
        h.set('content-encoding', 'gzip');
        h.set('content-md5', 'abc==');
        return { status: 200, headers: h, text: async () => STATIC };
      }
    });
    ok('4-ㅈ 바뀐 본문에 옛 etag 를 붙여 보내지 않는다',
       res.headers.get('etag') === null, res.headers.get('etag'));
    ok('4-ㅈ content-encoding 을 지운다',
       res.headers.get('content-encoding') === null);
    ok('4-ㅈ content-md5 를 지운다', res.headers.get('content-md5') === null);
    ok('4-ㅈ 그래도 본문은 들어갔다', res.body.indexOf('?id=B1') !== -1);
  }
}

/* ── 5. 진짜 정적 사이트맵이 이 함수의 가정을 만족하나 ─────────────────── */
const realSitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
ok('5-1 진짜 사이트맵에 </urlset> 이 있다 (끼워 넣을 자리)',
   realSitemap.lastIndexOf('</urlset>') !== -1);
ok('5-2 진짜 사이트맵에 ?id= 주소가 아직 없다 (그래서 이 함수가 필요하다)',
   realSitemap.indexOf('?id=') === -1);
ok('5-3 robots.txt 가 이 사이트맵을 가리킨다',
   fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8').indexOf('/sitemap.xml') !== -1);

/* ── 끝 ──────────────────────────────────────────────────────────────────── */
function finish() {
  if (fails.length) {
    console.log('◀ 살아 있는 사이트맵 — 실패 ' + fails.length + '건 / 통과 ' + pass + '건');
    for (const f of fails) console.log('  ◀ ' + f);
    process.exit(1);
  }
  console.log('통과: ' + pass + '건 — 문가름·못 읽을 때 원본 보존·중복·끼울 자리까지');
}
section3().then(section4).then(finish).catch((e) => {
  fails.push('시험이 터졌다 — ' + (e && e.stack ? e.stack.split('\n')[0] : e));
  finish();
});
