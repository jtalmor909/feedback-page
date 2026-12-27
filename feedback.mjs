#!/usr/bin/env node
// Local feedback pages for one Claude session. No dependencies. See SKILL.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.FEEDBACK_HOME || path.join(os.homedir(), '.claude', 'feedback-pages');
const SID = process.env.CLAUDE_CODE_SESSION_ID || '';
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.avif': 'image/avif' };
const MAX_BODY = 256 * 1024;

const die = m => { console.error('feedback: ' + m); process.exit(1); };
if (!ID.test(SID)) die('CLAUDE_CODE_SESSION_ID is not set, so there is no session to keep this feedback in.');
const DIR = path.join(ROOT, SID);
const SERVER = path.join(DIR, 'server.json'), LISTENER = path.join(DIR, 'listener.json');
const OUTBOX = path.join(DIR, 'outbox'), DELIVERED = path.join(DIR, 'delivered'), PAGES = path.join(DIR, 'pages');

const mkdir = d => fs.mkdirSync(d, { recursive: true, mode: 0o700 });
const readJson = (f, dflt) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return dflt; throw e; } };
const writeJson = (f, d) => { const t = f + '.' + process.pid + '.tmp'; fs.writeFileSync(t, JSON.stringify(d, null, 1), { mode: 0o600 }); fs.renameSync(t, f); };
const pageDir = slug => path.join(PAGES, slug);
const slugs = () => { try { return fs.readdirSync(PAGES).filter(s => ID.test(s) && fs.existsSync(path.join(pageDir(s), 'page.json'))); } catch { return []; } };
const loadPage = slug => readJson(path.join(pageDir(slug), 'page.json'), null);
const loadState = slug => readJson(path.join(pageDir(slug), 'feedback.json'), { rev: 0, sends: 0, next: {}, comments: {} });
const saveState = (slug, s) => { s.rev++; writeJson(path.join(pageDir(slug), 'feedback.json'), s); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const url = (srv, slug) => `http://127.0.0.1:${srv.port}/${srv.token}/${slug}/`;
const cmd = c => `node ${JSON.stringify(path.join(HERE, 'feedback.mjs'))} ${c}`;

// Ends this process when Claude (or the shell that started it) goes away, so nothing is left running.
function exitWithSession(cleanup) {
  const up = [];
  try { for (let p = process.ppid; p > 1; p = +execFileSync('ps', ['-o', 'ppid=', '-p', String(p)], { encoding: 'utf8' }).trim()) up.push(p); } catch { /* parent already gone */ }
  const gone = p => { try { process.kill(p, 0); return false; } catch (e) { return e.code === 'ESRCH'; } };
  setInterval(() => { if (up.some(gone)) { cleanup(); process.exit(0); } }, 3000).unref();
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => { cleanup(); process.exit(0); });
}

