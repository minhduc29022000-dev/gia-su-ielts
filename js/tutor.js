'use strict';
/* ================= Gia sư AI: ask anything, quick grading, questions about what is open ================= */
const TUT = { id: null, mode: 'ask', busy: null };
function TI() { return Store.mem.tutidx || (Store.mem.tutidx = { threads: [] }); }
async function tutGet(id) { return Store.mem['tut_' + id] || (Store.mem['tut_' + id] = await kvGet('tut_' + id)) || (Store.mem['tut_' + id] = await cloudGet('tut_' + id)); }
function tutSave(t) {
  t.msgs = t.msgs.slice(-80); put('tut_' + t.id, t, 1200);
  const I = TI(), last = t.msgs[t.msgs.length - 1];
  I.threads = [{ id: t.id, title: t.title, at: (last && last.at) || Date.now(), n: t.msgs.length, ctx: t.ctx ? t.ctx.title : '' }].concat(I.threads.filter(x => x.id !== t.id)).slice(0, 60);
  put('tutidx', I, 1200);
}
async function tutDelete(id) { const I = TI(); I.threads = I.threads.filter(x => x.id !== id); put('tutidx', I); await drop('tut_' + id); }

/* what the learner is asking about: built from something open elsewhere in the app */
async function tutCtx(c) {
  if (!c) return null;
  try {
    if (c.kind === 'atom') { await Units.loadAll(); const a = Units.atom(c.id); if (!a) return null; const m = Units.meta(a.unit);
      return { kind: 'atom', id: a.id, title: 'Hạt: ' + a.title, text: `Point from the learner's book${m ? ' "' + m.bookTitle + '"' : ''}: ${a.title}\nExplanation: ${a.explain}\nSteps: ${(a.steps || []).join(' / ')}\nBook example: ${a.example || ''}\nCommon mistake: ${a.wrong || ''}\nIELTS use: ${a.ielts || ''}\nEveryday use: ${a.life || ''}` }; }
    if (c.kind === 'item') { await Units.loadAll(); const a = Units.atom(c.atom);
      return { kind: 'item', id: c.atom, title: 'Bài tập: ' + String(c.q).slice(0, 60), text: `${a ? 'Point: ' + a.title + ' (' + a.explain + ')\n' : ''}Exercise: ${c.q}\nModel answer: ${c.answer || ''}\nLearner's answer: ${c.mine || '(none)'}` }; }
    if (c.kind === 'unit') { const u = await Units.get(c.id); if (!u) return null;
      return { kind: 'unit', id: u.id, title: 'Phần đã đọc: ' + u.title, text: `Section the learner read: "${u.title}" from "${u.bookTitle}" ${Units.pages(u)}\nSummary: ${u.summary}\nKey points: ${(u.points || []).map(p => p.text).join(' / ')}\nPoints: ${(u.atoms || []).map(a => a.title).join('; ')}` }; }
    if (c.kind === 'essay') { const e = await essayGet(c.id); if (!e) return null; const r = e.result;
      return { kind: 'essay', id: e.id, title: 'Bài viết: ' + String(e.prompt.q).slice(0, 60), text: `${KIND[e.kind].name} prompt: ${e.prompt.q}\nLearner's answer:\n${e.text.slice(0, 3500)}${r ? `\nGrading: overall ${r.overall}, TR ${r.bands.tr}, CC ${r.bands.cc}, LR ${r.bands.lr}, GRA ${r.bands.gra}. Summary: ${r.summary}\nErrors: ${(r.errors || []).slice(0, 15).map(x => `${x.code} "${x.quote}" -> "${x.fix}"`).join('; ')}` : ''}` }; }
    if (c.kind === 'journal') { const j = G().journal.find(x => x.date === c.date); if (!j) return null;
      return { kind: 'journal', id: j.date, title: 'Nhật ký ngày ' + j.date, text: `Diary entry:\n${j.text}${j.natural ? '\nNatural version: ' + j.natural : ''}${(j.sentences || []).length ? '\nCorrections: ' + j.sentences.filter(x => !x.ok).map(x => `"${x.original}" -> "${x.corrected}"`).join('; ') : ''}` }; }
  } catch (e) { console.warn(e); }
  return null;
}
function askBtn(ctx, label = 'Hỏi gia sư AI') { return `<button class="ghost" data-go="gia-su" data-p='${esc(JSON.stringify({ ctx }))}'>${esc(label)}</button>`; }

