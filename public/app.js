'use strict';
const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const MAX_SIDE = 2400;
const FONTS = ['Inter', 'Montserrat', 'Playfair Display', 'Merriweather', 'Space Grotesk', 'Roboto Mono', 'Bebas Neue', 'Anton', 'Lobster', 'Pacifico', 'Caveat', 'Permanent Marker'];
const MOTIONS = ['none', 'bounce', 'flash', 'pulse', 'rubberBand', 'shakeX', 'swing', 'tada', 'wobble', 'heartBeat', 'bounceIn', 'fadeIn', 'fadeInUp', 'flipInX', 'zoomIn', 'slideInLeft', 'rollIn', 'jackInTheBox', 'lightSpeedInRight'];
const PALETTE = ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51', '#ffffff', '#000000'];
const SHAPES = { rect: 'Square', round: 'Rounded', ellipse: 'Circle', triangle: 'Triangle', star: 'Star', heart: 'Heart', hexagon: 'Hexagon', arrow: 'Arrow', line: 'Line', bubble: 'Bubble' };
const DEFAULT_FILTERS = { brightness: 0, contrast: 0, saturation: 0, warmth: 0, hue: 0, grayscale: 0, sepia: 0, invert: 0, blur: 0 };
const FILTER_RANGES = { brightness: [-100, 100], contrast: [-100, 100], saturation: [-100, 100], warmth: [-100, 100], hue: [-180, 180], grayscale: [0, 100], sepia: [0, 100], invert: [0, 100], blur: [0, 30] };
const PRESETS = { Original: {}, Vivid: { saturation: 40, contrast: 15 }, Mono: { grayscale: 100, contrast: 10 }, Vintage: { sepia: 60, contrast: -10, brightness: 5 }, Warm: { warmth: 45, saturation: 10 }, Cool: { warmth: -45 }, Noir: { grayscale: 100, contrast: 45, brightness: -8 }, Fade: { contrast: -30, brightness: 12, saturation: -20 }, Negative: { invert: 100 } };

const canvas = $('#canvas'), ctx = canvas.getContext('2d');
let doc = { w: 0, h: 0, bg: null, layers: [] };
let selected = null, crop = null, ratio = null, nextId = 1;
const history = [], future = [];

/* ---------- state ---------- */
// Images are shared between snapshots; everything else is copied.
const clone = d => ({ ...d, bg: d.bg && { ...d.bg }, layers: d.layers.map(l => ({ ...l, filters: l.filters && { ...l.filters } })) });
function commit() { history.push(clone(doc)); if (history.length > 50) history.shift(); future.length = 0; }
function travel(from, to) {
  if (!from.length) return;
  to.push(clone(doc)); doc = from.pop(); crop = null;
  if (!current()) selected = null;
  if (activeTab() === 'crop') startCrop();
  refresh();
}
const current = () => doc.layers.find(l => l.id === selected);
const photo = () => { const c = current(); return c && c.type === 'image' ? c : doc.layers.find(l => l.type === 'image'); };
const activeTab = () => $('.tabs .active').dataset.tab;
function status(msg, error) { const s = $('#status'); s.textContent = msg; s.classList.toggle('error', !!error); }
function ensureDoc() { if (!doc.w) { doc.w = 1200; doc.h = 900; } }

