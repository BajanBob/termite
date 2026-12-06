// Kiosk PhoneGuard studio: opens a PhoneGuard spyware-scan report, explains every finding, sets aside known
// false alarms, and writes a documented PDF analysis that opens straight in Termite's PDF viewer.
import { analyze, buildPdf, explain, SEV } from './pgreport.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const COL = { critical: '#b3261e', high: '#e8710a', medium: '#b48c14', low: '#5b8def', info: '#8a8f98' };
const RELEASES = 'https://github.com/BajanBob/PhoneGuard/releases';

export function phoneguard(p, K){
  const T = window.termite;
  let report = null, an = null, name = 'phone';
  p.innerHTML = `<div class="ag-head"><h2 style="margin:0">PhoneGuard spyware analysis</h2>
      <label class="kb primary" style="margin-left:auto">Open PhoneGuard report…<input id="pg-file" type="file" accept=".json,application/json" hidden></label></div>
    <p class="muted">PhoneGuard scans your own Android phone or iPhone for spyware and stalkerware with Amnesty's MVT/AndroidQF and public indicator lists.
      Open the <b>android-report.json</b> (or ios-…-report.json) it saved in <b>Documents\\PhoneGuard</b>. Termite explains each finding, sets aside known false alarms,
      and writes a documented PDF you can keep or share with someone helping you. Everything stays on this device.</p>
    <div id="pg-out"><div class="k-card"><h4>Don't have PhoneGuard yet?</h4><p>Download <b>PhoneGuard-windows.zip</b> from <a href="${RELEASES}" target="_blank" rel="noopener">github.com/BajanBob/PhoneGuard/releases</a>,
      run PhoneGuard.exe, click <i>Get adb</i> and <i>Update spyware indicator lists</i>, plug in the phone with USB debugging on, then <i>Scan Android phone</i>.</p></div></div>`;
  const out = p.querySelector('#pg-out');

  p.querySelector('#pg-file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { report = JSON.parse(await f.text()); if (!report.findings) throw new Error('This is not a PhoneGuard report.'); }
    catch (err) { K.status('Couldn\'t read that file: ' + (err.message || err), 7000); return; }
    an = analyze(report); name = (report.device?.model || report.platform || 'phone').replace(/[^\w\- ]+/g, '').trim();
    render();
  };

  const bar = (counts) => { const max = Math.max(1, ...Object.values(counts)); return SEV.filter(s => counts[s]).map(s =>
    `<div style="display:grid;grid-template-columns:80px 1fr 36px;gap:8px;align-items:center;margin:4px 0"><span>${s}</span><span style="background:var(--line);border-radius:6px;height:10px;overflow:hidden"><span style="display:block;height:100%;width:${100 * counts[s] / max}%;background:${COL[s]}"></span></span><b style="text-align:right">${counts[s]}</b></div>`).join('') || '<p class="muted">None</p>'; };
  const item = f => `<div style="border-top:1px solid var(--line);padding:10px 0"><span style="background:${COL[f.severity]};color:#fff;border-radius:8px;padding:1px 8px;font-size:12px;text-transform:uppercase">${esc(f.severity)}</span>
    <b style="margin-left:6px">${esc(f.title)}</b><div class="muted" style="margin-top:4px">${esc(explain(f))}</div>
    ${f.remediation ? `<div style="margin-top:4px">➜ ${esc(f.remediation)}</div>` : ''}<div class="muted" style="font-size:12px;margin-top:2px">${esc(f.source || 'PhoneGuard')} · ${esc(String(f.evidence || '').slice(0, 160))}</div></div>`;

  function render(){
    const r = report, a = an, d = r.device || {};
    const sc = a.adjustedScore, col = sc >= 60 ? COL.critical : sc >= 30 ? COL.high : sc >= 10 ? COL.low : '#2e7d32';
    out.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px">
      <div class="k-card"><h4>Adjusted risk</h4><div style="display:flex;gap:14px;align-items:center"><div style="background:${col};color:#fff;border-radius:12px;padding:10px 18px;font-size:34px;font-weight:700">${sc}</div>
        <div><b>${esc(a.adjustedVerdict)}</b><div class="muted">PhoneGuard said ${r.score}/100. ${a.falseAlarms.length} false alarm(s) set aside.</div></div></div></div>
      <div class="k-card"><h4>Findings kept</h4>${bar(a.counts)}</div>
      <div class="k-card"><h4>Device</h4><div>${esc(d.model)} · ${esc((r.platform || '').toUpperCase())} ${esc(d.android || d.ios || '')}</div>
        <div class="muted">Patch ${esc(d.security_patch || '?')} · verified boot ${esc(d.verified_boot || '?')} · scanned ${esc(String(r.generated || '').replace('T', ' '))}</div>
        <div class="muted">${Object.entries(a.engines).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' · ')}</div></div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 12px"><button class="kb primary" id="pg-pdf">Create PDF analysis and open it</button>
        <button class="kb" id="pg-save">Save PDF</button><button class="kb" id="pg-word">Open in Word mode</button></div>
      ${a.concerns.some(f => f.severity === 'critical') ? `<div class="k-note"><b>Before you act:</b> if someone close to you could have installed spyware, removing it may alert them. Talk to a support service first (US: 1-800-799-7233 · Access Now: help@accessnow.org · stopstalkerware.org).</div>` : ''}
      ${!a.mvtRan ? `<div class="k-note">Amnesty's MVT/AndroidQF didn't run for this scan. Install them from PhoneGuard's Set up buttons and scan again for an independent second opinion.</div>` : ''}
      <div class="k-card"><h4>Needs attention (${a.concerns.length})</h4>${a.concerns.map(item).join('') || '<p class="muted">Nothing critical or high.</p>'}</div>
      <div class="k-card"><h4>False alarms set aside (${a.falseAlarms.length})</h4>${a.falseAlarms.slice(0, 40).map(f => `<div style="border-top:1px solid var(--line);padding:8px 0"><b>${esc(f.title)}</b><div class="muted">${esc(a.reasons[f.title])}</div></div>`).join('') || '<p class="muted">None.</p>'}${a.falseAlarms.length > 40 ? `<p class="muted">…and ${a.falseAlarms.length - 40} more (all listed in the PDF).</p>` : ''}</div>
      <div class="k-card"><h4>Lower priority (${a.hygiene.length})</h4>${a.hygiene.slice(0, 40).map(item).join('') || '<p class="muted">None.</p>'}</div>`;
    out.querySelector('#pg-pdf').onclick = () => K.busy('Writing the PDF…', async () => { const b = await pdfBytes(); T.openPdfData(b, fname()); T.setMode('pdf'); T.status('Opened the analysis. Use Save in the PDF toolbar to keep it.', 6000); });
    out.querySelector('#pg-save').onclick = () => K.busy('Writing the PDF…', async () => K.save(new Blob([await pdfBytes()], { type: 'application/pdf' }), fname()));
    out.querySelector('#pg-word').onclick = () => K.openInWord(wordHtml(), fname().replace(/\.pdf$/, ''));
  }
  const fname = () => `Spyware analysis ${name} ${String(report.generated || '').slice(0, 10)}.pdf`;
  async function pdfBytes(){ await K.lib('jspdf'); return buildPdf(window.jspdf.jsPDF, report, an); }
  function wordHtml(){
    const r = report, a = an, li = f => `<li><b>[${esc(f.severity.toUpperCase())}] ${esc(f.title)}</b><br>${esc(explain(f))}${f.remediation ? `<br><i>What to do:</i> ${esc(f.remediation)}` : ''}</li>`;
    return `<h1>Phone spyware analysis: ${esc(r.device?.model || '')}</h1><p>Scan ${esc(r.generated)} · PhoneGuard ${esc(r.version)}. Adjusted risk ${a.adjustedScore}/100: ${esc(a.adjustedVerdict)} (PhoneGuard said ${r.score}/100).</p>
      <h2>Needs attention</h2><ul>${a.concerns.map(li).join('') || '<li>None</li>'}</ul><h2>False alarms set aside</h2><ul>${a.falseAlarms.map(f => `<li><b>${esc(f.title)}</b><br>${esc(a.reasons[f.title])}</li>`).join('') || '<li>None</li>'}</ul>
      <h2>Lower priority</h2><ul>${a.hygiene.map(li).join('') || '<li>None</li>'}</ul><h2>What to do next</h2><ul>${(r.recommendations || []).map(s => `<li>${esc(s)}</li>`).join('')}</ul>`;
  }
  return { refresh(){} };
}