/* ---------- make ---------- */
function make(file) {
  if (!file) die('usage: make <page.json>');
  let d; try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { die(`cannot read ${file}: ${e.message}`); }
  const str = (v, what, need) => { if (v === undefined || v === null || v === '') { if (need) die(`${what} is missing`); return ''; } if (typeof v !== 'string') die(`${what} must be text`); return v; };
  const title = str(d.title, 'title', true);
  const slug = str(d.slug, 'slug', true); if (!ID.test(slug)) die('slug: use letters, digits, "-" and "_" only');
  if (!Array.isArray(d.items) || !d.items.length) die('items: give at least one');
  const link = (v, what) => {
    const s = str(v, what, true); let u; try { u = new URL(s); } catch { die(`${what} must be a full web address, such as https://example.com/video`); }
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) die(`${what} must be an http or https address without a username or password in it`);
    return u.href;
  };
  const tagsIn = (v, what) => {
    const tags = {}; if (v === undefined) return tags;
    if (!v || typeof v !== 'object' || Array.isArray(v)) die(`${what} must look like { "Version": "New" }`);
    for (const [dim, x] of Object.entries(v)) { if (!dim.trim()) die(`${what} has an empty name`); tags[dim] = str(x, `${what}.${dim}`, true); }
    return tags;
  };
  if (d.watch !== undefined && !Array.isArray(d.watch)) die('watch must be a list, such as [{ "url": "https://…", "tags": { "Version": "New" } }]');
  const watch = (d.watch || []).map((x, i) => {
    const tags = tagsIn(x?.tags, `watch[${i}].tags`), label = str(x?.label, `watch[${i}].label`) || Object.values(tags).join(' · ');
    return { url: link(x?.url, `watch[${i}].url`), label, ...(Object.keys(tags).length ? { tags } : {}) };
  });
  // The link that fits an image best: all its tags match, and it has the most of them. Without tags, the labels must match.
  const used = new Set(), size = x => Object.keys(x.tags || {}).length;
  const watchFor = (tags, label) => {
    const hit = watch.filter(x => x.tags ? Object.entries(x.tags).every(([k, v]) => tags[k] === v) : x.label && x.label === label).sort((a, b) => size(b) - size(a));
    if (hit[0]) used.add(hit[0]); return hit[0]?.url;
  };
  const seen = new Set(), copies = new Map(), base = path.dirname(path.resolve(file));
  const items = d.items.map((it, i) => {
    const w = `items[${i}]`, id = str(it.id, w + '.id', true);
    if (!ID.test(id)) die(`${w}.id: use letters, digits, "-" and "_" only`);
    if (id.length > 60) die(`${w}.id is longer than 60 characters`);
    if (seen.has(id)) die(`${w}.id "${id}" is used twice`); seen.add(id);
    const images = (it.images || []).map((im, k) => {
      const text = str(im.text, `${w}.images[${k}].text`);
      if (text && im.src) die(`${w}.images[${k}]: give src or text, not both`);
      let name;
      if (!text) {
        const src = path.resolve(base, str(im.src, `${w}.images[${k}].src`, true)), ext = path.extname(src).toLowerCase();
        if (!TYPES[ext]) die(`${src}: not a supported image (${Object.keys(TYPES).join(' ')})`);
        let buf; try { buf = fs.readFileSync(src); } catch (e) { die(`cannot read image ${src}: ${e.code}`); }
        name = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 20) + ext; copies.set(name, buf);
      }
      const tags = tagsIn(im.tags, `${w}.images[${k}].tags`), label = str(im.label, 'label') || Object.values(tags).join(' · ');
      let at = im.at;
      if (at !== undefined) {
        const secs = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
        if (at && typeof at === 'object' && typeof at.scene === 'string' && at.scene && (at.time === undefined || secs(at.time))) at = { scene: at.scene, time: at.time || 0 };
        else if (!secs(at)) die(`${w}.images[${k}].at must be seconds from the start, such as 12.5, or { "scene": "offer", "time": 1.2 }`);
      }
      const see = im.watch === undefined ? watchFor(tags, label) : link(im.watch, `${w}.images[${k}].watch`);
      if (at !== undefined && !see) die(`${w}.images[${k}] has "at" but no watch link fits it`);
      return { ...(text ? { text } : { file: name }), label, ...(Object.keys(tags).length ? { tags } : {}), ...(see ? { watch: see } : {}), ...(at !== undefined ? { at } : {}) };
    });
    // Comments name an image by its label, so two images of one item cannot share it.
    const dup = images.map(m => m.label).find((l, k, a) => l && a.indexOf(l) !== k);
    if (dup) die(`${w}: two versions are both called "${dup}". Give each its own label or tags`);
    return { id, title: str(it.title, w + '.title', true), note: str(it.note, w + '.note'), text: str(it.text, w + '.text'), images };
  });
  // Which version to mark in red: { "tags": { "Version": "V3" }, "mark": "Live" }, or false for none. Left out, the page works it out.
  let current = d.current;
  if (current !== undefined && current !== false) {
    const tags = tagsIn(current?.tags, 'current.tags'), mark = str(current?.mark, 'current.mark') || 'Latest';
    if (!Object.keys(tags).length) die('current must look like { "tags": { "Version": "V3" }, "mark": "Live" }, or be false');
    if (!items.some(i => i.images.some(m => Object.entries(tags).every(([k, v]) => (m.tags || {})[k] === v)))) die('current.tags match no image on this page');
    current = { tags, mark };
  }
  const dir = pageDir(slug), assets = path.join(dir, 'assets'); mkdir(assets);
  for (const [n, b] of copies) if (!fs.existsSync(path.join(assets, n))) fs.writeFileSync(path.join(assets, n), b, { mode: 0o600 });
  const page = { title, intro: str(d.intro, 'intro'), ...(watch.length ? { watch } : {}), ...(current !== undefined ? { current } : {}), items };
  writeJson(path.join(dir, 'page.json'), { ...page, version: crypto.createHash('sha256').update(JSON.stringify(page)).digest('hex').slice(0, 12) });
  for (const f of fs.readdirSync(assets)) if (!copies.has(f)) fs.unlinkSync(path.join(assets, f)); // images the page no longer uses
  console.log(`Page "${title}" is ready (${items.length} item${items.length > 1 ? 's' : ''}, slug ${slug}).`);
  for (const x of watch) if (x.tags && !used.has(x)) console.log(`Check: the watch link "${x.label}" matches no image, so it shows only in the Watch menu.`);
}