/* ---------- images ---------- */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:/.test(src)) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load that image.'));
    img.src = src;
  });
}
async function toCanvas(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const c = el('canvas', { width: Math.max(1, Math.round(img.width * k)), height: Math.max(1, Math.round(img.height * k)) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
async function openFile(file) {
  if (!file || !file.type.startsWith('image/')) return status('Please choose an image file.', true);
  try {
    const src = await toCanvas(file);
    commit();
    const layer = { id: nextId++, type: 'image', x: src.width / 2, y: src.height / 2, w: src.width, h: src.height, rot: 0, opacity: 1, src, original: src, filters: { ...DEFAULT_FILTERS } };
    doc = { w: src.width, h: src.height, bg: null, layers: [layer] };
    selected = layer.id; crop = null;
    if (activeTab() === 'crop') startCrop();
    status(`Opened ${file.name || 'pasted image'} (${src.width} × ${src.height}).`);
    refresh();
  } catch (e) { status(e.message, true); }
}

/* ---------- filters (pixel based, so they work in every browser and in downloads) ---------- */
function filtered(layer) {
  const key = JSON.stringify(layer.filters);
  if (layer.cacheKey === key && layer.cacheSrc === layer.src) return layer.cache;
  const f = layer.filters, src = layer.src;
  let out = src;
  if (Object.values(f).some(v => v !== 0)) {
    out = el('canvas', { width: src.width, height: src.height });
    const c = out.getContext('2d', { willReadFrequently: true });
    c.drawImage(src, 0, 0);
    const data = c.getImageData(0, 0, out.width, out.height), p = data.data;
    const br = f.brightness * 1.27, ct = (100 + f.contrast) / 100, sat = (100 + f.saturation) / 100;
    const warm = f.warmth * 0.4, gr = f.grayscale / 100, se = f.sepia / 100, inv = f.invert / 100;
    const a = f.hue * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
    const m = [.213 + cos * .787 - sin * .213, .715 - cos * .715 - sin * .715, .072 - cos * .072 + sin * .928,
               .213 - cos * .213 + sin * .143, .715 + cos * .285 + sin * .140, .072 - cos * .072 - sin * .283,
               .213 - cos * .213 - sin * .787, .715 - cos * .715 + sin * .715, .072 + cos * .928 + sin * .072];
    for (let i = 0; i < p.length; i += 4) {
      let r = (p[i] - 128) * ct + 128 + br + warm, g = (p[i + 1] - 128) * ct + 128 + br, b = (p[i + 2] - 128) * ct + 128 + br - warm;
      if (f.hue) [r, g, b] = [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b];
      let l = .2126 * r + .7152 * g + .0722 * b;
      r = l + (r - l) * sat * (1 - gr); g = l + (g - l) * sat * (1 - gr); b = l + (b - l) * sat * (1 - gr);
      if (se) {
        const sr = .393 * r + .769 * g + .189 * b, sg = .349 * r + .686 * g + .168 * b, sb = .272 * r + .534 * g + .131 * b;
        r += (sr - r) * se; g += (sg - g) * se; b += (sb - b) * se;
      }
      if (inv) { r += (255 - 2 * r) * inv; g += (255 - 2 * g) * inv; b += (255 - 2 * b) * inv; }
      p[i] = r; p[i + 1] = g; p[i + 2] = b;
    }
    if (f.blur) boxBlur(p, out.width, out.height, Math.max(1, Math.round(f.blur * Math.max(out.width, out.height) / 1200)));
    c.putImageData(data, 0, 0);
  }
  layer.cache = out; layer.cacheKey = key; layer.cacheSrc = layer.src;
  return out;
}
// Two-pass box blur on premultiplied colour, so cut-out edges do not get dark fringes.
function boxBlur(p, w, h, r) {
  const a = new Float32Array(p.length), b = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 4) { const al = p[i + 3] / 255; a[i] = p[i] * al; a[i + 1] = p[i + 1] * al; a[i + 2] = p[i + 2] * al; a[i + 3] = p[i + 3]; }
  const pass = (s, d, lines, len, step, lineStep) => {
    for (let n = 0; n < lines; n++) for (let c = 0; c < 4; c++) {
      const start = n * lineStep + c, at = i => s[start + Math.min(len - 1, Math.max(0, i)) * step];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < len; i++) { d[start + i * step] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); }
    }
  };
  for (let k = 0; k < 2; k++) { pass(a, b, h, w, 4, w * 4); pass(b, a, w, h, w * 4, 4); }
  for (let i = 0; i < p.length; i += 4) { const al = a[i + 3] / 255 || 1; p[i] = a[i] / al; p[i + 1] = a[i + 1] / al; p[i + 2] = a[i + 2] / al; p[i + 3] = a[i + 3]; }
}

