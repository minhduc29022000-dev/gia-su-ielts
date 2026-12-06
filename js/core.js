'use strict';
/* ================= utils ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => new Date().toLocaleDateString('en-CA');
const dayOf = t => new Date(t).toLocaleDateString('en-CA');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wc = t => (String(t || '').trim().match(/\S+/g) || []).length;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmtDate = t => t ? new Date(t).toLocaleDateString('vi-VN') : '–';
const pct = x => Math.round((x || 0) * 100) + '%';
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function weekKey(d = new Date()) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return t.getUTCFullYear() + '-W' + String(Math.ceil(((t - y) / 864e5 + 1) / 7)).padStart(2, '0'); }
let toastT; function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2800); }
function use(n) { try { return window.claude && window.claude.use ? Promise.resolve(window.claude.use(n)).catch(() => null) : Promise.resolve(null); } catch (e) { return Promise.resolve(null); } }
const INCLAUDE = !!window.claude;
const OFFLINE = !INCLAUDE;
const APP_VERSION = '2026.12.06.2';
function modal(title, html) { $('#mTitle').textContent = title; $('#mBody').innerHTML = html; $('#modal').hidden = false; $('#mClose').focus(); }
function closeModal() { $('#modal').hidden = true; }
const busyHTML = t => `<p class="busy">${esc(t)}</p>`;
const meter = (v, cls = '') => `<div class="meter ${cls}"><i style="width:${clamp(Math.round(v), 2, 100)}%"></i></div>`;

/* ================= constants ================= */
const GP = [
  { id: 'art', name: 'Mạo từ & danh từ đếm được', kw: 'article a an the countable uncountable noun determiner', code: 'ART', stage: 1 },
  { id: 'sva', name: 'Hoà hợp chủ–vị, đuôi -s', kw: 'subject verb agreement singular plural third person', code: 'SVA', stage: 1 },
  { id: 'tense', name: 'Thì: hiện tại, hoàn thành, quá khứ', kw: 'tense present simple present perfect past simple future', code: 'TNS', stage: 1 },
  { id: 'passive', name: 'Câu bị động', kw: 'passive voice is done was made process', code: 'TNS', stage: 1 },
  { id: 'punct', name: 'Dấu câu, câu dính, câu cụt', kw: 'punctuation comma splice run-on fragment semicolon', code: 'PUN', stage: 1 },
  { id: 'relative', name: 'Mệnh đề quan hệ', kw: 'relative clause which who that whose where', code: 'SS', stage: 2 },
  { id: 'adverbial', name: 'Mệnh đề trạng ngữ, nhượng bộ', kw: 'although whereas while because despite contrast concession clause', code: 'SS', stage: 2 },
  { id: 'conditional', name: 'Câu điều kiện & giả định', kw: 'conditional if would unless were', code: 'SS', stage: 2 },
  { id: 'nominal', name: 'Danh từ hoá, cụm danh từ dài', kw: 'nominalisation noun phrase the increase in', code: 'WF', stage: 2 },
  { id: 'participle', name: 'Rút gọn mệnh đề bằng phân từ', kw: 'participle clause reduced having given', code: 'SS', stage: 2 },
  { id: 'hedging', name: 'Ngôn ngữ thận trọng', kw: 'hedging may might tend to arguably likely possible', code: 'REG', stage: 2 },
  { id: 'task1', name: 'Ngôn ngữ số liệu Task 1', kw: 'trend increase decrease rise fall compare approximately figure proportion percentage', code: 'COL', stage: 2 },
  { id: 'inversion', name: 'Đảo ngữ, câu chẻ', kw: 'inversion cleft not only rarely seldom it is what', code: 'SS', stage: 2 }
];
const GPBY = Object.fromEntries(GP.map(g => [g.id, g]));
const ERR = { ART: 'Mạo từ', SVA: 'Chủ–vị, đuôi -s', TNS: 'Thì & dạng động từ', PREP: 'Giới từ', WF: 'Từ loại', SS: 'Cấu trúc câu', PUN: 'Dấu câu', COL: 'Collocation', WC: 'Dùng từ', REG: 'Văn phong', SP: 'Chính tả', MISS: 'Thiếu/nghe sót từ' };
const ERR2GP = { ART: 'art', SVA: 'sva', TNS: 'tense', PUN: 'punct', SS: 'relative', WF: 'nominal', REG: 'hedging', COL: 'task1' };
const ERRLIST = Object.keys(ERR).map(k => `"${k}" (${ERR[k]})`).join(', ');
const CRIT = { tr: 'Task Response / Achievement', cc: 'Coherence & Cohesion', lr: 'Lexical Resource', gra: 'Grammatical Range & Accuracy' };
const CRITVI = { tr: 'Trả lời đề', cc: 'Mạch lạc', lr: 'Từ vựng', gra: 'Ngữ pháp' };
const DOCTYPES = { auto: 'Tự nhận diện', sample: 'Bài mẫu', grammar: 'Ngữ pháp', descriptors: 'Tiêu chí chấm', vocab: 'Từ vựng', questions: 'Đề thi', feedback: 'Bài đã chấm', other: 'Khác' };
const BANDS = ['4.0', '4.5', '5.0', '5.5', '6.0', '6.5', '7.0', '7.5', '8.0', '8.5', '9.0'];
const View = {};

