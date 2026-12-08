// Web bình chọn: admin đăng nhập để quản lý, thành viên bình chọn bằng Họ tên + MSV
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'admin123';
const DATA_DIR = process.env.DATA_DIR || __dirname;
const DATA_FILE = path.join(DATA_DIR, 'data.json');
// Nếu có SUPABASE_URL + SUPABASE_SERVICE_KEY thì lưu vào Supabase (hợp với host miễn phí
// như Render free, nơi file trên máy chủ bị xoá khi khởi động lại). Không có thì lưu ra file.
const SB_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SB_KEY = process.env.SUPABASE_SERVICE_KEY || '';
const useSupabase = !!(SB_URL && SB_KEY);
const SB_TABLE = 'app_state';

function sbHeaders(extra = {}) {
  const h = { apikey: SB_KEY, 'Content-Type': 'application/json', ...extra };
  if (SB_KEY.startsWith('eyJ')) h.Authorization = `Bearer ${SB_KEY}`; // khoá kiểu cũ (JWT)
  return h;
}
async function sbFetch(url, opts) {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r;
}

let db = { polls: [] };
async function loadDb() {
  if (useSupabase) {
    const r = await sbFetch(`${SB_URL}/rest/v1/${SB_TABLE}?id=eq.1&select=data`, { headers: sbHeaders() });
    const rows = await r.json();
    db = rows[0]?.data || { polls: [] };
  } else if (fs.existsSync(DATA_FILE)) {
    db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } else {
    db = { polls: [] };
  }
  if (!Array.isArray(db.polls)) db.polls = [];
}
async function writeState(json) {
  if (useSupabase) {
    await sbFetch(`${SB_URL}/rest/v1/${SB_TABLE}?on_conflict=id`, {
      method: 'POST',
      headers: sbHeaders({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: `[{"id":1,"data":${json}}]`,
    });
  } else {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, json);
    fs.renameSync(tmp, DATA_FILE);
  }
}
// Ghi lần lượt theo thứ tự, mỗi lần ghi chụp lại trạng thái tại thời điểm gọi
let saveChain = Promise.resolve();
function save() {
  const json = JSON.stringify(db);
  saveChain = saveChain.catch(() => {}).then(() => writeState(json));
  return saveChain;
}
// Lưu rồi mới trả lời; nếu lưu lỗi thì nạp lại dữ liệu đã lưu (huỷ thay đổi) và báo lỗi
async function commit(res, body) {
  try {
    await save();
    res.json(body);
  } catch (e) {
    console.error('Lưu dữ liệu thất bại:', e.message);
    await loadDb().catch(() => {});
    res.status(500).json({ error: 'Lỗi lưu dữ liệu, vui lòng thử lại' });
  }
}
const newId = () => crypto.randomBytes(6).toString('hex');

// ---------- Phiên đăng nhập admin (cookie + bộ nhớ) ----------
const sessions = new Map(); // token -> hết hạn (ms)
const SESSION_TTL = 8 * 60 * 60 * 1000;

function getCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}
function isAdmin(req) {
  const t = getCookie(req, 'sid');
  const exp = t && sessions.get(t);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(t); return false; }
  return true;
}
function requireAdmin(req, res, next) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Chưa đăng nhập' });
  next();
}
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ---------- Tiện ích ----------
const clean = (s, max = 200) => String(s ?? '').trim().slice(0, max);
const normMsv = (s) => clean(s, 30).toUpperCase().replace(/\s+/g, '');

function pollStatus(p) {
  if (!p.open) return 'closed';
  if (p.deadline && Date.now() > new Date(p.deadline).getTime()) return 'closed';
  return 'open';
}
function tally(p) {
  const counts = Object.fromEntries(p.options.map((o) => [o.id, 0]));
  for (const v of p.votes) for (const oid of v.choices) if (oid in counts) counts[oid]++;
  return p.options.map((o) => ({ id: o.id, text: o.text, count: counts[o.id] }));
}
// Dữ liệu trả cho thành viên (không lộ danh sách người bình chọn)
function publicPoll(p) {
  const status = pollStatus(p);
  const showResults = p.resultsVisibility === 'always' || (p.resultsVisibility === 'after_close' && status === 'closed');
  return {
    id: p.id, title: p.title, description: p.description, multiple: p.multiple,
    maxChoices: p.maxChoices, deadline: p.deadline, status, createdAt: p.createdAt,
    options: showResults ? tally(p) : p.options.map((o) => ({ id: o.id, text: o.text })),
    showResults, totalVotes: showResults ? p.votes.length : undefined,
  };
}

