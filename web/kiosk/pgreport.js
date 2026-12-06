// PhoneGuard report analysis and PDF writer, used by the PhoneGuard studio in Kiosk.
// Pure functions (no DOM), so the same code can also run in Node to produce a PDF from a report file.

export const SEV = ['critical', 'high', 'medium', 'low', 'info'];
const WEIGHT = { critical: 45, high: 22, medium: 9, low: 3, info: 0 };
const COLOR = { critical: [179, 38, 30], high: [232, 113, 10], medium: [180, 140, 20], low: [91, 141, 239], info: [138, 143, 152] };

// Installers that mean "came from an app store or the phone maker", including Samsung's preload installers.
const TRUSTED = new Set(['com.android.vending', 'com.amazon.venezia', 'com.sec.android.app.samsungapps', 'com.huawei.appmarket',
  'com.xiaomi.market', 'com.xiaomi.mipicks', 'com.heytap.market', 'com.oppo.market', 'com.bbk.appstore', 'org.fdroid.fdroid',
  'com.sec.android.preloadinstaller', 'com.samsung.android.app.omcagent', 'com.facebook.system', 'com.android.managedprovisioning',
  'com.google.android.feedback']);
const OEM = /^(com\.samsung\.|com\.sec\.|com\.google\.android\.|com\.miui\.|com\.xiaomi\.|com\.huawei\.|com\.hihonor\.|com\.oppo\.|com\.coloros\.|com\.heytap\.|com\.oneplus\.|com\.motorola\.|com\.lge\.|com\.sonymobile\.|com\.nothing\.|com\.vivo\.|com\.bbk\.|com\.transsion\.|com\.asus\.)/;
const SIDELOADERS = new Set(['com.google.android.packageinstaller', 'com.android.packageinstaller', 'com.android.shell',
  'com.sec.android.app.myfiles', 'com.google.android.apps.nbu.files', 'com.android.chrome', 'com.sec.android.app.sbrowser',
  'org.mozilla.firefox', 'com.android.documentsui']);

// Standard Android (AOSP) daemons. Amnesty's Pegasus process names come from iPhone forensics; one of them,
// gatekeeperd, is also the name of Android's lock-screen credential daemon.
const AOSP_DAEMONS = new Set(['gatekeeperd', 'keystore', 'keystore2', 'vold', 'netd', 'installd', 'lmkd', 'servicemanager',
  'hwservicemanager', 'vndservicemanager', 'surfaceflinger', 'logd', 'healthd', 'storaged', 'statsd', 'incidentd', 'credstore',
  'apexd', 'update_engine', 'tombstoned', 'traced', 'traced_probes', 'gpuservice', 'cameraserver', 'mediaserver', 'audioserver',
  'wificond', 'zygote', 'zygote64', 'adbd', 'ueventd', 'init', 'drmserver', 'mdnsd', 'racoon', 'mtpd', 'rild', 'iorapd', 'perfetto']);
// Mobile-device-management apps that legitimately hold device-admin / owner rights on work or school phones.
const MDM = { 'com.microsoft.windowsintune.companyportal': 'Microsoft Intune Company Portal', 'com.google.android.apps.work.clouddpc': 'Android Device Policy (Google)',
  'com.airwatch.androidagent': 'VMware Workspace ONE / AirWatch', 'com.vmware.hub': 'Workspace ONE Intelligent Hub', 'com.mobileiron': 'MobileIron / Ivanti',
  'com.mobileiron.anyware.android': 'Ivanti Mobile@Work', 'com.ibm.maas360.android': 'IBM MaaS360', 'com.manageengine.mdm.android': 'ManageEngine MDM',
  'com.sophos.mobilecontrol.client.android': 'Sophos Mobile', 'com.blackberry.uem.agent': 'BlackBerry UEM', 'com.samsung.android.knox.kpu': 'Samsung Knox Service Plugin',
  'com.hexnode.mdm.agent': 'Hexnode', 'com.citrix.mdm': 'Citrix Endpoint Management', 'com.google.android.apps.enterprise.dmagent': 'Google Apps Device Policy' };