/* ================= storage: IndexedDB + cloud ================= */
const Store = { mem: {}, db: null, uid: null, writing: {}, pending: {}, timers: {}, idb: null, cloudOk: false };
function idbOpen() {
  if (Store.idb !== null) return Store.idb;
  Store.idb = new Promise(res => {
    try { const r = indexedDB.open('gia-su-writing', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }
    catch (e) { res(null); }
  });
  return Store.idb;
}
async function kvGet(k) {
  const d = await idbOpen();
  if (d) return new Promise(res => { try { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result ?? null); q.onerror = () => res(null); } catch (e) { res(null); } });
  try { const v = localStorage.getItem('gsw:' + k); return v ? JSON.parse(v) : null; } catch (e) { return null; }
}
async function kvSet(k, v) {
  const d = await idbOpen();
  if (d) return new Promise(res => { try { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(true); t.onerror = () => res(false); } catch (e) { res(false); } });
  try { localStorage.setItem('gsw:' + k, JSON.stringify(v)); } catch (e) { }
}
async function kvDel(k) {
  const d = await idbOpen();
  if (d) return new Promise(res => { try { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = () => res(true); t.onerror = () => res(false); } catch (e) { res(false); } });
  try { localStorage.removeItem('gsw:' + k); } catch (e) { }
}
async function kvKeys() {
  const d = await idbOpen();
  if (d) return new Promise(res => { try { const q = d.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); } catch (e) { res([]); } });
  try { return Object.keys(localStorage).filter(k => k.startsWith('gsw:')).map(k => k.slice(4)); } catch (e) { return []; }
}
const cloudRef = k => Store.db.doc('data/users/' + Store.uid + '/' + k);
async function cloudGet(k) { if (!Store.db) return null; try { const s = await cloudRef(k).get(); return s.exists ? s.data() : null; } catch (e) { return null; } }
async function cloudDel(k) { if (!Store.db) return; try { await cloudRef(k).delete(); } catch (e) { } }
async function cloudWrite(k) {
  if (!Store.db || Store.writing[k]) { Store.pending[k] = true; return; }
  const v = Store.mem[k]; if (!v) return;
  Store.writing[k] = true; Store.pending[k] = false;
  try { await cloudRef(k).set(JSON.parse(JSON.stringify(v))); syncStatus(true); }
  catch (e) {
    syncStatus(false);
    if (e && e.code === 'quota_exceeded') toast('Kho đám mây đã đầy. Xoá bớt tài liệu cũ trong Thư viện.');
    if (e && e.code === 'invalid_argument') console.warn('cloud write refused', k, e.message);
  }
  Store.writing[k] = false;
  if (Store.pending[k]) setTimeout(() => cloudWrite(k), 800);
}
/** Save a document: memory + local now, cloud after a pause. */
function put(k, v, delay = 1500) {
  v._u = Date.now(); Store.mem[k] = v; kvSet(k, v);
  clearTimeout(Store.timers[k]); Store.timers[k] = setTimeout(() => cloudWrite(k), delay);
  Backup.touch();
}
async function drop(k) { delete Store.mem[k]; await kvDel(k); await cloudDel(k); }
function syncStatus(ok) { Store.cloudOk = ok; $('#dSync').classList.toggle('on', !!ok); $('#sSync').textContent = Store.db ? (ok ? 'Lưu: tài khoản Claude' : 'Lưu: tạm trên máy, sẽ đồng bộ lại') : 'Lưu: trên máy này'; }

/* ================= app state ================= */
const DEF = {
  profile: () => ({ bands: { tr: '6.0', cc: '6.0', lr: '6.0', gra: '6.0' }, target: '7.5', examDate: '', minutes: 60, lang: 'vi', style: '', targetOverride: [], notes: '', about: { interests: '', work: '', life: '', goals: '' } }),
  progress: () => ({ mastery: {}, atoms: {}, errs: [], essays: [], drill: {}, days: {}, targets: null, snaps: [], cardShards: 1, lastSnap: '', reports: {}, lessonPref: {}, journal: [], errEx: [], pending: [], lastExport: 0, lastImport: 0 })
};
const P = () => Store.mem.profile || (Store.mem.profile = DEF.profile());
const G = () => Store.mem.progress || (Store.mem.progress = DEF.progress());
const saveP = () => put('profile', P());
const saveG = () => put('progress', G());

