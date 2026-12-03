/* ARCHINODE — 로딩 화면 감시견 (A-475, 2026-11-11)
 *
 * 왜 필요한가:
 *   로딩 화면을 **성공 경로에서만** 걷는 화면이 여럿이다. 그래서 이런 길에서
 *   손님은 영원히 도는 바람개비만 본다 —
 *     ㄱ. Firebase SDK 를 못 받았다(회사 방화벽·광고 차단기·gstatic 차단).
 *         `firebase-config.js` 가 `auth = null` 로 두므로(A-001)
 *         `auth.onAuthStateChanged(...)` 가 **바로 TypeError** 를 던진다.
 *     ㄴ. `onAuthStateChanged` 가 아예 안 불린다(인증 백엔드에 못 닿는다).
 *     ㄷ. 콜백 안의 Firestore 읽기가 거부·실패한다.
 *         `auth/profile.html` 은 try/catch 가 **아예 없었고**,
 *         `brand-portal/dashboard.html` 은 catch 가 `console.error` 만 해서
 *         로딩 화면을 그대로 뒀다(실측: 컨테이너에서 SDK 를 못 받는 상태로
 *         열면 「Loading your profile...」이 영원히 남는다).
 *   A-023 이 `admin/dashboard.html` 한 곳에 try/catch 를 넣었지만 나머지는
 *   받지 못했다 — 이 저장소에서 반복된 모양(사본이 갈린다)이다.
 *
 * 하는 일: 로딩 자리가 정해진 시간이 지나도 보이면, 바람개비를 **읽을 수 있는
 *   안내와 「다시 시도」 단추로 바꾼다.** 아무 화면도 고치지 않는다 — 그냥
 *   조용한 멈춤을 말하는 멈춤으로 바꾼다.
 *
 * 즉시 실패를 알리려면: `window.archinodeLoadingFailed()` 를 부른다.
 */