export function score(findings){
  let t = 0;
  for (const s of SEV) { const n = findings.filter(f => f.severity === s).length; for (let i = 0; i < n; i++) t += WEIGHT[s] * Math.pow(0.5, Math.min(i, 4)); }
  let v = Math.min(100, Math.round(t));
  if (findings.some(f => f.severity === 'critical')) v = Math.max(v, 85);
  return v;
}
export function verdict(s, findings){
  if (findings.some(f => f.severity === 'critical')) return 'Likely compromised: known spyware indicator found';
  if (s >= 60) return 'High risk: several strong warning signs';
  if (s >= 30) return 'Elevated: review the flagged items';
  if (s >= 10) return 'Low: minor hygiene issues';
  return 'Clean: no indicators found by these checks';
}

const installerOf = f => (String(f.evidence || '').match(/installer=([\w.]+)/) || [])[1] || null;

/** Works out which findings are real concerns and which are known false alarms, and re-scores the device. */
export function analyze(r){
  const apps = Object.fromEntries((r.apps || []).map(a => [a.package, a]));
  const times = (r.apps || []).map(a => a.first_install).filter(t => t && !/^(1970|2008|2009)/.test(t)).sort();
  const setup = times[0] ? new Date(times[0].replace(' ', 'T')) : null;
  const nearSetup = t => setup && t && (new Date(t.replace(' ', 'T')) - setup) <= 3600e3;
  const source = pkg => {
    const a = apps[pkg] || {};
    if (a.source) return a.source;                    // PhoneGuard 0.2.1+ records it
    const inst = a.installer;
    if (inst && TRUSTED.has(inst)) return 'store';
    if (inst && OEM.test(inst) && !SIDELOADERS.has(inst)) return 'maker';
    if (!inst && nearSetup(a.first_install)) return 'preinstalled';
    return 'sideloaded';
  };
  const privileged = pkg => (apps[pkg]?.privileges || []).length > 0 || (apps[pkg]?.surveillance || []).length >= 3;
  const out = { concerns: [], falseAlarms: [], hygiene: [], reasons: {}, research: new Set() };
  for (const f of r.findings || []) {
    let why = null;
    if (/^Sideloaded app/.test(f.title)) {
      const src = source(f.target);
      if (src !== 'sideloaded') why = src === 'preinstalled' ? 'Installed at first setup with the phone\'s software (preinstalled), not sideloaded.'
        : `Installed by ${installerOf(f) || apps[f.target]?.installer} (${src === 'store' ? 'an app store or the phone maker\'s preload installer' : 'the phone maker'}), not sideloaded.`;
    } else if (/no icon in the app drawer/.test(f.title) && !privileged(f.target) && source(f.target) !== 'sideloaded') {
      why = 'A background helper from the phone maker or an app store. Many of these have no icon by design, and it holds no special access.';
    }
    const proc = (String(f.title).match(/^Process name matches known spyware: (.+)$/) || [])[1];
    if (proc && r.platform === 'android' && AOSP_DAEMONS.has(proc)) {
      why = `"${proc}" is a standard Android system service, not spyware. The name is on Amnesty's Pegasus list because Pegasus on iPhone disguised its processes with system-like names. See "Research notes".`;
      out.research.add(proc === 'gatekeeperd' ? 'gatekeeperd' : 'aospname');
    }
    const admin = (String(f.title).match(/device administrator: ([\w.]+)$/) || [])[1];
    if (admin && MDM[admin]) {
      why = `${MDM[admin]} is a work/school device-management app. Admin rights are its normal job if you signed in to a work or school account. See "Research notes".`;
      out.research.add('mdm'); out.mdm = MDM[admin];
    }
    if (why) { out.falseAlarms.push(f); out.reasons[f.title] = why; }
    else if (['critical', 'high'].includes(f.severity) || f.category === 'IOC match') out.concerns.push(f);
    else out.hygiene.push(f);
  }
  const kept = [...out.concerns, ...out.hygiene];
  out.adjustedScore = score(kept);
  out.adjustedVerdict = verdict(out.adjustedScore, kept);
  out.counts = Object.fromEntries(SEV.map(s => [s, kept.filter(f => f.severity === s).length]));
  out.engines = r.engines || { PhoneGuard: 'built-in' };
  out.mvtRan = /^\d/.test(String(out.engines.MVT || ''));
  if (r.platform === 'android') out.research.add('pegasus-android');
  out.research = [...out.research];
  return out;
}

