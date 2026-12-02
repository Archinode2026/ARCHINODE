/* ═══════════════════════════════════════════════════════════════════════════
   /sitemap.xml 에 **살아 있는 브랜드·제품 주소를 덧붙인다** (A-813, 2026-12-02)

   ☆ 왜 있나: 정적 `sitemap.xml` 에는 227개 주소가 있는데 그중 제품·브랜드
     상세는 **한 줄도 없다**(매거진 131편은 정적 파일이라 들어 있다). 상세 쪽은
     `products/view.html?id=…` 꼴이라 파일이 없고, 그래서 손으로 적을 수가 없다.
     A-809 가 공유 카드(og:*)와 canonical 을 고쳐 **읽히게는** 만들었지만, 구글이
     그 주소를 **알지 못하면** 읽을 일이 없다. 색인의 입구가 사이트맵이다.

   ☆☆ 왜 정적 파일을 그대로 두고 **덧붙이나**: 정적 227줄은 `check-sitemap.py`
     가 파일 존재·noindex·중복까지 검사하는 **검사 가능한 자료**다. 그걸 함수가
     전부 다시 만들면 그 검사가 허공을 보게 된다. 그래서 정적 파일이 뼈대이고
     이 함수는 **꼬리에 더하기만** 한다.

   ★ 실패하면 **아무것도 바꾸지 않는다** — Firestore 가 안 되거나, 느리거나,
     `</urlset>` 을 못 찾으면 정적 사이트맵이 **글자 그대로** 나간다. 즉 최악의
     경우가 「오늘과 같음」이다. 사이트맵은 크롤러가 읽는 것이라 조용히 비어도
     사람이 눈치채지 못하니, **나빠질 수 없는 모양**으로 두는 것이 중요하다.
     ☆ 다만 그 보증의 **범위**를 정확히 적어 둔다(A-818): 정적 파일의 글자를
       받은 **뒤**의 모든 실패에 대해 성립한다. `context.next()` 와 `res.text()`
       자체가 실패하면 내보낼 원본이 애초에 없다 — 손잡이 안에 그 까닭을 적었다.

   ★★ A-688 문가름을 **여기서도** 지킨다 — 정지된 브랜드의 제품은 쪽이 감춘다.
     감추는 쪽을 사이트맵에 올리면 구글에게 「빈 쪽」을 들려보내는 셈이라, 안
     올리는 것보다 **나쁘다**. 그래서 승인 브랜드 집합을 먼저 읽고 그 안에 든
     `brandId` 만 올린다. (A-805 에서 canonical 로 같은 실수를 한 번 했다.)

   ☆ 공개 키 — `firebase-config.js`·`netlify.toml`·`dynamic-meta.js` 와 **같아야**
     한다. 네 벌이 됐으므로 `tools/test-dynamic-meta.js` 가 **네 벌 전부**
     같은지 센다. 한 벌로 합치는 것(공용 모듈)은 오픈 뒤 과제로 남긴다 —
     지금 `dynamic-meta.js` 의 시험 틀(`vm` 에서 `export` 를 걷어 돌린다)이
     `import` 를 못 읽어서, 오픈 직전에 **돌아가는 것을 건드리지 않는다**.
   ═══════════════════════════════════════════════════════════════════════════ */

const PROJECT_ID = 'archinode-8ab04';
const WEB_API_KEY = 'AIzaSyBkCqq4V1KIkKjiIH46nZd-0cJaSVPSg9k';
const SITE = 'https://archinodekr.com';
const FS = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID +
           '/databases/(default)/documents';

/* 4000ms — `dynamic-meta.js` 는 1200ms 다. 거기는 **사람이 쪽을 기다리고**
   있지만 여기는 크롤러가 읽는다. 조금 늦는 것보다 **비어 나가는 것**이 나쁘다. */
const FETCH_MS = 4000;

/* 사이트맵 규격 상한은 50,000 개다. 아래 상한은 그보다 훨씬 낮게 두었다 —
   한 번에 다 못 담을 만큼 커지면 그때는 사이트맵을 쪼개야 하고(sitemap index),
   그건 조용히 잘리는 것이 아니라 **설계를 다시 할 신호**다. 그래서 잘린 것을
   `x-archinode-sitemap` 머리글에 적어 둔다. */
const MAX_BRANDS = 1000;
const MAX_PRODUCTS = 5000;

export const config = { path: '/sitemap.xml' };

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

/* 승인된 것만 가져온다. 규칙이 승인 아닌 문서를 막으므로 `status` 조건은
   **규칙과 같은 말을 두 번** 하는 셈이지만, 조건을 두면 서버가 걸러 주므로
   받아 오는 양이 줄어든다. */
