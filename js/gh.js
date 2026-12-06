'use strict';
/* ================= automatic sync through the learner's own private GitHub repo =================
   Web / installed copy only. Every syncable key is one file d/<key>.gsi in the repo, encrypted on this
   device (AES-GCM, key from the learner's passphrase via PBKDF2; gzip first when the browser can).
   Pull: compare the repo tree with what we last saw, fetch only changed files, merge through Backup.importAll
   (which only ever adds or keeps the newer copy). Push: one commit with every changed file.
   Token and derived key stay in this browser only. */
const GH_LS = 'gsi_gh_v1', GH_ST = 'gsi_gh_state_v1', GH_API = 'https://api.github.com';
const GH_KEY_RE = /^(profile|progress|libidx|books|topics|vi|tutidx|lib_[\w-]+|unit_[a-z0-9]+|essay_[a-z0-9]+|cards_\d+|ex:[\w:-]+|pend_[a-z0-9]+|tut_[a-z0-9]+)$/i;
const GH_SKIP = new Set(['_u', 'lastImport', 'lastExport', 'lastSnap', 'snaps', 'cardShards']);
const GH = {
  key: null, running: false, again: false, timer: null, last: 0, err: '', busyMsg: '',
  cfg() { try { return JSON.parse(localStorage.getItem(GH_LS) || 'null'); } catch (e) { return null; } },
  saveCfg(c) { try { if (c) localStorage.setItem(GH_LS, JSON.stringify(c)); else localStorage.removeItem(GH_LS); } catch (e) { } },
  state() { try { return JSON.parse(localStorage.getItem(GH_ST) || 'null') || { head: '', tree: '', files: {} }; } catch (e) { return { head: '', tree: '', files: {} }; } },
  saveState(s) { try { localStorage.setItem(GH_ST, JSON.stringify(s)); } catch (e) { console.warn('gh state too big', e); } },
  on() { return !INCLAUDE && !!this.cfg(); }
};

