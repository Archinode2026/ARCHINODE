/* ═══════════════════════════════════════════════════════════════════════════
   동적 쪽의 메타 태그를 **서버에서** 심는다 — 오픈 점검 L2-1 (2026-12-02)

   ★ 무엇이 문제였나
     `products/view.html` · `brands/view.html` · `magazine/view.html` 은 정적
     HTML 로 `og:title = "Product | ARCHINODE"` 를 들고 있고, 실제 이름·설명은
     **JS 가** 넣는다. 그런데 **크롤러와 카카오톡·슬랙 미리보기 수집기는 JS 를
     돌리지 않는다.** 그래서
       ㄱ) 브랜드가 자기 쪽 링크를 공유하면 이름도 사진도 없이
           「Brand | ARCHINODE」 하나가 뜨고,
       ㄴ) canonical 이 **쿼리 없는 맨 주소**라 구글이 모든 `?id=` 를 한 쪽으로
           모아 **딱 한 쪽만** 색인한다.
     브랜드에게 파는 것이 「한국 시장에서의 전시」인데 그 전시가 검색과 공유에서
     보이지 않았다.

   ☆ 어떻게 고치나
     Netlify 엣지 함수가 정적 HTML 을 받아, Firestore 공개 읽기로 그 문서를
     가져와 `<title>`·og·description·canonical·og:image 를 **보내기 전에**
     바꿔 끼운다. 쪽의 JS 는 그대로 두었다 — 사람이 보는 화면에서는 같은 값을
     한 번 더 넣을 뿐이라 바뀌는 것이 없다.

   ☆☆ 비밀값을 쓰지 않는다
     Firebase 웹 API 키는 **설계상 공개 값**이고 이미 `firebase-config.js` 에
     있다(접근 통제는 Firestore 규칙이 한다). `netlify.toml` 의
     `SECRETS_SCAN_SMART_DETECTION_OMIT_VALUES` 가 같은 값을 이미 예외로 두고
     있다. 즉 이 파일은 **세 번째 사본**이다 — 갈리면
     `tools/check-firebase-key-copies.py` 가 운다.

   ★★ 설계 원칙: **어느 단계에서 실패해도 원본을 그대로 내보낸다**(fail-open)
     이 함수는 세 쪽 전부를 거쳐 가므로, 여기서 던지면 **가장 중요한 쪽 셋이
     동시에 죽는다.** 그리고 노드는 배포해서 확인할 수 없다(승리님이 민다).
     그래서:
       · 본문을 **먼저 글자로 받아 두고**, 그 뒤의 모든 일을 try 로 감싼다.
         패치가 실패하면 **받아 둔 원본 글자**를 그대로 돌려준다.
       · Firestore 호출에 **1.5초 상한**을 둔다. 느린 응답이 쪽을 붙잡지 못하게.
       · 바꿀 앵커를 못 찾으면 **아무것도 바꾸지 않는다**(정규식이 안 맞으면 그냥
         원본이 남는다).
   ═══════════════════════════════════════════════════════════════════════════ */

const PROJECT_ID = 'archinode-8ab04';
/* 공개 값 — 위 ☆☆ 참고. firebase-config.js 와 netlify.toml 과 **같아야** 한다. */
const WEB_API_KEY = 'AIzaSyBkCqq4V1KIkKjiIH46nZd-0cJaSVPSg9k';
const SITE = 'https://archinodekr.com';
const FS = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID +
           '/databases/(default)/documents';
/* 1200ms — 제품 쪽은 문서 + 브랜드 문가름으로 **두 번** 왕복할 수 있다. */
const FETCH_MS = 1200;

export const config = {
  path: ['/products/view.html', '/brands/view.html', '/magazine/view.html']
};

/* ── Firestore REST 의 값 꺼내기 ──────────────────────────────────────────── */
function str(fields, name) {
  const v = fields && fields[name];
  if (!v) return '';
  if (typeof v.stringValue === 'string') return v.stringValue;
  return '';
}

/* 이름들을 차례로 보고 **처음 비지 않은 값**을 돌려준다. 배열 필드면 첫 칸.
   ★ 라이브 실측(2026-12-02): 제품의 `imageUrl` 은 **빈 글자**이고 사진은
     `images[]` 에 들어 있었다. 쪽의 JSON-LD 도 `imageUrl` 만 보므로 거기도
     사진이 안 붙는다(따로 적어 둔다). 이름 하나만 믿으면 조용히 빈다. */