/* ---------- drawing ---------- */
const fontOf = l => `${l.italic ? 'italic ' : ''}${l.bold ? '700 ' : '400 '}${l.size}px "${l.font}"`;
function measure(l) {
  ctx.font = fontOf(l);
  const lines = l.text.split('\n');
  l.w = Math.max(20, ...lines.map(t => ctx.measureText(t).width)) + l.size * .3;
  l.h = lines.length * l.size * 1.2;
}
function shapePath(c, kind, w, h) {
  const x = -w / 2, y = -h / 2;
  const poly = pts => { pts.forEach(([px, py], i) => i ? c.lineTo(px, py) : c.moveTo(px, py)); c.closePath(); };
  c.beginPath();
  if (kind === 'rect') c.rect(x, y, w, h);
  else if (kind === 'round') c.roundRect(x, y, w, h, Math.min(w, h) * .2);
  else if (kind === 'ellipse') c.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (kind === 'triangle') poly([[0, y], [-x, -y], [x, -y]]);
  else if (kind === 'star') poly(Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? .22 : .5; return [Math.cos(a) * r * w, Math.sin(a) * r * h]; }));
  else if (kind === 'hexagon') poly(Array.from({ length: 6 }, (_, i) => { const a = i * Math.PI / 3; return [Math.cos(a) * w / 2, Math.sin(a) * h / 2]; }));
  else if (kind === 'arrow') poly([[x, -h * .18], [w * .1, -h * .18], [w * .1, y], [-x, 0], [w * .1, -y], [w * .1, h * .18], [x, h * .18]]);
  else if (kind === 'line') c.rect(x, -Math.max(2, h * .15), w, Math.max(4, h * .3));
  else if (kind === 'heart') {
    c.moveTo(0, h * .5);
    c.bezierCurveTo(-w * .75, h * .02, -w * .45, -h * .72, 0, -h * .22);
    c.bezierCurveTo(w * .45, -h * .72, w * .75, h * .02, 0, h * .5); c.closePath();
  } else if (kind === 'bubble') {
    c.roundRect(x, y, w, h * .78, Math.min(w, h) * .18);
    c.moveTo(-w * .25, y + h * .77); c.lineTo(-w * .32, -y); c.lineTo(-w * .02, y + h * .77); c.closePath();
  }
}
function drawLayer(c, l) {
  c.save();
  c.globalAlpha = l.opacity;
  c.translate(l.x, l.y); c.rotate(l.rot);
  if (l.type === 'image') c.drawImage(filtered(l), -l.w / 2, -l.h / 2, l.w, l.h);
  else if (l.type === 'shape') {
    shapePath(c, l.kind, l.w, l.h);
    c.fillStyle = l.color; c.fill();
    if (l.strokeWidth) { c.strokeStyle = l.stroke; c.lineWidth = l.strokeWidth; c.lineJoin = 'round'; c.stroke(); }
  } else {
    c.font = fontOf(l); c.textBaseline = 'middle'; c.textAlign = l.align;
    const tx = l.align === 'left' ? -l.w / 2 + l.size * .15 : l.align === 'right' ? l.w / 2 - l.size * .15 : 0;
    if (l.shadow) { c.shadowColor = '#0008'; c.shadowBlur = l.size * .15; c.shadowOffsetY = l.size * .06; }
    l.text.split('\n').forEach((line, i) => {
      const ty = -l.h / 2 + (i + .5) * l.size * 1.2;
      if (l.strokeWidth) { c.strokeStyle = l.stroke; c.lineWidth = l.strokeWidth * 2; c.lineJoin = 'round'; c.strokeText(line, tx, ty); }
      c.fillStyle = l.color; c.fillText(line, tx, ty);
    });
  }
  c.restore();
}
function paint(c, skipId) {
  c.clearRect(0, 0, doc.w, doc.h);
  const bg = doc.bg;
  if (bg) {
    if (bg.color) { c.fillStyle = bg.color; c.fillRect(0, 0, doc.w, doc.h); }
    else c.drawImage(bg.img, bg.x, bg.y, bg.w, bg.h);
  }
  doc.layers.forEach(l => { if (l.id !== skipId) drawLayer(c, l); });
}
const px = () => doc.w / (canvas.getBoundingClientRect().width || doc.w); // image pixels per screen pixel
let motionId = null, queued = false;
function render() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    $('#empty').hidden = !!doc.w; $('#wrap').hidden = !doc.w;
    if (!doc.w) return;
    fit();
    if (canvas.width !== doc.w || canvas.height !== doc.h) { canvas.width = doc.w; canvas.height = doc.h; }
    doc.layers.forEach(l => l.type === 'text' && measure(l));
    paint(ctx, motionId);
    const u = px(), l = current();
    if (crop) drawCrop(u);
    else if (l && motionId === null) {
      ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.rot);
      ctx.lineWidth = 2 * u; ctx.strokeStyle = '#e76f51'; ctx.setLineDash([6 * u, 4 * u]);
      ctx.strokeRect(-l.w / 2, -l.h / 2, l.w, l.h); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(0, -l.h / 2); ctx.lineTo(0, -l.h / 2 - 26 * u); ctx.stroke();
      ctx.fillStyle = '#fff';
      for (const [hx, hy] of [[l.w / 2, l.h / 2], [0, -l.h / 2 - 26 * u]]) { ctx.beginPath(); ctx.arc(hx, hy, 7 * u, 0, 7); ctx.fill(); ctx.stroke(); }
      ctx.restore();
    }
  });
}
function fit() {
  const stage = $('#stage'), k = Math.min((stage.clientWidth - 24) / doc.w, (stage.clientHeight - 24) / doc.h, 1);
  $('#wrap').style.width = doc.w * k + 'px'; $('#wrap').style.height = doc.h * k + 'px';
}

/* ---------- text motion (animate.style) ---------- */
let motionTimer;
function stopMotion() { clearTimeout(motionTimer); $('#motion').replaceChildren(); if (motionId !== null) { motionId = null; render(); } }
function playMotion(l) {
  stopMotion();
  if (l.motion === 'none') return;
  motionId = l.id; measure(l);
  const k = $('#wrap').clientWidth / doc.w;
  const text = el('div', { className: `anim animate__animated animate__${l.motion}`, textContent: l.text });
  Object.assign(text.style, { font: fontOf({ ...l, size: l.size * k }), lineHeight: 1.2, color: l.color, textAlign: l.align, padding: `0 ${l.size * .15 * k}px`,
    webkitTextStroke: l.strokeWidth ? `${l.strokeWidth * 2 * k}px ${l.stroke}` : '', paintOrder: 'stroke fill',
    textShadow: l.shadow ? `0 ${l.size * .06 * k}px ${l.size * .15 * k}px #0008` : 'none' });
  const holder = el('div', { className: 'holder' }, text);
  Object.assign(holder.style, { left: (l.x - l.w / 2) * k + 'px', top: (l.y - l.h / 2) * k + 'px', width: l.w * k + 'px', opacity: l.opacity, transform: `rotate(${l.rot}rad)` });
  $('#motion').append(holder);
  text.addEventListener('animationend', stopMotion);
  motionTimer = setTimeout(stopMotion, 4000);
  render();
}

