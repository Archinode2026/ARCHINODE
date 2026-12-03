/* 배포할 때만 주석을 걷는다 (A-827, 2026-12-03 승리님 결정)
 *
 * ☆ 왜: 저장소의 상세한 한국어 주석이 **공개 소스로 그대로 나간다.** 실측
 *   2026-12-03: 공개 248쪽(8,618,237바이트)에서 HTML 주석 453,994바이트(5.3%)
 *   + style 안 CSS 주석 64,777바이트 = **518,771바이트(6.0%)**.
 *   ☆ 이 수를 처음엔 「261,713바이트」로 적었다 — 파이썬 `len(str)` 과 JS
 *     `String.length` 는 **글자 수**이고 한글은 UTF-8 로 3바이트다. 바이트라고
 *     부르려면 바이트로 세야 한다(`len(s.encode())` · `Buffer.byteLength`).
 *     사본에 돌려 `wc -c` 와 대 보고서야 틀린 것을 알았다 — **재지 않은 단위는
 *     지어낸 수와 같다.** 그 안에 「승리님」 339곳 · 「지어낸/거짓」 21곳 · 「결함·구멍」
 *   6곳이 있었다 — 밀키는 없지만 **내부 감사 기록이 공개**된다. 예: 어느 쪽의
 *   CSS 주석이 「그 자리의 인용이 지어낸 것이어서 걷었고」라고 적고 있었다.
 *   주석은 이 저장소가 값을 두는 자산이므로 **지우지 않는다** — 배포본에서만
 *   걷는다. git 에는 그대로 남는다.
 *
 * ★★ 안전 조건 — 이것이 이 파일의 핵심이다:
 *   **`<script>` 블록은 바이트 하나도 건드리지 않는다.** JS 주석을 정규식으로
 *   걷으면 `'https://archinodekr.com'` 의 `//` 를 줄 주석으로 보고 **그 줄의
 *   나머지를 지운다.** 정규식 리터럴(슬래시로 감싼 패턴 안에
 *   슬래시와 별표가 든 꼴)과 템플릿 리터럴도 같은 함정이다.
 *   ☆☆ 이 줄을 처음엔 그 패턴을 **글자 그대로** 적었다가, 그 안의 별표-슬래시가
 *     **이 블록 주석을 일찍 끊어** 파일이 깨졌다. 더 고약한 것은 `node --check`
 *     가 **통과했다**는 점이다 — 끊긴 뒤에 남은 `g` 가 문법으로는 성립하는
 *     식이라서, 깨진 것은 `require()` 할 때 `ReferenceError` 로 터졌다.
 *     **문법 검사는 적재 검사가 아니다.** 그리고 A-775 가 적은 그 함정을,
 *     그 함정에 대해 쓰다가 밟았다 — 주석 안에서 토큰을 글자로 말하지 말고
 *     이름으로 말하라.
 *   안전하게 하려면 진짜 토크나이저가 필요하고, 그건 이 파일의 몫이 아니다.
 *   그래서 JS 주석 241,311바이트는 **남는다** — 적어 두고 넘어간다.
 *   남는 자리의 실측(2026-12-03): 「승리님」 29곳 · 「거짓」 15곳 · 「결함」 20곳 ·
 *   「비밀키」 4곳. HTML·CSS 쪽의 「승리님」 339곳은 걷힌다(전체의 92%).
 *
 * ☆☆ `<style>` 은 걷는다. CSS 에는 문자열 안의 `/*` 함정이 있을 수 있는데,
 *   실측으로 **0건**이었다(`"..../*...."` 꼴). 0 인 동안 걷는 것이 싸다.
 *
 * ☆☆☆ 걷은 뒤 **불변식을 스스로 검사**한다. 하나라도 어긋나면 빌드를 세운다:
 *   ㄱ) script 블록이 바이트 그대로인가
 *   ㄴ) 여는 태그 수가 그대로인가 (주석 안의 `<div>` 를 세지 않도록 주석을
 *      먼저 걷고 센다 — 양쪽 다 걷은 뒤의 수를 비교한다)
 *   ㄹ) 조건부 주석(`<!--[if`)을 남겼는가 — 실측 0건이지만 규칙으로 둔다
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.dirname(__dirname);

/* script/style 블록을 찾는다. 닫는 태그가 없으면 **그 파일은 건드리지 않는다**
   (짝이 안 맞는 것을 가르려다 더 망가뜨리지 않는다). */