(function () {
  /* ★ A-831: 명단을 고쳤다. `profileLoading` 은 **어느 쪽에도 없는 죽은 항목**
     이었다(저장소 전수 확인: 주석 4곳에만 이름이 남아 있고 요소는 0개).
     그 자리에 **진짜 감시가 없던** `bdLoading`(`products/bim-download.html`)을
     넣는다 — 그 쪽은 감시견도, 자기 타이머도 없어서 바람개비가 끝까지 돌 수
     있었다. ☆ 이제 `tools/check-spinner-watch.py`(검사 103번째)가 **양쪽으로**
     센다: 명단의 항목이 실제로 쓰이는지, 그리고 바람개비마다 끄는 길이 있는지.
     그래서 이 명단은 다시 죽은 이름을 품을 수 없다. */
  var IDS = ['loadingScreen', 'loadingState', 'bdLoading'];
  var WAIT = 12000;   // 느린 회선에서 멀쩡한 화면을 망치지 않을 만큼 넉넉하게
  var done = false;

  function el() {
    for (var i = 0; i < IDS.length; i++) {
      var e = document.getElementById(IDS[i]);
      if (e) return e;
    }
    return null;
  }

  function visible(e) {
    if (!e) return false;
    var s = window.getComputedStyle(e);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    return e.getBoundingClientRect().height > 0;
  }

  function ko() { return document.documentElement.lang !== 'en'; }

  function fail(reason) {
    if (done) return;
    var e = el();
    if (!visible(e)) return;      // 이미 걷혔으면 아무것도 안 한다
    done = true;
    var msgEn = 'We could not load this page. Your network may be blocking it, or the service may be briefly unavailable.';
    var msgKo = '이 화면을 불러오지 못했습니다. 네트워크가 막고 있거나, 서비스가 잠시 응답하지 않는 것일 수 있습니다.';
    var btnEn = 'Try again';
    var btnKo = '다시 시도';
    e.innerHTML = '';
    var wrap = document.createElement('div');
    wrap.style.cssText = 'padding:48px 20px;text-align:center;max-width:36em;margin:0 auto;';
    var icon = document.createElement('i');
    icon.className = 'fas fa-triangle-exclamation';
    icon.setAttribute('aria-hidden', 'true');
    icon.style.cssText = 'font-size:1.5rem;color:#92400e;display:block;margin-bottom:14px;';
    var p = document.createElement('p');
    p.setAttribute('data-en', msgEn);
    p.setAttribute('data-ko', msgKo);
    p.textContent = ko() ? msgKo : msgEn;
    p.style.cssText = 'font-size:0.92rem;line-height:1.75;color:#5d564c;margin:0 0 20px;';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-en', btnEn);
    btn.setAttribute('data-ko', btnKo);
    btn.textContent = ko() ? btnKo : btnEn;
    btn.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;' +
      'min-height:44px;padding:0 22px;border:1px solid #332e27;background:#332e27;color:#fff;' +
      'border-radius:3px;font-size:0.85rem;font-weight:600;cursor:pointer;';
    btn.addEventListener('click', function () { window.location.reload(); });
    wrap.appendChild(icon); wrap.appendChild(p); wrap.appendChild(btn);
    e.appendChild(wrap);
    e.style.display = 'block';
    if (window.applyLangAgain) { try { window.applyLangAgain(); } catch (x) {} }
    if (reason) { try { console.warn('[loading] ' + reason); } catch (x) {} }
  }

  window.archinodeLoadingFailed = function (reason) { fail(reason || 'called'); };

  /* `auth` 가 없으면 콜백이 등록조차 안 된다 — 기다릴 이유가 없다.
     firebase-config.js 가 먼저 돌아 `auth` 를 세우므로, 한 틱 뒤에 본다. */
  function start() {
    if (!el()) return;                       // 로딩 자리가 없는 화면
    setTimeout(function () {
      /* ★ `firebase-config.js` 는 `const auth = ...` 로 선언한다. 최상위 `const` 는
         **전역 렉시컬 환경**에 들어가고 `window` 의 속성이 **되지 않는다** —
         `typeof window.auth` 로 보면 멀쩡한 화면에서도 'undefined' 가 나와
         거짓 실패를 낸다(이 파일을 처음 쓸 때 그렇게 썼다가 고쳤다).
         맨 이름으로 봐야 전역 렉시컬 바인딩까지 보인다. 아직 실행 전이면
         TDZ 라 `typeof` 도 던지므로 try 로 감싼다. */
      var noFb, noAuth;
      try { noFb = (typeof firebase === 'undefined'); } catch (x) { noFb = true; }
      try { noAuth = (typeof auth === 'undefined' || !auth); } catch (x) { noAuth = true; }
      if (noFb) { fail('firebase 가 없다'); return; }
      if (noAuth) { fail('auth 가 없다'); return; }
    }, 1200);
    setTimeout(function () { fail('시간 제한 ' + WAIT + 'ms'); }, WAIT);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();

/* ─────────────────────────────────────────────────────────────────────
 * 저장 실패 감시견 (A-770, 2026-12-01 · 청동 68의 B68-5)
 *
 * 왜 필요한가:
 *   저장 손잡이가 `async` 인데 try/catch 가 없으면, 규칙이 쓰기를 거부해도
 *   **아무 일도 일어나지 않는다** — `await` 가 던지고, 손잡이가 돌려준 약속이
 *   잡히지 않은 채 버려지고, 성공 표시를 켜는 줄에 **닿지 못한다.** 사장님은
 *   「저장」을 눌렀고 화면은 조용하다. 눌렀는지 안 눌렀는지도 알 수 없다.
 *   (실측: 저장소 전체에 `unhandledrejection` 듣는 자리가 **0곳**이었다.
 *    기다리는 Firestore 쓰기 35곳 중 울타리 없는 곳이 5곳 — 청동이 짚은 3곳
 *    외에 admin/dashboard.html·auth/profile.html 도 그랬다. ☆ A-764 의 교훈:
 *    「전수」는 무엇을 셌는지 말해야 한다 — 여기서는 `await` 가 붙은 쓰기다.)
 *
 * 하는 일:
 *   ㄱ. `archinodeSaveFailed(err, '무엇')` — 읽을 수 있는 띠를 띄운다.
 *       **성공 표시(`save-msg`)는 건드리지 않는다.** 건드리면 다음 성공 때
 *       실패 글자가 그대로 보인다(그 자리를 다시 그리는 코드가 없다).
 *   ㄴ. `archinodeSaveClear()` — 저장을 다시 시도할 때 지난 띠를 치운다.
 *   ㄷ. 잡히지 않은 거부를 **듣는다.** 다만 띠는 **Firestore 오류 코드**일 때만
 *       띄운다. 왜 좁히는가: SDK 자체가 막힌 환경(사내 방화벽·광고 차단기,
 *       그리고 **248쪽 브라우저 검사가 도는 컨테이너**)에서는 `firebase is not
 *       defined` 같은 TypeError 가 쏟아진다. 거기에도 띠를 띄우면 멀쩡한 화면을
 *       망치고, 검사가 세는 초점 자리·대비 자리의 **수를 흔든다.** 코드가 없는
 *       거부는 콘솔에만 적는다.
 *   띠는 **부를 때 만든다** — 평소 DOM 에 없으므로 검사가 세는 수를 바꾸지 않는다.
 * ───────────────────────────────────────────────────────────────────── */
(function () {
  /* Firestore 가 쓰는 gRPC 코드들 — 이 중 하나면 「서비스가 거절했다」가 맞다 */
  var FS_CODES = {
    'permission-denied': 1, 'unauthenticated': 1, 'unavailable': 1,
    'failed-precondition': 1, 'resource-exhausted': 1, 'deadline-exceeded': 1,
    'aborted': 1, 'invalid-argument': 1, 'not-found': 1, 'already-exists': 1,
    'out-of-range': 1, 'internal': 1, 'data-loss': 1, 'cancelled': 1,
    'unimplemented': 1
  };

  function ko() { return document.documentElement.lang !== 'en'; }

  function why(err) {
    var c = err && err.code ? String(err.code) : '';
    if (c === 'permission-denied' || c === 'unauthenticated') {
      return [ 'You may not have permission to save this, or your sign-in expired. Sign in again and retry.',
               '이 내용을 저장할 권한이 없거나 로그인이 만료되었습니다. 다시 로그인한 뒤 시도해 주세요.' ];
    }
    if (c === 'unavailable' || c === 'deadline-exceeded') {
      /* ★★ B73-1(청동 73차) → **승리님 결정 2026-12-02: 「말만 고침」.**
         이 띠가 뜬 뒤 **1.5초 안**에 손님이 다시 「저장」을 누르면, 던지기 차단이
         제출을 막는데 `showThrottleNotice()` 의 비키기가 `preventDefault()` **뒤**에
         있어 **까닭을 말하는 글이 하나도 뜨지 않는다.** 화면에 남는 것은 「다시
         시도해 주세요」라고 적힌 이 띠뿐이고, 시킨 대로 눌렀는데 아무 일도
         안 일어난다.
         ☆ 바닥 한 자리의 임자를 다시 정하는 대신(그 길은 승리님이 보류하셨다)
           **띠가 기다릴 시간을 말한다.** 말이 없어도 손님이 알게 되는 것이
           요점이다 — 던지기 차단은 5초다. */
      return [ 'We could not reach the service. Check your connection and retry in a few seconds.',
               '서비스에 닿지 못했습니다. 연결을 확인하고 몇 초 뒤 다시 시도해 주세요.' ];
    }
    /* ★★ B70-1ㄷ(청동 70차) — **시간 제한은 「안 됐다」가 아니라 「모른다」다.**
       `archinodeWithTimeout` 은 `Promise.race` 로 15초에 던지는데, **진 쪽의
       Firestore 쓰기는 취소되지 않는다** — A-010 이 적은 대로 큐에 남아 있다가
       연결이 돌아오면 **그대로 커밋된다.** 그런데 그 오류에는 `code` 가 없어
       아래 기본 갈래로 떨어지고, 띠는 「저장된 것은 없습니다」라고 **거짓말**을
       했다. `permission-denied` 에서는 참이지만 시간 제한에서는 참이라고 보증할
       수 없다. 손님이 그 말을 믿고 다시 누르면 **두 번 저장된다.** */
    if (err && String(err.message || '') === 'ARCHINODE_TIMEOUT') {
      /* ★ B71-13(청동 71차): 여기 마크다운 별표가 있었는데 `p.textContent` 로
         넣으므로 손님 화면에 **별표째로** 보였다. 영문 갈래에는 없어 두 말이
         다른 모양이었다. 이 띠는 공개 쪽에서도 뜬다. */
      return [ 'The service did not answer in time, so we could not confirm whether your '
               + 'change was saved. Reload this page to check before retrying.',
               '서비스가 제때 답하지 않아 저장됐는지 확인하지 못했습니다. '
               + '다시 시도하기 전에 화면을 새로 고쳐 확인해 주세요.' ];
    }
    /* B73-1(승리님 결정): 여기도 「몇 초 뒤」 — 위 갈래와 같은 까닭이다. */
    return [ 'We could not save your change. Nothing was saved — please retry in a few seconds.',
             '변경을 저장하지 못했습니다. 저장된 것은 없습니다 — 몇 초 뒤 다시 시도해 주세요.' ];
  }

  /* 시간 제한이었나 — 부르는 쪽이 「모른다」와 「안 됐다」를 가려 쓸 수 있게. */
  function isTimeout(err) {
    return !!(err && String(err.message || '') === 'ARCHINODE_TIMEOUT');
  }

  /* 「맨 위로」는 띠가 떠 있는 동안만 감춘다 — 치우면 되돌린다. */
  function scrollTopBtn() {
    return document.getElementById('scrollTop');
  }

  /* 띠가 뜬 시각 — 「방금」인지 가리는 데 쓴다. */
  var bannerShownAt = 0;
  var FRESH_MS = 1500;

  /* ★★★ B72-1(청동 72차) — **「새 말이 이긴다」가 틀린 자리가 있었다.**
     A-781 이 `showToast` 머리에 이것을 넣었다. 그런데 B69-1 이 일부러 만든
     흐름이 「`updateDoc` 이 띠를 띄우고 **다시 던진다** → 부르는 자리의 `catch`
     가 `showToast('승인하지 못했습니다')` 를 부른다」였다. 그래서 그 `catch` 가
     **방금 띄운 띠를 같은 틱에 지웠다.** 남는 것은 3초 토스트 한 줄이고, 그 글은
     **「안 됐다」와 「모른다」를 가리지 못한다** — A-770 → B70-1 → A-778 → A-781
     이 네 차례 쌓은 보증이 어드민의 가장 흔한 실패 경로에서 통째로 사라졌다.
     ☆ 규칙을 좁힌다: **같은 사건에 대한 더 모자란 말은 더 자세한 말을 이기지
       못한다.** 방금(1.5초 안) 뜬 띠에는 알림이 **덮어 말하지 않고 비킨다** —
       그릴 자리를 빼앗지도 않는다(가려진 글은 없는 글이니, 안 그리는 쪽이 정직하다).
     ☆☆ 성공 갈래는 `{ onlyStale: true }` 없이 부르므로 **언제나 지운다** —
       B70-3 이 세운 「성공했으면 지운다」는 그대로다.
     돌려주는 값: 치웠거나 애초에 없었으면 true, **비켰으면 false.** */
  function clear(opts) {
    var b = document.getElementById('archinodeSaveBanner');
    if (b && opts && opts.onlyStale && bannerShownAt
        && (Date.now() - bannerShownAt) < FRESH_MS) {
      return false;                    // 방금 뜬 띠 — 덮어 말하지 않는다
    }
    if (b && b.parentNode) b.parentNode.removeChild(b);
    bannerShownAt = 0;
    var st = scrollTopBtn();
    if (st && st.getAttribute('data-ac-hidden') === '1') {
      st.removeAttribute('data-ac-hidden');
      st.style.display = st.getAttribute('data-ac-prev-display') || '';
      st.removeAttribute('data-ac-prev-display');
    }
    return true;
  }

  /* B71-1: 바닥 가운데는 **한 번에 하나**. 띠가 뜨면 그 자리의 다른 알림을 치운다.
     ☆ 치우는 것이 거친 듯해도, 가려서 **읽을 수 없게** 두는 것보다 낫다 —
       가려진 글은 없는 글이고, 치운 글은 적어도 바로 전에 읽혔다. */
  function takeBottomSlot() {
    var pn = document.getElementById('pNoteBox');          // 포털 pNote
    if (pn && pn.parentNode) pn.parentNode.removeChild(pn);
    var tst = document.getElementById('toast');             // 어드민 토스트
    if (tst && tst.classList) tst.classList.remove('show');
    /* ★ B72-3(청동 72차): 주석에 「어드민·공개 토스트」라고 적었는데 **`#toast` 는
       어드민에만 있다**(공개 쪽 전수 0건). 공개 쪽 바닥 가운데의 진짜 주인은
       `#archiFormThrottleNotice` 이고, 그것은 띠와 **같은 자리**이면서 층이
       100010 — **띠보다 위**다. 그래서 치우지 않으면 띠의 윗글을 가린다. */
    var th = document.getElementById('archiFormThrottleNotice');
    if (th && th.parentNode) th.parentNode.removeChild(th);
    /* ★ B72-9(청동 72차): 「맨 위로」는 바닥 **오른쪽**(right:30px, 44px)이고 띠는
       가운데 정렬에 최대 34em 이다. 즉 화면이 넓으면 **애초에 겹치지 않는데**
       폭을 안 보고 늘 감췄다 — 긴 공개 쪽에서 아무 설명 없이 사라졌다.
       겹치는 조건: 띠 폭 W = min(544, vw-24) 가 vw-148 보다 클 때 → vw < 692. */
    var vw = Math.max(document.documentElement.clientWidth || 0, window.innerWidth || 0);
    var st = (vw && vw >= 692) ? null : scrollTopBtn();
    if (st && st.getAttribute('data-ac-hidden') !== '1') {
      st.setAttribute('data-ac-prev-display', st.style.display || '');
      st.setAttribute('data-ac-hidden', '1');
      st.style.display = 'none';
    }
  }

  function show(err, where) {
    clear();
    takeBottomSlot();   /* B71-1 */
    var txt = why(err);
    var b = document.createElement('div');
    b.id = 'archinodeSaveBanner';
    b.setAttribute('role', 'alert');
    /* ★★ B69-2(청동 69차) — **바닥에 뜨는 것은 쿠키 고지를 비켜야 한다.**
       처음 `bottom:20px` 맨값으로 뒀다. 이 저장소는 그 자리를 이미 세 번 고쳤다:
       A-633(층) → A-636(자리) → A-639(짧은 창 울타리). 정본은
       `form-throttle.js:318` 이고 공식은 아래와 같다.
       라이브에서 `--cc-h` 가 324px 까지 간다(cookie-consent.js:199 실측) — 맨값
       20px 짜리 띠는 고지 **안쪽에 완전히 들어가고**, 층이 위라 고지의 「필수만」을
       덮는다. A-636 이 적은 「**거절 쪽만 막히는** 더 나쁜 모양」이다.
       뒤쪽 `calc(100vh - 96px)` 은 A-639 의 울타리 — 비키되 화면을 벗어나지 않게.
       ☆ 네 번째로 같은 결함이 들어온 까닭: check-overlay-layers.py 는 **층만** 본다.
         「바닥에 뜨는 것은 --cc-h 를 쓸 것」을 재는 검사기가 없었다 —
         tools/check-bottom-overlays.py 를 새로 둔다. */
    b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);' +
      /* ★★★ B71-1·B71-8(청동 71차) — **기하로는 풀 수 없다.**
         B70-2 는 어드민 토스트(bottom:24px)를 비키려고 띠를 84px 로 올렸다.
         그런데 84px 에는 **둘이 더 있었다**:
           · 포털 `pNote`(bottom:96px, z 9998) — 띠 높이가 최소 72px 이라
             84~156px 을 차지해 pNote(96~147px)를 **통째로 삼켰다.** 가장 나쁜
             길은 B70-1ㄴ 이 만든 잠금 안내다 — 「새로 고친 뒤 다시 시도해
             주세요」가 **띠 뒤에 가려 한 글자도 안 보였다.**
           · `style.css:620` `body .scroll-top { bottom: 84px }` — **하필 그 자리**다.
         ☆☆ 그리고 이 저장소는 **그 좌표를 이미 적어 두었다.** A-435:
           「A-411 에서 배지를 피하려고 올린 84px 자리가 하필 배너 한가운데다 —
            화면에 고정 요소가 셋인데 **둘만 보고 자리를 정했다.**」
           B70-2 도 둘(띠·어드민 토스트)만 보고 84px 을 골랐다. **같은 좌표에서
           같은 잘못을 두 번 했다.**
         ☆☆☆ 그래서 자리를 옮기는 대신 **규칙을 바꾼다**: 바닥 가운데는
           **한 번에 하나만** 쓴다. 띠는 정본 자리(form-throttle.js 와 같은 꼴)로
           돌아오고, 뜰 때 다른 바닥 알림을 치우고 「맨 위로」를 감춘다. 반대로
           다른 알림이 뜰 때는 띠를 치운다 — **새 말이 이긴다.**
           기하로 비키려 하면 네 번째 요소가 생길 때 또 틀린다. */
      'bottom:min(calc(24px + var(--cc-h, 0px)), calc(100vh - 96px));' +
      /* 층 규약 — ★ B70-8(청동 70차): 전에 「토스트 100010」 한 줄로 적었는데
         그것은 **공개 쪽 하나의 사실**이다(form-throttle.js:324). 실제로는
         「토스트」가 세 자리에서 세 층이다:
           공개   form-throttle.js   100010  (모달 위)
           어드민 admin/admin.css     2000   (띠보다 **아래**)
           포털   portal-ui.js pNote  9998   (고지보다도 아래)
         이 띠는 세 곳 **모두**에서 뜨므로, 한 쪽의 사실을 규약으로 적으면
         다음 사람이 그것을 근거로 층을 정한다 — B70-2 가 그 어긋남의 결과였다.
         모달 100001 이상 > 머리글 100000 > 쿠키 고지 99999 는 전역 규약이다.
         ★ 처음 99999 로 두었다가 check-overlay-layers.py 가 울었다 — 쿠키 고지와
           같은 층이고 머리글 **아래**였다.
         ★ 왜 모달보다 위인가: 어드민의 승인·반려 모달에서 저장이 실패하면 모달은
           **열린 채로 남는다**(B69-1 을 고친 뒤의 동작 — 적어 둔 반려 사유를
           지우지 않으려고 그렇게 한다). 그때 띠가 모달 아래 있으면 안 보인다.
           ☆ 처음 이 까닭에 `saveReviewStatus` 를 적었는데 **그 함수는 띠를 부르지
             않는다**(모달 안 #rvStatusErr 에 제 방식으로 적는다 — 청동 69차 B69-5).
             까닭을 맞는 자리로 고쳐 적었다. */
      'z-index:100002;max-width:min(34em,calc(100vw - 24px));box-sizing:border-box;' +
      'display:flex;align-items:flex-start;gap:12px;padding:14px 16px;' +
      'background:#fef2f2;border:1px solid #b91c1c;border-radius:4px;' +
      'box-shadow:0 6px 24px rgba(0,0,0,0.14);';
    var ic = document.createElement('i');
    ic.className = 'fas fa-triangle-exclamation';
    ic.setAttribute('aria-hidden', 'true');
    ic.style.cssText = 'color:#7f1d1d;margin-top:2px;flex:none;';
    var p = document.createElement('p');
    p.setAttribute('data-en', txt[0]);
    p.setAttribute('data-ko', txt[1]);
    p.textContent = ko() ? txt[1] : txt[0];
    p.style.cssText = 'margin:0;font-size:0.88rem;line-height:1.7;color:#7f1d1d;flex:1 1 auto;';
    var x = document.createElement('button');
    x.type = 'button';
    x.setAttribute('data-en', 'Dismiss');
    x.setAttribute('data-ko', '닫기');
    x.setAttribute('aria-label', ko() ? '닫기' : 'Dismiss');
    x.textContent = ko() ? '닫기' : 'Dismiss';
    x.style.cssText = 'flex:none;min-height:44px;padding:0 14px;border:1px solid #7f1d1d;' +
      'background:#fff;color:#7f1d1d;border-radius:3px;font-size:0.82rem;font-weight:600;cursor:pointer;';
    x.addEventListener('click', clear);
    b.appendChild(ic); b.appendChild(p); b.appendChild(x);
    document.body.appendChild(b);
    bannerShownAt = Date.now();
    if (window.applyLangAgain) { try { window.applyLangAgain(); } catch (e) {} }
    try { x.focus({ preventScroll: true }); } catch (e) {}
    try {
      console.error('[save] ' + (where || '?') + ' — ' +
                    ((err && (err.code || err.message)) || err));
    } catch (e) {}
  }

  window.archinodeSaveFailed = show;
  window.archinodeSaveClear = clear;
  window.archinodeIsTimeout = isTimeout;   /* B70-1 */

  /* ★★ B69-4(청동 69차) — **오프라인 쓰기는 거부되지 않는다.**
     A-010(2026-11-03)이 실측으로 적어 둔 성질: 「Firestore 쓰기는 오프라인·연결
     불안정 시 **reject 없이 큐에서 무한 대기**한다」. 거부가 없으면 `catch` 도
     전역 그물도 못 탄다 — 즉 A-770 이 고치려 한 「조용한 저장」의 **절반이
     그대로 남아 있었다.** 띠도 성공 표시도 안 뜨므로 화면은 전과 똑같이 조용하다.

     공개 쪽들은 이미 `archinodeWithTimeout` 으로 이것을 막고 있었다 — 그런데
     그 함수가 **8개 파일에 사본**으로 있고(index.html·magazine.html·
     list-your-brand.html·trend-report.html·products/view.html·
     request-consultation.html·sourcing-inquiry.html·brand-portal/article-editor.js),
     A-770 이 감싼 세 쪽(어드민·내 계정·포털)에는 **하나도 없었다.**
     여기 정본을 둔다. 사본 8개를 이 하나로 모으는 일은 따로 한다(빚을 대장에 적었다).
     ☆ 던지는 오류에 `code` 가 없으므로 **전역 그물은 띠를 띄우지 않는다**(코드로
       좁혀 뒀다). 그래서 부르는 자리가 제 손으로 `archinodeSaveFailed` 를 불러야
       한다 — 다섯 자리가 그렇게 한다. */
  window.ARCHINODE_SAVE_TIMEOUT_MS = 15000;
  window.archinodeWithTimeout = function (promise, ms) {
    var limit = ms || window.ARCHINODE_SAVE_TIMEOUT_MS;
    return Promise.race([
      promise,
      new Promise(function (_, reject) {
        setTimeout(function () { reject(new Error('ARCHINODE_TIMEOUT')); }, limit);
      })
    ]);
  };

  /* 마지막 그물. 코드가 없는 거부는 **콘솔에만** — 위 주석의 ㄷ 참고. */
  window.addEventListener('unhandledrejection', function (ev) {
    var err = ev && ev.reason;
    try { console.error('[unhandled] ', err); } catch (e) {}
    var c = err && err.code ? String(err.code) : '';
    if (FS_CODES[c]) show(err, 'unhandledrejection');
  });
})();