/* ---------- pointer interaction ---------- */
const point = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * doc.w / r.width, y: (e.clientY - r.top) * doc.h / r.height }; };
const local = (p, l) => { const dx = p.x - l.x, dy = p.y - l.y, c = Math.cos(l.rot), s = Math.sin(l.rot); return { x: dx * c + dy * s, y: -dx * s + dy * c }; };
const near = (a, x, y) => Math.hypot(a.x - x, a.y - y) < 14 * px();
const inside = (p, l) => { const q = local(p, l); return Math.abs(q.x) <= l.w / 2 && Math.abs(q.y) <= l.h / 2; };
let drag = null;
canvas.addEventListener('pointerdown', e => {
  stopMotion();
  const p = point(e);
  canvas.setPointerCapture(e.pointerId);
  if (crop) {
    if (near(p, crop.x + crop.w, crop.y + crop.h)) drag = { mode: 'cropSize' };
    else if (p.x > crop.x && p.x < crop.x + crop.w && p.y > crop.y && p.y < crop.y + crop.h) drag = { mode: 'cropMove', dx: p.x - crop.x, dy: p.y - crop.y };
    return;
  }
  let l = current(), mode = null;
  if (l) {
    const q = local(p, l);
    if (near(q, l.w / 2, l.h / 2)) mode = 'size';
    else if (near(q, 0, -l.h / 2 - 26 * px())) mode = 'rotate';
  }
  if (!mode) {
    l = [...doc.layers].reverse().find(x => inside(p, x));
    selected = l ? l.id : null;
    mode = l && 'move';
    refresh();
  }
  if (mode) drag = { mode, id: l.id, before: clone(doc), moved: false, dx: p.x - l.x, dy: p.y - l.y, start: { ...l } };
});
canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  const p = point(e);
  if (drag.mode === 'cropMove') {
    crop.x = Math.round(Math.min(doc.w - crop.w, Math.max(0, p.x - drag.dx)));
    crop.y = Math.round(Math.min(doc.h - crop.h, Math.max(0, p.y - drag.dy)));
  } else if (drag.mode === 'cropSize') {
    let w = Math.min(doc.w - crop.x, Math.max(20, p.x - crop.x)), h = Math.min(doc.h - crop.y, Math.max(20, p.y - crop.y));
    if (ratio) { w = Math.min(w, (doc.h - crop.y) * ratio); h = w / ratio; }
    crop.w = Math.round(w); crop.h = Math.round(h);
  } else {
    const l = current(), s = drag.start;
    drag.moved = true;
    if (drag.mode === 'move') { l.x = p.x - drag.dx; l.y = p.y - drag.dy; }
    else if (drag.mode === 'rotate') l.rot = Math.atan2(p.y - l.y, p.x - l.x) + Math.PI / 2;
    else {
      const q = local(p, s);
      const k = Math.max(.05, Math.hypot(q.x, q.y) / Math.hypot(s.w / 2, s.h / 2));
      if (l.type === 'text') l.size = Math.max(8, Math.round(s.size * k));
      else if (l.type === 'image' || !e.shiftKey) { l.w = s.w * k; l.h = s.h * k; }
      else { l.w = Math.max(10, Math.abs(q.x) * 2); l.h = Math.max(10, Math.abs(q.y) * 2); } // Shift = stretch
    }
  }
  render();
});
const endDrag = () => {
  if (drag && drag.moved) { history.push(drag.before); future.length = 0; refresh(); }
  drag = null;
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

/* ---------- crop ---------- */
function startCrop() {
  if (!doc.w) return;
  let w = doc.w * .9, h = doc.h * .9;
  if (ratio) { if (w / h > ratio) w = h * ratio; else h = w / ratio; }
  crop = { x: Math.round((doc.w - w) / 2), y: Math.round((doc.h - h) / 2), w: Math.round(w), h: Math.round(h) };
  stopMotion(); render();
}
function drawCrop(u) {
  const { x, y, w, h } = crop;
  ctx.save();
  ctx.fillStyle = '#0009';
  ctx.beginPath(); ctx.rect(0, 0, doc.w, doc.h); ctx.rect(x, y, w, h); ctx.fill('evenodd');
  ctx.strokeStyle = '#e9c46a'; ctx.lineWidth = 2 * u; ctx.strokeRect(x, y, w, h);
  ctx.lineWidth = u; ctx.beginPath();
  for (let i = 1; i < 3; i++) { ctx.moveTo(x + w * i / 3, y); ctx.lineTo(x + w * i / 3, y + h); ctx.moveTo(x, y + h * i / 3); ctx.lineTo(x + w, y + h * i / 3); }
  ctx.stroke();
  ctx.fillStyle = '#e9c46a'; ctx.beginPath(); ctx.arc(x + w, y + h, 8 * u, 0, 7); ctx.fill();
  ctx.restore();
}
$('#applyCrop').onclick = () => {
  if (!crop) return status('Open an image first.', true);
  commit();
  doc.layers.forEach(l => { l.x -= crop.x; l.y -= crop.y; });
  if (doc.bg && doc.bg.img) { doc.bg.x -= crop.x; doc.bg.y -= crop.y; }
  doc.w = crop.w; doc.h = crop.h;
  status(`Cropped to ${doc.w} × ${doc.h}. Undo brings it back.`);
  showTab('background');
};
$('#cancelCrop').onclick = () => showTab('background');
for (const [name, r] of Object.entries({ Free: null, '1:1': 1, '4:5': 4 / 5, '4:3': 4 / 3, '16:9': 16 / 9, '9:16': 9 / 16 })) {
  const b = el('button', { className: 'btn' + (r === null ? ' active' : ''), textContent: name });
  b.onclick = () => { ratio = r; $('#ratios .active').classList.remove('active'); b.classList.add('active'); startCrop(); };
  $('#ratios').append(b);
}

/* ---------- background: colour ---------- */
const wheel = $('#wheel'), wctx = wheel.getContext('2d');
let hsv = { h: 173, s: .75, v: 1 };
function hsvToRgb(h, s, v) {
  const f = n => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); };
  return [f(5), f(3), f(1)];
}
function hexToHsv(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: max ? d / max : 0, v: max };
}
function drawWheel() {
  const size = wheel.width, R = size / 2, img = wctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = x - R, dy = y - R, d = Math.hypot(dx, dy);
    if (d > R) continue;
    const [r, g, b] = hsvToRgb((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, d / R, hsv.v);
    img.data.set([r, g, b, Math.min(255, (R - d) * 255)], (y * size + x) * 4);
  }
  wctx.putImageData(img, 0, 0);
  const a = hsv.h * Math.PI / 180, mx = R + Math.cos(a) * hsv.s * (R - 8), my = R + Math.sin(a) * hsv.s * (R - 8);
  wctx.lineWidth = 4; wctx.strokeStyle = hsv.v > .5 && hsv.s < .5 ? '#000' : '#fff';
  wctx.beginPath(); wctx.arc(mx, my, 9, 0, 7); wctx.stroke();
}
function setBgColor(color, record = true) {
  ensureDoc(); if (record) commit();
  doc.bg = { color }; $('#hex').value = color; render(); renderLayers();
}
function pickFromWheel(e, record) {
  const r = wheel.getBoundingClientRect(), dx = (e.clientX - r.left) / r.width * 2 - 1, dy = (e.clientY - r.top) / r.height * 2 - 1;
  hsv.h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360; hsv.s = Math.min(1, Math.hypot(dx, dy));
  drawWheel(); setBgColor('#' + hsvToRgb(hsv.h, hsv.s, hsv.v).map(n => n.toString(16).padStart(2, '0')).join(''), record);
}
wheel.addEventListener('pointerdown', e => { wheel.setPointerCapture(e.pointerId); pickFromWheel(e, true); });
wheel.addEventListener('pointermove', e => { if (wheel.hasPointerCapture(e.pointerId)) pickFromWheel(e, false); });
let valueDragging = false;
$('#value').oninput = e => {
  hsv.v = e.target.value / 100; drawWheel();
  setBgColor('#' + hsvToRgb(hsv.h, hsv.s, hsv.v).map(n => n.toString(16).padStart(2, '0')).join(''), !valueDragging);
  valueDragging = true;
};
$('#value').onchange = () => { valueDragging = false; };
function chooseHex(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return status('Enter a colour like #2a9d8f.', true);
  hsv = hexToHsv(hex); $('#value').value = hsv.v * 100; drawWheel(); setBgColor(hex.toLowerCase());
}
$('#applyColor').onclick = () => chooseHex($('#hex').value.trim());
$('#hex').onkeydown = e => { if (e.key === 'Enter') chooseHex(e.target.value.trim()); };
for (const color of PALETTE) {
  const b = el('button', { title: color }); b.style.background = color; b.onclick = () => chooseHex(color); $('#swatches').append(b);
}
$('#clearBg').onclick = () => { commit(); doc.bg = null; refresh(); };

