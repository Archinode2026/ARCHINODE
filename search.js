// ═══════════════════════════════════════════════════════════
// ARCHINODE Search System
// ═══════════════════════════════════════════════════════════

(function() {
  var searchData = null;
  var searchInput = null;
  var resultsContainer = null;
  var isLoaded = false;
  /* A-746: 어느 자료를 못 읽었는지 — 비어 있으면 전부 읽힌 것이다.
     ★ **다른 선언들과 같은 자리에 둔다.** 처음에는 `renderResults` 바로 앞에
       뒀는데, `var` 는 선언만 끌어올리고 **대입은 안 끌어올린다** — 초기화가
       그 줄보다 먼저 돌면 `undefined.push` 로 터진다. 지금 호출 순서로는
       안 터지지만(300행에서 부른다), 선언 위치에 기대는 코드는 순서가 바뀌는
       날 조용히 깨진다. */
  var searchDegraded = [];
  var brandIndex = null; // Firestore 승인 브랜드 목록 캐시 (A-072: 정적 search-index.json엔 brand 타입이 없음)
  var brandIndexLoading = false;
  var productIndex = null;        // A-511: Firestore 승인 제품 목록 캐시
  var productIndexLoading = false;
  var badItemWarned = false;

  // ─────────────────────────────────────────────────────────────────────────
  // A-397(2026-11-09): 검색이 227 페이지에서 통째로 죽어 있었다.
  //
  // `list-your-brand.html:783` 은 카테고리를 체크박스로 받아
  // `category: [...].map(cb => cb.value)` 로 **항상 배열**로 저장한다.
  // 그런데 아래 search() 는 `(item.category || '').toLowerCase()` 로
  // **문자열을 전제**했다. 배열은 truthy 라 `|| ''` 를 통과하고
  // `.toLowerCase` 가 없어 예외가 던져진다. 그 예외가 search() 밖으로
  // 나가 renderResults 가 영영 안 불리고 **화면이 빈 채로 남았다** —
  // 「결과 없음」조차 안 떴다. 승인 브랜드 3곳 중 한 곳이 배열이면
  // 사이트 전체 검색이 멈춘다.
  //
  // 배열은 잘못된 데이터가 아니라 **신청서가 설계대로 넣은 모양**이다.
  // 그래서 데이터를 고치는 게 아니라 **읽는 쪽이 어떤 모양이든 받도록** 한다.
  // ─────────────────────────────────────────────────────────────────────────
  function text(v, sep) {
    if (v === null || v === undefined) return '';
    if (Array.isArray(v)) {
      return v.filter(function(x) { return x !== null && x !== undefined && x !== ''; })
              .map(function(x) { return text(x, sep); })
              .join(sep === undefined ? ' ' : sep);
    }
    if (typeof v === 'string') return v;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return '';   // 객체·함수는 검색어로 쓸 것이 없다
  }

  // ─────────────────────────────────────────────────────────────────────────
  // A-442(2026-11-10): 화면에는 「욕실 · 마감재」로 보여주면서 검색은 **영문만** 봤다.
  //
  // 브랜드 색인의 category 는 영문 값(Bathroom…)뿐이라, 한글로 「마감재」를 치면
  // 그 브랜드는 점수가 **0**이었다. brands.html 카드가 `욕실 · 마감재` 로 보여주는
  // 바로 그 말로는 찾을 수 없었다 — A-424 · A-438 과 같은 계열(번역은 했는데
  // 동작은 영문만 본다).
  //
  // 대응표를 **네 번째로 베끼지 않는다.** search-index.json 의 category 항목 10개가
  // 이미 name_en · name_ko 를 들고 있고, 그 값의 정본은 카테고리 페이지의 두 언어
  // h1 이다(A-407 이 그 정본과 세 사본을 맞춰 보는 검사다). 거기서 뽑아 쓰면
  // 사본이 늘지 않고 어긋날 수도 없다.
  // ─────────────────────────────────────────────────────────────────────────
  var catKoCache = null;
  function catKoMap() {
    if (catKoCache) return catKoCache;
    var m = {};
    var n = 0;
    if (searchData && searchData.length) {
      for (var i = 0; i < searchData.length; i++) {
        var it = searchData[i];
        if (it && it.type === 'category' && it.name_en && it.name_ko) {
          m[String(it.name_en).toLowerCase()] = String(it.name_ko);
          n++;
        }
      }
      if (n) catKoCache = m;   // 색인을 실제로 읽은 뒤에만 캐시한다
    }
    return m;
  }

  // 영문 카테고리(배열이든 쉼표 문자열이든)를 한글로. 대응표에 없는 값은 **그대로 남긴다**
  // — 모르는 값을 지우면 검색이 조용히 좁아진다(A-311 과 같은 약속).
  function catKo(v) {
    var m = catKoMap();
    var parts = Array.isArray(v) ? v : text(v, ',').split(',');
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var one = text(parts[i]).trim();
      if (!one) continue;
      out.push(m[one.toLowerCase()] || one);
    }
    return out.join(', ');
  }

  function lc(v) { return text(v).toLowerCase(); }

  // Determine base path relative to current page
  /* ────────────────────────────────────────────────────────────────────────
     A-468(2026-11-11): 전에는 폴더 이름을 **나열**했다 — categories · magazine ·
     brands · brand-portal · admin · auth. 나열에서 빠진 폴더는 깊이 0 으로 계산돼
     색인을 **자기 폴더에서** 찾다가 404 를 맞았다.

     빠진 폴더가 둘 있었다: **`/products/` 와 `/trend-report/`**.
     그래서 제품 상세와 브랜드 매거진 글에서 `search-index.json` 이 404 →
     A-353 의 「실패해도 콜백은 부른다」 처방대로 빈 배열로 넘어가 **정적 항목
     220개가 통째로 사라졌다**. 화면에는 「검색 결과가 없습니다」만 떴다.
     게다가 결과 링크도 같은 basePath 를 쓰므로, 브랜드 결과 하나가 떠도
     `/products/brands/view.html?id=oska`(404) 로 갔다 — 실측으로 확인.

     폴더 이름을 더 적는 것은 같은 결함을 또 심는 것이다(다음에 폴더가 생기면
     또 빠진다). **폴더를 센다.** 마지막 조각은 파일 이름이거나 빈 문자열이고
     첫 조각은 항상 빈 문자열이므로, 그 둘을 뺀 나머지가 폴더 깊이다.
       `/`                            → ['','']                       → 0
       `/index.html` · `/about`       → ['','index.html']             → 0
       `/products/view.html` · `/products/view` → 3조각              → 1
       `/categories/bathroom/x.html`  → 4조각                         → 2
       `/categories/bathroom/`        → ['','categories','bathroom',''] → 2
     확장자 없는 「예쁜 주소」도 이 사이트에서 200 으로 열리므로(실측) 깊이 계산은
     `.html` 여부를 보지 않는다. `category-products.js` 의 같은 함수도 결과가
     일치해야 한다 — `tools/test-basepath.js` 가 두 사본을 맞춰 본다.
     ──────────────────────────────────────────────────────────────────────── */
  function getBasePath() {
    /* A-473(브론즈 29차 ⑥⑦): 조각을 그냥 세면 **겹슬래시에서 한 단 더** 올라갔다
       (`//products/view.html` · `/products//view.html` → `../../`).
       파일 이름을 떼어 **폴더 부분만** 보고, 빈 조각을 뺀 개수를 센다. */
    var dir = window.location.pathname.replace(/[^/]*$/, '');
    var depth = dir.split('/').filter(function (x) { return !!x; }).length;
    var prefix = '';
    for (var i = 0; i < depth; i++) prefix += '../';
    return prefix;
  }

  // Load search index
  function loadSearchIndex(callback) {
    if (searchData) { callback(); return; }
    var basePath = getBasePath();
    var xhr = new XMLHttpRequest();
    xhr.open('GET', basePath + 'search-index.json', true);
    /* A-353(2026-11-06): 전에는 **세 갈래가 모두 콜백을 버렸다** — 파싱 실패 · 200 이 아닌 응답 ·
       네트워크 오류. 그러면 loadAllIndexes 가 다음 단계(loadBrandIndex)에 못 가고
       renderResults 가 **영영 안 불린다.** 사용자는 타이핑해도 아무 반응이 없다 —
       「결과가 없습니다」조차 안 뜬다. 조용한 실패 그 자체다.
       같은 파일의 loadBrandIndex 는 실패해도 `brandIndex = []; callback();` 으로
       **제대로 넘긴다** — 한 파일 안에서 두 함수가 같은 상황을 다르게 다루고 있었다.
       여기도 같은 약속으로 맞춘다: 색인이 없으면 빈 배열로 두고 콜백은 반드시 부른다.
       그러면 검색은 브랜드(Firestore)만으로라도 돌고, 안 되면 「결과가 없습니다」가 뜬다.
       (브론즈 11차 발견. 재현 조건은 search-index.json 이 404/500 이거나 끊길 때 —
        A-285 에서 _redirects 가 이 파일을 막았다면 정확히 이 증상이었다.) */
    function giveUp(why) {
      console.warn('[search] 색인을 못 읽었습니다 — 브랜드 검색만으로 진행합니다:', why);
      /* A-746(브론즈 65차 B65-3, 2026-11-29): **어느 자료가 죽었는지 기억한다.**
         A-353 은 「얼어붙지 않게」를 고쳤다(실패 경로가 콜백을 안 불러 검색창이
         영원히 조용해졌다). 그것은 맞게 고쳐졌다. 그런데 **「실패를 손님에게
         알려 줄지」는 그때 묻지 않았다** — 색인이 404 든, Firestore 가
         `permission-denied` 든, 손님이 오프라인이든, 읽는 글자는 「검색 결과가
         없습니다」 하나였다. 「없다」와 「못 봤다」가 한 문장이었다.
         같은 저장소가 다른 두 쪽에서는 이 둘을 가른다 — A-157(`trend-report`)과
         `brands.html:580`. **한국 손님이 가장 먼저 쓰는 화면**만 안 갈랐다. */
      searchDegraded.push('index');
      if (!searchData) { searchData = []; isLoaded = true; }
      callback();
    }
    xhr.onload = function() {
      if (xhr.status !== 200) { giveUp('HTTP ' + xhr.status); return; }
      /* ★★★ A-830: `callback()` 은 **try 밖에** 있어야 한다.
         안에 있던 동안 생긴 일(2026-12-03 라이브 실측, 매거진 131쪽 + 비밀번호
         재설정 = 132쪽): `callback()` → `loadBrandIndex()` → `db.collection()` 이
         `db === null` 에서 **동기로 TypeError** 를 던졌고, 그 예외가 이 `catch` 로
         올라와 **「파싱 실패」로 잘못 진단**됐다. 색인은 93,450자를 멀쩡히 읽어
         `JSON.parse` 도 성공한 상태였다 — **죄 없는 자리를 범인으로 적은 것이다.**
         게다가 `giveUp` 이 `callback()` 을 **두 번째로** 부르고, 그 두 번째가
         `catch` 밖이라 TypeError 가 **잡히지 않고 새어 나갔다**. 둘 다 터지는 바람에
         `renderResults` 가 한 번도 안 불려 **첫 검색의 가리개가 통째로 비었다** —
         결과도, 「결과가 없습니다」도, 오류도 없었다.
         ☆ 배운 것: **`try` 가 뜻한 것보다 많이 감싸고 있었다.** 감싸려던 것은
         `JSON.parse` 하나인데, 그 안에 콜백 전체(=검색기 나머지 전부)가 들어 있었다.
         A-822(막는 자를 면제 뒤에 두면 막지 못한다)와 같은 결의 잘못이다. */
      try {
        searchData = JSON.parse(xhr.responseText);
        isLoaded = true;
      } catch(e) {
        giveUp('파싱 실패: ' + e.message);
        return;
      }
      callback();
    };
    xhr.onerror = function() { giveUp('네트워크 오류'); };
    xhr.ontimeout = function() { giveUp('시간 초과'); };
    xhr.send();
  }

  // Load live brand index from Firestore (approved brands only).
  // search-index.json has no 'brand' entries since the site moved brand
  // pages from static files to Firestore-driven brands/view.html?id=slug,
  // so brand name search is served from this live query instead.
  function loadBrandIndex(callback) {
    if (brandIndex !== null) { callback(); return; }
    if (brandIndexLoading) {
      // Another call is already loading; wait briefly then proceed with whatever we have.
      setTimeout(function() { callback(); }, 300);
      return;
    }
    /* ★★ A-830: `typeof db === 'undefined'` 는 **null 을 못 거른다**
       (`typeof null === 'object'`). `firebase-config.js:42` 가 A-056 이후로
       Firestore SDK 가 안 실린 쪽에서 `db = null` 을 넣으므로, 이 방어막은
       **그 쪽에서 한 번도 걸리지 않았다** — 132쪽이 그 쪽이다. `!db` 로 바꾼다. */
    if (typeof firebase === 'undefined' || !db || !window.archiBrandGate) {
      // Firebase not loaded on this page; degrade gracefully with no brand results.
      // A-695: 브랜드 색인도 이제 문을 거쳐 읽으므로 문이 없으면 같이 물러난다.
      /* ★★ A-830: **조용히 물러나지 않는다.** 이 길로 오는 132쪽에서 손님이
         「teckell」을 치면 브랜드·제품은 구조적으로 0건인데 화면은 「검색 결과가
         없습니다」라고 말했다 — A-746 이 없앤 **「없다 vs 못 봤다」** 가 여기
         그대로 있었다. 다만 까닭이 **일시적 실패와 다르다**: 연결 문제가 아니라
         이 쪽에 Firestore 가 안 실린 것이어서, 「다시 시도해 주세요」는 **틀린
         안내**다(다시 쳐도 영원히 같다). 그래서 사유를 따로 적어 문구를 가른다. */
      searchDegraded.push('no-firestore');
      brandIndex = [];
      callback();
      return;
    }
    brandIndexLoading = true;
    /* A-695: 전에는 여기서 직접 읽었다. 이제 문(brand-gate.js)과 **같은 읽기**를
       나눠 쓴다 — 제품 색인도 승인 브랜드 명단이 필요한데, 따로 읽으면 같은
       자료를 두 번 읽게 된다. 문이 한 번 읽어 두고 둘이 쓴다. */
    window.archiBrandGate.approvedBrands(db).then(function(cached) {
      var snapshot = { forEach: function (f) { cached.docs.forEach(f); } };
      var list = [];
      snapshot.forEach(function(doc) {
        var b = doc.data();
        if (!b.brandName || !b.slug) return;
        list.push({
          type: 'brand',
          name_en: text(b.brandName),
          name_ko: text(b.brandName),
          desc_en: '',
          desc_ko: '',
          parent_en: '',
          parent_ko: '',
          country: text(b.country),
          category: text(b.category, ', '),
          url: 'brands/view.html?id=' + encodeURIComponent(text(b.slug))
        });
      });
      brandIndex = list;
      brandIndexLoading = false;
      callback();
    }).catch(function(err) {
      console.warn('Failed to load brand index:', err);
      searchDegraded.push('brands');   // A-746
      brandIndex = [];
      brandIndexLoading = false;
      callback();
    });
  }

  /* ── A-511(브론즈 34차 N34-1): 검색창은 「브랜드, **제품**, 디자이너 검색」이라고
     적혀 있었는데 **제품은 한 번도 찾아진 적이 없다.** 정적 색인에는 제품이 없고
     (카테고리·소분류·기사·페이지뿐), 라이브로 읽는 것은 브랜드뿐이었다.
     「E5 Product」를 쳐도 0건이 나온다 — 없어서가 아니라 **보지 않아서**다.
     브랜드와 같은 방식으로 승인된 제품을 읽는다. */
  function loadProductIndex(callback) {
    if (productIndex !== null) { callback(); return; }
    if (productIndexLoading) { setTimeout(function() { callback(); }, 300); return; }
    /* A-695: 문이 안 실린 쪽에서는 **제품을 아예 안 건다.** 그냥 통과시키면
       내려간 브랜드의 물건을 전시하게 되고, 터지게 두면 검색 전체가 죽는다.
       모를 때는 안 거는 쪽이 맞다 — brand-gate.js 가 적은 것과 같은 판단.
       (tools/check-brand-gate.py 가 「안 실린 쪽이 없는지」를 지킨다. 이 보호막은
        그 검사가 놓쳤을 때를 위한 것이다.) */
    if (!window.archiBrandGate) {
      console.warn('search: brand-gate.js 가 없어 제품 결과를 끈다 (A-695)');
      productIndex = [];
      productIndexLoading = false;
      callback();
      return;
    }
    /* A-830: 같은 잘못이 제품 색인에도 있었다 — `db === null` 이면
       `db.collection('products')` 가 `Promise.all` 배열을 만드는 중에 터진다.
       사유는 브랜드 쪽에서 이미 적었으므로 여기서 또 적지 않는다(중복 방지). */
    if (typeof firebase === 'undefined' || !db) {
      productIndex = [];
      callback();
      return;
    }
    productIndexLoading = true;
    /* ── A-695 ─────────────────────────────────────────────────────────────
       여기가 **문을 안 지나던 다섯째 길**이었다. A-688 이 분류 쪽·제품 상세에
       문을 달았는데 검색은 빼먹었다. 그래서 내려간 브랜드의 제품이 검색에
       그 브랜드 이름을 달고 걸렸고, 누르면 제품 상세가 「찾을 수 없습니다」를
       띄웠다 — **문을 반만 달아 전에 없던 막다른 길을 만든 것**이다.
       고치기 전에는 적어도 길이 이어져는 있었다.
       범위가 컸다: `search.js` 는 235쪽에서 도는데 문은 80쪽에만 있었다. */
    Promise.all([
      db.collection('products').where('status', '==', 'approved').get(),
      window.archiBrandGate.approvedBrandIds(db)
    ]).then(function(both) {
      var snapshot = both[0];
      var approved = both[1];
      var list = [];
      snapshot.forEach(function(doc) {
        var p = doc.data();
        if (!p.name || !p.slug) return;
        /* 주인이 내려간 물건은 안 건다 (A-688 의 약속) */
        if (!window.archiBrandGate.keepLive([p], approved).length) return;
        list.push({
          type: 'product',
          /* 제품 이름은 브랜드가 한 가지로 적는다 — 두 언어 판이 없다.
             없는 번역을 지어내지 않고 같은 이름을 양쪽에 둔다. */
          name_en: text(p.name),
          name_ko: text(p.name),
          desc_en: text(p.materials),
          desc_ko: text(p.materials),
          /* 부제로 브랜드 이름을 보여 준다 — 같은 이름의 제품이 여럿일 때
             어느 브랜드 것인지가 손님이 묻는 첫 질문이다(A-449 와 같은 까닭). */
          parent_en: text(p.brandName),
          parent_ko: text(p.brandName),
          country: '',
          category: text(p.category, ', '),
          url: 'products/view.html?id=' + encodeURIComponent(text(p.slug))
        });
      });
      productIndex = list;
      productIndexLoading = false;
      callback();
    }).catch(function(err) {
      console.warn('Failed to load product index:', err);
      searchDegraded.push('products');   // A-746
      productIndex = [];
      productIndexLoading = false;
      callback();
    });
  }

  // Load the static index and the live brand/product indexes, then run callback once.
  function loadAllIndexes(callback) {
    loadSearchIndex(function() {
      loadBrandIndex(function() {
        loadProductIndex(callback);
      });
    });
  }

  /* 한 번에 보여 주는 줄 수. 12 는 가리개 높이에 맞춘 값이고, 넘치는 줄이
     있다는 사실은 `renderResults` 가 아래에 적어 준다. */
  var MAX_RESULTS = 12;

  // Search function
  function search(query) {
    if (!searchData || !query) return [];
    var q = query.toLowerCase().trim();
    if (q.length < 1) return [];

    var results = [];
    var basePath = getBasePath();
    var combined = searchData.concat(brandIndex || []).concat(productIndex || []);

    for (var i = 0; i < combined.length; i++) {
      // A-397: 항목 하나 때문에 검색 전체가 멈추던 것을 막는다. lc() 로 이미
      //        모양 문제는 없어졌지만, 색인은 밖에서 들어오는 데이터다 —
      //        한 줄이 나쁘면 그 줄만 건너뛰고 나머지는 찾아 준다.
      try {
      var item = combined[i];
      var score = 0;
      var nameEn = lc(item.name_en);
      var nameKo = lc(item.name_ko);
      var descEn = lc(item.desc_en);
      var descKo = lc(item.desc_ko);
      var parentEn = lc(item.parent_en);
      var parentKo = lc(item.parent_ko);
      var country = lc(item.country);
      var category = lc(item.category);
      var categoryKo = lc(catKo(item.category));   // A-442

      // Exact name match (highest priority)
      if (nameEn === q || nameKo === q) {
        score = 100;
      }
      // Name starts with query
      else if (nameEn.indexOf(q) === 0 || nameKo.indexOf(q) === 0) {
        score = 80;
      }
      // Name contains query
      else if (nameEn.indexOf(q) !== -1 || nameKo.indexOf(q) !== -1) {
        score = 60;
      }
      // Description/parent/country contains query
      else if (descEn.indexOf(q) !== -1 || descKo.indexOf(q) !== -1) {
        score = 40;
      }
      else if (parentEn.indexOf(q) !== -1 || parentKo.indexOf(q) !== -1) {
        score = 30;
      }
      // A-442: 카테고리 일치를 country 에서 떼어내 50점으로 올렸다(한글 이름도 본다).
      //   전에는 둘이 한 묶음 20점이었고, 브랜드는 20+5=25점이라 **12개 자르기에서
      //   늘 떨어졌다.** 실측: 「Finishes」로 검색하면 카테고리 페이지(104) ·
      //   이름에 든 서브카테고리(63) · 기사(42) 가 자리를 다 먹었다. 카테고리 이름으로
      //   검색한 사람이 찾는 것은 **그 카테고리에 속한 브랜드**이므로, 설명(40) 위
      //   이름 일부 일치(60) 아래인 50 에 둔다.
      else if (category.indexOf(q) !== -1 || categoryKo.indexOf(q) !== -1) {
        score = 50;
      }
      else if (country.indexOf(q) !== -1) {
        score = 20;
      }

      // Type priority boost
      if (score > 0) {
        if (item.type === 'brand') score += 5;
        else if (item.type === 'category') score += 4;
        else if (item.type === 'subcategory') score += 3;
        // A-349: 여기도 색인에 없는 'magazine' 을 보고 있었다 — 그래서 기사 130편이
        //        타입 가점을 **하나도 못 받고** 브랜드·카테고리 아래로 밀렸다.
        else if (item.type === 'article') score += 2;

        results.push({
          item: item,
          score: score,
          url: basePath + text(item.url)
        });
      }
      } catch (e) {
        if (!badItemWarned) {
          badItemWarned = true;
          console.warn('검색 색인의 항목 하나를 건너뛴다 (A-397):', e && e.message, combined[i]);
        }
      }
    }

    // Sort by score descending
    results.sort(function(a, b) { return b.score - a.score; });
    /* A-509: 전에는 **말 없이 12개에서 잘랐다.** 「bath」를 치면 12줄이 뜨는데
       그게 전부인지 앞 12개인지 화면 어디에도 없었다 — 손님은 더 있는 줄 모르고
       찾기를 그만둔다. 자른 줄 수를 배열에 달아 보내 화면이 말하게 한다.
       (A-506 과 같은 결의 결함이다 — 끊었으면 끊었다고 말해야 한다.) */
    var top = results.slice(0, MAX_RESULTS);
    top.total = results.length;
    return top;
  }

  // Get type label
  function getTypeLabel(type, lang) {
    var labels = {
      category: { en: 'Category', ko: '카테고리' },
      subcategory: { en: 'Subcategory', ko: '서브카테고리' },
      brand: { en: 'Brand', ko: '브랜드' },
      product: { en: 'Product', ko: '제품' },
      // A-349(2026-11-06): A-348 이 *.html 만 쓸어서 이 파일이 통째로 비껴갔다.
      // 헤더·푸터는 「Korean Articles」인데 검색 결과 라벨만 「Magazine」이면 한 화면에서 이름이 갈린다.
      magazine: { en: 'Korean Articles', ko: '매거진' },
      article: { en: 'Korean Articles', ko: '매거진' },      // A-073: 인덱스는 article로 저장, 표시는 섹션 이름
      'trend-report': { en: 'Brand Articles', ko: '브랜드 아티클' },
      page: { en: 'Page', ko: '페이지' }
    };
    var l = labels[type] || { en: type, ko: type };
    return lang === 'ko' ? l.ko : l.en;
  }

  // Get type icon
  function getTypeIcon(type) {
    var icons = {
      category: 'fas fa-th-large',
      subcategory: 'fas fa-tag',
      brand: 'fas fa-building',
      product: 'fas fa-cube',
      magazine: 'fas fa-newspaper',
      article: 'fas fa-newspaper',
      'trend-report': 'fas fa-chart-line',
      page: 'fas fa-file'
    };
    return icons[type] || 'fas fa-link';
  }

  // Render results
  // A-167: 색인(search-index.json)의 계약은 '평문' 이다. innerHTML 로 넣으므로
  // 출력할 때 한 번 이스케이프해야 한다. 이게 없으면 색인 값의 마크업이 그대로
  // 실행되고(주입), 반대로 색인에 엔티티가 들어 있으면 두 겹이 되어 화면에 찍힌다.
  // 색인을 만드는 scripts/make_search_index.py 가 unescape 로 평문을 보장한다.
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ── A-402(2026-11-09): 검색 결과가 보는 사람 언어를 안 따랐다 ─────────────
     전에는 `localStorage.getItem('archinode-lang')` **하나만** 봤다. 그런데 그
     키는 `lang.js:232` 에서 **사용자가 언어 단추를 직접 눌렀을 때만** 저장된다.
     한국 IP 로 들어와 한국어로 칠해진 방문자나(A-359 의 IP 판정),
     브라우저 언어로 한국어가 된 방문자는 **그 키가 아예 없다** — 그래서
     `|| 'en'` 으로 떨어져 **한국어 화면인데 검색 결과만 영어**로 떴다.
     화면의 현재 언어를 아는 정본은 `document.documentElement.lang` 이다
     (`lang.js:319` 가 세운다). 그걸 먼저 보고, 없으면 저장된 선택,
     그다음 영어로 떨어진다. `localStorage` 는 사생활 모드에서 던질 수
     있으므로 `lang.js:34` 처럼 감싼다.
     ── 같은 종류의 결함을 A-347 에서 한 번 고쳤다: 「목록이 보는 사람 언어를
        안 따른다」. 그때 이 파일은 세지 않았다. */
  function currentLang() {
    var l = document.documentElement.lang;
    if (l === 'ko' || l === 'en') return l;
    try {
      var saved = localStorage.getItem('archinode-lang');
      if (saved === 'ko' || saved === 'en') return saved;
    } catch (e) {}
    return 'en';
  }

  function renderResults(results) {
    if (!resultsContainer) return;
    var lang = currentLang();

    if (results.length === 0) {
      var q = searchInput ? searchInput.value.trim() : '';
      if (q.length > 0) {
        /* A-746: 못 본 자료가 있으면 **「없다」고 말하지 않는다.** 없는 것과
           못 본 것은 손님에게 완전히 다른 뜻이다 — 「없다」를 읽으면 다시
           찾아보지 않는다. 다시 시도할 길을 주고, 대안 길(소싱 문의)도 준다. */
        /* ★ A-830: 까닭에 따라 **다른 말을 한다.** `no-firestore` 는 이 쪽이
           브랜드·제품을 아예 못 읽는 경우(매거진 기사 등 132쪽)로, 다시 시도해도
           바뀌지 않는다 — 그래서 되풀이를 권하지 않고 **되는 자리로 보낸다.** */
        /* ★★ A-833(브론즈 78차 중-4): 위 A-746 주석은 「다시 시도할 길을 주고,
           **대안 길(소싱 문의)도 준다**」고 적어 두었는데 **어느 갈래에도 그
           링크가 없었다** — 주석이 코드보다 앞서 있었다. 세 갈래 모두에 넣는다.
           ☆ 자재를 찾아 들어온 사람에게 0건은 막다른 길이다. 소싱 문의는 A-510 이
             카테고리 빈 자리에 세운 바로 그 대안이고, 같은 문구를 쓴다.
           ☆☆ 경로는 `getBasePath()` 를 쓴다 — 이 파일은 깊이가 다른 232쪽에서
             실리므로 상대 주소를 손으로 적으면 깊은 쪽에서 죽는다(A-468). */
        var sb = getBasePath();
        var ask = '<p class="search-no-results-alt"><a href="' + sb + 'sourcing-inquiry.html">' +
          (lang === 'ko' ? '찾으시는 자재를 알려 주세요 &rarr;'
                         : 'Tell us what you are looking for &rarr;') +
          '</a></p>';
        if (searchDegraded.indexOf('no-firestore') !== -1) {
          resultsContainer.innerHTML = '<div class="search-no-results" role="alert">' +
            (lang === 'ko'
              ? '이 쪽에서는 <strong>카테고리만</strong> 검색됩니다. ' +
                '브랜드·제품을 찾으시려면 <a href="' + sb + 'index.html">홈에서 검색</a>해 주세요.'
              : 'This page searches <strong>categories only</strong>. ' +
                'To find brands and products, <a href="' + sb + 'index.html">search from the home page</a>.') +
            ask + '</div>';
        } else if (searchDegraded.length) {
          resultsContainer.innerHTML = '<div class="search-no-results" role="alert">' +
            (lang === 'ko'
              ? '일부 자료를 불러오지 못해 검색이 불완전합니다. 연결을 확인하고 다시 시도해 주세요.'
              : 'Search is incomplete — some data could not be loaded. Check your connection and try again.') +
            ask + '</div>';
        } else {
          resultsContainer.innerHTML = '<div class="search-no-results">' +
            (lang === 'ko' ? '검색 결과가 없습니다.' : 'No results found.') +
            ask + '</div>';
        }
      } else {
        resultsContainer.innerHTML = '<div class="search-hint">' +
          (lang === 'ko' ? '브랜드, 제품, 카테고리, 매거진을 검색하세요' : 'Search brands, products, categories, articles') +
          '</div>';
      }
      return;
    }

    var html = '';
    /* 더 있는데 안 보여 주는 줄이 있으면 **그렇게 적는다**. 「없다」와
       「여기까지만 보여 준다」는 손님에게 전혀 다른 말이다. */
    var cut = (typeof results.total === 'number') ? (results.total - results.length) : 0;
    for (var i = 0; i < results.length; i++) {
      var r = results[i];
      var item = r.item;
      var name = lang === 'ko' && item.name_ko ? item.name_ko : item.name_en;
      var sub = '';

      if (item.type === 'subcategory') {
        sub = (lang === 'ko' ? item.parent_ko : item.parent_en) || '';
      } else if (item.type === 'product') {
        /* 브랜드 이름 + 분류. 분류는 보는 언어로 — A-442 가 브랜드 결과에서
           고친 그 자리와 같은 약속이다. */
        var pBrand = (lang === 'ko' ? item.parent_ko : item.parent_en) || '';
        var pCatSrc = lang === 'ko' ? catKo(item.category) : item.category;
        var pCat = text(pCatSrc, ' · ').split(',')
                     .map(function (x) { return x.trim(); })
                     .filter(function (x) { return !!x; })
                     .join(' · ');
        sub = [pBrand, pCat].filter(function (x) { return !!x; }).join(' · ');
      } else if (item.type === 'brand') {
        /* A-442(2026-11-10, 2차): 찾는 것만 고치고 **보이는 것을 안 고쳤다.**
           한국어 화면에서도 부제가 `Albania · Bathroom, Finishes` 로 영문이었다 —
           같은 브랜드를 brands.html 카드는 `욕실 · 마감재` 로 보여주는데.
           또, 색인의 category 는 이미 쉼표로 이어 붙인 문자열이라 여기 ' · ' 구분자는
           **한 번도 쓰이지 않았다**(그래서 카드와 구분자도 달랐다). 둘 다 맞춘다. */
        var catSrc = lang === 'ko' ? catKo(item.category) : item.category;
        var catText = text(catSrc, ' · ').split(',')
                        .map(function (x) { return x.trim(); })
                        .filter(function (x) { return x; })
                        .join(' · ');
        sub = text(item.country) + (catText ? ' · ' + catText : '');
      } else if (item.type === 'category') {
        sub = lang === 'ko' ? (item.desc_ko || '') : (item.desc_en || '');
      } else if (item.type === 'article') {
        /* A-349: 색인의 기사 타입은 'article' 이다. 전에는 'magazine' 을 보고 있었는데
           색인에 그런 타입이 **아예 없어서**(article 130 · subcategory 69 · page 10 ·
           category 10 · trend-report 1) 이 분기는 한 번도 안 돌았다. 그 안의
           `name = item.name_en` 이 살아났다면 한국어 화면에서 기사 제목이 영어로 굳었을
           것이다 — 목록이 보는 사람 언어를 안 따르는 그 결함(A-347)과 같은 종류다.
           제목(name)은 위의 기본값이 이미 언어를 따르므로 건드리지 않고,
           부제에 반대쪽 언어 제목을 보여 준다. */
        sub = (lang === 'ko' ? (item.name_en || '') : (item.name_ko || '')).substring(0, 60);
      }

      html += '<a href="' + esc(r.url) + '" class="search-result-item">' +
        '<i class="' + getTypeIcon(item.type) + ' search-result-icon"></i>' +
        '<div class="search-result-text">' +
          '<div class="search-result-name">' + esc(name) + '</div>' +
          (sub ? '<div class="search-result-sub">' + esc(sub) + '</div>' : '') +
        '</div>' +
        '<span class="search-result-type">' + getTypeLabel(item.type, lang) + '</span>' +
      '</a>';
    }
    if (cut > 0) {
      html += '<div class="search-result-more">' +
        esc(lang === 'ko'
            ? ('전체 ' + results.total + '건 중 ' + results.length + '건을 보여 드립니다 — 더 좁혀서 검색해 보세요')
            : ('Showing ' + results.length + ' of ' + results.total + ' results — try a more specific term')) +
        '</div>';
    }
    resultsContainer.innerHTML = html;
  }

  // Initialize search
  function initSearch() {
    // Find the search overlay
    var overlay = document.getElementById('searchOverlay');
    if (!overlay) return;

    // Get existing input
    searchInput = overlay.querySelector('.search-box input');
    if (!searchInput) return;

    // Create results container if not exists
    resultsContainer = overlay.querySelector('.search-results');
    if (!resultsContainer) {
      resultsContainer = document.createElement('div');
      resultsContainer.className = 'search-results';
      var searchBox = overlay.querySelector('.search-box');
      if (searchBox) {
        searchBox.parentNode.insertBefore(resultsContainer, searchBox.nextSibling);
      }
    }

    // Listen for input
    searchInput.addEventListener('input', function() {
      var q = this.value.trim();
      if (q.length === 0) {
        renderResults([]);
        return;
      }
      loadAllIndexes(function() {
        var results = search(q);
        renderResults(results);
      });
    });

    // Preload on overlay open
    var searchToggleBtns = document.querySelectorAll('.search-toggle');
    for (var i = 0; i < searchToggleBtns.length; i++) {
      searchToggleBtns[i].addEventListener('click', function() {
        loadAllIndexes(function() {});
        // Focus input after overlay opens
        setTimeout(function() {
          if (searchInput) searchInput.focus();
        }, 100);
      });
    }

    // Clear on overlay close
    var closeBtn = overlay.querySelector('.search-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function() {
        if (searchInput) searchInput.value = '';
        if (resultsContainer) resultsContainer.innerHTML = '';
      });
    }

    // Navigate results with keyboard
    searchInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        var firstResult = resultsContainer.querySelector('.search-result-item');
        if (firstResult) {
          firstResult.click();
        }
      }
    });

    // A-098: 검색 오버레이가 열려 있을 때 Tab 포커스가 뒤 화면 콘텐츠로 빠져나가지 않도록
    // 포커스 트랩 — 오버레이 안에서만 포커스가 돌아간다. Esc는 기존 핸들러가 닫음.
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Search');
    overlay.addEventListener('keydown', function(e) {
      if (e.key !== 'Tab') return;
      if (!overlay.classList.contains('active')) return;
      var focusable = overlay.querySelectorAll('input, button, a[href], .search-result-item, [tabindex]:not([tabindex="-1"])');
      focusable = Array.prototype.filter.call(focusable, function(el){
        return !el.hasAttribute('disabled') && el.offsetParent !== null;
      });
      if (!focusable.length) return;
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  // Run on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSearch);
  } else {
    initSearch();
  }
})();
