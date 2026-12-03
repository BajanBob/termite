// Termite privacy: removes metadata (hidden personal information) from PDFs, Word, Excel and PowerPoint files and pictures.
// Everything runs on this device. Nothing is uploaded.
const loaded = {};
const lib = n => loaded[n] ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = new URL('lib/' + n + '.js', import.meta.url).href; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + n)); document.head.append(s); });

/* ---------- the "always remove metadata when saving" setting ---------- */
export const always = () => { try { return localStorage.getItem('termite.scrub') === '1'; } catch (e) { return false; } };
export const setAlways = on => { try { localStorage.setItem('termite.scrub', on ? '1' : '0'); } catch (e) {} };

/* ---------- PDF ---------- */
// opts: { comments: remove comments and markup too, attachments: remove attached files (default true), scripts: remove JavaScript (default true) }
export async function scrubPdf(u8, opts = {}, password){
  await lib('pdf-lib'); const { PDFDocument, PDFName, PDFDict, PDFRawStream, PDFRef } = window.PDFLib;
  let d; try { d = await PDFDocument.load(u8, { updateMetadata: false, ...(password ? { password } : {}) }); }
  catch (e) { if (/encrypt/i.test(e.message)) throw new Error('This PDF is password protected. Open it in Termite with its password first, then remove the metadata.'); throw e; }
  const N = n => PDFName.of(n), ctx = d.context, report = new Set(), drop = new Set();
  const typeOf = dict => String(dict.get(N('Type')) || ''), sOf = dict => String(dict.get(N('S')) || '');
  const dropRef = v => { if (v instanceof PDFRef) drop.add(v.toString()); };
  // document information dictionary (title, author, creator, dates…)
  const infoRef = ctx.trailerInfo.Info; if (infoRef) { const info = ctx.lookup(infoRef); if (info instanceof PDFDict && info.entries().some(([, v]) => String(v).replace(/[()<>]/g, '').trim())) report.add('author, title and other properties'); dropRef(infoRef); ctx.trailerInfo.Info = undefined; }
  const cat = d.catalog;
  for (const k of ['Metadata', 'PieceInfo', 'SpiderInfo', 'Perms', 'Legal']) if (cat.has(N(k))) { dropRef(cat.get(N(k))); cat.delete(N(k)); report.add(k === 'Metadata' ? 'XMP metadata' : 'editing history'); }
  if (opts.scripts !== false) { if (cat.has(N('AA'))) { cat.delete(N('AA')); report.add('scripts'); } const oa = cat.lookup(N('OpenAction')); if (oa instanceof PDFDict && /JavaScript|Launch/.test(sOf(oa))) { cat.delete(N('OpenAction')); report.add('scripts'); } }
  const names = cat.lookup(N('Names')); if (names instanceof PDFDict) { if (opts.scripts !== false && names.has(N('JavaScript'))) { names.delete(N('JavaScript')); report.add('scripts'); } if (opts.attachments !== false && names.has(N('EmbeddedFiles'))) { names.delete(N('EmbeddedFiles')); report.add('attached files'); } }
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    const dict = obj instanceof PDFDict ? obj : obj instanceof PDFRawStream ? obj.dict : null; if (!dict) continue; const ty = typeOf(dict);
    if (ty === '/Metadata' || (opts.attachments !== false && (ty === '/EmbeddedFile' || ty === '/Filespec')) || (opts.scripts !== false && /JavaScript|Launch/.test(sOf(dict)))) { drop.add(ref.toString()); continue; }
    for (const k of ['Metadata', 'PieceInfo', 'LastModified']) if (dict.has(N(k))) { dropRef(dict.get(N(k))); dict.delete(N(k)); report.add(k === 'Metadata' ? 'XMP metadata' : 'editing history'); }
    const st = String(dict.get(N('Subtype')) || '');
    if (dict.has(N('Rect')) && st && st !== '/Widget') {
      if (dict.has(N('T'))) { dict.delete(N('T')); report.add('names on comments'); }
      for (const k of ['M', 'CreationDate']) if (dict.has(N(k))) { dict.delete(N(k)); report.add('dates on comments'); }
      if (opts.attachments !== false && st === '/FileAttachment') { dict.delete(N('FS')); report.add('attached files'); } }
    if (opts.scripts !== false && dict.has(N('Rect'))) { const a = dict.lookup(N('A')); if (a instanceof PDFDict && /JavaScript|Launch/.test(sOf(a))) { dict.delete(N('A')); report.add('scripts'); } if (dict.has(N('AA'))) { dict.delete(N('AA')); report.add('scripts'); } }
  }
  if (opts.comments) for (const pg of d.getPages()) { const ann = pg.node.Annots(); if (!ann) continue; const keep = []; for (let i = 0; i < ann.size(); i++) { const a = ann.lookup(i); const st = a instanceof PDFDict ? String(a.get(N('Subtype'))) : ''; if (/Widget|Link/.test(st)) keep.push(ann.get(i)); else { dropRef(ann.get(i)); report.add('comments and markup'); } } pg.node.set(N('Annots'), ctx.obj(keep)); }
  for (const [ref] of [...ctx.enumerateIndirectObjects()]) if (drop.has(ref.toString())) ctx.delete(ref);
  const out = await d.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
  return { bytes: out, removed: [...report] };
}

