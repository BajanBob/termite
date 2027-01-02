// PDF/A-2b: check a PDF against the main archiving rules and convert it. Everything runs on this device.
const loaded = {};
const lib = n => loaded[n] ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'lib/' + n + '.js'; s.onload = res; s.onerror = () => { delete loaded[n]; rej(new Error('Could not load ' + n)); }; document.head.append(s); });
const PL = async () => { await lib('pdf-lib'); return window.PDFLib; };
let fontData = null;
const fonts = async () => fontData ||= await (await fetch('lib/fonts.json')).json();
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/* Stand-ins for the 14 standard PDF fonts, which files may use without carrying them. */
const STD = {
  'Helvetica': 'LiberationSans-Regular.ttf', 'Helvetica-Bold': 'LiberationSans-Bold.ttf', 'Helvetica-Oblique': 'LiberationSans-Italic.ttf', 'Helvetica-BoldOblique': 'LiberationSans-BoldItalic.ttf',
  'Times-Roman': 'FoxitSerif.pfb', 'Times-Bold': 'FoxitSerifBold.pfb', 'Times-Italic': 'FoxitSerifItalic.pfb', 'Times-BoldItalic': 'FoxitSerifBoldItalic.pfb',
  'Courier': 'FoxitFixed.pfb', 'Courier-Bold': 'FoxitFixedBold.pfb', 'Courier-Oblique': 'FoxitFixedItalic.pfb', 'Courier-BoldOblique': 'FoxitFixedBoldItalic.pfb',
};
const ALIAS = { 'Arial': 'Helvetica', 'Arial,Bold': 'Helvetica-Bold', 'Arial,Italic': 'Helvetica-Oblique', 'Arial,BoldItalic': 'Helvetica-BoldOblique', 'ArialMT': 'Helvetica', 'Arial-BoldMT': 'Helvetica-Bold', 'Arial-ItalicMT': 'Helvetica-Oblique', 'TimesNewRoman': 'Times-Roman', 'TimesNewRomanPSMT': 'Times-Roman', 'CourierNew': 'Courier' };

function tools(P, doc){
  const { PDFName, PDFDict, PDFStream, PDFRef } = P, ctx = doc.context, N = s => PDFName.of(s);
  const get = (d, k) => d instanceof PDFDict ? ctx.lookup(d.get(N(k))) : undefined;
  const name = v => v instanceof PDFName ? v.decodeText() : '';
  const dicts = () => ctx.enumerateIndirectObjects().map(([ref, o]) => [ref, o instanceof PDFStream ? o.dict : o]).filter(([, d]) => d instanceof PDFDict);
  return { N, get, name, dicts, ctx, PDFDict, PDFStream, PDFRef };
}
function fontState(t){
  const { get, name, dicts, PDFDict } = t, out = [];
  for (const [ref, d] of dicts()) {
    if (name(get(d, 'Type')) !== 'Font') continue; const sub = name(get(d, 'Subtype'));
    if (sub === 'Type3' || /^CIDFontType/.test(sub)) continue;
    let desc = get(d, 'FontDescriptor');
    if (sub === 'Type0') { const kids = get(d, 'DescendantFonts'), kid = kids?.size?.() ? t.ctx.lookup(kids.get(0)) : null; desc = kid instanceof PDFDict ? get(kid, 'FontDescriptor') : undefined; }
    const embedded = !!desc && ['FontFile', 'FontFile2', 'FontFile3'].some(k => get(desc, k));
    const base = name(get(d, 'BaseFont')).replace(/^[A-Z]{6}\+/, '');
    out.push({ ref, dict: d, sub, base, embedded, std: !embedded && sub !== 'Type0' && STD[ALIAS[base] || base] ? ALIAS[base] || base : null });
  }
  return out;
}