function strOrFirst(fields, names) {
  for (const name of names) {
    const v = fields && fields[name];
    if (!v) continue;
    if (typeof v.stringValue === 'string' && v.stringValue) return v.stringValue;
    const arr = v.arrayValue && v.arrayValue.values;
    if (Array.isArray(arr)) {
      for (const el of arr) {
        if (el && typeof el.stringValue === 'string' && el.stringValue) {
          return el.stringValue;
        }
      }
    }
  }
  return '';
}

async function getJson(url, init) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_MS);
  try {
    const r = await fetch(url, Object.assign({ signal: ctl.signal }, init || {}));
    if (!r.ok) return null;
    return await r.json();
  } catch (e) {
    return null;                 // 시간 초과·네트워크 오류 — 조용히 포기한다
  } finally {
    clearTimeout(timer);
  }
}

/* `?id=` 는 **docId 우선, 옛 slug 폴백**이다 — 쪽의 JS 와 같은 약속
   (products/view.html:552 · magazine/view.html:249-266). */
async function loadDoc(col, id) {
  const byId = await getJson(FS + '/' + col + '/' + encodeURIComponent(id) +
                             '?key=' + WEB_API_KEY);
  /* 승인되지 않은 문서는 규칙이 막으므로 여기로 오지 않는다 — 상태를 따로 보지
     않아도 되는 까닭이다(firestore.rules: status == 'approved' 인 것만 공개 읽기). */
  if (byId && byId.fields) return byId.fields;

  const q = {
    structuredQuery: {
      from: [{ collectionId: col }],
      where: {
        compositeFilter: {
          op: 'AND',
          filters: [
            { fieldFilter: { field: { fieldPath: 'slug' }, op: 'EQUAL',
                             value: { stringValue: id } } },
            { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL',
                             value: { stringValue: 'approved' } } }
          ]
        }
      },
      limit: 1
    }
  };
  const rows = await getJson(FS + ':runQuery?key=' + WEB_API_KEY, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(q)
  });
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (row && row.document && row.document.fields) return row.document.fields;
    }
  }
  return null;
}

/* ── 쪽마다 제목·설명·사진을 **쪽의 JS 와 똑같이** 만든다 ─────────────────── */
const SPECS = {
  '/products/view.html': {
    col: 'products',
    meta: (f) => ({
      /* products/view.html:612 와 같은 꼴 */
      title: [str(f, 'name'), str(f, 'brandName'), 'ARCHINODE']
               .filter(Boolean).join(' | '),
      desc: str(f, 'description'),
      image: strOrFirst(f, ['imageUrl', 'images'])
    }),
    /* ★★ A-688 의 문가름을 **여기서도** 지킨다 — 아래 `gateBrand` 참고. */
    gate: true
  },
  '/brands/view.html': {
    col: 'brands',
    meta: (f) => ({
      /* brands/view.html:653-655 와 같은 꼴 */
      title: [str(f, 'brandName'), 'ARCHINODE'].filter(Boolean).join(' | '),
      desc: str(f, 'tagline') || str(f, 'description') ||
            'ARCHINODE에 입점한 브랜드',
      /* ☆ 라이브 실측(2026-12-02): **브랜드 문서에 로고 필드가 아예 없다**
         (brandName·description·category·country·website·slug·products…).
         쪽의 JS 가 보는 `brand.logoUrl` 도 언제나 비어 있다. 그래서 브랜드
         쪽 미리보기에는 공용 그림만 떴다 — 시각으로 파는 물건인데.
         아래 `imageFromProducts` 로 **그 브랜드의 승인된 제품 사진 한 장**을
         빌려 쓴다. 제품이 없으면 공용 그림이 남는다(해롭지 않다). */
      image: strOrFirst(f, ['logoUrl', 'logo', 'images'])
    }),
    imageFromProducts: true
  },
  '/magazine/view.html': {
    col: 'articles',
    meta: (f) => ({
      /* magazine/view.html:276-281 과 같은 꼴.
         ☆ 크롤러는 보는 언어를 알려 주지 않고 이 쪽의 정적 HTML 은 `lang="ko"`
           이며 공유는 주로 한국에서 일어난다. 그래서 **한국어 쪽을 먼저** 쓴다
           (articles-lang.js 의 `artSide` 는 화면 언어로 고르지만, 여기서는
           고를 근거가 없다). */
      title: (str(f, 'koTitle') || str(f, 'title')) + ' | ARCHINODE Magazine',
      desc: str(f, 'koExcerpt') || str(f, 'excerpt') || str(f, 'content'),
      image: strOrFirst(f, ['coverImage', 'image', 'images'])
    })
    /* 매거진 기사에는 문가름을 걸지 않는다 — `magazine/view.html` 이
       brand-gate.js 를 **싣기만 하고 부르지 않는다.** 쪽보다 엣지가 더 엄격하면
       사람에게는 보이는 쪽이 공유에서만 빈다. 쪽과 같게 둔다.
       ☆ 그 쪽이 거르지 않는 것 자체가 구멍일 수 있다 — 따로 적어 둔다. */
  }
};

