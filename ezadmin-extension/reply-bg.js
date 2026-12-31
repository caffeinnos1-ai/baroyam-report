// 김비서AI 확장프로그램 · 리뷰 답글 달기 + 자사몰(알파리뷰) 답글 상태 읽기 (1.10.0~ · 2026-12-31)
// ERP 리뷰수집하기의 "전송"이 부른다 · 네이버는 로그인된 스마트스토어센터, 카페24 자사몰은 로그인된 알파리뷰 관리자 화면 안에서
// 그 화면이 쓰는 주소로 보낸다(예전 PC 리뷰 수집기의 naver-replies · caffeinnos-replies 와 같은 방식).
// 자사몰 리뷰는 알파리뷰 앱이 보여 주므로 카페24 게시판 댓글로 달면 고객에게 보이지 않는다.
// 보내기 직전에 지금 달린 답글을 다시 읽어, ERP 가 알던 것과 다르면 덮어쓰지 않고 알려 준다 · 보낸 뒤에는 다시 읽어 정말 달렸는지 본다.
// nvOpen·nvExec·nvHidden·nvSleep 은 naver-bg.js 것을 같이 쓴다.

const AL_URL = 'https://alphwidget.com/dashboard/review/manage/reviews';
const CAFE24_APPS = 'https://caffeinnos3.cafe24.com/disp/admin/shop1/myapps/list';
const CAFE24_LOGIN = 'https://eclogin.cafe24.com/Shop/';