/** List what stops a PDF being PDF/A-2b. */
export async function check(u8){
  const P = await PL(); let doc, encrypted = false;
  try { doc = await P.PDFDocument.load(u8, { updateMetadata: false }); } catch (e) { if (!/encrypt/i.test(e.message)) throw e; encrypted = true; }
  if (encrypted) return { ok: false, conforms: false, issues: [{ text: 'The file is password protected or encrypted.', fix: 'Remove the password first (All tools › Remove password).' }] };
  const t = tools(P, doc), { get, name, dicts } = t, issues = [], add = (text, fix) => issues.push({ text, fix });
  const cat = doc.catalog, meta = get(cat, 'Metadata');
  let claims = '';
  if (meta instanceof t.PDFStream) { const raw = new TextDecoder().decode(meta.getContents()); const m = /pdfaid:part(?:>|=["'])\s*(\d)/.exec(raw); if (m) claims = 'PDF/A-' + m[1]; }
  if (!claims) add('No PDF/A identification in the document information.', 'Convert adds it.');
  if (!get(cat, 'OutputIntents')) add('No colour profile (output intent) is attached.', 'Convert adds sRGB.');
  if (!doc.context.trailerInfo.ID) add('The file has no identifier.', 'Convert adds one.');
  const fs = fontState(t), bad = fs.filter(f => !f.embedded);
  if (bad.length) add(`Fonts not embedded: ${[...new Set(bad.map(f => f.base || 'unnamed'))].join(', ')}.`, bad.every(f => f.std) ? 'Convert embeds matching fonts.' : 'Convert must save the pages as pictures (the text will no longer be selectable).');
  let js = 0, media = 0, lzw = 0, noAP = 0, flags = 0, cmyk = 0;
  for (const [, d] of dicts()) {
    const s = name(get(d, 'S')); if (s === 'JavaScript') js++; if (['Launch', 'Sound', 'Movie', 'ResetForm', 'ImportData'].includes(s)) media++;
    const f = d.get(t.N('Filter')); if (f && String(f).includes('LZWDecode')) lzw++;
    if (name(get(d, 'Type')) === 'Annot' || (d.get(t.N('Rect')) && d.get(t.N('Subtype')))) { const sub = name(get(d, 'Subtype')); if (sub !== 'Popup') { const F = get(d, 'F')?.asNumber?.() || 0; if (!(F & 4) || (F & 35)) flags++; if (sub !== 'Link' && !get(d, 'AP')) noAP++; } }
    if (/DeviceCMYK/.test(String(d.get(t.N('ColorSpace')) || ''))) cmyk++;
  }
  if (js) add('Contains JavaScript.', 'Convert removes it.');
  if (media) add('Contains actions that are not allowed (launch, sound, reset and the like).', 'Convert removes them.');
  if (get(get(cat, 'Names'), 'EmbeddedFiles')) add('Has attached files.', 'Convert removes attachments.');
  if (lzw) add('Uses LZW compression, which is not allowed.', 'Convert saves the pages as pictures.');
  if (noAP) add(`${noAP} comment or field(s) have no stored appearance.`, 'Convert adds one.');
  if (flags) add(`${flags} link, comment or field setting(s) don't allow printing.`, 'Convert fixes them.');
  if (get(get(cat, 'AcroForm'), 'XFA')) add('Uses an XFA (dynamic) form.', 'Convert removes the XFA part.');
  if (cmyk) add('Some pictures use CMYK colour without a CMYK profile.', 'Convert cannot change this; use "pages as pictures".');
  return { ok: !issues.length, claims, issues, needsPictures: lzw > 0 || cmyk > 0 || bad.some(f => !f.std), fonts: fs.length };
}

/* A small, valid sRGB ICC v2 profile, built here so no outside file is needed. */
function srgbProfile(){
  const s15 = v => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, Math.round(v * 65536)); return b; };
  const str = s => new TextEncoder().encode(s), u32 = v => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v); return b; };
  const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
  const xyz = (x, y, z) => cat(str('XYZ '), u32(0), s15(x), s15(y), s15(z));
  const desc = t => cat(str('desc'), u32(0), u32(t.length + 1), str(t + '\0'), new Uint8Array(4 + 4 + 2 + 1 + 67));
  const curve = (() => { const n = 1024, b = new Uint8Array(12 + n * 2), d = new DataView(b.buffer); b.set(str('curv')); d.setUint32(8, n); for (let i = 0; i < n; i++) { const x = i / (n - 1), y = x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; d.setUint16(12 + i * 2, Math.round(y * 65535)); } return b; })();
  const tags = [['desc', desc('sRGB')], ['cprt', cat(str('text'), u32(0), str('No copyright\0'))], ['wtpt', xyz(0.9642, 1, 0.8249)], ['rXYZ', xyz(0.4361, 0.2225, 0.0139)], ['gXYZ', xyz(0.3851, 0.7169, 0.0971)], ['bXYZ', xyz(0.1431, 0.0606, 0.7141)], ['rTRC', curve], ['gTRC', curve], ['bTRC', curve]];
  let off = 128 + 4 + tags.length * 12; const table = [u32(tags.length)], data = [], seen = new Map();
  for (const [sig, d] of tags) { let at = seen.get(d); if (at === undefined) { at = off; seen.set(d, at); const pad = new Uint8Array((4 - d.length % 4) % 4); data.push(d, pad); off += d.length + pad.length; } table.push(str(sig), u32(at), u32(d.length)); }
  const head = new Uint8Array(128), h = new DataView(head.buffer);
  h.setUint32(0, off); h.setUint32(8, 0x02100000); head.set(str('mntr'), 12); head.set(str('RGB '), 16); head.set(str('XYZ '), 20); h.setUint16(24, 2025); h.setUint16(26, 1); h.setUint16(28, 1); head.set(str('acsp'), 36); head.set(s15(0.9642), 68); head.set(s15(1), 72); head.set(s15(0.8249), 76);
  return cat(head, ...table, ...data);
}

