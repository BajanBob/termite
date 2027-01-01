// Reads a PowerPoint .pptx into a Termite Design document (text, shapes, pictures, backgrounds, notes).
// Needs window.JSZip. Nothing leaves the device.
const EMU = 12700;
const uid = () => Math.random().toString(36).slice(2, 9);
const kids = (n, name) => n ? [...n.children].filter(c => c.localName === name) : [];
const kid = (n, ...path) => path.reduce((x, name) => kids(x, name)[0] || null, n);
const all = (n, name) => n ? [...n.getElementsByTagName('*')].filter(c => c.localName === name) : [];
const num = (n, a, d = 0) => n?.getAttribute(a) != null ? +n.getAttribute(a) : d;
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' };
const join = (base, rel) => { if (rel.startsWith('/')) return rel.slice(1); const p = base.split('/').slice(0, -1); for (const s of rel.split('/')) { if (s === '..') p.pop(); else if (s !== '.') p.push(s); } return p.join('/'); };

export async function readPptx(file){
  const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
  const xml = async p => { const f = zip.file(p); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null; };
  const rels = async p => { const r = await xml(p.replace(/([^/]+)$/, '_rels/$1.rels')); const out = {}; if (r) for (const e of all(r, 'Relationship')) if (e.getAttribute('TargetMode') !== 'External') out[e.getAttribute('Id')] = { type: e.getAttribute('Type').split('/').pop(), path: join(p, e.getAttribute('Target')) }; return out; };
  const pres = await xml('ppt/presentation.xml'); if (!pres) throw new Error('This file isn\'t a PowerPoint presentation.');
  const size = all(pres, 'sldSz')[0], doc = { kind: 'slides', name: file.name.replace(/\.pptx$/i, ''), w: num(size, 'cx', 12192000) / EMU, h: num(size, 'cy', 6858000) / EMU, assets: {}, pages: [] };
  const pr = await rels('ppt/presentation.xml');
  const assets = new Map();
  const asset = async p => { if (assets.has(p)) return assets.get(p); const f = zip.file(p), mime = MIME[p.split('.').pop().toLowerCase()]; if (!f || !mime) return null; const id = 'a' + uid() + uid(); doc.assets[id] = `data:${mime};base64,` + await f.async('base64'); assets.set(p, id); return id; };
  // theme colours
  const themePath = Object.values(pr).find(r => r.type === 'theme')?.path || 'ppt/theme/theme1.xml';
  const theme = await xml(themePath), scheme = {};
  for (const c of kids(all(theme, 'clrScheme')[0], 'dk1').concat([...(all(theme, 'clrScheme')[0]?.children || [])])) { const v = c.firstElementChild; if (v) scheme[c.localName] = '#' + (v.getAttribute('val') && v.localName === 'srgbClr' ? v.getAttribute('val') : v.getAttribute('lastClr') || '000000'); }
  const ALIAS = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' };
  const colour = fill => { if (!fill) return ''; const c = fill.firstElementChild; if (!c) return ''; let hex = c.localName === 'srgbClr' ? '#' + c.getAttribute('val') : c.localName === 'schemeClr' ? scheme[ALIAS[c.getAttribute('val')] || c.getAttribute('val')] || '' : c.localName === 'sysClr' ? '#' + (c.getAttribute('lastClr') || '000000') : c.localName === 'prstClr' ? ({ white: '#ffffff', black: '#000000' })[c.getAttribute('val')] || '' : '';
    if (!hex) return ''; const mod = num(kid(c, 'lumMod'), 'val', 100000) / 1e5, off = num(kid(c, 'lumOff'), 'val', 0) / 1e5;
    if (mod !== 1 || off) hex = '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * mod + 255 * off))).toString(16).padStart(2, '0')).join('');
    return hex.toLowerCase(); };
  const xfrmOf = sp => { const x = kid(sp, 'spPr', 'xfrm') || kid(sp, 'grpSpPr', 'xfrm') || kid(sp, 'xfrm'); if (!x || !kid(x, 'off')) return null; return { x: num(kid(x, 'off'), 'x'), y: num(kid(x, 'off'), 'y'), cx: num(kid(x, 'ext'), 'cx'), cy: num(kid(x, 'ext'), 'cy'), rot: num(x, 'rot') / 60000, flipH: x.getAttribute('flipH') === '1', flipV: x.getAttribute('flipV') === '1', ch: kid(x, 'chOff') ? { x: num(kid(x, 'chOff'), 'x'), y: num(kid(x, 'chOff'), 'y'), cx: num(kid(x, 'chExt'), 'cx'), cy: num(kid(x, 'chExt'), 'cy') } : null }; };
  const phOf = sp => all(kid(sp, 'nvSpPr') || kid(sp, 'nvPicPr'), 'ph')[0] || null;
  const findPh = (tree, ph) => { if (!tree || !ph) return null; const type = ph.getAttribute('type') || 'body', idx = ph.getAttribute('idx'); const list = all(tree, 'sp').map(sp => [sp, phOf(sp)]).filter(x => x[1]);
    return (list.find(([, p]) => idx && p.getAttribute('idx') === idx) || list.find(([, p]) => (p.getAttribute('type') || 'body') === type) || list.find(([, p]) => /title/i.test(type) && /title/i.test(p.getAttribute('type') || '')))?.[0] || null; };

  const ids = all(pres, 'sldId').map(e => e.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || e.getAttribute('r:id'));
  for (const rid of ids.slice(0, 300)) {
    const path = pr[rid]?.path; if (!path) continue;
    const slide = await xml(path), sr = await rels(path);
    const lp = Object.values(sr).find(r => r.type === 'slideLayout')?.path, layout = lp ? await xml(lp) : null, lr = lp ? await rels(lp) : {};
    const mp = Object.values(lr).find(r => r.type === 'slideMaster')?.path, master = mp ? await xml(mp) : null, mr = mp ? await rels(mp) : {};
    const page = { bg: '#ffffff', notes: '', els: [] };
    for (const [part, map] of [[slide, sr], [layout, lr], [master, mr]]) {
      const bg = all(part, 'bg')[0]; if (!bg) continue;
      const bp = kid(bg, 'bgPr'), blip = all(bp, 'blip')[0];
      if (blip) page.bgImg = await asset(map[blip.getAttribute('r:embed')]?.path || ''); else page.bg = colour(kid(bp, 'solidFill')) || colour(kid(all(bp, 'gs')[0] ? { children: [all(bp, 'gs')[0]] } : null, 'gs')) || colour(kid(bg, 'bgRef')?.firstElementChild ? kid(bg, 'bgRef') : null) || '#ffffff';
      break;
    }
    const dark = (() => { const m = /^#(..)(..)(..)/.exec(page.bg); return m && (parseInt(m[1], 16) * .299 + parseInt(m[2], 16) * .587 + parseInt(m[3], 16) * .114) < 110; })();

    const walk = async (tree, map, T, decorOnly) => {
      for (const sp of [...tree.children]) {
        const tag = sp.localName;
        if (tag === 'AlternateContent') { const f = kid(sp, 'Fallback') || kid(sp, 'Choice'); if (f) await walk(f, map, T, decorOnly); continue; }
        if (!['sp', 'pic', 'grpSp', 'cxnSp', 'graphicFrame'].includes(tag)) continue;
        const ph = phOf(sp); if (decorOnly && ph) continue;
        const inh = ph ? [findPh(layout, ph), findPh(master, ph)] : [];
        const x = xfrmOf(sp) || inh.map(s => s && xfrmOf(s)).find(Boolean);
        if (tag === 'grpSp') { if (x?.ch && x.ch.cx && x.ch.cy) { const kx = x.cx / x.ch.cx, ky = x.cy / x.ch.cy; await walk(sp, map, a => T({ ...a, x: x.x + (a.x - x.ch.x) * kx, y: x.y + (a.y - x.ch.y) * ky, cx: a.cx * kx, cy: a.cy * ky }), decorOnly); } else await walk(sp, map, T, decorOnly); continue; }
        if (!x) continue;
        const g = T(x), at = { x: g.x / EMU, y: g.y / EMU, w: Math.max(1, g.cx / EMU), h: Math.max(1, g.cy / EMU), rot: g.rot || 0 };
        if (tag === 'graphicFrame') { // tables become a grid of boxes
          const tbl = all(sp, 'tbl')[0]; if (!tbl) { page.els.push({ id: uid(), type: 'rect', ...at, fill: '#eeeeee', stroke: '#999999', sw: 1, text: all(sp, 'chart').length ? 'Chart (open in PowerPoint to see it)' : 'Object', size: 14, color: '#555555', align: 'center', valign: 'middle' }); continue; }
          const cols = all(tbl, 'gridCol').map(c => num(c, 'w') / EMU), rows = kids(tbl, 'tr'); let y = at.y;
          for (const tr of rows) { const rh = num(tr, 'h') / EMU || at.h / rows.length; let cx = at.x; kids(tr, 'tc').forEach((tc, i) => { const t = kids(kid(tc, 'txBody'), 'p').map(p => all(p, 't').map(n => n.textContent).join('')).join('\n'); page.els.push({ id: uid(), type: 'rect', x: cx, y, w: cols[i] || 60, h: rh, fill: colour(kid(tc, 'tcPr', 'solidFill')), stroke: '#8a8a8a', sw: .75, text: t, size: 14, color: dark ? '#ffffff' : '#111111', align: 'left', valign: 'middle' }); cx += cols[i] || 60; }); y += rh; }
          continue;
        }
        if (tag === 'pic') { const blip = all(sp, 'blip')[0], id = blip && await asset(map[blip.getAttribute('r:embed')]?.path || ''); if (id) page.els.push({ id: uid(), type: 'image', asset: id, ...at, flipH: x.flipH, flipV: x.flipV }); continue; }
        const spPr = kid(sp, 'spPr'), prst = kid(spPr, 'prstGeom')?.getAttribute('prst') || '';
        const ln = kid(spPr, 'ln'), stroke = ln && !kid(ln, 'noFill') ? colour(kid(ln, 'solidFill')) : '', sw = stroke ? num(ln, 'w', 12700) / EMU : 0;
        if (tag === 'cxnSp' || prst === 'line') { const len = Math.hypot(at.w, x.cy ? at.h : 0), cx = at.x + (x.cx ? at.w : 0) / 2, cy = at.y + (x.cy ? at.h : 0) / 2, ang = Math.atan2((x.cy ? at.h : 0) * (x.flipV ? -1 : 1), (x.cx ? at.w : 0) * (x.flipH ? -1 : 1)) * 180 / Math.PI;
          page.els.push({ id: uid(), type: kid(ln, 'tailEnd') && kid(ln, 'tailEnd').getAttribute('type') !== 'none' ? 'arrow' : 'line', x: cx - len / 2, y: cy - 10, w: len, h: 20, rot: (at.rot + ang + 360) % 360, stroke: stroke || colour(kid(sp, 'style', 'lnRef')) || '#333333', sw: sw || 1 }); continue; }
        let fill = kid(spPr, 'noFill') ? '' : colour(kid(spPr, 'solidFill'));
        if (!fill && !kid(spPr, 'noFill') && kid(spPr, 'gradFill')) fill = colour({ firstElementChild: all(kid(spPr, 'gradFill'), 'gs')[0]?.firstElementChild });
        if (!fill && !kid(spPr, 'noFill') && !ph && kid(sp, 'style', 'fillRef') && num(kid(sp, 'style', 'fillRef'), 'idx') > 0) fill = colour(kid(sp, 'style', 'fillRef'));
        const blipFill = all(kid(spPr, 'blipFill'), 'blip')[0];
        if (blipFill) { const id = await asset(map[blipFill.getAttribute('r:embed')]?.path || ''); if (id) page.els.push({ id: uid(), type: 'image', asset: id, ...at }); }
        // text: one box per shape, styled from the first run
        const body = kid(sp, 'txBody');
        const phType = ph?.getAttribute('type') || (ph ? 'body' : ''), title = /title/i.test(phType) && phType !== 'subTitle';
        const paras = kids(body, 'p').map(p => { const bullet = kid(p, 'pPr', 'buChar')?.getAttribute('char') || (ph && phType === 'body' && !kid(p, 'pPr', 'buNone') ? '•' : ''); const lvl = num(kid(p, 'pPr'), 'lvl'); const s = [...p.children].map(r => r.localName === 'r' || r.localName === 'fld' ? kid(r, 't')?.textContent || '' : r.localName === 'br' ? '\n' : '').join(''); return s && bullet ? '    '.repeat(lvl) + bullet + '  ' + s : s; });
        const words = paras.join('\n').replace(/\n+$/, '');
        const shape = prst === 'ellipse' ? 'ellipse' : prst === 'triangle' ? 'triangle' : /^star/.test(prst) ? 'star' : 'rect';
        const look = { fill, stroke, sw, radius: prst === 'roundRect' ? Math.min(at.w, at.h) * .16 : 0 };
        if (!words.trim()) { if ((fill || stroke) && !blipFill) page.els.push({ id: uid(), type: shape, ...at, ...look }); continue; }
        const run = all(body, 'rPr')[0] || all(body, 'defRPr')[0];
        const inherited = [...inh.map(s => s && all(kid(s, 'txBody'), 'defRPr')[0]), kid(all(master, title ? 'titleStyle' : ph ? 'bodyStyle' : 'otherStyle')[0], 'lvl1pPr', 'defRPr')].filter(Boolean);
        const pick = f => { for (const r of [run, ...inherited]) { const v = r && f(r); if (v) return v; } return null; };
        const scale = num(all(kid(body, 'bodyPr'), 'normAutofit')[0], 'fontScale', 100000) / 1e5;
        const algn = kid(kids(body, 'p')[0], 'pPr')?.getAttribute('algn') || inh.map(s => s && kid(all(kid(s, 'txBody'), 'lvl1pPr')[0] || kid(s, 'txBody', 'p', 'pPr'), '.')?.getAttribute?.('algn')).find(Boolean) || (phType === 'ctrTitle' || phType === 'subTitle' || (!ph && shape !== 'rect') ? 'ctr' : 'l');
        const anchor = kid(body, 'bodyPr')?.getAttribute('anchor') || inh.map(s => s && kid(s, 'txBody', 'bodyPr')?.getAttribute('anchor')).find(Boolean) || (title ? 'ctr' : !ph && (fill || stroke) ? 'ctr' : 't');
        const font = pick(r => kid(r, 'latin')?.getAttribute('typeface'));
        const text = { text: words, size: (pick(r => num(r, 'sz')) || (title ? 4000 : 1800)) / 100 * scale, bold: pick(r => r.getAttribute('b')) === '1', italic: pick(r => r.getAttribute('i')) === '1', underline: !!run?.getAttribute('u') && run.getAttribute('u') !== 'none', font: font && !font.startsWith('+') ? font : 'Calibri',
          color: pick(r => colour(kid(r, 'solidFill'))) || colour(kid(sp, 'style', 'fontRef')) || (dark ? '#ffffff' : '#111111'), align: algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : 'left', valign: anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top' };
        page.els.push({ id: uid(), type: shape === 'rect' && !look.radius ? 'text' : shape, ...at, ...look, ...text });
      }
    };
    const showMaster = slide?.documentElement.getAttribute('showMasterSp') !== '0' && layout?.documentElement.getAttribute('showMasterSp') !== '0';
    for (const [part, map, decor] of [[showMaster ? master : null, mr, true], [layout, lr, true], [slide, sr, false]]) { const tree = all(part, 'spTree')[0]; if (tree) await walk(tree, map, a => a, decor); }
    const np = Object.values(sr).find(r => r.type === 'notesSlide')?.path;
    if (np) { const notes = await xml(np); const body = all(notes, 'sp').find(s => phOf(s)?.getAttribute('type') === 'body'); page.notes = kids(kid(body, 'txBody'), 'p').map(p => all(p, 't').map(t => t.textContent).join('')).join('\n').trim(); }
    doc.pages.push(page);
  }
  if (!doc.pages.length) doc.pages.push({ bg: '#ffffff', notes: '', els: [] });
  return doc;
}
