'use strict';
/* ================= AI providers =================
   One interface for every copy of the app:
   - inside Claude: Claude (the account's own sampling)
   - web / installed app: the learner's own free keys (Gemini, Groq, OpenRouter), tried in order.
   SAMPLE(prompt, opts) -> { text }, SAMPLE.json(prompt, opts) -> object. Keys stay on this device only. */
const AIP = {
  gemini: { name: 'Gemini', who: 'Google', keyUrl: 'https://aistudio.google.com/apikey', def: 'gemini-flash-latest', fast: 'gemini-flash-lite-latest', images: true,
    note: 'Miễn phí, giới hạn số lượt mỗi phút và mỗi ngày. Ở gói miễn phí, Google có dùng nội dung gửi lên để cải thiện sản phẩm.' },
  groq: { name: 'Groq', who: 'Groq', keyUrl: 'https://console.groq.com/keys', def: 'llama-3.3-70b-versatile', fast: 'llama-3.1-8b-instant', base: 'https://api.groq.com/openai/v1', images: false,
    note: 'Miễn phí, không cần thẻ. Hết lượt thì báo lỗi chứ không tính tiền. Rất nhanh, nhưng không đọc được ảnh.' },
  openrouter: { name: 'OpenRouter', who: 'OpenRouter', keyUrl: 'https://openrouter.ai/settings/keys', def: 'openrouter/free', fast: 'openrouter/free', base: 'https://openrouter.ai/api/v1', images: true,
    note: 'Dùng "openrouter/free": tự chọn một mô hình miễn phí. Chất lượng mỗi lần có thể khác nhau, hợp làm dự phòng.' }
};
const AI_LS = 'gsi_ai_v1';
let CLAUDE_SAMPLE = null, AILAST = '';
function aiCfg() {
  let c = null; try { c = JSON.parse(localStorage.getItem(AI_LS) || 'null'); } catch (e) { }
  c = c || {}; c.order = (c.order || []).filter(k => AIP[k]); for (const k of Object.keys(AIP)) if (!c.order.includes(k)) c.order.push(k);
  c.p = c.p || {}; for (const k of Object.keys(AIP)) c.p[k] = Object.assign({ key: '', model: '', on: true }, c.p[k]);
  c.use = c.use && c.use.date === today() ? c.use : { date: today(), n: {} };
  return c;
}
function aiSave(c) { try { localStorage.setItem(AI_LS, JSON.stringify(c)); } catch (e) { toast('Máy này không cho lưu cài đặt AI.'); } }
function aiChain(c = aiCfg()) { return c.order.filter(k => c.p[k].on && c.p[k].key.trim()); }
function aiCount(pid) { const c = aiCfg(); c.use.n[pid] = (c.use.n[pid] || 0) + 1; aiSave(c); }
const AIN = () => aiProviderName();
function aiProviderName() { return INCLAUDE ? 'Claude' : AILAST ? AIP[AILAST].name : (aiChain()[0] ? AIP[aiChain()[0]].name : 'AI'); }

/* pick what SAMPLE is right now */
function aiRefresh() {
  const before = !!SAMPLE;
  if (INCLAUDE) SAMPLE = CLAUDE_SAMPLE;
  else SAMPLE = navigator.onLine !== false && aiChain().length ? EXT_SAMPLE : null;
  samplePending = INCLAUDE && samplePending;
  aiStatus();
  return !before && !!SAMPLE;
}
window.addEventListener('online', () => { if (aiRefresh()) aiBecameReady(); });
window.addEventListener('offline', () => aiRefresh());
function aiBecameReady() {
  const v = location.hash.slice(1);
  if (['hom-nay', '', 'gia-su'].includes(v)) route();
  if (!INCLAUDE && pendingCount()) toast(`Đã có AI. ${pendingCount()} việc đang chờ: vào Hôm nay bấm "Xử lý ngay".`);
}

