'use strict';
/* ================= shared helpers ================= */
const normS = s => String(s || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
const fixErrs = (a, max = 15) => (Array.isArray(a) ? a : []).slice(0, max).map(e => ({ code: ERR[e && e.code] ? String(e.code) : 'WC', quote: String(e && (e.quote || e.wrong) || ''), fix: String(e && (e.fix || e.right) || ''), why: String(e && (e.why || e.explain) || '') }));
const errListHTML = errs => errs.length ? `<ul class="list">${errs.map(e => `<li><span class="chip code">${esc(e.code)}</span> <span class="small">${esc(ERR[e.code] || '')}</span><div style="margin-top:4px">${e.quote ? `<del class="muted">${esc(e.quote)}</del>` : ''}${e.quote && e.fix ? ' → ' : ''}${e.fix ? `<b>${esc(e.fix)}</b>` : ''}</div>${e.why ? `<div class="small">${esc(e.why)}</div>` : ''}</li>`).join('')}</ul>` : '<p class="ok">Không có lỗi.</p>';
function checkDictStep() { if (dayCount('dict') >= 10 && !stepDone('dict')) { markStep('dict'); toast('Xong 10 câu chép chính tả hôm nay.'); } }


/* ================= SRS review ================= */
let RQ = null;
View['on-the'] = function (el) {
  const due = dueCards(), d30 = Object.entries(G().days).filter(([d]) => Date.parse(d) > Date.now() - 30 * 864e5).reduce((a, [, x]) => { if (x.cards) { a.n += x.cards.n; a.ok += x.cards.ok; } return a; }, { n: 0, ok: 0 });
  el.innerHTML = `<header class="head"><h1>Ôn thẻ</h1><p>Thẻ hỏi trước, đáp án sau. Lịch ôn tự giãn ra khi mày nhớ, và rút ngắn lại khi quên.</p></header>
  <div class="cols"><div><section class="sheet" id="rBox"></section></div>
  <aside><section class="sheet flat"><h2>Bộ thẻ</h2><div class="stat"><div><b>${due.length}</b><span>đến hạn</span></div><div><b>${CARDS.length}</b><span>tổng số thẻ</span></div><div><b>${d30.n ? pct(d30.ok / d30.n) : '–'}</b><span>nhớ đúng, 30 ngày</span></div></div>
  <h3>Thêm thẻ</h3><label>Mặt trước<textarea id="nF" rows="2"></textarea></label><label style="margin-top:8px">Mặt sau<textarea id="nB" rows="2"></textarea></label><div class="row" style="margin-top:8px"><button id="nAdd">Thêm thẻ</button></div>
  <details style="margin-top:14px"><summary class="small">Xem và xoá thẻ</summary><input type="text" id="cQ" placeholder="Lọc thẻ" style="margin-top:8px"><ul class="list" id="cList"></ul></details></section></aside></div>`;
  $('#nAdd').onclick = () => { if (addCard({ front: $('#nF').value.trim(), back: $('#nB').value.trim() })) { saveCards(); $('#nF').value = $('#nB').value = ''; toast('Đã thêm thẻ.'); } else toast('Cần cả hai mặt, và không trùng thẻ cũ.'); };
  const renderList = () => { const q = normS($('#cQ').value); $('#cList').innerHTML = CARDS.filter(c => !q || normS(c.front + ' ' + c.back).includes(q)).slice(0, 60).map(c => `<li><b>${esc(c.front)}</b><div class="small">${esc(c.back)}</div><div class="row" style="margin-top:6px"><span class="small">hạn ${fmtDate(c.due)}</span><button data-cdel="${esc(c.id)}">Xoá</button></div></li>`).join('') || '<li class="muted">Không có thẻ.</li>'; };
  $('#cQ').oninput = renderList; renderList();
  $('#cList').onclick = e => { const b = e.target.closest('[data-cdel]'); if (b) { CARDS = CARDS.filter(c => c.id !== b.dataset.cdel); saveCards(); renderList(); } };
  // interleave due cards by grammar point / error code
  const groups = {}; for (const c of due.sort((a, b) => a.due - b.due)) (groups[c.gp || c.code || 'x'] = groups[c.gp || c.code || 'x'] || []).push(c);
  const q = []; const gs = Object.values(groups); while (gs.some(g => g.length)) for (const g of gs) if (g.length) q.push(g.shift());
  RQ = { q: q.slice(0, 60), i: 0, ok: 0, shown: false };
  renderCard();
};
function renderCard() {
  const box = $('#rBox'); if (!box) return;
  if (!RQ.q.length) { box.innerHTML = `<h2>Không có thẻ đến hạn</h2><p class="muted">Thẻ mới sinh ra mỗi khi mày đánh dấu một phần đã đọc, khi làm sai bài luyện, và từ lỗi trong bài viết.</p>`; if (CARDS.length && !stepDone('review')) markStep('review'); return; }
  if (RQ.i >= RQ.q.length) { box.innerHTML = `<h2>Xong ${RQ.q.length} thẻ</h2><p>Nhớ đúng ${RQ.ok}/${RQ.q.length}.</p><a class="btn pri" href="#hom-nay">Về Hôm nay</a>`; markStep('review'); return; }
  const c = RQ.q[RQ.i], at = c.atom ? Units.atom(c.atom) : null;
  box.innerHTML = `<div class="row" style="justify-content:space-between"><span class="small">Thẻ ${RQ.i + 1}/${RQ.q.length}${at ? ' · ' + esc(at.title) : c.code ? ' · ' + esc(ERR[c.code] || '') : ''}</span><span class="small">${c.type === 'fix' ? 'Sửa câu' : 'Hỏi nhanh'}</span></div>
  <div class="card"><div class="front">${esc(c.front)}</div>${c.type === 'fix' ? '<textarea id="rIn" rows="2" placeholder="Viết lại câu đúng…" aria-label="Câu trả lời"></textarea>' : ''}<div id="rBack" hidden><hr style="border:0;border-top:1.5px dashed var(--line);width:100%"><div class="pen">${esc(c.back)}</div>${at ? `<div class="small">Hạt: ${esc(at.title)}${at.page ? ' · tr. ' + at.page : ''}</div>` : ''}</div></div>
  <div class="row" style="margin-top:14px;justify-content:center" id="rAct"><button class="pri" id="rShow">Hiện đáp án <kbd>Space</kbd></button></div>`;
  RQ.shown = false;
  $('#rShow').onclick = showBack;
  const inp = $('#rIn'); if (inp) { inp.focus(); inp.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); showBack(); } }; }
}
function showBack() {
  if (RQ.shown) return; RQ.shown = true; $('#rBack').hidden = false;
  $('#rAct').innerHTML = ['Quên', 'Khó', 'Nhớ', 'Dễ'].map((t, q) => `<button class="${q === 2 ? 'pri' : q === 0 ? 'red' : 'ghost'}" data-q="${q}">${t} <kbd>${q + 1}</kbd></button>`).join('');
  $('#rAct').onclick = e => { const b = e.target.closest('[data-q]'); if (b) rate(+b.dataset.q); };
}
function rate(q) { const c = RQ.q[RQ.i]; gradeCard(c, q); if (q > 0) RQ.ok++; RQ.i++; saveCards(); saveG(); renderCard(); }
document.addEventListener('keydown', e => {
  if (location.hash !== '#on-the' || !RQ || e.target.matches('textarea,input,select')) return;
  if (e.key === ' ' && !RQ.shown && RQ.i < RQ.q.length) { e.preventDefault(); showBack(); }
  else if (RQ.shown && /^[1-4]$/.test(e.key)) rate(+e.key - 1);
});