/* ---------- small helpers ---------- */
function ghB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function ghUnB64(b) { const s = atob(b.replace(/\s/g, '')), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function ghStable(v) {
  if (Array.isArray(v)) return '[' + v.map(ghStable).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => !GH_SKIP.has(k) && v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + ghStable(v[k])).join(',') + '}';
  const j = JSON.stringify(v); return j === undefined ? 'null' : j;
}
function ghHash(v) { const s = ghStable(v); let h1 = 0x811c9dc5, h2 = 0x1b873593; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); } return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36) + s.length.toString(36); }
const ghPath = k => 'd/' + k.replace(/:/g, '~') + '.gsi';
const ghKeyOf = p => p.slice(2, -4).replace(/~/g, ':');
async function ghStream(u8, Cls, mode) { const s = new Blob([u8]).stream().pipeThrough(new Cls(mode)); return new Uint8Array(await new Response(s).arrayBuffer()); }
async function ghDerive(pass, saltB64, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: ghUnB64(saltB64), iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}
async function ghKey() { if (GH.key) return GH.key; const c = GH.cfg(); if (!c || !c.k) throw { code: 'nokey' }; GH.key = await crypto.subtle.importKey('raw', ghUnB64(c.k), 'AES-GCM', false, ['encrypt', 'decrypt']); return GH.key; }
async function ghEnc(obj, key) {
  let u = new TextEncoder().encode(JSON.stringify(obj)), z = 'p';
  if (typeof CompressionStream !== 'undefined') { try { u = await ghStream(u, CompressionStream, 'gzip'); z = 'z'; } catch (e) { } }
  const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key || await ghKey(), u));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return 'GSI1' + z + ':' + ghB64(out);
}
async function ghDec(text, key) {
  const t = String(text).trim(); if (!/^GSI1[zp]:/.test(t)) throw { code: 'format' };
  const raw = ghUnB64(t.slice(6)); let u;
  try { u = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key || await ghKey(), raw.slice(12))); } catch (e) { throw { code: 'badpass' }; }
  if (t[4] === 'z') u = await ghStream(u, DecompressionStream, 'gzip');
  return JSON.parse(new TextDecoder().decode(u));
}
async function ghApi(path, { method = 'GET', body, token } = {}) {
  const c = GH.cfg(), tk = token || (c && c.token);
  let r;
  try { r = await fetch(GH_API + path, { method, cache: 'no-store', headers: Object.assign({ Authorization: 'Bearer ' + tk, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined }); }
  catch (e) { throw { code: 'net' }; }
  if (!r.ok) { let m = ''; try { m = (await r.json()).message || ''; } catch (e) { } throw { code: 'http', status: r.status, msg: m }; }
  return r.status === 204 ? null : r.json();
}
function ghErrText(e) {
  if (!e) return 'Lỗi không rõ.';
  if (e.code === 'net') return 'Không kết nối được GitHub (mất mạng?).';
  if (e.code === 'badpass') return 'Sai mật khẩu mã hoá.';
  if (e.code === 'public') return 'Kho này đang để công khai. Vào Settings của kho, đổi sang Private rồi thử lại.';
  if (e.code === 'http') {
    if (e.status === 401) return 'Token sai hoặc đã hết hạn. Tạo token mới rồi dán lại.';
    if (e.status === 403) return /rate limit/i.test(e.msg) ? 'GitHub tạm giới hạn số lần gọi. Đợi ít phút.' : 'Token chưa có quyền ghi vào kho (cần Contents: Read and write).';
    if (e.status === 404) return 'Không thấy kho. Kiểm tra tên kho, và token phải được cấp quyền cho đúng kho này.';
    return 'GitHub báo lỗi ' + e.status + (e.msg ? ': ' + e.msg : '') + '.';
  }
  return e.message || String(e.code || e);
}

/* ---------- connect a device ---------- */
async function ghConnect(repo, token, pass, pass2, onStatus) {
  repo = repo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, ''); token = token.trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw { message: 'Tên kho phải có dạng tên-tài-khoản/tên-kho.' };
  if (!token) throw { message: 'Chưa dán token.' };
  if (pass.length < 8) throw { message: 'Mật khẩu mã hoá cần ít nhất 8 ký tự.' };
  onStatus('Đang kiểm tra kho…');
  const info = await ghApi(`/repos/${repo}`, { token });
  if (!info.private) throw { code: 'public' };
  const branch = info.default_branch || 'main';
  let meta = null;
  try { const f = await ghApi(`/repos/${repo}/contents/gsi.json?ref=${encodeURIComponent(branch)}`, { token }); meta = JSON.parse(new TextDecoder().decode(ghUnB64(f.content))); }
  catch (e) { if (!(e.code === 'http' && (e.status === 404 || e.status === 409))) throw e; }
  let key;
  if (meta && meta.salt) {
    onStatus('Đang mở khoá dữ liệu…');
    key = await ghDerive(pass, meta.salt, meta.iter || 310000);
    const ok = await ghDec(meta.check, key).catch(() => null); if (ok !== 'gia-su-ielts-ok') throw { code: 'badpass' };
  } else {
    if (pass !== pass2) throw { message: 'Máy đầu tiên: nhập mật khẩu mã hoá hai lần giống nhau.' };
    onStatus('Đang tạo khoá mã hoá…');
    const salt = ghB64(crypto.getRandomValues(new Uint8Array(16))), iter = 310000;
    key = await ghDerive(pass, salt, iter);
    const m = { app: 'gia-su-ielts', v: 1, salt, iter, check: await ghEnc('gia-su-ielts-ok', key), note: 'Dữ liệu học của Gia sư IELTS, đã mã hoá. Đừng sửa tay.' };
    await ghApi(`/repos/${repo}/contents/gsi.json`, { method: 'PUT', token, body: { message: 'Khởi tạo kho dữ liệu Gia sư IELTS', content: ghB64(new TextEncoder().encode(JSON.stringify(m, null, 1))), branch } });
  }
  const raw = ghB64(new Uint8Array(await crypto.subtle.exportKey('raw', key)));
  GH.saveCfg({ repo, branch, token, k: raw, at: Date.now() }); GH.key = null;
  GH.saveState({ head: '', tree: '', files: {} });
  onStatus('Đang đồng bộ lần đầu…');
  await ghSync(true, onStatus);
}
function ghDisconnect() { GH.saveCfg(null); GH.key = null; try { localStorage.removeItem(GH_ST); } catch (e) { } GH.paint(); }

/* ---------- one sync round ---------- */
async function ghLocalKeys() { const ks = new Set(await kvKeys()); for (const k of Object.keys(Store.mem)) if (Store.mem[k]) ks.add(k); return [...ks].filter(k => GH_KEY_RE.test(k)); }
async function ghPool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const x = items[i++]; await fn(x); } })); }
async function ghPull(st, onStatus) {
  const c = GH.cfg(), ref = await ghApi(`/repos/${c.repo}/git/ref/heads/${encodeURIComponent(c.branch)}`), head = ref.object.sha;
  if (head === st.head && st.tree) return { head, tree: st.tree, got: 0 };
  const commit = await ghApi(`/repos/${c.repo}/git/commits/${head}`), tree = commit.tree.sha;
  const t = await ghApi(`/repos/${c.repo}/git/trees/${tree}?recursive=1`);
  const todo = (t.tree || []).filter(e => e.type === 'blob' && /^d\/.+\.gsi$/.test(e.path) && (!st.files[e.path] || st.files[e.path].sha !== e.sha));
  const remote = {}, got = {};
  if (todo.length) {
    let n = 0;
    await ghPool(todo, 6, async e => {
      const b = await ghApi(`/repos/${c.repo}/git/blobs/${e.sha}`);
      const text = new TextDecoder().decode(ghUnB64(b.content));
      remote[ghKeyOf(e.path)] = await ghDec(text); got[e.path] = e.sha;
      n++; if (onStatus && todo.length > 5) onStatus(`Đang nhận dữ liệu ${n}/${todo.length}…`);
    });
    await ghMerge(remote);
    for (const [p, sha] of Object.entries(got)) { const k = ghKeyOf(p); st.files[p] = { sha, h: ghHash(remote[k]) }; }
  }
  return { head, tree, got: todo.length };
}
async function ghMerge(R) {
  const cards = []; Object.keys(R).filter(k => /^cards_\d+$/.test(k)).sort().forEach(k => cards.push(...((R[k] && R[k].list) || [])));
  const d = { app: 'gia-su-ielts-sach', v: 2, core: { profile: R.profile || null, progress: R.progress || null, cards: cards.length ? cards : null, topics: R.topics || null },
    libidx: R.libidx || { docs: [] }, lib: {}, books: R.books || { units: [] }, units: {}, essays: {}, extra: {}, tutidx: R.tutidx || null, vi: R.vi || null };
  for (const [k, v] of Object.entries(R)) {
    if (k.startsWith('lib_')) d.lib[k] = v; else if (k.startsWith('unit_')) d.units[k.slice(5)] = v; else if (k.startsWith('essay_')) d.essays[k.slice(6)] = v;
    else if (/^(ex:|pend_|tut_)/.test(k)) d.extra[k] = v;
  }
  if (!d.core.progress) delete d.core.progress; if (!d.core.profile) delete d.core.profile; if (!d.core.cards) delete d.core.cards; if (!d.core.topics) delete d.core.topics;
  const keepImport = G().lastImport; await Backup.importAll(JSON.stringify(d)); G().lastImport = keepImport;
}
async function ghPush(st, base, onStatus) {
  const c = GH.cfg(), changed = [];
  for (const k of await ghLocalKeys()) {
    const v = Store.mem[k] || await kvGet(k); if (!v) continue;
    const p = ghPath(k), h = ghHash(v); if (!st.files[p] || st.files[p].h !== h) changed.push({ k, p, h, v });
  }
  if (!changed.length) return base;
  let head = base.head, tree = base.tree, i = 0;
  while (i < changed.length) {
    const batch = []; let size = 0;
    while (i < changed.length && (size < 3.5e6 || !batch.length)) { const x = changed[i++]; x.content = await ghEnc(x.v); size += x.content.length; batch.push(x); }
    if (onStatus && changed.length > 5) onStatus(`Đang gửi dữ liệu ${i}/${changed.length}…`);
    const nt = await ghApi(`/repos/${c.repo}/git/trees`, { method: 'POST', body: { base_tree: tree, tree: batch.map(x => ({ path: x.p, mode: '100644', type: 'blob', content: x.content })) } });
    const cm = await ghApi(`/repos/${c.repo}/git/commits`, { method: 'POST', body: { message: `Đồng bộ ${batch.length} mục từ ${/iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'máy tính'}`, tree: nt.sha, parents: [head] } });
    await ghApi(`/repos/${c.repo}/git/refs/heads/${encodeURIComponent(c.branch)}`, { method: 'PATCH', body: { sha: cm.sha, force: false } });
    const shaOf = new Map((nt.tree || []).map(e => [e.path, e.sha]));
    for (const x of batch) st.files[x.p] = { sha: shaOf.get(x.p) || '', h: x.h };
    head = cm.sha; tree = nt.sha; st.head = head; st.tree = tree; GH.saveState(st);
  }
  return { head, tree };
}
async function ghSync(force, onStatus) {
  if (!GH.on() || navigator.onLine === false) return false;
  if (GH.running) { GH.again = true; return false; }
  GH.running = true; GH.err = ''; GH.busyMsg = 'đang đồng bộ…'; GH.paint();
  const st = GH.state(); let pulled = 0;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const base = await ghPull(st, onStatus); pulled += base.got; st.head = base.head; st.tree = base.tree; GH.saveState(st);
      try { await ghPush(st, base, onStatus); break; }
      catch (e) { if (e.code === 'http' && (e.status === 422 || e.status === 409) && attempt < 2) { st.head = ''; continue; } throw e; }
    }
    GH.last = Date.now(); GH.saveState(st);
  } catch (e) { GH.err = ghErrText(e); console.warn('gh sync', e); }
  GH.running = false; GH.busyMsg = ''; GH.paint();
  if (pulled) ghAfterPull();
  if (GH.again) { GH.again = false; setTimeout(() => ghSync(), 1500); }
  return !GH.err;
}
function ghAfterPull() {
  const v = location.hash.slice(1) || 'hom-nay', a = document.activeElement, typing = a && /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName);
  if (!typing && !['viet', 'gia-su', 'chep', 'nhat-ky', 'hat', 'on-the'].includes(v) && $('#modal').hidden) route();
  else toast('Đã nhận dữ liệu mới từ máy khác.');
}
GH.soon = function () { if (!GH.on()) return; clearTimeout(GH.timer); GH.timer = setTimeout(() => ghSync(), 15000); };
GH.paint = function () {
  if (INCLAUDE) return; const s = $('#sSync'), d = $('#dSync'); if (!s) return;
  if (!GH.on()) { s.textContent = 'Lưu: trên máy này'; d.classList.remove('on'); return; }
  d.classList.toggle('on', !GH.err && navigator.onLine !== false);
  s.textContent = GH.busyMsg ? 'GitHub: ' + GH.busyMsg : GH.err ? 'GitHub: lỗi, bấm Hồ sơ để xem' : navigator.onLine === false ? 'GitHub: mất mạng, sẽ đồng bộ sau' : GH.last ? 'GitHub: đã đồng bộ ' + new Date(GH.last).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : 'GitHub: đã kết nối';
  const box = $('#ghBox'); if (box && !box.contains(document.activeElement)) box.innerHTML = ghHTML(), ghBind();
};
/* push soon after any save */
{ const t0 = Backup.touch.bind(Backup); Backup.touch = function () { t0(); GH.soon(); }; }
function ghStart() {
  if (INCLAUDE) return;
  GH.paint();
  if (!GH.on()) return;
  setTimeout(() => ghSync(), 1200);
  setInterval(() => { if (document.visibilityState === 'visible') ghSync(); }, 3 * 6e4);
  document.addEventListener('visibilitychange', () => ghSync());
  window.addEventListener('online', () => ghSync());
  window.addEventListener('offline', () => GH.paint());
}