function approvedQuery(col, limit, selectFields) {
  const q = {
    structuredQuery: {
      from: [{ collectionId: col }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'status' }, op: 'EQUAL',
          value: { stringValue: 'approved' }
        }
      },
      limit: limit
    }
  };
  if (selectFields) {
    q.structuredQuery.select = { fields: selectFields.map(f => ({ fieldPath: f })) };
  }
  return q;
}

async function runQuery(q) {
  const rows = await getJson(FS + ':runQuery?key=' + WEB_API_KEY, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(q)
  });
  if (!Array.isArray(rows)) return null;      // ★ null = 「모른다」, [] = 「없다」
  /* 맞는 것이 없으면 Firestore 는 `document` 없는 한 줄({readTime})을 준다 —
     그래서 `document` 가 있는 것만 센다(실측 2026-12-02). */
  return rows.filter(r => r && r.document && r.document.name);
}

/* `projects/…/documents/brands/ABC` → `ABC` */
function docId(name) {
  const parts = String(name).split('/');
  return parts[parts.length - 1] || '';
}

function lastmod(doc) {
  const t = doc.updateTime || doc.createTime || '';
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : '';
}

function fieldStr(doc, name) {
  const f = doc.fields && doc.fields[name];
  return f && typeof f.stringValue === 'string' ? f.stringValue : '';
}

function xmlEsc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
                  .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
                  .replace(/'/g, '&apos;');
}

function urlBlock(loc, mod, freq, prio) {
  return '  <url>\n' +
         '    <loc>' + xmlEsc(loc) + '</loc>\n' +
         (mod ? '    <lastmod>' + mod + '</lastmod>\n' : '') +
         '    <changefreq>' + freq + '</changefreq>\n' +
         '    <priority>' + prio + '</priority>\n' +
         '  </url>\n';
}

/* 살아 있는 주소를 모은다. 돌려주는 것이 **null 이면 「모른다」** — 그때는
   정적 사이트맵을 건드리지 않는다. 빈 배열은 「승인된 것이 아직 없다」이고,
   그건 정상이므로 덧붙일 것이 없을 뿐이다. */
async function liveUrls() {
  const brandRows = await runQuery(approvedQuery('brands', MAX_BRANDS, ['__name__']));
  if (brandRows === null) return null;
  /* ☆ A-818(브론즈 75차 2-D) — 머리 주석이 「잘린 것을 머리글에 적어 둔다」고
     약속했는데 **코드는 안 적고 있었다.** `brands=1000` 과 「1000에서 잘렸다」가
     구별되지 않으면, 주석이 말한 「설계를 다시 할 신호」를 보낼 데가 없다. */
  const truncated = [];
  if (brandRows.length >= MAX_BRANDS) truncated.push('brands');

  const approved = new Set(brandRows.map(r => docId(r.document.name)).filter(Boolean));

  const out = [];
  for (const r of brandRows) {
    const id = docId(r.document.name);
    if (!id) continue;
    out.push(urlBlock(SITE + '/brands/view.html?id=' + encodeURIComponent(id),
                      lastmod(r.document), 'weekly', '0.8'));
  }

  /* ☆ 승인 브랜드가 0개면 제품 질의를 **아예 하지 않는다** — 문가름을 통과할
     제품이 있을 수 없으므로 왕복 한 번이 순전히 낭비다. 2026-12-02 현재 라이브가
     정확히 이 상태(승인 브랜드 0 · 승인 제품 2건은 전부 옛 시험 데이터)다. */
  if (approved.size === 0) {
    return { blocks: out, brands: 0, products: 0, truncated: truncated };
  }

  const prodRows = await runQuery(approvedQuery('products', MAX_PRODUCTS, ['brandId']));
  if (prodRows !== null && prodRows.length >= MAX_PRODUCTS) truncated.push('products');
  if (prodRows === null) {
    /* 브랜드는 읽혔는데 제품이 안 읽혔다 — 브랜드만이라도 올린다. 반쪽이
       아무것도 없는 것보다 낫고, 반쪽인 것은 머리글에 적힌다. */
    return { blocks: out, brands: approved.size, products: null,
             truncated: truncated };
  }

  let kept = 0;
  for (const r of prodRows) {
    const id = docId(r.document.name);
    const brandId = fieldStr(r.document, 'brandId');
    /* ★★ A-688 문가름 — 승인 브랜드의 제품만. brandId 가 비어 있으면 쪽이
       무엇을 그릴지 알 수 없으니 올리지 않는다. */
    if (!id || !brandId || !approved.has(brandId)) continue;
    kept += 1;
    out.push(urlBlock(SITE + '/products/view.html?id=' + encodeURIComponent(id),
                      lastmod(r.document), 'weekly', '0.7'));
  }
  return { blocks: out, brands: approved.size, products: kept,
           truncated: truncated };
}