/* ================= dictation ================= */
const BUILTIN = [
  ['Online courses allow students to study at their own pace, but they require a high level of self-discipline.', 'Các khóa học trực tuyến cho phép sinh viên học theo tốc độ của riêng mình, nhưng chúng đòi hỏi tính tự giác cao.'],
  ['The rapid growth of e-learning platforms has made higher education more accessible to people in rural areas.', 'Sự phát triển nhanh chóng của các nền tảng học trực tuyến đã giúp giáo dục đại học dễ tiếp cận hơn với người dân ở vùng nông thôn.'],
  ['In some countries, university tuition fees are paid by the government rather than by individual students.', 'Ở một số quốc gia, học phí đại học do chính phủ chi trả thay vì từng sinh viên tự trả.'],
  ['If higher education were free, more young people from low-income families would be able to attend university.', 'Nếu giáo dục đại học miễn phí, sẽ có nhiều người trẻ từ các gia đình thu nhập thấp được học đại học hơn.'],
  ['Standardised tests measure a narrow range of skills and fail to reflect a student\'s true potential.', 'Các bài kiểm tra chuẩn hóa chỉ đo một phạm vi kỹ năng hẹp và không phản ánh được tiềm năng thực sự của học sinh.'],
  ['Exams have been criticised for rewarding memorisation rather than critical thinking.', 'Các kỳ thi bị chỉ trích vì đề cao việc học thuộc lòng thay vì tư duy phản biện.'],
  ['Although technology can enhance learning, it should never be used as a substitute for a qualified teacher.', 'Mặc dù công nghệ có thể nâng cao hiệu quả học tập, nó không bao giờ nên được dùng để thay thế một giáo viên có chuyên môn.'],
  ['The use of smartphones in class has been banned in a number of schools across Europe.', 'Việc sử dụng điện thoại thông minh trong lớp đã bị cấm ở một số trường học trên khắp châu Âu.'],
  ['The proportion of households with internet access rose steadily, reaching almost 90 per cent by 2020.', 'Tỷ lệ hộ gia đình có truy cập internet tăng đều đặn, đạt gần 90% vào năm 2020.'],
  ['Spending on healthcare was considerably higher than expenditure on education throughout the period.', 'Chi tiêu cho y tế cao hơn đáng kể so với chi tiêu cho giáo dục trong suốt giai đoạn này.'],
  ['Governments should invest more in public transport in order to reduce traffic congestion in major cities.', 'Chính phủ nên đầu tư nhiều hơn vào giao thông công cộng để giảm ùn tắc giao thông ở các thành phố lớn.'],
  ['Studying abroad not only broadens students\' horizons but also improves their employment prospects.', 'Du học không chỉ mở rộng tầm nhìn của sinh viên mà còn cải thiện triển vọng việc làm của họ.']
].map(([en, vi], i) => ({ id: 'b' + i, en, vi }));
/* --- dictation grader (word alignment) --- */
const D_ART = new Set(['a', 'an', 'the']), D_PREP = new Set('in on at to for of with by from about into through throughout across between among during before after over under without within towards against upon via beyond despite as like since until'.split(' ')), D_AUX = new Set('is are was were be been being am has have had do does did will would can could may might should must shall'.split(' '));
const dNorm = t => t.toLowerCase().replace(/[’‘]/g, "'").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
const dToks = s => String(s).replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[—–]/g, ' ').split(/\s+/).filter(t => dNorm(t));
const dStrip = t => t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9']+$/g, '').replace(/'+$/, '');
function dKey(w) { w = dNorm(w); w = w.replace(/^(col|behavi|fav|lab|neighb|hon|hum)our/, '$1or'); if (w.length > 5) w = w.replace(/is(e|ed|es|ing|ation|ations)$/, 'iz$1').replace(/ys(e|ed|es|ing)$/, 'yz$1'); return { centre: 'center', programme: 'program', practise: 'practice', licence: 'license', judgement: 'judgment', enrol: 'enroll' }[w] || w; }
function lev(a, b) { if (a === b) return 0; const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; }
const sStem = w => w.replace(/'s$/, '').replace(/ies$/, 'y').replace(/(ss|sh|ch|x|z)es$/, '$1').replace(/([^s])s$/, '$1'), vStem = w => w.replace(/ied$/, 'y').replace(/(ing|ed|es|s|e|d)$/, '');
function dCls(o, t) {
  if (D_ART.has(o) || D_ART.has(t)) return 'ART'; if (D_PREP.has(o) && D_PREP.has(t)) return 'PREP'; if (D_AUX.has(o) && D_AUX.has(t)) return 'TNS';
  const L = Math.min(o.length, t.length) > 3; if (L && sStem(o) === sStem(t)) return 'SVA'; if (L && vStem(o) === vStem(t)) return 'TNS';
  if (lev(o, t) <= Math.max(1, Math.floor(Math.max(o.length, t.length) / 3))) return 'SP'; if (D_PREP.has(o) || D_PREP.has(t)) return 'PREP'; return 'WC';
}
function dGrade(ref, typed) {
  const O = dToks(ref), T = dToks(typed), Ok = O.map(dKey), Tk = T.map(dKey), n = O.length, m = T.length;
  const sc = (i, j) => Ok[i] === Tk[j] ? 0 : (Math.min(Ok[i].length, Tk[j].length) > 3 && (sStem(Ok[i]) === sStem(Tk[j]) || vStem(Ok[i]) === vStem(Tk[j])) ? .4 : Math.min(1.9, .3 + 1.5 * lev(Ok[i], Tk[j]) / Math.max(Ok[i].length, Tk[j].length)));
  const D = []; for (let i = 0; i <= n; i++) { D.push(new Float64Array(m + 1)); D[i][0] = i; } for (let j = 0; j <= m; j++) D[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j - 1] + sc(i - 1, j - 1), D[i - 1][j] + 1, D[i][j - 1] + 1);
  const ops = []; let i = n, j = m;
  while (i > 0 || j > 0) { if (i > 0 && j > 0 && Math.abs(D[i][j] - (D[i - 1][j - 1] + sc(i - 1, j - 1))) < 1e-9) { ops.push({ k: Ok[i - 1] === Tk[j - 1] ? 'eq' : 'sub', o: O[i - 1], t: T[j - 1] }); i--; j--; } else if (i > 0 && Math.abs(D[i][j] - (D[i - 1][j] + 1)) < 1e-9) { ops.push({ k: 'del', o: O[i - 1] }); i--; } else { ops.push({ k: 'ins', t: T[j - 1] }); j--; } }
  ops.reverse(); const errs = []; let ok = 0;
  for (const op of ops) {
    if (op.k === 'eq') { ok++; const a = dStrip(op.o), b = dStrip(op.t); if (a !== b && a.toLowerCase() === b.toLowerCase()) { op.caps = 1; errs.push({ code: 'SP', quote: b, fix: a, why: 'viết hoa' }); } }
    else if (op.k === 'sub') errs.push({ code: op.c = dCls(dKey(op.o), dKey(op.t)), quote: dStrip(op.t), fix: dStrip(op.o) });
    else if (op.k === 'del') { const w = dKey(op.o); errs.push({ code: op.c = D_ART.has(w) ? 'ART' : D_PREP.has(w) ? 'PREP' : D_AUX.has(w) ? 'TNS' : 'MISS', quote: '', fix: dStrip(op.o), why: 'thiếu từ' }); }
    else errs.push({ code: op.c = 'WC', quote: dStrip(op.t), fix: '', why: 'thừa từ' });
  }
  const pc = s => (s.match(/,/g) || []).length; if (pc(ref) !== pc(typed)) errs.push({ code: 'PUN', quote: '', fix: '', why: `dấu phẩy: câu gốc có ${pc(ref)}, bản của mày có ${pc(typed)}` });
  return { ops, errs, ok, total: n };
}
function marksHTML(ops) { return ops.map(op => op.k === 'eq' ? `<span${op.caps ? ' style="text-decoration:underline dotted var(--red) 2px"' : ''}>${esc(op.o)}</span>` : op.k === 'sub' ? `<span class="mk"><b>${esc(op.o)}</b><del>${esc(op.t)}</del></span>` : op.k === 'del' ? `<span class="mk miss"><b>${esc(op.o)}</b><i>‸</i></span>` : `<span class="mk extra"><del>${esc(op.t)}</del></span>`).join(''); }
/* --- speech --- */
let TTS = null, RATE = .85;
async function speak(text) {
  if (TTS) { try { if (window.speechSynthesis) speechSynthesis.cancel(); await TTS.speak(text, { rate: RATE, language: 'en' }); return; } catch (e) { const c = e && e.code; if (['busy', 'rate_limited', 'viewer_stopped', 'cancelled', 'stopped'].includes(c)) return; if (c === 'not_granted') TTS = null; } }
  const ss = window.speechSynthesis; if (!ss) { toast('Máy này không đọc được câu.'); return; }
  ss.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en-GB'; u.rate = RATE; const v = ss.getVoices().find(v => /en[-_]GB/i.test(v.lang)) || ss.getVoices().find(v => /^en/i.test(v.lang)); if (v) u.voice = v; ss.speak(u);
}