/* ---------- serve ---------- */
async function alive(srv) {
  if (!srv) return false;
  try { const r = await fetch(`http://127.0.0.1:${srv.port}/${srv.token}/ping`, { signal: AbortSignal.timeout(1500) }); return (await r.text()) === SID; } catch { return false; }
}
const listening = () => { try { return Date.now() - fs.statSync(LISTENER).mtimeMs < 5000; } catch { return false; } };

function statusOf(slug, st, page) {
  const last = st.sends ? { n: st.sends, at: st.sentAt, delivered: !fs.existsSync(path.join(OUTBOX, sendName(slug, st.sends))) } : null;
  return { rev: st.rev, version: page.version, listening: listening(), last };
}
const sendName = (slug, n) => `${slug}.${String(n).padStart(4, '0')}.json`;
const num = v => typeof v === 'number' && v >= 0 && v <= 100;
const isArea = c => c.w !== undefined;
// "pin 2 on …" or "area 2 on …", with percentages from the image's left and top.
const place = (c, image) => { const r = Math.round; return c.w === 100 && c.h === 100 ? `comment ${c.n} on all of "${image}"` : isArea(c) ? `area ${c.n} on "${image}", from ${r(c.x)}% to ${r(c.x + c.w)}% across and ${r(c.y)}% to ${r(c.y + c.h)}% down` : `pin ${c.n} on "${image}" at ${r(c.x)}% across, ${r(c.y)}% down`; };

