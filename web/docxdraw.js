// Real, editable Word shapes and charts for .docx export. A picture travels with each as a fallback,
// which Termite (and older programs) use when they can't show the editable object.
const x = s => String(s ?? '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const hex = c => String(c || '#000000').replace('#', '').slice(0, 6).toUpperCase();
const PRESET = { rect: 'rect', round: 'roundRect', ellipse: 'ellipse', tri: 'triangle', diamond: 'diamond', arrow: 'rightArrow', star: 'star5', callout: 'wedgeRoundRectCallout', line: 'line', heart: 'heart' };
export const NS = ' xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"';

const inline = (n, cx, cy, name, alt, uri, inner) => `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="${name}" descr="${x(alt)}"/><a:graphic><a:graphicData uri="${uri}">${inner}</a:graphicData></a:graphic></wp:inline></w:drawing>`;
export const either = (choice, pictureRun) => `<w:r><mc:AlternateContent><mc:Choice Requires="wps">${choice}</mc:Choice><mc:Fallback>${pictureRun.replace(/^<w:r>|<\/w:r>$/g, '')}</mc:Fallback></mc:AlternateContent></w:r>`;

export function shape(s, n, cx, cy, alt){
  const nofill = s.nofill || s.k === 'line', lw = +s.lw || (s.k === 'line' ? 2 : 0);
  const text = s.text ? `<wps:txbx><w:txbxContent><w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="${hex(s.tc)}"/><w:sz w:val="${Math.round((+s.fs || 16) * 1.5)}"/></w:rPr><w:t xml:space="preserve">${x(s.text)}</w:t></w:r></w:p></w:txbxContent></wps:txbx>` : '';
  const geom = `<wps:wsp><wps:cNvSpPr/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="${PRESET[s.k] || 'rect'}"><a:avLst/></a:prstGeom>${nofill ? '<a:noFill/>' : `<a:solidFill><a:srgbClr val="${hex(s.fill)}"/></a:solidFill>`}${lw ? `<a:ln w="${Math.round(lw * 9525)}"><a:solidFill><a:srgbClr val="${hex(s.line)}"/></a:solidFill></a:ln>` : '<a:ln><a:noFill/></a:ln>'}</wps:spPr>${text}<wps:bodyPr anchor="ctr" wrap="square"/></wps:wsp>`;
  return inline(n, cx, cy, 'Shape ' + n, alt, 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape', geom);
}
export const chartDrawing = (rid, n, cx, cy, alt) => inline(n, cx, cy, 'Chart ' + n, alt, 'http://schemas.openxmlformats.org/drawingml/2006/chart', `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${rid}"/>`);

const PAL = ['4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47', '264478', '9E480E'];
const col = i => { let s = ''; i++; while (i) { s = String.fromCharCode(65 + (i - 1) % 26) + s; i = Math.floor((i - 1) / 26); } return s; };
function chartXml(spec){
  const pie = /pie|doughnut/.test(spec.type), line = spec.type === 'line', rows = spec.labels.length, series = pie ? spec.series.slice(0, 1) : spec.series;
  const cat = `<c:cat><c:strRef><c:f>Sheet1!$A$2:$A$${rows + 1}</c:f><c:strCache><c:ptCount val="${rows}"/>${spec.labels.map((l, i) => `<c:pt idx="${i}"><c:v>${x(l)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef></c:cat>`;
  const ser = series.map((s, j) => { const c = col(j + 1), solid = v => `<a:solidFill><a:srgbClr val="${v}"/></a:solidFill>`;
    return `<c:ser><c:idx val="${j}"/><c:order val="${j}"/><c:tx><c:strRef><c:f>Sheet1!$${c}$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${x(s.name)}</c:v></c:pt></c:strCache></c:strRef></c:tx><c:spPr>${line ? `<a:ln w="28575">${solid(PAL[j % 8])}</a:ln>` : solid(PAL[j % 8])}</c:spPr>${pie ? spec.labels.map((_, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr>${solid(PAL[i % 8])}</c:spPr></c:dPt>`).join('') : ''}${cat}<c:val><c:numRef><c:f>Sheet1!$${c}$2:$${c}$${rows + 1}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${rows}"/>${s.data.map((v, i) => `<c:pt idx="${i}"><c:v>${+v || 0}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:val>${line ? '<c:smooth val="0"/>' : ''}</c:ser>`; }).join('');
  const axes = '<c:axId val="1"/><c:axId val="2"/>';
  const plot = spec.type === 'pie' ? `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>` : spec.type === 'doughnut' ? `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>`
    : line ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/>${axes}</c:lineChart>` : `<c:barChart><c:barDir val="${spec.type === 'hbar' ? 'bar' : 'col'}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${ser}<c:gapWidth val="80"/>${axes}</c:barChart>`;
  const ax = pie ? '' : `<c:catAx><c:axId val="1"/><c:scaling><c:orientation val="${spec.type === 'hbar' ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${spec.type === 'hbar' ? 'l' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:tickLblPos val="nextTo"/><c:crossAx val="2"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${spec.type === 'hbar' ? 'b' : 'l'}"/><c:majorGridlines/><c:numFmt formatCode="General" sourceLinked="1"/><c:tickLblPos val="nextTo"/><c:crossAx val="1"/><c:crosses val="${spec.type === 'hbar' ? 'max' : 'autoZero'}"/><c:crossBetween val="between"/></c:valAx>`;
  const title = spec.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${x(spec.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:chart>${title}<c:plotArea><c:layout/>${plot}${ax}</c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="1"/></c:chart><c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`;
}
/** Write each chart part and the small workbook behind it, so Word can edit the figures. */
export async function addCharts(zip, charts){
  if (!charts.length) return;
  if (!window.ExcelJS) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'lib/exceljs.js'; s.onload = res; s.onerror = () => rej(new Error('Could not load exceljs')); document.head.append(s); });
  for (const { n, spec } of charts) {
    const wb = new window.ExcelJS.Workbook(), ws = wb.addWorksheet('Sheet1');
    ws.addRow(['', ...spec.series.map(s => s.name)]); spec.labels.forEach((l, i) => ws.addRow([l, ...spec.series.map(s => +s.data[i] || 0)]));
    zip.file(`word/embeddings/chart${n}.xlsx`, await wb.xlsx.writeBuffer());
    zip.file(`word/charts/chart${n}.xml`, chartXml(spec));
    zip.file(`word/charts/_rels/chart${n}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/package" Target="../embeddings/chart${n}.xlsx"/></Relationships>`);
  }
}