/* ================= knowledge atoms: 7-rung ladder ================= */
let HAT = { atom: null, rung: 0, items: null, res: {}, filter: 'recent' };
function recentUnits(n = 3) { return Units.idx().units.slice(-n).map(m => Store.mem['unit_' + m.id]).filter(Boolean); }
function filteredAtoms() {
  const f = HAT.filter, all = Units.atoms();
  if (f === 'all') return all;
  if (f.startsWith('u:')) { const u = Store.mem['unit_' + f.slice(2)]; return u ? u.atoms : []; }
  if (f.startsWith('k:')) return all.filter(a => a.kind === f.slice(2));
  if (f === 'weak') return all.filter(a => ['new', 'learning'].includes(atomLevel(a.id))).sort((a, b) => AS(a.id).m - AS(b.id).m);
  return recentUnits().flatMap(u => u.atoms);
}
function pickAtom(list) { const rank = { new: 1, learning: 0, known: 2, own: 3 }; return (list.slice().sort((a, b) => rank[atomLevel(a.id)] - rank[atomLevel(b.id)] || (AS(a.id).m - AS(b.id).m))[0] || {}).id || null; }
View['hat'] = async function (el, params = {}) {
  await Units.loadAll();
  if (params.unit) { HAT.filter = 'u:' + params.unit; if (!params.atom) HAT.atom = null; }
  if (params.atom) HAT.atom = params.atom;
  el.innerHTML = `<header class="head"><h1>Luyện kiến thức</h1><p>Mỗi hạt kiến thức có 7 bậc, từ nhận ra đến tự viết trong IELTS và đời sống. Mày tự chọn bậc; app gợi ý bậc tiếp theo dựa trên kết quả.</p></header>
  <div class="cols"><div id="hMain"></div><aside><section class="sheet flat"><h2>Các hạt</h2>
    <label>Hiện<select id="hFilter"><option value="recent">3 phần đọc gần nhất</option><option value="weak">Chưa nhớ</option><option value="all">Tất cả</option>${Object.entries(ATOMKIND).map(([k, v]) => `<option value="k:${k}">Loại: ${v}</option>`).join('')}${Units.idx().units.slice().reverse().map(m => `<option value="u:${esc(m.id)}">Phần: ${esc(m.title.slice(0, 50))}</option>`).join('')}</select></label>
    <ul class="list" id="hList"></ul></section></aside></div>`;
  $('#hFilter').value = [...$('#hFilter').options].some(o => o.value === HAT.filter) ? HAT.filter : 'recent'; HAT.filter = $('#hFilter').value;
  $('#hFilter').onchange = () => { HAT.filter = $('#hFilter').value; HAT.atom = null; View['hat'](el); };
  const list = filteredAtoms();
  if (!Units.atoms().length) { $('#hMain').innerHTML = `<section class="sheet"><h2>Chưa có hạt kiến thức nào</h2><p>Đọc một phần trong sách rồi đánh dấu ở trang Sách của tao. App sẽ cắt phần đó thành các hạt để luyện ở đây.</p><button class="red" data-go="sach">Đánh dấu phần vừa đọc</button></section>`; $('#hList').innerHTML = ''; return; }
  if (!HAT.atom || !Units.atom(HAT.atom)) HAT.atom = pickAtom(list.length ? list : Units.atoms());
  $('#hList').innerHTML = list.map(a => `<li style="${a.id === HAT.atom ? 'outline:2px solid var(--blue)' : ''}"><div class="row" style="justify-content:space-between"><b style="font-size:14.5px">${esc(a.title)}</b>${levelChip(a.id)}</div><div class="small">${esc(ATOMKIND[a.kind])} · bậc ${AS(a.id).rung || 1}/7</div>${meter(AS(a.id).m)}<div class="row" style="margin-top:6px"><button class="ghost" data-atom="${esc(a.id)}">Luyện</button></div></li>`).join('') || '<li class="muted">Không có hạt nào ở mục này.</li>';
  $('#hList').onclick = e => { const b = e.target.closest('[data-atom]'); if (b) { HAT.atom = b.dataset.atom; HAT.items = null; View['hat'](el); } };
  renderAtom();
};
function renderAtom() {
  const a = Units.atom(HAT.atom), s = AS(a.id), m = Units.meta(a.unit), box = $('#hMain');
  const rec = clamp(s.rung || 1, 1, 7); if (HAT.forAtom !== a.id) { HAT.rung = rec; HAT.items = null; HAT.forAtom = a.id; } if (!HAT.rung) HAT.rung = rec;
  box.innerHTML = `<section class="sheet"><div class="row" style="justify-content:space-between"><span><span class="chip">${esc(ATOMKIND[a.kind])}</span> ${levelChip(a.id)}</span><span class="small">${m ? esc(m.bookTitle) + (a.page ? ', tr. ' + a.page : '') : ''}</span></div>
    <h2 style="margin-top:10px">${esc(a.title)}</h2><p style="font-size:17px">${citeHTML(a.explain, [])}</p>
    ${a.steps.length ? `<h4>Chia nhỏ</h4><ol>${a.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
    ${a.example ? `<p><span class="ok">Trong sách:</span> “${esc(a.example)}”</p>` : ''}${a.wrong ? `<p><span class="bad">Hay sai:</span> <del class="muted">${esc(a.wrong)}</del></p>` : ''}
    <details ${a.kind === 'grammar' || a.kind === 'structure' ? 'open' : ''}><summary><b>Ứng dụng</b></summary>${a.ielts ? `<p><b>Trong IELTS:</b> ${citeHTML(a.ielts, [])}</p>` : ''}${a.life ? `<p><b>Trong đời sống:</b> ${citeHTML(a.life, [])}</p>` : ''}</details>
    <div class="row" style="margin-top:10px"><span class="small">Chưa hiểu? Giải thích lại kiểu:</span><button class="ghost" data-re="more">Thêm ví dụ</button><button class="ghost" data-re="viet">So với tiếng Việt</button><button class="ghost" data-re="steps">Chia nhỏ hơn nữa</button>${askBtn({ kind: 'atom', id: a.id }, 'Hỏi gia sư AI về hạt này')}</div><div id="hRe"></div>
    <h3>Chọn bậc</h3><div class="row" id="hRungs">${RUNGS.map(r => `<button class="${r.n === HAT.rung ? 'pri' : 'ghost'}" data-rung="${r.n}" title="${esc(r.desc)}">${r.n}. ${esc(r.name)}${r.n === rec && r.n !== HAT.rung ? ' ★' : ''}</button>`).join('')}</div>
    <p class="small">★ là bậc app gợi ý. ${esc(RUNGS[HAT.rung - 1].desc)}.</p>
    <div class="row"><button class="ghost" id="hEasier" ${HAT.rung <= 1 ? 'disabled' : ''}>Dễ hơn</button><button class="ghost" id="hHarder" ${HAT.rung >= 7 ? 'disabled' : ''}>Khó hơn</button><button class="ghost" id="hNew">Bài khác cùng bậc</button></div>
    <div id="hEx" style="margin-top:14px"></div></section>`;
  box.querySelector('[data-re]').parentElement.onclick = e => { const b = e.target.closest('[data-re]'); if (b) reExplainAtom(a, b.dataset.re); };
  $('#hRungs').onclick = e => { const b = e.target.closest('[data-rung]'); if (b) { HAT.rung = +b.dataset.rung; HAT.items = null; renderAtom(); } };
  $('#hEasier').onclick = () => { HAT.rung--; HAT.items = null; renderAtom(); };
  $('#hHarder').onclick = () => { HAT.rung++; HAT.items = null; renderAtom(); };
  $('#hNew').onclick = () => { HAT.items = null; loadEx(true); };
  loadEx(false);
}
async function reExplainAtom(a, kind) {
  const how = { more: 'give 4 new, varied example pairs (wrong → right) with a one-line reason each, using the learner\'s interests where natural', viet: 'explain again by contrasting Vietnamese and English step by step, with Vietnamese sentence → English sentence pairs', steps: 'break it down even further into 4-6 numbered micro-steps, each one tiny and checkable' }[kind];
  const g = G(); g.lessonPref[kind] = (g.lessonPref[kind] || 0) + 1; const top = Object.entries(g.lessonPref).sort((x, y) => y[1] - x[1])[0][0];
  P().style = { more: 'many contrasting examples', viet: 'comparison with Vietnamese', steps: 'tiny numbered steps' }[top]; saveP(); saveG();
  const box = $('#hRe'); box.innerHTML = busyHTML(AIN() + ' đang giải thích lại…');
  try { const t = await ai(`${learnerBrief()}\nThe learner did not understand this point from their book: "${a.title}". Current explanation: ${a.explain} Example from the book: ${a.example}\nExplain it again differently: ${how}. Keep it short. Plain text, no markdown headings.`, { json: false }); box.innerHTML = `<div class="list"><li>${citeHTML(t, [])}</li></div>`; }
  catch (e) { box.innerHTML = `<p class="muted">${esc(aiErr(e))}</p>`; }
}
async function loadEx(fresh) {
  const a = Units.atom(HAT.atom), r = RUNGS[HAT.rung - 1], key = 'ex:' + a.id + ':' + r.n, box = $('#hEx');
  if (fresh && !SAMPLE) { const c = Store.mem[key] || await kvGet(key); if (c && c.items) { HAT.items = shuffle(c.items); HAT.res = {}; toast('Không có AI: đang dùng lại bài đã soạn sẵn.'); return renderEx(); } }
  if (!fresh) { const c = Store.mem[key] || await kvGet(key); if (c && c.items) { HAT.items = c.items; HAT.res = {}; return renderEx(); } }
  if (!SAMPLE) { box.innerHTML = `<p class="muted">Bậc này chưa được soạn sẵn. ${esc(aiErr({ code: 'no_ai' }))}</p><p class="small">Mẹo: khi có mạng, vào Hồ sơ &amp; sao lưu bấm "Soạn sẵn bài để học khi mất mạng".</p>`; return; }
  box.innerHTML = busyHTML(`${AIN()} đang soạn bài bậc ${r.n}…`);
  try {
    const res = await ai(`${learnerBrief()}\nKnowledge point from the learner's own book${a.page ? ' (page ' + a.page + ')' : ''}: "${a.title}".\nExplanation: ${a.explain}\nSteps: ${a.steps.join(' / ')}\nExample from the book: ${a.example}\nTypical mistake: ${a.wrong || 'n/a'}\nMake 3 exercises at level ${r.n} of 7 ("${r.name}"): ${r.spec}\nKeep them strictly about this point. Use contexts from the learner's interests and life when natural. Instructions to the learner in Vietnamese; English sentences in English.\nReply with only JSON: {"items":[{"q":"the task","options":["only for level 1"],"answer":"","explain":"short reason in Vietnamese"}]}`, { cache: false });
    const items = (Array.isArray(res && res.items) ? res.items : []).filter(x => x && x.q && x.answer).slice(0, 4).map(x => ({ q: String(x.q).slice(0, 700), options: Array.isArray(x.options) ? x.options.slice(0, 5).map(String) : [], answer: String(x.answer).slice(0, 700), explain: String(x.explain || '').slice(0, 500) }));
    if (!items.length) throw { code: 'invalid_json' };
    if (r.n === 1) items.forEach(x => { if (!x.options.includes(x.answer)) x.options.push(x.answer); });
    Store.mem[key] = { items }; kvSet(key, { items }); HAT.items = items; HAT.res = {}; renderEx();
  } catch (e) { box.innerHTML = `<p class="muted">${esc(aiErr(e))}</p><button class="pri" id="hRetry">Thử lại</button>`; $('#hRetry').onclick = () => loadEx(true); }
}
function renderEx() {
  const r = HAT.rung, box = $('#hEx');
  box.innerHTML = `<ol class="list" id="hItems">${HAT.items.map((x, i) => `<li data-i="${i}"><p style="margin:0 0 8px">${esc(x.q)}</p>${r === 1 ? x.options.map((o, j) => `<label style="display:flex;gap:8px;align-items:center;color:var(--ink);font-size:15px;min-height:36px"><input type="radio" name="hx${i}" value="${j}"> ${esc(o)}</label>`).join('') : r === 3 ? '<input type="text" aria-label="Câu trả lời">' : `<textarea rows="${r === 2 ? 3 : 2}" aria-label="Câu trả lời"></textarea>`}<div class="row" style="margin-top:6px"><button class="pri" data-chk="${i}">Kiểm tra</button><button class="ghost" data-show="${i}">Xem đáp án</button></div><div class="fb"></div></li>`).join('')}</ol><div id="hSum"></div>`;
  $('#hItems').onclick = e => { const c = e.target.closest('[data-chk]'), s = e.target.closest('[data-show]'); if (c) gradeItem(+c.dataset.chk); if (s) itemDone(+s.dataset.show, false, ''); };
}
function itemDone(i, ok, extra) {
  const a = Units.atom(HAT.atom), x = HAT.items[i], li = $(`#hItems li[data-i="${i}"]`); if (!li) return;
  li.querySelector('.fb').innerHTML = `<p class="${ok ? 'ok' : 'bad'}">${ok ? 'Đúng.' : 'Chưa đúng.'}</p>${extra || ''}<p class="small"><b>Đáp án mẫu:</b> ${esc(x.answer)}${x.explain ? ' · ' + esc(x.explain) : ''}</p>${ok ? '' : `<div class="row">${askBtn({ kind: 'item', atom: a.id, q: String(x.q || '').slice(0, 400), answer: String(x.answer || '').slice(0, 300), mine: String((li.querySelector('textarea,input[type=text]') || {}).value || (li.querySelector('input:checked') ? x.options[+li.querySelector('input:checked').value] : '') || '').slice(0, 400) }, 'Hỏi gia sư vì sao sai')}</div>`}`;
  if (HAT.res[i] !== undefined) return;
  HAT.res[i] = ok; bumpAtom(a.id, ok, .6 + HAT.rung * .1); drillLog(ok); dayInc('atomN');
  if (!ok && HAT.rung >= 3) { if (addCard({ type: 'fix', front: x.q, back: x.answer + (x.explain ? ' (' + x.explain + ')' : ''), atom: a.id, gp: a.gp, page: a.page })) saveCards(); }
  if (dayCount('atomN') >= 6 && !stepDone('atom')) { markStep('atom'); toast('Xong phần luyện kiến thức hôm nay.'); }
  const done = Object.keys(HAT.res).length;
  if (done >= HAT.items.length) {
    const okN = Object.values(HAT.res).filter(Boolean).length, s = AS(a.id), up = okN >= Math.ceil(HAT.items.length * 2 / 3);
    if (up) s.rung = Math.min(7, Math.max(s.rung || 1, HAT.rung + 1)); else s.rung = Math.max(1, Math.min(s.rung || 1, HAT.rung));
    $('#hSum').innerHTML = `<div class="list" style="margin-top:12px"><li><b>${okN}/${HAT.items.length} đúng.</b> ${up ? (HAT.rung < 7 ? `Lên được bậc ${HAT.rung + 1}: ${esc(RUNGS[HAT.rung].name)}.` : 'Đã xong bậc cao nhất. Giờ dùng nó trong bài viết hoặc nhật ký để thành "dùng được".') : 'Nên làm thêm ở bậc này hoặc xuống một bậc.'}<div class="row" style="margin-top:8px">${up && HAT.rung < 7 ? '<button class="pri" id="hUp">Lên bậc tiếp</button>' : ''}${!up && HAT.rung > 1 ? '<button class="ghost" id="hDown">Xuống một bậc</button>' : ''}<button class="ghost" id="hAgain">Làm thêm bậc này</button><button class="ghost" id="hNext">Sang hạt khác</button></div></li></div>`;
    if ($('#hUp')) $('#hUp').onclick = () => { HAT.rung++; HAT.items = null; renderAtom(); };
    if ($('#hDown')) $('#hDown').onclick = () => { HAT.rung--; HAT.items = null; renderAtom(); };
    $('#hAgain').onclick = () => loadEx(true);
    $('#hNext').onclick = () => { const l = filteredAtoms().filter(z => z.id !== a.id); HAT.atom = pickAtom(l.length ? l : Units.atoms()); HAT.items = null; View['hat']($('#main')); };
  }
  saveG();
}
async function gradeItem(i) {
  const a = Units.atom(HAT.atom), x = HAT.items[i], r = HAT.rung, li = $(`#hItems li[data-i="${i}"]`);
  let v; if (r === 1) { const c = li.querySelector('input:checked'); if (!c) return; return itemDone(i, x.options[+c.value] === x.answer, ''); }
  v = (li.querySelector('textarea,input[type=text]').value || '').trim(); if (!v) return;
  if ((r === 3 || r === 4) && normS(v) === normS(x.answer)) return itemDone(i, true, '');
  if (!SAMPLE) {
    const fb = li.querySelector('.fb');
    fb.innerHTML = `<p class="small"><b>Đáp án mẫu:</b> ${esc(x.answer)}${x.explain ? ' · ' + esc(x.explain) : ''}</p><p class="small">Không có AI để chấm: tự so với đáp án mẫu rồi chọn.</p><div class="row"><button class="pri" data-self="1">Tao làm đúng</button><button data-self="0">Chưa đúng</button></div>`;
    fb.onclick = e => { const b = e.target.closest('[data-self]'); if (b) { fb.onclick = null; itemDone(i, b.dataset.self === '1', ''); } }; return;
  }
  li.querySelector('.fb').innerHTML = busyHTML(AIN() + ' đang chấm…');
  try {
    const j = r === 2
      ? await ai(`A Vietnamese IELTS learner explained this point in their own words.\nPoint: "${a.title}": ${a.explain}\nTask: ${x.q}\nModel explanation: ${x.answer}\nLearner's explanation: ${v}\nIs the learner's understanding correct? Look for misconceptions. Reply with only JSON: {"ok":true,"why":"one or two sentences in Vietnamese","misconception":"the wrong idea, if any, in Vietnamese, or empty"}`, { tier: 'quick' })
      : await ai(`Exercise on "${a.title}" (${a.explain}).\nTask: ${x.q}\nModel answer: ${x.answer}\nLearner answer: ${v}\nIs the learner answer grammatically correct, natural, and does it complete the task by applying this point? Accept valid alternatives. Reply with only JSON: {"ok":true,"fix":"corrected learner answer, or empty","why":"one short sentence in Vietnamese"}`, { tier: 'quick' });
    itemDone(i, !!j.ok, `${j.misconception ? `<p class="bad small">Hiểu nhầm: ${esc(j.misconception)}</p>` : ''}${j.fix && !j.ok ? `<p class="pen">${esc(j.fix)}</p>` : ''}${j.why ? `<p class="small">${esc(j.why)}</p>` : ''}`);
  } catch (e) { li.querySelector('.fb').innerHTML = `<p class="muted">${esc(aiErr(e))}</p>`; }
}

/* ================= dictation and back-translation ================= */
let DR = { mode: 'dict', src: 'recent', pool: [], cur: null };
async function topicSentences(name) {
  const T = Store.mem.topics || { details: {} }, out = [];
  for (const [n, d] of Object.entries(T.details || {})) { if (name && n !== name) continue; for (const s of (d.model || '').match(/[A-Z][^.!?]{20,}[.!?]/g) || []) out.push({ en: s.trim(), label: 'Chủ đề: ' + n }); for (const v of d.vocab || []) if (wc(v.example) >= 6) out.push({ en: v.example.trim(), label: 'Chủ đề: ' + n }); }
  return out;
}
View['chep'] = async function (el, params = {}) {
  await Units.loadAll();
  if (params.unit) DR.src = 'u:' + params.unit; if (params.topic) DR.src = 't:' + params.topic; if (params.mode) DR.mode = params.mode;
  const T = Store.mem.topics || { details: {} }, last = Units.idx().units.slice(-1)[0];
  el.innerHTML = `<header class="head"><h1>Chép chính tả</h1><p>Câu lấy từ chính phần mày vừa đọc và từ các chủ đề mày thích. Mỗi lỗi được ghi vào sổ để app biết mày hay sai chỗ nào. Làm đủ 10 câu là xong bước này của hôm nay.</p></header>
  <div class="cols"><div><section class="sheet"><div class="row"><button class="${DR.mode === 'dict' ? 'pri' : 'ghost'}" data-mode="dict">Chép chính tả</button><button class="${DR.mode === 'back' ? 'pri' : 'ghost'}" data-mode="back">Dịch ngược</button></div>
    <label style="margin-top:12px">Nguồn câu<select id="cSrc"><option value="recent">${last ? 'Phần vừa đọc: ' + esc(last.title.slice(0, 50)) : 'Phần vừa đọc (chưa có)'}</option><option value="books">Tất cả phần đã đọc</option>${Object.keys(T.details || {}).map(n => `<option value="t:${esc(n)}">Chủ đề: ${esc(n)}</option>`).join('')}${Units.idx().units.slice(0, -1).reverse().map(m => `<option value="u:${esc(m.id)}">Phần: ${esc(m.title.slice(0, 50))}</option>`).join('')}<option value="builtin">Câu mẫu có sẵn</option></select></label>
    <div id="dBox" style="margin-top:16px"></div></section></div>
  <aside><section class="sheet flat"><h2>Hôm nay</h2><div id="dStat"></div><h3>Lỗi mục tiêu tuần này</h3><div class="row">${targetErrors().map(k => `<span class="chip code">${esc(k)}</span><span class="small">${esc(ERR[k])}</span>`).join('')}</div></section></aside></div>`;
  el.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { DR.mode = b.dataset.mode; View['chep'](el); });
  const sel = $('#cSrc'); sel.value = [...sel.options].some(o => o.value === DR.src) ? DR.src : 'recent'; DR.src = sel.value;
  sel.onchange = () => { DR.src = sel.value; View['chep'](el); };
  const s = DR.src; let pool = [];
  if (s === 'recent') pool = last ? await Units.sentences(last.id) : []; else if (s === 'books') pool = await Units.sentences(); else if (s.startsWith('u:')) pool = await Units.sentences(s.slice(2)); else if (s.startsWith('t:')) pool = await topicSentences(s.slice(2));
  if (s === 'builtin' || pool.length < 2) { if (s !== 'builtin' && !pool.length) toast('Nguồn này chưa có câu, dùng tạm câu mẫu.'); pool = pool.concat(BUILTIN.map(b => ({ en: b.en, vi: b.vi, label: 'Câu mẫu' }))); }
  if (DR.mode === 'back' && !SAMPLE) { const V = Store.mem.vi || {}; const withVi = pool.filter(x => x.vi || V[x.en]); pool = withVi.length ? withVi : BUILTIN.map(b => ({ en: b.en, vi: b.vi, label: 'Câu mẫu' })); }
  DR.pool = pool; drillStat(); (DR.mode === 'dict' ? dictNext : backNext)();
};
function drillStat() { const n = dayCount('dict'), d = G().drill[today()] || { n: 0, ok: 0 }; const box = $('#dStat'); if (box) box.innerHTML = `<div class="stat"><div><b>${n}/10</b><span>câu chép hôm nay</span></div><div><b>${d.n ? pct(d.ok / d.n) : '–'}</b><span>làm đúng (mọi bài luyện)</span></div></div>`; }
function pickSentence() {
  const tg = targetErrors(), recent = G().recentS || [];
  const score = s => { const w = dToks(s.en).map(dNorm); let x = Math.random(); if (tg.includes('ART')) x += w.filter(t => D_ART.has(t)).length * .3; if (tg.includes('PREP')) x += w.filter(t => D_PREP.has(t)).length * .3; if (tg.includes('SVA')) x += w.filter(t => /[^s]s$/.test(t)).length * .2; if (tg.includes('TNS')) x += w.filter(t => D_AUX.has(t) || /ed$/.test(t)).length * .3; if (recent.includes(s.en)) x -= 5; return x; };
  const s = DR.pool.slice().sort((a, b) => score(b) - score(a))[0]; G().recentS = [s.en].concat(recent).slice(0, 15); return s;
}
function dictNext() {
  const s = DR.cur = pickSentence(), box = $('#dBox');
  box.innerHTML = `<div class="row"><button class="red" id="dPlay" style="border-radius:50%;width:60px;height:60px;justify-content:center" aria-label="Nghe câu">▶</button><div class="row">${[.7, .85, 1].map(r => `<button class="${r === RATE ? 'pri' : 'ghost'}" data-r="${r}">${r}×</button>`).join('')}</div><span class="small">${esc(s.label || '')}</span></div>
  <textarea class="ruled" id="dIn" rows="3" spellcheck="false" autocomplete="off" placeholder="Bấm nghe (hoặc Esc), rồi gõ lại đúng câu nghe được…" style="margin-top:14px" aria-label="Gõ lại câu"></textarea>
  <div class="row" style="margin-top:12px"><button class="pri" id="dChk">Kiểm tra <kbd>Enter</kbd></button><button class="ghost" id="dSkip">Đổi câu</button></div><div id="dRes"></div>`;
  $('#dPlay').onclick = () => { speak(s.en); $('#dIn').focus(); };
  box.querySelector('[data-r]').parentElement.onclick = e => { const b = e.target.closest('[data-r]'); if (b) { RATE = +b.dataset.r; box.querySelectorAll('[data-r]').forEach(x => x.className = +x.dataset.r === RATE ? 'pri' : 'ghost'); } };
  $('#dSkip').onclick = dictNext; $('#dChk').onclick = dictCheck;
  $('#dIn').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); dictCheck(); } else if (e.key === 'Escape') { e.preventDefault(); speak(s.en); } };
}
function dictCheck() {
  const inp = $('#dIn'); if (inp.readOnly) { dictNext(); $('#dIn').focus(); speak(DR.cur.en); return; }
  const t = inp.value.trim(); if (!t) return; const s = DR.cur, g = dGrade(s.en, t); inp.readOnly = true; dayInc('dict');
  if (g.total > 4 && g.ok / g.total < .35) { drillLog(false); $('#dRes').innerHTML = `<p class="bad">Lệch quá nhiều, có vẻ nghe thành câu khác.</p><p style="font-size:18px">${esc(s.en)}</p><p class="small">Lần này không tính lỗi vào sổ.</p>`; }
  else {
    const real = g.errs.filter(e => e.code !== 'PUN'), ok = !g.errs.length; drillLog(ok); logErrors(g.errs, 'dict'); g.errs.forEach(e => e.quote && e.fix && errExample(e.code, e.quote, e.fix, 'chép chính tả'));
    $('#dRes').innerHTML = `<p class="${ok ? 'ok' : 'bad'}">${g.ok}/${g.total} từ đúng${real.length ? ' · ' + real.length + ' lỗi từ' : ''}</p><div class="marked">${marksHTML(g.ops)}</div>${g.errs.length ? errListHTML(g.errs) : ''}`;
  }
  saveG(); $('#dChk').innerHTML = 'Câu tiếp <kbd>Enter</kbd>'; drillStat(); checkDictStep();
}
async function backNext() {
  const box = $('#dBox'), s = DR.cur = pickSentence();
  box.innerHTML = `<p class="small">Dịch câu này sang tiếng Anh, văn phong IELTS. ${esc(s.label || '')}</p><p id="bVi" style="font-size:21px;font-weight:500;margin:10px 0 16px"></p>
  <textarea class="ruled" id="bIn" rows="3" spellcheck="false" placeholder="Bản dịch của mày…" aria-label="Bản dịch"></textarea><div class="row" style="margin-top:12px"><button class="pri" id="bChk">Chấm <kbd>Enter</kbd></button><button class="ghost" id="bSkip">Đổi câu</button></div><div id="bRes"></div>`;
  $('#bSkip').onclick = backNext; $('#bChk').onclick = backCheck;
  $('#bIn').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); backCheck(); } };
  const V = Store.mem.vi || {}; let vi = s.vi || V[s.en];
  if (!vi) {
    if (!SAMPLE) { $('#bVi').textContent = aiErr({ code: 'no_ai' }); return; }
    $('#bVi').innerHTML = busyHTML(AIN() + ' đang dịch câu sang tiếng Việt…');
    try { vi = (await ai('Translate this English sentence into natural Vietnamese. Reply with only the translation.\n\n' + s.en, { json: false, tier: 'quick' })).trim(); V[s.en] = vi.slice(0, 500); const keys = Object.keys(V); if (keys.length > 400) delete V[keys[0]]; put('vi', V, 4000); }
    catch (e) { $('#bVi').textContent = aiErr(e); return; }
  }
  if (DR.cur === s) $('#bVi').textContent = vi;
}
async function backCheck() {
  const inp = $('#bIn'); if (inp.readOnly) { backNext(); return; }
  const t = inp.value.trim(), s = DR.cur, vi = $('#bVi').textContent; if (!t) return; inp.readOnly = true;
  const ref = `<p class="small" style="margin-top:14px">Câu gốc: ${esc(s.en)}</p>`;
  if (!SAMPLE) {
    $('#bRes').innerHTML = ref + '<p class="small">Không có AI để chấm: tự so với câu gốc rồi chọn.</p><div class="row"><button class="pri" data-self="1">Đúng ý, đúng ngữ pháp</button><button data-self="0">Còn sai</button></div>';
    $('#bRes').onclick = e => { const b = e.target.closest('[data-self]'); if (!b) return; $('#bRes').onclick = null; drillLog(b.dataset.self === '1'); dayInc('dict'); saveG(); drillStat(); checkDictStep(); b.parentElement.innerHTML = '<span class="small">Đã ghi. Bấm Enter hoặc nút Chấm để sang câu tiếp.</span>'; $('#bChk').innerHTML = 'Câu tiếp <kbd>Enter</kbd>'; };
    return;
  }
  $('#bRes').innerHTML = busyHTML(AIN() + ' đang chấm…');
  try {
    const r = await ai(`${learnerBrief()}\nThe learner translated a Vietnamese sentence into English. Judge the learner's sentence on its own merits (grammar, word choice, collocation, punctuation, faithfulness). The original English is one acceptable version, not the only one.\nVietnamese: ${vi}\nOriginal English: ${s.en}\nLearner: ${t}\nReply with only JSON: {"meaning_ok":true,"corrected":"minimal correction of the learner sentence","better":"a natural band 8+ version","errors":[{"code":"ART","quote":"exact wrong words","fix":"correction","why":"short reason"}]}. "code" is one of ${ERRLIST}. Empty array if there are no errors.`, { cache: false });
    const errs = fixErrs(r.errors), ok = !!r.meaning_ok && !errs.length; drillLog(ok); logErrors(errs, 'back'); dayInc('dict');
    const tg = targetErrors(); let cards = 0;
    for (const e of errs) { errExample(e.code, e.quote, e.fix, e.why); if (tg.includes(e.code) && r.corrected && addCard({ type: 'fix', front: t, back: r.corrected + (e.why ? ' (' + e.why + ')' : ''), code: e.code, gp: ERR2GP[e.code] || '' })) cards++; }
    if (cards) saveCards(); saveG();
    $('#bRes').innerHTML = `<p class="${ok ? 'ok' : 'bad'}">${r.meaning_ok ? 'Đúng ý' : 'Lệch ý'} · ${errs.length} lỗi</p>${r.corrected && errs.length ? `<p class="pen">${esc(r.corrected)}</p>` : ''}${errs.length ? errListHTML(errs) : ''}${r.better ? `<p><span class="small">Bản band 8+</span><br>${esc(r.better)}</p>` : ''}${ref}`;
  } catch (e) { $('#bRes').innerHTML = `<p class="muted">${esc(aiErr(e))}</p>`; inp.readOnly = false; return; }
  $('#bChk').innerHTML = 'Câu tiếp <kbd>Enter</kbd>'; drillStat(); checkDictStep();
}