/** What each kind of finding means, in plain language, for the PDF. */
export function explain(f){
  const t = f.title || '';
  if (f.category === 'IOC match' && /Known spyware\/stalkerware app/.test(t)) return 'The package name of an installed app is on a published list of spyware and stalkerware apps. This is the strongest kind of evidence PhoneGuard produces. Check the app in Settings > Apps: if you did not install it, treat the phone as compromised.';
  if (/Firmware app shares a name/.test(t)) return 'A built-in app has the same package name as an app on a spyware list. Built-in apps live in the phone\'s verified firmware, which can\'t be changed without unlocking the bootloader, so this is most likely a coincidence. A second opinion from MVT settles it.';
  if (f.category === 'IOC match') return 'Something on the phone matched a published indicator of compromise (a domain, process, file or hash taken from captured spyware). Keep the evidence and get a second opinion.';
  if (/Bootloader is unlocked/.test(t)) return 'The phone does not check that its operating system is genuine when it starts. That makes deep tampering possible. If you did not unlock it, reflash official firmware.';
  if (/Security patch/.test(t)) return 'Old patches leave known security holes open. Mercenary spyware such as Pegasus and Predator relies on exploits that updates close.';
  if (/device administrator/.test(t)) return 'Device-admin rights let an app lock or wipe the phone and stop itself being uninstalled. Stalkerware uses this.';
  if (/Accessibility service/.test(t)) return 'Accessibility access lets an app read everything on screen and tap for you. It is the most common stalkerware technique.';
  if (/no icon/.test(t)) return 'The app is installed but has no icon, so it is easy to miss. Spyware hides this way; some normal helper apps also have no icon.';
  if (/Play Protect/.test(t)) return 'Google\'s built-in app scanner is switched off. Stalkerware install guides tell the installer to turn it off first.';
  if (/Sideloaded/.test(t)) return 'Installed from a file or by a computer, not from an app store. Stalkerware is almost always sideloaded.';
  if (/notifications/.test(t)) return 'Notification access shows message previews and two-factor codes to the app.';
  if (/keyboard/.test(t)) return 'A keyboard app sees everything you type, including passwords.';
  if (/proxy/i.test(t)) return 'All web traffic goes through this proxy, which can read or change it.';
  if (/Root|root|instrumentation/.test(t)) return 'Root tools let any app read every other app\'s data and hide itself.';
  return f.detail || '';
}