/* ---------- APIs ---------- */
// All requests go to our own backend (/api), which holds the API keys.
async function callApi(url, options) {
  let res;
  try { res = await fetch(url, options); }
  catch { throw new Error('Could not reach the Clui server. Open the app from its web address, or run "npm run dev".'); }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const fallback = res.status === 413 ? 'The image is too large.' : res.status === 404 ? 'The Clui backend was not found.' : `The server returned error ${res.status}.`;
    throw Object.assign(new Error(data.error || fallback), { status: res.status });
  }
  return res;
}
function accessCode() {
  let code = '';
  try { code = sessionStorage.getItem('cluiCode') || ''; } catch {}
  if (!code) code = (prompt('Enter your Clui access code') || '').trim();
  try { sessionStorage.setItem('cluiCode', code); } catch {}
  return code;
}
const toBlob = (c, type, q) => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Could not export the image.')), type, q));
// The server accepts about 4.5 MB, so compress (and if needed shrink) the photo first.
async function uploadBlob(source) {
  let blob = await toBlob(source, 'image/webp', .92);
  for (let k = 1; blob.type !== 'image/webp' || blob.size > 4e6; k *= .85) {
    const c = el('canvas', { width: Math.round(source.width * k), height: Math.round(source.height * k) }), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(source, 0, 0, c.width, c.height);
    blob = await toBlob(c, 'image/jpeg', .9);
    if (blob.size <= 4e6) break;
  }
  return blob;
}
$('#removeBg').onclick = async () => {
  const layer = photo();
  if (!layer) return status('Open an image first.', true);
  const code = accessCode();
  if (!code) return status('An access code is needed to remove backgrounds.', true);
  $('#busy').hidden = false; $('#removeBg').disabled = true; status('Sending the photo to Poof.bg…');
  try {
    const blob = await uploadBlob(layer.original);
    const form = new FormData();
    form.append('image_file', blob, 'photo.' + blob.type.split('/')[1]);
    const res = await callApi('/api/remove-bg', { method: 'POST', headers: { 'x-clui-code': encodeURIComponent(code) }, body: form });
    const cut = await toCanvas(await res.blob());
    const target = doc.layers.find(l => l.id === layer.id);
    if (!target || target.original !== layer.original) return status('The photo changed while processing, so the result was discarded.', true);
    commit(); target.src = cut; selected = target.id;
    status('Background removed. Now pick a colour or a Pexels photo.');
    refresh();
  } catch (e) {
    if (e.status === 401) try { sessionStorage.removeItem('cluiCode'); } catch {}
    status(e.message, true);
  }
  finally { $('#busy').hidden = true; $('#removeBg').disabled = false; }
};
$('#restoreBg').onclick = () => { const l = photo(); if (!l) return; commit(); l.src = l.original; refresh(); };

