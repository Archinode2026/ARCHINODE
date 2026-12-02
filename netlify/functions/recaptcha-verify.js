// netlify/functions/recaptcha-verify.js
// A-004(2026-11-03): reCAPTCHA v3 토큰을 서버 쪽(Netlify Function)에서 검증한다.
// 비밀 키(RECAPTCHA_SECRET_KEY)는 Netlify 대시보드의 환경변수로만 설정한다 —
// 절대 이 파일이나 클라이언트 코드에 하드코딩하지 않는다(커밋되면 누구나 탈취 가능).
//
// 클라이언트는 POST { token, action } 를 보낸다.
// 응답: { ok: true, score } 또는 { ok: false, reason }

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ ok: false, reason: 'method-not-allowed' }) };
  }

  const secret = process.env.RECAPTCHA_SECRET_KEY;
  if (!secret) {
    console.error('[recaptcha-verify] RECAPTCHA_SECRET_KEY 환경변수가 설정되지 않음');
    return { statusCode: 500, body: JSON.stringify({ ok: false, reason: 'server-misconfigured' }) };
  }

  let token, expectedAction;
  try {
    const body = JSON.parse(event.body || '{}');
    token = body.token;
    expectedAction = body.action || '';
  } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ ok: false, reason: 'bad-request' }) };
  }

  if (!token || typeof token !== 'string') {
    return { statusCode: 400, body: JSON.stringify({ ok: false, reason: 'missing-token' }) };
  }

  try {
    const params = new URLSearchParams();
    params.append('secret', secret);
    params.append('response', token);

    const resp = await fetch('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    });
    const data = await resp.json();

    // reCAPTCHA v3: success(토큰 유효) + score(0.0~1.0, 높을수록 사람일 가능성 큼) + action(요청한 액션과 일치해야 함)
    if (!data.success) {
      return { statusCode: 200, body: JSON.stringify({ ok: false, reason: 'verification-failed', errors: data['error-codes'] || [] }) };
    }
    if (expectedAction && data.action && data.action !== expectedAction) {
      return { statusCode: 200, body: JSON.stringify({ ok: false, reason: 'action-mismatch' }) };
    }
    const score = typeof data.score === 'number' ? data.score : 0;

    /* ★★ A-809(2026-12-02, 승리님 결정) — **문턱 0.5 → 0.3.**

       왜 내리나. v3 의 점수는 **그 사람이 수상한지가 아니라 접속 환경**을 본다 —
       회사 프록시(사무실 여러 명이 한 IP), VPN, **트래픽 이력이 적은 새 도메인**,
       광고 차단기, 프라이버시 브라우저가 전부 점수를 끌어내린다. **밀라노 본사에서
       사내망으로 입점 신청하는 담당자**가 정확히 그 환경이다.

       걸리면 손님은 「확인할 수 없습니다. 다시 시도해 주세요」를 보고, **다시 눌러도
       점수는 안 바뀌니 영원히 같다.** 더 나쁜 것: 공개 폼들은 captcha 통과를 **첫
       Firestore 쓰기보다 앞**에서 본다(`list-your-brand.html` 869 → 885 ·
       `index.html` 1538 → 1554). 그래서 막히면 접수도 메일도 `notifyPending` 도
       **하나도 안 생긴다** — 승리님은 **그 사람이 왔다는 것조차 모른다.**

       비용이 대칭이 아니다: 유럽 브랜드 리드 하나를 잃는 것과, 지울 수 있는 스팸
       메일 몇 통을 받는 것. 뒤에 허니팟·던지기 차단(`form-throttle.js`)·Firestore
       규칙이 더 있다. 구글 자신도 0.5 는 **시작점**이고 트래픽을 보고 조정하라고 한다.
       ☆ 0 으로 두지 않는다 — 0.3 아래는 자동화 흔적이 뚜렷한 쪽이다. */
    const THRESHOLD = 0.3;
    const OLD_THRESHOLD = 0.5;   // 아래 기록용 — 이 변경이 살린 건수를 세려고

    /* ☆ **기록은 점수와 폼 이름만.** IP·이메일·요청 본문은 절대 남기지 않는다 —
       Netlify 함수 로그는 우리가 보는 자리이지만, 개인정보를 그 자리에 흘리면
       처리방침에 없는 보관이 된다. 숫자와 액션 이름만으로 판단에 충분하다. */
    if (score < THRESHOLD) {
      console.warn('[recaptcha-verify] low-score 거부 · score=' + score +
                   ' · action=' + (expectedAction || '(없음)'));
      return { statusCode: 200, body: JSON.stringify({ ok: false, reason: 'low-score', score: score }) };
    }
    if (score < OLD_THRESHOLD) {
      /* ★ 이 줄이 이 변경의 **값을 재는 자리**다 — 옛 문턱 0.5 였다면 **조용히
         사라졌을** 제출이다. 여기 찍히는 건수가 곧 「리드 몇 건을 살렸나」다. */
      console.log('[recaptcha-verify] 통과시킴 — 옛 문턱 0.5 라면 막혔을 제출 · score=' +
                  score + ' · action=' + (expectedAction || '(없음)'));
    }

    return { statusCode: 200, body: JSON.stringify({ ok: true, score: score }) };
  } catch (e) {
    console.error('[recaptcha-verify] siteverify 호출 실패', e);
    return { statusCode: 502, body: JSON.stringify({ ok: false, reason: 'upstream-error' }) };
  }
};