/* ---------- settings block (Hồ sơ & sao lưu) ---------- */
function ghHTML() {
  if (INCLAUDE) return `<b>Đồng bộ tự động qua GitHub</b><div class="small">Chạy ở bản web và app cài trên laptop, iPhone: dữ liệu tự đồng bộ giữa các máy qua kho GitHub riêng tư, không cần Claude.</div>`;
  const c = GH.cfg();
  if (c) return `<b>Đồng bộ tự động qua GitHub</b><div class="small">Kho <b>${esc(c.repo)}</b> (riêng tư, đã mã hoá). Có mạng là tự gửi và nhận thay đổi. ${GH.last ? 'Lần gần nhất: ' + new Date(GH.last).toLocaleString('vi-VN') + '.' : ''}</div>
    ${GH.err ? `<p class="bad small" style="margin:6px 0">${esc(GH.err)}</p>` : ''}<div class="row" style="margin-top:8px"><button class="pri" id="ghNow" ${GH.running ? 'disabled' : ''}>${GH.running ? 'Đang đồng bộ…' : 'Đồng bộ ngay'}</button><button class="ghost" id="ghOff">Ngắt kết nối máy này</button></div><div id="ghMsg" class="small"></div>`;
  const user = (location.hostname.match(/^([\w-]+)\.github\.io$/) || [])[1] || '';
  return `<b>Đồng bộ tự động qua GitHub</b><div class="small">Laptop, iPhone tự có dữ liệu mới của nhau mỗi khi có mạng, không cần Claude, không cần gửi file. Dữ liệu được mã hoá ngay trên máy bằng mật khẩu của mày trước khi gửi lên.</div>
    <details style="margin-top:6px"><summary class="small"><b>Làm một lần (5 phút)</b></summary><ol class="small" style="padding-left:18px">
      <li>Tạo kho: mở <a href="https://github.com/new" target="_blank" rel="noopener">github.com/new</a>, tên <b>gia-su-data</b>, chọn <b>Private</b>, bấm Create repository.</li>
      <li>Tạo token: mở <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">trang tạo token</a>. Đặt tên; Expiration chọn 1 năm; Repository access chọn <b>Only select repositories</b> → gia-su-data; Permissions → Repository permissions → <b>Contents: Read and write</b>. Bấm Generate, chép token.</li>
      <li>Dán vào dưới đây, đặt mật khẩu mã hoá và <b>ghi nó lại chỗ an toàn</b>: quên là không mở được bản trên GitHub.</li>
      <li>Ở máy kia: dán cùng tên kho, token, và đúng mật khẩu đó.</li>
      <li>Nên bật xác thực hai lớp (2FA) cho tài khoản GitHub.</li></ol></details>
    <div class="grid2" style="margin-top:8px"><label>Kho<input type="text" id="ghRepo" value="${esc(user ? user + '/gia-su-data' : '')}" placeholder="tên-tài-khoản/gia-su-data" autocomplete="off" spellcheck="false"></label><label>Token<input type="password" id="ghTok" autocomplete="off" spellcheck="false" placeholder="github_pat_…"></label>
    <label>Mật khẩu mã hoá<input type="password" id="ghP1" autocomplete="new-password"></label><label>Nhập lại (chỉ cần ở máy đầu tiên)<input type="password" id="ghP2" autocomplete="new-password"></label></div>
    <div class="row" style="margin-top:8px"><button class="pri" id="ghGo">Kết nối</button></div><div id="ghMsg" class="small"></div>`;
}
function ghBind() {
  const msg = t => { const m = $('#ghMsg'); if (m) m.innerHTML = t ? busyHTML(t) : ''; };
  if ($('#ghGo')) $('#ghGo').onclick = async () => {
    const b = $('#ghGo'); b.disabled = true;
    try { await ghConnect($('#ghRepo').value, $('#ghTok').value, $('#ghP1').value, $('#ghP2').value, msg); msg(''); if (GH.err) toast(GH.err); else { toast('Đã kết nối GitHub. Từ giờ dữ liệu tự đồng bộ.'); ghStart(); } route(); }
    catch (e) { msg(''); b.disabled = false; const m = $('#ghMsg'); if (m) m.innerHTML = `<p class="bad">${esc(ghErrText(e))}</p>`; }
  };
  if ($('#ghNow')) $('#ghNow').onclick = async () => { const ok = await ghSync(true, msg); msg(''); toast(ok ? 'Đã đồng bộ.' : GH.err || 'Chưa đồng bộ được.'); };
  if ($('#ghOff')) $('#ghOff').onclick = e => { if (!e.target.dataset.arm) { e.target.dataset.arm = 1; e.target.textContent = 'Bấm lần nữa: máy này ngừng đồng bộ (dữ liệu vẫn còn)'; return; } ghDisconnect(); route(); };
}
