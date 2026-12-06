'use strict';
/* ================= writing ================= */
const T2 = [
  'Some people think university education should be free for everyone. To what extent do you agree or disagree?',
  'Online learning is becoming more popular than traditional classroom learning. Do the advantages of this development outweigh the disadvantages?',
  'Some believe that schools should teach practical life skills rather than academic subjects. Discuss both views and give your own opinion.',
  'Exams are the best way to assess a student\'s ability. To what extent do you agree or disagree?',
  'In many cities, the number of people living alone is increasing. What are the causes of this, and is it a positive or negative development?',
  'Governments should spend more money on public transport than on building new roads. To what extent do you agree or disagree?',
  'Some people believe that individuals can do little to protect the environment, and that only governments and large companies can make a difference. Discuss both views and give your opinion.',
  'Many young people today spend a large amount of time on social media. Why is this the case, and what effects does it have on their lives?',
  'Some argue that international tourism brings more problems than benefits to local communities. To what extent do you agree or disagree?',
  'Employers increasingly value soft skills such as teamwork over academic qualifications. Is this a positive or negative development?'
];
const T1 = [
  { q: 'The graph below shows the percentage of households with internet access in three countries between 2000 and 2020. Summarise the information by selecting and reporting the main features, and make comparisons where relevant.', chart: { kind: 'line', title: 'Households with internet access', unit: '%', x: ['2000', '2005', '2010', '2015', '2020'], series: [{ name: 'Country A', values: [22, 45, 68, 82, 94] }, { name: 'Country B', values: [8, 18, 37, 61, 79] }, { name: 'Country C', values: [35, 52, 60, 63, 66] }] } },
  { q: 'The chart below shows the average number of hours per week that university students spent on four activities in 2010 and 2020. Summarise the information by selecting and reporting the main features, and make comparisons where relevant.', chart: { kind: 'bar', title: 'Average hours per week, university students', unit: 'hours', x: ['Studying', 'Part-time work', 'Social media', 'Sport'], series: [{ name: '2010', values: [18, 9, 6, 5] }, { name: '2020', values: [15, 12, 14, 3] }] } }
];
const KIND = { task2: { name: 'Task 2', min: 40, words: 250 }, task1: { name: 'Task 1 Academic', min: 20, words: 150 }, para: { name: 'Một đoạn Task 2', min: 15, words: 120 } };
const CHECK = ['Đã trả lời đủ mọi phần của đề', 'Quan điểm rõ ràng ngay từ mở bài và giữ nhất quán', 'Mỗi đoạn có một câu chủ đề', 'Đã rà mạo từ và đuôi -s', 'Không có câu dính liền (hai mệnh đề nối bằng dấu phẩy)', 'Dùng ít nhất 3 kiểu câu phức khác nhau'];
const W = () => Store.mem.wdraft || (Store.mem.wdraft = { phase: 'setup', kind: 'task2' });
const saveW = () => put('wdraft', W(), 3000);
let WT = null;

