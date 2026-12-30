// Runs only on the SERPdeck page. Passes its requests to background.js and the answers back.
// The page cannot reach the extension in any other way.
const VERSION = chrome.runtime.getManifest().version;
const post = m => window.postMessage({ serpdeckHelper: 'answer', version: VERSION, ...m }, location.origin);

window.addEventListener('message', async e => {
  const m = e.data;
  if (e.source !== window || e.origin !== location.origin || m?.serpdeckHelper !== 'ask') return;
  if (m.op === 'ping') return post({ id: m.id, ok: true });
  try { post({ id: m.id, ...await chrome.runtime.sendMessage({ op: m.op, args: m.args }) }); }
  // After the extension is updated or removed, this copy of the script can no longer reach it.
  catch { post({ id: m.id, ok: false, code: 'gone', error: 'The extension was updated or turned off. Reload the page.' }); }
});