/* small, safe markdown: bold, italic, code, lists, line breaks; [S1] citations */
function mdHTML(t, chunks) {
  const lines = String(t || '').replace(/\r/g, '').split('\n'); let h = '', list = null;
  const inline = s => citeHTML(s, chunks).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*(?!\s)(.+?)\*(?=[\s).,!?:;]|$)/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const close = () => { if (list) { h += `</${list}>`; list = null; } };
  for (const raw of lines) {
    const l = raw.trimEnd(), ul = l.match(/^\s*[-*•]\s+(.*)/), ol = l.match(/^\s*\d+[.)]\s+(.*)/), hd = l.match(/^#{1,4}\s+(.*)/);
    if (ul || ol) { const k = ul ? 'ul' : 'ol'; if (list !== k) { close(); h += `<${k}>`; list = k; } h += `<li>${inline((ul || ol)[1])}</li>`; continue; }
    close();
    if (hd) h += `<h4>${inline(hd[1])}</h4>`; else if (l.trim()) h += `<p>${inline(l)}</p>`;
  }
  close(); return h;
}

View['gia-su'] = async function (el, params = {}) {
  await Lib.loadAll(); await Units.loadAll();
  if (params.ctx) { const ctx = await tutCtx(params.ctx); const t = { id: uid('t'), title: ctx ? ctx.title : 'Cuộc trò chuyện mới', ctx, msgs: [], at: Date.now() }; Store.mem['tut_' + t.id] = t; TUT.id = t.id; TUT.fresh = true; }
  else if (params.thread) TUT.id = params.thread;
  if (TUT.id && !(await tutGet(TUT.id))) TUT.id = null;
  const t = TUT.id ? await tutGet(TUT.id) : null;
  const I = TI(), tg = targetErrors();
  const ready = !!SAMPLE, offline = !INCLAUDE && navigator.onLine === false, noKey = !INCLAUDE && !aiChain().length;
  el.innerHTML = `<header class="head"><h1>Gia sư AI</h1><p>Hỏi gì cũng được: bài vở, ngữ pháp, dịch, viết email, việc linh tinh. Cần sửa bài thì chuyển sang "Chấm &amp; sửa". Gia sư biết hồ sơ, lỗi hay mắc và sách của mày.</p></header>
  <div class="cols"><div><section class="sheet">
    <div class="row" style="justify-content:space-between"><h2 style="margin:0">${t ? esc(t.title) : 'Cuộc trò chuyện mới'}</h2><div class="row" style="gap:6px"><span class="chip">${ready ? 'Đang dùng: ' + esc(AIN()) : offline ? 'Mất mạng' : 'Chưa có AI'}</span><button class="ghost" id="tSet">Cài đặt AI</button>${t ? '<button class="ghost" id="tNew">Cuộc mới</button>' : ''}</div></div>
    ${!ready ? `<div class="list" style="margin-top:10px"><li>${offline ? '<b>Đang mất mạng.</b> Mày vẫn gõ câu hỏi được: app lưu lại và tự trả lời khi có mạng.' : noKey ? '<b>Chưa cài AI.</b> Bấm "Cài đặt AI", dán key miễn phí của Gemini (hoặc Groq, OpenRouter). Mất 2 phút, làm một lần cho mỗi máy.' : INCLAUDE ? '<b>Claude chưa bật.</b> ' + esc(aiErr({ code: 'no_ai' })) : esc(aiErr({ code: 'no_ai' }))}${noKey && !offline ? '<div class="row" style="margin-top:8px"><button class="pri" id="tSet2">Cài đặt AI ngay</button></div>' : ''}</li></div>` : ''}
    ${t && t.ctx ? `<details class="list" style="margin-top:10px"><summary><b>Đang hỏi về:</b> ${esc(t.ctx.title)}</summary><div class="small" style="white-space:pre-wrap;margin-top:6px">${esc(t.ctx.text.slice(0, 1500))}</div></details>` : ''}
    <div id="tLog" class="tlog" aria-live="polite">${t && t.msgs.length ? t.msgs.map((m, i) => msgHTML(m, i)).join('') : `<div class="empty">Hỏi gì cũng được. Ví dụ:</div><div class="row" id="tSug" style="justify-content:center">${tutSuggestions(t, tg).map(s => `<button class="ghost" data-sug="${esc(s)}">${esc(s)}</button>`).join('')}</div>`}</div>
    <div class="row" style="margin-top:12px"><button class="${TUT.mode === 'ask' ? 'pri' : 'ghost'}" data-mode="ask" aria-pressed="${TUT.mode === 'ask'}">Hỏi gì cũng được</button><button class="${TUT.mode === 'grade' ? 'pri' : 'ghost'}" data-mode="grade" aria-pressed="${TUT.mode === 'grade'}">Chấm &amp; sửa</button>
      <span class="small">${TUT.mode === 'grade' ? 'Dán câu, đoạn hay cả bài tiếng Anh: gia sư gạch lỗi, sửa, giải thích, và ghi lỗi vào sổ.' : 'Hỏi bài, nhờ dịch, viết email, giải thích, lên kế hoạch, tán gẫu… bằng tiếng Việt hay tiếng Anh.'}</span></div>
    <textarea id="tIn" rows="${TUT.mode === 'grade' ? 7 : 3}" style="margin-top:10px" placeholder="${TUT.mode === 'grade' ? 'Dán đoạn văn tiếng Anh cần chấm…' : 'Hỏi gì cũng được… (Ctrl + Enter để gửi)'}" aria-label="Nội dung gửi gia sư"></textarea>
    <div class="row" style="margin-top:8px;justify-content:space-between"><span class="small" id="tWc"></span><div class="row"><button class="ghost" id="tStop" hidden>Dừng</button><button class="red" id="tSend">${TUT.mode === 'grade' ? 'Chấm' : 'Gửi'}</button></div></div>
  </section></div>
  <aside><section class="sheet flat"><h2>Các cuộc trước</h2>${I.threads.length ? `<ul class="list">${I.threads.slice(0, 30).map(x => `<li class="row" style="justify-content:space-between;gap:6px${x.id === TUT.id ? ';outline:2px solid var(--blue)' : ''}"><button class="ghost" data-th="${esc(x.id)}" style="flex:1;justify-content:flex-start;text-align:left;min-width:0"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.title)}</span></button><button class="ghost" data-del="${esc(x.id)}" aria-label="Xoá cuộc ${esc(x.title)}">✕</button></li>`).join('')}</ul>` : '<p class="small">Chưa có cuộc nào. Lịch sử lưu trên máy và nằm trong file đồng bộ.</p>'}
    <h3>Mẹo</h3><ul class="small" style="padding-left:18px"><li>Ở Luyện kiến thức, Sách, Nhật ký, bài viết đã chấm đều có nút "Hỏi gia sư AI" để hỏi đúng về cái đang mở.</li><li>Câu trả lời có nguồn từ sách của mày thì hiện nhãn trang, bấm để xem đoạn gốc.</li><li>Thấy câu trả lời hay thì bấm "Lưu thẻ ôn" để ôn lại theo lịch.</li></ul></section></aside></div>`;
  $('#tSet').onclick = () => openAiSettings(); if ($('#tSet2')) $('#tSet2').onclick = () => openAiSettings();
  if ($('#tNew')) $('#tNew').onclick = () => { TUT.id = null; View['gia-su'](el); };
  $$('[data-mode]', el).forEach(b => b.onclick = () => { if (TUT.busy) return; TUT.mode = b.dataset.mode; const v = $('#tIn').value; View['gia-su'](el).then(() => { $('#tIn').value = v; $('#tIn').focus(); }); });
  const inp = $('#tIn'); inp.oninput = () => { $('#tWc').textContent = TUT.mode === 'grade' && inp.value.trim() ? wc(inp.value) + ' từ' : ''; };
  inp.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#tSend').click(); } };
  $('#tSend').onclick = () => tutSend(el);
  $('#tStop').onclick = () => { if (TUT.busy) TUT.busy.abort(); };
  el.querySelector('aside').onclick = async e => {
    const th = e.target.closest('[data-th]'), del = e.target.closest('[data-del]');
    if (th) { TUT.id = th.dataset.th; View['gia-su'](el); }
    if (del) { const id = del.dataset.del; if (del.dataset.arm) { await tutDelete(id); if (TUT.id === id) TUT.id = null; View['gia-su'](el); } else { del.dataset.arm = 1; del.textContent = 'Xoá?'; setTimeout(() => { if (del.isConnected) { delete del.dataset.arm; del.textContent = '✕'; } }, 3000); } }
  };
  $('#tLog').onclick = e => {
    const s = e.target.closest('[data-sug]'); if (s) { inp.value = s.dataset.sug; inp.focus(); return; }
    const c = e.target.closest('[data-card]'); if (c) { tutCard(+c.dataset.card); return; }
    const cp = e.target.closest('[data-copy]'); if (cp) { const m = t && t.msgs[+cp.dataset.copy]; if (m) navigator.clipboard.writeText(m.t).then(() => toast('Đã chép.'), () => toast('Không chép được.')); return; }
    const rt = e.target.closest('[data-retry]'); if (rt) { tutAnswer(el, true); }
  };
  const log = $('#tLog'); log.scrollTop = log.scrollHeight;
  if (t && ready && t.msgs.length && t.msgs[t.msgs.length - 1].r === 'u' && t.msgs[t.msgs.length - 1].pending) tutAnswer(el);
  if (TUT.fresh) { TUT.fresh = false; inp.focus(); }
};
function tutSuggestions(t, tg) {
  if (t && t.ctx) return { atom: ['Giải thích lại cho tao dễ hiểu hơn', 'Cho tao 5 câu luyện từ dễ đến khó, đáp án để cuối', 'Dùng cái này trong Task 2 thế nào?'], item: ['Sao câu của tao sai?', 'Cho tao thêm 3 câu giống vậy'], unit: ['Tóm tắt phần này thành 5 ý dễ nhớ', 'Đố tao 5 câu về phần này'], essay: ['Lỗi nào làm tao mất điểm nhiều nhất?', 'Viết lại mở bài cho tao lên band 7.5', 'Làm sao tăng điểm Coherence?'], journal: ['Câu nào của tao nghe chưa tự nhiên?', 'Dạy tao 3 cách nói hay hơn'] }[t.ctx.kind] || [];
  return [`Giải thích lỗi ${tg[0]} (${ERR[tg[0]]}) mà tao hay mắc`, 'Khác nhau giữa "affect" và "effect"?', 'Dịch giúp tao tin nhắn này sang tiếng Anh tự nhiên', 'Viết giúp tao email xin nghỉ một ngày', 'Lên lịch ôn thi 4 tuần cho tao'];
}
function msgHTML(m, i) {
  if (m.r === 'u') return `<div class="tmsg me"><div class="tb">${m.mode === 'grade' ? '<span class="chip">Chấm &amp; sửa</span> ' : ''}<span style="white-space:pre-wrap">${esc(m.t)}</span>${m.pending ? '<div class="small">Đang chờ AI trả lời…</div>' : ''}</div></div>`;
  const chunks = (m.chunkIds || []).map(x => Lib.chunk(x)).filter(Boolean);
  const body = m.err ? `<p class="muted">${esc(m.t)}</p><button class="ghost" data-retry>Thử lại</button>` : m.grade ? gradeHTML(m.grade, m.src || '') : mdHTML(m.t, chunks);
  return `<div class="tmsg ai"><div class="tb">${body}${m.err ? '' : `<div class="row tact"><span class="small">${esc(m.by || '')}</span><button class="ghost" data-copy="${i}">Chép</button>${m.grade ? '' : `<button class="ghost" data-card="${i}">Lưu thẻ ôn</button>`}</div>`}</div></div>`;
}
function gradeHTML(g, src) {
  const errs = g.errors || [];
  return `${g.comment ? `<p>${esc(g.comment)}</p>` : ''}${src ? `<div class="essay" style="font-size:16px;line-height:1.9">${markedEssay(src, errs)}</div>` : ''}${errListHTML(errs)}${g.corrected && g.corrected.trim() !== src.trim() ? `<h4>Bản đã sửa</h4><p style="white-space:pre-wrap">${esc(g.corrected)}</p>` : ''}${g.better ? `<h4>Nâng cấp một câu</h4><p class="pen">${esc(g.better)}</p>${g.better_why ? `<p class="small">${esc(g.better_why)}</p>` : ''}` : ''}${g.band ? `<p class="small">Ước lượng: ${esc(g.band)} (chỉ để tham khảo).</p>` : ''}`;
}
async function tutSend(el) {
  const v = $('#tIn').value.trim(); if (!v || TUT.busy) return;
  let t = TUT.id ? await tutGet(TUT.id) : null;
  if (!t) { t = { id: uid('t'), title: '', ctx: null, msgs: [], at: Date.now() }; TUT.id = t.id; }
  if (!t.title || t.title === 'Cuộc trò chuyện mới') t.title = (TUT.mode === 'grade' ? 'Chấm: ' : '') + v.replace(/\s+/g, ' ').slice(0, 60);
  t.msgs.push({ r: 'u', t: v.slice(0, 8000), mode: TUT.mode, at: Date.now(), pending: true }); tutSave(t);
  await View['gia-su'](el);
  if (!SAMPLE) toast(navigator.onLine === false && !INCLAUDE ? 'Đã lưu câu hỏi. Có mạng là gia sư trả lời.' : aiErr({ code: 'no_ai' }));
}
async function tutAnswer(el, retry) {
  const t = await tutGet(TUT.id); if (!t || TUT.busy) return;
  if (retry && t.msgs.length && t.msgs[t.msgs.length - 1].r === 'a') { t.msgs.pop(); t.msgs[t.msgs.length - 1].pending = true; }
  const q = t.msgs[t.msgs.length - 1]; if (!q || q.r !== 'u') return;
  const log = $('#tLog'), live = document.createElement('div'); live.className = 'tmsg ai'; live.innerHTML = `<div class="tb">${busyHTML(AIN() + ' đang ' + (q.mode === 'grade' ? 'chấm…' : 'nghĩ…'))}</div>`; log.appendChild(live); log.scrollTop = log.scrollHeight;
  const ctl = new AbortController(); TUT.busy = ctl; $('#tStop').hidden = false; $('#tSend').disabled = true;
  const finish = m => { q.pending = false; t.msgs.push(Object.assign({ r: 'a', at: Date.now(), by: AIN() }, m)); tutSave(t); TUT.busy = null; if ($('#tLog') === log) View['gia-su'](el); };
  try {
    if (q.mode === 'grade') {
      const r = await ai(`${learnerBrief()}\n${t.ctx ? 'CONTEXT the learner is working on:\n' + t.ctx.text.slice(0, 2500) + '\n' : ''}The learner pasted this English text to be checked:\n"""${q.t.slice(0, 6000)}"""\nIf it contains a request in Vietnamese, follow it while checking the English. Find every grammar, vocabulary, spelling and punctuation error and anything clearly unnatural. Keep their voice in corrections.\nReply with only JSON: {"comment":"2-3 sentences in Vietnamese: overall verdict and the single most important thing to fix","errors":[{"code":"ART","quote":"exact wrong words copied from the text","fix":"correction","why":"short reason in Vietnamese"}],"corrected":"the whole text corrected","better":"one sentence from the text upgraded to band 8 style","better_why":"why it is better, in Vietnamese","band":"rough Lexical/Grammar band estimate if the text is at least 80 words, else empty"}. "code" is one of ${ERRLIST}.`, { cache: false, signal: ctl.signal });
      const errs = fixErrs(r.errors, 30); logErrors(errs, 'tutor'); errs.forEach(e => errExample(e.code, e.quote, e.fix, e.why)); saveG();
      finish({ t: String(r.comment || 'Đã chấm.'), grade: { comment: String(r.comment || ''), errors: errs, corrected: String(r.corrected || ''), better: String(r.better || ''), better_why: String(r.better_why || ''), band: String(r.band || '') }, src: q.t.slice(0, 6000) });
      return;
    }
    const chunks = Lib.search(q.t + ' ' + (t.ctx ? t.ctx.title : ''), { k: 4 }).slice(0, wc(q.t) < 3 && !t.ctx ? 0 : 4);
    const hist = t.msgs.slice(0, -1).slice(-12).map(m => (m.r === 'u' ? 'Learner: ' : 'Tutor: ') + (m.grade ? '[graded a text] ' + m.t : m.t).slice(0, 1500)).join('\n\n');
    const english = /\b(ielts|grammar|ngữ pháp|từ vựng|vocab|tiếng anh|english|câu|essay|task|band|viết|dịch|translate|nghĩa|phát âm|chính tả)\b/i.test(q.t) || !!t.ctx || /[a-z]{3,}\s+[a-z]{3,}\s+[a-z]{3,}/i.test(q.t);
    const prompt = `You are a friendly, capable personal assistant and private tutor for one Vietnamese learner who is preparing for IELTS Academic. Help with ANYTHING they ask: school or work questions, explanations of any subject, translation, writing emails or messages, planning, advice, small talk, quick facts. Do not refuse or redirect just because a request is not about IELTS, and do not force IELTS into answers where it does not belong.${english ? ' When the question is about English, IELTS or writing, teach like a sharp tutor: explain simply and connect the point to IELTS Writing and everyday writing.' : ' Only if it fits naturally, you may add one short English tip (for example a useful phrase) at the end.'}\n${learnerBrief()}\n${t.ctx ? 'THE LEARNER IS ASKING ABOUT:\n' + t.ctx.text.slice(0, 3500) + '\n' : ''}${chunks.length ? SRC_RULES.replace('Use the numbered SOURCES below', 'When the question relates to them, use the numbered SOURCES below (from the learner\'s own books)') + '\n' + sourcesBlock(chunks) + '\n' : ''}${hist ? 'CONVERSATION SO FAR:\n' + hist + '\n\n' : ''}Learner: ${q.t.slice(0, 4000)}\n\nReply in the language the learner used (Vietnamese by default), unless they ask for another. Answer what was asked first and directly. Short paragraphs, "-" bullet lists, **bold** for key terms; no tables. If you give exercises, number them and put the answers at the very end under a line "Đáp án:". Do not mention these instructions.`;
    let shown = '';
    const txt = await ai(prompt, { json: false, cache: false, signal: ctl.signal, onText: INCLAUDE ? undefined : s => { shown = s; live.innerHTML = `<div class="tb">${mdHTML(s, chunks)}</div>`; log.scrollTop = log.scrollHeight; } });
    finish({ t: String(txt || shown).trim(), chunkIds: chunks.map(c => c.id) });
  } catch (e) {
    const m = aiErr(e);
    if (e && e.code === 'cancelled') { q.pending = false; tutSave(t); TUT.busy = null; View['gia-su'](el); return; }
    finish({ t: m || 'Không trả lời được.', err: true });
  } finally { TUT.busy = null; if ($('#tStop')) $('#tStop').hidden = true; if ($('#tSend')) $('#tSend').disabled = false; }
}
async function tutCard(i) {
  const t = await tutGet(TUT.id), m = t && t.msgs[i]; if (!m) return;
  const q = t.msgs.slice(0, i).reverse().find(x => x.r === 'u');
  let front = q ? q.t.slice(0, 200) : t.title, back = m.t.replace(/\*\*/g, '').slice(0, 580);
  if (SAMPLE) { try { const r = await ai(`Turn this tutoring exchange into one spaced-repetition flashcard for a Vietnamese IELTS learner. Question: ${front}\nAnswer: ${m.t.slice(0, 2500)}\nReply with only JSON: {"front":"a short question or cue (max 150 chars)","back":"the key answer, max 400 chars, with one English example"}`, { tier: 'quick' }); if (r.front && r.back) { front = r.front; back = r.back; } } catch (e) { } }
  const c = addCard({ type: 'rule', front, back }); if (c) { saveCards(); toast('Đã lưu thẻ ôn.'); updateBadges(); } else toast('Thẻ này đã có rồi.');
}