/* cards are sharded: cards_0, cards_1 ... 250 per shard */
let CARDS = [];
const SHARD = 250;
async function loadCards() { CARDS = []; for (let i = 0; i < (G().cardShards || 1); i++) { const s = Store.mem['cards_' + i] || await kvGet('cards_' + i); if (s) { Store.mem['cards_' + i] = s; CARDS.push(...(s.list || [])); } } }
function saveCards() {
  const n = Math.max(1, Math.ceil(CARDS.length / SHARD));
  for (let i = 0; i < n; i++) {
    const list = CARDS.slice(i * SHARD, (i + 1) * SHARD), old = Store.mem['cards_' + i];
    if (!old || JSON.stringify(old.list) !== JSON.stringify(list)) put('cards_' + i, { list });
  }
  for (let i = n; i < (G().cardShards || 1); i++) drop('cards_' + i);
  if (G().cardShards !== n) { G().cardShards = n; saveG(); }
  updateBadges();
}

/* ================= learner model ================= */
function mastery(id) { return (G().mastery[id] || { m: 0 }).m; }
function bumpMastery(id, correct, w = 1) {
  if (!GPBY[id]) return; const mm = G().mastery[id] || { m: 0, n: 0 };
  mm.m = clamp(correct ? mm.m + (100 - mm.m) * 0.12 * w : mm.m - mm.m * 0.15 * w, 0, 100); mm.n++; mm.at = Date.now();
  G().mastery[id] = mm;
}
/* knowledge atoms: the smallest pieces cut from what the learner read */
const RUNGS = [
  { n: 1, name: 'Nhận ra', desc: 'Chọn câu đúng, chỉ ra chỗ sai', spec: 'multiple choice. Give 3 or 4 options in "options", exactly one correct; "answer" is the exact text of the correct option.' },
  { n: 2, name: 'Giải thích lại', desc: 'Tự giải thích bằng lời của mày', spec: 'ask the learner to explain the point in their own words, in Vietnamese, applied to one concrete example sentence; "answer" is a short model explanation.' },
  { n: 3, name: 'Điền', desc: 'Điền vào chỗ trống', spec: 'one English sentence with a gap written as ___ that can only be filled correctly by applying this point; "answer" is the missing word or words.' },
  { n: 4, name: 'Sửa lỗi', desc: 'Sửa câu có một lỗi', spec: 'one English sentence containing exactly one error on this point; "answer" is the full corrected sentence.' },
  { n: 5, name: 'Biến đổi', desc: 'Gộp câu, viết lại câu', spec: 'a transformation task (combine two short sentences, or rewrite a sentence in another structure) that requires this point; "answer" is a model answer.' },
  { n: 6, name: 'Viết câu IELTS', desc: 'Dùng trong Writing Task 1, Task 2', spec: 'a mini IELTS Writing task: write one or two sentences for a given Task 1 or Task 2 situation using this point; "answer" is a band 8 model.' },
  { n: 7, name: 'Viết đời sống', desc: 'Email, tin nhắn, nhật ký, đổi giọng văn', spec: 'everyday writing: a short message, email line or diary sentence using this point. Exactly one of the items is a register switch: give a formal IELTS sentence to rewrite casually, or a casual one to rewrite formally. "answer" is a model.' }
];
const ATOMKIND = { grammar: 'Ngữ pháp', structure: 'Cấu trúc câu', vocab: 'Từ vựng', idea: 'Ý tưởng, lập luận', skill: 'Kỹ năng viết' };
const LEVEL = { new: 'Mới', learning: 'Đang học', known: 'Nhớ được', own: 'Dùng được' };
function AS(id) { const g = G(); return g.atoms[id] || (g.atoms[id] = { rung: 0, m: 0, n: 0, ok: 0, used: 0, mis: 0, last: 0 }); }
function atomLevel(id) { const s = G().atoms[id]; if (!s || (!s.n && !s.used)) return 'new'; if (s.used >= 2 && s.m >= 70) return 'own'; if (s.m >= 70) return 'known'; return 'learning'; }
function bumpAtom(id, ok, w = 1) {
  const s = AS(id); s.m = clamp(ok ? s.m + (100 - s.m) * .15 * w : s.m - s.m * .2 * w, 0, 100); s.n++; if (ok) s.ok++; s.last = Date.now();
  const a = Units.atom(id); if (a && a.gp) bumpMastery(a.gp, ok, .5);
}
function logErrors(list, src) {
  const g = G(), at = Date.now();
  for (const e of list) { if (!ERR[e.code]) continue; g.errs.push({ at, code: e.code, src }); const gp = ERR2GP[e.code]; if (gp) bumpMastery(gp, false, .5); }
  if (g.errs.length > 1500) g.errs = g.errs.slice(-1500);
}
function errExample(code, wrong, right, why) { const g = G(); g.errEx = g.errEx || []; g.errEx.push({ code, wrong: String(wrong || '').slice(0, 300), right: String(right || '').slice(0, 300), why: String(why || '').slice(0, 300), at: Date.now() }); if (g.errEx.length > 200) g.errEx = g.errEx.slice(-200); }
function errCounts(days = 14) { const from = Date.now() - days * 864e5, c = {}; for (const e of G().errs) if (e.at >= from) c[e.code] = (c[e.code] || 0) + 1; return c; }
function targetErrors() {
  const p = P(), g = G(), wk = weekKey();
  if (p.targetOverride && p.targetOverride.length) return p.targetOverride.slice(0, 3);
  if (!g.targets || g.targets.week !== wk) {
    const c = errCounts(14), codes = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]);
    g.targets = { week: wk, codes: codes.length ? codes : ['ART', 'SVA', 'PUN'] }; saveG();
  }
  return g.targets.codes;
}
function markStep(step) { const g = G(), d = today(); g.days[d] = g.days[d] || { steps: {} }; g.days[d].steps[step] = true; saveG(); updateBadges(); }
function stepDone(step) { const d = G().days[today()]; return !!(d && d.steps && d.steps[step]); }
function dayCount(key) { const d = G().days[today()]; return (d && d[key]) || 0; }
function dayInc(key) { const g = G(), d = today(); g.days[d] = g.days[d] || { steps: {} }; g.days[d][key] = (g.days[d][key] || 0) + 1; }
function drillLog(ok) { const g = G(), d = today(); const x = g.drill[d] || { n: 0, ok: 0 }; x.n++; if (ok) x.ok++; g.drill[d] = x; }
function drillAcc(days = 14) { let n = 0, ok = 0; const from = Date.now() - days * 864e5; for (const [d, x] of Object.entries(G().drill)) if (Date.parse(d) >= from) { n += x.n; ok += x.ok; } return { n, ok, acc: n ? ok / n : 0 }; }