function parsePollBody(body) {
  const title = clean(body.title, 200);
  const description = clean(body.description, 2000);
  const options = (Array.isArray(body.options) ? body.options : [])
    .map((t) => clean(t, 200)).filter(Boolean);
  if (!title) throw new Error('Vui lòng nhập tiêu đề');
  if (options.length < 2) throw new Error('Cần ít nhất 2 lựa chọn');
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) throw new Error('Các lựa chọn bị trùng nhau');
  const multiple = !!body.multiple;
  let maxChoices = multiple ? parseInt(body.maxChoices, 10) || options.length : 1;
  maxChoices = Math.max(1, Math.min(maxChoices, options.length));
  let deadline = body.deadline ? new Date(body.deadline) : null;
  if (deadline && isNaN(deadline)) throw new Error('Hạn chót không hợp lệ');
  const resultsVisibility = ['always', 'after_close', 'admin_only'].includes(body.resultsVisibility) ? body.resultsVisibility : 'after_close';
  return { title, description, options, multiple, maxChoices, deadline: deadline ? deadline.toISOString() : null, resultsVisibility };
}

// ---------- App ----------
const app = express();
app.set('trust proxy', 1); // chạy sau proxy của host (Render, Railway…) để lấy đúng IP
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// --- Auth ---
const loginAttempts = new Map(); // ip -> {n, until}
app.post('/api/login', (req, res) => {
  const ip = req.ip;
  const a = loginAttempts.get(ip) || { n: 0, until: 0 };
  if (a.until > Date.now()) return res.status(429).json({ error: 'Thử quá nhiều lần, vui lòng đợi 5 phút' });
  const { username, password } = req.body || {};
  if (safeEqual(username, ADMIN_USER) && safeEqual(password, ADMIN_PASS)) {
    loginAttempts.delete(ip);
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, Date.now() + SESSION_TTL);
    res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL / 1000}`);
    return res.json({ ok: true });
  }
  a.n++;
  if (a.n >= 5) { a.n = 0; a.until = Date.now() + 5 * 60 * 1000; }
  loginAttempts.set(ip, a);
  res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu' });
});
app.post('/api/logout', (req, res) => {
  const t = getCookie(req, 'sid');
  if (t) sessions.delete(t);
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ ok: true });
});
app.get('/healthz', (req, res) => res.send('ok'));
app.get('/api/me', (req, res) => res.json({ admin: isAdmin(req) }));

// --- Thành viên ---
app.get('/api/polls', (req, res) => {
  const list = db.polls.filter((p) => !p.hidden).map(publicPoll)
    .sort((a, b) => (a.status === b.status ? b.createdAt.localeCompare(a.createdAt) : a.status === 'open' ? -1 : 1));
  res.json(list);
});
app.get('/api/polls/:id', (req, res) => {
  const p = db.polls.find((x) => x.id === req.params.id && !x.hidden);
  if (!p) return res.status(404).json({ error: 'Không tìm thấy cuộc bình chọn' });
  res.json(publicPoll(p));
});
app.post('/api/polls/:id/vote', async (req, res) => {
  const p = db.polls.find((x) => x.id === req.params.id && !x.hidden);
  if (!p) return res.status(404).json({ error: 'Không tìm thấy cuộc bình chọn' });
  if (pollStatus(p) !== 'open') return res.status(400).json({ error: 'Cuộc bình chọn đã đóng' });

  const name = clean(req.body?.name, 100);
  const msv = normMsv(req.body?.msv);
  if (name.length < 2) return res.status(400).json({ error: 'Vui lòng nhập họ tên' });
  if (!/^[A-Z0-9_-]{3,30}$/.test(msv)) return res.status(400).json({ error: 'Mã sinh viên không hợp lệ (chỉ gồm chữ, số, 3–30 ký tự)' });

  let choices = Array.isArray(req.body?.choices) ? [...new Set(req.body.choices.map(String))] : [];
  const validIds = new Set(p.options.map((o) => o.id));
  choices = choices.filter((c) => validIds.has(c));
  if (choices.length === 0) return res.status(400).json({ error: 'Vui lòng chọn ít nhất 1 phương án' });
  if (choices.length > p.maxChoices) return res.status(400).json({ error: `Chỉ được chọn tối đa ${p.maxChoices} phương án` });

  if (p.votes.some((v) => v.msv === msv)) return res.status(409).json({ error: `MSV ${msv} đã bình chọn cho cuộc bình chọn này rồi` });

  p.votes.push({ name, msv, choices, at: new Date().toISOString() });
  await commit(res, { ok: true, poll: publicPoll(p) });
});

// --- Admin ---
app.get('/api/admin/polls', requireAdmin, (req, res) => {
  res.json(db.polls.map((p) => ({
    ...p, status: pollStatus(p), results: tally(p), totalVotes: p.votes.length,
  })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
});
app.post('/api/admin/polls', requireAdmin, async (req, res) => {
  try {
    const d = parsePollBody(req.body || {});
    const p = {
      id: newId(), ...d, options: d.options.map((text) => ({ id: newId(), text })),
      open: true, hidden: false, votes: [], createdAt: new Date().toISOString(),
    };
    db.polls.push(p);
  } catch (e) { return res.status(400).json({ error: e.message }); }
  await commit(res, db.polls[db.polls.length - 1]);
});
app.put('/api/admin/polls/:id', requireAdmin, async (req, res) => {
  const p = db.polls.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'Không tìm thấy' });
  try {
    const d = parsePollBody(req.body || {});
    // Giữ id các lựa chọn cũ nếu trùng nội dung, để không mất phiếu
    const old = new Map(p.options.map((o) => [o.text.toLowerCase(), o.id]));
    const newOptions = d.options.map((text) => ({ id: old.get(text.toLowerCase()) || newId(), text }));
    const removed = p.options.filter((o) => !newOptions.some((n) => n.id === o.id));
    if (removed.length && p.votes.some((v) => v.choices.some((c) => removed.some((r) => r.id === c)))) {
      return res.status(400).json({ error: 'Không thể xoá/sửa lựa chọn đã có người bình chọn' });
    }
    Object.assign(p, d, { options: newOptions });
  } catch (e) { return res.status(400).json({ error: e.message }); }
  await commit(res, p);
});
app.patch('/api/admin/polls/:id', requireAdmin, async (req, res) => {
  const p = db.polls.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'Không tìm thấy' });
  if (typeof req.body?.open === 'boolean') p.open = req.body.open;
  if (typeof req.body?.hidden === 'boolean') p.hidden = req.body.hidden;
  await commit(res, { ok: true });
});
app.delete('/api/admin/polls/:id', requireAdmin, async (req, res) => {
  const i = db.polls.findIndex((x) => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'Không tìm thấy' });
  db.polls.splice(i, 1);
  await commit(res, { ok: true });
});
app.delete('/api/admin/polls/:id/votes/:msv', requireAdmin, async (req, res) => {
  const p = db.polls.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'Không tìm thấy' });
  const before = p.votes.length;
  p.votes = p.votes.filter((v) => v.msv !== req.params.msv);
  if (p.votes.length === before) return res.status(404).json({ error: 'Không tìm thấy phiếu' });
  await commit(res, { ok: true });
});
app.get('/api/admin/polls/:id/export.csv', requireAdmin, (req, res) => {
  const p = db.polls.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).send('Không tìm thấy');
  const optText = Object.fromEntries(p.options.map((o) => [o.id, o.text]));
  const esc = (s) => {
    let v = String(s);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // chống CSV injection
    return `"${v.replace(/"/g, '""')}"`;
  };
  const rows = [['STT', 'Họ tên', 'MSV', 'Lựa chọn', 'Thời gian']];
  p.votes.forEach((v, i) => rows.push([i + 1, v.name, v.msv, v.choices.map((c) => optText[c] || '?').join('; '), new Date(v.at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })]));
  rows.push([]);
  rows.push(['', 'Tổng kết']);
  for (const r of tally(p)) rows.push(['', r.text, '', r.count]);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="binh-chon-${p.id}.csv"`);
  res.send('﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n'));
});

loadDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Web bình chọn chạy tại http://localhost:${PORT}`);
      console.log(`Trang quản trị: http://localhost:${PORT}/admin.html  (tài khoản: ${ADMIN_USER})`);
      console.log(`Lưu dữ liệu: ${useSupabase ? 'Supabase' : DATA_FILE}`);
      if (!process.env.ADMIN_PASS) console.log('⚠  Đang dùng mật khẩu mặc định "admin123" — hãy đặt biến môi trường ADMIN_PASS khi chạy thật.');
    });
  })
  .catch((e) => {
    // Không khởi động với dữ liệu rỗng, tránh ghi đè mất dữ liệu cũ
    console.error('Không đọc được dữ liệu:', e.message);
    process.exit(1);
  });
