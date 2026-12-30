// 김비서AI 확장프로그램 · 네이버 리뷰 수집 (1.8.0~ · 2026-12-30)
// ERP 리뷰수집 › 리뷰수집하기의 "리뷰 수집"이 부른다 · 네이버 공식 API 가 아니라, 이 크롬에 로그인된 스마트스토어센터 화면 안에서
// 그 화면이 쓰는 리뷰 조회 주소를 그대로 물어본다(예전 PC 리뷰 수집기·"바로얌 네이버 답글 관리" 확장과 같은 방식).
// 여기서는 읽기만 한다(답글 달기는 reply-bg.js). 받은 리뷰는 고르지 않고 ERP 로 넘기고, 필요한 칸만 뽑아 저장하는 일은 ERP(index.html)가 한다 ·
// 그래야 저장 모양을 바꿔도 PC 마다 확장을 다시 받지 않아도 된다.
// 이지어드민·쿠팡 수집(background.js)과 섞이지 않게 메시지 대신 따로 연결(port 'naver-reviews')을 쓴다.

importScripts('reply-bg.js');   // 답글 달기 · 자사몰 답글 상태(1.10.0~)
const NV_ORIGIN = 'https://sell.smartstore.naver.com';
const NV_REVIEW_URL = NV_ORIGIN + '/#/review/search';
const NV_PAGE = 500;
const NV_LOGIN_MS = 10 * 60 * 1000;   // 사람이 로그인할 때까지 10분
let nvRunning = false;

const nvSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nvLimit = (p, ms) => Promise.race([p, nvSleep(ms).then(() => { throw new Error('응답이 없습니다'); })]);

// ---- 아래 두 함수는 스마트스토어 화면 안에서 돈다(바깥 변수를 쓰지 못함) ----
async function nvPageSearch(body) {
  try {
    const r = await fetch('/api/v3/contents/reviews/search', {
      method: 'POST', credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => null) };
  } catch (e) { return { ok: false, status: 0, data: null }; }
}
async function nvPageDetails(ids) {
  return Promise.all(ids.map(async (id) => {
    try {
      const r = await fetch('/api/v3/contents/reviews/' + encodeURIComponent(id), { credentials: 'include', headers: { Accept: 'application/json' } });
      return { id: String(id), data: r.ok ? await r.json() : null };
    } catch (e) { return { id: String(id), data: null }; }
  }));
}
// ---------------------------------------------------------------------------

async function nvExec(tabId, func, arg) {
  const [res] = await nvLimit(chrome.scripting.executeScript({ target: { tabId }, func, args: [arg] }), 60000);
  return res && res.result;
}
const nvBody = (from, to, page, size) => ({
  reviewSearchSortType: 'REVIEW_CREATE_DATE_DESC', searchKeywordType: 'IDS', searchKeyword: '',
  fromDate: from + 'T00:00:00.000+09:00', toDate: to + 'T23:59:59.999+09:00', useSelectedDate: false,
  reviewTypes: [], reviewContentClassTypes: [], storeTypes: [], reviewScores: [], benefitKindTypeStringList: [],
  contentsStatusTypes: [], page, size, sort: [],
});
const nvOk = (r) => !!(r && r.ok && r.data && Array.isArray(r.data.contents));

// 내려 둔 창 열기 · 크롬이 '내려서 열기'를 무시하고 그대로 띄우는 경우가 있어, 연 직후 상태를 보고 다시 내린다(쿠팡도 같이 씀)
async function nvHidden(url) {
  const win = await chrome.windows.create({ url, type: 'normal', state: 'minimized', focused: false });
  const now = await chrome.windows.get(win.id).catch(() => null);
  if (now && now.state !== 'minimized') await chrome.windows.update(win.id, { state: 'minimized' }).catch(() => {});
  return win;
}
// 로그인된 스마트스토어 탭 찾기 · 이미 열린 탭이 되면 그 탭을 쓰고(닫지 않음), 아니면 최소화 창을 새로 연다
async function nvOpen(job, day) {
  const probe = (id) => nvExec(id, nvPageSearch, nvBody(day, day, 0, 1)).catch(() => null);
  for (const t of await chrome.tabs.query({ url: NV_ORIGIN + '/*' })) {
    if (t.discarded || t.status !== 'complete') continue;
    const r = await nvLimit(probe(t.id), 8000).catch(() => null);
    if (nvOk(r)) return t.id;
  }
  const win = await nvHidden(NV_REVIEW_URL);
  job.winId = win.id;
  const tabId = win.tabs[0].id, t0 = Date.now();
  let fails = 0, shown = false;
  while (Date.now() - t0 < NV_LOGIN_MS) {
    if (job.stop) throw new Error('수집을 멈췄습니다');
    await nvSleep(fails ? 2500 : 1000);
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (!t) { job.winId = null; throw new Error('스마트스토어 창을 닫아 수집을 멈췄습니다'); }
    let r = null;
    if (t.status === 'complete' && String(t.url || '').startsWith(NV_ORIGIN)) r = await probe(tabId);
    else if (t.status !== 'complete' && Date.now() - t0 < 15000) continue;
    if (nvOk(r)) {
      if (shown) {
        await chrome.windows.update(win.id, { state: 'minimized' }).catch(() => {});
        const d = job.dashTab;
        if (d) chrome.windows.update(d.windowId, { focused: true }).catch(() => {});
      }
      return tabId;
    }
    // 로그인은 됐는데 다른 이유로 막힌 경우(네이버 점검·주소 변경)는 로그인을 기다리지 않고 바로 알린다
    if (r && r.status && ![200, 401, 403].includes(r.status) && fails >= 3) throw new Error('네이버가 리뷰 조회를 받지 않습니다(HTTP ' + r.status + ')');
    if (++fails >= 2 && !shown) {
      shown = true;
      await chrome.windows.update(win.id, { state: 'normal', focused: true, width: 1200, height: 860 }).catch(() => {});
      job.say('스마트스토어에 로그인해 주세요 · 로그인하면 저절로 이어집니다');
    }
  }
  throw new Error('10분 동안 로그인되지 않아 멈췄습니다 · 다시 눌러 주세요');
}

