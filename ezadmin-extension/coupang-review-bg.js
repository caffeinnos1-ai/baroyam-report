// 김비서AI 확장프로그램 · 쿠팡 상품평 수집 (1.9.0~ · 2026-12-30)
// ERP 리뷰수집 › "리뷰 업데이트"가 네이버 다음에 부른다 · 로그인된 쿠팡 윙의 상품평 화면을 새 창으로 열어 기간을 넣고 검색한 뒤 표를 읽는다(읽기만).
// 화면 다루는 법은 예전 PC 리뷰 수집기(review-collector/src/scrapers/coupang.mjs)를 옮긴 것 ·
//   윙은 한 번에 1개월까지만 조회되고 날짜를 하나 바꿀 때마다 검사하므로, 24일씩 나누고 누르는 순서도 그 안에 들게 짠다.
// 기다리는 일은 모두 여기(심부름꾼)서 한다 · 내려 둔 창 안의 타이머는 크롬이 늦추기 때문.
// 표의 칸은 뜻을 풀지 않고 그대로 ERP 로 넘긴다(저장 모양은 index.html 의 fromCoupang).

const CP_REVIEW_URL = 'https://wing.coupang.com/tenants/cs/product/review';
const CP_CHUNK = 24, CP_SPAN = 28, CP_DAY = 864e5, CP_BLANK = /^(등록된 내용이 없습니다\.?)?$/;