/* ================= journal: 5 sentences a day ================= */
let JATOM = null;
function journalAtoms() { return Units.atoms().filter(a => ['grammar', 'structure', 'vocab'].includes(a.kind)); }
View['nhat-ky'] = async function (el) {
  await Units.loadAll();
  const list = journalAtoms(), todayEntry = G().journal.find(j => j.date === today());
  if (!JATOM || !Units.atom(JATOM)) { const rank = { learning: 0, known: 1, new: 2, own: 3 }; JATOM = (list.slice().sort((a, b) => rank[atomLevel(a.id)] - rank[atomLevel(b.id)] || AS(a.id).m - AS(b.id).m)[0] || {}).id || null; }
  const a = JATOM ? Units.atom(JATOM) : null;
  el.innerHTML = `<header class="head"><h1>Nhật ký 5 câu</h1><p>Mỗi ngày viết 5 câu tiếng Anh về chuyện của mày, có dùng một hạt kiến thức vừa học. Đây là cách đưa ngữ pháp vào đời sống thật, và cũng là bằng chứng mày đã dùng được nó.</p></header>
  <div class="cols"><div><section class="sheet">
    <label>Hạt kiến thức hôm nay<select id="jAtom">${list.length ? list.map(x => `<option value="${esc(x.id)}" ${x.id === JATOM ? 'selected' : ''}>${esc(x.title)} (${LEVEL[atomLevel(x.id)]})</option>`).join('') : '<option value="">Chưa có hạt nào: viết tự do</option>'}</select></label>
    ${a ? `<div class="list" style="margin-top:10px"><li><b>${esc(a.title)}</b><div>${citeHTML(a.explain, [])}</div>${a.life ? `<div class="small" style="margin-top:4px">Đời sống: ${citeHTML(a.life, [])}</div>` : ''}</li></div>` : ''}
    <p style="margin-top:12px">Hôm nay mày làm gì, nghĩ gì, gặp ai? Viết 5 câu${a ? ', ít nhất một câu dùng hạt ở trên' : ''}.</p>
    <textarea class="ruled" id="jText" rows="7" spellcheck="false" aria-label="Nhật ký">${todayEntry ? esc(todayEntry.text) : ''}</textarea>
    <div class="row" style="justify-content:space-between;margin-top:8px"><span class="small" id="jCount"></span><button class="pri" id="jGo">Nhờ ${AIN()} sửa</button></div><div id="jRes"></div></section></div>
  <aside><section class="sheet flat"><h2>Những ngày trước</h2>${G().journal.length ? `<ul class="list">${G().journal.slice().reverse().slice(0, 14).map((j, i) => `<li><div class="row" style="justify-content:space-between"><b>${esc(j.date)}</b><span class="small">${j.pending ? 'chờ chấm' : j.errors + ' lỗi' + (j.used === 'correct' ? ' · dùng đúng hạt' : '')}</span></div><details><summary class="small">Xem</summary>${j.sentences ? journalHTML(j, null, j.used, j.atom ? Units.atom(j.atom) : null) + `<div class="row">${askBtn({ kind: 'journal', date: j.date })}</div>` : `<p style="white-space:pre-wrap">${esc(j.text)}</p>`}</details></li>`).join('')}</ul>` : '<p class="empty">Chưa có trang nhật ký nào.</p>'}</section></aside></div>`;
  $('#jAtom').onchange = () => { JATOM = $('#jAtom').value || null; View['nhat-ky'](el); };
  const ta = $('#jText'), cnt = () => { const n = (ta.value.match(/[^.!?]+[.!?]+/g) || []).length; $('#jCount').textContent = `${n}/5 câu`; }; ta.oninput = cnt; cnt();
  $('#jGo').onclick = async () => {
    const text = ta.value.trim(); if (wc(text) < 15) { toast('Viết ít nhất vài câu đã.'); return; }
    if (!SAMPLE) {
      if (!OFFLINE) { toast(aiErr({ code: 'no_ai' })); return; }
      const g = G(); g.journal = g.journal.filter(j => j.date !== today()); g.journal.push({ date: today(), text: text.slice(0, 1500), natural: '', atom: a ? a.id : '', used: 'no', errors: 0, pending: true, at: Date.now() }); if (g.journal.length > 40) g.journal = g.journal.slice(-40);
      addPending({ id: 'j' + today(), kind: 'journal', date: today() }); markStep('journal');
      $('#jRes').innerHTML = '<p class="ok">Đã lưu nhật ký hôm nay.</p><p class="small">Chưa có AI lúc này (mất mạng hoặc chưa cài key). Có AI là vào Hôm nay bấm "Xử lý ngay" để được sửa.</p>'; return;
    }
    $('#jGo').disabled = true; $('#jRes').innerHTML = busyHTML(AIN() + ' đang sửa…');
    try { const r = await journalGrade(text, a); const { errs, used } = journalApply(r, text, a, today()); markStep('journal'); $('#jRes').innerHTML = journalHTML(r, errs, used, a) + `<div class="row" style="margin-top:10px">${askBtn({ kind: 'journal', date: today() }, 'Hỏi gia sư về nhật ký này')}</div>`; }
    catch (e) { $('#jRes').innerHTML = `<p class="muted">${esc(aiErr(e))}</p>`; }
    $('#jGo').disabled = false;
  };
};
function journalGrade(text, a) {
  return ai(`${learnerBrief()}\nThe learner wrote a diary entry in English (about 5 sentences)${a ? `, trying to use this point from their book: "${a.title}" (${a.explain})` : ''}.\nDiary:\n"""${text.slice(0, 2000)}"""\nCorrect it sentence by sentence, keeping their voice. Reply with only JSON: {"sentences":[{"original":"","corrected":"","ok":true,"note":"short Vietnamese note when changed"}],"errors":[{"code":"ART","quote":"exact wrong words","fix":"correction","why":"short reason"}],"atom_used":"correct|wrong|no","atom_feedback":"one or two sentences in Vietnamese about how they used the point","natural":"the whole diary rewritten as a natural native speaker would"}. "code" is one of ${ERRLIST}.`, { cache: false });
}
function journalApply(r, text, a, date) {
  const errs = fixErrs(r.errors, 20), used = ['correct', 'wrong', 'no'].includes(r.atom_used) ? r.atom_used : 'no';
  logErrors(errs, 'journal'); errs.forEach(e => errExample(e.code, e.quote, e.fix, e.why));
  if (a && used === 'correct') { AS(a.id).used++; bumpAtom(a.id, true, 1.2); } else if (a && used === 'wrong') { AS(a.id).mis++; bumpAtom(a.id, false); }
  const g = G(); g.journal = g.journal.filter(j => j.date !== date);
  g.journal.push({ date, text: text.slice(0, 1500), natural: String(r.natural || '').slice(0, 1500), atom: a ? a.id : '', used, errors: errs.length, at: Date.now(), sentences: (r.sentences || []).slice(0, 12).map(x => ({ original: String(x.original || ''), corrected: String(x.corrected || ''), ok: !!x.ok, note: String(x.note || '') })), feedback: String(r.atom_feedback || '') });
  g.journal.sort((x, y) => x.date < y.date ? -1 : 1); if (g.journal.length > 40) g.journal = g.journal.slice(-40);
  saveG(); return { errs, used };
}
function journalHTML(r, errs, used, a) {
  return `${a ? `<p class="${used === 'correct' ? 'ok' : 'bad'}">${used === 'correct' ? 'Mày đã dùng đúng hạt "' + esc(a.title) + '".' : used === 'wrong' ? 'Có dùng hạt này nhưng chưa đúng.' : 'Chưa thấy dùng hạt này.'}</p><p class="small">${esc(r.atom_feedback || r.feedback || '')}</p>` : ''}
    <ol class="list">${(r.sentences || []).map(x => `<li>${x.ok ? `<span class="ok">✓</span> ${esc(x.original)}` : `<del class="muted">${esc(x.original)}</del><div class="pen">${esc(x.corrected)}</div><div class="small">${esc(x.note || '')}</div>`}</li>`).join('')}</ol>
    ${errs && errs.length ? errListHTML(errs) : ''}${r.natural ? `<h3>Bản tự nhiên</h3><p>${esc(r.natural)}</p>` : ''}`;
}
