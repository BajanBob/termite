// Track changes for character formatting: bold, italic, underline, colour, size, font, highlight.
const FORMATS = /^(bold|italic|underline|strikeThrough|foreColor|hiliteColor|backColor|fontName|fontSize|subscript|superscript|removeFormat)$/i;
const INPUT = { formatBold: 'bold', formatItalic: 'italic', formatUnderline: 'underline', formatStrikeThrough: 'strikeThrough', formatSubscript: 'subscript', formatSuperscript: 'superscript', formatRemove: 'removeFormat' };

export function styleOf(el, ed){
  const cs = getComputedStyle(el); let u = false, s = false, bg = '', va = '';
  for (let a = el; a && a !== ed; a = a.parentElement) { if (a.matches('ins.tc,del.tc,.cmt,.mf,td,th')) continue; const st = getComputedStyle(a), d = st.textDecorationLine || ''; if (d.includes('underline')) u = true; if (d.includes('line-through')) s = true; if (!bg && getComputedStyle(a).display === 'inline' && st.backgroundColor !== 'rgba(0, 0, 0, 0)') bg = st.backgroundColor; if (!va && a.tagName === 'SUB') va = 'sub'; if (!va && a.tagName === 'SUP') va = 'super'; }
  return { b: parseInt(cs.fontWeight) >= 600, i: cs.fontStyle === 'italic', u, s, c: cs.color, z: cs.fontSize, f: cs.fontFamily, bg, va };
}
const textNodes = ed => { const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT), out = []; let n, at = 0; while ((n = w.nextNode())) { out.push({ n, s: at }); at += n.length; } return out; };
const offsetOf = (list, node, off) => { const hit = list.find(x => x.n === node); if (hit) return hit.s + off; const r = document.createRange(); r.setStart(node, off); const next = list.find(x => r.comparePoint(x.n, 0) >= 0); return next ? next.s : (list.length ? list[list.length - 1].s + list[list.length - 1].n.length : 0); };
function select(ed, a, b){ const l = textNodes(ed); const at = (o, end) => l.find(x => end ? o > x.s && o <= x.s + x.n.length : o >= x.s && o < x.s + x.n.length) || l[l.length - 1]; const p = at(a), q = at(b, true); if (!p || !q) return; const r = document.createRange(); r.setStart(p.n, Math.max(0, a - p.s)); r.setEnd(q.n, Math.max(0, Math.min(q.n.length, b - q.s))); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }

/** Watch formatting commands; while on() is true, remember how changed text looked before. */
export function install(ed, on, author){
  const original = document.execCommand.bind(document);
  document.execCommand = (command, ui, value) => {
    const s = getSelection();
    if (!on() || !FORMATS.test(command) || !s.rangeCount || s.isCollapsed || !ed.contains(s.anchorNode)) return original(command, ui, value);
    const r = s.getRangeAt(0); let list = textNodes(ed); const a = offsetOf(list, r.startContainer, r.startOffset), b = offsetOf(list, r.endContainer, r.endOffset);
    const before = list.filter(x => x.s < b && x.s + x.n.length > a).map(x => ({ a: Math.max(a, x.s), b: Math.min(b, x.s + x.n.length), st: styleOf(x.n.parentElement, ed) }));
    const ok = original(command, ui, value);
    const when = new Date().toISOString();
    for (const seg of before) {
      for (const x of textNodes(ed).filter(x => x.s < seg.b && x.s + x.n.length > seg.a)) {
        let node = x.n; const from = Math.max(0, seg.a - x.s), to = Math.min(node.length, seg.b - x.s); if (to <= from) continue; if (from) node = node.splitText(from); if (to - from < node.length) node.splitText(to - from);
        const parent = node.parentElement; if (parent.closest('span.fc,ins.tc')) continue;
        if (JSON.stringify(styleOf(parent, ed)) === JSON.stringify(seg.st)) continue;
        const span = document.createElement('span'); span.className = 'fc'; span.dataset.a = author(); span.dataset.d = when; span.dataset.old = JSON.stringify(seg.st); span.title = 'Formatting changed by ' + author(); node.replaceWith(span); span.append(node);
      }
    }
    select(ed, a, b); return ok;
  };
  ed.addEventListener('beforeinput', e => { if (on() && INPUT[e.inputType]) { e.preventDefault(); document.execCommand(INPUT[e.inputType]); ed.dispatchEvent(new InputEvent('input', { bubbles: true })); } });
}
/** Put a span.fc back the way it was. */
export function revert(span, ed){
  let old; try { old = JSON.parse(span.dataset.old); } catch (e) { span.replaceWith(...span.childNodes); return; }
  // lift the text out of the formatting wrapped around it
  for (let p = span.parentElement; p && p !== ed && p.matches('b,strong,i,em,u,s,strike,sub,sup,font,mark,span:not(.fn):not(.cmt):not(.mf):not(.bm):not(.fc)'); p = span.parentElement) {
    const after = p.cloneNode(false); while (span.nextSibling) after.append(span.nextSibling);
    p.after(span); if (after.textContent) span.after(after); if (!p.textContent && !p.querySelector('img')) p.remove();
  }
  const inner = document.createElement('span'); inner.textContent = span.textContent;
  Object.assign(inner.style, { fontWeight: old.b ? '700' : '400', fontStyle: old.i ? 'italic' : 'normal', textDecorationLine: [old.u && 'underline', old.s && 'line-through'].filter(Boolean).join(' ') || 'none', color: old.c, fontSize: old.z, fontFamily: old.f });
  if (old.bg) inner.style.backgroundColor = old.bg; if (old.va) inner.style.verticalAlign = old.va;
  span.replaceWith(inner);
}
/** The old formatting as Word run properties, for <w:rPrChange>. */
export function oldRunProps(span){
  let o; try { o = JSON.parse(span.dataset.old); } catch (e) { return ''; }
  const hex = c => { const m = /rgba?\((\d+), *(\d+), *(\d+)/.exec(c || ''); return m ? [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join('').toUpperCase() : ''; };
  const fam = String(o.f || '').split(',')[0].replace(/["']/g, '').trim().replace(/[<>&"]/g, ''), sz = Math.round(parseFloat(o.z) * 1.5);
  return (fam ? `<w:rFonts w:ascii="${fam}" w:hAnsi="${fam}" w:cs="${fam}"/>` : '') + (o.b ? '<w:b/>' : '') + (o.i ? '<w:i/>' : '') + (o.s ? '<w:strike/>' : '') + (hex(o.c) && hex(o.c) !== '000000' ? `<w:color w:val="${hex(o.c)}"/>` : '') + (sz ? `<w:sz w:val="${sz}"/>` : '') + (o.u ? '<w:u w:val="single"/>' : '');
}
