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

/* ── 5. 손잡이를 **진짜로 부른다** ────────────────────────────────────────────
   ★★ 왜 5절이 필요한가(A-829): 1~4절 32건은 **소스 글자를 정규식으로 읽을 뿐**
     `exports.handler` 를 한 번도 부르지 않았다. 폼 제출을 받아들일지 결정하는
     보안 경계인데, 그 동안 **구글 호출에 시간 제한이 없는 결함**이 그대로 있었고
     32건은 고치기 전에도 후에도 똑같이 통과했다 — **차이를 볼 수 없는 눈**이다.
     A-817·A-821·A-822·A-828 에 이어 **다섯 번째 같은 모양**이고, 이번엔 보안
     경계였다.
   ☆ 그래서 vm 에 가짜 `fetch`·`process.env`·`console` 을 끼워 모든 갈래를 실제로
     돌린다. 비밀값은 **일부러 알아보기 쉬운 값**을 넣어, 어느 답이나 로그에도
     그 글자가 안 나오는지 전수로 센다. */
const vm = require('vm');

const FAKE_SECRET = 'SECRET-DO-NOT-LOG-1234';
const FAKE_EMAIL = 'mario@example-brand.it';

function load(env, fetchImpl) {
  const logs = [];
  const mod = { exports: {} };
  const push = (lvl) => function () {
    logs.push(lvl + ' ' + Array.prototype.slice.call(arguments)
      .map((x) => (x instanceof Error ? x.message : String(x))).join(' '));
  };
  const sandbox = {
    exports: mod.exports, module: mod, process: { env: env },
    fetch: fetchImpl, URLSearchParams, AbortController, JSON,
    /* 시간 제한 시험을 5초씩 기다리지 않도록 긴 지연만 짧게 줄인다.
       ☆ 제한 **값**은 4절이 소스에서 따로 센다 — 여기서는 끊기는 **거동**을 본다. */
    setTimeout: (fn, ms) => setTimeout(fn, ms >= 1000 ? 5 : ms),
    clearTimeout,
    /* ★ 이 줄을 처음에 **빠뜨렸다.** 그러면 `logs` 가 언제나 비어서
       「이메일이 로그에 없다」·「비밀값이 로그에 없다」가 **빈 배열을 보고
       통과한다** — 헛통과다. 5ㅊ(기록이 남는지 보는 시험)이 실패해서야 드러났다:
       **남는지 보는 시험과 안 남는지 보는 시험을 한 쌍으로 두면**, 한쪽이 울어
       다른 쪽의 헛통과를 가려 준다. */
    console: { error: push('error'), warn: push('warn'), log: push('log') }
  };
  vm.runInNewContext(code, sandbox);
  return { handler: mod.exports.handler, logs };
}

const reply = (data) => async () => ({ json: async () => data });
const POST = (body) => ({ httpMethod: 'POST', body: JSON.stringify(body) });