/* ── 문가름과 사진 빌리기 ─────────────────────────────────────────────────── */

/* 제품이 승인돼 있어도 **그 브랜드가 내려갔으면** 아무것도 하지 않는다.
   ★★ 왜 필요한가: A-688 이 바로 이 구멍을 막은 것이다 — 「분류 쪽에서 안 보이게
   해 놔도 **주소를 아는 사람은 그대로 열 수 있다**(검색엔진에 남은 링크, 보내 둔
   링크, 북마크)」. 그런데 **내가 canonical 을 자기 주소로 바꾸면서 그보다 나쁜
   일을 열었다** — 내려간 브랜드의 제품이 **새로 색인될 수 있게** 된 것이다.
   실제로 라이브에서 `[테스트-브론즈] R26 정지상태 제품` 이 그렇게 서 있었다.
   ☆ 판정은 규칙에 맡긴다: `brands/{brandId}` 공개 읽기는 **승인된 브랜드만**
     통과한다(firestore.rules:210). 못 읽으면 내려간 것이거나 없는 것이다.
   ☆☆ 모를 때는 **안 거는 쪽**이다 — products/view.html:589 의 약속과 같다. */
async function gateBrand(fields) {
  const bid = str(fields, 'brandId');
  if (!bid) return false;
  const b = await getJson(FS + '/brands/' + encodeURIComponent(bid) +
                          '?key=' + WEB_API_KEY);
  return !!(b && b.fields);
}

/* 브랜드 쪽의 미리보기 그림 — 그 브랜드의 승인된 제품 사진 한 장을 빌린다.
   (브랜드 문서에 로고 필드가 없다. 위 SPECS 의 까닭 참고.) */
async function borrowBrandImage(brandId) {
  const rows = await getJson(FS + ':runQuery?key=' + WEB_API_KEY, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: 'products' }],
      where: { compositeFilter: { op: 'AND', filters: [
        { fieldFilter: { field: { fieldPath: 'brandId' }, op: 'EQUAL',
                         value: { stringValue: brandId } } },
        { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL',
                         value: { stringValue: 'approved' } } } ] } },
      limit: 1 } })
  });
  if (!Array.isArray(rows)) return '';
  for (const row of rows) {
    if (row && row.document && row.document.fields) {
      return strOrFirst(row.document.fields, ['imageUrl', 'images']);
    }
  }
  return '';
}

/* 쪽 하나에 심을 것을 다 만든다. **null 이면 아무것도 바꾸지 않는다.**
   `note` 는 **안 고친 까닭**을 받아 가는 그릇이다(없어도 된다 — 기존 부름과
   `__test` 가 그대로 돈다). A-828: 밖에서 「문에 막힌 것」과 「문서가 없는 것」과
   「함수가 아예 안 도는 것」을 **가릴 수 있어야** 한다. */
async function buildMeta(spec, id, note) {
  const n = note || {};
  const f = await loadDoc(spec.col, id);
  if (!f) { n.why = 'no-doc'; return null; }
  if (spec.gate && !(await gateBrand(f))) { n.why = 'gated'; return null; }
  const m = spec.meta(f);
  m.desc = clean(m.desc);
  if (!m.image && spec.imageFromProducts) {
    try { m.image = await borrowBrandImage(id); } catch (e) { m.image = ''; }
  }
  return m;
}

