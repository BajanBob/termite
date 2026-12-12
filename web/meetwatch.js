// Desktop only: notices when a Zoom, Teams, Meet, Webex (or other) meeting is on, and offers to record it.
// It reads process names and window titles every 20 seconds while Termite is open. It never records by itself.
const T = window.termite, net = window.termiteNet;
const PREFS = 'termite.meetings.v1';
let on = true; try { on = JSON.parse(localStorage.getItem(PREFS) || '{}').watch !== false; } catch (e) {}
const seen = {}, SNOOZE = 3 * 3600e3;
let box = null, timer = null;
async function check(){
  if (!on || T.meetingRecording) return;
  let apps = []; try { apps = await net.meetingsRunning(); } catch (e) { return; }
  const now = Date.now(), app = apps.find(a => !(seen[a] > now));
  for (const a of Object.keys(seen)) if (!apps.includes(a) && seen[a] - SNOOZE < now - 60e3) delete seen[a];   // meeting ended: ask again next time
  if (!app || box) return;
  seen[app] = now + SNOOZE;
  offer(app);
  if ((document.hidden || !document.hasFocus()) && window.Notification?.permission === 'granted') {   // Termite is behind the meeting: also a system notification
    try { const n = new Notification(`${app} is on`, { body: 'Click to record it with Termite for a transcript and notes.' }); n.onclick = () => { net.focusWindow?.(); n.close(); }; } catch (e) {}
  }
}
function offer(app){
  if (box) return;
  box = document.createElement('div'); box.className = 'mt-toast'; box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-label', 'Meeting detected');
  box.innerHTML = `<b>${app.replace(/[<>&]/g, '')} is on.</b><span>Record it with Termite for a transcript and notes?</span>
    <div><button class="mt-t-yes">Set up recording</button><button class="mt-t-no">Not now</button><button class="mt-t-off" title="Stop noticing meetings">Don't ask</button></div>`;
  document.body.append(box);
  const close = () => { box?.remove(); box = null; };
  box.querySelector('.mt-t-no').onclick = close;
  box.querySelector('.mt-t-off').onclick = () => { setWatch(false); try { const p = JSON.parse(localStorage.getItem(PREFS) || '{}'); p.watch = false; localStorage.setItem(PREFS, JSON.stringify(p)); } catch (e) {} close(); T.status('Termite won\'t look for meetings. Turn it back on in Kiosk › Meetings.', 7000); };
  box.querySelector('.mt-t-yes').onclick = async () => { close(); T.meetingHint = app; T.setMode('kiosk');
    for (let i = 0; i < 50 && !T.kioskGo; i++) await new Promise(r => setTimeout(r, 100));
    T.kioskGo?.('meetings'); window.dispatchEvent(new CustomEvent('termite-meeting', { detail: app })); };
  setTimeout(close, 5 * 60000);
}
function setWatch(v){ on = v; clearInterval(timer); if (on) { timer = setInterval(check, 20000); setTimeout(check, 4000); } }
T.meetingWatch = setWatch;
setWatch(on);