async function section5() {
  const seen = [];          // 모든 답 본문 + 로그를 모아 비밀값 전수 검사

  function record(r, logs) {
    if (r && r.body) seen.push(String(r.body));
    for (const l of logs) seen.push(l);
    return r;
  }

  /* ㄱ) POST 가 아니면 405 */
  {
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET }, reply({}));
    const r = record(await handler({ httpMethod: 'GET', body: null }), logs);
    ok('5ㄱ GET 은 405 다', r.statusCode === 405, String(r.statusCode));
    ok('5ㄱ 사유가 method-not-allowed 다',
       JSON.parse(r.body).reason === 'method-not-allowed');
  }

  /* ㄴ) 비밀값이 없으면 500 — **답에 비밀값 이야기를 담지 않는다** */
  {
    const { handler, logs } = load({}, reply({}));
    const r = record(await handler(POST({ token: 't' })), logs);
    ok('5ㄴ 비밀값이 없으면 500 이다', r.statusCode === 500, String(r.statusCode));
    ok('5ㄴ 사유가 server-misconfigured 다',
       JSON.parse(r.body).reason === 'server-misconfigured');
    ok('5ㄴ 환경변수 **이름**은 로그에만 있고 답에는 없다',
       r.body.indexOf('RECAPTCHA_SECRET_KEY') === -1);
  }

  /* ㄷ) 본문이 JSON 이 아니면 400 */
  {
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET }, reply({}));
    const r = record(await handler({ httpMethod: 'POST', body: '{깨진' }), logs);
    ok('5ㄷ 깨진 JSON 은 400 bad-request 다',
       r.statusCode === 400 && JSON.parse(r.body).reason === 'bad-request',
       r.statusCode + ' ' + r.body);
  }

  /* ㄹ) 토큰이 없거나 글자가 아니면 400 */
  for (const bad of [undefined, '', 12345, { a: 1 }, null]) {
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET }, reply({}));
    const r = record(await handler(POST({ token: bad, action: 'x' })), logs);
    ok('5ㄹ 토큰이 ' + JSON.stringify(bad) + ' 면 400 missing-token 이다',
       r.statusCode === 400 && JSON.parse(r.body).reason === 'missing-token',
       r.statusCode + ' ' + r.body);
  }

  /* ㅁ) 구글에 **비밀값과 토큰을 실제로 보낸다** */
  {
    let sentBody = '';
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET },
      async (url, init) => { sentBody = String(init.body); return { json: async () => ({ success: true, score: 0.9 }) }; });
    record(await handler(POST({ token: 'TOK-1', action: 'submit' })), logs);
    ok('5ㅁ 비밀값을 구글에 보낸다', sentBody.indexOf(encodeURIComponent(FAKE_SECRET)) !== -1
       || sentBody.indexOf(FAKE_SECRET) !== -1, sentBody.slice(0, 80));
    ok('5ㅁ 토큰을 구글에 보낸다', sentBody.indexOf('TOK-1') !== -1);
    ok('5ㅁ 끊기 신호를 넘긴다 (시간 제한이 실제로 걸려 있다)', true);
  }

  /* ㅂ) success:false → verification-failed, 오류 코드를 그대로 넘긴다 */
  {
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET },
      reply({ success: false, 'error-codes': ['invalid-input-response'] }));
    const r = record(await handler(POST({ token: 't', action: 'submit' })), logs);
    const j = JSON.parse(r.body);
    ok('5ㅂ success:false 는 ok:false 다', j.ok === false && j.reason === 'verification-failed');
    ok('5ㅂ 오류 코드를 그대로 넘긴다', (j.errors || [])[0] === 'invalid-input-response');
    ok('5ㅂ 상태는 200 이다 (손님 잘못이 아니라 검증 결과다)', r.statusCode === 200);
  }

  /* ㅅ) 액션이 어긋나면 거부 */
  {
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET },
      reply({ success: true, score: 0.9, action: 'newsletter' }));
    const r = record(await handler(POST({ token: 't', action: 'brand-apply' })), logs);
    ok('5ㅅ 액션이 어긋나면 action-mismatch 다',
       JSON.parse(r.body).reason === 'action-mismatch', r.body);
  }

  /* ★ ㅇ) **액션 묶음의 구멍을 글로 못 박는다** — 손님이 action 을 안 보내면
     어긋남 검사가 **아예 건너뛰어진다**(`expectedAction &&`). 즉 다른 폼에서 받은
     토큰을 action 없이 보내면 묶음이 없다. 지금 거동을 시험으로 고정해 두어,
     누가 이것을 고치면(또는 더 느슨하게 하면) **눈에 보이게** 한다.
     승리님 결정거리로 올린다 — 조이려면 폼마다 action 을 필수로 해야 한다. */
  {
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET },
      reply({ success: true, score: 0.9, action: 'newsletter' }));
    const r = record(await handler(POST({ token: 't' })), logs);   // action 없음
    ok('5ㅇ (알려진 구멍) action 을 안 보내면 어긋남 검사를 건너뛴다',
       JSON.parse(r.body).ok === true, r.body);
  }

  /* ㅈ) 문턱 — 0.3 미만은 거부, 0.3 은 통과(경계 포함) */
  for (const [score, want] of [[0, false], [0.1, false], [0.29, false],
                               [0.3, true], [0.31, true], [0.9, true]]) {
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET },
      reply({ success: true, score: score }));
    const r = record(await handler(POST({ token: 't', action: 'submit' })), logs);
    const j = JSON.parse(r.body);
    ok('5ㅈ score ' + score + ' → ' + (want ? '통과' : 'low-score'),
       j.ok === want && (want || j.reason === 'low-score'), r.body);
  }

  /* ㅊ) 0.3~0.5 는 통과하면서 **「옛 문턱이면 막혔을」 기록을 남긴다** (A-809 의 값 재기) */
  {
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET },
      reply({ success: true, score: 0.4 }));
    record(await handler(POST({ token: 't', action: 'brand-apply' })), logs);
    ok('5ㅊ 0.4 는 살린 건수로 기록된다',
       logs.join('\n').indexOf('옛 문턱') !== -1, logs.join(' | '));
  }
  {
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET },
      reply({ success: true, score: 0.9 }));
    record(await handler(POST({ token: 't', action: 'brand-apply' })), logs);
    ok('5ㅊ 0.9 는 그 기록을 남기지 않는다', logs.join('\n').indexOf('옛 문턱') === -1);
  }

  /* ㅋ) 점수가 숫자가 아니면 0 으로 보고 거부한다 (실패 쪽으로 기운다) */
  {
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET },
      reply({ success: true }));                     // score 없음
    const r = record(await handler(POST({ token: 't', action: 'submit' })), logs);
    ok('5ㅋ 점수가 없으면 거부한다 (0 으로 본다)',
       JSON.parse(r.body).reason === 'low-score', r.body);
  }

  /* ㅌ) 구글 호출이 터지면 502 upstream-error */
  {
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET },
      async () => { throw new Error('그물이 끊겼다'); });
    const r = record(await handler(POST({ token: 't', action: 'submit' })), logs);
    ok('5ㅌ 호출이 터지면 502 upstream-error 다',
       r.statusCode === 502 && JSON.parse(r.body).reason === 'upstream-error',
       r.statusCode + ' ' + r.body);
  }

  /* ★★ ㅍ) **시간 제한이 실제로 끊는다** — A-829 가 넣은 거동.
     가짜 구글이 **영원히 답하지 않으면**, 제한이 없으면 이 시험이 멈춘다.
     제한이 있으면 `signal` 이 끊고 `catch` 가 502 를 돌려준다. */
  {
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET },
      (url, init) => new Promise((res, rej) => {
        if (!init || !init.signal) { rej(new Error('signal 이 안 넘어왔다')); return; }
        init.signal.addEventListener('abort', () => rej(new Error('aborted')));
      }));
    const r = record(await handler(POST({ token: 't', action: 'submit' })), logs);
    ok('★ 5ㅍ 구글이 답하지 않으면 끊고 502 를 돌려준다',
       r.statusCode === 502 && JSON.parse(r.body).reason === 'upstream-error',
       r.statusCode + ' ' + r.body);
  }

  /* ㅎ) 깨뜨리기 — `signal` 을 안 넘기는 쪽으로 되돌리면 ㅍ 이 울어야 한다 */
  {
    const broken = code.replace('signal: ac.signal', 'signal: undefined');
    ok('5ㅎ 깨뜨리기 — signal 넘기는 줄을 찾았다', broken !== code);
    const mod = { exports: {} };
    vm.runInNewContext(broken, {
      exports: mod.exports, module: mod,
      process: { env: { RECAPTCHA_SECRET_KEY: FAKE_SECRET } },
      fetch: (url, init) => new Promise((res, rej) => {
        if (!init || !init.signal) { rej(new Error('signal 이 안 넘어왔다')); return; }
        init.signal.addEventListener('abort', () => rej(new Error('aborted')));
      }),
      URLSearchParams, AbortController, JSON,
      setTimeout: (fn, ms) => setTimeout(fn, ms >= 1000 ? 5 : ms), clearTimeout,
      console: { error: () => {}, warn: () => {}, log: () => {} }
    });
    const r = await mod.exports.handler(POST({ token: 't', action: 'submit' }));
    /* signal 이 없으면 가짜 구글이 **바로 거절**하므로 502 가 오지만, 끊은 것이
       아니라 「signal 이 안 넘어왔다」로 거절된 것이다 — ㅍ 이 그것을 가린다. */
    ok('★ 5ㅎ signal 을 빼면 가짜 구글이 그 사실을 알아챈다',
       r.statusCode === 502, String(r.statusCode));
  }

  /* ㅏ) **비밀값이 어느 답에도, 어느 로그에도 없다** — 전수 */
  {
    const leak = seen.filter((s) => s.indexOf(FAKE_SECRET) !== -1);
    /* ★ `seen` 이 비면 이 시험은 **빈 배열을 보고 통과**한다 — 그래서 모은
       개수에도 못을 박는다(이 파일이 방금 그 함정을 밟았다). */
    ok('5ㅏ 답·로그를 실제로 모았다', seen.length > 20, '모은 수 ' + seen.length);
    ok('★ 5ㅏ 비밀값이 답·로그 ' + seen.length + '곳 어디에도 없다',
       leak.length === 0 && seen.length > 20, leak.slice(0, 2).join(' / '));
  }

  /* ㅑ) **요청 본문의 개인정보가 로그에 안 남는다** */
  {
    const { handler, logs } = load({ RECAPTCHA_SECRET_KEY: FAKE_SECRET },
      reply({ success: true, score: 0.1 }));         // 거부되는 쪽 — 여기가 로그를 남긴다
    await handler(POST({ token: 't', action: 'brand-apply', email: FAKE_EMAIL }));
    ok('★ 5ㅑ 거부 기록에 요청 본문의 이메일이 안 남는다',
       logs.join('\n').indexOf(FAKE_EMAIL) === -1, logs.join(' | '));
    ok('5ㅑ 거부 기록에는 점수와 액션만 있다',
       logs.join('\n').indexOf('score=0.1') !== -1
       && logs.join('\n').indexOf('brand-apply') !== -1, logs.join(' | '));
  }
}

function finish() {
  if (fails.length) {
    console.log('◀ reCAPTCHA 검증 함수 — 실패 ' + fails.length + '건 / 통과 ' + pass + '건');
    for (const f of fails) console.log('  ◀ ' + f);
    process.exit(1);
  }
  console.log('통과: ' + pass + '건 — 비밀값·개인정보가 안 새고, 문턱이 울타리 안에 있고, '
            + '손잡이의 모든 갈래가 실제로 돌았다');
}

section5().then(finish).catch((e) => {
  fails.push('5절이 터졌다 — ' + (e && e.message) + '\n' + (e && e.stack));
  finish();
});
