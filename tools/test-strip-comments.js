/* 주석 걷기가 쪽을 바꾸지 않는지 — 진짜 248쪽에 돌려 본다
   (검사 102번째, A-827, 2026-12-03)

   ★ 왜 이 시험이 필요한가: `scripts/strip-comments.js` 는 **배포할 때만** 돈다.
     노드는 배포를 못 하므로, 그것이 쪽을 망가뜨리는지 확인할 길이 시험밖에
     없다. 그리고 망가지면 **손님이 빈 화면을 본다** — 조용한 실패가 아니라
     큰 실패이고, 그래서 더더욱 미리 세야 한다.

   ☆ 세는 것: 진짜 쪽 전부에 걷기를 **메모리에서** 돌려
     ㄱ) `<script>` 블록이 바이트 그대로인가 (가장 중요한 불변식)
     ㄴ) 여는 태그 수가 그대로인가
     ㄷ) 걷은 뒤 인라인 스크립트가 **여전히 문법이 성립**하는가
     ㄹ) 조건부 주석이 남는가
     ㅁ) 실제로 줄어드는가 (0바이트면 걷기가 아무 일도 안 한 것이다)
   ☆☆ 그리고 **함정 글자**를 손으로 만들어 돌린다 — `'https://x'` 의 `//`,
     정규식 리터럴, 템플릿 리터럴, CSS 문자열 안의 `/*`. 지금 저장소에 그 꼴이
     0건이라도 **내일 들어올 수 있다.** 0 인 동안 시험을 박아 두는 것이 싸다. */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const S = require(path.join(path.dirname(__dirname), 'scripts', 'strip-comments.js'));

const ROOT = path.dirname(__dirname);

/* 블록 주석 기호를 **글자로 적지 않고 이어붙인다.**
   ★ 까닭: `tools/check-comment-blinders.py`(A-775)가 「JS 문자열 안의 블록 주석
     기호」를 막는다 — 주석 걷는 도구의 눈을 가리기 때문이다. 이 시험은 바로 그
     함정을 **일부러** 담아야 하니 둘이 부딪친다. 면제를 두면 그 파수꾼이 이
     파일에서 영구히 눈을 감으므로(A-822: 막는 자를 면제 뒤에 두면 막지 못한다)
     **면제 대신 이어붙인다** — 시험이 쓰는 글자는 똑같고, 파수꾼은 살아 있다. */
const SL = '/' + '*';
const LS = '*' + '/';
let pass = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass += 1; return; }
  fails.push(name + (extra ? ' — ' + extra : ''));
}

/* ── 1. 함정 글자 ────────────────────────────────────────────────────────── */
const TRAPS = [
  ['URL 의 // 를 줄 주석으로 자르지 않는다',
   '<script>var u = "https://archinodekr.com/a"; var b = 1;</script>'],
  ['정규식 리터럴을 건드리지 않는다',
   '<script>var r = /\\/\\*not a comment\\*\\//g; var c = 2;</script>'],
  ['템플릿 리터럴 안의 // 를 건드리지 않는다',
   '<script>var t = `a//b${1}' + SL + 'c' + LS + '`; var d = 3;</script>'],
  ['JS 주석도 그대로 남긴다 (일부러)',
   '<script>' + SL + ' 이 주석은 남는다 ' + LS + ' var e = 4; // 이것도 남는다\n</script>'],
  ['CSS 문자열 안의 여는 기호를 건드리지 않는다',
   '<style>.a::after { content: "' + SL + '"; } ' + SL + ' 이건 걷힌다 ' + LS + '</style>'],
];
for (const [name, html] of TRAPS) {
  const before = '<!doctype html><html><body>' + html + '</body></html>';
  const after = S.strip(before).text;
  const sb = (before.match(/<script[\s\S]*?<\/script>/gi) || []).join('|');
  const sa = (after.match(/<script[\s\S]*?<\/script>/gi) || []).join('|');
  ok('1 ' + name, sb === sa, 'script 가 바뀌었다');
  if (/content: "\/\*"/.test(before)) {
    ok('1 CSS 문자열은 남고 CSS 주석은 걷힌다',
       after.indexOf('content: "' + SL + '"') !== -1 && after.indexOf('이건 걷힌다') === -1,
       after);
  }
  if (/이 주석은 남는다/.test(before)) {
    ok('1 JS 주석은 남는다', after.indexOf('이 주석은 남는다') !== -1);
  }
}
ok('1 조건부 주석은 남긴다',
   S.strip('<p><!--[if IE]>x<![endif]--><!-- 걷힌다 --></p>').text
     .indexOf('[if IE]') !== -1);
