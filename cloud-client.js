(() => {
  const url = window.EXHIBIT_CLOUD_URL || '';
  const prefix = 'exhibit_outbox_v2_';
  const configured = /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(url);
  const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,'0')).join('');
  let busy = false;
  let lastQueuedAt = 0;
  async function post(body) {
    const response = await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(body),redirect:'follow'});
    if (!response.ok) throw Error('網路回應失敗');
    const data = await response.json();
    if (!data.ok) throw Error(data.error || '雲端回應失敗');
    return data;
  }
  const status = message => window.dispatchEvent(new CustomEvent('exhibit-cloud-status',{detail:message}));
  function pending() {
    const keys = [];
    for (let i=0;i<localStorage.length;i++) {
      const k=localStorage.key(i); if (k && k.startsWith(prefix)) keys.push(k);
    }
    return keys.sort((a,b) => {
      try {
        const x=JSON.parse(localStorage.getItem(a)), y=JSON.parse(localStorage.getItem(b));
        return (x.queuedAt || 0) - (y.queuedAt || 0) || a.localeCompare(b);
      } catch (_) { return a.localeCompare(b); }
    });
  }
  async function flush() {
    if (!configured || busy) return;
    busy=true;
    try {
      for (const k of pending()) {
        const raw=localStorage.getItem(k); if (!raw) continue;
        await post(JSON.parse(raw)); localStorage.removeItem(k);
      }
      status('雲端已同步');
    } catch (_) { status('尚有資料未同步，將自動重試'); }
    finally { busy=false; }
  }
  function append(type,recordId,data) {
    if (!configured) return false;
    const eventId=uid();
    lastQueuedAt = Math.max(Date.now(), lastQueuedAt + 1);
    try { localStorage.setItem(prefix+eventId,JSON.stringify({action:'append',eventId,type,recordId:recordId||uid(),data,queuedAt:lastQueuedAt})); }
    catch (_) { status('無法暫存，請通知現場人員'); return false; }
    status('正在同步雲端'); flush(); return true;
  }
  function board() {
    return new Promise((resolve,reject) => {
      const cb='exhibitCb_'+uid(), script=document.createElement('script');
      let done=false;
      const timer=setTimeout(() => finish(Error('讀取逾時')),15000);
      function finish(err,data) {
        if (done) return; done=true;
        clearTimeout(timer); delete window[cb]; script.remove();
        if (err) reject(err); else resolve(data);
      }
      window[cb]=data => data.ok ? finish(null,data) : finish(Error(data.error));
      script.onerror=() => finish(Error('讀取失敗'));
      script.src=url+'?action=board&callback='+cb+'&t='+Date.now();
      document.head.appendChild(script);
    });
  }
  window.ExhibitCloud={configured,uid,append,board,admin:key=>post({action:'admin',key}),flush};
  window.addEventListener('online',flush);
  if (configured) { setInterval(flush,15000); flush(); }
})();
