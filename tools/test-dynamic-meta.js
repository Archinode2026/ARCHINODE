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

/* ── 1. 공개 값 세 사본이 같은가 ─────────────────────────────────────────── */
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

/* ── 끝 ──────────────────────────────────────────────────────────────────── */
if (fails.length) {
  console.log('◀ 동적 메타 주입 — 실패 ' + fails.length + '건 / 통과 ' + pass + '건');
  for (const f of fails) console.log('  ◀ ' + f);
  process.exit(1);
}
console.log('통과: ' + pass + '건 — 세 쪽의 앵커가 맞고, 패치가 제목·설명·canonical·사진을 바꾼다');
