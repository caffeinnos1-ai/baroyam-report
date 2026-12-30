// 김비서AI 확장프로그램 · 리뷰 답글 달기 + 자사몰(알파리뷰) 답글 상태 읽기 (1.10.0~ · 2026-12-31)
// ERP 리뷰수집하기의 "전송"이 부른다 · 네이버는 로그인된 스마트스토어센터, 카페24 자사몰은 로그인된 알파리뷰 관리자 화면 안에서
// 그 화면이 쓰는 주소로 보낸다(예전 PC 리뷰 수집기의 naver-replies · caffeinnos-replies 와 같은 방식).
// 자사몰 리뷰는 알파리뷰 앱이 보여 주므로 카페24 게시판 댓글로 달면 고객에게 보이지 않는다.
// 보내기 직전에 지금 달린 답글을 다시 읽어, ERP 가 알던 것과 다르면 덮어쓰지 않고 알려 준다 · 보낸 뒤에는 다시 읽어 정말 달렸는지 본다.
// nvOpen·nvExec·nvHidden·nvSleep 은 naver-bg.js 것을 같이 쓴다.

const AL_URL = 'https://alphwidget.com/dashboard/review/list/list';
const CAFE24_LOGIN = 'https://eclogin.cafe24.com/Shop/';

// ---- 화면 안에서 도는 함수(바깥 변수를 쓰지 못함) ----
async function alPageList({ from, to, page, size }) {
  try {
    const q = new URLSearchParams({ page_size: String(size), page: String(page), from_date: from, to_date: to, ordering: 'latest', shop_id: '5637' });
    const r = await fetch('https://review.alphwidget.com/v2/shops/5637/reviews?' + q, { credentials: 'include' });
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => null) };
  } catch (e) { return { ok: false, status: 0, data: null }; }
}
async function alPageReply({ id, text, replyId }) {
  try {
    const r = await fetch('https://review.alphwidget.com/shops/5637/reviews/reviewlist/comment/update/' + encodeURIComponent(id), {
      method: 'PATCH', credentials: 'include', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(replyId ? { content: text, id: replyId } : { content: text }),
    });
    return { ok: r.ok, status: r.status };
  } catch (e) { return { ok: false, status: 0 }; }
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
// 로그인된 알파리뷰 탭 찾기 · 없으면 창을 내려 둔 채 열어 보고, 로그인이 필요하면 login 일 때만 카페24 관리자 로그인 창을 띄운다
// (알파리뷰는 따로 로그인 화면이 없고, 카페24 관리자 › 앱 › 알파리뷰 관리하기로 들어가면 로그인된다)
async function alOpen(job, login) {
  const day = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  const probe = (id) => nvLimit(nvExec(id, alPageList, { from: day, to: day, page: 1, size: 1 }), 12000).catch(() => null);
  const find = async () => {
    for (const t of await chrome.tabs.query({ url: 'https://alphwidget.com/*' })) if (!t.discarded && t.status === 'complete' && alOk(await probe(t.id))) return t.id;
    return null;
  };
  let id = await find();
  if (id != null) return id;
  const win = await nvHidden(AL_URL), tab = win.tabs[0].id;
  job.winId = win.id;
  for (let i = 0, tries = 0; i < 25 && tries < 3; i++) {
    if (job.stop) throw new Error('멈췄습니다');
    await nvSleep(800);
    const t = await chrome.tabs.get(tab).catch(() => null);
    if (!t) break;
    if (t.status !== 'complete') continue;
    tries++;
    if (alOk(await probe(tab))) return tab;
  }
  if (!login) throw Object.assign(new Error('자사몰(알파리뷰) 로그인이 필요합니다'), { login: true });
  // 앱을 누르면 새 탭으로 열리므로 탭이 보이는 보통 창으로 띄운다
  if (await chrome.tabs.get(tab).catch(() => null)) await chrome.tabs.update(tab, { url: CAFE24_LOGIN });
  await chrome.windows.update(win.id, { state: 'normal', focused: true }).catch(() => {});
  await chrome.windows.update(win.id, { width: 1280, height: 880 }).catch(() => {});
  job.say('열린 창에서 카페24 관리자로 로그인한 뒤 앱 › 알파리뷰 › 관리하기를 눌러 주세요 · 알파리뷰가 열리면 저절로 이어집니다');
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
    const r = await nvExec(tab, alPageList, { from, to, page, size: 100 });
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
    const r = await nvExec(tab, alPageList, { from: d(-1), to: d(1), page, size: 100 });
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
  const r = await nvExec(job.tab, nv ? nvPageReply : alPageReply, { id: m.id, text: m.text, replyId: cur ? cur.id : '' });
  // 응답이 끊겼어도 달렸을 수 있어, 실패로 알리기 전에 다시 읽어 본다
  let after = null;
  for (let i = 0; i < 4 && !(after && rpSame(after.text, m.text)); i++) { if (i) await nvSleep(700); after = await now().catch(() => null); if (r && !r.ok && r.status) break; }
  if (after && rpSame(after.text, m.text)) return { reply: after };
  if (!r || !r.ok) throw Object.assign(new Error(r && rpAuth(r.status) ? (nv ? '스마트스토어' : '알파리뷰') + ' 로그인이 풀렸거나 답글 권한이 없습니다 · 다시 눌러 주세요' : ((r && r.message) || '답글이 등록되지 않았습니다') + '(HTTP ' + ((r && r.status) || 0) + ')'), { auth: r && rpAuth(r.status) });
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