// ---- 아래 함수들은 윙 화면 안에서 돈다(바깥 변수를 쓰지 못함) ----
function cpPageState() {
  const vis = (e) => e.getClientRects().length > 0;
  const table = [...document.querySelectorAll('table')].find((t) => /등록일/.test(t.textContent) && /상품평 코멘트/.test(t.textContent));
  const total = [...document.querySelectorAll('body *')].filter((n) => n.children.length < 4 && /^총\s*[\d,]+\s*개$/.test(n.textContent.trim())).pop();
  const act = document.querySelector('[data-wuic-props="name:paging"] [data-wuic-attrs*="active"]');
  const next = document.querySelector('[data-wuic-props="name:paging"] [data-wuic-partial="next"]:not([data-wuic-attrs*="disabled"]) a');
  const load = document.querySelector('img[alt="loading..."]');
  const rows = [...document.querySelectorAll('tr')].map((tr) => {
    const td = [...tr.querySelectorAll(':scope > td')], a = td[2] && td[2].querySelector('a[href]');
    return { cells: td.map((c) => c.textContent.replace(/\s+/g, ' ').trim()), url: a ? a.href : '', imgs: td[5] ? [...td[5].querySelectorAll('img')].map((i) => i.src).filter((u) => /^https:/.test(u)) : [] };
  }).filter((r) => r.cells.length >= 7 && /\d{4}\D+\d{1,2}\D+\d{1,2}/.test(r.cells[1]));   // [펼침, 등록일, 노출상품ID(옵션ID), 상품명, 별점, 코멘트, 작성자]
  return {
    host: location.host, path: location.pathname, ready: [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')].some((h) => vis(h) && h.textContent.trim() === '상품평')
      || (location.pathname.startsWith('/tenants/cs/product/review') && (!!table || [...document.querySelectorAll('button')].some((b) => vis(b) && b.textContent.includes('검색 열기')))),
    denied: /^\s*Access Denied/i.test(document.body ? document.body.innerText : ''),
    loading: !!(load && vis(load)), table: !!table, marked: !!document.querySelector('[data-baroyam-old]'), total: total ? +total.textContent.replace(/\D/g, '') : null,
    active: act ? act.getAttribute('data-wuic-attrs') + act.textContent.trim() : '', next: !!next, rows,
  };
}
// 실패했을 때 화면이 어떤 모양이었는지 · 제목·단추·표 머리글 같은 화면 글자만 담고 리뷰 글·이름은 담지 않는다(ERP 가 brand-files 에 남겨 고칠 때 본다)
function cpPageSnap() {
  const vis = (e) => e.getClientRects().length > 0, t = (e) => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 40);
  const all = (q, f) => [...document.querySelectorAll(q)].filter(vis).slice(0, 40).map(f || t);
  return {
    host: location.host, path: location.pathname, title: document.title.slice(0, 60), size: innerWidth + 'x' + innerHeight, state: document.visibilityState,
    heads: all('h1,h2,h3,h4,h5,h6,[role=heading]'), buttons: all('button,[role=button],input[type=submit]'), th: all('th'),
    selects: all('select', (s) => [...s.options].map((o) => o.value).join('|').slice(0, 80)), inputs: all('input', (i) => i.type + ':' + (i.name || i.id || i.placeholder || '').slice(0, 30)),
    dates: all('[data-wuic-props*="date"]', (e) => e.getAttribute('data-wuic-props').slice(0, 80)).slice(0, 6), paging: all('[data-wuic-props*="paging"],[class*=paging],[class*=pagination]').slice(0, 3), total: ([...document.querySelectorAll('body *')].map(t).filter((x) => /^총\s*[\d,]+/.test(x) && x.length < 20).pop()) || '', frames: document.querySelectorAll('iframe').length,
  };
}
// 검색 칸 펴기 → 두 달력의 지금 날짜
function cpPageForm() {
  const vis = (e) => e.getClientRects().length > 0;
  const go = [...document.querySelectorAll('button')].filter(vis).find((b) => b.type === 'submit' && /검색/.test(b.textContent) || b.textContent.trim() === '검색');
  if (!go) {
    const o = [...document.querySelectorAll('button')].find((b) => vis(b) && b.textContent.includes('검색 열기'));
    if (o) o.click();
    return { wait: o ? '검색 칸이 열리기를' : '검색 단추를' };
  }
  const d = [...document.querySelectorAll('[data-wuic-props^="name:datepk lang:"]')].filter(vis).map((p) => (p.getAttribute('data-wuic-props').match(/date:(\d{4}-\d{2}-\d{2})/) || [])[1]);
  return d.length === 2 && d[0] && d[1] ? { start: d[0], end: d[1] } : { wait: '날짜 칸을' };
}
// 달력 한 걸음 · 부를 때마다 하나만 누른다
function cpPageDate({ i, date }) {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const p = [...document.querySelectorAll('[data-wuic-props^="name:datepk lang:"]')].filter(vis)[i];
  if (!p) return { did: 'none' };
  if (p.getAttribute('data-wuic-props').includes('date:' + date)) return { did: 'done' };
  const cal = p.querySelector('[data-wuic-partial="calendar"]');
  if (!vis(cal)) { const o = p.querySelector('[data-wuic-partial="datepk"]'); if (o) o.click(); return { did: 'open' }; }
  const title = ((cal.querySelector('[data-wuic-partial="title"]') || {}).textContent || '').trim(), m = title.match(/(\d{4})년\s*(\d{1,2})월/);
  if (!m) return { did: 'none' };
  const diff = (+date.slice(0, 4) * 12 + +date.slice(5, 7)) - (+m[1] * 12 + +m[2]);
  const el = diff ? cal.querySelector('[data-wuic-partial="arrow-' + (diff < 0 ? 'left' : 'right') + '"]') : cal.querySelector('[data-wuic-action="day-clicked"][data-wuic-props~="date:' + date + '"]');
  if (!el) return { did: 'none' };
  el.click();
  return { did: diff ? 'arrow' : 'day', title };
}
function cpPageTitle(i) {
  const p = [...document.querySelectorAll('[data-wuic-props^="name:datepk lang:"]')].filter((e) => e.getClientRects().length > 0)[i];
  const t = p && p.querySelector('[data-wuic-partial="calendar"] [data-wuic-partial="title"]');
  return t ? t.textContent.trim() : '';
}
// 윙이 화면 안에 띄우는 안내 상자("검색 기간은 1개월 이내로…")를 닫고 그 글을 돌려준다
function cpPageModal() {
  for (const b of [...document.querySelectorAll('button,a,span[role=button]')].filter((e) => e.getClientRects().length > 0 && /^(확인|닫기|OK)$/i.test(e.textContent.trim()))) {
    let n = b;
    for (let d = 0; d < 6 && n.parentElement; d++) {
      n = n.parentElement;
      if (!/fixed|absolute/.test(getComputedStyle(n).position)) continue;
      const t = n.textContent.replace(/\s+/g, ' ').trim();
      if (t.length < 4 || t.length > 300 || !/기간|날짜|검색|조회/.test(t)) continue;
      b.click();
      return t.replace(/\s*(확인|닫기|OK)\s*$/i, '');
    }
  }
  return '';
}
function cpPageGo({ what, page }) {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  document.querySelectorAll('[data-baroyam-old]').forEach((e) => e.removeAttribute('data-baroyam-old'));
  const tr = [...document.querySelectorAll('tr')].find((x) => x.querySelectorAll(':scope > td').length >= 7);
  if (tr) tr.setAttribute('data-baroyam-old', '1');   // 이 표시가 사라지면 표가 새로 그려진 것
  let el = null;
  if (what === 'mark') return true;
  if (what === 'next') {
    el = document.querySelector('[data-wuic-props="name:paging"] [data-wuic-partial="next"]:not([data-wuic-attrs*="disabled"]) a');
    // 쪽 단추 모양이 다르면 표 아래에서 다음 쪽 숫자 → 없으면 '다음' 화살표
    if (!vis(el)) {
      const low = [...document.querySelectorAll('a,button,li,span')].filter((e) => vis(e) && tr && (tr.compareDocumentPosition(e) & 4) && !e.closest('tr'));
      el = low.filter((e) => e.textContent.trim() === String(page)).pop()
        || low.find((e) => /next|다음/i.test(e.className + ' ' + (e.getAttribute('aria-label') || '') + ' ' + (e.title || '') + ' ' + e.textContent.trim().slice(0, 6)) && !/disabled/i.test(e.className) && !e.disabled);
    }
  } else el = [...document.querySelectorAll('button')].filter(vis).find((b) => b.type === 'submit' && /검색/.test(b.textContent) || b.textContent.trim() === '검색');
  if (el) el.click();
  return !!el;
}
// "상품평 코멘트만 모아보기" 스위치 · 글자 바로 왼쪽에 보이는 것이 스위치다(실제 화면) → 그 자리에 있는 것부터, 안 되면 스위치로 보이는 것을 차례로(k)
// 켜졌는지는 부른 쪽이 "총 n개"가 줄었는지로 안다
function cpPageOnly(k) {
  const lab = [...document.querySelectorAll('body *')].filter((e) => e.getClientRects().length > 0 && e.textContent.trim() === '상품평 코멘트만 모아보기').pop();
  if (!lab) return '';
  lab.scrollIntoView({ block: 'center' });
  const q = lab.getBoundingClientRect(), list = [];
  for (const dx of [20, 28, 12, 36]) {
    const e = document.elementFromPoint(q.left - dx, q.top + q.height / 2);
    if (e && !e.contains(lab) && !e.closest('table')) list.push(e);
  }
  let box = lab;
  for (let d = 0; d < 4 && box.parentElement; d++) {
    box = box.parentElement;
    if (box.querySelector('table,select')) break;
    list.push(...box.querySelectorAll('input[type=checkbox],[role=switch],[role=checkbox],[data-wuic-props*="switch"],[data-wuic-props*="toggle"],[class*=switch],[class*=toggle]'));
  }
  list.push(lab.closest('label') || lab);
  const el = [...new Set(list)][k];
  if (!el) return '';
  el.click();
  return el.tagName + '.' + String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).slice(0, 40);
}
// "10개씩 보기"가 보통 선택칸이 아닐 때 · 한 번은 펴고, 다음 번은 "50개씩 보기"를 고른다
function cpPageSize(step) {
  if (step === 'select') {
    const s = [...document.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.value === '50'));
    if (!s || s.value === '50') return s ? 'already' : '';
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '50');
    s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true }));
    return 'set';
  }
  const el = [...document.querySelectorAll('body *')].filter((e) => e.getClientRects().length > 0 && !e.closest('select') && e.textContent.trim() === (step ? '50개씩 보기' : '10개씩 보기')).pop();
  if (el) el.click();
  return !!el;
}
// ---------------------------------------------------------------------------

