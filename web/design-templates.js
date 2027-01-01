// Starting layouts for Slides, Flyers and the Photo editor. Wording is neutral so it suits any country.
const uid = () => Math.random().toString(36).slice(2, 9);
const text = (x, y, w, h, t, size, o = {}) => ({ id: uid(), type: 'text', x, y, w, h, text: t, size, font: 'Segoe UI', color: '#1c2430', align: 'left', valign: 'top', ...o });
const box = (x, y, w, h, fill, o = {}) => ({ id: uid(), type: 'rect', x, y, w, h, fill, stroke: '', sw: 0, ...o });
const oval = (x, y, w, h, fill, o = {}) => ({ ...box(x, y, w, h, fill, o), type: 'ellipse' });
const doc = (kind, name, w, h, pages) => ({ kind, name, w, h, assets: {}, pages: pages.map(p => ({ bg: '#ffffff', notes: '', els: [], ...p })) });

export const THEMES = {
  Clean: { bg: '#ffffff', ink: '#1c2430', accent: '#2a7de1' },
  Midnight: { bg: '#101a33', ink: '#f2f4fa', accent: '#ffb020' },
  Forest: { bg: '#f3f7f1', ink: '#17331f', accent: '#2e8b57' },
  Sunset: { bg: '#fff6ee', ink: '#3b1f1a', accent: '#e4572e' },
  Royal: { bg: '#2b1a4a', ink: '#ffffff', accent: '#c9a227' },
};
export function applyTheme(d, name){
  const t = THEMES[name]; if (!t) return;
  for (const p of d.pages) { p.bg = t.bg; for (const e of p.els) { if (e.type === 'text') e.color = e.role === 'accent' ? t.accent : t.ink; else if (e.role === 'accent') e.fill = t.accent; } }
  d.theme = name;
}
/** A slide in one of the standard layouts, coloured like the current theme. */
export function slideLayout(kind, d, like){
  const t = THEMES[d.theme] || THEMES.Clean, W = d.w, H = d.h, k = W / 960, bg = like?.bg && d.theme ? like.bg : t.bg;
  const h = (x, y, w, ht, s, size, o) => text(x * W, y * H, w * W, ht * H, s, size * k, { color: t.ink, ...o });
  const bar = (x, y, w, ht) => box(x * W, y * H, w * W, ht * H, t.accent, { role: 'accent' });
  const els = { blank: [],
    title: [h(.08, .28, .84, .22, 'Presentation title', 54, { bold: true, align: 'center', valign: 'bottom' }), bar(.42, .53, .16, .012), h(.15, .58, .7, .12, 'Your name · Date', 24, { align: 'center' })],
    content: [h(.07, .07, .86, .14, 'Slide title', 38, { bold: true, valign: 'bottom' }), bar(.07, .225, .1, .01), h(.07, .28, .86, .62, '•  First point\n•  Second point\n•  Third point', 26, { lh: 1.6 })],
    two: [h(.07, .07, .86, .14, 'Compare', 38, { bold: true, valign: 'bottom' }), bar(.07, .225, .1, .01), h(.07, .28, .4, .62, 'Left side\n•  Point\n•  Point', 24, { lh: 1.6 }), h(.53, .28, .4, .62, 'Right side\n•  Point\n•  Point', 24, { lh: 1.6 })],
    section: [bar(0, 0, .03, 1), h(.1, .32, .8, .2, 'Section title', 48, { bold: true, valign: 'bottom' }), h(.1, .56, .8, .15, 'What comes next', 24)],
  }[kind] || [];
  return { bg, notes: '', els };
}

const LISTS = {
  slides: [['deck', 'Starter deck', 'Title, points and closing slide'], ['blank', 'Blank', 'One empty title slide'], ['report', 'Status report', 'Progress, figures, next steps'], ['lesson', 'Lesson or training', 'Goals, steps, quiz']],
  flyer: [['event', 'Event poster', 'A4'], ['sale', 'Sale flyer', 'A4'], ['invite', 'Invitation', 'A5'], ['card', 'Business card', '85 × 55 mm'], ['menu', 'Menu', 'A4'], ['certificate', 'Certificate', 'A4 landscape'], ['newsletter', 'Newsletter', 'Letter'], ['square', 'Social post', 'Square'], ['story', 'Status / story', 'Tall screen'], ['blank', 'Blank', 'A4']],
  photo: [['open', 'Open a picture', 'From this device'], ['camera', 'Take a picture', 'Use the camera'], ['blank', 'Blank canvas', '1600 × 1200'], ['square', 'Square canvas', '1080 × 1080']],
};
export const list = kind => LISTS[kind];