// ---- 화면 안에서 도는 함수(바깥 변수를 쓰지 못함) ----
// 알파리뷰는 로그인 표식을 쿠키가 아니라 그 탭의 sessionStorage('token')에 둔다 → 같이 보내지 않으면 로그인해도 403(2026-12-31 자사몰 로그인이 멈춘 원인).
// 새 로그인 방식(core_kc_access 쿠키)도 있어 차례로 써 보고, 401·403 이 아닌 첫 답을 쓴다
// 리뷰 서버는 X-Alpha-Shop-Id 가 붙은 요청을 크롬 단계에서 막는다(CORS) → 그 방식은 맨 뒤에만 둔다(1.10.2 까지 답글이 HTTP 0 으로 실패한 원인).
// 답글(PATCH)은 두 번 보내면 안 되므로, 먼저 읽기로 통하는 방식을 찾은 뒤 그 방식으로만 한 번 보낸다
async function alPageCall({ method, path, body, token }) {
  const mine = sessionStorage.getItem('token') || '', ck = (document.cookie.split('; ').find((c) => c.startsWith('core_kc_access=')) || '').slice(15);
  const ways = [...new Set([mine, token].filter(Boolean))].map((t) => ({ token: t, h: { Authorization: 'Token ' + t } }));
  if (ck) { const a = 'Bearer ' + decodeURIComponent(ck); ways.push({ token: mine, h: { Authorization: a } }, { token: mine, h: { Authorization: a, 'X-Alpha-Shop-Id': '5637' } }); }
  if (!ways.length) ways.push({ token: '', h: {} });
  const write = !!method && method !== 'GET', day = new Date().toISOString().slice(0, 10);
  let out = { ok: false, status: 0, data: null };
  for (const w of ways) {
    if (write) {
      const p = await fetch('https://review.alphwidget.com/v2/shops/5637/reviews?page_size=1&page=1&from_date=' + day + '&to_date=' + day + '&ordering=latest&shop_id=5637', { credentials: 'include', headers: { Accept: 'application/json', ...w.h } }).catch(() => null);
      if (!p || !p.ok) { out = { ok: false, status: p ? p.status : out.status, data: null }; continue; }
    }
    try {
      const h = { Accept: 'application/json', ...w.h };
      if (body) h['Content-Type'] = 'application/json';
      const r = await fetch('https://review.alphwidget.com' + path, { method: method || 'GET', credentials: 'include', headers: h, body: body ? JSON.stringify(body) : undefined });
      out = { ok: r.ok, status: r.status, data: await r.json().catch(() => null), token: w.token, h: w.h };
      if (![401, 403].includes(r.status)) break;
    } catch (e) { out = { ok: false, status: 0, data: null, h: w.h, err: String(e.message || e) }; if (write) break; }
  }
  out.has = { token: !!mine, saved: !!token, cookie: !!ck };
  return out;
}
// 카페24 창 안내 · 아래에 다음에 할 일을 띄우고, 알파리뷰로 가는 주소가 보이면 돌려준다(누르는 일은 사람이 하거나 확장이 그 주소로 옮긴다)
function alPageGuide({ tried }) {
  const low = (e) => (e.innerText || e.textContent || '').replace(/\s+/g, ''), top = window === window.top;
  const login = [...document.querySelectorAll('#mall_id,input[type=password]')].some((e) => e.offsetParent), admin = !login && /\/(disp\/)?admin\//.test(location.pathname) && !/eclogin|user\.cafe24/.test(location.host);
  if (!admin) { const m = document.querySelector('#mall_id'); if (m && !m.value) { m.value = 'caffeinnos3'; m.dispatchEvent(new Event('input', { bubbles: true })); m.dispatchEvent(new Event('change', { bubbles: true })); } }
  const web = (e) => (e && e.tagName === 'A' && /^https:/.test(e.href) && !!/#/.test(e.href) && !tried.includes(e.href) ? e.href : '');
  let btn = null, url = '';
  if (admin) {
    const all = [...document.querySelectorAll('a,button')];
    btn = all.find((e) => {
      if (/^알파리뷰(관리하기|실행|바로가기)?$/.test(low(e))) return true;
      if (!/^(관리하기|앱실행|실행하기|실행|열기|바로가기)$/.test(low(e))) return false;
      for (let p = e.parentElement, i = 0; p && i < 7; p = p.parentElement, i++) if (/알파리뷰/.test(low(p))) return [...p.querySelectorAll('a,button')].filter((x) => low(x) === low(e)).length === 1;
      return false;
    }) || null;
    url = web(btn);
    document.querySelectorAll('[data-by-al]').forEach((e) => e.removeAttribute('data-by-al'));
    if (btn) { btn.setAttribute('data-by-al', '1'); btn.style.outline = '4px solid #ff6b2c'; btn.style.outlineOffset = '3px'; btn.scrollIntoView({ block: 'center' }); }
  }
  if (top) {
    let b = document.getElementById('byGuide');
    if (!b) { b = document.createElement('div'); b.id = 'byGuide'; b.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;background:#3d3d42;color:#fff;font:600 17px/1.6 sans-serif;padding:16px 24px;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.35);max-width:88vw;pointer-events:none'; document.documentElement.appendChild(b); }
    b.textContent = !admin ? '바로얌 ERP · ① 카페24 관리자로 로그인해 주세요' : btn ? '바로얌 ERP · ② 주황 테두리가 있는 알파리뷰 단추를 눌러 주세요' : '바로얌 ERP · ② 로그인됐습니다! 이제 메뉴에서 앱 › 마이앱 › 알파리뷰 "관리하기"를 눌러 주세요';
  }
  // 고칠 때 볼 것 · 앱 메뉴의 글자와 주소(물음표 뒤는 뺌)만
  const seen = admin ? [...document.querySelectorAll('a,button')].filter((e) => /앱|알파/.test(low(e)) && low(e).length < 30).slice(0, 40).map((e) => low(e) + ' → ' + String(e.href || e.getAttribute('onclick') || '').split('?')[0].slice(0, 160)) : [];
  const near = admin && !btn ? [...document.querySelectorAll('body *')].filter((e) => /알파리뷰/.test(low(e)) && low(e).length < 200).slice(-3).map((e) => e.outerHTML.replace(/\?[^"' >]*/g, '').slice(0, 500)) : [];
  return { admin, path: location.host + location.pathname, url, btn: !!btn, seen, near };
}
// 알파리뷰 단추를 대신 누른다 · 새 창은 크롬이 막으므로, 열려던 주소만 받아 확장이 직접 연다(화면 쪽 세계에서 돈다)
async function alPageClick() {
  const b = document.querySelector('[data-by-al]');
  if (!b) return '';
  const open = window.open; let url = '';
  const fake = { closed: false, focus() {}, close() {} };
  Object.defineProperty(fake, 'location', { get: () => fake._l, set: (v) => { url = String(v); } });
  fake._l = { set href(v) { url = String(v); }, get href() { return url; }, replace(v) { url = String(v); }, assign(v) { url = String(v); } };
  window.open = (u) => { if (u && u !== 'about:blank') url = String(u); return fake; };
  try { b.click(); for (let i = 0; i < 30 && !url; i++) await new Promise((r) => setTimeout(r, 100)); } finally { window.open = open; }
  try { return url ? new URL(url, location.href).href : ''; } catch (e) { return ''; }
}
async function nvPageDetail(id) {
  try {
    const r = await fetch('/api/v3/contents/reviews/' + encodeURIComponent(id), { credentials: 'include', headers: { Accept: 'application/json' } });
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => null) };
  } catch (e) { return { ok: false, status: 0, data: null }; }
}
async function nvPageReply({ id, text, replyId }) {
  try {
    const x = document.cookie.split('; ').find((c) => c.startsWith('XSRF-TOKEN=')), h = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (x) h['X-XSRF-TOKEN'] = decodeURIComponent(x.slice(11));
    const r = await fetch('/api/v3/contents/reviews/comment', { method: replyId ? 'PATCH' : 'POST', credentials: 'include', headers: h,
      body: JSON.stringify(replyId ? { id: replyId, reviewId: id, commentContent: text } : { reviewId: id, commentContent: text }) });
    const p = await r.json().catch(() => null);
    return { ok: r.ok, status: r.status, message: (p && (p.message || (p.error && p.error.message))) || '' };
  } catch (e) { return { ok: false, status: 0, message: '' }; }
}
// ------------------------------------------------------

const alOk = (r) => !!(r && r.ok && r.data && Array.isArray(r.data.results));
// 로그인 표식을 이 크롬에 기억한다(확장 저장소 · 쿠키처럼 이 PC 에만 있고 알파리뷰에만 보냄 · 1.10.2~) · 크롬을 껐다 켜도 다시 로그인하지 않게
const alTok = async () => (await chrome.storage.local.get('alTok')).alTok || '';
async function alCall(tab, o) {
  const token = await alTok(), r = await nvExec(tab, alPageCall, { ...o, token });
  if (r && r.ok && r.token && r.token !== token) await chrome.storage.local.set({ alTok: r.token });
  return r;
}
const alList = (tab, { from, to, page, size }) => alCall(tab, { path: '/v2/shops/5637/reviews?' + new URLSearchParams({ page_size: String(size), page: String(page), from_date: from, to_date: to, ordering: 'latest', shop_id: '5637' }) });
const alReplyReq = ({ id, text, replyId }) => ({ method: 'PATCH', path: '/shops/5637/reviews/reviewlist/comment/update/' + encodeURIComponent(id), body: replyId ? { content: text, id: replyId } : { content: text } });
const alReply = (tab, o) => alCall(tab, alReplyReq(o));
// 화면 안에서 보낸 답글이 크롬에 막혔을 때만(HTTP 0) 확장이 직접 보낸다 · 확장은 그 막힘을 받지 않고, 서버가 거절한 이유도 읽을 수 있다
async function alDirect(o, h) {
  const q = alReplyReq(o);
  try {
    const r = await nvLimit(fetch('https://review.alphwidget.com' + q.path, { method: q.method, credentials: 'include', headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...h }, body: JSON.stringify(q.body) }), 20000);
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => null) };
  } catch (e) { return { ok: false, status: 0, data: null, err: String(e.message || e) }; }
}
// 카페24 관리자가 보이면 마이앱 › 알파리뷰로 대신 들어간다 · 관리자 화면이면 true
async function alStep(tabId, tried, snap) {
  const fr = (await nvLimit(chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: alPageGuide, args: [{ tried }] }), 8000).catch(() => [])).filter((x) => x.result && x.result.admin), ad = fr.map((x) => x.result);
  if (!ad.length) return false;
  ad.forEach((x) => snap({ path: x.path, btn: x.btn, seen: x.seen, near: x.near }));
  const hit = fr.find((x) => x.result.btn);
  let go = hit ? hit.result.url : '';
  if (hit && !go && !tried.includes('click')) {
    tried.push('click');
    const c = await nvLimit(chrome.scripting.executeScript({ target: { tabId, frameIds: [hit.frameId] }, world: 'MAIN', func: alPageClick }), 8000).catch(() => []);
    go = (c[0] && c[0].result) || '';
    snap({ click: go.split('?')[0] || '주소 없음' });
  }
  if (!hit && !tried.includes(CAFE24_APPS)) go = CAFE24_APPS;
  if (/^https:\/\/([\w-]+\.)*(cafe24|alphwidget|cafe24api)\.com\//.test(go)) { tried.push(go); snap({ go: go.split('?')[0] }); await chrome.tabs.update(tabId, { url: go }).catch(() => {}); }
  return true;
}
// 로그인된 알파리뷰 탭 찾기 · 없으면 창을 내려 둔 채 열어 보고, 로그인이 필요하면 login 일 때만 카페24 관리자 로그인 창을 띄운다
// (알파리뷰는 따로 로그인 화면이 없고, 카페24 관리자 › 앱 › 알파리뷰 관리하기로 들어가면 로그인된다)
async function alOpen(job, login) {
  const day = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), log = [];
  const snap = (x) => { const k = JSON.stringify(x); if (log.includes(k) || log.length > 25) return; log.push(k); if (job.snap) job.snap(x); };
  const probe = async (id) => {
    const r = await nvLimit(alList(id, { from: day, to: day, page: 1, size: 1 }), 12000).catch((e) => ({ err: String(e.message || e) }));
    if (!alOk(r)) snap({ probe: r && r.status, has: r && r.has, err: r && r.err });
    return r;
  };
  const find = async () => {
    for (const t of await chrome.tabs.query({ url: 'https://*.alphwidget.com/*' })) if (!t.discarded && t.status === 'complete' && alOk(await probe(t.id))) return t.id;
    return null;
  };
  let id = await find();
  if (id != null) return id;
  const win = await nvHidden(AL_URL), tab = win.tabs[0].id;
  job.winId = win.id;
  for (let i = 0, tries = 0; i < 25 && tries < 2; i++) {
    if (job.stop) throw new Error('멈췄습니다');
    await nvSleep(800);
    const t = await chrome.tabs.get(tab).catch(() => null);
    if (!t) break;
    if (t.status !== 'complete') continue;
    tries++;
    if (alOk(await probe(tab))) return tab;
  }
  // 카페24 관리자에 로그인돼 있으면 내려 둔 창에서 알파리뷰까지 저절로 들어간다(리뷰 업데이트도 여기까지는 한다)
  const tried = [CAFE24_APPS];
  job.say('자사몰에 자동으로 들어가는 중');
  await chrome.tabs.update(tab, { url: CAFE24_APPS }).catch(() => {});
  for (let i = 0, seen = false, away = 0; i < 15 && away < 3; i++) {
    if (job.stop) throw new Error('멈췄습니다');
    await nvSleep(1000);
    const t = await chrome.tabs.get(tab).catch(() => null);
    if (!t) break;
    if (t.status !== 'complete') continue;
    if (/^https:\/\/([\w-]+\.)*alphwidget\.com\//.test(t.url || '') || tried.includes('click')) { id = await find(); if (id != null) return id; }
    if (await alStep(tab, tried, snap)) seen = true; else if (!seen) away++;
  }
  if (!login) throw Object.assign(new Error('자사몰(알파리뷰) 로그인이 필요합니다'), { login: true });
  // 앱을 누르면 새 탭으로 열리므로 탭이 보이는 보통 창으로 띄운다
  if (await chrome.tabs.get(tab).catch(() => null)) await chrome.tabs.update(tab, { url: CAFE24_LOGIN });
  await chrome.windows.update(win.id, { state: 'normal', focused: true }).catch(() => {});
  await chrome.windows.update(win.id, { width: 1280, height: 880 }).catch(() => {});
  job.say('열린 창에서 카페24 관리자로 로그인해 주세요 · 그다음 할 일은 그 창 아래에 나옵니다');
  tried.length = 0;
  for (const t0 = Date.now(); Date.now() - t0 < NV_LOGIN_MS;) {
    if (job.stop) throw new Error('멈췄습니다');
    await nvSleep(1500);
    id = await find();
    if (id != null) {
      await chrome.windows.update(win.id, { state: 'minimized' }).catch(() => {});
      if (job.dashTab) chrome.windows.update(job.dashTab.windowId, { focused: true }).catch(() => {});
      return id;
    }
    if (!(await chrome.windows.get(win.id).catch(() => null))) { job.winId = null; throw new Error('로그인 창을 닫아 멈췄습니다'); }
    for (const t of await chrome.tabs.query({ windowId: win.id, active: true, url: 'https://*.cafe24.com/*' })) {
      if (t.status !== 'complete') continue;
      if (await alStep(t.id, tried, snap)) job.say('카페24 로그인됨 · 알파리뷰로 들어가는 중 · 멈춰 있으면 그 창 아래 안내대로 눌러 주세요');
    }
  }
  throw new Error('10분 동안 로그인되지 않아 멈췄습니다');
}
// 자사몰 답글 상태 · 알파리뷰의 리뷰를 그대로 ERP 로 넘기고, 카페24 리뷰와 짝을 맞추는 일은 ERP 가 한다
async function alCollect(job, from, to, msg) {
  job.say('자사몰 답글 상태를 확인하는 중');
  const tab = await alOpen(job, !!(msg && msg.login));
  let got = 0;
  for (let page = 1, pages = 1; page <= pages; page++) {
    if (job.stop) throw new Error('수집을 멈췄습니다');
    const r = await alList(tab, { from, to, page, size: 100 });
    if (!alOk(r)) throw new Error('알파리뷰를 읽지 못했습니다(HTTP ' + ((r && r.status) || 0) + ')');
    pages = Math.max(1, Number(r.data.total_pages) || 1);
    got += r.data.results.length;
    job.port.postMessage({ type: 'page', alpha: r.data.results });
    job.say('자사몰 리뷰 ' + got + ' / ' + (Number(r.data.count) || got) + '건 확인하는 중');
  }
  return got;
}

