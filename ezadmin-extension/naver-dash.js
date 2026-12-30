// 김비서AI 확장프로그램 · 네이버·쿠팡 리뷰 수집의 ERP 쪽 다리 (1.8.0~ · 쿠팡 1.9.0~)
// ERP 페이지(postMessage) ↔ naver-bg.js(port 'naver-reviews') 사이에서 말을 옮긴다 · 쿠팡은 port 'coupang-reviews'
(() => {
  const toPage = (msg) => window.postMessage({ source: 'baroyam-nv-ext', ...msg }, location.origin);
  let port = null;
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== 'baroyam-dashboard' || !/^(naver|coupang)-reviews-start$/.test(e.data.type)) return;
    if (port) return;
    try {
      port = chrome.runtime.connect({ name: e.data.type.replace('-start', '') });
    } catch (err) {
      // 확장을 새로고침하면 이미 열려 있던 이 화면의 옛 코드는 확장과 끊긴다
      port = null;
      toPage({ type: 'error', message: '확장 프로그램이 새로 바뀌었습니다 · 이 화면을 새로고침(F5)한 뒤 다시 눌러 주세요' });
      return;
    }
    let ended = false;
    const end = () => { ended = true; const p = port; port = null; if (p) p.disconnect(); };
    port.onMessage.addListener((msg) => {
      toPage(msg);
      if (msg.type === 'done' || msg.type === 'error') end();
    });
    port.onDisconnect.addListener(() => {
      port = null;
      if (!ended) toPage({ type: 'error', message: '확장 프로그램과 연결이 끊겼습니다 · 다시 눌러 주세요' });
    });
    port.postMessage({ type: 'start', from: e.data.from, to: e.data.to });
  });
})();