function putComment(slug, page, b) {
  const item = page.items.find(i => i.id === b.item);
  if (!item || !ID.test(b.id || '') || typeof b.text !== 'string') return null;
  const pin = b.kind === 'pin';
  if (pin ? !(Number.isInteger(b.img) && item.images[b.img] && num(b.x) && num(b.y)) : b.kind !== 'note' || b.id !== 'note-' + b.item) return null;
  const area = pin && (b.w !== undefined || b.h !== undefined);
  if (area && !(num(b.w) && num(b.h) && b.w > 0 && b.h > 0 && b.x + b.w <= 100.1 && b.y + b.h <= 100.1)) return null;
  const st = loadState(slug), old = Object.hasOwn(st.comments, b.id) ? st.comments[b.id] : null;
  if (old && old.item !== b.item) return null;
  const c = { id: b.id, item: b.item, kind: b.kind, text: b.text, sent: old ? old.sent : null };
  if (pin) { c.n = old?.n || (st.next[b.item] = (st.next[b.item] || 0) + 1); c.img = b.img; c.x = b.x; c.y = b.y; if (area) { c.w = b.w; c.h = b.h; } }
  st.comments[b.id] = c; saveState(slug, st); return { comment: c, rev: st.rev };
}
function dropComment(slug, id) {
  const st = loadState(slug), c = Object.hasOwn(st.comments, id) ? st.comments[id] : null;
  if (c) { if (c.sent !== null) { c.text = ''; c.removed = true; } else delete st.comments[id]; saveState(slug, st); }
  return { rev: st.rev };
}
// Only what Claude has not seen yet: new, edited, or removed after it was sent.
function send(slug, page) {
  const st = loadState(slug), out = [];
  for (const c of Object.values(st.comments)) {
    const item = page.items.find(i => i.id === c.item);
    const change = c.removed ? 'removed' : c.sent === null ? 'new' : c.sent !== c.text ? 'edited' : null;
    if (!change || (change === 'new' && !c.text.trim())) continue;
    out.push({ change, item: c.item, itemTitle: item ? item.title : c.item, kind: c.kind, n: c.n, image: c.kind === 'pin' ? item?.images[c.img]?.label || `image ${c.img + 1}` : undefined, x: c.x, y: c.y, w: c.w, h: c.h, text: c.text, before: change === 'new' ? undefined : c.sent });
  }
  if (!out.length) return { count: 0, ...statusOf(slug, st, page) };
  st.sends++; st.sentAt = new Date().toISOString();
  const order = new Map(page.items.map((i, k) => [i.id, k]));
  out.sort((a, b) => (order.get(a.item) ?? 1e9) - (order.get(b.item) ?? 1e9) || (a.n ?? 1e9) - (b.n ?? 1e9));
  mkdir(OUTBOX); writeJson(path.join(OUTBOX, sendName(slug, st.sends)), { session: SID, slug, title: page.title, send: st.sends, at: st.sentAt, comments: out });
  for (const [id, c] of Object.entries(st.comments)) { if (c.removed) delete st.comments[id]; else if (c.text.trim() || c.sent !== null) c.sent = c.text; }
  saveState(slug, st); return { count: out.length, ...statusOf(slug, st, page) };
}