/* ---------- 답글 보내기 ---------- */
const rpText = (s) => String(s == null ? '' : s).replace(/<br\s*\/?>/gi, '\n').replace(/\r\n/g, '\n').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').trim();
const rpSame = (a, b) => rpText(a).replace(/\s+/g, '') === rpText(b).replace(/\s+/g, '');
const rpAuth = (st) => [401, 403].includes(st);
// 지금 달린 답글 {id, text, at} · 없으면 null
async function nvNow(tab, id) {
  const r = await nvExec(tab, nvPageDetail, id);
  if (!r || !r.ok || !r.data) throw Object.assign(new Error('네이버에서 이 리뷰를 읽지 못했습니다(HTTP ' + ((r && r.status) || 0) + ')'), { auth: rpAuth(r && r.status) });
  const c = r.data.reviewComment;
  return c && typeof c === 'object' ? { id: c.commentId || c.id || '', text: rpText(c.unescapeCommentContent || c.commentContent), at: c.updateDate || c.createDate || '' } : null;
}
async function alNow(tab, id, day) {
  const d = (n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  for (let page = 1, pages = 1; page <= pages && page <= 20; page++) {
    const r = await alList(tab, { from: d(-1), to: d(1), page, size: 100 });
    if (!alOk(r)) throw Object.assign(new Error('알파리뷰를 읽지 못했습니다(HTTP ' + ((r && r.status) || 0) + ')'), { auth: rpAuth(r && r.status) });
    const v = r.data.results.find((x) => String(x.id) === String(id));
    if (v) { const c = Array.isArray(v.review_comment) ? v.review_comment[0] : v.review_comment; return c && typeof c === 'object' ? { id: c.id || '', text: rpText(c.content), at: c.updated_at || c.created_at || '' } : null; }
    pages = Math.max(1, Number(r.data.total_pages) || 1);
  }
  throw new Error('알파리뷰에서 이 리뷰를 찾지 못했습니다(지워졌거나 숨겨졌을 수 있습니다)');
}
async function rpSend(job, m) {
  const nv = m.p === 'nv';
  if (job.tab == null || !(await chrome.tabs.get(job.tab).catch(() => null))) {
    job.say(nv ? '스마트스토어를 여는 중' : '알파리뷰를 여는 중');
    job.tab = nv ? await nvOpen(job, new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10)) : await alOpen(job, true);
  }
  job.say('답글을 보내는 중');
  const now = () => (nv ? nvNow(job.tab, m.id) : alNow(job.tab, m.id, m.day));
  const cur = await now();
  if (cur && rpSame(cur.text, m.text)) return { reply: cur };
  if (cur && !rpSame(cur.text, m.prev)) return { exists: cur };
  const o = { id: m.id, text: m.text, replyId: cur ? cur.id : '' };
  let r = await (nv ? nvExec(job.tab, nvPageReply, o) : alReply(job.tab, o));
  // 응답이 끊겼어도 달렸을 수 있어, 실패로 알리기 전에 다시 읽어 본다
  let after = null, read = false;
  const check = async () => { for (let i = 0; i < 4 && !(after && rpSame(after.text, m.text)); i++) { if (i) await nvSleep(700); read = true; after = await now().catch(() => { read = false; return null; }); if (r && !r.ok && r.status) break; } };
  await check();
  // 안 달린 것을 확실히 읽었을 때만 한 번 더 보낸다(두 번 달리지 않게)
  if (!nv && r && !r.ok && !r.status && r.h && read && !(after && rpSame(after.text, m.text))) {
    if (job.snap) job.snap({ reply: 0, err: r.err, has: r.has });
    r = await alDirect(o, r.h);
    await check();
  }
  if (!nv && job.snap && !(r && r.ok)) job.snap({ reply: (r && r.status) || 0, err: r && r.err, has: r && r.has, said: JSON.stringify((r && r.data) || '').slice(0, 300) });
  if (after && rpSame(after.text, m.text)) return { reply: after };
  if (!r || !r.ok) throw Object.assign(new Error(r && rpAuth(r.status) ? (nv ? '스마트스토어' : '알파리뷰') + ' 로그인이 풀렸거나 답글 권한이 없습니다 · 다시 눌러 주세요' : ((r && (r.message || (r.data && typeof r.data.detail === 'string' && r.data.detail) || (r.data && typeof r.data.message === 'string' && r.data.message))) || '답글이 등록되지 않았습니다') + '(HTTP ' + ((r && r.status) || 0) + ')'), { auth: r && rpAuth(r.status) });
  throw new Error('보냈지만 달렸는지 확인하지 못했습니다 · 판매자센터에서 확인해 주세요');
}
const rpOpen = new Set();   // 답글용으로 열어 둔 창 · 수집을 시작하기 전에 닫는다(수집이 그 탭을 쓰다가 닫히지 않게)
async function rpCloseAll() { const l = [...rpOpen]; rpOpen.clear(); await Promise.all(l.map((id) => chrome.windows.remove(id).catch(() => {}))); }
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'review-reply') return;
  const jobs = {};
  let chain = Promise.resolve();
  port.onDisconnect.addListener(() => { Object.values(jobs).forEach((j) => { j.stop = true; if (j.winId != null) { rpOpen.delete(j.winId); chrome.windows.remove(j.winId).catch(() => {}); } }); });
  port.onMessage.addListener((m) => {
    if (m.type !== 'send') return;   // 'ping' 은 이 일꾼이 잠들지 않게 하는 신호
    chain = chain.then(async () => {
      const post = (o) => { try { port.postMessage({ rid: m.rid, ...o }); } catch (e) {} };
      const job = jobs[m.p] || (jobs[m.p] = { port, stop: false, winId: null, tab: null, dashTab: port.sender && port.sender.tab });
      job.say = (message) => post({ type: 'reply-status', message });
      job.snap = (snap) => { try { port.postMessage({ type: 'snap', al: 1, ver: chrome.runtime.getManifest().version, snap }); } catch (e) {} };
      try {
        if (!/^(nv|al)$/.test(m.p) || !m.id || !String(m.text || '').trim()) throw new Error('보낼 답글이 비어 있습니다');
        if (nvRunning) throw new Error('리뷰를 모으는 중입니다 · 끝난 뒤 다시 눌러 주세요');
        post({ type: 'reply-done', ...(await rpSend(job, m)) });
      } catch (e) {
        if (e.auth) { job.tab = null; if (job.winId != null) { rpOpen.delete(job.winId); chrome.windows.remove(job.winId).catch(() => {}); job.winId = null; } }
        post({ type: 'reply-error', message: e.message });
      }
      if (job.winId != null) rpOpen.add(job.winId);
    });
  });
});
