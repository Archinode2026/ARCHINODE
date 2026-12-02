/* reCAPTCHA 검증 함수 — 비밀값과 개인정보가 로그로 새지 않는지, 문턱이 뜻대로
   남아 있는지 (A-809, 2026-12-02)

   ★ 왜 이 파일에 그물이 필요한가
     `netlify/functions/recaptcha-verify.js` 는 이 저장소에서 **비밀값을 손에
     쥐는 유일한 코드**다(`RECAPTCHA_SECRET_KEY`). 그리고 그 함수가 받는 요청
     본문에는 **손님이 적은 것**이 들어온다. 디버깅하려고 `console.log(event.body)`
     한 줄을 넣는 날, 그것이 Netlify 함수 로그에 그대로 쌓인다 — 처리방침에 없는
     보관이고, 아무도 울지 않는다.
   ☆ 그리고 문턱은 **숫자 하나**다. 누가 1.0 으로 올려 놓으면 공개 폼 여섯이
     전부 죽는데(리드가 아무 데도 안 남는다) 화면에는 「확인할 수 없습니다」만
     뜬다. 상한을 못박아 둔다. */
'use strict';
const fs = require('fs');
const path = require('path');

const F = path.join(path.dirname(__dirname), 'netlify', 'functions', 'recaptcha-verify.js');
const src = fs.readFileSync(F, 'utf8');

let pass = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; return; }
  fails.push(name + (extra ? ' — ' + extra : ''));
}

/* 주석을 걷는다 — 주석 안의 예시 글자에 속지 않게 (B72-8 의 교훈) */
function noComments(t) {
  let out = '', i = 0;
  const n = t.length;
  while (i < n) {
    const c = t[i];
    if (c === '/' && t[i + 1] === '/') { const j = t.indexOf('\n', i); i = j < 0 ? n : j; continue; }
    /* 닫는 기호를 **한 문자열에 적지 않는다** — `check-comment-blinders.py` 가
       바로 이것을 잡는다(A-775 의 교훈: 「글로 토큰을 말하지 말고 이름으로
       말하라」). 그 글자가 JS 문자열에 있으면, 주석을 먼저 걷는 검사기 여섯의
       눈이 그 줄부터 가려진다. */
    if (c === '/' && t[i + 1] === '*') { const j = t.indexOf('*' + '/', i + 2); i = j < 0 ? n : j + 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; let j = i + 1;
      while (j < n) {
        if (t[j] === '\\') { j += 2; continue; }
        if (t[j] === q) break;
        if (t[j] === '\n' && q !== '`') break;
        j += 1;
      }
      if (j < n && t[j] === q) { out += t.slice(i, j + 1); i = j + 1; } else { out += c; i += 1; }
      continue;
    }
    out += c; i += 1;
  }
  return out;
}
const code = noComments(src);

/* ── 1. 비밀값은 환경변수로만 ─────────────────────────────────────────────── */
ok('비밀값을 process.env 로만 읽는다',
   /process\.env\.RECAPTCHA_SECRET_KEY/.test(code));
ok('비밀값이 날문자열로 박혀 있지 않다',
   !/RECAPTCHA_SECRET_KEY\s*=\s*['"][^'"]/.test(code));
ok('구글 비밀키 꼴(6L…)이 파일에 없다', !/\b6L[\w-]{20,}/.test(src));

/* ── 2. 로그로 새지 않는가 ───────────────────────────────────────────────── */
const LOGS = [];
const re = /console\.(log|warn|error|info|debug)\s*\(([\s\S]{0,400}?)\)\s*;/g;
let m;
while ((m = re.exec(code)) !== null) LOGS.push(m[2]);
ok('로그 호출을 찾았다', LOGS.length > 0, String(LOGS.length));
for (const argText of LOGS) {
  const short = argText.replace(/\s+/g, ' ').slice(0, 60);
  ok('로그에 secret 이 안 들어간다 (' + short + ')', !/\bsecret\b/.test(argText));
  ok('로그에 token 이 안 들어간다 (' + short + ')', !/\btoken\b/.test(argText));
  ok('로그에 요청 본문이 안 들어간다 (' + short + ')', !/event\.body|\bbody\b/.test(argText));
  ok('로그에 data 전체가 안 들어간다 (' + short + ')',
     !/(^|[^\w.])data\s*(\)|,|\+\s*['"])/.test(argText));
}

/* ── 3. 문턱 ─────────────────────────────────────────────────────────────── */
const th = code.match(/const\s+THRESHOLD\s*=\s*([0-9.]+)\s*;/);
ok('THRESHOLD 가 숫자 하나로 적혀 있다', !!th, th ? th[1] : '(없음)');
if (th) {
  const v = parseFloat(th[1]);
  ok('THRESHOLD 가 0 보다 크다 (0 이면 아무도 안 막는다)', v > 0, String(v));
  ok('THRESHOLD 가 0.5 를 넘지 않는다 (넘으면 정상 손님이 조용히 막힌다)',
     v <= 0.5, String(v));
}
ok('낮은 점수를 **기록**한다 (몇 번 막혔는지 알 수 있게)',
   /console\.(warn|log)[\s\S]{0,120}low-score/.test(code));
ok('옛 문턱이라면 막혔을 제출을 따로 기록한다 (이 변경의 값을 재려고)',
   /OLD_THRESHOLD/.test(code) && /score\s*<\s*OLD_THRESHOLD/.test(code));

/* ── 4. 거부 갈래가 모두 같은 꼴로 답하는가 ─────────────────────────────── */
for (const reason of ['server-misconfigured', 'missing-token', 'verification-failed',
                      'action-mismatch', 'low-score', 'upstream-error']) {
  ok("거부 사유 '" + reason + "' 가 남아 있다", src.indexOf(reason) !== -1);
}
ok('비밀값이 없으면 500 + server-misconfigured',
   /statusCode:\s*500[\s\S]{0,120}server-misconfigured/.test(code));

if (fails.length) {
  console.log('◀ reCAPTCHA 검증 함수 — 실패 ' + fails.length + '건 / 통과 ' + pass + '건');
  for (const f of fails) console.log('  ◀ ' + f);
  process.exit(1);
}
console.log('통과: ' + pass + '건 — 비밀값·개인정보가 로그로 새지 않고, 문턱이 울타리 안에 있다');