async function serve() {
  mkdir(DIR); mkdir(PAGES);
  const prev = readJson(SERVER, null);
  if (await alive(prev)) { console.log('Already running.'); slugs().forEach(s => console.log(url(prev, s))); return; }
  const token = prev?.token || crypto.randomBytes(24).toString('base64url');
  let port = 0;
  const tok = Buffer.from(token);
  const okToken = t => { const b = Buffer.from(t || ''); return b.length === tok.length && crypto.timingSafeEqual(b, tok); };
  const server = http.createServer(async (req, res) => {
    const self = `127.0.0.1:${port}`;
    const reply = (code, type, body, extra = {}) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'none'; sandbox", ...extra }); res.end(body); };
    const json = (code, d) => reply(code, 'application/json', JSON.stringify(d));
    const no = (code = 404) => reply(code, 'text/plain', 'Not available');
    try {
      if (req.headers.host !== self) return no(403);
      // The video frame. It holds no page data and no token, and the sandbox gives it an origin of its own.
      if (req.method === 'GET' && req.url === '/player') {
        return reply(200, 'text/html; charset=utf-8', fs.readFileSync(path.join(HERE, 'player.html')),
          { 'Content-Security-Policy': `sandbox allow-scripts allow-popups; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https: blob:; style-src 'unsafe-inline' https:; img-src https: data: blob:; media-src https: data: blob:; font-src https: data: blob:; connect-src https: data: blob:; worker-src blob:; frame-src https:; base-uri 'none'; form-action 'none'; frame-ancestors http://${self}` });
      }
      const [, t, slug, ...rest] = req.url.split('?')[0].split('/'), what = rest.join('/'), get = req.method === 'GET';
      if (!okToken(t)) return no();
      if (get && slug === 'ping') return reply(200, 'text/plain', SID);
      if (!get && req.headers.origin !== 'http://' + self) return no(403);
      const page = ID.test(slug || '') ? loadPage(slug) : null; if (!page) return no();
      if (get && what === '') {
        const nonce = crypto.randomBytes(16).toString('base64');
        return reply(200, 'text/html; charset=utf-8', fs.readFileSync(path.join(HERE, 'page.html'), 'utf8').replaceAll('__NONCE__', nonce),
          { 'Content-Security-Policy': `default-src 'none'; img-src 'self'; media-src blob:; connect-src 'self'; style-src 'nonce-${nonce}'; font-src 'self'; frame-src 'self'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` });
      }
      if (get && what === 'data') { const st = loadState(slug); return json(200, { page, player: true, comments: Object.values(st.comments), ...statusOf(slug, st, page) }); }
      if (get && what === 'status') return json(200, statusOf(slug, loadState(slug), page));
      if (get && rest[0] === 'fonts') {
        if (rest.length !== 2 || !/^[A-Za-z]+-[a-z]+\.woff2$/.test(rest[1])) return no();
        return reply(200, 'font/woff2', fs.readFileSync(path.join(HERE, 'fonts', rest[1])), { 'Cache-Control': 'private, max-age=86400' });
      }
      if (get && rest[0] === 'voice') { // the tour, read aloud
        if (rest.length !== 2 || !/^[a-f0-9]{20}\.m4a$/.test(rest[1]) || !fs.existsSync(path.join(HERE, 'voice', rest[1]))) return no();
        return reply(200, 'audio/mp4', fs.readFileSync(path.join(HERE, 'voice', rest[1])), { 'Cache-Control': 'private, max-age=86400' });
      }
      if (get && rest[0] === 'assets') {
        const f = rest[1]; if (rest.length !== 2 || !page.items.some(i => i.images.some(m => m.file === f))) return no();
        return reply(200, TYPES[path.extname(f)], fs.readFileSync(path.join(pageDir(slug), 'assets', f)));
      }
      if (req.method === 'POST' && ['put', 'drop', 'send'].includes(what)) {
        if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return no(415);
        const chunks = []; let size = 0;
        for await (const c of req) { size += c.length; if (size > MAX_BODY) return no(413); chunks.push(c); }
        let b; try { b = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return no(400); }
        if (!b || typeof b !== 'object') return no(400);
        if (what === 'send') return json(200, send(slug, page));
        if (what === 'drop') return ID.test(b.id || '') ? json(200, dropComment(slug, b.id)) : no(400);
        const r = putComment(slug, page, b); return r ? json(200, r) : no(400);
      }
      no();
    } catch (e) { console.error(new Date().toISOString(), req.method, e.message); if (!res.headersSent) no(500); else res.end(); }
  });
  const listen = p => new Promise((ok, bad) => { server.once('error', bad); server.listen(p, '127.0.0.1', () => { server.off('error', bad); ok(); }); });
  // The same address after a restart keeps an open tab working. If it was taken, use a new one.
  try { await listen(prev?.port || 0); } catch (e) { if (e.code !== 'EADDRINUSE') throw e; await listen(0); }
  port = server.address().port;
  writeJson(SERVER, { port, token, pid: process.pid });
  exitWithSession(() => {});
  console.log('Feedback server running for this session.'); slugs().forEach(s => console.log(url({ port, token }, s)));
}