const cpAdd = (s, n) => new Date(Date.parse(s) + n * CP_DAY).toISOString().slice(0, 10);
const cpDist = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / CP_DAY);
// 두 달력을 어떤 순서로 누를지 · 중간에도 시작 ≤ 끝, 한 달 이내가 되게 한다(예전 수집기 planRangeMoves)
function cpMoves(cur, target) {
  const out = []; let { start, end } = cur;
  const push = (i, d) => { if ((i ? end : start) === d) return; out.push({ i, date: d }); if (i) end = d; else start = d; };
  const ok = (a, b) => a <= b && cpDist(a, b) + 1 <= CP_SPAN;
  if (ok(target.start, end)) { push(0, target.start); push(1, target.end); return out; }
  if (ok(start, target.end)) { push(1, target.end); push(0, target.start); return out; }
  if (start !== end) { if (Math.abs(cpDist(start, target.start)) <= Math.abs(cpDist(end, target.start))) push(1, start); else push(0, end); }
  for (let g = 0; start !== target.start && g < 200; g++) {
    const d = cpDist(start, target.start), n = Math.abs(d) <= CP_CHUNK ? target.start : cpAdd(start, d > 0 ? CP_CHUNK : -CP_CHUNK);
    if (d < 0) { push(0, n); push(1, n); } else { push(1, n); push(0, n); }
  }
  push(1, target.end);
  return out;
}