async function embedStandard(P, doc, t, f){
  const { N, ctx } = t, file = STD[f.std], data = b64((await fonts())[file]), ttf = file.endsWith('.ttf');
  const std = await (await P.PDFDocument.create()).embedFont(f.std);
  // widths of each byte in WinAnsi, which is what these fonts are written with
  const win = new TextDecoder('windows-1252'), widths = [];
  for (let c = 32; c < 256; c++) { let w = 0; try { w = std.widthOfTextAtSize(win.decode(new Uint8Array([c])), 1000); } catch (e) { w = 0; } widths.push(Math.round(w)); }
  const stream = ctx.register(ctx.flateStream(data, ttf ? { Length1: data.length } : { Subtype: 'Type1C' }));
  const italic = /Italic|Oblique/.test(f.std), fixed = /Courier/.test(f.std), serif = /Times/.test(f.std);
  const desc = ctx.obj({ Type: 'FontDescriptor', FontName: f.base.replace(/[^\w,\-+]/g, '') || f.std, Flags: 32 + (fixed ? 1 : 0) + (serif ? 2 : 0) + (italic ? 64 : 0), FontBBox: [-200, -300, 1200, 1000], ItalicAngle: italic ? -12 : 0, Ascent: 905, Descent: -212, CapHeight: 718, StemV: /Bold/.test(f.std) ? 140 : 90 });
  desc.set(N(ttf ? 'FontFile2' : 'FontFile3'), stream);
  const d = f.dict; d.set(N('Subtype'), N(ttf ? 'TrueType' : 'Type1')); d.set(N('BaseFont'), N(f.base.replace(/\s/g, '') || f.std)); d.set(N('FontDescriptor'), ctx.register(desc));
  d.set(N('FirstChar'), ctx.obj(32)); d.set(N('LastChar'), ctx.obj(255)); d.set(N('Widths'), ctx.obj(widths));
  if (!d.get(N('Encoding'))) d.set(N('Encoding'), N('WinAnsiEncoding'));
}