export default async (request, context) => {
  /* 정적 파일을 받기 **전에** 질의를 띄워 둔다(왕복을 겹친다). */
  const pending = liveUrls().catch(() => null);

  /* ★★ A-818(브론즈 75차 2-B) — 이 두 `await` 는 **그물 밖**이다. 머리 주석이
     「무슨 일이 있어도 원본은 나간다」고 적고 있었는데, 그 말은 여기까지 오지
     못한다. 정직하게 적는다:
       · `context.next()` 가 거부되면 **정적 파일 자체를 못 받았다.** 내보낼
         원본이 없으므로 「원본을 내보낸다」가 성립하지 않는다.
       · `res.text()` 가 중간에 터지면 본문 흐름이 **이미 소비돼서** `res` 를
         그대로 돌려주는 것으로도 못 살린다.
     즉 이 둘은 **되돌릴 수 없는 실패**다. `try` 를 위로 올려도 고쳐지지 않으므로
     올리지 않고, 대신 **약속을 코드가 할 수 있는 것으로 줄였다** — A-791 에서
     배운 것 그대로다: 할 수 없는 일을 하는 척하는 폴백이 **없는 폴백보다 나쁘다**.
     그 아래의 try/catch 는 「**글자를 받은 뒤에** 무슨 일이 있어도 원본은
     나간다」를 지킨다. 그것이 이 함수가 실제로 보증하는 범위다. */
  const res = await context.next();
  const xml = await res.text();                 // ★ 먼저 읽는다

  try {
    const live = await pending;
    if (!live || !live.blocks || !live.blocks.length) return xmlResponse(res, xml, live);

    const at = xml.lastIndexOf('</urlset>');
    if (at === -1) return xmlResponse(res, xml, live);   // 모양이 다르면 손대지 않는다

    /* 정적 파일에 이미 있는 주소는 또 넣지 않는다. */
    const fresh = live.blocks.filter(b => {
      const m = b.match(/<loc>([^<]*)<\/loc>/);
      return !m || xml.indexOf('<loc>' + m[1] + '</loc>') === -1;
    });
    if (!fresh.length) return xmlResponse(res, xml, live);

    const out = xml.slice(0, at) + fresh.join('') + xml.slice(at);
    return xmlResponse(res, out, live, fresh.length);
  } catch (e) {
    /* ★ 글자를 받은 뒤라면 무슨 일이 있어도 원본은 나간다 (위 주석의 범위) */
    return xmlResponse(res, xml, null);
  }
};

function xmlResponse(res, body, live, added) {
  const h = new Headers(res.headers);
  /* ★ A-818(브론즈 75차 2-C) — 본문은 `res.text()` 로 **풀린 글자**이고 거기에
     덩이를 더 붙인 **새 본문**이다. 그러니 옛 본문을 가리키는 머리글은 전부
     지워야 한다. 길이만 지우고 있었다:
       · `etag` — 바뀐 본문에 **옛 본문의 도장**이 붙어 나간다. 조건부 요청이나
         중간 캐시가 옛 본문을 돌려줄 수 있다. 코드만 읽어도 분명한 잘못이다.
       · `content-encoding` — 상류가 gzip 을 달고 있었다면 새 응답은 「gzip 이라고
         적힌 평문」이 되고 크롤러가 **못 읽는다**. 그러면 실패 모드가 「오늘과
         같음」이 아니라 **오늘보다 나쁨**이다. Netlify 엣지가 `context.next()`
         에서 이것을 벗겨 주는지는 **확인하지 못했다**(배포가 내 손에 없다).
         벗겨 준다면 이 줄은 무해하고, 안 벗겨 준다면 이 줄이 사고를 막는다 —
         **모르는 쪽으로 안전하게** 둔다.
       · `content-md5` 도 같은 까닭으로 지운다. */
  h.delete('content-length');
  h.delete('etag');
  h.delete('content-encoding');
  h.delete('content-md5');
  h.set('content-type', 'application/xml; charset=utf-8');
  /* 조용히 비는 것을 막는 유일한 창 — 크롤러는 말을 안 하므로, 몇 개를 더했고
     무엇을 못 읽었는지 머리글에 남긴다. `curl -I` 한 번으로 확인된다. */
  h.set('x-archinode-sitemap', live
    ? ('brands=' + live.brands + ' products=' + live.products +
       ' added=' + (added || 0) +
       (live.truncated && live.truncated.length
         ? ' truncated=' + live.truncated.join(',') : ''))
    : 'live=unavailable');
  return new Response(body, { status: res.status, headers: h });
}

export const __test = { approvedQuery, runQuery, docId, lastmod, fieldStr, xmlEsc,
                        urlBlock, liveUrls, xmlResponse,
                        WEB_API_KEY, PROJECT_ID, SITE, FS,
                        MAX_BRANDS, MAX_PRODUCTS, config };