/* work saved while no AI was reachable: done later, here (when AI is back) or in the Claude copy */
function addPending(item) { const g = G(); g.pending = (g.pending || []).filter(x => x.id !== item.id); g.pending.push(Object.assign({ at: Date.now() }, item)); saveG(); }
function pendingCount() { return (G().pending || []).length; }

/* ================= AI (Claude inside Claude, the learner's own keys elsewhere: see ai.js) ================= */
let SAMPLE = null, samplePending = INCLAUDE;
function aiStatus() {
  const d = $('#dAI'), s = $('#sAI'); if (!d || !s) return;
  d.classList.toggle('on', !!SAMPLE);
  if (INCLAUDE) s.textContent = SAMPLE ? 'Claude: sẵn sàng' : samplePending ? 'Claude: đang kết nối…' : 'Claude: chưa bật';
  else if (navigator.onLine === false) s.textContent = 'AI: mất mạng, đang học offline';
  else s.textContent = SAMPLE ? 'AI: ' + aiProviderName() + ' sẵn sàng' : 'AI: chưa cài key (miễn phí)';
}
function aiErr(e) {
  const c = e && e.code, who = e && e.provider ? AIP[e.provider].name : INCLAUDE ? 'Claude' : 'AI';
  if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(c)) { SAMPLE = null; CLAUDE_SAMPLE = null; aiStatus(); return 'Claude chưa được bật cho app này. Mở app trong Claude và cho phép khi được hỏi.'; }
  if (c === 'rate_limited') return e && e.all ? 'Mọi dịch vụ AI đã cài đều đang hết lượt. Thử lại sau ít phút, hoặc thêm key dự phòng trong Cài đặt AI.' : who + ' đang bận hoặc hết lượt miễn phí. Thử lại sau ít phút' + (INCLAUDE ? '.' : ', hoặc thêm key dự phòng trong Cài đặt AI.');
  if (c === 'bad_key') return 'Key của ' + who + ' không dùng được. Kiểm tra lại trong Cài đặt AI.';
  if (c === 'bad_model') return 'Mô hình của ' + who + ' không còn. Xoá ô Mô hình trong Cài đặt AI để dùng mặc định.';
  if (c === 'net') return 'Không kết nối được ' + who + '. Kiểm tra mạng rồi thử lại.';
  if (c === 'offline_now') return 'Đang mất mạng: việc này cần AI. Có mạng lại là làm được.';
  if (c === 'blocked') return who + ' từ chối trả lời nội dung này. Thử diễn đạt khác.';
  if (c === 'empty' || c === 'bad_request' || c === 'server') return who + ' trả lời lỗi. Thử lại nhé.';
  if (c === 'invalid_json') return who + ' trả lời sai định dạng. Bấm thử lại.';
  if (c === 'session_expired') return 'Cần đăng nhập lại Claude.';
  if (c === 'prompt_too_large') return 'Phần này quá dài. Đánh dấu phần ngắn hơn rồi thử lại.';
  if (c === 'images_unavailable' || c === 'image_rejected') return INCLAUDE ? 'Không gửi được ảnh này cho Claude. Thử ảnh khác hoặc dán chữ.' : 'Đọc ảnh cần Gemini hoặc OpenRouter (Groq không đọc ảnh). Thêm key trong Cài đặt AI, hoặc dán chữ.';
  if (c === 'cancelled') return '';
  if (c === 'no_ai') return INCLAUDE ? 'Phần này cần Claude. Mở app trong Claude (web hoặc app máy tính).' : navigator.onLine === false ? 'Đang mất mạng: việc này cần AI. Có mạng lại là làm được.' : 'Việc này cần AI. Vào Gia sư AI → Cài đặt AI, dán key miễn phí (Gemini, Groq hoặc OpenRouter).';
  return 'Không gọi được ' + who + '. Thử lại nhé.';
}
async function ai(prompt, { json = true, tier = 'default', cache = true, onText, signal, images } = {}) {
  if (!SAMPLE) throw { code: samplePending ? 'rate_limited' : navigator.onLine === false && !INCLAUDE ? 'offline_now' : 'no_ai' };
  const opts = { modelTier: tier }; if (cache === false) opts.cache = false; if (onText) opts.onText = onText; if (signal) opts.signal = signal; if (images) opts.images = images;
  if (json) return SAMPLE.json(prompt, opts);
  return (await SAMPLE(prompt, opts)).text;
}
function aboutBrief() { const a = P().about || {}; return [a.interests && 'Interests: ' + a.interests, a.work && 'Work/study: ' + a.work, a.life && 'Life: ' + a.life, a.goals && 'Goals: ' + a.goals].filter(Boolean).join('. ').slice(0, 900); }
function learnerBrief() {
  const p = P(), c = errCounts(21), top = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${ERR[k]} (${v})`).join(', ');
  const style = p.style ? ` Explanations that worked for them before: ${p.style}.` : '';
  return `THE LEARNER: Vietnamese, preparing for IELTS Academic. Current Writing bands TR ${p.bands.tr}, CC ${p.bands.cc}, LR ${p.bands.lr}, GRA ${p.bands.gra}; target overall ${p.target}${p.examDate ? ', exam on ' + p.examDate : ''}. Most frequent errors in the last 3 weeks: ${top || 'not known yet'}. This week's target errors: ${targetErrors().map(k => k + ' ' + ERR[k]).join(', ')}.${style} ${aboutBrief() ? 'About them (use these for examples and contexts when natural): ' + aboutBrief() + '.' : ''}${p.notes ? ' Learner notes: ' + p.notes.slice(0, 400) : ''}
Write every explanation for the learner in ${p.lang === 'bi' ? 'Vietnamese, with key terms also given in English' : 'simple, friendly Vietnamese'}; keep English examples in English.`;
}
const SRC_RULES = `SOURCES RULE: Use the numbered SOURCES below for rules, examples and model sentences, and cite them inline exactly as [S1], [S2]. Quote source sentences word for word. If you need something that is not in the sources, you may use general knowledge, but put (kiến thức chung) right after it. Never invent a source number.`;
function sourcesBlock(chunks) {
  if (!chunks.length) return 'SOURCES: (none; use general knowledge and mark it (kiến thức chung)).';
  return 'SOURCES:\n' + chunks.map((c, i) => `[S${i + 1}] (${Lib.citeLabel(c)})\n${c.text.slice(0, 1400)}`).join('\n\n');
}
function citeHTML(text, chunks) {
  let h = esc(text);
  h = h.replace(/\[S(\d{1,2})\]/g, (m, n) => { const c = chunks && chunks[+n - 1]; return c ? `<button class="cite" data-chunk="${esc(c.id)}" title="Xem đoạn gốc">${esc(Lib.citeLabel(c))}</button>` : ''; });
  h = h.replace(/\(kiến thức chung\)/gi, '<span class="gen">kiến thức chung</span>');
  return h.replace(/\n/g, '<br>');
}
document.addEventListener('click', e => {
  const b = e.target.closest('.cite[data-chunk]'); if (!b) return;
  const c = Lib.chunk(b.dataset.chunk); if (!c) { toast('Đoạn gốc không còn trong thư viện.'); return; }
  modal(Lib.citeLabel(c), `<div style="white-space:pre-wrap;line-height:1.7">${esc(c.text)}</div>`);
});

/* ================= merging progress from another copy ================= */
function mergeProgress(a, b) {
  const r = Object.assign(DEF.progress(), a), byLater = (x, y, f) => ((x && x[f]) || 0) >= ((y && y[f]) || 0) ? x : y;
  r.atoms = Object.assign({}, a.atoms); for (const [k, v] of Object.entries(b.atoms || {})) r.atoms[k] = r.atoms[k] ? byLater(r.atoms[k], v, 'last') : v;
  r.mastery = Object.assign({}, a.mastery); for (const [k, v] of Object.entries(b.mastery || {})) r.mastery[k] = r.mastery[k] ? byLater(r.mastery[k], v, 'at') : v;
  const seen = new Set(), errs = []; for (const e of (a.errs || []).concat(b.errs || [])) { const k = e.at + e.code + e.src; if (!seen.has(k)) { seen.add(k); errs.push(e); } } r.errs = errs.sort((x, y) => x.at - y.at || (x.code + x.src < y.code + y.src ? -1 : x.code + x.src > y.code + y.src ? 1 : 0)).slice(-1500);
  const ex = new Set(), errEx = []; for (const e of (a.errEx || []).concat(b.errEx || [])) { const k = e.at + e.wrong; if (!ex.has(k)) { ex.add(k); errEx.push(e); } } r.errEx = errEx.sort((x, y) => x.at - y.at || (x.wrong < y.wrong ? -1 : x.wrong > y.wrong ? 1 : 0)).slice(-200);
  const es = new Map(); for (const e of (a.essays || []).concat(b.essays || [])) es.set(e.id, Object.assign({}, es.get(e.id), e)); r.essays = [...es.values()].sort((x, y) => x.at - y.at);
  r.drill = Object.assign({}, a.drill); for (const [d, x] of Object.entries(b.drill || {})) { const y = r.drill[d]; r.drill[d] = y ? { n: Math.max(x.n, y.n), ok: Math.max(x.ok, y.ok) } : x; }
  r.days = JSON.parse(JSON.stringify(a.days || {}));
  for (const [d, x] of Object.entries(b.days || {})) { const y = r.days[d] || (r.days[d] = { steps: {} }); y.steps = Object.assign({}, y.steps, x.steps); for (const [k, v] of Object.entries(x)) { if (k === 'steps') continue; if (typeof v === 'number') y[k] = Math.max(y[k] || 0, v); else if (v && typeof v === 'object') y[k] = { n: Math.max((y[k] || {}).n || 0, v.n || 0), ok: Math.max((y[k] || {}).ok || 0, v.ok || 0) }; } }
  const jm = new Map(); for (const j of (a.journal || []).concat(b.journal || [])) { const y = jm.get(j.date); if (!y || (y.pending && !j.pending) || (!!y.pending === !!j.pending && (j.at || 0) > (y.at || 0))) jm.set(j.date, j); } r.journal = [...jm.values()].sort((x, y) => x.date < y.date ? -1 : 1).slice(-40);
  const graded = new Set(r.essays.map(e => e.id)), jDone = new Set(r.journal.filter(j => !j.pending).map(j => 'j' + j.date));
  const pm = new Map(); for (const p of (a.pending || []).concat(b.pending || [])) pm.set(p.id, p);
  r.pending = [...pm.values()].filter(p => !(p.kind === 'essay' && graded.has(p.id)) && !(p.kind === 'journal' && jDone.has(p.id)) && !(p.kind === 'unit' && (b.done || []).includes(p.id)));
  r.done = [...new Set((a.done || []).concat(b.done || []))].sort().slice(-200);
  r.pending = r.pending.filter(p => !r.done.includes(p.id)).sort((x, y) => (x.at || 0) - (y.at || 0) || (x.id < y.id ? -1 : 1));
  if (b.targets && (!a.targets || b.targets.week > a.targets.week)) r.targets = b.targets;
  r.reports = Object.assign({}, b.reports, a.reports);
  r.lessonPref = Object.assign({}, a.lessonPref); for (const [k, v] of Object.entries(b.lessonPref || {})) r.lessonPref[k] = Math.max(r.lessonPref[k] || 0, v);
  r.snaps = a.snaps || []; r.lastSnap = a.lastSnap || ''; r.cardShards = a.cardShards || 1; r.lastExport = a.lastExport || 0;
  return r;
}

/* ================= backup: snapshots and export ================= */
const Backup = {
  dirty: false, timer: null,
  touch() { this.dirty = true; clearTimeout(this.timer); this.timer = setTimeout(() => this.auto(), 60000); },
  coreData() { return { profile: P(), progress: G(), cards: CARDS, topics: Store.mem.topics || null }; },
  async snapshot(force) {
    const g = G(), d = today();
    if (!force && g.lastSnap === d) return;
    const data = this.coreData(), s = JSON.stringify(data);
    const snap = { kind: 'snap', date: d, at: Date.now(), data: s.length < 220000 ? data : { profile: data.profile, progress: data.progress } };
    await kvSet('snap_' + d, snap);
    if (Store.db) { try { await cloudRef('snap_' + d).set(JSON.parse(JSON.stringify(snap))); } catch (e) { } }
    g.snaps = [d].concat((g.snaps || []).filter(x => x !== d)).sort().reverse();
    for (const old of g.snaps.slice(30)) { kvDel('snap_' + old); cloudDel('snap_' + old); }
    g.snaps = g.snaps.slice(0, 30); g.lastSnap = d; saveG();
  },
  async getSnap(d) { return (await kvGet('snap_' + d)) || (await cloudGet('snap_' + d)); },
  async restoreSnap(d) { const s = await this.getSnap(d); if (!s || !s.data) { toast('Không tìm thấy bản chụp này.'); return false; } await this.applyCore(s.data); toast('Đã quay lại bản ngày ' + d + '.'); return true; },
  async applyCore(d) {
    if (d.profile) put('profile', Object.assign(DEF.profile(), d.profile));
    if (d.progress) put('progress', Object.assign(DEF.progress(), d.progress));
    if (Array.isArray(d.cards)) { CARDS = d.cards.filter(c => c && c.id && c.front); saveCards(); }
    if (d.topics) put('topics', d.topics);
  },
  async exportAll() {
    await Lib.loadAll(); await Units.loadAll();
    const essays = {}; for (const e of G().essays) { const x = await essayGet(e.id); if (x) essays[e.id] = x; }
    for (const p of G().pending || []) if (p.kind === 'essay' && !essays[p.id]) { const x = await essayGet(p.id); if (x) essays[p.id] = x; }
    const lib = {}; for (const k of Lib.partKeys()) lib[k] = Store.mem[k] || await kvGet(k);
    const units = {}; for (const u of Units.idx().units) units[u.id] = Store.mem['unit_' + u.id] || await kvGet('unit_' + u.id);
    const extra = {}; for (const k of await kvKeys()) if (/^(ex:|pend_|tut_)/.test(k)) extra[k] = await kvGet(k);
    return JSON.stringify({ app: 'gia-su-ielts-sach', v: 2, from: OFFLINE ? 'web' : 'claude', exported: new Date().toISOString(), core: this.coreData(), libidx: Store.mem.libidx || null, lib, books: Store.mem.books || null, units, essays, extra, tutidx: Store.mem.tutidx || null, vi: Store.mem.vi || null });
  },
  /** Merge a sync file into what is here: nothing already here is thrown away. */
  async importAll(txt) {
    const d = JSON.parse(txt);
    if (!d || d.app !== 'gia-su-ielts-sach' || !d.core) throw new Error('not a backup');
    const c = d.core, newer = (x, y) => ((x && x._u) || 0) > ((y && y._u) || 0);
    if (c.profile && newer(c.profile, P())) put('profile', Object.assign(DEF.profile(), c.profile, { about: Object.assign(DEF.profile().about, c.profile.about || {}) }));
    if (c.progress) put('progress', mergeProgress(G(), Object.assign(DEF.progress(), c.progress)));
    if (Array.isArray(c.cards)) { const m = new Map(CARDS.map(x => [x.id, x])); for (const x of c.cards) { if (!x || !x.id || !x.front) continue; const y = m.get(x.id); if (!y || (x.last || x.at || 0) > (y.last || y.at || 0)) m.set(x.id, x); } CARDS = [...m.values()].sort((x, y) => (x.at || 0) - (y.at || 0) || (x.id < y.id ? -1 : 1)); saveCards(); }
    if (c.topics) { const T = Store.mem.topics; if (!T || newer(c.topics, T)) put('topics', Object.assign({}, c.topics, { details: Object.assign({}, T && T.details, c.topics.details) })); else if (T) { T.details = Object.assign({}, c.topics.details, T.details); put('topics', T); } }
    if (d.libidx) { const L = Lib.index(); for (const doc of d.libidx.docs || []) if (!L.docs.some(x => x.id === doc.id)) L.docs.push(doc); L.docs.sort((x, y) => (x.at || 0) - (y.at || 0) || (x.id < y.id ? -1 : 1)); put('libidx', L); for (const [k, v] of Object.entries(d.lib || {})) if (v && /^lib_[\w-]+$/.test(k) && !(await kvGet(k))) put(k, v, 3000); }
    if (d.books) { const B = Units.idx(); for (const m of d.books.units || []) if (!B.units.some(x => x.id === m.id)) B.units.push(m); B.units.sort((x, y) => x.at - y.at); put('books', B); for (const [id, v] of Object.entries(d.units || {})) if (v && /^[a-z0-9]+$/i.test(id) && !(await kvGet('unit_' + id))) put('unit_' + id, v, 3000); }
    for (const [id, v] of Object.entries(d.essays || {})) { if (!v || !/^[a-z0-9]+$/i.test(id)) continue; const cur = await essayGet(id); if (!cur || (v.result && !cur.result) || (v.rewrite && !cur.rewrite)) put('essay_' + id, v, 3000); }
    for (const [k, v] of Object.entries(d.extra || {})) if (v && /^(ex:[\w:-]+|pend_[a-z0-9]+)$/i.test(k) && !(k.startsWith('pend_') && (G().done || []).includes(k.slice(5))) && !(await kvGet(k))) { Store.mem[k] = v; await kvSet(k, v); if (k.startsWith('pend_') && Store.db) cloudWrite(k); }
    for (const [k, v] of Object.entries(d.extra || {})) if (v && /^tut_[a-z0-9]+$/i.test(k)) { const cur = Store.mem[k] || await kvGet(k); if (!cur || (v._u || 0) > (cur._u || 0)) put(k, v, 3000); }
    if (d.tutidx) { const T = Store.mem.tutidx || { threads: [] }, m = new Map(T.threads.map(x => [x.id, x])); for (const x of d.tutidx.threads || []) { const y = m.get(x.id); if (!y || (x.at || 0) > (y.at || 0)) m.set(x.id, x); } put('tutidx', { threads: [...m.values()].sort((x, y) => y.at - x.at).slice(0, 60) }); }
    if (d.vi) put('vi', Object.assign({}, d.vi, Store.mem.vi || {}), 4000);
    G().lastImport = Date.now(); saveG();
    Lib.reset(); Units.reset(); await loadCards();
  },
  async download() {
    const json = await this.exportAll(), name = 'gia-su-ielts-' + (OFFLINE ? 'offline-' : '') + today() + '.json';
    const ok = () => { G().lastExport = Date.now(); saveG(); return true; };
    if (!OFFLINE) {
      const dl = await use('downloads');
      if (dl) { try { await dl.save({ filename: name, data: json }); return ok(); } catch (e) { if (e && (e.code === 'declined' || e.code === 'rate_limited')) return false; } }
      toast('Không tải được file ở đây.'); return false;
    }
    try { const f = new File([json], name, { type: 'application/json' }); if (navigator.canShare && navigator.canShare({ files: [f] }) && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) { await navigator.share({ files: [f], title: name }); return ok(); } } catch (e) { if (e && e.name === 'AbortError') return false; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); return ok();
  },
  async auto() { if (!this.dirty) return; this.dirty = false; await this.snapshot(false); }
};
async function essayGet(id) { return Store.mem['essay_' + id] || (Store.mem['essay_' + id] = await kvGet('essay_' + id)) || (Store.mem['essay_' + id] = await cloudGet('essay_' + id)); }
function essayPut(e) { put('essay_' + e.id, e, 2000); }

/* ================= SRS cards (SM-2 style) ================= */
function addCard(c) {
  if (!c || !c.front || !c.back) return null;
  const key = String(c.front).trim().toLowerCase();
  if (CARDS.some(x => String(x.front).trim().toLowerCase() === key)) return null;
  const card = { id: uid('c'), type: c.type || 'rule', front: String(c.front).slice(0, 400), back: String(c.back).slice(0, 600), atom: c.atom || '', page: c.page || '', gp: c.gp || '', code: c.code || '', due: Date.now(), ivl: 0, ease: 2.5, reps: 0, lapses: 0, at: Date.now() };
  CARDS.push(card); return card;
}
function dueCards() { const now = Date.now(); return CARDS.filter(c => c.due <= now); }
function gradeCard(c, q) {
  if (q === 0) { c.lapses++; c.reps = 0; c.ivl = 0; c.ease = Math.max(1.3, c.ease - .2); c.due = Date.now() + 10 * 6e4; }
  else {
    c.reps++; c.ease = clamp(c.ease + (q === 1 ? -.15 : q === 3 ? .15 : 0), 1.3, 3);
    c.ivl = c.reps === 1 ? (q === 3 ? 3 : 1) : c.reps === 2 ? (q === 1 ? 3 : 6) : Math.round(c.ivl * c.ease * (q === 1 ? .8 : q === 3 ? 1.3 : 1));
    c.due = Date.now() + c.ivl * 864e5;
  }
  c.last = Date.now(); c.lastQ = q;
  const g = G(), d = today(); g.days[d] = g.days[d] || { steps: {} }; const r = g.days[d].cards || { n: 0, ok: 0 }; r.n++; if (q > 0) r.ok++; g.days[d].cards = r;
  if (c.atom) bumpAtom(c.atom, q > 0, .5); else if (c.gp) bumpMastery(c.gp, q > 0, .5);
}
const STEPS = ['review', 'atom', 'dict', 'journal', 'write'];
function updateBadges() {
  const n = dueCards().length; $('#bCards').textContent = n || '';
  const left = STEPS.filter(s => !stepDone(s)).length; $('#bToday').textContent = left || '';
}