async function nvCollect(job, from, to) {
  job.say('스마트스토어를 여는 중');
  const tabId = await nvOpen(job, to);
  let got = 0, page = 0, pages = 1;
  while (page < pages) {
    if (job.stop) throw new Error('수집을 멈췄습니다');
    const r = await nvExec(tabId, nvPageSearch, nvBody(from, to, page, NV_PAGE));
    if (!nvOk(r)) throw new Error(r && [401, 403].includes(r.status) ? '스마트스토어 로그인이 풀렸습니다 · 다시 눌러 주세요' : '리뷰를 읽지 못했습니다(HTTP ' + ((r && r.status) || 0) + ')');
    const contents = r.data.contents, total = Number(r.data.totalElements) || contents.length;
    // 답글 글은 목록에 없어 답글이 달린 리뷰만 하나씩 더 읽는다(20개씩)
    const ids = contents.filter((c) => c && c.hasComment).map((c) => c.id);
    const details = [];
    for (let i = 0; i < ids.length; i += 20) {
      if (job.stop) throw new Error('수집을 멈췄습니다');
      job.say('리뷰 ' + (got + contents.length) + ' / ' + total + '건 · 답글 읽는 중 ' + Math.min(i + 20, ids.length) + ' / ' + ids.length);
      details.push(...((await nvExec(tabId, nvPageDetails, ids.slice(i, i + 20))) || []));
    }
    job.port.postMessage({ type: 'page', contents, details });
    got += contents.length;
    pages = Math.max(1, Number(r.data.totalPages) || 1);
    page += 1;
  }
  return got;
}

chrome.runtime.onConnect.addListener((port) => {
  if (!['naver-reviews', 'coupang-reviews', 'alpha-reviews'].includes(port.name)) return;   // 쿠팡(1.9.0~)은 coupang-review-bg.js
  const job = { port, stop: false, winId: null, dashTab: port.sender && port.sender.tab,
    say: (message) => { try { port.postMessage({ type: 'status', message }); } catch (e) {} },
    snap: (snap) => { try { port.postMessage({ type: 'snap', al: 1, ver: chrome.runtime.getManifest().version, snap }); } catch (e) {} } };
  port.onDisconnect.addListener(() => { job.stop = true; });   // ERP 창을 닫거나 새로고침하면 멈춘다
  port.onMessage.addListener(async (msg) => {
    if (msg.type !== 'start') return;
    const day = /^\d{4}-\d{2}-\d{2}$/;
    if (!day.test(msg.from) || !day.test(msg.to)) { port.postMessage({ type: 'error', message: '기간을 다시 골라 주세요' }); return; }
    if (nvRunning) { port.postMessage({ type: 'error', message: '다른 창에서 이미 수집하고 있습니다' }); return; }
    nvRunning = true;
    try {
      await rpCloseAll();
      const count = await (port.name === 'coupang-reviews' ? cpCollect : port.name === 'alpha-reviews' ? alCollect : nvCollect)(job, msg.from, msg.to, msg);
      port.postMessage({ type: 'done', count });
    } catch (e) {
      try { port.postMessage({ type: 'error', message: e.message, login: !!e.login }); } catch (x) {}
    } finally {
      nvRunning = false;
      if (job.winId != null) chrome.windows.remove(job.winId).catch(() => {});   // 내가 연 창만 닫는다
    }
  });
});