/* ---------- Office files: .docx, .xlsx, .pptx ---------- */
const CORE = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"></cp:coreProperties>';
const APP = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"></Properties>';
export async function scrubOffice(buf){
  await lib('jszip'); const z = await JSZip.loadAsync(buf), report = new Set();
  const has = p => !!z.file(p);
  if (has('docProps/core.xml')) { const t = await z.file('docProps/core.xml').async('string'); if (/<(dc:creator|cp:lastModifiedBy|dc:title|dc:subject|cp:keywords|dc:description|cp:category|cp:revision)[ >]/.test(t)) report.add('author, title and other properties'); z.file('docProps/core.xml', CORE); }
  if (has('docProps/app.xml')) { const t = await z.file('docProps/app.xml').async('string'); if (/<(Company|Manager|Template|TotalTime|Application)>/.test(t)) report.add('company, template and editing time'); z.file('docProps/app.xml', APP); }
  if (has('docProps/custom.xml')) { z.remove('docProps/custom.xml'); report.add('custom properties');
    const ct = await z.file('[Content_Types].xml').async('string'); z.file('[Content_Types].xml', ct.replace(/<Override[^>]*PartName="\/docProps\/custom\.xml"[^>]*\/>/, ''));
    const rr = await z.file('_rels/.rels').async('string'); z.file('_rels/.rels', rr.replace(/<Relationship[^>]*Target="\/?docProps\/custom\.xml"[^>]*\/>/, '')); }
  for (const name of Object.keys(z.files)) {
    const f = z.files[name]; if (f.dir) continue;
    if (/\.xml$/i.test(name) && /^(word|xl|ppt)\//.test(name)) { let t = await f.async('string'), o = t;
      t = t.replace(/(w:author|w15:author|w:initials|author|initials|userName|lastModifiedBy)="[^"]*"/g, (m, k) => { report.add('names on comments and changes'); return `${k}="${/initials/i.test(k) ? 'A' : 'Author'}"`; })
           .replace(/ (w:date|w16du:dateUtc|dt|date)="\d{4}-[^"]*"/g, () => { report.add('dates of comments and changes'); return ''; })
           .replace(/<w:rsid[A-Za-z]* [^>]*\/>/g, '').replace(/ w:rsid[A-Za-z]*="[0-9A-F]+"/g, () => { report.add('editing session IDs'); return ''; });
      if (/^word\/settings\.xml$/.test(name)) t = t.replace(/<w:rsids>[\s\S]*?<\/w:rsids>/, '').replace(/<w:attachedTemplate [^>]*\/>/, () => { report.add('template path'); return ''; });
      if (/^xl\/workbook\.xml$/.test(name)) t = t.replace(/<x15ac:absPath [^>]*\/>/, () => { report.add('file location'); return ''; }).replace(/<mc:AlternateContent[^>]*><mc:Choice[^>]*x15ac[^>]*>[\s\S]*?<\/mc:AlternateContent>/, '');
      if (/(people|persons\/person)\.xml$/.test(name)) t = t.replace(/(w15:author|displayName|userId|providerId)="[^"]*"/g, (m, k) => `${k}="Author"`);
      if (t !== o) z.file(name, t); }
    else if (/\/media\/.*\.(jpe?g|png)$/i.test(name)) { const b = new Uint8Array(await f.async('uint8array')); const c = scrubImageBytes(b); if (c.removed) { z.file(name, c.bytes); report.add('picture details (camera, place)'); } }
  }
  const out = await z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return { bytes: out, removed: [...report] };
}