async function cpAlive(job) {
  if (job.stop) throw new Error('수집을 멈췄습니다');
  const t = await chrome.tabs.get(job.tabId).catch(() => null);
  if (!t) { job.winId = null; throw Object.assign(new Error('쿠팡 창을 닫아 쿠팡은 건너뛰었습니다'), { closed: true }); }
  return t;
}
const cpRun = (job, fn, arg) => nvExec(job.tabId, fn, arg === undefined ? null : arg);
// fn 이 값을 줄 때까지 · 화면이 넘어가는 순간의 실행 오류는 다시 해 본다
async function cpWait(job, ms, what, fn) {
  const t0 = Date.now(); let last = null;
  while (Date.now() - t0 < ms) {
    await cpAlive(job);
    try { const v = await fn(Date.now() - t0); if (v) return v; } catch (e) { if (e.stop || e.closed) throw e; last = e; }
    await nvSleep(300);
  }
  throw new Error('쿠팡 화면에서 ' + what + ' 찾지 못했습니다' + (last ? '(' + last.message + ')' : ''));
}
async function cpModal(job) {
  const m = await cpRun(job, cpPageModal);
  if (m) throw Object.assign(new Error('쿠팡이 조회를 거절했습니다 · ' + m), { stop: true });
}

// 창을 보이게 · 내려 둔 창의 탭을 북마크·탭 없는 창으로 꺼낸다(탭은 그대로라 하던 일이 이어짐)
async function cpShow(job, focused) {
  const w = await chrome.windows.create({ tabId: job.tabId, type: 'popup', focused, width: 1280, height: 880 }).catch(() => null);
  if (w) job.winId = w.id;
  else await chrome.windows.update(job.winId, { state: 'normal', focused }).catch(() => {});
}
async function cpOpen(job) {
  // 1.9.5 · 창은 내려 둔 채 모은다(사용자 요청 · 수집 과정을 보고 싶지 않음) · 로그인이 필요할 때만 앞에 띄우고, 로그인하면 다시 내린다
  const win = await nvHidden(CP_REVIEW_URL);
  job.winId = win.id; job.tabId = win.tabs[0].id;
  const t0 = Date.now(); let shown = false, moved = 0, movedAt = Date.now();
  while (Date.now() - t0 < NV_LOGIN_MS) {
    await nvSleep(1000);
    const t = await cpAlive(job);
    if (t.status !== 'complete' && Date.now() - t0 < 20000) continue;
    const s = await cpRun(job, cpPageState).catch(() => null);
    if (s && s.denied) throw new Error('쿠팡이 이 크롬의 접속을 막았습니다(Access Denied) · 잠시 뒤 다시 해 주세요');
    if (s && s.ready && s.host === 'wing.coupang.com') {
      if (shown) {
        await chrome.windows.update(job.winId, { state: 'minimized' }).catch(() => {});
        if (job.dashTab) chrome.windows.update(job.dashTab.windowId, { focused: true }).catch(() => {});
      }
      return;
    }
    // 로그인 뒤 윙 첫 화면으로 간 경우 · 상품평 화면으로 보낸다(로그인·본인 확인 화면은 주소가 달라 건드리지 않음)
    if (s && s.host === 'wing.coupang.com' && !/login/i.test(s.path) && !s.path.startsWith('/tenants/cs/product/review')) {
      if (moved < 5 && Date.now() - movedAt > 3000) { moved++; movedAt = Date.now(); await chrome.tabs.update(job.tabId, { url: CP_REVIEW_URL }).catch(() => {}); }
      continue;
    }
    if (!shown && Date.now() - t0 > (s && s.host === 'wing.coupang.com' ? 15000 : 4000)) {
      shown = true;
      await cpShow(job, true);
      job.say('열린 창에서 쿠팡윙에 로그인해 주세요 · 로그인하면 창이 내려가고 저절로 모읍니다(건너뛰려면 창을 닫으세요)');
    }
  }
  throw new Error('10분 동안 쿠팡에 로그인되지 않아 멈췄습니다');
}