export function make(kind, id){
  if (kind === 'photo') return doc('photo', 'Picture', id === 'square' ? 1080 : 1600, id === 'square' ? 1080 : 1200, [{}]);
  if (kind === 'slides') {
    const d = doc('slides', 'Presentation', 960, 540, [{}]); d.theme = 'Clean';
    const s = (k, words) => { const p = slideLayout(k, d); p.els.filter(e => e.type === 'text').forEach((e, i) => { if (words?.[i]) e.text = words[i]; }); return p; };
    d.pages = id === 'deck' ? [s('title'), s('content'), s('two'), s('section', ['Thank you', 'Questions?'])]
      : id === 'report' ? [s('title', ['Status report', 'Team · Period']), s('content', ['Progress', '•  Completed\n•  In progress\n•  Delayed']), s('two', ['Figures', 'Planned\n•  Item\n•  Item', 'Actual\n•  Item\n•  Item']), s('content', ['Next steps', '•  Action, owner, date\n•  Action, owner, date'])]
      : id === 'lesson' ? [s('title', ['Lesson title', 'Presenter']), s('content', ['What you will learn', '•  Goal one\n•  Goal two']), s('content', ['How to do it', '1.  Step\n2.  Step\n3.  Step']), s('content', ['Quick quiz', '1.  Question?\n2.  Question?'])]
      : [s('title')];
    return d;
  }
  const A4 = [595, 842];
  if (id === 'event') return doc('flyer', 'Event poster', ...A4, [{ bg: '#101a33', els: [oval(360, -90, 340, 340, '#ffb020'), text(48, 180, 500, 60, 'YOU ARE INVITED TO', 22, { color: '#ffb020', bold: true }), text(48, 235, 500, 200, 'Community Fun Day', 72, { color: '#ffffff', bold: true, lh: 1.05 }), text(48, 470, 500, 130, 'Music  ·  Food  ·  Games\nSomething for the whole family', 24, { color: '#dfe5f5', lh: 1.5 }), box(48, 640, 500, 130, '#ffffff', { radius: 14 }), text(70, 660, 456, 95, 'Date and time\nVenue\nContact number', 22, { lh: 1.4, align: 'center', valign: 'middle' })] }]);
  if (id === 'sale') return doc('flyer', 'Sale flyer', ...A4, [{ bg: '#fff6ee', els: [box(0, 0, 595, 250, '#e4572e'), text(30, 50, 535, 110, 'BIG SALE', 96, { color: '#ffffff', bold: true, align: 'center', font: 'Impact' }), text(30, 170, 535, 50, 'This week only', 28, { color: '#ffffff', align: 'center' }), { ...box(177, 290, 240, 240, '#ffb020'), type: 'star' }, text(197, 385, 200, 70, '50% OFF', 38, { bold: true, align: 'center' }), text(50, 580, 495, 110, 'List your offers here\nand what people should do next.', 22, { align: 'center', lh: 1.5 }), text(50, 750, 495, 50, 'Shop name · Address · Phone', 18, { align: 'center', bold: true })] }]);
  if (id === 'invite') return doc('flyer', 'Invitation', 420, 595, [{ bg: '#fbf7ee', els: [box(20, 20, 380, 555, '', { stroke: '#a8863a', sw: 2 }), text(40, 90, 340, 40, 'Please join us to celebrate', 18, { align: 'center', italic: true, font: 'Georgia' }), text(40, 150, 340, 140, 'Name\n&\nName', 40, { align: 'center', font: 'Georgia', color: '#7a5c14', lh: 1.15 }), text(40, 340, 340, 110, 'Day, date and time\nVenue', 18, { align: 'center', font: 'Georgia', lh: 1.6 }), text(40, 500, 340, 40, 'RSVP: name and number', 14, { align: 'center' })] }]);
  if (id === 'card') return doc('flyer', 'Business card', 241, 156, [{ els: [box(0, 0, 70, 156, '#101a33'), oval(20, 63, 30, 30, '#ffb020'), text(84, 22, 150, 24, 'Your Name', 17, { bold: true }), text(84, 46, 150, 18, 'Job title', 10, { color: '#2a7de1' }), text(84, 80, 150, 60, 'Phone\nemail@example.com\nwebsite.example', 9, { lh: 1.6 })] }, { bg: '#101a33', els: [text(10, 55, 221, 45, 'Business name', 22, { color: '#ffffff', bold: true, align: 'center', valign: 'middle' })] }]);
  if (id === 'menu') return doc('flyer', 'Menu', ...A4, [{ bg: '#fbf7ee', els: [text(40, 50, 515, 70, 'MENU', 52, { align: 'center', font: 'Georgia', bold: true }), box(247, 125, 100, 3, '#a8520a'), ...['Starters', 'Mains', 'Desserts'].flatMap((n, i) => [text(60, 160 + i * 215, 475, 36, n, 24, { color: '#a8520a', bold: true }), text(60, 205 + i * 215, 380, 140, 'Dish name\nDish name\nDish name\nDish name', 17, { lh: 1.75 }), text(440, 205 + i * 215, 95, 140, 'Price\nPrice\nPrice\nPrice', 17, { lh: 1.75, align: 'right' })])] }]);
  if (id === 'certificate') return doc('flyer', 'Certificate', 842, 595, [{ bg: '#fffdf6', els: [box(24, 24, 794, 547, '', { stroke: '#a8863a', sw: 8 }), box(40, 40, 762, 515, '', { stroke: '#a8863a', sw: 1 }), text(80, 90, 682, 60, 'Certificate of Achievement', 44, { align: 'center', font: 'Georgia', color: '#7a5c14' }), text(80, 185, 682, 30, 'This is presented to', 18, { align: 'center', italic: true }), text(80, 235, 682, 70, 'Recipient name', 50, { align: 'center', font: 'Brush Script MT' }), box(221, 310, 400, 2, '#a8863a'), text(100, 335, 642, 70, 'for outstanding effort and dedication', 18, { align: 'center' }), text(110, 470, 220, 50, '______________\nDate', 14, { align: 'center' }), text(512, 470, 220, 50, '______________\nSignature', 14, { align: 'center' })] }]);
  if (id === 'newsletter') return doc('flyer', 'Newsletter', 612, 792, [{ els: [box(0, 0, 612, 110, '#17331f'), text(36, 24, 540, 50, 'Our Newsletter', 40, { color: '#ffffff', bold: true, font: 'Georgia' }), text(36, 76, 540, 22, 'Issue 1 · Month and year', 12, { color: '#cfe3d4' }), text(36, 135, 540, 40, 'Top story headline', 26, { bold: true, color: '#2e8b57' }), text(36, 185, 260, 380, 'Write the main story here. Double-tap this box to change the words.', 13, { lh: 1.5 }), box(316, 190, 260, 190, '#e8f0ea'), text(316, 270, 260, 30, 'Add a picture', 14, { align: 'center', color: '#566170' }), text(316, 400, 260, 160, 'Coming up\n•  Date – event\n•  Date – event', 14, { lh: 1.6 }), box(36, 600, 540, 150, '#fff3d6', { radius: 10 }), text(56, 620, 500, 110, 'Notices\nShort items your readers should know.', 15, { lh: 1.6 })] }]);
  if (id === 'square') return doc('flyer', 'Social post', 1080, 1080, [{ bg: '#2b1a4a', els: [oval(-150, 760, 500, 500, '#c9a227'), text(90, 300, 900, 300, 'Your big message', 130, { color: '#ffffff', bold: true, align: 'center', valign: 'middle', lh: 1.05 }), text(90, 660, 900, 80, '@yourname', 46, { color: '#c9a227', align: 'center' })] }]);
  if (id === 'story') return doc('flyer', 'Story', 1080, 1920, [{ bg: '#e4572e', els: [text(90, 500, 900, 500, 'Happening today', 150, { color: '#ffffff', bold: true, align: 'center', valign: 'middle', lh: 1.05 }), box(190, 1200, 700, 150, '#ffffff', { radius: 75 }), text(190, 1200, 700, 150, 'Tell me more', 56, { align: 'center', valign: 'middle', bold: true })] }]);
  return doc('flyer', 'Design', ...A4, [{}]);
}