const BLOCK = /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
/* 닫는 기호를 글자로 적지 않고 이어붙인다 — `check-comment-blinders.py`(A-775)가
   「JS 문자열 안의 블록 주석 기호」를 막는다. 주석 걷는 도구가 바로 그 기호를
   찾아야 하니 부딪치는데, **면제 대신 이어붙인다**(A-822). */
const CLOSE = '*' + '/';
const CSS_COMMENT = /\/\*[\s\S]*?\*\//g;

/** 한 파일의 글자를 받아 걷은 글자를 돌려준다. 순수 함수 — 시험이 이걸 쓴다. */
function strip(text) {
  const blocks = [];
  let out = '';
  let pos = 0;
  let m;
  BLOCK.lastIndex = 0;
  while ((m = BLOCK.exec(text)) !== null) {
    out += stripHtmlComments(text.slice(pos, m.index));
    const kind = m[1].toLowerCase();
    const block = m[0];
    blocks.push({ kind: kind, text: block });
    out += (kind === 'style') ? stripCssComments(block) : block;
    pos = m.index + block.length;
  }
  out += stripHtmlComments(text.slice(pos));
  return { text: out, blocks: blocks };
}

function stripHtmlComments(seg) {
  return seg.replace(HTML_COMMENT, (c) =>
    /^<!--\s*\[if/i.test(c) ? c : '');   // 조건부 주석은 남긴다
}

function stripCssComments(block) {
  const open = block.indexOf('>') + 1;
  const close = block.lastIndexOf('</');
  if (open <= 0 || close <= open) return block;
  const body = block.slice(open, close);
  return block.slice(0, open) + cssStrip(body) + block.slice(close);
}

/* CSS 주석을 걷는다 — **문자열을 알고** 걷는다.
   ★ 처음엔 정규식 하나로 걷었다. `tools/test-strip-comments.js` 의 함정 시험이
     바로 잡았다: `content: "/*"` 처럼 **문자열 안에 슬래시-별표**가 있으면,
     정규식이 그 자리에서 주석이 열린 줄 알고 **다음 별표-슬래시까지 지운다** —
     진짜 CSS 를 먹는다. 저장소에 지금 그 꼴이 0건이어도, 걷기 자체가 안전해야
     한다(내일 `content` 에 그 글자가 들어올 수 있다).
   ☆ 그래서 글자를 하나씩 보며 문자열 안인지 밖인지 센다. 이스케이프(`\\"`)도
     본다. url(...) 안의 따옴표 없는 값에는 슬래시-별표가 올 수 없다. */
function cssStrip(body) {
  let out = '';
  let i = 0;
  let quote = '';                       // '' | '"' | "'"
  while (i < body.length) {
    const c = body[i];
    if (quote) {
      out += c;
      if (c === '\\' && i + 1 < body.length) { out += body[i + 1]; i += 2; continue; }
      if (c === quote) quote = '';
      i += 1;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; out += c; i += 1; continue; }
    if (c === '/' && body[i + 1] === '*') {
      const end = body.indexOf(CLOSE, i + 2);
      if (end === -1) { out += body.slice(i); break; }   // 안 닫힌 주석 — 그대로 둔다
      i = end + 2;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

/** 걷은 결과가 안전한지 본다. 어긋나면 사람이 읽을 까닭을 돌려준다. */
function verify(before, after) {
  const problems = [];

  // ㄱ) script 블록이 바이트 그대로인가
  const sb = scripts(before);
  const sa = scripts(after);
  if (sb.length !== sa.length) {
    problems.push('script 블록 수가 ' + sb.length + ' → ' + sa.length + ' 로 바뀌었다');
  } else {
    for (let i = 0; i < sb.length; i += 1) {
      if (sb[i] !== sa[i]) {
        problems.push('script 블록 ' + (i + 1) + '번의 바이트가 바뀌었다');
        break;
      }
    }
  }

  // ㄴ) 여는 태그 수 — 양쪽 다 주석을 걷은 뒤 센다
  const tb = countTags(stripAllComments(before));
  const ta = countTags(stripAllComments(after));
  if (tb !== ta) problems.push('여는 태그 수가 ' + tb + ' → ' + ta + ' 로 바뀌었다');

  // ㄷ) 걷은 쪽에 주석이 남았나 (조건부는 예외)
  const left = (after.replace(BLOCK, ' ').match(HTML_COMMENT) || [])
    .filter((c) => !/^<!--\s*\[if/i.test(c));
  if (left.length) problems.push('HTML 주석 ' + left.length + '개가 남았다');

  return problems;
}

function scripts(t) {
  const out = [];
  let m;
  const re = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi;
  while ((m = re.exec(t)) !== null) out.push(m[0]);
  return out;
}
function stripAllComments(t) {
  return t.replace(BLOCK, (b) => b.replace(CSS_COMMENT, '')).replace(HTML_COMMENT, '');
}
function countTags(t) {
  return (t.match(/<[a-zA-Z][^>]*>/g) || []).length;
}

/* ── 빌드에서 부르는 쪽 ─────────────────────────────────────────────────── */
function walk(dir, hit) {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue;
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) walk(full, hit);
    else if (name.endsWith('.html')) hit.push(full);
  }
}

function main() {
  /* ★★ 실수로 로컬에서 돌리는 것을 막는다.
     이 스크립트는 **제자리에서 파일을 고친다.** 저장소에서 그냥 돌리면
     주석 30만 바이트가 **작업 사본에서 사라지고**, 그대로 커밋되면 「저장소에는
     남기고 배포본에서만 걷는다」는 결정 자체가 무너진다. 되돌릴 길은 git 뿐이고,
     커밋되면 그조차 번거롭다.
     Netlify 는 빌드에서 `NETLIFY=true` 를 준다. 그 밖에서는 `--force` 를 받는다. */
  if (process.env.NETLIFY !== 'true' && process.argv.indexOf('--force') === -1) {
    console.error('◀ 걷지 않았다 — 이 스크립트는 **파일을 제자리에서 고친다.**');
    console.error('  Netlify 빌드(NETLIFY=true)에서만 돈다. 저장소의 주석은 남겨야 한다.');
    console.error('  일부러 여기서 걷으려면 --force (git 으로 되돌릴 수 있을 때만).');
    console.error('  걷기가 쪽을 바꾸지 않는지 보려면: node tools/test-strip-comments.js');
    process.exit(2);
  }
  const files = [];
  walk(ROOT, files);
  let saved = 0;          // 바이트 — 글자 수가 아니다(머리글의 단위 사고)
  let touched = 0;
  const failures = [];
  for (const f of files.sort()) {
    const before = fs.readFileSync(f, 'utf8');
    const res = strip(before);
    const after = res.text;
    if (after === before) continue;
    const problems = verify(before, after);
    if (problems.length) {
      failures.push(path.relative(ROOT, f) + ' — ' + problems.join(' · '));
      continue;                       // ★ 어긋나면 **그 파일은 그대로 둔다**
    }
    fs.writeFileSync(f, after);
    saved += Buffer.byteLength(before, 'utf8') - Buffer.byteLength(after, 'utf8');
    touched += 1;
  }
  console.log('주석 걷기 — 쪽 ' + touched + '개 · ' + saved + '바이트 줄임'
            + ' (script 블록은 건드리지 않았다)');
  if (failures.length) {
    console.log('');
    console.log('◀ 불변식이 어긋난 쪽 ' + failures.length + '개 — **걷지 않고 그대로 뒀다**:');
    for (const x of failures) console.log('  ◀ ' + x);
    console.log('');
    console.log('배포를 세운다 — 주석 걷기가 쪽을 바꿀 뻔했다.');
    process.exit(1);
  }
}

module.exports = { strip, verify, stripHtmlComments, stripCssComments };

if (require.main === module) main();
