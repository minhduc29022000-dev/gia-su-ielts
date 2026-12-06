'use strict';
'use strict';
/* ================= router ================= */
let NAVP = {};
function go(view, params) { NAVP = params || {}; if (location.hash === '#' + view) route(); else location.hash = '#' + view; }
function route() {
  const v = location.hash.slice(1) || 'hom-nay', fn = View[v] || View['hom-nay'];
  $$('#nav a').forEach(a => { if (a.getAttribute('href') === '#' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const p = NAVP; NAVP = {}; const el = $('#main'); el.innerHTML = ''; Promise.resolve(fn(el, p)).catch(e => { console.error(e); el.innerHTML = `<section class="sheet"><p>Có lỗi khi mở trang này. Tải lại app thử nhé.</p></section>`; });
  window.scrollTo(0, 0); updateBadges();
}
window.addEventListener('hashchange', route);
$('#nav').addEventListener('click', e => { const a = e.target.closest('a'); if (a && a.getAttribute('href') === location.hash) { e.preventDefault(); route(); } });
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (!b) return; e.preventDefault(); if (!$('#modal').hidden) closeModal(); let p = {}; try { p = JSON.parse(b.dataset.p || '{}'); } catch (x) { } go(b.dataset.go, p); });
$('#mClose').onclick = closeModal; $('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });


function repHTML(r) {
  const codes = (r.next_targets || []).filter(k => ERR[k]).slice(0, 3);
  return `<p><b>${esc(r.headline || '')}</b></p>${(r.wins || []).length ? `<h4>Làm tốt</h4><ul>${r.wins.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${(r.problems || []).length ? `<h4>Còn vướng</h4><ul>${r.problems.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}<h4>Tuần tới</h4><p>${esc(r.plan || '')}</p>${codes.length ? `<div class="row">${codes.map(k => `<span class="chip code">${esc(k)}</span>`).join('')}<button class="ghost" data-settg='${esc(JSON.stringify(codes))}'>Dùng làm lỗi mục tiêu</button></div>` : ''}`;
}
async function weeklyReport() {
  const box = $('#pRep'); if (!SAMPLE) { box.innerHTML = `<p class="muted">${esc(aiErr({ code: 'no_ai' }))}</p>`; return; }
  box.innerHTML = busyHTML(AIN() + ' đang tổng kết tuần…');
  const g = G(), wkAgo = Date.now() - 7 * 864e5, now = errCounts(7), prev = {}; for (const e of g.errs) if (e.at < wkAgo && e.at >= wkAgo - 7 * 864e5) prev[e.code] = (prev[e.code] || 0) + 1;
  const ess = g.essays.filter(e => e.at >= wkAgo).map(e => `${KIND[e.kind].name}: overall ${e.overall}, TR ${e.bands.tr} CC ${e.bands.cc} LR ${e.bands.lr} GRA ${e.bands.gra}, error-free ${pct(e.efs)}, ${e.errPer100} errors/100 words`).join('; ');
  const days = Object.entries(g.days).filter(([d]) => Date.parse(d) >= wkAgo).map(([d, x]) => d + ': ' + Object.keys(x.steps || {}).join('+')).join('; ');
  try {
    const r = await ai(`${learnerBrief()}\nData for the past 7 days. Essays: ${ess || 'none'}. Errors by type this week: ${JSON.stringify(now)}; previous week: ${JSON.stringify(prev)}. Sentence drill accuracy: ${pct(drillAcc(7).acc)} over ${drillAcc(7).n} items. Study days: ${days || 'none'}. Grammar mastery: ${GP.map(x => x.id + ' ' + Math.round(mastery(x.id))).join(', ')}.\nWrite a short, honest weekly report. Reply with only JSON: {"headline":"one sentence","wins":["up to 3"],"problems":["up to 3"],"next_targets":["three error codes from: ${Object.keys(ERR).join(', ')}"],"plan":"2-3 sentences on what to focus on next week"}`, { cache: false });
    g.reports = g.reports || {}; g.reports[weekKey()] = r; saveG(); box.innerHTML = repHTML(r);
  } catch (e) { box.innerHTML = `<p class="muted">${esc(aiErr(e))}</p>`; }
}
async function showEssay(id) {
  const e = await essayGet(id); if (!e) { toast('Không tải được bài này.'); return; }
  const r = e.result, chunks = r.chunkIds.map(x => Lib.chunk(x)).filter(Boolean);
  modal(`${KIND[e.kind].name} · ${fmtDate(e.at)}`, `<p><b>${esc(e.prompt.q)}</b></p><div class="bands" style="margin:10px 0">${Object.keys(CRIT).map(c => `<div><b>${r.bands[c].toFixed(1)}</b><span class="small">${CRITVI[c]}</span></div>`).join('')}<div><b style="color:var(--ink)">${r.overall.toFixed(1)}</b><span class="small">Tổng</span></div></div><p>${citeHTML(r.summary, chunks)}</p><div class="essay">${markedEssay(e.text, r.errors)}</div>${errListHTML(r.errors)}${e.rewrite ? `<h3>Bản viết lại</h3><p style="white-space:pre-wrap">${esc(e.rewrite.text)}</p><p class="small">${esc(e.rewrite.comment)}</p>` : `<div class="row" style="margin-top:12px"><button class="pri" id="mFix">Tự sửa lỗi và viết lại</button></div>`}<div class="row" style="margin-top:12px">${askBtn({ kind: 'essay', id: e.id }, 'Hỏi gia sư về bài này')}</div>`);
  if ($('#mFix')) $('#mFix').onclick = () => { Store.mem.wdraft = { phase: 'marking', kind: e.kind, essayId: e.id }; saveW(); closeModal(); go('viet'); };
}


/* ================= queued AI work, and sync between copies ================= */
async function processPending(onStatus) {
  const list = (G().pending || []).slice(); let done = 0;
  for (const p of list) {
    try {
      if (p.kind === 'unit') {
        const d = Store.mem['pend_' + p.id] || await kvGet('pend_' + p.id) || await cloudGet('pend_' + p.id);
        if (d) { onStatus && onStatus(`Đang soạn bài từ phần "${d.title}"…`); const u = await Units.create(d, null); if (P().autoPrep !== false) { onStatus && onStatus(`Đang soạn sẵn bài 7 bậc cho "${d.title}"…`); await Units.prepAll(u.atoms, onStatus, null); } }
        await drop('pend_' + p.id);
      } else if (p.kind === 'journal') {
        const j = G().journal.find(x => x.date === p.date && x.pending);
        if (j) { onStatus && onStatus(`Đang sửa nhật ký ngày ${p.date}…`); const a = j.atom ? Units.atom(j.atom) : null; const r = await journalGrade(j.text, a); journalApply(r, j.text, a, j.date); }
      } else if (p.kind === 'essay') {
        const e = await essayGet(p.id);
        if (e && !e.result) { onStatus && onStatus(`Đang chấm bài "${(e.prompt.q || '').slice(0, 50)}…"`); await gradePendingEssay(e); }
      }
      const g = G(); g.pending = (g.pending || []).filter(x => x.id !== p.id); g.done = (g.done || []).concat(p.id).slice(-200); saveG(); done++;
    } catch (e) { const m = aiErr(e); if (m) toast(m); break; }
  }
  return done;
}
function syncHTML() {
  const g = G(), n = pendingCount(), ready = Units.readyCount(), tot = Units.atoms().length;
  const last = t => t ? new Date(t).toLocaleString('vi-VN') : 'chưa có';
  const tools = SAMPLE ? `<label style="display:flex;gap:8px;align-items:center;color:var(--ink);font-size:14px;margin-top:6px"><input type="checkbox" id="sAuto" ${P().autoPrep !== false ? 'checked' : ''}> Tự soạn sẵn bài 7 bậc mỗi khi đánh dấu phần mới đọc</label>` : '';
  const btns = `${SAMPLE && ready < tot ? '<button class="ghost" id="sPrep">Soạn sẵn bài để học khi mất mạng</button>' : ''}${SAMPLE && n ? '<button class="red" id="sRun">Xử lý việc đang chờ</button>' : ''}<button class="pri" id="sExp">Gửi file đồng bộ</button><label class="btn ghost" style="position:relative">Nhận file<input type="file" id="sImp" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label>`;
  const intro = OFFLINE
    ? `Bản này tự làm mọi việc khi có mạng và đã cài AI. Mất mạng thì học bằng bài đã soạn sẵn (${ready}/${tot} hạt); việc cần AI được xếp hàng, có AI là làm.${n ? ` Đang chờ: <b>${n} việc</b>.` : ''} ${GH.on() ? 'Đang tự đồng bộ qua GitHub; file đồng bộ dùng để sao lưu thêm hoặc chuyển sang bản trong Claude.' : 'Muốn tự đồng bộ giữa các máy, kết nối GitHub ở trên; file đồng bộ dùng để sao lưu và chuyển dữ liệu bằng tay.'}`
    : `Bản web và app cài trên iPhone, laptop tự chạy AI bằng key miễn phí, không cần bản này. File đồng bộ dùng để chuyển dữ liệu qua lại. Đã soạn sẵn: <b>${ready}/${tot}</b> hạt.${n ? ` Việc đang chờ: <b>${n}</b>.` : ''}`;
  return `<li><b>${OFFLINE ? 'File đồng bộ' : 'Đồng bộ giữa các máy'}</b><div class="small">${intro}</div>${tools}
      <ol class="small" style="margin:8px 0;padding-left:18px"><li>Ở máy này bấm "Gửi file đồng bộ", lưu file vào iCloud Drive, Google Drive hay thư mục Tải về.</li><li>Ở máy kia bấm "Nhận file", chọn file đó. Nhận file chỉ gộp thêm, không xoá gì.</li></ol>
      <div class="row" style="margin-top:8px">${btns}</div>
      <div class="small" style="margin-top:6px">Gửi gần nhất: ${last(g.lastExport)} · nhận gần nhất: ${last(g.lastImport)}</div><div id="sMsg"></div></li>`;
}
function bindSync(rerender) {
  const msg = t => { const m = $('#sMsg'); if (m) m.innerHTML = t ? busyHTML(t) : ''; };
  if ($('#sAuto')) $('#sAuto').onchange = e => { P().autoPrep = e.target.checked; saveP(); };
  if ($('#sPrep')) $('#sPrep').onclick = async () => { $('#sPrep').disabled = true; await Units.loadAll(); await Units.prepAll(Units.atoms(), msg, null); msg(''); toast('Đã soạn sẵn xong.'); rerender(); };
  if ($('#sRun')) $('#sRun').onclick = async () => { $('#sRun').disabled = true; const n = await processPending(msg); msg(''); toast(`Đã xử lý ${n} việc.`); rerender(); };
  if ($('#sExp')) $('#sExp').onclick = async () => { const b = $('#sExp'); b.disabled = true; msg('Đang đóng gói dữ liệu…'); const ok = await Backup.download(); msg(''); b.disabled = false; if (ok) { toast('Đã tạo file đồng bộ.'); rerender(); } };
  if ($('#sImp')) $('#sImp').onchange = async () => {
    const f = $('#sImp').files[0]; $('#sImp').value = ''; if (!f) return;
    try { msg('Đang gộp dữ liệu…'); const before = pendingCount(); await Backup.importAll(await f.text()); msg(''); const n = pendingCount();
      if (n && SAMPLE) { toast(`Đã gộp. Có ${n} việc đang chờ, đang xử lý…`); const d = await processPending(msg); msg(''); toast(`Đã xử lý ${d} việc.`); }
      else toast('Đã gộp dữ liệu.' + (n > before ? ` Có ${n - before} việc mới chờ AI.` : ''));
      rerender();
    } catch (e) { msg(''); toast('File này không phải file đồng bộ của app.'); }
  };
}

/* ================= today ================= */
function writePlan() {
  const g = G(), wd = new Date().getDay(), lastFull = g.essays.filter(e => e.kind === 'task2').slice(-1)[0];
  if (wd === 0) return { kind: null, label: 'Nghỉ viết, chỉ ôn thẻ', why: 'chủ nhật' };
  if (!lastFull || Date.now() - lastFull.at > 13 * 864e5) return { kind: 'task2', label: 'Task 2 đủ 40 phút', why: lastFull ? 'đã 2 tuần chưa viết bài đủ' : 'chưa có bài Task 2 đủ nào' };
  if (wd === 2 || wd === 4) return { kind: 'task1', label: 'Task 1 Academic, 20 phút', why: 'thứ 3 và thứ 5 luyện Task 1' };
  if (wd === 6) return { kind: 'task2', label: 'Task 2 đủ 40 phút', why: 'thứ 7 viết bài đủ' };
  return { kind: 'para', label: 'Một đoạn Task 2, 15 phút', why: 'thứ 2, 4, 6 luyện từng đoạn' };
}
function streak() { const d = new Date(); let n = 0; const has = k => { const x = G().days[k]; return x && x.steps && Object.keys(x.steps).length; }; if (!has(d.toLocaleDateString('en-CA'))) d.setDate(d.getDate() - 1); while (has(d.toLocaleDateString('en-CA'))) { n++; d.setDate(d.getDate() - 1); } return n; }
function todayBanner() {
  const n = pendingCount(), g = G(), days = g.lastExport ? Math.floor((Date.now() - g.lastExport) / 864e5) : null;
  if (OFFLINE && !SAMPLE) {
    const remind = days === null ? 'Chưa gửi file đồng bộ lần nào.' : days >= 3 ? `Đã ${days} ngày chưa gửi file đồng bộ.` : '';
    return (n || remind) ? `<section class="sheet flat"><div class="row" style="justify-content:space-between"><div><b>${navigator.onLine === false ? 'Đang mất mạng' : 'Chưa có AI'}</b><div class="small">${n ? n + ' việc đang chờ AI, có AI là làm. ' : ''}${remind} File đồng bộ cũng là bản sao lưu của mày.</div></div><button class="pri" data-go="ho-so">Đồng bộ</button></div></section>` : '';
  }
  return n ? `<section class="sheet flat"><div class="row" style="justify-content:space-between"><div><b>${n} việc đang chờ AI</b><div class="small">${(g.pending || []).map(p => ({ unit: 'Soạn bài: ', journal: 'Nhật ký ', essay: 'Chấm bài: ' })[p.kind] + esc(p.title || p.date || '')).slice(0, 4).join(' · ')}</div></div><button class="red" id="tRun">Xử lý ngay</button></div><div id="tMsg"></div></section>` : '';
}
function levelCounts() { const c = { new: 0, learning: 0, known: 0, own: 0 }; for (const a of Units.atoms()) c[atomLevel(a.id)]++; return c; }
View['hom-nay'] = async function (el) {
  await Units.loadAll();
  const p = P(), due = dueCards().length, plan = writePlan(), units = Units.idx().units, lastU = units[units.length - 1];
  if (!due && CARDS.length && !stepDone('review')) markStep('review');
  if (!plan.kind && !stepDone('write')) markStep('write');
  const recentAtoms = recentUnits().flatMap(u => u.atoms), sug = pickAtom(recentAtoms.length ? recentAtoms : Units.atoms()), sa = sug ? Units.atom(sug) : null;
  const jl = journalAtoms(), days = p.examDate ? Math.ceil((Date.parse(p.examDate) - Date.now()) / 864e5) : null, lc = levelCounts(), tot = Units.atoms().length;
  const step = (key, title, sub, go, params, btn) => `<li class="${stepDone(key) ? 'done' : ''}"><div><b>${title}</b><span>${sub}</span></div>${go ? `<button class="${stepDone(key) ? 'ghost' : 'pri'}" data-go="${go}" data-p='${esc(JSON.stringify(params || {}))}'>${stepDone(key) ? 'Làm thêm' : btn}</button>` : '<span></span>'}</li>`;
  el.innerHTML = `<header class="head"><h1>Hôm nay, ${new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric' })}</h1><p>${days !== null && days >= 0 ? `Còn ${days} ngày đến ngày thi · ` : ''}chuỗi ${streak()} ngày học liên tiếp · ${lc.known + lc.own}/${tot} hạt kiến thức đã nhớ.</p></header>
  ${todayBanner()}
  <section class="sheet flat" style="border:2px solid var(--red)"><div class="row" style="justify-content:space-between"><div><h2 style="margin:0">Vừa đọc xong phần nào?</h2><p class="small" style="margin:4px 0 0">${lastU ? `Phần gần nhất: ${esc(lastU.title)} (${fmtDate(lastU.at)})` : 'Đánh dấu phần vừa đọc để app soạn bài từ đúng phần đó.'}</p></div><button class="red" data-go="sach" data-p='{"list":1}'>Đánh dấu phần đã đọc</button></div>
  ${!p.about.interests ? `<p class="small" style="margin-top:10px">Chưa có sở thích của mày nên bài tập và đề viết còn chung chung. <button class="cite" data-go="chu-de">Điền ở Chủ đề của tao</button></p>` : ''}</section>
  <div class="cols"><div><section class="sheet"><h2>Vòng học hôm nay</h2><p class="small">Khoảng ${p.minutes || 60} phút. Mỗi bước xong tự đánh dấu.</p>
    <ol class="steps" style="margin-top:12px">
      ${step('review', 'Ôn thẻ · 5–10 phút', due ? `${due} thẻ đến hạn, trộn từ nhiều phần đã đọc` : CARDS.length ? 'Không có thẻ đến hạn' : 'Chưa có thẻ, sẽ sinh ra khi đánh dấu phần đã đọc', due ? 'on-the' : null, {}, 'Ôn thẻ')}
      ${step('atom', 'Luyện kiến thức · 10–15 phút', sa ? `${esc(sa.title)} · bậc ${AS(sa.id).rung || 1}/7 · ${dayCount('atomN')}/6 bài` : 'Chưa có hạt nào: đánh dấu phần đã đọc trước', sa ? 'hat' : 'sach', sa ? { atom: sa.id } : { list: 1 }, sa ? 'Luyện' : 'Đánh dấu')}
      ${step('dict', 'Chép chính tả · 10 phút', `${dayCount('dict')}/10 câu, lấy từ ${lastU ? 'phần vừa đọc' : 'câu mẫu'}`, 'chep', {}, 'Chép')}
      ${step('journal', 'Nhật ký 5 câu · 5–10 phút', jl.length ? 'Viết về hôm nay, có dùng một hạt vừa học' : 'Viết 5 câu về hôm nay', 'nhat-ky', {}, 'Viết nhật ký')}
      ${step('write', 'Viết IELTS · 20–45 phút', `${esc(plan.label)} (${esc(plan.why)})`, plan.kind ? 'viet' : null, { kind: plan.kind }, 'Viết')}
    </ol></section></div>
  <aside><section class="sheet flat"><h2>Kiến thức từ sách</h2>${tot ? ['own', 'known', 'learning', 'new'].map(k => `<div style="margin:8px 0"><div class="row" style="justify-content:space-between"><span class="small">${LEVEL[k]}</span><b class="small">${lc[k]}</b></div>${meter(lc[k] / tot * 100, k === 'new' ? 'redm' : '')}</div>`).join('') + '<p class="small">"Dùng được" nghĩa là mày đã tự dùng đúng hạt đó ít nhất 2 lần trong bài viết hoặc nhật ký.</p>' : '<p class="empty">Chưa có hạt kiến thức nào.</p>'}
    <h3>Lỗi mục tiêu tuần này</h3><ul class="list">${targetErrors().map(k => `<li><span class="chip code">${esc(k)}</span> ${esc(ERR[k])}<div class="small">${errCounts(7)[k] || 0} lần trong 7 ngày qua</div></li>`).join('')}</ul>
    ${!SAMPLE && !samplePending && !(OFFLINE && navigator.onLine === false) ? `<p class="small" style="margin-top:12px">${esc(aiErr({ code: 'no_ai' }))}</p>${OFFLINE ? '<button class="pri" data-go="gia-su">Cài AI miễn phí</button>' : ''}` : ''}</section>
    <section class="sheet flat"><h2>Gia sư AI</h2><p class="small">Bí chỗ nào thì hỏi, hoặc dán câu, đoạn văn để được chấm và sửa ngay.</p><button class="pri" data-go="gia-su">Hỏi gia sư</button></section></aside></div>`;
  if ($('#tRun')) $('#tRun').onclick = async () => { if (!SAMPLE) { toast(aiErr({ code: 'no_ai' })); return; } $('#tRun').disabled = true; const n = await processPending(t => { $('#tMsg').innerHTML = busyHTML(t); }); toast(`Đã xử lý ${n} việc.`); View['hom-nay'](el); };
};

/* ================= progress ================= */
View['tien-bo'] = async function (el) {
  await Units.loadAll();
  const g = G(), es = g.essays.slice().sort((a, b) => a.at - b.at), last = es[es.length - 1], c30 = errCounts(30), lc = levelCounts(), tot = Units.atoms().length;
  const cardStats = Object.entries(g.days).filter(([d]) => Date.parse(d) > Date.now() - 30 * 864e5).reduce((a, [, x]) => { if (x.cards) { a.n += x.cards.n; a.ok += x.cards.ok; } return a; }, { n: 0, ok: 0 });
  const old = new Set(Units.idx().units.filter(m => Date.now() - m.at > 30 * 864e5).map(m => m.id));
  const oldCards = CARDS.filter(c => c.atom && old.has(c.atom.split('-')[0]) && c.last), ret = oldCards.length ? oldCards.filter(c => c.lastQ > 0).length / oldCards.length : null;
  const errMax = Math.max(1, ...Object.values(c30)), rep = (g.reports || {})[weekKey()];
  el.innerHTML = `<header class="head"><h1>Tiến bộ</h1><p>Hai câu hỏi chính: đọc xong có nhớ lâu không, và có tự dùng được trong bài viết không.</p></header>
  <section class="sheet flat"><div class="stat">
    <div><b>${lc.known + lc.own}/${tot}</b><span>hạt đã nhớ</span></div><div><b>${lc.own}</b><span>hạt dùng được trong bài viết</span></div>
    <div><b>${ret === null ? '–' : pct(ret)}</b><span>còn nhớ các phần đọc từ 30 ngày trước</span></div><div><b>${cardStats.n ? pct(cardStats.ok / cardStats.n) : '–'}</b><span>thẻ nhớ đúng, 30 ngày</span></div>
    <div><b>${last ? pct(last.efs) : '–'}</b><span>câu không lỗi, bài gần nhất</span></div><div><b>${last ? last.overall.toFixed(1) : '–'}</b><span>band tổng gần nhất</span></div></div></section>
  <div class="cols"><div>
    <section class="sheet flat"><h2>Từng phần đã đọc</h2>${Units.idx().units.length ? `<div class="scroll"><table><thead><tr><th>Phần</th><th>Đọc ngày</th><th class="num">Hạt</th><th class="num">Nhớ được</th><th class="num">Dùng được</th><th></th></tr></thead><tbody>${Units.idx().units.slice().reverse().map(m => { const u = Store.mem['unit_' + m.id], pr = u ? Units.progress(u) : { known: 0, own: 0, n: m.atoms }; return `<tr><td><b>${esc(m.title)}</b><div class="small">${esc(m.bookTitle)} ${esc(Units.pages(m))}</div></td><td>${fmtDate(m.at)}</td><td class="num">${pr.n}</td><td class="num">${pr.known}</td><td class="num">${pr.own}</td><td><button class="ghost" data-go="sach" data-p='${esc(JSON.stringify({ unit: m.id }))}'>Mở</button></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="empty">Chưa đọc phần nào.</p>'}</section>
    <section class="sheet flat"><h2>Band theo từng bài</h2>${es.length >= 2 ? '<div id="pBand"></div>' : '<p class="empty">Cần ít nhất 2 bài viết để vẽ xu hướng.</p>'}</section>
    <section class="sheet flat"><h2>Các bài đã viết</h2>${es.length ? `<div class="scroll"><table><thead><tr><th>Ngày</th><th>Dạng</th><th class="num">Tổng</th><th class="num">GRA</th><th class="num">Câu không lỗi</th><th class="num">Hạt dùng đúng</th><th></th></tr></thead><tbody>${es.slice().reverse().map(e => `<tr><td>${fmtDate(e.at)}</td><td>${esc(KIND[e.kind] ? KIND[e.kind].name : e.kind)}</td><td class="num"><b>${e.overall.toFixed(1)}</b></td><td class="num">${e.bands.gra.toFixed(1)}</td><td class="num">${pct(e.efs)}</td><td class="num">${e.atomsUsed || 0}</td><td><button class="ghost" data-essay="${esc(e.id)}">Xem</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Chưa có bài nào.</p>'}</section>
  </div><aside>
    <section class="sheet flat"><h2>Báo cáo tuần</h2><div id="pRep">${rep ? repHTML(rep) : `<p class="small">Tổng kết 7 ngày qua và gợi ý 3 lỗi mục tiêu cho tuần tới.</p><button class="pri" id="pRepGo">Tạo báo cáo tuần</button>`}</div></section>
    <section class="sheet flat"><h2>Lỗi 30 ngày qua</h2>${Object.keys(c30).length ? Object.entries(c30).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div style="margin:8px 0"><div class="row" style="justify-content:space-between"><span><span class="chip code">${esc(k)}</span> <span class="small">${esc(ERR[k])}</span></span><b>${v}</b></div>${meter(v / errMax * 100, 'redm')}</div>`).join('') : '<p class="empty">Chưa có lỗi nào được ghi.</p>'}</section>
  </aside></div>`;
  if (es.length >= 2) { const x = es.map(e => fmtDate(e.at).slice(0, 5)), c = { kind: 'line', title: 'Band ước lượng', unit: 'band', x, series: [{ name: 'Tổng', values: es.map(e => e.overall) }].concat(['tr', 'cc', 'lr', 'gra'].map(k => ({ name: CRITVI[k], values: es.map(e => e.bands[k]) }))), min: 3 }; $('#pBand').innerHTML = chartHTML(c); drawCharts($('#pBand'), c); }
  el.onclick = async e => {
    const b = e.target.closest('[data-essay]'); if (b) return showEssay(b.dataset.essay);
    if (e.target.id === 'pRepGo') return weeklyReport();
    const t = e.target.closest('[data-settg]'); if (t) { G().targets = { week: weekKey(), codes: JSON.parse(t.dataset.settg) }; saveG(); toast('Đã đặt lỗi mục tiêu cho tuần này.'); }
  };
};

/* ================= profile & backup ================= */
View['ho-so'] = async function (el) {
  const p = P(), g = G(), opt = cur => BANDS.map(b => `<option ${b === cur ? 'selected' : ''}>${b}</option>`).join('');
  el.innerHTML = `<header class="head"><h1>Hồ sơ &amp; sao lưu</h1><p>AI đọc hồ sơ này mỗi lần soạn bài và chấm bài. Band hiện tại tự cập nhật theo trung bình 3 bài viết gần nhất.</p></header>
  <div class="cols"><div><section class="sheet"><h2>Hồ sơ</h2>
    <div class="grid2">${Object.keys(CRIT).map(c => `<label>${CRITVI[c]} (${c.toUpperCase()})<select data-band="${c}">${opt(p.bands[c])}</select></label>`).join('')}</div>
    <div class="grid2" style="margin-top:12px"><label>Band mục tiêu<select id="hTarget">${opt(p.target)}</select></label><label>Ngày thi<input type="date" id="hExam" value="${esc(p.examDate)}"></label><label>Phút học mỗi ngày<select id="hMin">${[30, 45, 60, 90].map(m => `<option ${+p.minutes === m ? 'selected' : ''} value="${m}">${m} phút</option>`).join('')}</select></label><label>Ngôn ngữ giải thích<select id="hLang"><option value="vi" ${p.lang !== 'bi' ? 'selected' : ''}>Tiếng Việt</option><option value="bi" ${p.lang === 'bi' ? 'selected' : ''}>Song ngữ Việt–Anh</option></select></label></div>
    <label style="margin-top:12px">Ghi chú cho gia sư<textarea id="hNotes" rows="3">${esc(p.notes)}</textarea></label>
    <p class="small">Sở thích, công việc, cuộc sống: điền ở <button class="cite" data-go="chu-de">Chủ đề của tao</button>.</p>
    <h3>Lỗi mục tiêu</h3><p class="small">Mặc định app tự chọn 3 lỗi mắc nhiều nhất trong 2 tuần. Chọn tay nếu muốn.</p>
    <div class="row" id="hTg">${Object.keys(ERR).map(k => `<label style="display:flex;gap:6px;align-items:center;color:var(--ink);font-size:14px"><input type="checkbox" value="${k}" ${p.targetOverride.includes(k) ? 'checked' : ''}> ${esc(ERR[k])}</label>`).join('')}</div>
  </section></div>
  <aside><section class="sheet flat"><h2>AI</h2><p class="small">${INCLAUDE ? 'Bản này dùng Claude.' : aiChain().length ? 'Đang cài: ' + aiChain().map(k => AIP[k].name).join(' → ') + (navigator.onLine === false ? ' (đang mất mạng)' : '') + '.' : 'Chưa cài AI. Dán key miễn phí để soạn bài, chấm bài, hỏi gia sư.'}</p><div class="row"><button class="pri" id="hAI">Cài đặt AI</button><button class="ghost" data-go="gia-su">Mở Gia sư AI</button></div></section>
  <section class="sheet flat"><h2>Sao lưu</h2><ul class="list">
    <li><b>1. ${OFFLINE ? 'Lưu trên máy' : 'Đồng bộ liên tục'}</b><div class="small">${OFFLINE ? 'Bản này lưu mọi thứ trong bộ nhớ của trình duyệt trên máy này' + (Store.persisted ? ', đã xin giữ lâu dài.' : '.') + ' Gửi file đồng bộ thường xuyên để có bản sao lưu bên ngoài.' : Store.db ? 'Đang lưu vào tài khoản Claude của mày, mở ở máy nào cũng thấy.' : 'Chưa kết nối tài khoản Claude: dữ liệu đang chỉ lưu trên máy này.'}</div></li>
    <li><b>2. Bản chụp hằng ngày</b><div class="small">Giữ 30 bản gần nhất. Gần nhất: ${g.lastSnap ? esc(g.lastSnap) : 'chưa có'}.</div><details style="margin-top:6px"><summary class="small">Quay lại một ngày trước</summary><div id="hSnaps"></div></details></li>
    <li><b>3. File đồng bộ, cũng là file sao lưu</b><div class="small">Toàn bộ dữ liệu, kể cả sách, các phần đã đọc, bài soạn sẵn và bài viết, trong một file .json. Nhận file luôn gộp thêm, không xoá dữ liệu đang có.</div></li>
    <li id="ghBox">${ghHTML()}</li>
    ${syncHTML()}
    <li id="hDesk"><b>App trên máy tính</b><div class="small">Đang kiểm tra…</div></li></ul>
    <h3>Xoá dữ liệu học</h3><p class="small">Xoá hồ sơ, tiến độ, thẻ và bài viết. Sách và các phần đã đọc được giữ lại.</p><button id="hReset">Xoá tiến độ</button>
  </section></aside></div>`;
  el.querySelectorAll('[data-band]').forEach(s => s.onchange = () => { p.bands[s.dataset.band] = s.value; saveP(); });
  $('#hTarget').onchange = e => { p.target = e.target.value; saveP(); };
  $('#hExam').onchange = e => { p.examDate = e.target.value; saveP(); };
  $('#hMin').onchange = e => { p.minutes = +e.target.value; saveP(); };
  $('#hLang').onchange = e => { p.lang = e.target.value; saveP(); };
  let nt; $('#hNotes').oninput = e => { clearTimeout(nt); nt = setTimeout(() => { p.notes = e.target.value.slice(0, 800); saveP(); }, 800); };
  $('#hTg').onchange = ev => { const v = $$('#hTg input:checked').map(x => x.value); if (v.length > 3) { toast('Tối đa 3 lỗi mục tiêu.'); ev.target.checked = false; return; } p.targetOverride = v; G().targets = null; saveP(); saveG(); };
  bindSync(() => View['ho-so'](el)); ghBind(); $('#hAI').onclick = () => openAiSettings();
  const snaps = g.snaps || []; $('#hSnaps').innerHTML = snaps.length ? `<ul class="list">${snaps.map(d => `<li class="row" style="justify-content:space-between"><span>${esc(d)}</span><button data-snap="${esc(d)}">Quay lại ngày này</button></li>`).join('')}</ul>` : '<p class="small">Chưa có bản chụp.</p>';
  $('#hSnaps').onclick = async e => { const b = e.target.closest('[data-snap]'); if (!b) return; if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Bấm lần nữa: ghi đè tiến độ hiện tại'; return; } await Backup.snapshot(true); if (await Backup.restoreSnap(b.dataset.snap)) { await loadCards(); route(); } };
  let rArm = 0; $('#hReset').onclick = async () => { if (Date.now() - rArm > 4000) { rArm = Date.now(); $('#hReset').textContent = 'Bấm lần nữa để xoá'; return; } await Backup.snapshot(true); const about = P().about; put('profile', Object.assign(DEF.profile(), { about })); put('progress', DEF.progress()); CARDS = []; saveCards(); Store.mem.wdraft = { phase: 'setup', kind: 'task2' }; saveW(); toast('Đã xoá tiến độ. Có bản chụp hôm nay nếu cần quay lại.'); route(); };
  const box0 = $('#hDesk'); if (OFFLINE && box0) { const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone; box0.innerHTML = `<b>Cài lên máy</b><div class="small">${standalone ? 'Đang chạy như app đã cài. Mở một lần khi có mạng là dùng offline được.' : /iPhone|iPad/.test(navigator.userAgent) ? 'Trên iPhone: bấm nút Chia sẻ của Safari, chọn "Thêm vào MH chính".' : 'Trên laptop (Chrome, Edge): bấm biểu tượng cài đặt ở thanh địa chỉ.'} Phiên bản ${APP_VERSION}.</div>`; return; }
  const d = await use('desktop'), box = $('#hDesk'); if (!box) return;
  const st = d && d.install ? await d.install.state().catch(() => 'unavailable') : 'unavailable';
  if (st === 'available') { box.innerHTML = `<b>Cài thành app trên máy tính</b><div class="small">App có cửa sổ và biểu tượng riêng, mở nhanh như app bình thường.</div><div class="row" style="margin-top:8px"><button class="pri" id="hInstall">Cài app</button></div>`; $('#hInstall').onclick = () => d.install.request().catch(() => toast('Không cài được lúc này.')); }
  else box.innerHTML = `<b>App trên máy tính</b><div class="small">${st === 'installed' ? 'App đã được cài trên máy này.' : d && d.app ? 'Đang mở bằng app đã cài.' : 'Mở trang này trong app Claude trên máy tính để cài thành app riêng.'}</div>`;
};

/* ================= start ================= */
function drawIcon() { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#2236a0'; x.beginPath(); x.roundRect(0, 0, 256, 256, 56); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.roundRect(58, 40, 140, 176, 14); x.fill(); x.strokeStyle = '#c9d3f2'; x.lineWidth = 4; for (const y of [92, 122, 152, 182]) { x.beginPath(); x.moveTo(82, y); x.lineTo(182, y); x.stroke(); } x.strokeStyle = '#f3b2ab'; x.beginPath(); x.moveTo(80, 40); x.lineTo(80, 216); x.stroke(); x.strokeStyle = '#d4332a'; x.lineWidth = 14; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(98, 118); x.lineTo(124, 144); x.lineTo(172, 86); x.stroke(); return c.toDataURL('image/png'); }
function withTimeout(p, ms) { return Promise.race([p, new Promise(r => setTimeout(() => r('__timeout'), ms))]); }
const CORE_KEYS = ['profile', 'progress', 'libidx', 'books', 'topics', 'wdraft', 'vi', 'tutidx'];
async function connectCloud() {
  const [db, user] = await Promise.all([use('db'), use('user')]); if (!db || !user) return;
  const id = await user.id().catch(() => null); if (!id) return;
  Store.db = db; Store.uid = id; let changed = false;
  const sync = async k => { const remote = await withTimeout(cloudGet(k), 10000); if (remote === '__timeout') throw new Error('timeout'); const local = Store.mem[k]; if (remote && (!local || (remote._u || 0) > (local._u || 0))) { Store.mem[k] = remote; kvSet(k, remote); changed = true; } else if (local && (!remote || (local._u || 0) > (remote._u || 0))) cloudWrite(k); };
  try {
    for (const k of CORE_KEYS) await sync(k);
    for (let i = 0; i < (G().cardShards || 1); i++) await sync('cards_' + i);
    const pushIfMissing = async k => { const local = Store.mem[k] || await kvGet(k); if (local) { Store.mem[k] = local; if (!(await cloudGet(k))) cloudWrite(k); } };
    for (const k of Lib.partKeys()) await pushIfMissing(k);
    for (const m of Units.idx().units) await pushIfMissing('unit_' + m.id);
    for (const t of (Store.mem.tutidx || { threads: [] }).threads) await pushIfMissing('tut_' + t.id);
    syncStatus(true);
  } catch (e) { syncStatus(false); toast('Chưa kết nối được kho đám mây, đang lưu tạm trên máy.'); }
  if (changed) { Lib.reset(); Units.reset(); await loadCards(); route(); }
  Backup.snapshot(false);
}
async function init() {
  for (const k of CORE_KEYS) { const v = await kvGet(k); if (v) Store.mem[k] = v; }
  Store.mem.profile = Object.assign(DEF.profile(), Store.mem.profile || {}); Store.mem.profile.about = Object.assign(DEF.profile().about, Store.mem.profile.about || {});
  Store.mem.progress = Object.assign(DEF.progress(), Store.mem.progress || {});
  await loadCards(); aiRefresh(); syncStatus(false); route();
  if (OFFLINE) {
    try { if (navigator.storage && navigator.storage.persist) Store.persisted = await navigator.storage.persist(); } catch (e) { }
    $('#sSync').textContent = 'Lưu: trên máy này';
    ghStart();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').then(reg => { reg.addEventListener('updatefound', () => { const nw = reg.installing; if (nw) nw.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('Có phiên bản mới. Đóng app và mở lại để dùng.'); }); }); }).catch(() => { });
  }
  if (INCLAUDE) use('sample').then(f => { CLAUDE_SAMPLE = f || null; samplePending = false; aiRefresh(); if (['hom-nay', '', 'gia-su'].includes(location.hash.slice(1))) route(); });
  use('tts').then(t => { TTS = t || null; });
  connectCloud();
  use('desktop').then(async d => {
    if (!d) return;
    if (d.app) { d.app.dock.setIcon(drawIcon()).catch(() => { }); }
    else if (d.install && (await d.install.state().catch(() => '')) === 'available') { $('#sInstall').innerHTML = '<button class="ghost" id="sInst" style="min-height:36px;font-size:13px">Cài thành app trên máy tính</button>'; $('#sInst').onclick = () => d.install.request().catch(() => { }); }
  });
  setInterval(() => { if (Backup.dirty) Backup.auto(); }, 5 * 6e4);
}
init();
