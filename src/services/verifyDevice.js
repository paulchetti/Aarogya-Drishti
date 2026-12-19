export async function verifyDevice(script, timeout = 90000) {
  if (!window.isSecureContext || !navigator.serviceWorker) {
    throw Error('Open the HTTPS site in a browser with service workers.');
  }
  const channel = new MessageChannel();
  let timer;
  let onClaim;
  try {
    const check = async () => {
      // A previously installed worker can serve this exact release while offline
      // or while the next version waits for tabs with open drafts to close.
      const current = navigator.serviceWorker.controller;
      const registration = current
        ? await navigator.serviceWorker.ready
        : await navigator.serviceWorker.register('/oral-sw.js');
      await navigator.serviceWorker.ready;
      // ready can resolve before the first activation's clients.claim().
      if (!navigator.serviceWorker.controller) {
        await new Promise(resolve => {
          onClaim = resolve;
          navigator.serviceWorker.addEventListener('controllerchange', onClaim, {once:true});
        });
      }
      const worker = registration.active;
      if (!worker || worker !== navigator.serviceWorker.controller) {
        throw Error('Close all tabs for this site, then reopen it to finish setup.');
      }
      const status = await new Promise(resolve => {
        channel.port1.onmessage = event => resolve(event.data);
        worker.postMessage('check-offline',[channel.port2]);
      });
      if (!status.complete || !status.assets.includes(new URL(script).pathname)) {
        throw Error('Incomplete or outdated download. Reopen online and retry setup.');
      }
    };
    await Promise.race([check(), new Promise((_,reject)=>{
      timer = setTimeout(()=>reject(Error('Offline storage verification timed out. Check storage and reconnect.')),timeout);
    })]);
  } finally {
    if (onClaim) navigator.serviceWorker.removeEventListener('controllerchange',onClaim);
    clearTimeout(timer);
    channel.port1.close();
  }
}