let page = 1, query = '', searchNo = 0;
async function search(more) {
  const no = ++searchNo;
  page = more ? page + 1 : 1;
  const gallery = $('#gallery');
  if (!more) gallery.replaceChildren(el('p', { className: 'hint', textContent: 'Loading photos…' }));
  try {
    const res = await callApi(`/api/pexels?query=${encodeURIComponent(query)}&page=${page}`);
    const data = await res.json();
    if (no !== searchNo) return;
    if (!more) gallery.replaceChildren();
    for (const ph of data.photos) {
      const b = el('button', { title: `${ph.alt || 'Photo'}, by ${ph.photographer}` }, el('img', { src: ph.src.tiny, alt: ph.alt || 'Pexels photo', loading: 'lazy' }));
      b.onclick = () => useBackground(ph);
      gallery.append(b);
    }
    if (!gallery.children.length) gallery.append(el('p', { className: 'hint', textContent: 'No photos found. Try another word.' }));
    $('#more').hidden = !data.next_page;
  } catch (e) {
    if (no !== searchNo) return;
    if (!more) gallery.replaceChildren(el('p', { className: 'hint', textContent: e.message }));
    else status(e.message, true);
  }
}
let bgNo = 0;
async function useBackground(ph) {
  const no = ++bgNo;
  status('Loading background…');
  try {
    const img = await loadImage(ph.src.large2x);
    if (no !== bgNo) return;
    commit();
    if (!doc.w) { const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height)); doc.w = Math.round(img.width * k); doc.h = Math.round(img.height * k); }
    const k = Math.max(doc.w / img.width, doc.h / img.height);
    doc.bg = { img, w: img.width * k, h: img.height * k, x: (doc.w - img.width * k) / 2, y: (doc.h - img.height * k) / 2, by: ph.photographer };
    const p = photo();
    status(`Background by ${ph.photographer} on Pexels.` + (p && p.src === p.original ? ' Remove the photo background to see it.' : ''));
    refresh();
  } catch (e) { status(e.message, true); }
}
$('#searchForm').onsubmit = e => { e.preventDefault(); query = $('#query').value.trim(); search(false); };
$('#more').onclick = () => search(true);