/** Builds the PDF. Pass the jsPDF constructor (window.jspdf.jsPDF in the browser). Returns a Uint8Array. */
export function buildPdf(jsPDF, r, a){
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 50, CW = W - 2 * M;
  let y = M;
  const dev = r.device || {};
  const footer = () => { const n = pdf.internal.getNumberOfPages(); for (let i = 1; i <= n; i++) { pdf.setPage(i); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(120);
    pdf.text(`PhoneGuard analysis · ${dev.model || r.platform} · ${String(r.generated || '').slice(0, 10)}`, M, H - 24); pdf.text(`Page ${i} of ${n}`, W - M, H - 24, { align: 'right' }); } };
  const need = h => { if (y + h > H - 50) { pdf.addPage(); y = M; } };
  const text = (s, { size = 10.5, bold = false, color = [30, 30, 30], gap = 4, indent = 0, lh = 1.35 } = {}) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.setTextColor(...color);
    for (const line of pdf.splitTextToSize(String(s ?? ''), CW - indent)) { need(size * lh); pdf.text(line, M + indent, y + size); y += size * lh; }
    y += gap;
  };
  const h1 = s => { need(40); y += 6; text(s, { size: 16, bold: true, color: [20, 20, 20], gap: 2 }); pdf.setDrawColor(200); pdf.line(M, y, W - M, y); y += 10; };
  const h2 = s => { need(30); y += 4; text(s, { size: 12.5, bold: true, gap: 3 }); };
  const bullet = (s, o = {}) => { const yy = y; text(s, { ...o, indent: 14 }); pdf.setFillColor(80); pdf.circle(M + 4, yy + 6.5, 1.6, 'F'); };
  const pill = (sev, x, yy) => { pdf.setFillColor(...COLOR[sev]); pdf.roundedRect(x, yy, 58, 14, 3, 3, 'F'); pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.text(sev.toUpperCase(), x + 29, yy + 10, { align: 'center' }); };
  const table = rows => { for (const [k, v] of rows) { if (v === undefined || v === null || v === '') continue; pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10); pdf.setTextColor(90);
    const lines = pdf.splitTextToSize(String(v), CW - 150); need(lines.length * 14 + 2); pdf.text(k, M, y + 10); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(30); pdf.text(lines, M + 150, y + 10); y += lines.length * 14 + 2; } y += 6; };
  const finding = f => {
    const lines = pdf.splitTextToSize(f.title, CW - 70); need(lines.length * 14 + 30); pill(f.severity, M, y); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10.5); pdf.setTextColor(25);
    pdf.text(lines, M + 66, y + 10.5); y += lines.length * 14 + 4;
    const ex = explain(f); if (ex) text('What it means: ' + ex, { size: 9.5, indent: 66, gap: 2 });
    if (f.evidence) text('Evidence: ' + String(f.evidence).slice(0, 300), { size: 8.5, indent: 66, color: [90, 90, 90], gap: 2 });
    if (f.remediation) text('What to do: ' + f.remediation, { size: 9.5, indent: 66, gap: 2 });
    text(`Found by: ${f.source || 'PhoneGuard'} · Category: ${f.category}`, { size: 8, indent: 66, color: [130, 130, 130], gap: 10 });
  };

  // ---- cover
  pdf.setFillColor(28, 32, 38); pdf.rect(0, 0, W, 150, 'F');
  pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(24); pdf.text('Phone spyware analysis', M, 70);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(12); pdf.text(`${dev.model || ''} · ${String(r.platform || '').toUpperCase()} ${dev.android || dev.ios || ''}`, M, 96);
  pdf.text(`Scan ${String(r.generated || '').replace('T', ' ')} · PhoneGuard ${r.version || ''} · analysed in Termite`, M, 116);
  y = 180;
  const sc = a.adjustedScore, col = sc >= 60 ? COLOR.critical : sc >= 30 ? COLOR.high : sc >= 10 ? COLOR.low : [46, 125, 50];
  pdf.setFillColor(...col); pdf.roundedRect(M, y, 120, 70, 8, 8, 'F'); pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(30); pdf.text(String(sc), M + 60, y + 42, { align: 'center' });
  pdf.setFontSize(9); pdf.text('ADJUSTED RISK / 100', M + 60, y + 60, { align: 'center' });
  pdf.setTextColor(30); pdf.setFontSize(13); pdf.text(pdf.splitTextToSize(a.adjustedVerdict + (r.partial_note ? ' (based on the findings visible in your screenshots)' : ''), CW - 140), M + 140, y + 18);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10); pdf.setTextColor(90);
  pdf.text(pdf.splitTextToSize(`PhoneGuard's own score was ${r.score}/100 ("${r.verdict}"). After removing ${a.falseAlarms.length} known false alarm(s), the adjusted score is ${sc}/100.`, CW - 140), M + 140, y + 56);
  y += 100;

  h1('1. Summary');
  if (r.partial_note) text(r.partial_note, { size: 9.5, color: [120, 70, 0] });
  const c = a.concerns.filter(f => ['critical', 'high'].includes(f.severity));
  if (c.length) text(`${c.length} finding(s) need your attention: ${c.map(f => f.title).join('; ')}.`, { bold: true });
  else text('No critical or high findings remain after removing false alarms.', { bold: true });
  text(`Findings kept: ${SEV.map(s => `${a.counts[s]} ${s}`).join(', ')}. Set aside as false alarms: ${a.falseAlarms.length}.`);
  text(a.mvtRan ? 'Amnesty\'s MVT also checked this phone; its results are included and marked "MVT".'
    : 'Amnesty\'s MVT and AndroidQF were not installed for this scan, so only PhoneGuard\'s own checks ran. Running PhoneGuard again with MVT installed gives an independent second opinion (Set up > Install Amnesty MVT).');
  if (a.concerns.some(f => f.severity === 'critical')) text('Important: if someone close to you could have installed spyware, removing it may alert them. Read section 6 before you act.', { bold: true, color: COLOR.critical });

  h1('2. Device');
  table([['Model', dev.model], ['Android version', dev.android && `${dev.android} (SDK ${dev.sdk})`], ['iOS version', dev.ios], ['Security patch', dev.security_patch],
    ['Verified boot', dev.verified_boot && `${dev.verified_boot}${dev.verified_boot === 'green' ? ' (official, untampered system)' : ''}`],
    ['Bootloader locked', dev.bootloader_locked === '1' ? 'yes' : dev.bootloader_locked === '0' ? 'NO' : dev.bootloader_locked], ['Build type', dev.build_type],
    ['Baseband (modem)', dev.baseband], ['Kernel', dev.kernel], ['Fingerprint', dev.fingerprint]]);

  h1('3. How the scan works');
  text('PhoneGuard connects to the phone over USB (Android) or reads a backup / diagnostic log (iPhone). It only reads; nothing on the phone is changed by a scan. It compares what it finds against public indicator lists, then applies checks for common stalkerware techniques.');
  const io = r.ioc_stats || {};
  table([['Indicator lists', `${io.files ?? '?'} files: ${io.app_ids ?? '?'} spyware app IDs, ${io.domains ?? '?'} domains, ${io.processes ?? '?'} process names, ${io.sha256 ?? '?'} file hashes`],
    ['Sources', 'mvt-indicators index (Amnesty International, Citizen Lab, Google, Lookout and others), Amnesty investigations, Echap stalkerware list'],
    ['Engines', Object.entries(a.engines).map(([k, v]) => `${k}: ${v}`).join(' · ')]]);
  text('What a scan cannot see: mercenary spyware such as Pegasus or Predator arrives by zero-click exploits, lives mostly in memory and can delete itself, so a clean result is not proof. No app can read or rewrite the bootloader, modem firmware or secure chip of a locked phone; the verified-boot state above is the phone\'s own report on those layers.', { size: 9.5, color: [80, 80, 80] });

  h1('4. Findings that need attention');
  if (!a.concerns.length) text('None.');
  for (const f of a.concerns) finding(f);

  h1('5. Lower-priority findings');
  if (!a.hygiene.length) text('None.');
  for (const f of a.hygiene.slice(0, 60)) finding(f);
  if (a.hygiene.length > 60) text(`…and ${a.hygiene.length - 60} more (see the appendix).`);

  h1('6. What to do next');
  for (const s of r.recommendations || []) bullet(s);
  bullet('Keep this PDF and PhoneGuard\'s JSON report as a record. If you get expert help, give them both.');

  h1('7. False alarms set aside');
  text(`${a.falseAlarms.length} finding(s) were checked against how the phone maker installs its own apps and set aside:`);
  const groups = {};
  for (const f of a.falseAlarms) (groups[a.reasons[f.title]] ||= []).push(f.target || f.title);
  for (const [why, list] of Object.entries(groups)) { text(`${why} (${list.length})`, { bold: true, size: 10, gap: 2 }); text(list.join(', '), { size: 8.5, color: [90, 90, 90], gap: 8 }); }

  if (a.research.length) {
    h1('8. Research notes');
    for (const k of a.research) for (const [title, paras] of RESEARCH[k] ? [RESEARCH[k]] : []) { h2(title); for (const p of paras) (p.startsWith('• ') ? bullet(p.slice(2), { size: 10 }) : text(p, { size: 10 })); }
    h2('Sources');
    for (const k of a.research) for (const src of SOURCES[k] || []) bullet(src, { size: 8.5, color: [60, 60, 60] });
  }

  h1('Appendix: all findings as reported');
  for (const f of r.findings || []) text(`[${f.severity.toUpperCase()}] ${f.title}${f.evidence ? ' · ' + String(f.evidence).slice(0, 120) : ''}`, { size: 8, gap: 1 });
  y += 10;
  text('Generated by the PhoneGuard studio in Termite Kiosk from a PhoneGuard report. PhoneGuard: github.com/BajanBob/PhoneGuard. Indicator lists: github.com/mvt-project/mvt-indicators.', { size: 8, color: [120, 120, 120] });
  footer();
  pdf.setProperties({ title: `Phone spyware analysis ${dev.model || ''}`, subject: 'PhoneGuard scan analysis', creator: 'Termite · PhoneGuard studio' });
  return new Uint8Array(pdf.output('arraybuffer'));
}