/* ---------- pictures: JPEG (EXIF, GPS, XMP, comments) and PNG (text chunks, EXIF, time) ---------- */
export function scrubImageBytes(b){
  if (b[0] === 0xFF && b[1] === 0xD8) { const out = [b.subarray(0, 2)]; let i = 2, removed = 0;
    while (i + 4 <= b.length && b[i] === 0xFF) { const m = b[i + 1]; if (m === 0xDA) { out.push(b.subarray(i)); i = b.length; break; } const len = (b[i + 2] << 8) | b[i + 3];
      // keep APP0 (JFIF), APP14 (Adobe colour) and ICC colour profiles (APP2 "ICC_PROFILE"); drop EXIF/XMP (APP1), other APPn and comments
      const isIcc = m === 0xE2 && String.fromCharCode(...b.subarray(i + 4, i + 15)) === 'ICC_PROFILE';
      if ((m >= 0xE1 && m <= 0xEF && m !== 0xEE && !isIcc) || m === 0xFE) removed++; else out.push(b.subarray(i, i + 2 + len)); i += 2 + len; }
    if (i < b.length) out.push(b.subarray(i));
    return { bytes: concat(out), removed }; }
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) { const out = [b.subarray(0, 8)]; let i = 8, removed = 0;
    while (i + 8 <= b.length) { const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0, type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]), end = i + 12 + len;
      if (/^(tEXt|iTXt|zTXt|eXIf|tIME)$/.test(type)) removed++; else out.push(b.subarray(i, end)); i = end; if (type === 'IEND') break; }
    return { bytes: concat(out), removed }; }
  return { bytes: b, removed: 0 };
}
const concat = parts => { const n = parts.reduce((a, p) => a + p.length, 0), o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
export function scrubDataUrl(url){ const m = /^data:image\/(jpeg|jpg|png);base64,(.*)$/i.exec(url || ''); if (!m) return url; const b = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0)); const r = scrubImageBytes(b); if (!r.removed) return url;
  let s = ''; for (let i = 0; i < r.bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, r.bytes.subarray(i, i + 0x8000)); return `data:image/${m[1]};base64,${btoa(s)}`; }

/* ---------- any file ---------- */
const MIME = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
export const supported = name => /\.(pdf|docx|xlsx|pptx|jpe?g|png)$/i.test(name);
export async function scrubFile(file, opts = {}){
  const ext = (file.name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || '', buf = new Uint8Array(await file.arrayBuffer());
  let r; if (ext === 'pdf') r = await scrubPdf(buf, opts); else if (/^(docx|xlsx|pptx)$/.test(ext)) r = await scrubOffice(buf);
  else if (/^(jpe?g|png)$/.test(ext)) { const x = scrubImageBytes(buf); r = { bytes: x.bytes, removed: x.removed ? ['picture details (camera, date, place)'] : [] }; }
  else throw new Error(`${file.name}: Termite can clean PDF, Word, Excel, PowerPoint, JPG and PNG files.`);
  return { ...r, name: file.name, blob: new Blob([r.bytes], { type: MIME[ext] || 'application/octet-stream' }) };
}
// Used by Save and Share when "always remove metadata" is on. Returns the blob unchanged for other kinds of file.
export async function cleanBlob(blob, name){ if (!always() || !supported(name)) return blob; try { return (await scrubFile(new File([blob], name))).blob; } catch (e) { console.warn('Metadata not removed:', e); return blob; } }
