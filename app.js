const $ = (sel) => document.querySelector(sel);

const state = {
  mode: 'daily', // daily|custom
  spread: 3,
  intent: '',
  seed: '',
  draw: null,
};

// A tiny, deterministic PRNG so we can do shareable/daily draws.
function xmur3(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function () {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

function mulberry32(a) {
  return function () {
    let t = (a += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function todayKeyLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function uid() {
  return Math.random().toString(16).slice(2) + Date.now().toString(16);
}

function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

const DECK = [
  {
    id: 'hammock-hermit',
    title: 'The Hammock Hermit',
    vibe: 'Solitude without sulking. Rest without hiding.',
    tags: ['boundaries', 'quiet', 'recharge'],
    meaning: 'Choose one small boundary that protects your energy. You do not owe everyone a full version of you.'
  },
  {
    id: 'leaf-lantern',
    title: 'Leaf Lantern',
    vibe: 'A soft light for a confusing path.',
    tags: ['clarity', 'next step', 'gentle'],
    meaning: 'Don’t ask for the whole map. Ask for the next step. Then take it, slowly, on purpose.'
  },
  {
    id: 'moss-mirror',
    title: 'Moss Mirror',
    vibe: 'Truth, but make it kind.',
    tags: ['honesty', 'reflection', 'repair'],
    meaning: 'Say the true sentence in the smallest possible voice. If it still feels sharp, cushion it with care—not avoidance.'
  },
  {
    id: 'branch-balance',
    title: 'Branch Balance',
    vibe: 'Stability is a practice, not a trait.',
    tags: ['patience', 'steadiness', 'habits'],
    meaning: 'Do the tiny stabilizing thing you keep skipping: water, food, sunlight, one message, one dish.'
  },
  {
    id: 'rainy-snooze',
    title: 'Rainy Snooze',
    vibe: 'A pause that changes the weather inside you.',
    tags: ['rest', 'reset', 'sleep'],
    meaning: 'If you can’t solve it today, don’t. Reduce inputs. Lower lights. Give your nervous system a vote.'
  },
  {
    id: 'banana-offering',
    title: 'Banana Offering',
    vibe: 'A simple yes to yourself.',
    tags: ['needs', 'self-care', 'permission'],
    meaning: 'Name a need. Meet it in a boring, practical way. The magic is in the follow-through.'
  },
  {
    id: 'slow-summons',
    title: 'Slow Summons',
    vibe: 'Call it in, then wait like you mean it.',
    tags: ['manifest', 'time', 'trust'],
    meaning: 'Stop refreshing. Stop checking. Do one supportive action and then let time do its job.'
  },
  {
    id: 'ferns-of-friendship',
    title: 'Ferns of Friendship',
    vibe: 'Tend what’s real.',
    tags: ['friends', 'love', 'care'],
    meaning: 'Send a small, specific kindness. Not a performance. A real touch. Water the fern, not the whole jungle.'
  },
  {
    id: 'shell-of-safety',
    title: 'Shell of Safety',
    vibe: 'Protection with breathable air-holes.',
    tags: ['safety', 'anxiety', 'grounding'],
    meaning: 'Make safety tangible: a plan, a list, a checked lock, a friend texted. Calm loves evidence.'
  },
  {
    id: 'the-green-no',
    title: 'The Green No',
    vibe: 'Refusal as compost.',
    tags: ['no', 'priorities', 'focus'],
    meaning: 'Say no to one thing so the right thing can grow. Your calendar is a garden—weed it.'
  },
  {
    id: 'moonlit-molt',
    title: 'Moonlit Molt',
    vibe: 'Shedding the old version, quietly.',
    tags: ['change', 'identity', 'release'],
    meaning: 'Stop arguing with the fact you’ve changed. Let the old skin go without making it a courtroom drama.'
  },
  {
    id: 'clockless-clearing',
    title: 'Clockless Clearing',
    vibe: 'Time, but slower than your guilt.',
    tags: ['overwhelm', 'declutter', 'one-thing'],
    meaning: 'Pick one surface. Clear it. Not your whole life. This is how the clearing begins.'
  },
  {
    id: 'river-of-maybe',
    title: 'River of Maybe',
    vibe: 'Uncertainty that still moves.',
    tags: ['decision', 'uncertainty', 'options'],
    meaning: 'List two acceptable outcomes and walk toward either. You do not need the perfect choice to start.'
  },
  {
    id: 'the-soft-start',
    title: 'The Soft Start',
    vibe: 'Begin smaller than your ego prefers.',
    tags: ['start', 'motivation', 'focus'],
    meaning: 'Start with two minutes. Start with the tiniest version. Momentum is a shy animal—approach gently.'
  },
  {
    id: 'sun-warmed-stretch',
    title: 'Sun-Warmed Stretch',
    vibe: 'Your body is on your team.',
    tags: ['body', 'movement', 'relief'],
    meaning: 'Move like you’re thanking yourself. A stretch, a walk, a shake-out. Let your body vote first.'
  },
];

const POSITIONS = {
  1: ['single leaf'],
  3: ['past', 'present', 'path'],
};

function pickUnique(rng, n, fromArray) {
  const arr = fromArray.slice();
  const picked = [];
  for (let i = 0; i < n; i++) {
    const idx = Math.floor(rng() * arr.length);
    picked.push(arr.splice(idx, 1)[0]);
  }
  return picked;
}

function currentSeed() {
  if (state.mode === 'daily') {
    return `daily:${todayKeyLocal()}:sloth-tarot-grove:v1`;
  }
  // custom: include intent for “it feels personal” but still deterministic per seed
  const base = state.seed || `custom:${uid()}`;
  const intent = ($('#intent').value || '').trim();
  return `${base}:intent:${intent}`;
}

function computeReading() {
  const spread = Number($('#spread').value);
  state.spread = spread;
  state.intent = ($('#intent').value || '').trim();

  if (state.mode === 'custom' && !state.seed) state.seed = `custom:${uid()}`;
  const seedStr = currentSeed();
  const seedFn = xmur3(seedStr);
  const rng = mulberry32(seedFn());
  const cards = pickUnique(rng, spread, DECK);

  const positions = POSITIONS[spread];
  const dateKey = todayKeyLocal();
  const stamp = new Date().toISOString();

  const reading = {
    id: uid(),
    mode: state.mode,
    dateKey,
    stamp,
    spread,
    seedStr,
    intent: state.intent,
    cards: cards.map((c, i) => ({ id: c.id, position: positions[i] })),
  };

  state.draw = reading;
  state.seed = seedStr;
  return reading;
}

function deckById(id){ return DECK.find(c=>c.id===id); }

function renderReading(reading) {
  $('#resultPanel').hidden = false;
  const metaBits = [];
  metaBits.push(reading.mode === 'daily' ? `Daily • ${reading.dateKey}` : 'Custom');
  if (reading.intent) metaBits.push(`Intent: “${reading.intent}”`);
  $('#resultMeta').textContent = metaBits.join(' • ');

  const cardsEl = $('#cards');
  cardsEl.innerHTML = '';
  reading.cards.forEach((c) => {
    const data = deckById(c.id);
    const el = document.createElement('div');
    el.className = 'card';
    el.innerHTML = `
      <div class="kicker">${escapeHtml(c.position)}</div>
      <div class="title">${escapeHtml(data.title)}</div>
      <p class="flavor">${escapeHtml(data.vibe)}</p>
      <div class="tags">${data.tags.map(t=>`<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>
    `;
    cardsEl.appendChild(el);
  });

  $('#interpretationText').textContent = buildInterpretation(reading);

  $('#saveBtn').disabled = false;
  $('#exportBtn').disabled = false;
  $('#copyLinkBtn').disabled = false;

  $('#seedNote').textContent = reading.mode === 'daily'
    ? `Daily seed: ${reading.seedStr}`
    : `Custom seed: ${reading.seedStr}`;
}

function buildInterpretation(reading) {
  const picked = reading.cards.map(c => deckById(c.id));
  // Make a small blended summary.
  const lines = [];
  if (reading.spread === 1) {
    lines.push(picked[0].meaning);
  } else {
    const [a,b,c] = picked;
    lines.push(`Past: ${a.meaning}`);
    lines.push(`Present: ${b.meaning}`);
    lines.push(`Path: ${c.meaning}`);
    lines.push('');
    lines.push('Synthesis: Keep it small. Protect energy. Take the next step. Let time be slow on purpose.');
  }
  return lines.join('\n');
}

function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, (c)=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

// Saved readings
const LS_KEY = 'slothTarotGrove.saved.v1';

function loadSaved(){
  try{
    const raw = localStorage.getItem(LS_KEY);
    if(!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  }catch{ return []; }
}

function saveSaved(arr){
  localStorage.setItem(LS_KEY, JSON.stringify(arr.slice(0, 50)));
}

function renderSaved(){
  const list = $('#savedList');
  const saved = loadSaved();
  list.innerHTML = '';
  if(saved.length === 0){
    const empty = document.createElement('div');
    empty.className = 'tiny';
    empty.textContent = 'No saved readings yet. (Your future self is delighted by this emptiness.)';
    list.appendChild(empty);
    return;
  }
  saved.forEach(item => {
    const el = document.createElement('div');
    el.className = 'saved-item';
    const titles = item.cards.map(c=>deckById(c.id).title).join(' · ');
    const meta = `${item.mode === 'daily' ? 'Daily' : 'Custom'} • ${item.dateKey} • ${item.spread}-card`;
    const note = item.note || '';
    el.innerHTML = `
      <div style="flex:1">
        <b>${escapeHtml(titles)}</b>
        <div class="meta">${escapeHtml(meta)}${item.intent ? ` • Intent: “${escapeHtml(item.intent)}”` : ''}</div>
        <label class="tiny" style="display:block; margin-top:8px">Journal note (local only)</label>
        <textarea class="journal-note" data-id="${item.id}" rows="3" placeholder="What did this reading feel like? Any follow-up for future-you?">${escapeHtml(note)}</textarea>
        <div class="mini-actions">
          <button class="btn ghost" data-act="open" data-id="${item.id}">Open</button>
          <button class="btn ghost" data-act="link" data-id="${item.id}">Copy link</button>
          <button class="btn ghost" data-act="png" data-id="${item.id}">Export PNG</button>
          <button class="btn danger ghost" data-act="delete" data-id="${item.id}">Delete</button>
        </div>
      </div>
    `;
    list.appendChild(el);
  });
}

function findSavedById(id){ return loadSaved().find(x=>x.id===id); }

function toShareUrl(reading){
  const payload = {
    v: 1,
    mode: reading.mode,
    spread: reading.spread,
    dateKey: reading.dateKey,
    intent: reading.intent,
    cards: reading.cards,
  };
  const json = JSON.stringify(payload);
  const b64 = btoa(unescape(encodeURIComponent(json)))
    .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const url = new URL(location.href);
  url.searchParams.set('r', b64);
  return url.toString();
}

function parseShareUrl(){
  const r = new URL(location.href).searchParams.get('r');
  if(!r) return null;
  try{
    const b64 = r.replace(/-/g,'+').replace(/_/g,'/');
    const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
    const json = decodeURIComponent(escape(atob(b64 + pad)));
    const payload = JSON.parse(json);
    if(!payload || payload.v !== 1) return null;
    if(![1,3].includes(payload.spread)) return null;
    if(!Array.isArray(payload.cards) || payload.cards.length !== payload.spread) return null;
    // validate card ids
    for(const c of payload.cards){
      if(!deckById(c.id)) return null;
    }
    const reading = {
      id: uid(),
      mode: payload.mode === 'daily' ? 'daily' : 'custom',
      dateKey: payload.dateKey || todayKeyLocal(),
      stamp: new Date().toISOString(),
      spread: payload.spread,
      seedStr: 'shared-link',
      intent: payload.intent || '',
      cards: payload.cards,
    };
    return reading;
  }catch{
    return null;
  }
}

async function copyText(text){
  await navigator.clipboard.writeText(text);
}

function drawExportCard(reading){
  const canvas = $('#exportCanvas');
  const ctx = canvas.getContext('2d');

  // background
  const grad = ctx.createLinearGradient(0,0,0,canvas.height);
  grad.addColorStop(0, '#0f1713');
  grad.addColorStop(1, '#17261f');
  ctx.fillStyle = grad;
  ctx.fillRect(0,0,canvas.width,canvas.height);

  // glow blobs
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = '#58c27d';
  circle(ctx, 200, 120, 170);
  ctx.fillStyle = '#2e8f57';
  circle(ctx, 980, 160, 210);
  ctx.fillStyle = '#ffffff';
  circle(ctx, 640, 520, 260);
  ctx.globalAlpha = 1;

  // title
  ctx.fillStyle = '#e7f2ea';
  ctx.font = '800 42px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto';
  ctx.fillText('Sloth Tarot Grove', 54, 78);

  ctx.fillStyle = 'rgba(231,242,234,.75)';
  ctx.font = '600 22px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto';
  const meta = reading.mode === 'daily' ? `Daily • ${reading.dateKey}` : 'Custom draw';
  ctx.fillText(meta, 54, 112);

  if(reading.intent){
    ctx.fillStyle = 'rgba(184,200,189,.95)';
    ctx.font = '600 20px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto';
    wrapText(ctx, `Intent: “${reading.intent}”`, 54, 145, 760, 26);
  }

  // cards
  const cards = reading.cards.map(c=>deckById(c.id));
  const positions = POSITIONS[reading.spread];
  const cardW = 340;
  const cardH = 320;
  const gap = 22;
  const startX = 54;
  const y = 220;

  for(let i=0;i<cards.length;i++){
    const x = startX + i*(cardW+gap);
    roundedRect(ctx, x, y, cardW, cardH, 24);
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.10)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = 'rgba(184,200,189,.95)';
    ctx.font = '700 16px ui-sans-serif, system-ui';
    ctx.fillText(positions[i].toUpperCase(), x+22, y+36);

    ctx.fillStyle = '#e7f2ea';
    ctx.font = '900 28px ui-sans-serif, system-ui';
    wrapText(ctx, cards[i].title, x+22, y+78, cardW-44, 32);

    ctx.fillStyle = 'rgba(231,242,234,.78)';
    ctx.font = '650 18px ui-sans-serif, system-ui';
    wrapText(ctx, cards[i].vibe, x+22, y+154, cardW-44, 24);

    ctx.fillStyle = 'rgba(88,194,125,.20)';
    roundedRect(ctx, x+22, y+cardH-64, cardW-44, 42, 999);
    ctx.fill();
    ctx.fillStyle = 'rgba(231,242,234,.92)';
    ctx.font = '800 18px ui-sans-serif, system-ui';
    ctx.fillText('🦥', x+36, y+cardH-36);
    ctx.font = '750 16px ui-sans-serif, system-ui';
    ctx.fillText(cards[i].tags.slice(0,2).join(' • '), x+72, y+cardH-36);
  }

  // footer
  ctx.fillStyle = 'rgba(184,200,189,.9)';
  ctx.font = '650 18px ui-sans-serif, system-ui';
  ctx.fillText('Offline-first • No accounts • GitHub Pages', 54, 610);
}

function circle(ctx, x, y, r){
  ctx.beginPath();
  ctx.arc(x,y,r,0,Math.PI*2);
  ctx.closePath();
  ctx.fill();
}

function roundedRect(ctx, x,y,w,h,r){
  const rr = clamp(r, 0, Math.min(w,h)/2);
  ctx.beginPath();
  ctx.moveTo(x+rr,y);
  ctx.arcTo(x+w,y,x+w,y+h,rr);
  ctx.arcTo(x+w,y+h,x,y+h,rr);
  ctx.arcTo(x,y+h,x,y,rr);
  ctx.arcTo(x,y,x+w,y,rr);
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight){
  const words = String(text).split(/\s+/);
  let line = '';
  let yy = y;
  for(const w of words){
    const test = line ? line + ' ' + w : w;
    const m = ctx.measureText(test);
    if(m.width > maxWidth && line){
      ctx.fillText(line, x, yy);
      line = w;
      yy += lineHeight;
    } else {
      line = test;
    }
  }
  if(line) ctx.fillText(line, x, yy);
  return yy;
}

async function exportPng(reading){
  drawExportCard(reading);
  const canvas = $('#exportCanvas');
  const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = `sloth-tarot-${reading.dateKey}-${reading.spread}card.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 1000);
}

function setMode(mode){
  state.mode = mode;
  $('#modeDaily').setAttribute('aria-selected', mode === 'daily');
  $('#modeCustom').setAttribute('aria-selected', mode === 'custom');
  if(mode === 'daily'){
    state.seed = '';
    $('#intent').placeholder = 'Optional. (Daily draw is the same for everyone.)';
  } else {
    $('#intent').placeholder = 'Optional. Make it personal; only saved locally.';
  }
  $('#seedNote').textContent = mode === 'daily'
    ? `Daily draw uses today’s local date: ${todayKeyLocal()}`
    : 'Custom draw generates a fresh seed each time.';
}

function resetAll(){
  state.seed = '';
  state.draw = null;
  $('#resultPanel').hidden = true;
  $('#saveBtn').disabled = true;
  $('#exportBtn').disabled = true;
  $('#copyLinkBtn').disabled = true;
  $('#intent').value = '';
  setMode('daily');
  history.replaceState(null,'', location.pathname);
}

// Install prompt
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e)=>{
  e.preventDefault();
  deferredPrompt = e;
  $('#installBtn').hidden = false;
});
$('#installBtn').addEventListener('click', async ()=>{
  if(!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  $('#installBtn').hidden = true;
});

// Events
$('#helpBtn').addEventListener('click', ()=> $('#helpDialog').showModal());
$('#modeDaily').addEventListener('click', ()=> setMode('daily'));
$('#modeCustom').addEventListener('click', ()=> setMode('custom'));
$('#drawBtn').addEventListener('click', ()=>{
  const reading = computeReading();
  renderReading(reading);
});
$('#saveBtn').addEventListener('click', ()=>{
  if(!state.draw) return;
  const saved = loadSaved();
  // Ensure new fields exist so we can evolve storage without breaking old saves.
  const toSave = { ...state.draw, note: state.draw.note || '' };
  saved.unshift(toSave);
  saveSaved(saved);
  renderSaved();
});
$('#exportBtn').addEventListener('click', ()=> state.draw && exportPng(state.draw));
$('#copyLinkBtn').addEventListener('click', async ()=>{
  if(!state.draw) return;
  const url = toShareUrl(state.draw);
  await copyText(url);
  $('#copyLinkBtn').textContent = 'Copied!';
  setTimeout(()=>$('#copyLinkBtn').textContent='Copy share link', 1200);
});
$('#resetBtn').addEventListener('click', resetAll);
function exportJournalHtml(saved){
  const rows = saved.map(item=>{
    const titles = item.cards.map(c=>deckById(c.id).title).join(' · ');
    const meta = `${item.mode === 'daily' ? 'Daily' : 'Custom'} • ${item.dateKey} • ${item.spread}-card`;
    const note = item.note || '';
    const intent = item.intent || '';
    return `
      <article class="entry">
        <h2>${escapeHtml(titles)}</h2>
        <div class="meta">${escapeHtml(meta)}${intent ? ` • Intent: “${escapeHtml(intent)}”` : ''}</div>
        ${note ? `<div class="note">${escapeHtml(note).replace(/\n/g,'<br>')}</div>` : `<div class="note empty">(No note)</div>`}
      </article>
    `;
  }).join('\n');

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Sloth Tarot Grove — Reading Journal</title>
<style>
  :root{ color-scheme: light; }
  body{ font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto; margin: 24px; }
  h1{ margin: 0 0 12px; font-size: 22px; }
  .sub{ color: #555; margin-bottom: 18px; }
  .entry{ border: 1px solid #ddd; border-radius: 12px; padding: 14px 14px 12px; margin: 0 0 12px; break-inside: avoid; }
  .entry h2{ margin: 0 0 6px; font-size: 16px; }
  .meta{ color: #666; font-size: 12px; margin-bottom: 10px; }
  .note{ white-space: normal; font-size: 14px; line-height: 1.35; }
  .note.empty{ color: #999; font-style: italic; }
  @media print{ body{ margin: 0.5in; } }
</style>
</head>
<body>
  <h1>Sloth Tarot Grove — Reading Journal</h1>
  <div class="sub">Saved readings on this device • Generated ${escapeHtml(new Date().toLocaleString())}</div>
  ${rows || '<div class="sub">No saved readings yet.</div>'}
  <script>setTimeout(()=>window.print(), 250);</script>
</body>
</html>`;
}

function printJournal(){
  const saved = loadSaved();
  const html = exportJournalHtml(saved);
  const w = window.open('', '_blank');
  if(!w) return alert('Pop-up blocked. Allow pop-ups to print/export your journal.');
  w.document.open();
  w.document.write(html);
  w.document.close();
}

$('#printJournalBtn').addEventListener('click', printJournal);

$('#clearSavedBtn').addEventListener('click', ()=>{
  if(!confirm('Clear all saved readings on this device?')) return;
  localStorage.removeItem(LS_KEY);
  renderSaved();
});

$('#savedList').addEventListener('input', (e)=>{
  const ta = e.target.closest('textarea.journal-note[data-id]');
  if(!ta) return;
  const id = ta.getAttribute('data-id');
  const saved = loadSaved();
  const idx = saved.findIndex(x=>x.id === id);
  if(idx < 0) return;
  saved[idx] = { ...saved[idx], note: ta.value };
  saveSaved(saved);
});

$('#savedList').addEventListener('click', async (e)=>{
  const btn = e.target.closest('button[data-act]');
  if(!btn) return;
  const act = btn.getAttribute('data-act');
  const id = btn.getAttribute('data-id');
  const item = findSavedById(id);
  if(!item) return;

  if(act === 'open'){
    state.draw = item;
    renderReading(item);
    window.scrollTo({ top: $('#resultPanel').offsetTop - 10, behavior: 'smooth' });
  }
  if(act === 'link'){
    await copyText(toShareUrl(item));
    btn.textContent = 'Copied!';
    setTimeout(()=>btn.textContent='Copy link', 1000);
  }
  if(act === 'png'){
    await exportPng(item);
  }
  if(act === 'delete'){
    if(!confirm('Delete this saved reading?')) return;
    const saved = loadSaved().filter(x=>x.id !== id);
    saveSaved(saved);
    renderSaved();
  }
});

// Service worker
if('serviceWorker' in navigator){
  window.addEventListener('load', ()=>{
    navigator.serviceWorker.register('./sw.js').catch(()=>{});
  });
}

// Init
setMode('daily');
renderSaved();

const shared = parseShareUrl();
if(shared){
  // Treat as “open this reading”
  state.draw = shared;
  renderReading(shared);
  $('#seedNote').textContent = 'Opened from a share link (no server involved).';
}
