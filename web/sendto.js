// Send a file straight to WhatsApp or email from any Termite edition (Android app, Windows/Linux app, or a browser).
const T = window.termite;
const android = !!window.TermiteAndroid, desktop = !!window.termiteNet?.shareFile;
const toB64 = async blob => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };

/** The file goes into a WhatsApp chat with `text` as its message. */
export async function whatsapp(blob, filename, text = ''){
  const mime = blob.type || 'application/octet-stream';
  if (android && TermiteAndroid.shareToChat) { const b64 = await toB64(blob);
    let r = TermiteAndroid.shareToChat(b64, filename, mime, 'com.whatsapp', '', text); if (r === 'missing') r = TermiteAndroid.shareToChat(b64, filename, mime, 'com.whatsapp.w4b', '', text);
    if (r === 'missing') { TermiteAndroid.share(b64, filename, mime); T.status('WhatsApp isn\'t installed, so the share menu opened instead.', 6000); } else T.status('Pick the chat or group in WhatsApp. Everything is attached.', 6000); return; }
  if (desktop) { const r = await window.termiteNet.shareFile(new Uint8Array(await blob.arrayBuffer()), filename, 'whatsapp', { text: text.slice(0, 1500) });
    T.status(r?.copied ? 'WhatsApp is opening with your message. The file is copied: open the chat and press Ctrl+V to attach it.' : 'Saved to Downloads › Termite. Drag it into the WhatsApp chat.', 10000); return; }
  const file = new File([blob], filename, { type: mime });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], text, title: filename }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  await T.save(blob, filename); window.open('https://wa.me/?text=' + encodeURIComponent(text.slice(0, 1500)), '_blank');
  T.status('Saved the file. WhatsApp is opening with your message: attach the saved file with the paperclip › Document.', 10000);
}

/** A new email with the file attached, subject and message filled in. */
export async function email(blob, filename, subject = '', body = '', to = ''){
  const mime = blob.type || 'application/octet-stream';
  if (android && TermiteAndroid.email) { const r = TermiteAndroid.email(await toB64(blob), filename, mime, to, subject, body); if (String(r).startsWith('error')) T.status('Couldn\'t open email: ' + r.slice(6), 7000); return; }
  if (desktop) { const r = await window.termiteNet.shareFile(new Uint8Array(await blob.arrayBuffer()), filename, 'email', { to, subject, body: body.slice(0, 1800), mime });
    T.status(r?.opened === 'app' || r?.opened === true ? 'Your email app is open with the file attached.' : r?.copied ? 'Your email is opening. The file is copied: click in the message and press Ctrl+V, or attach it from Downloads › Termite.' : 'Saved to Downloads › Termite. Attach it to your email.', 10000); return; }
  const file = new File([blob], filename, { type: mime });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: subject, text: body }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  await T.save(blob, filename); location.href = 'mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body.slice(0, 1800));
  T.status('Saved the file. Your email app is opening: attach the saved file before sending.', 10000);
}