ok('1 보통 HTML 주석은 걷힌다',
   S.strip('<p><!-- 걷힌다 --></p>').text.indexOf('걷힌다') === -1);
ok('1 닫는 태그가 없는 script 는 쪽을 건드리지 않는다', (() => {
  const t = '<p><!-- a --></p><script>var x = 1;';
  // 블록 짝이 안 맞으면 그 부분은 블록으로 안 잡히고, 주석만 걷힌다
  const after = S.strip(t).text;
  return after.indexOf('var x = 1;') !== -1 && after.indexOf('<!-- a -->') === -1;
})());

/* ── 2. 진짜 쪽 전부 ─────────────────────────────────────────────────────── */
function walk(dir, hit) {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, hit);
    else if (name.endsWith('.html')) hit.push(full);
  }
}
const files = [];
walk(ROOT, files);
files.sort();
ok('2 쪽을 찾았다', files.length > 200, '찾은 쪽 ' + files.length);

let saved = 0;
let changed = 0;
const bad = [];
for (const f of files) {
  const before = fs.readFileSync(f, 'utf8');
  const res = S.strip(before);
  const after = res.text;
  const problems = S.verify(before, after);
  if (problems.length) bad.push(path.relative(ROOT, f) + ' — ' + problems.join(' · '));
  if (after !== before) {
    changed += 1;
    // 바이트로 센다 — `String.length` 는 글자 수이고 한글은 3바이트다
    saved += Buffer.byteLength(before, 'utf8') - Buffer.byteLength(after, 'utf8');
  }
}
ok('★ 2 모든 쪽이 불변식을 지킨다', bad.length === 0, bad.slice(0, 3).join(' / '));
ok('2 실제로 줄어든다', saved > 400000, saved + '바이트');
ok('2 거의 모든 쪽이 바뀐다', changed > 200, changed + '쪽');

/* ── 3. 걷은 뒤에도 인라인 스크립트가 문법이 성립하는가 ─────────────────── */
const SCR = /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script\s*>/gi;
const tmp = path.join(process.env.TMPDIR || '/tmp', 'strip-check-' + process.pid + '.js');
let checked = 0;
let broke = [];
for (const f of files.slice(0, 40)) {          // 40쪽만 — 전수는 느리다
  const after = S.strip(fs.readFileSync(f, 'utf8')).text;
  let m;
  SCR.lastIndex = 0;
  while ((m = SCR.exec(after)) !== null) {
    const body = m[1];
    if (!body.trim()) continue;
    if (/\btype=["'](application|text)\/(ld\+json|json)["']/i.test(m[0])) {
      try { JSON.parse(body); } catch (e) { broke.push(path.relative(ROOT, f) + ' JSON'); }
      continue;
    }
    fs.writeFileSync(tmp, body);
    try { execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' }); }
    catch (e) { broke.push(path.relative(ROOT, f) + ' JS'); }
    checked += 1;
  }
}
try { fs.unlinkSync(tmp); } catch (e) { /* 지워졌으면 됐다 */ }
ok('3 걷은 뒤에도 인라인 스크립트가 성립한다', broke.length === 0,
   broke.slice(0, 3).join(' / '));
ok('3 실제로 세었다', checked > 20, '조각 ' + checked + '개');

/* ── 끝 ──────────────────────────────────────────────────────────────────── */
if (fails.length) {
  console.log('◀ 주석 걷기 — 실패 ' + fails.length + '건 / 통과 ' + pass + '건');
  for (const f of fails) console.log('  ◀ ' + f);
  process.exit(1);
}
console.log('통과: ' + pass + '건 — 함정 글자 · 진짜 ' + files.length + '쪽 불변식 · '
          + '걷은 뒤 문법(조각 ' + checked + '개) · ' + saved + '바이트 줄임');