/* ---------- filters UI ---------- */
let filterDrag = false;
for (const [name, [min, max]] of Object.entries(FILTER_RANGES)) {
  const input = el('input', { type: 'range', min, max, value: 0, id: 'f-' + name });
  input.oninput = () => {
    const l = photo(); if (!l) return status('Open an image first.', true);
    if (!filterDrag) { commit(); filterDrag = true; }
    l.filters[name] = +input.value; input.nextElementSibling.value = input.value; render();
  };
  input.onchange = () => { filterDrag = false; };
  $('#sliders').append(el('label', { className: 'slider' }, name[0].toUpperCase() + name.slice(1), input, el('output', { value: 0 })));
}
function setFilters(values) {
  const l = photo(); if (!l) return status('Open an image first.', true);
  commit(); l.filters = { ...DEFAULT_FILTERS, ...values }; refresh();
}
for (const [name, values] of Object.entries(PRESETS)) $('#presets').append(el('button', { className: 'btn', textContent: name, onclick: () => setFilters(values) }));
$('#resetFilters').onclick = () => setFilters({});

/* ---------- text & shapes ---------- */
function addLayer(props) {
  ensureDoc(); commit();
  const l = { id: nextId++, x: doc.w / 2, y: doc.h / 2, rot: 0, opacity: 1, ...props };
  doc.layers.push(l); selected = l.id; refresh();
  return l;
}
$('#addText').onclick = () => {
  ensureDoc();
  addLayer({ type: 'text', text: 'Your text', font: 'Montserrat', size: Math.round(Math.max(doc.w, doc.h) / 14), color: '#ffffff', stroke: '#264653', strokeWidth: 0, bold: true, italic: false, shadow: true, align: 'center', motion: 'none', w: 10, h: 10 });
};
for (const [kind, name] of Object.entries(SHAPES)) {
  $('#shapeButtons').append(el('button', { className: 'btn', textContent: name, onclick: () => {
    ensureDoc();
    const s = Math.round(Math.min(doc.w, doc.h) / 4);
    addLayer({ type: 'shape', kind, w: kind === 'line' || kind === 'arrow' ? s * 1.6 : s, h: kind === 'line' ? s / 5 : s, color: '#e76f51', stroke: '#264653', strokeWidth: 0 });
  } }));
}

/* ---------- properties & layers ---------- */
function field(label, type, key, attrs = {}) {
  const l = current();
  let input;
  if (type === 'select') {
    input = el('select', {}, ...attrs.options.map(o => el('option', { value: o, textContent: o })));
    input.value = l[key];
  } else {
    input = el(type === 'textarea' ? 'textarea' : 'input', type === 'textarea' ? { rows: 2 } : { type, ...attrs });
    input.value = l[key];
  }
  let editing = false;
  input.oninput = () => {
    stopMotion();
    if (!editing) { commit(); editing = true; }
    const t = current();
    t[key] = type === 'range' ? +input.value : input.value;
    render();
    if (key === 'text') renderLayers();
    if (key === 'font') document.fonts.load(fontOf(t)).then(render);
  };
  input.onchange = () => { editing = false; if (key === 'motion') playMotion(current()); };
  return el('label', { className: 'field' }, label, input);
}
function toggle(label, key, value) {
  const l = current(), on = value === undefined ? l[key] : l[key] === value;
  return el('button', { className: 'btn' + (on ? ' active' : ''), textContent: label, onclick: () => { commit(); current()[key] = value === undefined ? !current()[key] : value; refresh(); } });
}
function renderProps() {
  const box = $('#props'), l = current();
  box.replaceChildren(el('h2', { textContent: l ? `Edit ${l.type === 'image' ? 'photo' : l.type}` : 'Properties' }));
  if (!l) return box.append(el('p', { className: 'hint', textContent: 'Click something on the image to edit it. Drag to move, use the corner dot to resize and the top dot to rotate.' }));
  const big = Math.round(Math.max(doc.w, doc.h) / 2);
  if (l.type === 'text') {
    box.append(field('Text', 'textarea', 'text'), field('Font', 'select', 'font', { options: FONTS }),
      field('Size', 'range', 'size', { min: 8, max: big }), field('Colour', 'color', 'color'),
      el('div', { className: 'row' }, toggle('Bold', 'bold'), toggle('Italic', 'italic'), toggle('Shadow', 'shadow')),
      el('div', { className: 'row' }, toggle('Left', 'align', 'left'), toggle('Center', 'align', 'center'), toggle('Right', 'align', 'right')),
      field('Outline', 'range', 'strokeWidth', { min: 0, max: 20 }), field('Outline col.', 'color', 'stroke'),
      field('Motion', 'select', 'motion', { options: MOTIONS }),
      el('div', { className: 'row' }, el('button', { className: 'btn primary', textContent: 'Play motion', onclick: () => playMotion(current()) })));
  } else if (l.type === 'shape') {
    box.append(field('Fill', 'color', 'color'), field('Border', 'range', 'strokeWidth', { min: 0, max: 60 }), field('Border col.', 'color', 'stroke'),
      field('Width', 'range', 'w', { min: 10, max: big * 2 }), field('Height', 'range', 'h', { min: 4, max: big * 2 }));
  }
  box.append(field('Opacity', 'range', 'opacity', { min: 0, max: 1, step: .01 }),
    el('div', { className: 'row' },
      el('button', { className: 'btn', textContent: 'Duplicate', onclick: duplicate }),
      el('button', { className: 'btn', textContent: 'Bring forward', onclick: () => reorder(1) }),
      el('button', { className: 'btn', textContent: 'Send back', onclick: () => reorder(-1) }),
      el('button', { className: 'btn accent', textContent: 'Delete', onclick: remove })));
}
function duplicate() { const l = current(); if (l) addLayer({ ...l, filters: l.filters && { ...l.filters }, id: nextId++, x: l.x + 30, y: l.y + 30 }); }
function reorder(d) {
  const i = doc.layers.findIndex(l => l.id === selected), j = i + d;
  if (i < 0 || j < 0 || j >= doc.layers.length) return;
  commit(); [doc.layers[i], doc.layers[j]] = [doc.layers[j], doc.layers[i]]; refresh();
}
function remove() { if (!current()) return; commit(); doc.layers = doc.layers.filter(l => l.id !== selected); selected = null; refresh(); }
function renderLayers() {
  const items = [...doc.layers].reverse().map(l => el('li', {
    className: l.id === selected ? 'active' : '', tabIndex: 0,
    textContent: l.type === 'image' ? 'Photo' : l.type === 'text' ? `Text: ${l.text}` : SHAPES[l.kind],
    onclick: () => { selected = l.id; refresh(); },
    onkeydown: e => { if (e.key === 'Enter') { selected = l.id; refresh(); } }
  }));
  if (doc.bg) items.push(el('li', { textContent: doc.bg.color ? `Background ${doc.bg.color}` : `Background by ${doc.bg.by}` }));
  $('#layers').replaceChildren(...(items.length ? items : [el('li', { textContent: 'Nothing here yet' })]));
}
function refresh() {
  stopMotion(); renderProps(); renderLayers();
  const p = photo();
  for (const name of Object.keys(DEFAULT_FILTERS)) {
    const input = $('#f-' + name), v = p ? p.filters[name] : 0;
    input.value = v; input.nextElementSibling.value = v;
  }
  $('#restoreBg').hidden = !(p && p.src !== p.original);
  render();
}