/* --- Task 1 chart --- */
function cleanChart(c) {
  if (!c || !Array.isArray(c.x) || !Array.isArray(c.series)) return null;
  const x = c.x.slice(0, 12).map(v => String(v).slice(0, 24));
  const series = c.series.slice(0, 5).map(s => ({ name: String(s && s.name || '').slice(0, 30), values: x.map((_, i) => Number(s && s.values && s.values[i]) || 0) }));
  return { kind: ['line', 'bar', 'table'].includes(c.kind) ? c.kind : 'bar', title: String(c.title || '').slice(0, 100), unit: String(c.unit || '').slice(0, 20), x, series };
}
function chartTable(c) { return `<table><thead><tr><th></th>${c.x.map(x => `<th class="num">${esc(x)}</th>`).join('')}</tr></thead><tbody>${c.series.map(s => `<tr><td>${esc(s.name)}</td>${s.values.map(v => `<td class="num">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`; }
function chartHTML(c) {
  if (!c) return ''; if (c.kind === 'table') return `<p class="small">${esc(c.title)}${c.unit ? ' (' + esc(c.unit) + ')' : ''}</p>${chartTable(c)}`;
  return `<p class="small" style="margin-bottom:4px">${esc(c.title)}${c.unit ? ' (' + esc(c.unit) + ')' : ''}</p><div class="chart" data-chart></div><div class="row" style="margin-top:6px">${c.series.map((s, i) => `<span class="small"><span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${PAL[i]};vertical-align:-1px;margin-right:5px"></span>${esc(s.name)}</span>`).join('')}</div><details><summary class="small">Xem số liệu dạng bảng</summary>${chartTable(c)}</details>`;
}
const PAL = ['#2236a0', '#d4332a', '#2a9d8f', '#e9a23b', '#7b5ea7'];
function drawCharts(root, c) {
  const box = root.querySelector('[data-chart]'); if (!box || !c) return;
  const draw = () => {
    const Wd = box.clientWidth, H = box.clientHeight; if (!Wd) return;
    const all = c.series.flatMap(s => s.values), lo = c.min || 0, max = Math.max(lo + 1, ...all), range = max - lo, mag = Math.pow(10, Math.floor(Math.log10(range))), step = mag * (range / mag > 5 ? 2 : range / mag > 2 ? 1 : .5), top = lo + Math.ceil(range / step) * step;
    const L = 44, R = 12, T = 10, B = 34, iw = Wd - L - R, ih = H - T - B, Y = v => T + ih - (clamp(v, lo, top) - lo) / (top - lo) * ih;
    let s = `<svg viewBox="0 0 ${Wd} ${H}" role="img" aria-label="${esc(c.title)}">`;
    for (let v = lo; v <= top + 1e-9; v += step) s += `<line x1="${L}" x2="${Wd - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="currentColor" stroke-opacity=".12"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".7">${+v.toFixed(2)}</text>`;
    const n = c.x.length, band = iw / n;
    c.x.forEach((x, i) => { s += `<text x="${L + band * i + band / 2}" y="${H - 12}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity=".8">${esc(Wd < 480 && x.length > 8 ? x.slice(0, 7) + '…' : x)}</text>`; });
    if (c.kind === 'line') c.series.forEach((se, k) => { const pts = se.values.map((v, i) => `${L + band * i + band / 2},${Y(v)}`); s += `<polyline points="${pts.join(' ')}" fill="none" stroke="${PAL[k]}" stroke-width="2.5"/>` + se.values.map((v, i) => `<circle cx="${L + band * i + band / 2}" cy="${Y(v)}" r="3.5" fill="${PAL[k]}"><title>${esc(se.name)}: ${v}</title></circle>`).join(''); });
    else { const m = c.series.length, bw = Math.min(28, band * .8 / m); c.series.forEach((se, k) => se.values.forEach((v, i) => { const x0 = L + band * i + band / 2 - bw * m / 2 + bw * k; s += `<rect x="${x0}" y="${Y(v)}" width="${bw - 2}" height="${Math.max(0, T + ih - Y(v))}" fill="${PAL[k]}" rx="2"><title>${esc(se.name)}, ${esc(c.x[i])}: ${v}</title></rect>`; })); }
    box.innerHTML = s + '</svg>';
  };
  draw(); try { new ResizeObserver(draw).observe(box); } catch (e) { }
}

/* --- view --- */
View['viet'] = async function (el, params = {}) {
  const w = W();
  if (params.kind && w.phase === 'setup') { w.kind = params.kind; }
  if (params.topic && w.phase === 'setup') setTimeout(() => getPrompt('topic', params.topic), 0);
  el.innerHTML = `<header class="head"><h1>Viết</h1><p>Bấm giờ như thi thật. Nộp bài thì app chấm theo 4 tiêu chí, đánh dấu lỗi để mày tự sửa trước, rồi bắt viết lại đoạn yếu nhất.</p></header><div id="wBox"></div>`;
  ({ setup: wSetup, writing: wWriting, marking: wMarking, rewrite: wRewrite, done: wDone })[w.phase]();
};
function wSetup() {
  const w = W(), box = $('#wBox');
  box.innerHTML = `<div class="cols"><div><section class="sheet"><h2>${w.diag ? 'Bài chẩn đoán: ' + KIND[w.kind].name : 'Chọn dạng bài'}</h2>
    ${w.diag ? '<p class="small">Viết hết sức như đi thi thật. Kết quả dùng để đặt band ban đầu và chọn lỗi mục tiêu.</p>' : `<div class="row">${Object.entries(KIND).map(([k, v]) => `<button class="${w.kind === k ? 'pri' : 'ghost'}" data-k="${k}">${v.name} · ${v.min} phút</button>`).join('')}</div>`}
    <h3>Đề bài</h3><div class="row" id="wSrc">
      <button class="ghost" data-src="topic">Theo chủ đề của tao</button><button class="ghost" data-src="atoms">Dùng 3 hạt vừa học</button><button class="ghost" data-src="ai">${AIN()} ra đề mới</button><button class="ghost" data-src="builtin">Đề có sẵn</button><button class="ghost" data-src="own">Tự nhập đề</button></div>
    <div id="wPrompt" style="margin-top:14px"></div></section></div>
    <aside><section class="sheet flat"><h2>Trước khi viết</h2><ul class="list"><li>Task 2: tối thiểu 250 từ, 40 phút.</li><li>Task 1 Academic: tối thiểu 150 từ, 20 phút; tả xu hướng chính, so sánh, không nêu ý kiến.</li><li>Một đoạn: 120–180 từ, luyện riêng câu chủ đề, lập luận, ví dụ.</li></ul><h3>Lỗi mục tiêu tuần này</h3><div class="row">${targetErrors().map(k => `<span class="chip code">${esc(k)}</span><span class="small">${esc(ERR[k])}</span>`).join('')}</div></section></aside></div>`;
  box.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { w.kind = b.dataset.k; w.prompt = null; saveW(); wSetup(); });
  $('#wSrc').onclick = e => { const b = e.target.closest('[data-src]'); if (b) { w.required = []; getPrompt(b.dataset.src); } };
  if (w.prompt) showPrompt();
}
function reqHTML() { const r = (W().required || []).map(id => Units.atom(id)).filter(Boolean); return r.length ? `<p class="small" style="margin-top:8px"><b>Phải dùng trong bài:</b> ${r.map(a => esc(a.title)).join(' · ')}</p>` : ''; }
function showPrompt() {
  const w = W(), p = w.prompt, ch = p.src ? Lib.chunk(p.src) : null;
  $('#wPrompt').innerHTML = `<div class="list"><li><p style="font-size:17.5px;font-weight:500">${esc(p.q)}</p>${ch ? `<button class="cite" data-chunk="${esc(ch.id)}">${esc(Lib.citeLabel(ch))}</button>` : ''}${p.chart ? chartHTML(p.chart) : ''}${p.chart && p.demo ? '<p class="small">Số liệu minh hoạ để luyện, không phải số liệu thật.</p>' : ''}${reqHTML()}</li></div><div class="row" style="margin-top:12px"><button class="red" id="wStart">Bắt đầu tính giờ (${KIND[w.kind].min} phút)</button></div>`;
  drawCharts($('#wPrompt'), p.chart);
  $('#wStart').onclick = () => { w.phase = 'writing'; w.start = Date.now(); w.text = ''; w.checks = []; w.selfBand = ''; saveW(); wWriting(); };
}
async function getPrompt(src) {
  const w = W(), box = $('#wPrompt'), t1 = w.kind === 'task1';
  if (src === 'own') { box.innerHTML = `<label>Dán đề bài<textarea id="wOwn" rows="3"></textarea></label>${t1 ? '<label style="margin-top:8px">Số liệu (tuỳ chọn, mô tả bằng chữ)<textarea id="wOwnData" rows="3"></textarea></label>' : ''}<div class="row" style="margin-top:8px"><button class="pri" id="wOwnOk">Dùng đề này</button></div>`; $('#wOwnOk').onclick = () => { const q = $('#wOwn').value.trim(); if (!q) return; w.prompt = { q: q + (t1 && $('#wOwnData').value.trim() ? '\n\nData: ' + $('#wOwnData').value.trim() : '') }; saveW(); showPrompt(); }; return; }
  if (src === 'builtin') { if (t1) { const x = T1[Math.floor(Math.random() * T1.length)]; w.prompt = { q: x.q, chart: x.chart, demo: true }; } else w.prompt = { q: T2[Math.floor(Math.random() * T2.length)] }; saveW(); return showPrompt(); }
  if (!SAMPLE && OFFLINE && src === 'topic') {
    const T = Store.mem.topics || { list: [], details: {} }, qs = Object.entries(T.details || {}).flatMap(([n, d]) => (d.questions || []).map(q => ({ q, n })));
    if (!qs.length) { box.innerHTML = '<p class="muted">Chưa có đề theo chủ đề nào lưu sẵn. Khi có AI, mở kho ý của các chủ đề một lần là có đề dùng lúc mất mạng.</p>'; return; }
    const x = qs[Math.floor(Math.random() * qs.length)]; w.prompt = { q: x.q, topic: x.n }; saveW(); return showPrompt();
  }
  if (!SAMPLE && OFFLINE && src === 'atoms' && !t1) {
    await Units.loadAll();
    const pool = Units.idx().units.slice(-4).flatMap(m => (Store.mem['unit_' + m.id] || { atoms: [] }).atoms).filter(a => ['grammar', 'structure', 'vocab'].includes(a.kind));
    if (pool.length < 2) { box.innerHTML = '<p class="muted">Cần ít nhất 2 hạt ngữ pháp, cấu trúc hoặc từ vựng từ các phần đã đọc.</p>'; return; }
    const rank = { learning: 0, known: 1, new: 2, own: 3 }; w.required = shuffle(pool).sort((a, b) => rank[atomLevel(a.id)] - rank[atomLevel(b.id)]).slice(0, 3).map(a => a.id);
    w.prompt = { q: T2[Math.floor(Math.random() * T2.length)] }; saveW(); return showPrompt();
  }
  if (!SAMPLE) { box.innerHTML = `<p class="muted">${esc(aiErr({ code: 'no_ai' }))} Dùng "Đề có sẵn" hoặc "Tự nhập đề".</p>`; return; }
  const chartShape = t1 ? ',"chart":{"kind":"line","title":"","unit":"%","x":["2000","2005"],"series":[{"name":"","values":[10,20]}]}' : '';
  const chartRule = t1 ? ' Include illustrative chart data: 4-7 x values, 2-4 series, clear trends and at least one notable contrast.' : '';
  const what = t1 ? 'Academic Writing Task 1 question with a chart' : w.kind === 'para' ? 'Writing Task 2 question (the learner will write one body paragraph)' : 'Writing Task 2 question';
  if (src === 'topic') {
    const T = Store.mem.topics || { list: [] };
    if (!T.list.length) { box.innerHTML = '<p class="muted">Chưa có bản đồ chủ đề. Vào trang Chủ đề của tao, điền sở thích và tạo bản đồ trước.</p><button class="ghost" data-go="chu-de">Mở Chủ đề của tao</button>'; return; }
    if (typeof arguments[1] !== 'string') { box.innerHTML = `<label>Chọn chủ đề<select id="wTopic">${T.list.map(x => `<option>${esc(x.name)}</option>`).join('')}</select></label><div class="row" style="margin-top:8px"><button class="pri" id="wTopicGo">Ra đề</button></div>`; $('#wTopicGo').onclick = () => getPrompt('topic', $('#wTopic').value); return; }
    const name = arguments[1], x = T.list.find(t => t.name === name) || T.list[0], d = (T.details || {})[x.name];
    box.innerHTML = busyHTML(AIN() + ' đang ra đề theo chủ đề của mày…');
    try {
      const r = await ai(`${learnerBrief()}
Write one realistic IELTS ${what} on the topic "${x.name}", from an angle where the learner can use their own experience (${x.angles.join('; ')}). ${d ? 'Their idea bank for this topic: ' + d.ideas.map(o => o.point).join('; ') + '.' : ''}${chartRule}
Reply with only JSON: {"q":"the full question as printed in the exam"${chartShape}}`, { cache: false });
      w.prompt = { q: String(r.q || '').slice(0, 900), chart: t1 ? cleanChart(r.chart) : null, demo: true, topic: x.name }; if (!w.prompt.q) throw { code: 'invalid_json' }; saveW(); return showPrompt();
    } catch (e) { box.innerHTML = `<p class="muted">${esc(aiErr(e))}</p>`; return; }
  }
  if (src === 'atoms') {
    await Units.loadAll();
    const pool = Units.idx().units.slice(-4).flatMap(m => (Store.mem['unit_' + m.id] || { atoms: [] }).atoms).filter(a => ['grammar', 'structure', 'vocab'].includes(a.kind));
    if (pool.length < 2) { box.innerHTML = '<p class="muted">Cần ít nhất 2 hạt ngữ pháp, cấu trúc hoặc từ vựng từ các phần đã đọc. Đánh dấu thêm phần đã đọc ở trang Sách của tao.</p>'; return; }
    const rank = { learning: 0, known: 1, new: 2, own: 3 }, pick = shuffle(pool).sort((a, b) => rank[atomLevel(a.id)] - rank[atomLevel(b.id)]).slice(0, 3);
    box.innerHTML = busyHTML(AIN() + ' đang ra đề để mày dùng 3 hạt vừa học…');
    try {
      const r = await ai(`${learnerBrief()}
Write one realistic IELTS ${what} where the learner can naturally use all of these points from their books: ${pick.map(a => '"' + a.title + '" (' + a.explain.slice(0, 160) + ')').join('; ')}.${chartRule}
Reply with only JSON: {"q":"the full question as printed in the exam"${chartShape}}`, { cache: false });
      w.prompt = { q: String(r.q || '').slice(0, 900), chart: t1 ? cleanChart(r.chart) : null, demo: true }; w.required = pick.map(a => a.id); if (!w.prompt.q) throw { code: 'invalid_json' }; saveW(); return showPrompt();
    } catch (e) { box.innerHTML = `<p class="muted">${esc(aiErr(e))}</p>`; return; }
  }
  box.innerHTML = busyHTML(AIN() + ' đang ra đề…');
  try {
    {
      const used = G().essays.slice(-8).map(e => e.prompt).join(' | ');
      const r = await ai(`${learnerBrief()}\nWrite one new, realistic IELTS ${t1 ? 'Academic Writing Task 1 question with a chart (line, bar or table) and illustrative data' : 'Writing Task 2 question'} suited to the learner's stage. Avoid these recent topics: ${used || 'none'}.\nReply with only JSON: {"q":"the full question as printed in the exam"${t1 ? ',"chart":{"kind":"line","title":"","unit":"%","x":["2000","2005"],"series":[{"name":"","values":[10,20]}]}' : ''}}${t1 ? '. Use 4-7 x values and 2-4 series with clear trends and at least one crossover or notable contrast.' : ''}`, { cache: false });
      w.prompt = { q: String(r.q || '').slice(0, 900), chart: t1 ? cleanChart(r.chart) : null, demo: true };
      if (!w.prompt.q) throw { code: 'invalid_json' };
    }
    saveW(); showPrompt();
  } catch (e) { box.innerHTML = `<p class="muted">${esc(aiErr(e))}</p>`; }
}
function wWriting() {
  const w = W(), k = KIND[w.kind], box = $('#wBox');
  box.innerHTML = `<div class="cols"><div><section class="sheet"><div class="row" style="justify-content:space-between"><span class="chip">${esc(k.name)}${w.diag ? ' · chẩn đoán' : ''}</span><span class="timer" id="wTimer" aria-live="off"></span></div>
    <p style="font-size:17px;font-weight:500;margin-top:12px">${esc(w.prompt.q)}</p>${w.prompt.chart ? chartHTML(w.prompt.chart) : ''}
    <textarea class="ruled" id="wText" rows="16" spellcheck="false" aria-label="Bài viết" placeholder="Bắt đầu viết…" style="margin-top:14px">${esc(w.text || '')}</textarea>
    <div class="row" style="justify-content:space-between;margin-top:8px"><span class="small" id="wWords"></span><button class="ghost" id="wQuit">Huỷ bài này</button></div></section></div>
    <aside><section class="sheet flat"><h2>Tự kiểm trước khi nộp</h2><ul class="list" id="wChecks">${CHECK.map((c, i) => `<li><label style="display:flex;gap:10px;align-items:flex-start;color:var(--ink);font-size:14.5px"><input type="checkbox" data-c="${i}" ${w.checks && w.checks.includes(i) ? 'checked' : ''} style="width:20px;height:20px;margin-top:2px"> ${esc(c)}</label></li>`).join('')}</ul>
    <label style="margin-top:12px">Mày tự chấm band mấy?<select id="wSelf"><option value="">Chọn</option>${BANDS.map(b => `<option ${w.selfBand === b ? 'selected' : ''}>${b}</option>`).join('')}</select></label>
    <div class="row" style="margin-top:14px"><button class="pri" id="wSubmit">Nộp bài</button></div><p class="small">${AIN()} chấm mất khoảng 30–90 giây.</p>${reqHTML()}</section></aside></div>`;
  drawCharts(box, w.prompt.chart);
  const ta = $('#wText'), upd = () => { const n = wc(ta.value); $('#wWords').textContent = `${n} từ${n < k.words ? ` · cần ít nhất ${k.words}` : ''}`; };
  ta.oninput = () => { w.text = ta.value; upd(); clearTimeout(WT && WT.save); (WT = WT || {}).save = setTimeout(saveW, 1500); }; upd(); ta.focus();
  const tick = () => { const el = $('#wTimer'); if (!el) { clearInterval(WT && WT.iv); return; } const left = Math.round((w.start + k.min * 6e4 - Date.now()) / 1000), a = Math.abs(left); el.textContent = (left < 0 ? '+' : '') + Math.floor(a / 60) + ':' + String(a % 60).padStart(2, '0'); el.classList.toggle('low', left < 300); };
  clearInterval(WT && WT.iv); WT = WT || {}; WT.iv = setInterval(tick, 1000); tick();
  $('#wChecks').onchange = e => { const i = +e.target.dataset.c; w.checks = w.checks || []; if (e.target.checked) w.checks.push(i); else w.checks = w.checks.filter(x => x !== i); saveW(); };
  $('#wSelf').onchange = () => { w.selfBand = $('#wSelf').value; saveW(); };
  let qArm = 0; $('#wQuit').onclick = () => { if (Date.now() - qArm < 4000) { Store.mem.wdraft = { phase: 'setup', kind: w.kind }; saveW(); View['viet']($('#main')); return; } qArm = Date.now(); $('#wQuit').textContent = 'Bấm lần nữa để huỷ'; };
  $('#wSubmit').onclick = submitEssay;
}
async function submitEssay() {
  const w = W(), k = KIND[w.kind]; w.text = $('#wText').value; const n = wc(w.text);
  if (n < Math.min(60, k.words / 2)) { toast('Bài quá ngắn để chấm.'); return; }
  w.mins = Math.round((Date.now() - w.start) / 6e4);
  if (!SAMPLE) {
    if (!OFFLINE) { toast(aiErr({ code: 'no_ai' })); return; }
    const id = uid('e'); essayPut({ id, at: Date.now(), kind: w.kind, prompt: w.prompt, text: w.text, mins: w.mins, selfBand: w.selfBand, required: w.required || [], result: null, fixes: {} });
    addPending({ id, kind: 'essay', title: w.prompt.q.slice(0, 80) }); markStep('write');
    Store.mem.wdraft = { phase: 'setup', kind: w.kind }; saveW();
    $('#wBox').innerHTML = '<section class="sheet"><h2>Đã lưu bài</h2><p>Chưa có AI lúc này (mất mạng hoặc chưa cài key). Bài được giữ lại: có AI là vào Hôm nay bấm "Xử lý ngay", bài được chấm theo 4 tiêu chí rồi mày tự sửa và viết lại.</p><a class="btn pri" href="#hom-nay">Về Hôm nay</a></section>';
    return;
  }
  $('#wSubmit').disabled = true; saveW();
  const aside = $('#wSubmit').closest('section'); const st = document.createElement('div'); st.innerHTML = busyHTML(AIN() + ' đang chấm theo 4 tiêu chí…'); aside.appendChild(st);
  try { const g = await gradeEssay(w); finishGrading(g.r, g.chunks, g.codes); }
  catch (e) { st.innerHTML = `<p class="bad">${esc(aiErr(e))}</p>`; $('#wSubmit').disabled = false; }
}
async function gradeEssay(w) {
  const n = wc(w.text);
  const chunks = (await Lib.retrieve('band descriptors ' + (w.kind === 'task1' ? 'task achievement overview key features' : 'task response position ideas') + ' coherence cohesion lexical resource grammatical range accuracy', { types: ['descriptors', 'feedback'], k: 3 }))
    .concat(await Lib.retrieve(w.prompt.q, { types: ['sample'], task: w.kind === 'task1' ? '1' : '2', k: 3 }));
  await Units.loadAll();
  const recentAt = Units.idx().units.slice(-6).flatMap(m => (Store.mem['unit_' + m.id] || { atoms: [] }).atoms).filter(a => a.kind !== 'idea');
  const codes = [...new Set((w.required || []).concat(recentAt.map(a => a.id)))].slice(0, 30).filter(id => Units.atom(id));
  const atomBlock = codes.length ? `\nLEARNED POINTS from the learner's own books (detect which ones the answer uses):\n${codes.map((id, i) => { const a = Units.atom(id); return `A${i + 1} = ${a.title}: ${a.explain.slice(0, 140)}`; }).join('\n')}${(w.required || []).length ? `\nRequired in this task: ${(w.required || []).map(id => 'A' + (codes.indexOf(id) + 1)).join(', ')}.` : ''}` : '';
  const data = w.prompt.chart ? '\nChart data (' + w.prompt.chart.title + ', ' + w.prompt.chart.unit + '): ' + w.prompt.chart.series.map(s => s.name + ': ' + w.prompt.chart.x.map((x, i) => x + '=' + s.values[i]).join(', ')).join('; ') : '';
  const prompt = `You are a strict but fair IELTS Writing examiner and coach.
${learnerBrief()}
Task type: ${w.kind === 'task1' ? 'Academic Writing Task 1' : w.kind === 'para' ? 'ONE body paragraph for a Writing Task 2 question (not a full essay)' : 'Writing Task 2'}.
Question: ${w.prompt.q}${data}
The learner's answer (${n} words, written in ${w.mins} minutes):
"""${w.text.slice(0, 8000)}"""

${atomBlock}
Use band descriptors and marked scripts in the SOURCES as your standard when they are there; use model answers in the SOURCES for the model text.
${SRC_RULES}
${sourcesBlock(chunks)}

Reply with only JSON in this shape:
{"bands":{"tr":6.5,"cc":6,"lr":6,"gra":6},"overall":6.5,"reasons":{"tr":"1-2 sentences","cc":"","lr":"","gra":""},"sentences_total":14,"sentences_error_free":8,"structures":["relative clause"],"errors":[{"code":"ART","quote":"exact words copied from the answer","fix":"corrected words","why":"short explanation","hint":"a hint that helps the learner fix it without giving the answer"}],"weakest_paragraph":2,"model":"a short model paragraph showing how to do the weakest paragraph better","summary":"2-3 sentences","next":"the single most useful next step","atoms_used":[{"id":"A1","ok":true,"quote":"exact words from the answer"}]}
Rules: bands in steps of 0.5; "overall" is the mean of the four, rounded to the nearest 0.5. For a single paragraph, estimate the bands as if it were part of a full essay. List every language error (at most 25); "quote" must be copied exactly from the answer so it can be found, and should be as short as possible while unique. "code" is one of ${ERRLIST}. "structures" lists distinct complex-sentence types used correctly. "weakest_paragraph" is 1-based, counting paragraphs separated by blank lines. In "atoms_used", list only learned points the answer actually uses or attempts; "ok" is false when attempted but used wrongly. Explanations follow the language rule above; quote or cite sources as required.`;
  const r = await ai(prompt, { cache: false });
  if (!r || !r.bands) throw { code: 'invalid_json' };
  return { r, chunks, codes };
}
/** Grade an essay written in the offline copy. */
async function gradePendingEssay(e) {
  const w = { kind: e.kind, prompt: e.prompt, text: e.text, mins: e.mins, selfBand: e.selfBand, required: e.required || [] };
  const g = await gradeEssay(w); finishGrading(g.r, g.chunks, g.codes, w, { id: e.id, at: e.at });
}
function finishGrading(r, chunks, codes = [], w0 = null, opt = null) {
  const w = w0 || W(), n = wc(w.text), b = r.bands || {}, num = v => clamp(Math.round((Number(v) || 0) * 2) / 2, 0, 9);
  const bands = { tr: num(b.tr), cc: num(b.cc), lr: num(b.lr), gra: num(b.gra) };
  const overall = num(r.overall || (bands.tr + bands.cc + bands.lr + bands.gra) / 4);
  const errs = fixErrs(r.errors, 25).map(e => Object.assign(e, { hint: '' }));
  (Array.isArray(r.errors) ? r.errors : []).slice(0, 25).forEach((x, i) => { if (errs[i]) errs[i].hint = String(x && x.hint || ''); });
  const tot = Math.max(1, Number(r.sentences_total) || 1), efs = clamp((Number(r.sentences_error_free) || 0) / tot, 0, 1);
  const id = opt ? opt.id : uid('e'), tg = targetErrors();
  const used = (Array.isArray(r.atoms_used) ? r.atoms_used : []).map(x => { const m = /A(\d+)/.exec(String(x && x.id)); const aid = m ? codes[+m[1] - 1] : null; return aid ? { id: aid, ok: !!x.ok, quote: String(x.quote || '').slice(0, 200) } : null; }).filter(Boolean);
  for (const u of used) { const st = AS(u.id); if (u.ok) { st.used++; bumpAtom(u.id, true, 1.5); } else { st.mis++; bumpAtom(u.id, false); } }
  const missed = (w.required || []).filter(id => !used.some(u => u.id === id && u.ok));
  errs.forEach(e => { e.target = tg.includes(e.code); });
  const essay = { id, at: opt ? opt.at : Date.now(), kind: w.kind, prompt: w.prompt, text: w.text, mins: w.mins, selfBand: w.selfBand, result: { bands, overall, reasons: r.reasons || {}, errors: errs, structures: (Array.isArray(r.structures) ? r.structures : []).map(String).slice(0, 12), efs, weakest: Number(r.weakest_paragraph) || 1, model: String(r.model || ''), summary: String(r.summary || ''), next: String(r.next || ''), chunkIds: chunks.map(c => c.id), used, required: w.required || [], missed }, fixes: {} };
  essayPut(essay);
  const g = G();
  g.essays.push({ id, at: essay.at, kind: w.kind, words: n, efs, errPer100: Math.round(errs.length / Math.max(1, n) * 1000) / 10, bands, overall, structures: essay.result.structures.length, selfBand: w.selfBand, prompt: w.prompt.q.slice(0, 120), atomsUsed: used.filter(u => u.ok).length });
  logErrors(errs, 'essay'); errs.forEach(e => errExample(e.code, e.quote, e.fix, e.why));
  const seen = new Set(errs.map(e => e.code)); for (const gpx of GP) if (!seen.has(gpx.code) && n > 100) bumpMastery(gpx.id, true, .3);
  let cards = 0; for (const e of errs.filter(e => e.target && e.quote && e.fix)) if (addCard({ type: 'fix', front: 'Sửa: ' + sentenceOf(w.text, e.quote), back: e.fix + (e.why ? ' (' + e.why + ')' : ''), code: e.code, gp: ERR2GP[e.code] || '' })) cards++;
  if (cards) saveCards();
  // rolling band estimate from the last 3 full answers
  const full = g.essays.filter(e => e.kind !== 'para').slice(-3);
  if (full.length) { const p = P(); for (const c of ['tr', 'cc', 'lr', 'gra']) p.bands[c] = (Math.round(full.reduce((a, e) => a + e.bands[c], 0) / full.length * 2) / 2).toFixed(1); saveP(); }
  saveG(); if (opt) { G().done = (G().done || []).concat(id).slice(-200); saveG(); return essay; }
  markStep('write');
  w.phase = 'marking'; w.essayId = id; saveW(); wMarking();
}
function sentenceOf(text, quote) { const i = text.toLowerCase().indexOf(quote.toLowerCase()); if (i < 0) return quote; let a = Math.max(text.lastIndexOf('.', i), text.lastIndexOf('\n', i)) + 1, z = text.slice(i).search(/[.!?\n]/); z = z < 0 ? text.length : i + z + 1; return text.slice(a, z).trim().slice(0, 300); }
function markedEssay(text, errs) {
  const spans = []; let from = 0; const lower = text.toLowerCase();
  errs.forEach((e, i) => { if (!e.quote) return; let at = lower.indexOf(e.quote.toLowerCase(), from); if (at < 0) at = lower.indexOf(e.quote.toLowerCase()); if (at < 0) return; if (spans.some(s => at < s.z && at + e.quote.length > s.a)) return; spans.push({ a: at, z: at + e.quote.length, i }); from = at; });
  spans.sort((x, y) => x.a - y.a); let h = '', p = 0;
  for (const s of spans) { const e = errs[s.i]; h += esc(text.slice(p, s.a)) + `<mark data-e="${s.i}" class="${e.target ? 'tg' : ''}">${esc(text.slice(s.a, s.z))}<sup>${esc(e.code)}</sup></mark>`; p = s.z; }
  return h + esc(text.slice(p));
}
async function wMarking() {
  const w = W(), e = await essayGet(w.essayId), box = $('#wBox'); if (!e) { w.phase = 'setup'; saveW(); return wSetup(); }
  const r = e.result, chunks = r.chunkIds.map(x => Lib.chunk(x)).filter(Boolean), errs = r.errors, tg = errs.map((x, i) => [x, i]).filter(([x]) => x.target), rest = errs.map((x, i) => [x, i]).filter(([x]) => !x.target);
  const card = ([x, i]) => { const f = e.fixes[i]; return `<li class="errcard" data-i="${i}"><div class="row"><span class="chip code">${esc(x.code)}</span><span class="small">${esc(ERR[x.code])}${x.target ? ' · lỗi mục tiêu' : ''}</span></div><div>"${esc(x.quote || '(thiếu từ)')}"</div>${f ? `<p class="${f.ok ? 'ok' : 'bad'}">${f.ok ? 'Mày tự sửa đúng.' : 'Đáp án:'} <b>${esc(x.fix)}</b></p><p class="small">${esc(x.why)}</p>` : `<div class="hintbox small"></div><input type="text" placeholder="Sửa thành…" aria-label="Sửa thành"><div class="row"><button class="pri" data-fx="${i}">Kiểm tra</button><button class="ghost" data-hint="${i}">Gợi ý</button><button class="ghost" data-rev="${i}">Xem đáp án</button></div>`}</li>`; };
  box.innerHTML = `<div class="cols"><div><section class="sheet"><div class="row" style="justify-content:space-between"><h2>Kết quả · ${esc(KIND[e.kind].name)}</h2><span class="small">${fmtDate(e.at)} · ${wc(e.text)} từ · ${e.mins} phút</span></div>
    <div class="bands" style="margin:10px 0">${Object.keys(CRIT).map(c => `<div><b>${r.bands[c].toFixed(1)}</b><span class="small">${CRITVI[c]}</span></div>`).join('')}<div><b style="color:var(--ink)">${r.overall.toFixed(1)}</b><span class="small">Tổng ước lượng${e.selfBand ? ' · mày tự chấm ' + esc(e.selfBand) : ''}</span></div></div>
    <p class="small">Band do AI ước lượng, có thể lệch khoảng nửa band.</p><p>${citeHTML(r.summary, chunks)}</p>
    <details><summary class="small">Lý do từng tiêu chí</summary><ul class="list">${Object.keys(CRIT).map(c => `<li><b>${esc(CRIT[c])}</b><div>${citeHTML(r.reasons[c] || '', chunks)}</div></li>`).join('')}</ul></details>
    <h3>Bài của mày (gạch chân là lỗi, nền hồng là lỗi mục tiêu)</h3><div class="essay" id="wEssay">${markedEssay(e.text, errs)}</div></section></div>
    <aside><section class="sheet flat"><h2>Tự sửa trước</h2><p class="small">Sửa ${tg.length} lỗi mục tiêu. Bí thì xem gợi ý, rồi mới xem đáp án.</p><ul class="list" id="wFix">${tg.map(card).join('') || '<li class="muted">Không có lỗi mục tiêu nào trong bài này.</li>'}</ul>
    ${rest.length ? `<details style="margin-top:12px"><summary class="small">${rest.length} lỗi khác</summary><ul class="list" id="wFix2">${rest.map(card).join('')}</ul></details>` : ''}
    ${(r.used || []).length || (r.missed || []).length ? `<h3>Kiến thức từ sách</h3><ul class="list">${(r.used || []).map(u => { const a = Units.atom(u.id); return a ? `<li><span class="${u.ok ? 'ok' : 'bad'}">${u.ok ? 'Dùng đúng' : 'Dùng chưa đúng'}:</span> ${esc(a.title)}${u.quote ? `<div class="small">“${esc(u.quote)}”</div>` : ''}</li>` : ''; }).join('')}${(r.missed || []).map(id => { const a = Units.atom(id); return a && !(r.used || []).some(u => u.id === id) ? `<li><span class="bad">Chưa dùng:</span> ${esc(a.title)}</li>` : ''; }).join('')}</ul>` : ''}
    <div class="stat" style="margin-top:14px"><div><b>${pct(r.efs)}</b><span>câu không lỗi</span></div><div><b>${r.structures.length}</b><span>kiểu câu phức dùng đúng</span></div></div>
    <div class="row" style="margin-top:14px"><button class="red" id="wToRe">Viết lại đoạn yếu nhất</button>${askBtn({ kind: 'essay', id: e.id }, 'Hỏi gia sư về bài này')}</div></section></aside></div>`;
  const onClick = async ev => {
    const fx = ev.target.closest('[data-fx]'), hi = ev.target.closest('[data-hint]'), rv = ev.target.closest('[data-rev]'); if (!fx && !hi && !rv) return;
    const i = +(fx || hi || rv).dataset[fx ? 'fx' : hi ? 'hint' : 'rev'], x = errs[i], li = ev.target.closest('li');
    if (hi) { li.querySelector('.hintbox').textContent = x.hint || ('Loại lỗi: ' + ERR[x.code]); return; }
    const done = ok => { e.fixes[i] = { ok }; essayPut(e); if (x.code && ERR2GP[x.code]) bumpMastery(ERR2GP[x.code], ok, .5); saveG(); li.outerHTML = card([x, i]); };
    if (rv) return done(false);
    const v = li.querySelector('input').value.trim(); if (!v) return;
    if (normS(v) === normS(x.fix)) return done(true);
    li.querySelector('.hintbox').innerHTML = busyHTML(AIN() + ' đang xem…');
    try { const j = await ai(`In an IELTS essay the learner wrote "${x.quote}" (error type ${x.code}: ${x.why}). Suggested fix: "${x.fix}". The learner's own fix: "${v}". Context: "${sentenceOf(e.text, x.quote)}". Is the learner's fix correct in context? Reply with only JSON: {"ok":true}`, { tier: 'quick' }); done(!!j.ok); }
    catch (err) { li.querySelector('.hintbox').textContent = aiErr(err); }
  };
  $('#wFix').onclick = onClick; if ($('#wFix2')) $('#wFix2').onclick = onClick;
  $('#wEssay').onclick = ev => { const m = ev.target.closest('mark'); if (!m) return; const li = box.querySelector(`li[data-i="${m.dataset.e}"]`); if (li) { const d = li.closest('details'); if (d) d.open = true; li.scrollIntoView({ block: 'center', behavior: 'smooth' }); const inp = li.querySelector('input'); if (inp) inp.focus(); } };
  $('#wToRe').onclick = () => { w.phase = 'rewrite'; saveW(); wRewrite(); };
}
const paras = t => t.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
async function wRewrite() {
  const w = W(), e = await essayGet(w.essayId), box = $('#wBox'); if (!e) return wSetup();
  const ps = paras(e.text), wi = clamp((e.result.weakest || 1) - 1, 0, Math.max(0, ps.length - 1)), orig = ps[wi] || e.text, chunks = e.result.chunkIds.map(x => Lib.chunk(x)).filter(Boolean);
  box.innerHTML = `<div class="cols"><div><section class="sheet"><h2>Viết lại đoạn ${wi + 1}</h2><p class="small">Đây là đoạn yếu nhất. Sửa lỗi, làm rõ ý, thêm một cấu trúc câu phức mà mày vừa học.</p>
    <h3>Bản gốc</h3><p class="muted" style="white-space:pre-wrap">${esc(orig)}</p>
    <h3>Bản viết lại</h3><textarea class="ruled" id="wRe" rows="9" spellcheck="false" aria-label="Bản viết lại">${esc(e.rewrite ? e.rewrite.text : orig)}</textarea>
    <div class="row" style="margin-top:12px"><button class="pri" id="wReGo">Chấm bản viết lại</button><button class="ghost" id="wSkip">Bỏ qua, xong bài</button></div><div id="wReRes"></div></section></div>
    <aside><section class="sheet flat"><h2>Đoạn mẫu để tham khảo</h2><p>${citeHTML(e.result.model || 'Không có đoạn mẫu.', chunks)}</p><h3>Việc nên làm tiếp</h3><p>${citeHTML(e.result.next || '', chunks)}</p></section></aside></div>`;
  $('#wSkip').onclick = () => { w.phase = 'done'; saveW(); wDone(); };
  $('#wReGo').onclick = async () => {
    const v = $('#wRe').value.trim(); if (wc(v) < 20) return; $('#wReRes').innerHTML = busyHTML(AIN() + ' đang so hai bản…');
    try {
      const r = await ai(`${learnerBrief()}\nThe learner rewrote the weakest paragraph of their IELTS answer after feedback.\nQuestion: ${e.prompt.q}\nOriginal paragraph: """${orig}"""\nRewritten paragraph: """${v}"""\nCompare them. Reply with only JSON: {"improved":true,"comment":"2-3 sentences on what got better and what still holds it back","errors":[{"code":"ART","quote":"exact words","fix":"correction","why":"short reason"}],"band_change":"e.g. GRA 6 to 6.5, or no change"}. "code" is one of ${ERRLIST}.`, { cache: false });
      const errs = fixErrs(r.errors); logErrors(errs, 'rewrite'); e.rewrite = { text: v, at: Date.now(), improved: !!r.improved, comment: String(r.comment || ''), change: String(r.band_change || '') }; essayPut(e); saveG();
      $('#wReRes').innerHTML = `<p class="${r.improved ? 'ok' : 'bad'}">${r.improved ? 'Bản viết lại tốt hơn.' : 'Chưa cải thiện rõ.'} ${esc(r.band_change || '')}</p><p>${esc(r.comment || '')}</p>${errs.length ? errListHTML(errs) : '<p class="ok">Không còn lỗi.</p>'}<div class="row"><button class="pri" id="wFin">Xong bài</button></div>`;
      $('#wFin').onclick = () => { w.phase = 'done'; saveW(); wDone(); };
    } catch (err) { $('#wReRes').innerHTML = `<p class="muted">${esc(aiErr(err))}</p>`; }
  };
}
async function wDone() {
  const w = W(), e = await essayGet(w.essayId);
  Store.mem.wdraft = { phase: 'setup', kind: w.kind }; saveW();
  $('#wBox').innerHTML = `<section class="sheet"><h2>Xong bài</h2><p>Tổng ước lượng ${e ? e.result.overall.toFixed(1) : '–'}. Các lỗi mục tiêu đã thành thẻ ôn.</p><div class="row"><a class="btn pri" href="#hom-nay">Về Hôm nay</a><a class="btn ghost" href="#tien-bo">Xem tiến bộ</a></div></section>`;
}

