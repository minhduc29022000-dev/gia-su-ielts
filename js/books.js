'use strict';
/* ================= document library ================= */
/* The web copy ships its own copies of these libraries (no third-party scripts next to the learner's keys); the Claude copy loads them from the CDN. */
const LIBBASE = typeof OFFLINE !== 'undefined' && OFFLINE ? 'vendor/' : null;
const PDFJS = LIBBASE ? LIBBASE + 'pdf.min.js' : 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
const PDFJS_WORKER = LIBBASE ? LIBBASE + 'pdf.worker.min.js' : 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
const MAMMOTH = LIBBASE ? LIBBASE + 'mammoth.browser.min.js' : 'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js';
const STOP = new Set('the a an of to in and or for on with by is are was were be been it its this that these those as at from which who whom whose what when where why how not no but if than then so such can could may might will would should must do does did has have had their there they them he she his her we our you your i me my also more most very into about over under between'.split(' '));
const tokenize = s => (String(s).toLowerCase().match(/[a-z][a-z'-]+|\d+/g) || []).filter(w => w.length > 1 && !STOP.has(w));
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Không tải được thư viện đọc file')); document.head.appendChild(s); }); }

const Lib = {
  chunks: new Map(), loaded: false, inv: null, df: null, avgLen: 1, job: null,
  index() { return Store.mem.libidx || (Store.mem.libidx = { docs: [] }); },
  docs() { return this.index().docs; },
  partKeys() { return this.docs().flatMap(d => d.parts || []); },
  reset() { this.loaded = false; this.chunks.clear(); this.inv = null; },
  chunk(id) { return this.chunks.get(id); },
  citeLabel(c) { return (c.title || 'Tài liệu') + (c.page ? ', tr. ' + c.page : ', đoạn ' + ((c.n || 0) + 1)); },
  async loadAll() {
    if (this.loaded) return;
    for (const k of this.partKeys()) {
      let part = Store.mem[k] || await kvGet(k);
      if (!part && Store.db) { part = await cloudGet(k); if (part) kvSet(k, part); }
      if (part) { Store.mem[k] = part; for (const c of part.chunks || []) this.chunks.set(c.id, c); }
    }
    this.loaded = true; this.build();
  },
  build() {
    const inv = new Map(), df = new Map(); let total = 0;
    for (const c of this.chunks.values()) {
      const toks = tokenize(c.text + ' ' + (c.topics || []).join(' ')); c._len = toks.length; total += toks.length;
      const tf = new Map(); for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
      for (const [t, n] of tf) { if (!inv.has(t)) inv.set(t, []); inv.get(t).push([c.id, n]); df.set(t, (df.get(t) || 0) + 1); }
    }
    this.inv = inv; this.df = df; this.avgLen = total / Math.max(1, this.chunks.size);
  },
  /** BM25 search with boosts for type, grammar point and task. */
  search(q, { types, gp, task, k = 6 } = {}) {
    if (!this.inv) this.build();
    const N = this.chunks.size, sc = new Map();
    for (const t of new Set(tokenize(q))) {
      const posts = this.inv.get(t); if (!posts) continue;
      const idf = Math.log(1 + (N - posts.length + .5) / (posts.length + .5));
      for (const [id, tf] of posts) { const c = this.chunks.get(id); const s = idf * (tf * 2.2) / (tf + 1.2 * (.25 + .75 * c._len / this.avgLen)); sc.set(id, (sc.get(id) || 0) + s); }
    }
    for (const c of this.chunks.values()) {
      let b = 0;
      if (types && types.includes(c.type)) b += 1.5;
      if (gp && (c.gp || []).includes(gp)) b += 2.5;
      if (task && c.task === task) b += 1;
      if (b && (sc.has(c.id) || (gp && (c.gp || []).includes(gp)))) sc.set(c.id, (sc.get(c.id) || 0) + b);
    }
    let res = [...sc.entries()].map(([id, s]) => ({ c: this.chunks.get(id), s }));
    if (types) { const pref = res.filter(r => types.includes(r.c.type)); if (pref.length >= Math.min(k, 2)) res = pref.concat(res.filter(r => !types.includes(r.c.type)).map(r => ({ c: r.c, s: r.s * .5 }))); }
    return res.sort((a, b) => b.s - a.s).slice(0, k).map(r => r.c);
  },
  async retrieve(q, opts) { await this.loadAll(); return this.search(q, opts); },
  /** Sentences from model texts, for dictation and back-translation. */
  async sentences(min = 9, max = 34) {
    await this.loadAll(); const out = [];
    for (const c of this.chunks.values()) {
      if (!['sample', 'grammar', 'feedback'].includes(c.type)) continue;
      for (const s of c.text.replace(/\s+/g, ' ').match(/[A-Z][^.!?]{20,}[.!?]/g) || []) { const n = wc(s); if (n >= min && n <= max && !/\d{3,}|https?:/.test(s)) out.push({ id: c.id + ':' + out.length, en: s.trim(), chunk: c.id }); }
    }
    return out;
  },

  /* ---------- reading files ---------- */
  async readFile(file, onStatus) {
    const name = file.name.toLowerCase();
    if (/\.(txt|md)$/.test(name)) return { pages: [{ page: 0, text: await file.text() }] };
    if (/\.docx$/.test(name)) {
      onStatus('Đang đọc file Word…');
      if (!window.mammoth) await loadScript(MAMMOTH);
      const r = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      return { pages: [{ page: 0, text: r.value }] };
    }
    if (/\.pdf$/.test(name)) {
      onStatus('Đang mở PDF…');
      if (!window.pdfjsLib) { await loadScript(PDFJS); window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; }
      const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      const pages = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        if (i % 5 === 1) onStatus(`Đang đọc trang ${i}/${pdf.numPages}…`);
        const pg = await pdf.getPage(i), tc = await pg.getTextContent();
        let t = ''; for (const it of tc.items) { t += it.str; t += it.hasEOL ? '\n' : (it.str.endsWith(' ') ? '' : ' '); }
        pages.push({ page: i, text: t });
      }
      const chars = pages.reduce((a, p) => a + p.text.trim().length, 0);
      return { pages, pdf, scanned: chars < 80 * pdf.numPages };
    }
    throw new Error('Chỉ nhận PDF, DOCX, TXT, MD');
  },
  /** Scanned PDF: render pages and ask Claude to transcribe them. */
  async ocr(pdf, from, to, onStatus, signal) {
    const out = [];
    for (let i = from; i <= to; i++) {
      if (signal && signal.aborted) break;
      onStatus(`${AIN()} đang đọc chữ trang ${i}/${to}…`);
      const pg = await pdf.getPage(i), vp = pg.getViewport({ scale: 1.6 });
      const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
      await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .85));
      try {
        const r = await SAMPLE('This image is one page of IELTS study material. Transcribe all of its text exactly, keeping paragraph breaks as blank lines. Reply with only the transcribed text.', { images: [blob], modelTier: 'default', signal });
        out.push({ page: i, text: r.text });
      } catch (e) { if (e && e.code === 'cancelled') break; out.push({ page: i, text: '' }); if (e && (e.code === 'images_unavailable' || e.code === 'not_granted')) throw e; }
    }
    return out;
  },
  chunkPages(pages) {
    const out = [];
    for (const p of pages) {
      const text = p.text.replace(/\r/g, '').replace(/-\n(?=[a-z])/g, '').replace(/[ \t ]+/g, ' ');
      let paras = text.split(/\n\s*\n/).map(s => s.replace(/\s*\n\s*/g, ' ').trim()).filter(s => wc(s) >= 3);
      if (paras.length <= 1 && wc(text) > 320) paras = text.replace(/\s*\n\s*/g, ' ').match(/[^.!?]+[.!?]+["')\]]*\s*/g) || [text];
      let buf = [];
      const flush = () => { const t = buf.join('\n\n').trim(); if (wc(t) >= 12) out.push({ page: p.page, text: t }); buf = []; };
      for (const para of paras) {
        if (wc(para) > 320) { flush(); let cur = ''; for (const s of para.match(/[^.!?]+[.!?]+["')\]]*\s*/g) || [para]) { if (wc(cur) + wc(s) > 260 && cur) { out.push({ page: p.page, text: cur.trim() }); cur = ''; } cur += s; } if (cur.trim()) buf = [cur.trim()]; continue; }
        buf.push(para); if (wc(buf.join(' ')) >= 180) flush();
      }
      const t = buf.join('\n\n').trim();
      if (t) { const last = out[out.length - 1]; if (wc(t) < 60 && last && last.page === p.page) last.text += '\n\n' + t; else if (wc(t) >= 12) out.push({ page: p.page, text: t }); }
    }
    return out;
  },
  heuristicGP(text) { const t = text.toLowerCase(), g = []; for (const x of GP) { const hits = x.kw.split(' ').filter(w => w.length > 3 && t.includes(w)).length; if (hits >= 2) g.push(x.id); } return g.slice(0, 4); },
  async addDoc({ title, type, pages }) {
    const id = uid('d'), raw = this.chunkPages(pages);
    if (!raw.length) throw new Error('Không tìm thấy chữ trong file');
    const chunks = raw.map((r, n) => ({ id: id + '-' + n, doc: id, title, type: type === 'auto' ? 'other' : type, page: r.page || 0, n, text: r.text.slice(0, 3000), topics: [], gp: this.heuristicGP(r.text), task: '', band: '' }));
    const parts = []; let cur = [], size = 0, pn = 0;
    const flush = () => { if (!cur.length) return; const k = 'lib_' + id + '_' + pn++; put(k, { chunks: cur }, 2500); parts.push(k); cur = []; size = 0; };
    for (const c of chunks) { const s = JSON.stringify(c).length; if (size + s > 150000) flush(); cur.push(c); size += s; }
    flush();
    const doc = { id, title, type, parts, chunks: chunks.length, pages: pages.length, at: Date.now(), tagged: 0, autoType: type === 'auto' };
    this.docs().push(doc); put('libidx', this.index());
    for (const c of chunks) this.chunks.set(c.id, c); this.build();
    return doc;
  },
  async removeDoc(id) {
    const d = this.docs().find(x => x.id === id); if (!d) return;
    for (const k of d.parts) { const p = Store.mem[k]; if (p) for (const c of p.chunks) this.chunks.delete(c.id); await drop(k); }
    this.index().docs = this.docs().filter(x => x.id !== id); put('libidx', this.index()); this.build();
  },
  stats() { const t = {}; for (const c of this.chunks.values()) t[c.type] = (t[c.type] || 0) + 1; return t; }
};

/* ================= read sections ("units") and knowledge atoms ================= */
const Units = {
  loaded: false, map: new Map(),
  idx() { return Store.mem.books || (Store.mem.books = { units: [] }); },
  reset() { this.loaded = false; this.map.clear(); },
  async get(id) {
    let u = Store.mem['unit_' + id] || await kvGet('unit_' + id);
    if (!u && Store.db) { u = await cloudGet('unit_' + id); if (u) kvSet('unit_' + id, u); }
    if (u) { Store.mem['unit_' + id] = u; for (const a of u.atoms || []) this.map.set(a.id, a); }
    return u;
  },
  async loadAll() { if (this.loaded) return; for (const m of this.idx().units) await this.get(m.id); this.loaded = true; },
  atom(id) { return this.map.get(id); },
  atoms() { return [...this.map.values()]; },
  meta(id) { return this.idx().units.find(u => u.id === id); },
  pages(u) { return u.from ? (u.to && u.to !== u.from ? `tr. ${u.from}–${u.to}` : `tr. ${u.from}`) : ''; },
  /** Turn a read section into a digest, atoms, a quiz and flashcards. */
  async create({ book, bookTitle, title, text, from, to }, onStatus) {
    const id = uid('u'), body = text.slice(0, 28000), cut = text.length > 28000;
    onStatus && onStatus(AIN() + ' đang đọc phần này và cắt thành hạt kiến thức, khoảng 30–90 giây…');
    const prompt = `You are an IELTS tutor turning a section the learner has just read into lessons they will remember for a long time.
${learnerBrief()}
Book: "${bookTitle}". Section: "${title}"${from ? ` (pages ${from}${to && to !== from ? '-' + to : ''})` : ''}.
TEXT OF THE SECTION (markers like [p. 12] show page numbers):
"""${body}"""

Do this:
1. "summary": 5-8 sentences in Vietnamese: what this section teaches and how it helps IELTS Writing.
2. "points": 3-7 key points, each {"text":"...","page":12}.
3. "atoms": break the section into its smallest learnable pieces (6 to 14). Each atom is ONE rule, ONE sentence structure, ONE vocabulary item or collocation group, ONE idea or argument, or ONE writing skill:
{"kind":"grammar|structure|vocab|idea|skill","title":"short name","gp":"one of ${GP.map(g => g.id).join(', ')} or empty","explain":"the simplest possible explanation, 2-3 sentences","steps":["the point broken down into 2-4 tiny steps the learner can check one by one"],"example":"a sentence quoted word for word from the text","page":12,"wrong":"the typical wrong version a Vietnamese learner writes, or empty","ielts":"how to use it in IELTS Writing, with one example sentence","life":"how to use it in everyday writing (message, email, diary), with one example sentence"}
4. "quiz": 5 multiple-choice questions on the most important atoms: {"q":"...","options":["","","",""],"answer":0,"why":"short reason","atom":0}, where "atom" is the index of the atom it checks.
5. "cards": one flashcard per atom: {"atom":0,"front":"a question or a wrong sentence to fix","back":"the answer with a one-line reason"}.
Take examples from the text. If you add general knowledge, put (kiến thức chung) after it. Use "page": 0 when the text has no page markers.
Reply with only JSON: {"summary":"","points":[],"atoms":[],"quiz":[],"cards":[]}`;
    const r = await ai(prompt, { cache: false });
    const S = v => String(v ?? '').slice(0, 700), N = v => Math.max(0, parseInt(v, 10) || 0);
    const atoms = (Array.isArray(r && r.atoms) ? r.atoms : []).filter(a => a && a.title && a.explain).slice(0, 16).map((a, i) => ({ id: id + '-' + i, unit: id, book, kind: ATOMKIND[a.kind] ? a.kind : 'structure', title: S(a.title).slice(0, 90), gp: GPBY[a.gp] ? a.gp : '', explain: S(a.explain), steps: (Array.isArray(a.steps) ? a.steps : []).slice(0, 5).map(S), example: S(a.example), page: N(a.page), wrong: S(a.wrong), ielts: S(a.ielts), life: S(a.life) }));
    if (!atoms.length) throw { code: 'invalid_json' };
    const quiz = (Array.isArray(r.quiz) ? r.quiz : []).filter(q => q && q.q && Array.isArray(q.options) && q.options.length >= 2).slice(0, 6).map(q => ({ q: S(q.q), options: q.options.slice(0, 5).map(S), answer: clamp(N(q.answer), 0, q.options.length - 1), why: S(q.why), atom: atoms[N(q.atom)] ? atoms[N(q.atom)].id : '' }));
    const unit = { id, book, bookTitle, title, from, to, text: text.slice(0, 60000), cut, summary: S(r.summary).slice(0, 1500), points: (Array.isArray(r.points) ? r.points : []).slice(0, 8).map(p => ({ text: S(p && p.text), page: N(p && p.page) })), atoms, quiz, at: Date.now() };
    put('unit_' + id, unit, 1500); Store.mem['unit_' + id] = unit; for (const a of atoms) this.map.set(a.id, a);
    this.idx().units.push({ id, book, bookTitle, title, from, to, at: unit.at, atoms: atoms.length }); put('books', this.idx());
    let n = 0; for (const c of (Array.isArray(r.cards) ? r.cards : [])) { const a = atoms[N(c && c.atom)]; if (a && addCard({ front: c.front, back: c.back, atom: a.id, gp: a.gp, page: a.page })) n++; }
    if (n) saveCards();
    return unit;
  },
  /** Pre-make the exercises of all 7 rungs, so the offline copy can practise without AI. */
  readyCount(atoms) { return (atoms || this.atoms()).filter(a => Store.mem['ready:' + a.id]).length; },
  async isReady(a) { if (Store.mem['ready:' + a.id]) return true; const r = await kvGet('ex:' + a.id + ':7'); if (r) Store.mem['ready:' + a.id] = 1; return !!r; },
  async prepAtom(a) {
    const r = await ai(`${learnerBrief()}\nKnowledge point from the learner's own book${a.page ? ' (page ' + a.page + ')' : ''}: "${a.title}".\nExplanation: ${a.explain}\nSteps: ${a.steps.join(' / ')}\nExample from the book: ${a.example}\nTypical mistake: ${a.wrong || 'n/a'}\nMake exercises for ALL 7 levels of this point, 3 items per level, following each level's spec:\n${RUNGS.map(x => `Level ${x.n} "${x.name}": ${x.spec}`).join('\n')}\nKeep them strictly about this point. Use contexts from the learner's interests and life when natural. Instructions to the learner in Vietnamese; English sentences in English. For every item give a clear model "answer" and a short Vietnamese "explain", because the learner will check their own answers offline.\nReply with only JSON: {"levels":{"1":[{"q":"","options":["",""],"answer":"","explain":""}],"2":[],"3":[],"4":[],"5":[],"6":[],"7":[]}}`, { cache: false });
    const L = (r && r.levels) || {}; let n = 0;
    for (const x of RUNGS) {
      const items = (Array.isArray(L[x.n]) ? L[x.n] : []).filter(i => i && i.q && i.answer).slice(0, 4).map(i => ({ q: String(i.q).slice(0, 700), options: Array.isArray(i.options) ? i.options.slice(0, 5).map(String) : [], answer: String(i.answer).slice(0, 700), explain: String(i.explain || '').slice(0, 500) }));
      if (x.n === 1) items.forEach(i => { if (!i.options.includes(i.answer)) i.options.push(i.answer); });
      if (items.length) { const k = 'ex:' + a.id + ':' + x.n; Store.mem[k] = { items }; await kvSet(k, { items }); n++; }
    }
    if (n >= 6) Store.mem['ready:' + a.id] = 1;
    return n;
  },
  async prepAll(atoms, onStatus, job) {
    let done = 0; const list = [];
    for (const a of atoms) if (!(await this.isReady(a))) list.push(a);
    for (const a of list) { if (job && job.stop) break; onStatus && onStatus(`Đang soạn sẵn bài cho bản offline: ${++done}/${list.length} (${a.title})`); try { await this.prepAtom(a); } catch (e) { const m = aiErr(e); if (m) toast(m); break; } }
    return list.length;
  },
  async remove(id) {
    const u = await this.get(id); if (u) for (const a of u.atoms || []) this.map.delete(a.id);
    this.idx().units = this.idx().units.filter(x => x.id !== id); put('books', this.idx()); await drop('unit_' + id);
  },
  progress(u) { const at = u.atoms || []; if (!at.length) return { known: 0, own: 0, n: 0 }; let known = 0, own = 0; for (const a of at) { const l = atomLevel(a.id); if (l === 'known' || l === 'own') known++; if (l === 'own') own++; } return { known, own, n: at.length }; },
  /** Sentences for dictation from what the learner read. */
  async sentences(unitId) {
    await this.loadAll(); const out = [];
    const list = unitId ? [Store.mem['unit_' + unitId]].filter(Boolean) : this.idx().units.map(m => Store.mem['unit_' + m.id]).filter(Boolean);
    for (const u of list) for (const s of u.text.replace(/\[p\. \d+\]/g, ' ').replace(/\s+/g, ' ').match(/[A-Z][^.!?]{20,}[.!?]/g) || []) { const n = wc(s); if (n >= 8 && n <= 34 && !/\d{3,}|https?:/.test(s)) out.push({ en: s.trim(), unit: u.id, label: u.title }); }
    return out;
  }
};
const levelChip = id => { const l = atomLevel(id); return `<span class="chip" style="${l === 'own' ? 'background:var(--blue);color:var(--onblue)' : l === 'known' ? 'outline:1.5px solid var(--blue)' : ''}">${LEVEL[l]}</span>`; };
const pageTag = p => p ? `<span class="small">(tr. ${esc(p)})</span>` : '';

/* ================= books view ================= */
let OPENUNIT = null;
View['sach'] = async function (el, params = {}) {
  OPENUNIT = params.unit || null;
  await Lib.loadAll(); await Units.loadAll();
  if (OPENUNIT && Units.meta(OPENUNIT)) return unitView(el, OPENUNIT);
  OPENUNIT = null;
  const books = Lib.docs(), units = Units.idx().units.slice().reverse();
  el.innerHTML = `<header class="head"><h1>Sách của tao</h1><p>Đọc xong phần nào thì đánh dấu phần đó. App cắt nó thành từng hạt kiến thức nhỏ nhất, kiểm tra nhanh, rồi ra bài luyện từ dễ đến khó để nhớ lâu và dùng được.</p></header>
  <div class="cols"><div>
  <section class="sheet"><h2>Vừa đọc xong phần nào?</h2>
    <label>Phần đó nằm ở đâu<select id="uSrc">${books.map(b => `<option value="b:${esc(b.id)}">Sách đã nạp: ${esc(b.title)}</option>`).join('')}${SAMPLE ? '<option value="photo">Sách giấy: chụp ảnh các trang</option>' : ''}<option value="paste">Dán chữ</option></select></label>
    <div id="uPages" class="grid2" style="margin-top:12px"><label id="uFromL">Từ trang<input type="number" id="uFrom" min="1"></label><label id="uToL">Đến trang<input type="number" id="uTo" min="1"></label></div>
    <div id="uPhoto" hidden style="margin-top:12px"><div class="grid2"><label>Tên sách<input type="text" id="uPBook" placeholder="Ví dụ: Grammar for IELTS"></label><label>Trang đầu tiên là trang số<input type="number" id="uPStart" min="1" value="1"></label></div><label style="margin-top:10px">Ảnh các trang (tối đa 20, theo thứ tự trang)<input type="file" id="uPFiles" accept="image/*" multiple></label></div>
    <div id="uPaste" hidden style="margin-top:12px"><label>Tên sách hoặc nguồn<input type="text" id="uTBook"></label><label style="margin-top:10px">Nội dung đã đọc<textarea id="uText" rows="7"></textarea></label></div>
    <label style="margin-top:12px">Tên phần<input type="text" id="uTitle" placeholder="Ví dụ: Chương 3 – Relative clauses"></label>
    ${!SAMPLE && OFFLINE ? `<p class="small" style="margin-top:12px">Chưa có AI lúc này (mất mạng hoặc chưa cài key): phần này được lưu lại, có AI là app tự soạn thành bài.${pendingCount() ? ' Đang chờ: ' + (G().pending || []).filter(x => x.kind === 'unit').map(x => esc(x.title)).join(', ') + '.' : ''}</p>` : ''}<div class="row" style="margin-top:14px"><button class="red" id="uGo">${!SAMPLE && OFFLINE ? 'Lưu phần này' : 'Soạn bài từ phần này'}</button><span class="small">Mỗi lần nên đánh dấu một phần vừa phải, khoảng 5–20 trang.</span></div>
    <div id="uStatus" style="margin-top:12px"></div>
  </section>
  <section class="sheet flat"><h2>Thêm sách vào kệ</h2><p class="small">PDF, Word (.docx), .txt. App lưu chữ của sách, lần sau chỉ cần chọn trang đã đọc. PDF scan thì dùng cách chụp ảnh trang ở trên.</p><div class="row"><label class="btn pri" style="position:relative">Chọn file sách<input type="file" id="bFile" multiple accept=".pdf,.docx,.txt,.md" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label></div><div id="bStatus" style="margin-top:10px"></div>
  ${books.length ? `<ul class="list">${books.map(b => `<li class="row" style="justify-content:space-between"><span><b>${esc(b.title)}</b> <span class="small">${b.pages > 1 ? b.pages + ' trang' : b.chunks + ' đoạn'}</span></span><button data-bdel="${esc(b.id)}">Xoá</button></li>`).join('')}</ul>` : ''}</section></div>
  <aside><section class="sheet flat"><h2>Các phần đã đọc</h2>${units.length ? `<ul class="list">${units.map(m => { const u = Store.mem['unit_' + m.id], pr = u ? Units.progress(u) : { known: 0, n: m.atoms }; return `<li><b>${esc(m.title)}</b><div class="small">${esc(m.bookTitle)} ${esc(Units.pages(m))} · ${fmtDate(m.at)}</div><div class="small" style="margin-top:6px">${pr.known}/${pr.n} hạt đã nhớ</div>${meter(pr.n ? pr.known / pr.n * 100 : 0)}<div class="row" style="margin-top:8px"><button class="pri" data-go="sach" data-p='${esc(JSON.stringify({ unit: m.id }))}'>Mở</button><button class="ghost" data-go="hat" data-p='${esc(JSON.stringify({ unit: m.id }))}'>Luyện</button></div></li>`; }).join('')}</ul>` : '<p class="empty">Chưa có phần nào. Đọc một chương rồi đánh dấu ở bên trái.</p>'}</section></aside></div>`;
  const src = $('#uSrc'), setMode = () => {
    const v = src.value, b = v.startsWith('b:') ? Lib.docs().find(x => x.id === v.slice(2)) : null;
    $('#uPages').hidden = !b; $('#uPhoto').hidden = v !== 'photo'; $('#uPaste').hidden = v !== 'paste';
    if (b) { const paged = b.pages > 1; $('#uFromL').firstChild.textContent = paged ? 'Từ trang' : 'Từ đoạn'; $('#uToL').firstChild.textContent = paged ? `Đến trang (sách có ${b.pages} trang)` : `Đến đoạn (có ${b.chunks} đoạn)`; }
  };
  src.onchange = setMode; setMode();
  const status = t => { $('#uStatus').innerHTML = t ? busyHTML(t) : ''; };
  $('#uGo').onclick = async () => {
    const v = src.value, title = $('#uTitle').value.trim();
    if (!SAMPLE && !OFFLINE) { toast(aiErr({ code: 'no_ai' })); return; }
    if (!SAMPLE && v === 'photo') { toast(aiErr({ code: 'no_ai' })); return; }
    try {
      let text = '', bookTitle = '', book = '', from = 0, to = 0;
      if (v.startsWith('b:')) {
        const b = Lib.docs().find(x => x.id === v.slice(2)); from = parseInt($('#uFrom').value, 10); to = parseInt($('#uTo').value, 10) || from;
        if (!from) { toast('Nhập trang bắt đầu.'); return; } if (to < from) [from, to] = [to, from];
        const paged = b.pages > 1, ch = [...Lib.chunks.values()].filter(c => c.doc === b.id && (paged ? c.page >= from && c.page <= to : c.n + 1 >= from && c.n + 1 <= to)).sort((x, y) => x.n - y.n);
        if (!ch.length) { toast('Không có chữ ở khoảng trang này.'); return; }
        text = ch.map(c => (c.page ? `[p. ${c.page}] ` : '') + c.text).join('\n\n'); bookTitle = b.title; book = b.id; if (!paged) { from = 0; to = 0; }
      } else if (v === 'photo') {
        const files = [...$('#uPFiles').files].slice(0, 20), start = parseInt($('#uPStart').value, 10) || 1; bookTitle = $('#uPBook').value.trim() || 'Sách giấy';
        if (!files.length) { toast('Chọn ảnh các trang.'); return; }
        const parts = [];
        for (let i = 0; i < files.length; i++) { status(`${AIN()} đang đọc chữ ảnh ${i + 1}/${files.length}…`); const t = await ai('This image is a page of an English study book. Transcribe all of its text exactly, keeping paragraph breaks as blank lines. Reply with only the transcribed text.', { json: false, images: [files[i]] }); parts.push(`[p. ${start + i}] ${t}`); }
        text = parts.join('\n\n'); from = start; to = start + files.length - 1; book = 'paper';
      } else { text = $('#uText').value.trim(); bookTitle = $('#uTBook').value.trim() || 'Ghi chú'; book = 'paste'; if (wc(text) < 30) { toast('Dán ít nhất một đoạn văn.'); return; } }
      $('#uGo').disabled = true;
      if (!SAMPLE) {
        const pid = uid('p'); const data = { book, bookTitle, title: title || bookTitle + (from ? ' ' + Units.pages({ from, to }) : ''), text: text.slice(0, 60000), from, to };
        Store.mem['pend_' + pid] = data; await kvSet('pend_' + pid, data); addPending({ id: pid, kind: 'unit', title: data.title });
        toast('Đã lưu phần này. Có AI là app soạn bài (Hôm nay → Xử lý ngay).'); return View['sach'](el);
      }
      const u = await Units.create({ book, bookTitle, title: title || bookTitle + (from ? ' ' + Units.pages({ from, to }) : ''), text, from, to }, status);
      toast(`Đã cắt thành ${u.atoms.length} hạt kiến thức.`); go('sach', { unit: u.id });
      if (P().autoPrep !== false) Units.prepAll(u.atoms, null, null).then(() => toast('Đã soạn sẵn bài 7 bậc để học cả khi mất mạng.'));
    } catch (e) { status(''); toast(aiErr(e) || (e && e.message) || 'Không soạn được bài.'); $('#uGo').disabled = false; }
  };
  $('#bFile').onchange = async () => {
    const files = [...$('#bFile').files]; $('#bFile').value = ''; const st = t => { $('#bStatus').innerHTML = t ? busyHTML(t) : ''; };
    for (const f of files) { try { const r = await Lib.readFile(f, st); if (r.scanned) { toast(`"${f.name}" là PDF scan: dùng cách chụp ảnh trang.`); continue; } const d = await Lib.addDoc({ title: f.name.replace(/\.[^.]+$/, '').slice(0, 80), type: 'book', pages: r.pages }); toast(`Đã thêm "${d.title}".`); } catch (e) { toast(e.message || 'Không đọc được file.'); } }
    st(''); View['sach'](el);
  };
  el.querySelectorAll('[data-bdel]').forEach(b => b.onclick = async () => { if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Bấm lần nữa để xoá'; return; } await Lib.removeDoc(b.dataset.bdel); View['sach'](el); });
};
async function unitView(el, id) {
  const u = await Units.get(id); if (!u) { OPENUNIT = null; return View['sach'](el); }
  const pr = Units.progress(u);
  el.innerHTML = `<header class="head"><h1>${esc(u.title)}</h1><p>${esc(u.bookTitle)} ${esc(Units.pages(u))} · đọc ngày ${fmtDate(u.at)} · ${pr.known}/${pr.n} hạt đã nhớ, ${pr.own} hạt đã dùng được trong bài viết.</p></header>
  <div class="cols"><div>
    <section class="sheet"><div class="row" style="justify-content:space-between"><h2>Bản đọc nhanh</h2><div class="row" style="gap:6px">${askBtn({ kind: 'unit', id: u.id }, 'Hỏi gia sư về phần này')}<button class="ghost" data-go="sach" data-p='{"list":1}'>Về danh sách</button></div></div>
      <p>${citeHTML(u.summary, [])}</p>${u.cut ? '<p class="small">Phần này dài, AI chỉ đọc khoảng 28.000 ký tự đầu. Lần sau nên đánh dấu phần ngắn hơn.</p>' : ''}
      <h3>Điểm chính</h3><ul>${u.points.map(p => `<li>${esc(p.text)} ${pageTag(p.page)}</li>`).join('')}</ul>
      <h3>Các hạt kiến thức</h3><ul class="list">${u.atoms.map(a => `<li><div class="row" style="justify-content:space-between"><span><span class="chip">${esc(ATOMKIND[a.kind])}</span> <b>${esc(a.title)}</b></span>${levelChip(a.id)}</div>
        <p>${citeHTML(a.explain, [])}</p>${a.steps.length ? `<ol class="small" style="margin:4px 0 8px">${a.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
        ${a.example ? `<p><span class="ok">Trong sách:</span> “${esc(a.example)}” ${pageTag(a.page)}</p>` : ''}${a.wrong ? `<p><span class="bad">Hay sai:</span> <del class="muted">${esc(a.wrong)}</del></p>` : ''}
        <details><summary class="small">Dùng trong IELTS và đời sống</summary>${a.ielts ? `<p><b>IELTS:</b> ${citeHTML(a.ielts, [])}</p>` : ''}${a.life ? `<p><b>Đời sống:</b> ${citeHTML(a.life, [])}</p>` : ''}</details>
        <div class="row" style="margin-top:8px"><button class="pri" data-go="hat" data-p='${esc(JSON.stringify({ atom: a.id }))}'>Luyện hạt này</button>${askBtn({ kind: 'atom', id: a.id }, 'Hỏi gia sư')}</div></li>`).join('')}</ul>
    </section></div>
  <aside><section class="sheet flat"><h2>Kiểm tra nhanh</h2><p class="small">Làm ngay sau khi đọc để nhớ lâu hơn đọc lại.</p><ol class="list" id="qz">${u.quiz.map((q, i) => `<li><p style="margin:0 0 6px">${esc(q.q)}</p>${q.options.map((o, j) => `<label style="display:flex;gap:8px;align-items:center;color:var(--ink);font-size:14.5px;min-height:34px"><input type="radio" name="qz${i}" value="${j}"> ${esc(o)}</label>`).join('')}<div class="fb small"></div></li>`).join('')}</ol>
    <div class="row" style="margin-top:10px"><button class="pri" id="qzGo">Nộp</button></div><div id="qzRes"></div>
    <h3>Làm gì tiếp</h3><div class="row"><button class="red" data-go="hat" data-p='${esc(JSON.stringify({ unit: u.id }))}'>Luyện cả phần</button><button class="ghost" data-go="chep" data-p='${esc(JSON.stringify({ unit: u.id }))}'>Chép chính tả từ phần này</button></div>
    <h3>Xoá phần này</h3><p class="small">Thẻ ôn đã tạo vẫn được giữ.</p><button id="uDel">Xoá phần này</button></section></aside></div>`;
  $('#qzGo').onclick = () => {
    let ok = 0; u.quiz.forEach((q, i) => { const v = el.querySelector(`input[name=qz${i}]:checked`), right = v && +v.value === q.answer; if (right) ok++; if (q.atom && v) bumpAtom(q.atom, right); el.querySelectorAll('#qz .fb')[i].innerHTML = `<span class="${right ? 'ok' : 'bad'}">${right ? 'Đúng.' : 'Đáp án: ' + esc(q.options[q.answer])}</span> ${esc(q.why)}`; });
    saveG(); $('#qzRes').innerHTML = `<p><b>${ok}/${u.quiz.length}</b> câu đúng.</p>`; $('#qzGo').disabled = true;
  };
  $('#uDel').onclick = async () => { const b = $('#uDel'); if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Bấm lần nữa để xoá'; return; } await Units.remove(u.id); OPENUNIT = null; toast('Đã xoá phần này.'); View['sach'](el); };
}

/* ================= topic map from the learner's interests ================= */
View['chu-de'] = async function (el, params = {}) {
  const a = P().about, T = Store.mem.topics || { list: [], details: {} };
  el.innerHTML = `<header class="head"><h1>Chủ đề của tao</h1><p>App nối sở thích và cuộc sống của mày vào các chủ đề IELTS hay ra. Mỗi chủ đề có kho ý của riêng mày, từ vựng và một đoạn mẫu viết về chính sở thích đó, nên dễ nhớ và dễ dùng lại khi viết.</p></header>
  <div class="cols"><div id="tMain"></div>
  <aside><section class="sheet flat"><h2>Về tao</h2><p class="small">Viết càng cụ thể càng tốt. Gia sư AI dùng phần này để chọn ví dụ, ngữ cảnh bài tập và đề viết.</p>
    <label>Sở thích<textarea id="aInt" rows="3" placeholder="Ví dụ: bóng đá, nấu ăn, chơi game chiến thuật, xem phim tài liệu">${esc(a.interests)}</textarea></label>
    <label style="margin-top:8px">Công việc / học<textarea id="aWork" rows="2">${esc(a.work)}</textarea></label>
    <label style="margin-top:8px">Cuộc sống (sống ở đâu, gia đình, thói quen…)<textarea id="aLife" rows="2">${esc(a.life)}</textarea></label>
    <label style="margin-top:8px">Mục tiêu (vì sao thi IELTS, dự định…)<textarea id="aGoals" rows="2">${esc(a.goals)}</textarea></label>
    <div class="row" style="margin-top:10px"><button class="pri" id="tGen">${T.list.length ? 'Tạo lại bản đồ chủ đề' : 'Tạo bản đồ chủ đề'}</button></div></section></aside></div>`;
  const saveAbout = () => { P().about = { interests: $('#aInt').value.slice(0, 600), work: $('#aWork').value.slice(0, 400), life: $('#aLife').value.slice(0, 400), goals: $('#aGoals').value.slice(0, 400) }; saveP(); };
  let t; el.querySelector('aside').oninput = () => { clearTimeout(t); t = setTimeout(saveAbout, 700); };
  const main = $('#tMain');
  const renderList = () => {
    const T = Store.mem.topics || { list: [], details: {} };
    main.innerHTML = T.list.length ? `<section class="sheet"><h2>Bản đồ chủ đề</h2><ul class="list">${T.list.map((x, i) => `<li><div class="row" style="justify-content:space-between"><b style="font-size:17px">${esc(x.name)}</b>${T.details[x.name] ? '<span class="chip">đã có kho ý</span>' : ''}</div><p>${esc(x.why)}</p>${x.angles.length ? `<div class="small">Góc khai thác: ${x.angles.map(esc).join(' · ')}</div>` : ''}<div class="row" style="margin-top:8px"><button class="pri" data-topic="${i}">Mở kho ý</button><button class="ghost" data-go="viet" data-p='${esc(JSON.stringify({ topic: x.name }))}'>Viết bài chủ đề này</button></div></li>`).join('')}</ul></section>` : `<section class="sheet"><p class="empty">Điền phần "Về tao" bên phải rồi bấm Tạo bản đồ chủ đề.</p></section>`;
    main.onclick = e => { const b = e.target.closest('[data-topic]'); if (b) openTopic(+b.dataset.topic); };
  };
  const openTopic = async i => {
    const T = Store.mem.topics, x = T.list[i]; let d = T.details[x.name];
    if (!d) {
      if (!SAMPLE) { toast(aiErr({ code: 'no_ai' })); return; }
      main.innerHTML = `<section class="sheet"><h2>${esc(x.name)}</h2>${busyHTML(AIN() + ' đang dựng kho ý cho chủ đề này…')}</section>`;
      try {
        const r = await ai(`${learnerBrief()}\nIELTS topic: "${x.name}". How it links to the learner: ${x.why}. Angles: ${x.angles.join('; ')}.\nBuild the learner's personal idea bank for this topic, using their own interests and life wherever possible. Reply with only JSON: {"ideas":[{"point":"an argument usable in Task 2, in English","example":"a concrete example drawn from the learner's interests or life, in English","vi":"one-line Vietnamese gloss"}],"vocab":[{"en":"word or collocation","vi":"Vietnamese meaning","example":"example sentence about the learner's interest"}],"model":"a band 8 Task 2 body paragraph (120-160 words) on this topic built around the learner's interest","questions":["two realistic IELTS Task 2 questions on this topic"]}. 5-6 ideas, 10-12 vocab items.`, { cache: false });
        d = { ideas: (r.ideas || []).slice(0, 8).map(o => ({ point: String(o.point || ''), example: String(o.example || ''), vi: String(o.vi || '') })), vocab: (r.vocab || []).slice(0, 14).map(o => ({ en: String(o.en || ''), vi: String(o.vi || ''), example: String(o.example || '') })), model: String(r.model || ''), questions: (r.questions || []).slice(0, 3).map(String) };
        T.details[x.name] = d; put('topics', T);
      } catch (e) { main.innerHTML = `<section class="sheet"><p>${esc(aiErr(e))}</p></section>`; return; }
    }
    main.innerHTML = `<section class="sheet"><div class="row" style="justify-content:space-between"><h2>${esc(x.name)}</h2><button class="ghost" id="tBack">Về bản đồ</button></div><p class="small">${esc(x.why)}</p>
      <h3>Kho ý của mày</h3><ul class="list">${d.ideas.map(o => `<li><b>${esc(o.point)}</b><div>${esc(o.example)}</div><div class="small">${esc(o.vi)}</div></li>`).join('')}</ul>
      <h3>Từ vựng</h3><table><thead><tr><th>Từ, cụm từ</th><th>Nghĩa</th><th>Ví dụ</th></tr></thead><tbody>${d.vocab.map(v => `<tr><td><b>${esc(v.en)}</b></td><td>${esc(v.vi)}</td><td class="small">${esc(v.example)}</td></tr>`).join('')}</tbody></table>
      <h3>Đoạn mẫu band 8</h3><p style="line-height:1.8">${esc(d.model)}</p>
      <h3>Đề luyện</h3><ul>${d.questions.map(q => `<li>${esc(q)}</li>`).join('')}</ul>
      <div class="row"><button class="red" data-go="viet" data-p='${esc(JSON.stringify({ topic: x.name }))}'>Viết bài chủ đề này</button><button class="ghost" data-go="chep" data-p='${esc(JSON.stringify({ topic: x.name }))}'>Chép chính tả chủ đề này</button><button class="ghost" id="tCards">Thêm từ vựng vào thẻ ôn</button></div></section>`;
    $('#tBack').onclick = renderList;
    $('#tCards').onclick = () => { let n = 0; for (const v of d.vocab) if (addCard({ front: `${v.vi} (chủ đề ${x.name})`, back: `${v.en} · ${v.example}` })) n++; if (n) saveCards(); toast(n ? `Đã thêm ${n} thẻ.` : 'Các thẻ này đã có.'); };
  };
  $('#tGen').onclick = async () => {
    saveAbout(); const a = P().about; if (!a.interests.trim()) { toast('Điền ít nhất phần sở thích.'); return; }
    if (!SAMPLE) { toast(aiErr({ code: 'no_ai' })); return; }
    main.innerHTML = `<section class="sheet">${busyHTML(AIN() + ' đang nối sở thích của mày vào các chủ đề IELTS…')}</section>`;
    try {
      const r = await ai(`${learnerBrief()}\nMap this learner's interests and life onto the IELTS Writing Task 2 topics examiners use most (education, technology, environment, health, work, cities and housing, crime and law, media and advertising, globalisation and culture, government and economy, family and society, sport and leisure, travel and tourism). Pick the 8-10 topics where the learner's own life gives them the most to say. Reply with only JSON: {"topics":[{"name":"Education","why":"one sentence in Vietnamese on how this topic links to the learner's own interests or life","angles":["3 short angles in English the learner can write about from their own experience"]}]}`, { cache: false });
      const list = (r.topics || []).filter(x => x && x.name).slice(0, 12).map(x => ({ name: String(x.name).slice(0, 60), why: String(x.why || ''), angles: (x.angles || []).slice(0, 4).map(String) }));
      if (!list.length) throw { code: 'invalid_json' };
      put('topics', { list, details: {} }); renderList();
    } catch (e) { main.innerHTML = `<section class="sheet"><p>${esc(aiErr(e))}</p></section>`; }
  };
  renderList();
  if (params.topic) { const i = (Store.mem.topics || { list: [] }).list.findIndex(x => x.name === params.topic); if (i >= 0) openTopic(i); }
};