/* ---------- global controls ---------- */
function showTab(name) {
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + name));
  const panel = $('#tab-' + name);
  panel.classList.add('animate__animated', 'animate__fadeIn', 'animate__faster');
  crop = null;
  if (name === 'crop') startCrop();
  refresh();
}
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
$('#undo').onclick = () => travel(history, future);
$('#redo').onclick = () => travel(future, history);
$('#file').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
$('#download').onclick = async () => {
  if (!doc.w) return status('There is nothing to download yet.', true);
  const type = $('#format').value;
  const out = el('canvas', { width: doc.w, height: doc.h }), c = out.getContext('2d');
  await document.fonts.ready;
  paint(c);
  if (type === 'image/jpeg') { c.globalCompositeOperation = 'destination-over'; c.fillStyle = '#fff'; c.fillRect(0, 0, doc.w, doc.h); }
  try {
    const blob = await toBlob(out, type, .93);
    const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[blob.type];
    const a = el('a', { href: URL.createObjectURL(blob), download: `clui-image.${ext}` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    status(`Downloaded ${a.download} (${doc.w} × ${doc.h}).`);
  } catch (e) { status(e.message, true); }
};
addEventListener('keydown', e => {
  if (e.target.matches('input, textarea, select')) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.preventDefault(); (k === 'y' || e.shiftKey) ? travel(future, history) : travel(history, future); return; }
  const l = current(); if (!l || crop) return;
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); remove(); }
  else if (k.startsWith('arrow')) {
    e.preventDefault(); if (!e.repeat) commit();
    const step = e.shiftKey ? 10 : 1;
    l.x += k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0;
    l.y += k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0;
    stopMotion(); render();
  }
});
addEventListener('paste', e => { const f = [...e.clipboardData.files].find(f => f.type.startsWith('image/')); if (f) openFile(f); });
const stage = $('#stage');
stage.ondragover = e => { e.preventDefault(); stage.classList.add('drag'); };
stage.ondragleave = () => stage.classList.remove('drag');
stage.ondrop = e => { e.preventDefault(); stage.classList.remove('drag'); openFile(e.dataTransfer.files[0]); };
new ResizeObserver(() => { stopMotion(); render(); }).observe(stage);
document.fonts.addEventListener('loadingdone', render);

drawWheel(); refresh(); search(false);