/* ---------- wait ---------- */
function show(d) {
  const ind = t => t.split('\n').join('\n    '), L = [`FEEDBACK from the user on "${d.title}" (page ${d.slug}, send ${d.send}): ${d.comments.length} change${d.comments.length > 1 ? 's' : ''}`];
  let at = null;
  for (const c of d.comments) {
    if (c.item !== at) { at = c.item; L.push('', `## ${c.itemTitle} [${c.item}]`); }
    const where = c.kind === 'pin' ? place(c, c.image) : 'note on the whole item';
    L.push(`- ${c.change.toUpperCase()} ${where}: ${c.change === 'removed' ? '(deleted by the user) was: ' + ind(c.before || '') : ind(c.text || '(text cleared)')}`);
    if (c.change === 'edited') L.push(`    before: ${ind(c.before || '(empty)')}`);
  }
  return L.join('\n');
}
async function wait() {
  mkdir(DIR); mkdir(OUTBOX); mkdir(DELIVERED);
  if (listening()) { console.log('A listener is already running for this session. Nothing to do.'); return; }
  const mine = String(process.pid), bye = () => { try { if (readJson(LISTENER, {}).pid === mine) fs.unlinkSync(LISTENER); } catch { /* already gone */ } };
  exitWithSession(bye);
  for (;;) {
    writeJson(LISTENER, { pid: mine });
    const got = [];
    for (const f of fs.readdirSync(OUTBOX).filter(f => f.endsWith('.json')).sort()) {
      const d = readJson(path.join(OUTBOX, f), null); if (!d) continue;
      try { fs.renameSync(path.join(OUTBOX, f), path.join(DELIVERED, f)); got.push(d); } catch { /* another listener took it */ }
    }
    if (got.length) { fs.writeSync(1, got.map(show).join('\n\n') + `\n\nThis listener has ended. Start it again in the background now: ${cmd('wait')}\n`); bye(); process.exit(0); }
    await sleep(700);
  }
}

/* ---------- status, read, remove ---------- */
async function status() {
  let srv, up = false;
  for (let i = 0; i < 10 && !up; i++) { srv = readJson(SERVER, null); up = await alive(srv); if (!up) await sleep(400); }
  console.log(`Server: ${up ? 'running' : 'NOT running. Start it in the background: ' + cmd('serve')}`);
  console.log(`Listener: ${listening() ? 'running' : 'NOT running. Start it in the background: ' + cmd('wait')}`);
  let q = 0; try { q = fs.readdirSync(OUTBOX).filter(f => f.endsWith('.json')).length; } catch { /* none yet */ }
  if (q) console.log(`Sends waiting for a listener: ${q}`);
  for (const s of slugs()) { const n = Object.values(loadState(s).comments).filter(c => !c.removed && c.text.trim()).length; console.log(`- ${loadPage(s).title} [${s}], ${n} comment${n === 1 ? '' : 's'}${up ? ': ' + url(srv, s) : ''}`); }
}
function read(slug) {
  for (const s of slug ? [slug] : slugs()) {
    if (!ID.test(s) || !loadPage(s)) die(`no page "${s}" in this session`);
    const p = loadPage(s), all = Object.values(loadState(s).comments).filter(c => !c.removed && c.text.trim());
    console.log(`# ${p.title} [${s}]: ${all.length} comment${all.length === 1 ? '' : 's'}`);
    const groups = [...p.items, ...[...new Set(all.map(c => c.item))].filter(i => !p.items.some(x => x.id === i)).map(i => ({ id: i, title: i + ' (no longer on the page)', images: [] }))];
    for (const it of groups) {
      const cs = all.filter(c => c.item === it.id).sort((a, b) => (a.n ?? 1e9) - (b.n ?? 1e9)); if (!cs.length) continue;
      console.log(`\n## ${it.title} [${it.id}]`);
      for (const c of cs) console.log(`- [${c.sent === null ? 'not sent yet' : c.sent !== c.text ? 'edited since it was sent' : 'sent'}] ${c.kind === 'pin' ? place(c, it.images[c.img]?.label || 'image ' + (c.img + 1)) : 'note'}: ${c.text.split('\n').join('\n    ')}`);
    }
    console.log('');
  }
}
function remove(slug) {
  if (!ID.test(slug || '') || !loadPage(slug)) die('usage: remove <slug>, for a page of this session');
  fs.rmSync(pageDir(slug), { recursive: true });
  for (const d of [OUTBOX, DELIVERED]) { try { for (const f of fs.readdirSync(d)) if (f.startsWith(slug + '.')) fs.unlinkSync(path.join(d, f)); } catch { /* none */ } }
  console.log(`Removed page ${slug} and its comments.`);
}

const [verb, arg] = process.argv.slice(2);
const verbs = { make, serve, wait, status, read, remove };
if (!Object.hasOwn(verbs, verb || '')) die('commands: make <page.json> | serve | wait | status | read [slug] | remove <slug>');
await verbs[verb](arg);