/* ---------- helpers ---------- */
const blobB64 = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(b); });
function aiJSON(t) {
  let s = String(t || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  const f = s.match(/```(?:json)?\s*([\s\S]*?)```/i); if (f) s = f[1].trim();
  try { return JSON.parse(s); } catch (e) { }
  const i = s.search(/[[{]/); if (i < 0) return undefined;
  const close = s[i] === '{' ? '}' : ']', j = s.lastIndexOf(close);
  if (j > i) { try { return JSON.parse(s.slice(i, j + 1)); } catch (e) { } }
  return undefined;
}
async function readSSE(res, pick, onText, signal) {
  const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '', text = '';
  while (true) {
    if (signal && signal.aborted) { try { rd.cancel(); } catch (e) { } throw { code: 'cancelled' }; }
    const { value, done } = await rd.read(); if (done) break;
    buf += dec.decode(value, { stream: true }); let k;
    while ((k = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1);
      if (!line.startsWith('data:')) continue; const d = line.slice(5).trim(); if (!d || d === '[DONE]') continue;
      try { const piece = pick(JSON.parse(d)); if (piece) { text += piece; onText && onText(text.replace(/<think>[\s\S]*?(<\/think>|$)/g, '')); } } catch (e) { if (e && e.code) throw e; }
    }
  }
  return text;
}
async function httpErr(res, pid) {
  let m = ''; try { const j = await res.json(); m = (j.error && (j.error.message || j.error.status)) || j.message || ''; } catch (e) { }
  const s = res.status, low = String(m).toLowerCase();
  let code = 'server';
  if (s === 429 || /quota|rate limit|resource_exhausted/.test(low)) code = 'rate_limited';
  else if (s === 401 || s === 403 || /api key not valid|invalid api key|unauthorized|permission/.test(low)) code = 'bad_key';
  else if (s === 404 || /not found|does not exist|decommissioned|no endpoints/.test(low)) code = 'bad_model';
  else if (s === 413 || /too long|context length|too large|maximum context/.test(low)) code = 'prompt_too_large';
  else if (s === 400) code = 'bad_request';
  return { code, provider: pid, status: s, msg: String(m).slice(0, 200) };
}

/* ---------- one call to one provider ---------- */
async function callProvider(pid, prompt, { json, tier, onText, signal, images }) {
  const c = aiCfg(), cf = c.p[pid], P0 = AIP[pid];
  const model = cf.model.trim() || (tier === 'quick' ? P0.fast : P0.def);
  let res;
  try {
    if (pid === 'gemini') {
      const parts = [{ text: prompt }];
      for (const b of images || []) { const u = await blobB64(b); parts.push({ inline_data: { mime_type: u.slice(5, u.indexOf(';')), data: u.slice(u.indexOf(',') + 1) } }); }
      const gen = { temperature: json ? 0.4 : 0.7 }; if (json) gen.responseMimeType = 'application/json';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:${onText ? 'streamGenerateContent?alt=sse' : 'generateContent'}`;
      res = await fetch(url, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cf.key.trim() }, body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: gen }) });
      if (!res.ok) throw await httpErr(res, pid);
      const pick = d => { const cand = (d.candidates || [])[0]; if (!cand) { if (d.promptFeedback && d.promptFeedback.blockReason) throw { code: 'blocked', provider: pid }; return ''; } return ((cand.content && cand.content.parts) || []).filter(p => !p.thought).map(p => p.text || '').join(''); };
      if (onText) return await readSSE(res, pick, onText, signal);
      const d = await res.json(), t = pick(d);
      if (!t && d.candidates && d.candidates[0] && /SAFETY|PROHIBITED|BLOCK/.test(d.candidates[0].finishReason || '')) throw { code: 'blocked', provider: pid };
      return t;
    }
    let content = prompt;
    if (images && images.length) { content = [{ type: 'text', text: prompt }]; for (const b of images) content.push({ type: 'image_url', image_url: { url: await blobB64(b) } }); }
    const body = { model, messages: [{ role: 'user', content }], temperature: json ? 0.4 : 0.7 }; if (onText) body.stream = true;
    const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cf.key.trim() };
    if (pid === 'openrouter') { headers['HTTP-Referer'] = location.origin; headers['X-Title'] = 'Gia su IELTS'; }
    res = await fetch(P0.base + '/chat/completions', { method: 'POST', signal, headers, body: JSON.stringify(body) });
    if (!res.ok) throw await httpErr(res, pid);
    if (onText) return await readSSE(res, d => ((d.choices || [])[0] || {}).delta ? d.choices[0].delta.content || '' : '', onText, signal);
    const d = await res.json(); if (d.error) throw { code: 'server', provider: pid, msg: String(d.error.message || '').slice(0, 200) };
    return String((((d.choices || [])[0] || {}).message || {}).content || '');
  } catch (e) {
    if (e && e.name === 'AbortError') throw { code: 'cancelled' };
    if (e && e.code) throw e;
    throw { code: 'net', provider: pid, msg: String(e && e.message || e).slice(0, 200) };
  }
}

/* ---------- the chain: try providers in order ---------- */
const AICACHE = new Map();
async function extRun(prompt, opts = {}) {
  if (navigator.onLine === false) throw { code: 'offline_now' };
  let chain = aiChain(); if (!chain.length) throw { code: 'no_ai' };
  if (opts.images && opts.images.length) { chain = chain.filter(k => AIP[k].images); if (!chain.length) throw { code: 'images_unavailable' }; }
  const tier = opts.modelTier || 'default', ck = opts.cache !== false && !opts.images && !opts.onText ? tier + '|' + prompt : null;
  if (ck && AICACHE.has(ck)) return AICACHE.get(ck);
  let first = null;
  for (const pid of chain) {
    try {
      const t = (await callProvider(pid, prompt, { json: opts._json, tier, onText: opts.onText, signal: opts.signal, images: opts.images })).replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      if (!t) throw { code: 'empty', provider: pid };
      AILAST = pid; aiCount(pid); aiStatus();
      if (ck) { AICACHE.set(ck, t); if (AICACHE.size > 40) AICACHE.delete(AICACHE.keys().next().value); }
      return t;
    } catch (e) {
      if (e.code === 'cancelled' || e.code === 'prompt_too_large') throw e;
      if (!first || (first.code === 'net' && e.code !== 'net')) first = e;
      console.warn('AI provider failed', pid, e.code, e.msg || '');
    }
  }
  throw Object.assign({}, first, { all: chain.length > 1 });
}
const EXT_SAMPLE = async function (prompt, opts = {}) { return { text: await extRun(prompt, opts) }; };
EXT_SAMPLE.json = async function (prompt, opts = {}) {
  const p = prompt + '\n\nReply with only valid JSON: no markdown fences, no comments, no text before or after.';
  let t = await extRun(p, Object.assign({}, opts, { _json: true, onText: null })), v = aiJSON(t);
  if (v === undefined) { t = await extRun(p + '\nYour last reply could not be parsed. Output the JSON object only.', Object.assign({}, opts, { _json: true, onText: null, cache: false })); v = aiJSON(t); }
  if (v === undefined) throw { code: 'invalid_json' };
  return v;
};

/* ---------- test one key ---------- */
async function aiTest(pid) {
  const c = aiCfg(); if (!c.p[pid].key.trim()) return { ok: false, msg: 'Chưa dán key.' };
  try { const t = await callProvider(pid, 'Reply with exactly: OK', { json: false, tier: 'quick' }); return { ok: /ok/i.test(t), msg: /ok/i.test(t) ? 'Kết nối được.' : 'Trả lời lạ: ' + t.slice(0, 60) }; }
  catch (e) { return { ok: false, msg: aiErr(e) + (e.msg ? ' (' + e.msg + ')' : '') }; }
}
async function aiModels(pid) {
  const k = aiCfg().p[pid].key.trim(); if (!k) return [];
  try {
    if (pid === 'gemini') { const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': k } }); const d = await r.json(); return (d.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/.test(m.name)).map(m => m.name.replace(/^models\//, '')); }
    const r = await fetch(AIP[pid].base + '/models', { headers: { Authorization: 'Bearer ' + k } }); const d = await r.json();
    let ids = (d.data || []).map(m => m.id); if (pid === 'openrouter') ids = ['openrouter/free'].concat(ids.filter(x => /:free$/.test(x))); else ids = ids.filter(x => !/whisper|tts|guard|embed/i.test(x));
    return ids;
  } catch (e) { return []; }
}

/* ---------- settings UI (used in the tutor page and in Hồ sơ) ---------- */
function aiSettingsHTML() {
  if (INCLAUDE) return `<p>Bản trong Claude dùng <b>Claude</b> của tài khoản mày${CLAUDE_SAMPLE ? ' (đang sẵn sàng)' : ''}.</p><p class="small">Muốn không phụ thuộc vào gói Claude: mở bản web hoặc app đã cài, vào Gia sư AI → Cài đặt AI, dán key miễn phí của Gemini, Groq hoặc OpenRouter. Dữ liệu học chuyển qua lại bằng file đồng bộ trong Hồ sơ &amp; sao lưu.</p>`;
  const c = aiCfg();
  return `<p class="small">Dán key của một hoặc vài dịch vụ (đều có gói miễn phí). Muốn trả lời nhanh nhất thì đưa <b>Groq</b> lên đầu; Gemini viết kỹ hơn nhưng chậm hơn. App thử theo thứ tự từ trên xuống: dịch vụ đầu hết lượt hay lỗi thì tự chuyển sang dịch vụ sau. Key chỉ nằm trên máy này, không có trong file đồng bộ, nên mỗi máy (laptop, iPhone) dán một lần.</p>
  <ol class="list" id="aiList" style="padding:0">${c.order.map((pid, i) => { const p = AIP[pid], cf = c.p[pid]; return `<li data-pid="${pid}">
    <div class="row" style="justify-content:space-between"><label style="display:flex;gap:8px;align-items:center;color:var(--ink);font-size:15px"><input type="checkbox" data-on ${cf.on ? 'checked' : ''}><b>${i + 1}. ${p.name}</b></label>
    <div class="row" style="gap:6px"><button class="ghost" data-up ${i ? '' : 'disabled'} aria-label="Đưa ${p.name} lên trước">↑</button><button class="ghost" data-down ${i < c.order.length - 1 ? '' : 'disabled'} aria-label="Đưa ${p.name} xuống sau">↓</button></div></div>
    <div class="small">${p.note} <a href="${p.keyUrl}" target="_blank" rel="noopener">Lấy key ${p.name}</a> · hôm nay đã gọi ${c.use.n[pid] || 0} lần</div>
    <div class="grid2" style="margin-top:8px"><label>Key<input type="password" data-key autocomplete="off" spellcheck="false" value="${esc(cf.key)}" placeholder="Dán key vào đây"></label>
    <label>Mô hình (để trống = mặc định ${esc(p.def)})<input type="text" data-model list="dl-${pid}" value="${esc(cf.model)}" placeholder="${esc(p.def)}"><datalist id="dl-${pid}"></datalist></label></div>
    <div class="row" style="margin-top:8px"><button class="ghost" data-test>Thử kết nối</button><button class="ghost" data-list>Tải danh sách mô hình</button><span class="small" data-msg></span></div></li>`; }).join('')}</ol>
  <details style="margin-top:12px"><summary><b>Cách lấy key Gemini (2 phút)</b></summary><ol class="small" style="padding-left:18px"><li>Mở <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>, đăng nhập bằng tài khoản Google.</li><li>Bấm "Create API key" (Tạo khoá API), chọn hoặc tạo một project.</li><li>Chép key, dán vào ô Key của Gemini ở trên, bấm "Thử kết nối".</li><li>Không bật thanh toán (billing) thì không bao giờ bị tính tiền: hết lượt miễn phí chỉ báo lỗi, app chuyển sang dịch vụ dự phòng.</li></ol></details>
  <p class="small">Lưu ý: đừng dán vào đây thông tin quá riêng tư (số giấy tờ, mật khẩu). Bài viết và câu hỏi được gửi cho dịch vụ AI mày chọn.</p>`;
}
function bindAiSettings(root, rerender) {
  if (INCLAUDE) return;
  const c = aiCfg();
  $$('li[data-pid]', root).forEach(li => {
    const pid = li.dataset.pid, msg = t => { li.querySelector('[data-msg]').textContent = t; };
    const save = () => { const c2 = aiCfg(); c2.p[pid].key = li.querySelector('[data-key]').value.trim(); c2.p[pid].model = li.querySelector('[data-model]').value.trim(); c2.p[pid].on = li.querySelector('[data-on]').checked; aiSave(c2); if (aiRefresh()) aiBecameReady(); };
    li.querySelector('[data-key]').onchange = save; li.querySelector('[data-model]').onchange = save; li.querySelector('[data-on]').onchange = save;
    li.querySelector('[data-test]').onclick = async e => { save(); e.target.disabled = true; msg('Đang thử…'); const r = await aiTest(pid); e.target.disabled = false; msg(r.ok ? '✓ ' + r.msg : r.msg); };
    li.querySelector('[data-list]').onclick = async e => { save(); e.target.disabled = true; msg('Đang tải…'); const ids = await aiModels(pid); e.target.disabled = false; li.querySelector('datalist').innerHTML = ids.map(x => `<option value="${esc(x)}">`).join(''); msg(ids.length ? `Có ${ids.length} mô hình: bấm vào ô Mô hình để chọn.` : 'Không tải được danh sách (kiểm tra key).'); };
    const move = d => { const c2 = aiCfg(), i = c2.order.indexOf(pid), j = i + d; if (j < 0 || j >= c2.order.length) return; [c2.order[i], c2.order[j]] = [c2.order[j], c2.order[i]]; aiSave(c2); rerender(); };
    li.querySelector('[data-up]').onclick = () => move(-1); li.querySelector('[data-down]').onclick = () => move(1);
  });
  void c;
}
function openAiSettings() {
  const draw = () => { modal('Cài đặt AI', aiSettingsHTML()); bindAiSettings($('#mBody'), draw); };
  draw();
}