const xml = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const xmp = ({ title, author, subject, lang }) => `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">${title ? `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xml(title)}</rdf:li></rdf:Alt></dc:title>` : ''}${author ? `<dc:creator><rdf:Seq><rdf:li>${xml(author)}</rdf:li></rdf:Seq></dc:creator>` : ''}${subject ? `<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${xml(subject)}</rdf:li></rdf:Alt></dc:description>` : ''}${lang ? `<dc:language><rdf:Bag><rdf:li>${xml(lang)}</rdf:li></rdf:Bag></dc:language>` : ''}</rdf:Description>
</rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;

/** Convert to PDF/A-2b. With pictures:true (or when fonts can't be embedded) each page becomes an image. */
export async function convert(u8, { pictures = false, title = '', onProgress = () => {} } = {}){
  const P = await PL(), report = await check(u8); pictures ||= report.needsPictures;
  let doc = await P.PDFDocument.load(u8, { updateMetadata: false });
  let info = { title: doc.getTitle() || title, author: doc.getAuthor() || '', subject: doc.getSubject() || '' };
  if (pictures) {
    const src = await window.pdfjsLib.getDocument({ data: u8.slice(), isEvalSupported: false }).promise; const out = await P.PDFDocument.create({ updateMetadata: false });
    for (let n = 1; n <= src.numPages; n++) { onProgress(`Page ${n} of ${src.numPages}…`); const page = await src.getPage(n), v1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 2.2 }), c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); await page.render({ canvasContext: g, viewport: vp }).promise; const img = await out.embedJpg(c.toDataURL('image/jpeg', .9)); out.addPage([v1.width, v1.height]).drawImage(img, { x: 0, y: 0, width: v1.width, height: v1.height }); }
    src.destroy(); doc = await P.PDFDocument.load(await out.save(), { updateMetadata: false });
  }
  const t = tools(P, doc), { N, get, name, dicts, ctx, PDFDict } = t, cat = doc.catalog;
  // forms: give fields an appearance before fonts are embedded
  const acro = get(cat, 'AcroForm');
  if (acro instanceof PDFDict) { acro.delete(N('XFA')); acro.delete(N('NeedAppearances')); try { const form = doc.getForm(); form.updateFieldAppearances(await doc.embedFont('Helvetica')); await doc.flush?.(); } catch (e) { console.warn(e); } }
  for (const [ref, d] of dicts()) {
    d.delete(N('AA'));
    const a = get(d, 'A'); if (a instanceof PDFDict && ['JavaScript', 'Launch', 'Sound', 'Movie', 'ResetForm', 'ImportData'].includes(name(get(a, 'S')))) d.delete(N('A'));
    if (d.get(N('Interpolate'))) d.delete(N('Interpolate'));
    if (d.get(N('Rect')) && d.get(N('Subtype'))) { const sub = name(get(d, 'Subtype')); if (sub === 'Popup') continue; const F = get(d, 'F')?.asNumber?.() || 0; d.set(N('F'), ctx.obj((F | 4) & ~35));
      if (sub !== 'Link' && !get(d, 'AP')) { const r = get(d, 'Rect'), w = Math.abs(r.get(2).asNumber() - r.get(0).asNumber()) || 18, h = Math.abs(r.get(3).asNumber() - r.get(1).asNumber()) || 18; const body = sub === 'Text' ? `1 0.85 0.2 rg 0.4 0.3 0 RG 1 w 1 1 ${w - 2} ${h - 2} re B` : ''; d.set(N('AP'), ctx.obj({ N: ctx.register(ctx.stream(body, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, w, h] })) })); } }
  }
  const dropAction = cat.get(N('OpenAction')); if (dropAction) { const a = ctx.lookup(dropAction); if (a instanceof PDFDict && name(get(a, 'S')) !== 'GoTo') cat.delete(N('OpenAction')); }
  const names = get(cat, 'Names'); if (names instanceof PDFDict) { names.delete(N('JavaScript')); names.delete(N('EmbeddedFiles')); } cat.delete(N('AF'));
  for (const f of fontState(t)) { if (f.std) await embedStandard(P, doc, t, f); }
  for (const [, d] of dicts()) if (name(get(d, 'Subtype')) === 'CIDFontType2' && !d.get(N('CIDToGIDMap'))) d.set(N('CIDToGIDMap'), N('Identity'));
  const left = fontState(t).filter(f => !f.embedded);
  if (left.length && !pictures) return convert(u8, { pictures: true, title, onProgress });
  // identification, colour profile and identifier
  const lang = get(cat, 'Lang')?.decodeText?.() || '';
  cat.set(N('Metadata'), ctx.register(ctx.stream(new TextEncoder().encode(xmp({ ...info, lang })), { Type: 'Metadata', Subtype: 'XML' })));
  const icc = ctx.register(ctx.flateStream(srgbProfile(), { N: 3 }));
  cat.set(N('OutputIntents'), ctx.obj([ctx.obj({ Type: 'OutputIntent', S: 'GTS_PDFA1', OutputConditionIdentifier: P.PDFString.of('sRGB IEC61966-2.1'), Info: P.PDFString.of('sRGB IEC61966-2.1'), DestOutputProfile: icc })]));
  const id = P.PDFHexString.of([...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''));
  ctx.trailerInfo.ID = ctx.obj([id, id]); ctx.trailerInfo.Info = undefined;
  return { bytes: await doc.save({ updateFieldAppearances: false, useObjectStreams: false }), pictures };
}
export const profile = srgbProfile;