/* ── HTML 바꿔 끼우기 — 앵커를 못 찾으면 아무것도 안 바꾼다 ───────────────── */
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
                  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* 설명문 다듬기: 태그를 걷고(기사 본문에 HTML 이 들어 있다) 공백을 모은 뒤 160자 */
function clean(s) {
  return String(s || '').replace(/<[^>]*>/g, ' ')
                        .replace(/\s+/g, ' ').trim().slice(0, 160);
}

/* `id` 로 그 `<meta>` 태그를 찾아 **그 태그 안의** content 만 바꾼다.
   content 가 id 보다 앞에 와도 맞는다. content 속성이 없으면 그대로 둔다. */
function setMetaById(html, id, value) {
  const tag = new RegExp('<meta[^>]*\\bid="' + id + '"[^>]*>');
  return html.replace(tag, (m) =>
    m.replace(/content="[^"]*"/, 'content="' + esc(value) + '"'));
}

function inject(html, m, canonical) {
  if (m.title) {
    html = html.replace(/<title[^>]*\bid="pageTitle"[^>]*>[\s\S]*?<\/title>/,
                        '<title id="pageTitle">' + esc(m.title) + '</title>');
    html = setMetaById(html, 'ogTitle', m.title);
  }
  if (m.desc) {
    html = setMetaById(html, 'ogDesc', m.desc);
    html = setMetaById(html, 'metaDesc', m.desc);
  }
  /* ★ canonical 이 이 결함의 절반이었다 — 쿼리 없는 맨 주소라 구글이 모든
     `?id=` 를 한 쪽으로 모았다. 지금 주소로 바꾼다. hreflang 의 ko·x-default
     도 같은 자리를 가리키고 있으므로 함께 바꾼다. */
  html = html.replace(/(<link rel="canonical" href=")[^"]*(")/,
                      '$1' + esc(canonical) + '$2');
  html = html.replace(/(<link rel="alternate" hreflang="ko" href=")[^"]*(")/,
                      '$1' + esc(canonical) + '$2');
  html = html.replace(/(<link rel="alternate" hreflang="x-default" href=")[^"]*(")/,
                      '$1' + esc(canonical) + '$2');
  html = html.replace(/(<link rel="alternate" hreflang="en" href=")[^"]*(")/,
                      '$1' + esc(canonical + '&lang=en') + '$2');

  /* og:image — 브랜드·제품의 **자기 사진**이 미리보기에 뜨게. 공용 그림보다
     이게 요점이다(시각으로 파는 물건이다).
     ☆ 바꿀 때 크기 선언을 **지운다** — 1200x630 은 공용 그림의 크기이고, 다른
       크기의 사진에 그 선언을 붙이면 미리보기가 어긋난다. alt 는 제목으로 둔다. */
  if (m.image && /^https:\/\//.test(m.image)) {
    html = html.replace(/(<meta property="og:image" content=")[^"]*(")/,
                        '$1' + esc(m.image) + '$2');
    html = html.replace(/<meta property="og:image:width" content="[^"]*">\s*/, '');
    html = html.replace(/<meta property="og:image:height" content="[^"]*">\s*/, '');
    if (m.title) {
      html = html.replace(/(<meta property="og:image:alt" content=")[^"]*(")/,
                          '$1' + esc(m.title) + '$2');
    }
  }
  return html;
}

/* ── 시험 이음새 ───────────────────────────────────────────────────────────
   `tools/test-dynamic-meta.js` 가 이것으로 **진짜 쪽의 HTML 에** 패치를 돌려
   본다. 노드는 배포해서 확인할 수 없으므로, 앵커가 맞는지를 **시험이** 지킨다
   — 누가 `<head>` 의 id 를 고치면 그 시험이 운다. Netlify 는 `default` 와
   `config` 만 쓰므로 이 export 는 배포에 아무 영향이 없다. */
export const __test = { esc, clean, setMetaById, inject, SPECS, str, strOrFirst,
                        PROJECT_ID, WEB_API_KEY, SITE, FETCH_MS,
                        buildMeta, gateBrand, borrowBrandImage, loadDoc };

/* ── 본체 ─────────────────────────────────────────────────────────────────── */
export default async (request, context) => {
  /* ★ Firestore 조회를 **원본 받기보다 먼저 띄운다** — 손님이 기다리는 시간이
     겹치게. 차례로 하면 정적 파일 + Firestore 왕복이 더해지는데, 나란히 하면
     둘 중 느린 쪽만큼만 걸린다. `catch(() => null)` 로 미리 묶어 두어야
     처리되지 않은 거절이 되지 않는다. */
  let url = null;
  try { url = new URL(request.url); } catch (e) { /* 아래에서 그냥 지나간다 */ }
  const spec = url ? SPECS[url.pathname] : null;
  const id = url ? url.searchParams.get('id') : null;
  const note = {};
  const pending = (spec && id)
    ? buildMeta(spec, id, note).catch(() => { note.why = 'error'; return null; })
    : null;

  const res = await context.next();

  const ct = res.headers.get('content-type') || '';
  if (ct.indexOf('text/html') === -1 || !pending) return res;

  /* 본문을 **먼저** 글자로 받아 둔다 — 뒤에서 무엇이 실패해도 이것을 돌려줄 수
     있게. (스트림을 두 번 읽을 수 없으므로 순서가 중요하다.) */
  let html;
  try { html = await res.text(); } catch (e) { return res; }

  let patched = false;
  try {
    const m = await pending;
    if (m) {
      const canonical = SITE + url.pathname + '?id=' + encodeURIComponent(id);
      const after = inject(html, m, canonical);
      /* ★ 「심었다」를 **글자가 실제로 바뀌었는지로** 판정한다. `inject` 는 앵커를
         못 찾으면 아무것도 안 바꾸고 조용히 돌아오므로, `m` 이 있다고 심은 것이
         아니다 — 그 자리를 `anchors` 로 적어 밖에서 보이게 한다(A-828). */
      patched = after !== html;
      if (!patched) note.why = 'anchors';
      html = after;
    }
  } catch (e) {
    /* 패치 실패 — 받아 둔 원본을 그대로 내보낸다. 쪽은 멀쩡히 열리고 JS 가
       사람에게는 올바른 제목을 보여 준다. 잃는 것은 크롤러용 메타뿐이다. */
    note.why = note.why || 'error';
  }

  const headers = new Headers(res.headers);
  headers.delete('content-length');     // 스트림을 글자로 받았으므로 길이가 다르다

  /* ★★ A-828: **밖에서 이 함수가 도는지 알 수 있게** 표시를 남긴다.
     표시가 없던 동안은 「안 고쳐진 쪽」이 ㄱ) 함수가 배포 안 됨 ㄴ) A-688 문에
     막힘 ㄷ) 문서 없음 ㄹ) 앵커 못 찾음 중 **무엇인지 가릴 수 없었다** — 라이브
     실측에서 `?id=` 가 있든 없든 ETag·본문 길이가 똑같이 나와도 까닭을 알 수
     없었다. 사이트맵(A-818)에는 같은 표시를 달아 두고 이쪽만 빠져 있었다. */
  headers.set('x-archinode-meta',
              patched ? 'patched' : ('nopatch ' + (note.why || 'no-id')));

  /* ★★★ 본문을 고쳤으면 **원본의 도장을 지운다.** ETag 는 「이 본문」의 지문인데
     우리가 본문을 바꿨으므로 더 이상 맞지 않는다 — 남겨 두면 중간 캐시나 손님의
     조건부 요청이 **고치기 전 본문**을 돌려줄 수 있다. 같은 문제를 사이트맵에서
     A-818 로 고쳤는데 **이쪽에는 처방이 안 왔다**(A-730 과 같은 모양 —
     처방이 한쪽에만 간다).
     ☆ 안 고쳤으면 **지우지 않는다**: 본문이 원본과 글자 하나까지 같으므로 도장도
     맞고, 캐시를 그대로 살리는 것이 손님에게 빠르다. 지금은 승인 브랜드가 0이라
     거의 모든 상세 쪽이 이 길로 간다. */
  if (patched) {
    headers.delete('etag');
    headers.delete('content-md5');
  }

  return new Response(html, {
    status: res.status, statusText: res.statusText, headers
  });
};