async function cpPickDate(job, m) {
  const t0 = Date.now();
  while (Date.now() - t0 < 25000) {
    await cpAlive(job);
    const r = await cpRun(job, cpPageDate, m);
    if (r.did === 'done') { await cpModal(job); return; }
    await nvSleep(r.did === 'open' ? 600 : 250);
    if (r.did === 'arrow') await cpWait(job, 5000, '달력의 다음 달을', async () => (await cpRun(job, cpPageTitle, m.i)) !== r.title);
    if (r.did === 'day') { await nvSleep(400); await cpModal(job); }
  }
  throw new Error('쿠팡 달력에서 ' + m.date + ' 을 고르지 못했습니다');
}
// 새 표가 다 그려질 때까지 · 두 번 이어 같은 모양이고, 옛 표가 아니고, 날짜가 물어본 기간 안일 때
// before = 앞 쪽(쪽을 넘긴 뒤) · same = 쪽은 그대로인데 스위치·개수만 바꾼 뒤
async function cpTable(job, c, before, same, limit) {
  let sig = '';
  return cpWait(job, limit || 25000, '상품평 표를', async (ms) => {
    await cpModal(job);
    const s = await cpRun(job, cpPageState), now = JSON.stringify([s.active, s.total, s.rows]), still = now === sig;
    sig = now;
    if (s.loading || !s.table || !still || ms < 900) return null;
    // 같은 고객이 같은 글을 여러 개 남기기도 해 앞뒤 쪽의 줄이 똑같을 수 있다 · 줄이 같으면 표가 새로 그려졌는지·쪽 번호가 바뀌었는지로 본다
    if (same) { if (JSON.stringify([s.total, s.rows]) === JSON.stringify([same.total, same.rows])) return null; }
    else if (before) {
      const moved = s.active !== before.active, fresh = JSON.stringify(s.rows) !== JSON.stringify(before.rows);
      if (!fresh && !(moved && (!s.marked || ms > 5000))) return null;
      if (s.active && !moved) return null;
    } else if (s.marked && ms < 6000) return null;
    const out = s.rows.some((r) => { const d = (r.cells[1].match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/) || []).slice(1).map((x) => x.padStart(2, '0')).join('-'); return d && (d < c.start || d > c.end); });
    return out ? null : s;
  });
}
// 50개씩 보기 · 바꾸는 순간 윙이 스스로 다시 검색하고 검색 칸을 접는다(그래서 검색 칸을 펴기 전에 먼저 한다 · 12-31 실제 화면 기록으로 확인)
async function cpSize50(job, c, s) {
  if (!(s.total > s.rows.length) || s.rows.length >= 50) return s;
  await cpRun(job, cpPageGo, { what: 'mark' });
  const how = await cpRun(job, cpPageSize, 'select');
  if (how === 'already') return s;
  if (!how) { if (!(await cpRun(job, cpPageSize, 0))) return s; await nvSleep(500); if (!(await cpRun(job, cpPageSize, 1))) return s; }
  return cpTable(job, c, null, s, 12000).catch((e) => { if (e.stop || e.closed) throw e; return s; });
}
async function cpChunk(job, c, label, got) {
  // 윙은 "지난 30일 · 판매중"으로 열린다 → 최근 30일은 검색 칸을 건드리지 않는다 · 그보다 앞은 50개씩을 먼저 맞춘 뒤 칸을 펴고 달력 → 검색
  const any = { start: '0000-00-00', end: '9999-99-99' };
  let s = await cpSize50(job, c.quick ? c : any, await cpTable(job, c.quick ? c : any, null));
  if (!c.quick) {
    const form = await cpWait(job, 12000, '검색 칸을', async () => { const f = await cpRun(job, cpPageForm); return f.wait ? null : f; });
    for (const m of cpMoves(form, c)) await cpPickDate(job, m);
    await nvSleep(400);
    if (!(await cpRun(job, cpPageGo, { what: 'search' }))) throw new Error('쿠팡 화면에서 검색 단추를 찾지 못했습니다');
    s = await cpTable(job, c, null);
  }
  let n = 0;
  // 코멘트만 모아보기 켜기 · "등록된 내용이 없습니다"가 하나도 없으면 이미 켜진 것 · 누른 뒤 총 개수가 줄면 켜진 것, 늘면 켜져 있던 것을 끈 것이라 다시 누른다
  // (켜도 글 칸이 빈 상품평이 조금 남아, 빈 글이 있는지로 판단하면 도로 꺼 버린다 · 12-31 실제로 341건이 181건으로 들어온 원인)
  let on = !s.rows.some((r) => CP_BLANK.test(r.cells[5])), how = on ? '이미 켜짐' : '';
  const flip = async (k) => {
    const old = s;
    await cpRun(job, cpPageGo, { what: 'mark' });
    const el = await cpRun(job, cpPageOnly, k);
    if (el) s = await cpTable(job, c, null, old, 12000).catch((e) => { if (e.stop || e.closed) throw e; return old; });
    return { el, diff: s.total - old.total };
  };
  for (let k = 0; k < 10 && !on; k++) {
    job.say('상품평 코멘트만 모아보기를 켜는 중' + label);
    let f = await flip(k);
    if (!f.el) break;
    if (f.diff > 0) f = await flip(k);
    if (f.diff < 0) { on = true; how = f.el; }
  }
  s = await cpSize50(job, c, s);
  const total = s.total, pages = [];
  for (let k = 1; k < 2000; k++) {
    pages.push(on ? s.rows : s.rows.filter((r) => !CP_BLANK.test(r.cells[5]))); n += s.rows.length;   // 끝내 못 켰으면 전부 읽고 글 없는 것만 버린다
    job.say('쿠팡 상품평 ' + (got + n) + (total != null ? ' / ' + (got + total) : '') + '건 읽는 중' + label);
    if (total != null ? n >= total || !s.rows.length : !s.next) break;
    if (!(await cpRun(job, cpPageGo, { what: 'next', page: k + 1 }))) break;
    s = await cpTable(job, c, s);
  }
  if (total != null && n < total) throw new Error('쿠팡 상품평 ' + total + '건 중 ' + n + '건만 읽혔습니다');
  job.info = (job.info || []).concat({ from: c.start, to: c.end, total, read: n, pages: pages.length, blank: pages.reduce((a, p) => a + p.filter((r) => CP_BLANK.test(r.cells[5])).length, 0), on, how, shown: job.shown || '' });
  return pages;
}
async function cpCollect(job, from, to) {
  try { const n = await cpCollectAll(job, from, to); job.port.postMessage({ type: 'info', info: job.info, ver: chrome.runtime.getManifest().version }); return n; }
  catch (e) {
    const snap = job.winId != null && !job.stop ? await cpRun(job, cpPageSnap).catch(() => null) : null;
    if (snap) try { job.port.postMessage({ type: 'snap', message: e.message, snap, ver: chrome.runtime.getManifest().version }); } catch (x) {}
    throw e;
  }
}
async function cpCollectAll(job, from, to) {
  job.say('쿠팡 윙을 여는 중');
  await cpOpen(job);
  const chunks = [];
  // 오늘까지면 최근 30일은 윙의 "지난 30일" 그대로 한 번에(물어본 것보다 넓을 수 있음) · 그보다 앞만 달력으로 24일씩
  const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), q = cpAdd(today, -29);
  const last = to; if (to === today) to = cpAdd(q, -1);
  for (let a = from; a <= to; a = cpAdd(a, CP_CHUNK)) chunks.unshift({ start: a, end: cpAdd(a, CP_CHUNK - 1) < to ? cpAdd(a, CP_CHUNK - 1) : to });
  if (last === today) chunks.unshift({ start: q, end: today, quick: true });
  let got = 0;
  for (let k = 0; k < chunks.length; k++) {
    const label = chunks.length > 1 ? ' (' + (k + 1) + ' / ' + chunks.length + ')' : '';
    let pages;
    try { pages = await cpChunk(job, chunks[k], label, got); }
    catch (e) {
      if (job.stop || e.closed) throw e;
      // 화면을 새로 열어 한 번만 더 · 내려 둔 창이라 쿠팡이 화면을 덜 그렸을 수 있으니 이때만 창을 보이게 둔다
      job.shown = e.message; await cpShow(job, false);
      job.say('쿠팡 화면을 다시 여는 중' + label);
      await chrome.tabs.update(job.tabId, { url: CP_REVIEW_URL }); await nvSleep(1500);
      await cpWait(job, 30000, '상품평 화면을', async () => (await cpRun(job, cpPageState)).ready);
      pages = await cpChunk(job, chunks[k], label, got);
    }
    pages.forEach((rows) => { got += rows.length; job.port.postMessage({ type: 'page', rows }); });
  }
  return got;
}