/* ---------- research notes used in the PDF ---------- */
export const RESEARCH = {
  gatekeeperd: ['Is "gatekeeperd" Pegasus? No: it is part of Android', [
    'gatekeeperd is the Gatekeeper daemon that ships with every Android phone (source code: platform/system/core/gatekeeperd in the Android Open Source Project). When you unlock the phone with your PIN, pattern or password, Android\'s LockSettingsService asks gatekeeperd to check it. gatekeeperd passes the request to the phone\'s secure hardware (the Gatekeeper trusted app in the TEE), which does the actual check, and then tells Keystore the unlock succeeded so your encryption keys become available.',
    'Where the indicator comes from: PhoneGuard\'s process-name list includes the file 2021-07-18_nso/pegasus.stix2 from Amnesty International\'s investigations repository, published with Amnesty\'s "Forensic Methodology Report: How to catch NSO Group\'s Pegasus" (July 2021, peer-reviewed by Citizen Lab). Its process names (bh, roleaboutd, msgacntd, gatekeeperd and others) were recovered from infected iPhones, where Pegasus gave its processes names that look like Apple system daemons.',
    'Why this is a false positive on your phone:',
    '• The indicator is an iPhone process name. PhoneGuard 0.2.0 compared it against Android processes as well, which it should not do for names that are also real Android services. This is fixed in PhoneGuard 0.2.2.',
    '• Your phone reports verified boot "green" (if shown in section 2), meaning the system partition, where /system/bin/gatekeeperd lives, is the manufacturer\'s signed, untampered image.',
    '• Every Samsung, Pixel and other Android phone runs a gatekeeperd process. Seeing it is normal.',
    '• PhoneGuard 0.2.2 now confirms this on the phone: it reports a match as a name collision only when /system/bin/gatekeeperd exists and the process runs as the system user, and keeps it critical otherwise.',
  ]],
  aospname: ['Android system service names on the Pegasus list', [
    'Amnesty\'s Pegasus process names come from iPhone forensics. Where one of them is also the name of a standard Android service, a match on Android is a coincidence, not evidence. PhoneGuard 0.2.2 checks that a firmware binary with that name exists and runs as root or system before treating it as a collision.',
  ]],
  mdm: ['Device administrator: work or school management (MDM)', [
    'Apps such as Microsoft Intune Company Portal are installed when you sign in to a work or school account (for example Outlook or Teams with an organisation login). The organisation\'s IT team uses them to require a PIN, encrypt the phone, or wipe work data. Device-admin rights are how they do that, so this is expected.',
    'It deserves attention only if you have never signed in to a work or school account on this phone. In that case remove the account in Settings > Accounts and backup, deactivate the app in Settings > Security and privacy > Other security settings > Device admin apps, and uninstall it.',
    'An MDM can see device details, installed work apps and compliance status. On a personal phone it cannot read your personal messages, photos or browsing.',
  ]],
  'pegasus-android': ['What Pegasus on Android actually looks like', [
    'Pegasus for Android, called Chrysaor by Google and Lookout, was found in 2017 on fewer than three dozen devices worldwide. It was never on Google Play; targets were tricked into installing it.',
    '• Known package names: com.network.android, com.binary.sms.receiver, com.android.copy.',
    '• It rooted the phone with known Framaroot exploits or a pre-placed superuser binary at /system/csk, and installed itself on the /system partition so it survived a factory reset.',
    '• It hooked /system/lib/libbinder.so for keylogging, removed Samsung\'s update app (com.sec.android.fotaclient) and turned off automatic updates.',
    '• It deleted incoming WAP push messages and removed itself if the file /sdcard/MemosForNotes existed.',
    'Signs that would point to real mercenary spyware on Android: verified boot not green or an unlocked bootloader you didn\'t unlock, root binaries, system updates turned off or the update app missing, an unknown app holding accessibility or device-admin rights, a matching APK hash or package name from a user-installed app, or an MVT/AndroidQF detection. Modern spyware (Predator, Graphite, NoviSpy) is also found through MVT/AndroidQF checks and Google/Apple threat notifications.',
    'To get a second opinion: install Amnesty\'s MVT and AndroidQF (PhoneGuard > Set up > Install Amnesty MVT; put AndroidQF in .phoneguard\\bin) and scan again. If you could be a target (journalist, activist, lawyer, politician), Amnesty Security Lab and Access Now\'s Digital Security Helpline examine phones for free.',
  ]],
};
export const SOURCES = {
  gatekeeperd: ['Android Open Source Project, "Gatekeeper": source.android.com/docs/security/features/authentication/gatekeeper',
    'AOSP source: android.googlesource.com/platform/system/core/+/HEAD/gatekeeperd/',
    'Amnesty International, "Forensic Methodology Report: How to catch NSO Group\'s Pegasus" (2021): amnesty.org/en/latest/research/2021/07/forensic-methodology-report-how-to-catch-nso-groups-pegasus/',
    'Indicator file: github.com/AmnestyTech/investigations/blob/master/2021-07-18_nso/pegasus.stix2',
    'Citizen Lab, independent peer review of Amnesty\'s method: citizenlab.ca/amnesty-peer-review/'],
  aospname: ['Amnesty International Pegasus indicators: github.com/AmnestyTech/investigations'],
  mdm: ['Microsoft Learn, "Android device administrator management in Intune" and "What information can my organization see": learn.microsoft.com/intune'],
  'pegasus-android': ['Google, "An investigation of Chrysaor malware on Android" (2017): android-developers.googleblog.com/2017/04/an-investigation-of-chrysaor-malware-on.html',
    'Lookout, "Pegasus for Android: technical analysis" (2017): info.lookout.com/rs/051-ESQ-475/images/lookout-pegasus-android-technical-analysis.pdf',
    'Amnesty Security Lab, MVT and AndroidQF: docs.mvt.re, github.com/mvt-project/androidqf',
    'Cisco Talos, "Mercenary mayhem: a technical analysis of Intellexa\'s PREDATOR spyware": blog.talosintelligence.com/mercenary-intellexa-predator/'],
};
