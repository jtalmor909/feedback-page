// Hosted feedback pages. One Cloudflare Worker, a D1 database (DB) and a KV store for the images (IMAGES).
// People see only their own comments. The owner sees a comment only after its writer submits it.
import PAGE from '../page.html';
import PLAYER from '../player.html';
import SIGNIN from './signin.html';
import REVIEW from './review.html';
import VIDEO from './video.html';
import F1 from '../fonts/InstrumentSans-latin.woff2';
import F2 from '../fonts/InstrumentSans-latinext.woff2';
import V0 from '../voice/15450201e8ba6ed684cf.m4a';
import V1 from '../voice/2e1cf87f2ebcd8703802.m4a';
import V2 from '../voice/2f4d3c4eebbeeb30a4d9.m4a';
import V3 from '../voice/3596b5f8b9da3273d180.m4a';
import V4 from '../voice/3a450fe6d983491f9ed6.m4a';
import V5 from '../voice/3faf3ade2dbefc6d4da1.m4a';
import V6 from '../voice/568859a55bc6856bc95c.m4a';
import V7 from '../voice/5fb1b9ba05300b860fef.m4a';
import V8 from '../voice/77b275ca9f8355172037.m4a';
import V9 from '../voice/7aa4fb809c14ceb0edb8.m4a';
import V10 from '../voice/95f9a1b43db4313c3c21.m4a';
import V11 from '../voice/9bd8e799a6f89b9b5125.m4a';
import V12 from '../voice/a5da7bed13c695d9203f.m4a';
import V13 from '../voice/afa21b547690b043fc22.m4a';
import V14 from '../voice/c3b8a0e593e097e9ee95.m4a';
import V15 from '../voice/ce0836938aa6acebc421.m4a';
import V16 from '../voice/df4078fcf6efb1d63c82.m4a';
import V17 from '../voice/dfe26991afe69202369c.m4a';
import V18 from '../voice/e2fe04e34fba313b000f.m4a';
import V19 from '../voice/f67a249c346cc4d8c000.m4a';
import V20 from '../voice/ff351df36cfde641d8be.m4a';

const FONTS = { 'InstrumentSans-latin.woff2': F1, 'InstrumentSans-latinext.woff2': F2 };
// The tours and the fixed lines of the walkthrough, read aloud. Each file is named after its text.
const VOICE = { '15450201e8ba6ed684cf.m4a': V0, '2e1cf87f2ebcd8703802.m4a': V1, '2f4d3c4eebbeeb30a4d9.m4a': V2, '3596b5f8b9da3273d180.m4a': V3, '3a450fe6d983491f9ed6.m4a': V4, '3faf3ade2dbefc6d4da1.m4a': V5, '568859a55bc6856bc95c.m4a': V6, '5fb1b9ba05300b860fef.m4a': V7, '77b275ca9f8355172037.m4a': V8, '7aa4fb809c14ceb0edb8.m4a': V9, '95f9a1b43db4313c3c21.m4a': V10, '9bd8e799a6f89b9b5125.m4a': V11, 'a5da7bed13c695d9203f.m4a': V12, 'afa21b547690b043fc22.m4a': V13, 'c3b8a0e593e097e9ee95.m4a': V14, 'ce0836938aa6acebc421.m4a': V15, 'df4078fcf6efb1d63c82.m4a': V16, 'dfe26991afe69202369c.m4a': V17, 'e2fe04e34fba313b000f.m4a': V18, 'f67a249c346cc4d8c000.m4a': V19, 'ff351df36cfde641d8be.m4a': V20 };
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif', m4a: 'audio/mp4' };
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/, FILE = /^[a-f0-9]{20}\.(png|jpe?g|webp|gif|svg|avif|m4a)$/; // m4a: a brief read aloud, for the owner only
const MAX_TEXT = 5000, MAX_COMMENTS = 500, MAX_PEOPLE = 300, DAY = 86400;

class Stop extends Error { constructor(code, msg) { super(msg || 'Not available'); this.code = code; } }
const now = () => new Date().toISOString();
const key = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll('+', '-').replaceAll('/', '_');
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const same = (a, b) => { if (!a || !b || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return !d; };
const reply = (code, type, body, extra = {}) => new Response(body, { status: code, headers: { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Robots-Tag': 'noindex, nofollow', 'Strict-Transport-Security': 'max-age=31536000', 'Content-Security-Policy': "default-src 'none'; sandbox", ...extra } });
const json = (d, extra) => reply(200, 'application/json', JSON.stringify(d), extra);
function html(text, code = 200, connect = '') {
  const nonce = key();
  return reply(code, 'text/html; charset=utf-8', text.replaceAll('__NONCE__', nonce), { 'Content-Security-Policy': `default-src 'none'; img-src 'self'; media-src blob:; connect-src 'self'${connect}; style-src 'nonce-${nonce}'; font-src 'self'; frame-src 'self'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` });
}
const cookie = (req, name) => (req.headers.get('Cookie') || '').split(/;\s*/).find(c => c.startsWith(name + '='))?.slice(name.length + 1) || '';
const setCookie = (name, value, path, age) => ({ 'Set-Cookie': `${name}=${value}; Path=${path}; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax` });
async function body(req, max = 256 * 1024) {
  if (!/^application\/json\b/.test(req.headers.get('Content-Type') || '')) throw new Stop(415);
  if (+req.headers.get('Content-Length') > max) throw new Stop(413);
  const t = await req.text(); if (t.length > max) throw new Stop(413);
  let b; try { b = JSON.parse(t); } catch { throw new Stop(400); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Stop(400); return b;
}
const clean = (v, max) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
function who(b) {
  const name = clean(b.name, 80), email = clean(b.email, 200).toLowerCase();
  if (!name) throw new Stop(422, 'Please write your name.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Stop(422, 'That email address does not look right.');
  return { name, email };
}

/* ---------- data ---------- */
const project = (env, slug) => env.DB.prepare('SELECT * FROM projects WHERE slug=?').bind(slug).first();
const roundList = async (env, slug) => (await env.DB.prepare('SELECT n, created FROM rounds WHERE slug=? ORDER BY n').bind(slug).all()).results;
async function round(env, slug, n) { const r = await env.DB.prepare('SELECT * FROM rounds WHERE slug=? AND n=?').bind(slug, n).first(); return r && { n: r.n, created: r.created, page: JSON.parse(r.page) }; }
async function person(req, env, slug) { const k = cookie(req, 'p'); return k ? env.DB.prepare('SELECT * FROM people WHERE key_hash=? AND slug=?').bind(await hash(k), slug).first() : null; }
async function isOwner(req, env) { const k = cookie(req, 'own'); return !!k && !!(await env.DB.prepare("SELECT 1 FROM owners WHERE hash=? AND kind='session' AND expires>?").bind(await hash(k), Date.now()).first()); }
async function addPerson(env, slug, { name, email }, via) {
  const { c } = await env.DB.prepare('SELECT COUNT(*) c FROM people WHERE slug=?').bind(slug).first();
  if (c >= MAX_PEOPLE) throw new Stop(422, 'This page has no places left. Please tell whoever sent you the link.');
  const id = 'p' + key().replace(/[^A-Za-z0-9]/g, '').slice(0, 12), k = key();
  await env.DB.prepare('INSERT INTO people (id, slug, name, email, key_hash, via, created) VALUES (?,?,?,?,?,?,?)').bind(id, slug, name, email, await hash(k), via, now()).run();
  return { id, key: k };
}
/* Video review: one page per Blings project, at /v/<project id>. The pages share one link key, so the same link works for any project. */
const VIDEO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, videoOf = slug => slug.startsWith('v-') && VIDEO_ID.test(slug.slice(2)) ? slug.slice(2) : '';
const shareLink = (origin, slug, k) => origin + (videoOf(slug) ? `/v/${videoOf(slug)}/` : `/s/${slug}/join/`) + k;
async function videoKey(env, fresh) {
  if (fresh) { const k = key(); await env.DB.batch([env.DB.prepare("INSERT OR REPLACE INTO settings (k,v) VALUES ('video',?)").bind(k), env.DB.prepare("UPDATE projects SET join_key=? WHERE slug LIKE 'v-%' AND length(slug)=38").bind(k)]); return k; }
  await env.DB.prepare("INSERT OR IGNORE INTO settings (k,v) VALUES ('video',?)").bind(key()).run(); return (await env.DB.prepare("SELECT v FROM settings WHERE k='video'").first()).v;
}
// The flow to play when the link names none: "main", else the one the project starts with. Without a flow only the first scene plays.
function firstFlow(diagram) {
  const nodes = (diagram?.nodes || []).filter(x => typeof x?.lineupId === 'string' && x.lineupId), into = new Set((diagram?.edges || []).map(e => e?.target));
  return (nodes.find(x => x.lineupId === 'main') || nodes.find(x => !into.has(x.id)) || nodes[0])?.lineupId || '';
}
async function addVideo(env, slug, query = '', next, personas) {
  const id = videoOf(slug), r = await fetch('https://cdn.blings.io/v2/public/project/' + id), d = r.ok ? await r.json().catch(() => null) : null, old = (await roundList(env, slug)).at(-1), before = old && (await round(env, slug, old.n)).page, given = !!query || !!personas, params = new URLSearchParams(query || before?.query || '');
  if (personas && (!Array.isArray(personas) || personas.length > 30 || personas.some(p => !clean(p?.name, 80) || !p.data || typeof p.data !== 'object' || Array.isArray(p.data) || JSON.stringify(p.data).length > 7500))) throw new Stop(400, 'Personas: up to 30, each with a name and data of at most 7500 characters.');
  const cast = personas ? personas.map(p => ({ name: clean(p.name, 80), data: p.data })) : before?.personas;
  if (!params.has('flow') && !params.has('scenes')) { const flow = firstFlow(d?.flowDiagram); if (flow) params.set('flow', flow); } query = params.toString();
  if (!d?.videoParts?.length) throw new Stop(404, 'There is no published Blings video with this project ID.');
  const title = clean(d.title, 200) || 'Video', last = (await roundList(env, slug)).at(-1), n = last ? last.n + (next ? 1 : 0) : 1, join = await videoKey(env);
  const page = { title, video: id, query, version: String(n), ...(cast?.length ? { personas: cast } : {}), items: [{ id: 'video', title, images: [{ label: 'Video' }] }] };
  await env.DB.batch([env.DB.prepare('INSERT INTO projects (slug,title,join_key,created) VALUES (?,?,?,?) ON CONFLICT (slug) DO UPDATE SET title=excluded.title').bind(slug, title, join, now()),
    env.DB.prepare(`INSERT INTO rounds (slug,n,page,created) VALUES (?,?,?,?) ON CONFLICT (slug,n) DO ${given ? 'UPDATE SET page=excluded.page' : 'NOTHING'}`).bind(slug, n, JSON.stringify(page), now())]);
  return { round: n, join, title };
}
// Where and when a video comment is: time, scene, persona, and the data that differs from the project's own.
function momentOf(m) {
  const t = (v, n) => v === undefined || typeof v === 'string' && v.length <= n, s = v => v === undefined || typeof v === 'number' && v >= 0 && v < 36000;
  if (!m || typeof m !== 'object' || typeof m.t !== 'number' || !s(m.t) || !s(m.into) || !t(m.scene, 200) || !t(m.persona, 220) || m.data !== undefined && (!m.data || typeof m.data !== 'object' || Array.isArray(m.data))) throw new Stop(400);
  // The scenes before each tap, in a video with choices. Its time starts again after a tap.
  if (m.path !== undefined && !(Array.isArray(m.path) && m.path.length <= 30 && m.path.every(l => Array.isArray(l) && l.length && l.length <= 60 && l.every(n => typeof n === 'string' && n.length <= 200)))) throw new Stop(400);
  const text = JSON.stringify({ t: m.t, scene: m.scene, into: m.into, persona: m.persona, path: m.path, data: m.data }); if (text.length > 12000) throw new Stop(413); return text;
}
const out = c => ({ id: c.id, item: c.item, kind: c.kind, text: c.text, sent: c.sent, ...(c.kind === 'pin' ? { n: c.num, img: c.img, x: c.x, y: c.y, ...(c.w != null ? { w: c.w, h: c.h } : {}) } : {}), ...(c.moment ? { moment: JSON.parse(c.moment) } : {}), ...(c.removed ? { removed: true } : {}) });
const bump = (env, k) => env.DB.prepare('INSERT INTO subs (slug, n, person, rev) VALUES (?,?,?,1) ON CONFLICT (slug, n, person) DO UPDATE SET rev=rev+1 RETURNING rev').bind(...k);
async function statusOf(env, k, rounds, page, open) {
  const s = await env.DB.prepare('SELECT * FROM subs WHERE slug=? AND n=? AND person=?').bind(...k).first();
  return { rev: s?.rev || 0, version: page.version, listening: false, open: !!open, latest: rounds.at(-1).n, last: s?.sends ? { n: s.sends, at: s.at, delivered: true } : null };
}
const num = v => typeof v === 'number' && v >= 0 && v <= 100;
async function put(env, k, page, b) {
  const item = page.items.find(i => i.id === b.item);
  if (!item || !ID.test(b.id || '') || typeof b.text !== 'string') throw new Stop(400);
  if (b.text.length > MAX_TEXT) throw new Stop(413);
  const pin = b.kind === 'pin', moment = page.video && pin ? momentOf(b.moment) : null;
  if (pin ? !(Number.isInteger(b.img) && item.images[b.img] && num(b.x) && num(b.y)) : b.kind !== 'note' || b.id !== 'note-' + b.item) throw new Stop(400);
  const area = pin && (b.w !== undefined || b.h !== undefined);
  if (area && !(num(b.w) && num(b.h) && b.w > 0 && b.h > 0 && b.x + b.w <= 100.1 && b.y + b.h <= 100.1)) throw new Stop(400);
  const old = await env.DB.prepare('SELECT * FROM comments WHERE slug=? AND n=? AND person=? AND id=?').bind(...k, b.id).first();
  if (old && old.item !== b.item) throw new Stop(400);
  let no = old?.num ?? null;
  if (!old) {
    const { c, m } = await env.DB.prepare('SELECT COUNT(*) c, MAX(CASE WHEN item=? THEN num END) m FROM comments WHERE slug=? AND n=? AND person=?').bind(b.item, ...k).first();
    if (c >= MAX_COMMENTS) throw new Stop(403); if (pin) no = (m || 0) + 1;
  }
  const v = pin ? [b.img, b.x, b.y, area ? b.w : null, area ? b.h : null] : [null, null, null, null, null];
  const [, r] = await env.DB.batch([
    env.DB.prepare('INSERT INTO comments (slug,n,person,id,item,kind,num,img,x,y,w,h,text) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (slug,n,person,id) DO UPDATE SET img=excluded.img,x=excluded.x,y=excluded.y,w=excluded.w,h=excluded.h,text=excluded.text,removed=0').bind(...k, b.id, b.item, b.kind, no, ...v, b.text),
    bump(env, k), ...(moment ? [env.DB.prepare('INSERT OR REPLACE INTO moments (slug,n,person,id,moment) VALUES (?,?,?,?,?)').bind(...k, b.id, moment)] : [])]);
  return { comment: out({ moment, id: b.id, item: b.item, kind: b.kind, text: b.text, sent: old?.sent ?? null, num: no, img: v[0], x: v[1], y: v[2], w: v[3], h: v[4] }), rev: r.results[0].rev };
}
async function drop(env, k, id) {
  if (!ID.test(id || '')) throw new Stop(400);
  const w = 'WHERE slug=? AND n=? AND person=? AND id=?', a = [...k, id];
  const r = await env.DB.batch([env.DB.prepare(`DELETE FROM comments ${w} AND sent IS NULL`).bind(...a), env.DB.prepare(`UPDATE comments SET removed=1, text='' ${w}`).bind(...a), bump(env, k)]);
  return { rev: r[2].results[0].rev };
}
async function submit(env, k) {
  const w = 'WHERE slug=? AND n=? AND person=?', at = now();
  const { c } = await env.DB.prepare(`SELECT COUNT(*) c FROM comments ${w} AND (removed=1 OR (sent IS NULL AND TRIM(text)<>'') OR (sent IS NOT NULL AND sent<>text))`).bind(...k).first();
  if (!c) return 0;
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM comments ${w} AND removed=1`).bind(...k),
    env.DB.prepare(`UPDATE comments SET sent=text, sent_at=? ${w} AND ((sent IS NULL AND TRIM(text)<>'') OR (sent IS NOT NULL AND sent<>text))`).bind(at, ...k),
    env.DB.prepare('INSERT INTO subs (slug,n,person,rev,sends,at) VALUES (?,?,?,1,1,?) ON CONFLICT (slug,n,person) DO UPDATE SET rev=rev+1, sends=sends+1, at=excluded.at').bind(...k, at)]);
  return c;
}

/* ---------- review: submitted comments of everyone, in cards. One card is one change to decide on ---------- */
const DECISIONS = ['', 'do', 'skip', 'later'];
// A brief is Claude's short text about one card, for the walkthrough. It belongs to exactly these comments, so it goes away when they are regrouped or edited. '' is the whole round.
const briefKey = refs => [...refs].sort().join();
async function reviewData(env, slug, r) {
  const [c, p, d, s, w] = await env.DB.batch([
    env.DB.prepare('SELECT c.*, m.moment FROM comments c LEFT JOIN moments m USING (slug, n, person, id) WHERE c.slug=? AND c.n=? AND c.sent IS NOT NULL ORDER BY c.person, c.num').bind(slug, r.n),
    env.DB.prepare('SELECT id, name, email, via, created, key_hash IS NOT NULL active FROM people WHERE slug=? ORDER BY created').bind(slug),
    env.DB.prepare('SELECT * FROM cards WHERE slug=? AND n=?').bind(slug, r.n),
    env.DB.prepare('SELECT person, at FROM subs WHERE slug=? AND n=? AND sends>0').bind(slug, r.n),
    env.DB.prepare('SELECT refs, text, at FROM briefs WHERE slug=? AND n=?').bind(slug, r.n)]);
  const comments = c.results.filter(x => x.sent.trim()).map(x => ({ ref: x.person + '.' + x.id, person: x.person, item: x.item, kind: x.kind, n: x.num, img: x.img, x: x.x, y: x.y, w: x.w, h: x.h, text: x.sent, at: x.sent_at, ...(x.moment ? { moment: JSON.parse(x.moment) } : {}) }));
  const left = new Map(comments.map(x => [x.ref, x])), cards = [];
  for (const k of d.results) { const refs = JSON.parse(k.refs).filter(f => left.has(f)); if (!refs.length) continue; const changed = !!k.decision && refs.some(f => left.get(f).at > k.at); refs.forEach(f => left.delete(f)); cards.push({ id: k.id, refs, title: k.title, hint: k.hint, suggest: k.suggest, decision: k.decision, note: k.note, at: k.at, ...(changed ? { changed } : {}) }); }
  for (const f of left.keys()) cards.push({ id: '', refs: [f], title: '', hint: '', suggest: '', decision: '', note: '' });
  const at = new Map(s.results.map(x => [x.person, x.at])), when = new Map(comments.map(x => [x.ref, x.at])), told = new Map(w.results.map(x => [x.refs, x]));
  for (const k of cards) { const b = told.get(briefKey(k.refs)); if (b && k.refs.every(f => !(when.get(f) > b.at))) k.brief = b.text; }
  const all = told.get(''), summary = all && !comments.some(x => x.at > all.at) ? all.text : '';
  return { page: r.page, round: r.n, created: r.created, summary, comments, cards, people: p.results.map(x => ({ ...x, active: !!x.active, submitted: at.get(x.id) || null })) };
}
const refsOf = v => { if (!Array.isArray(v) || !v.length || v.length > 500 || v.some(x => typeof x !== 'string' || x.length > 200)) throw new Stop(400); return [...new Set(v)]; };
// Takes these comments out of the cards they are in, and adds the new cards.
async function regroup(env, slug, n, refs, add) {
  const { results } = await env.DB.prepare('SELECT * FROM cards WHERE slug=? AND n=?').bind(slug, n).all(), take = new Set(refs), q = [];
  for (const k of results) { const r = JSON.parse(k.refs), keep = r.filter(f => !take.has(f)); if (keep.length === r.length) continue; q.push(keep.length ? env.DB.prepare('UPDATE cards SET refs=? WHERE slug=? AND n=? AND id=?').bind(JSON.stringify(keep), slug, n, k.id) : env.DB.prepare('DELETE FROM cards WHERE slug=? AND n=? AND id=?').bind(slug, n, k.id)); }
  for (const k of add) q.push(env.DB.prepare('INSERT INTO cards (slug,n,id,refs,title,hint,suggest,decision,note,at) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(slug, n, 'k' + key().replace(/[^A-Za-z0-9]/g, '').slice(0, 14), JSON.stringify(k.refs), k.title || '', k.hint || '', k.suggest || '', k.decision || '', k.note || '', k.at || now()));
  if (q.length) await env.DB.batch(q);
}
/* ---------- the Claude session a page is linked to ---------- */
const linkOf = (env, slug) => env.DB.prepare('SELECT * FROM links WHERE slug=?').bind(slug).first();
async function linkTo(env, slug, b) {
  if (typeof b.session !== 'string' || !/^[A-Za-z0-9-]{8,80}$/.test(b.session)) return;
  await env.DB.prepare("INSERT INTO links (slug,session,name) VALUES (?1,?2,?3) ON CONFLICT (slug) DO UPDATE SET name=CASE WHEN ?3='' AND session=?2 THEN name ELSE ?3 END, beat=CASE WHEN session=?2 THEN beat END, session=?2").bind(slug, b.session, clean(b.name, 120)).run();
}
// What the owner may see of it. "live" means the session listened in the last 3 minutes.
const linkView = l => l ? { name: l.name, live: !!l.beat && Date.now() - Date.parse(l.beat) < 180e3, sent: l.sent, round: l.round } : null;
async function reviewAct(env, slug, r, what, b) {
  if (what === 'handoff') { // the owner presses "Send to Claude"
    const x = await env.DB.prepare('UPDATE links SET sent=?, round=? WHERE slug=?').bind(now(), r.n, slug).run(); if (!x.meta.changes) throw new Stop(409);
    return { link: linkView(await linkOf(env, slug)) };
  }
  if (what === 'person') { // use, or do not use, everything one person sent. Cards shared with other people stay as they are.
    if (!DECISIONS.includes(b.decision)) throw new Stop(400); const { cards: all } = await reviewData(env, slug, r), own = all.filter(c => c.refs.every(f => f.startsWith(b.person + '.'))); if (!own.length) throw new Stop(409);
    const at = now(), old = own.filter(c => c.id), fresh = own.filter(c => !c.id);
    if (old.length) await env.DB.batch(old.map(c => env.DB.prepare('UPDATE cards SET decision=?, at=? WHERE slug=? AND n=? AND id=?').bind(b.decision, at, slug, r.n, c.id)));
    if (fresh.length) await regroup(env, slug, r.n, fresh.flatMap(c => c.refs), fresh.map(c => ({ ...c, decision: b.decision, at })));
    return reviewData(env, slug, r);
  }
  const { cards } = await reviewData(env, slug, r), refs = refsOf(b.refs), real = new Set(cards.flatMap(c => c.refs)); if (refs.some(f => !real.has(f))) throw new Stop(409);
  const hit = cards.filter(c => c.refs.some(f => refs.includes(f)));
  if (what === 'merge') { // a merged card needs a fresh decision, unless all its parts had the same one
    const all = hit.flatMap(c => c.refs), agreed = hit.every(c => c.decision === hit[0].decision && !c.changed);
    await regroup(env, slug, r.n, all, [{ refs: all, title: hit.find(c => c.title)?.title, hint: hit.map(c => c.hint).filter(Boolean).join(' '), suggest: hit.every(c => c.suggest === hit[0].suggest) ? hit[0].suggest : '', decision: agreed ? hit[0].decision : '', note: hit.map(c => c.note).filter(Boolean).join('\n') }]);
  } else if (what === 'split') await regroup(env, slug, r.n, refs, []);
  else { // decide: refs must be one whole card
    if (hit.length !== 1 || hit[0].refs.length !== refs.length) throw new Stop(409);
    const d = b.decision ?? hit[0].decision; if (!DECISIONS.includes(d)) throw new Stop(400);
    const next = { ...hit[0], decision: d, title: b.title === undefined ? hit[0].title : clean(b.title, 200), note: b.note === undefined ? hit[0].note : String(b.note).slice(0, MAX_TEXT) };
    if (hit[0].id) await env.DB.prepare('UPDATE cards SET decision=?, title=?, note=?, at=CASE WHEN ? THEN ? ELSE at END WHERE slug=? AND n=? AND id=?').bind(d, next.title, next.note, b.decision === undefined ? 0 : 1, now(), slug, r.n, hit[0].id).run();
    else await regroup(env, slug, r.n, refs, [next]);
  }
  return reviewData(env, slug, r);
}

/* ---------- owner's command line ---------- */
async function admin(req, env, path) {
  const t = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (!env.ADMIN_HASH || !same(await hash(t), env.ADMIN_HASH)) throw new Stop(401);
  const [slug, what = '', extra] = path, get = req.method === 'GET';
  if (get && !slug) return json({ projects: (await env.DB.prepare("SELECT p.slug, p.title, p.open, p.created, l.session, l.name session_name, l.beat, l.sent, l.round sent_round, (SELECT MAX(at) FROM subs s WHERE s.slug=p.slug AND sends>0) last, (SELECT MAX(n) FROM rounds r WHERE r.slug=p.slug) round, (SELECT COUNT(DISTINCT person) FROM subs s WHERE s.slug=p.slug AND sends>0) submitted FROM projects p LEFT JOIN links l USING (slug) ORDER BY p.created DESC").all()).results });
  if (req.method === 'POST' && slug === '-' && what === 'listen') { // a session waits here: which of its pages have news? At most one write a minute.
    const b = await body(req), { results } = await env.DB.prepare('SELECT l.slug, p.title, l.beat, l.sent, l.round, (SELECT MAX(at) FROM subs s WHERE s.slug=l.slug AND sends>0) last FROM links l JOIN projects p USING (slug) WHERE l.session=?').bind(String(b.session)).all();
    if (results.some(x => !x.beat || Date.now() - Date.parse(x.beat) > 60e3)) await env.DB.prepare('UPDATE links SET beat=? WHERE session=?').bind(now(), String(b.session)).run(); return json({ pages: results });
  }
  if (!ID.test(slug || '')) throw new Stop(400);
  const p = await project(env, slug);
  if (req.method === 'PUT' && what === 'image') {
    if (!FILE.test(extra || '')) throw new Stop(400); const data = await req.arrayBuffer(); if (!data.byteLength || data.byteLength > 20e6) throw new Stop(413);
    await env.IMAGES.put(slug + '/' + extra, data); await env.DB.prepare('INSERT OR REPLACE INTO images (slug,file,size) VALUES (?,?,?)').bind(slug, extra, data.byteLength).run(); return json({ ok: true });
  }
  if (req.method === 'POST' && what === 'images') { const b = await body(req), have = new Set((await env.DB.prepare('SELECT file FROM images WHERE slug=?').bind(slug).all()).results.map(x => x.file)); return json({ missing: (b.files || []).filter(f => !have.has(f)) }); }
  if (req.method === 'POST' && what === 'round') {
    const b = await body(req, 1.5e6), page = b.page; if (!page?.title || !Array.isArray(page.items) || !page.version) throw new Stop(400);
    const last = (await roundList(env, slug)).at(-1), prev = last && await round(env, slug, last.n);
    if (last) await linkTo(env, slug, b);
    if (prev?.page.version === page.version) return json({ round: last.n, same: true, join: p.join_key });
    let n = (last?.n || 0) + 1;
    if (b.replace && last) { if (await env.DB.prepare('SELECT 1 FROM comments WHERE slug=? AND n=? LIMIT 1').bind(slug, last.n).first()) throw new Stop(409, 'Round ' + last.n + ' already has comments, so it cannot be replaced. Publish a new round.'); n = last.n; }
    const join = p?.join_key || key();
    await env.DB.batch([env.DB.prepare('INSERT INTO projects (slug,title,join_key,created) VALUES (?,?,?,?) ON CONFLICT (slug) DO UPDATE SET title=excluded.title').bind(slug, page.title, join, now()), env.DB.prepare('INSERT OR REPLACE INTO rounds (slug,n,page,created) VALUES (?,?,?,?)').bind(slug, n, JSON.stringify(page), now())]);
    await linkTo(env, slug, b); return json({ round: n, join });
  }
  if (req.method === 'POST' && what === 'video') { const b = await body(req, 3e5); if (!videoOf(slug)) throw new Stop(400, 'That is not a Blings project ID.'); const v = await addVideo(env, slug, clean(b.query, 1000), b.next, b.personas); await linkTo(env, slug, b); return json(v); }
  if (!p) throw new Stop(404, 'No such page');
  const rounds = await roundList(env, slug), r = await round(env, slug, +(new URL(req.url).searchParams.get('round')) || rounds.at(-1)?.n || 0); if (!r) throw new Stop(404, 'No such round');
  if (get && what === 'info') return json({ title: p.title, open: !!p.open, join: p.join_key, rounds, link: await linkOf(env, slug) });
  if (get && what === 'review') return json({ rounds, ...await reviewData(env, slug, r) });
  if (req.method === 'POST') {
    const b = await body(req);
    if (what === 'link') { if (b.session === '') await env.DB.prepare('DELETE FROM links WHERE slug=?').bind(slug).run(); else await linkTo(env, slug, b); return json({ title: p.title, link: await linkOf(env, slug) }); }
    if (what === 'owner') { const k = key(); await env.DB.batch([env.DB.prepare('DELETE FROM owners WHERE expires<?').bind(Date.now()), env.DB.prepare("INSERT INTO owners (hash,kind,expires) VALUES (?,'link',?)").bind(await hash(k), Date.now() + 15 * 60e3)]); return json({ key: k }); }
    if (what === 'people') { const w = who(b), { key: k } = await addPerson(env, slug, w, 'invited'); return json({ ...w, key: k }); }
    if (what === 'block') { const x = await env.DB.prepare('UPDATE people SET key_hash=NULL WHERE slug=? AND id=?').bind(slug, String(b.id)).run(); return json({ changed: x.meta.changes }); }
    if (what === 'set') { if (typeof b.open === 'boolean') await env.DB.prepare('UPDATE projects SET open=? WHERE slug=?').bind(b.open ? 1 : 0, slug).run(); let join = p.join_key; if (b.newJoin && videoOf(slug)) join = await videoKey(env, true); else if (b.newJoin) { join = key(); await env.DB.prepare('UPDATE projects SET join_key=? WHERE slug=?').bind(join, slug).run(); } return json({ join, open: b.open ?? !!p.open }); }
    if (what === 'cards') { // Claude's grouping. Cards the owner already decided on are never touched.
      if (!Array.isArray(b.cards) || b.cards.length > 300) throw new Stop(400);
      const d = await reviewData(env, slug, r), fixed = new Set(d.cards.filter(c => c.decision || c.note).flatMap(c => c.refs)), known = new Set(d.comments.map(c => c.ref)), used = new Set(), skipped = [], add = [], old = new Set(d.cards.map(c => briefKey(c.refs))), briefs = [];
      const brief = (refs, v) => { const t = clean(v, 600); if (t) briefs.push(env.DB.prepare('INSERT OR REPLACE INTO briefs (slug,n,refs,text,at) VALUES (?,?,?,?,?)').bind(slug, r.n, refs, t, now())); }; brief('', b.summary);
      for (const c of b.cards) {
        if (!['', 'do', 'skip', 'later', undefined].includes(c.suggest)) throw new Stop(400, 'suggest must be do, skip or later');
        const all = refsOf(c.refs), bad = all.filter(f => !known.has(f)); if (bad.length) throw new Stop(400, 'Unknown comment ' + bad[0]);
        if (all.some(f => fixed.has(f) || used.has(f))) { skipped.push(c.title || all[0]); if (old.has(briefKey(all))) brief(briefKey(all), c.brief); continue; } brief(briefKey(all), c.brief); all.forEach(f => used.add(f));
        add.push({ refs: all, title: clean(c.title, 200), hint: String(c.hint || '').slice(0, 1000), suggest: c.suggest || '' });
      }
      await regroup(env, slug, r.n, [...used], add); if (briefs.length) await env.DB.batch(briefs); return json({ added: add.length, skipped, briefs: briefs.length });
    }
  }
  if (req.method === 'DELETE' && what === '') {
    const files = (await env.DB.prepare('SELECT file FROM images WHERE slug=?').bind(slug).all()).results.map(x => x.file), some = files.slice(0, 40);
    for (const f of some) await env.IMAGES.delete(slug + '/' + f);
    if (some.length) await env.DB.batch(some.map(f => env.DB.prepare('DELETE FROM images WHERE slug=? AND file=?').bind(slug, f)));
    if (files.length > 40) return json({ more: true });
    await env.DB.batch(['comments', 'moments', 'subs', 'cards', 'briefs', 'links', 'people', 'rounds', 'projects'].map(x => env.DB.prepare(`DELETE FROM ${x} WHERE slug=?`).bind(slug))); return json({ removed: true });
  }
  throw new Stop(404);
}

/* ---------- routes: /s/<slug>/<round>/… and /s/<slug>/review/<round>/… ---------- */
async function handle(req, env) {
  const url = new URL(req.url), get = req.method === 'GET' || req.method === 'HEAD', path = url.pathname.split('/').slice(1);
  if (get && url.pathname === '/robots.txt') return reply(200, 'text/plain', 'User-agent: *\nDisallow: /\n');
  // The video frame. It holds no page data, and the sandbox gives it an origin of its own.
  if (get && url.pathname === '/player') return reply(200, 'text/html; charset=utf-8', PLAYER, { 'Content-Security-Policy': `sandbox allow-scripts allow-popups; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https: blob:; style-src 'unsafe-inline' https:; img-src https: data: blob:; media-src https: data: blob:; font-src https: data: blob:; connect-src https: data: blob:; worker-src blob:; frame-src https:; base-uri 'none'; form-action 'none'; frame-ancestors ${url.origin}` });
  if (path[0] === 'api' && path[1] === 'admin') return admin(req, env, path.slice(2).filter(Boolean));
  // Links with the key in the path: /v/<project id>/<key> and /s/<slug>/join/<key>. Nothing after a "#" can get lost when they are copied.
  const inPath = path[0] === 'v' ? path[2] : path[0] === 's' && path[2] === 'join' ? path[3] : '', go = to => new Response(null, { status: 302, headers: { Location: to, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  if (get && inPath && /^[A-Za-z0-9_-]{20,80}$/.test(inPath)) { const id = (path[1] || '').toLowerCase(), to = path[0] === 'v' ? 'v-' + id : path[1]; if (path[0] === 'v' ? !VIDEO_ID.test(id) : !ID.test(to)) throw new Stop(404); return go(`/s/${to}/${url.search}#join=${inPath}`); }
  if (get && path[0] === 'v') { const id = (path[1] || url.searchParams.get('p') || url.searchParams.get('projectId') || '').toLowerCase(); if (!VIDEO_ID.test(id)) throw new Stop(404, 'Put a Blings project ID at the end of this address: /v/<project id>'); return new Response(null, { status: 302, headers: { Location: `/s/v-${id}/${url.search}`, 'Cache-Control': 'no-store' } }); }
  if (path[0] !== 's' || !ID.test(path[1] || '')) throw new Stop(404);
  const slug = path[1], rest = path.slice(2), root = `/s/${slug}/`;
  if (path.length === 2) return new Response(null, { status: 302, headers: { Location: root } });
  if (get && rest.at(-2) === 'fonts') { if (!Object.hasOwn(FONTS, rest.at(-1))) throw new Stop(404); return reply(200, 'font/woff2', FONTS[rest.at(-1)], { 'Cache-Control': 'public, max-age=604800' }); }
  if (get && rest.at(-2) === 'voice') { if (!Object.hasOwn(VOICE, rest.at(-1))) throw new Stop(404); return reply(200, 'audio/mp4', VOICE[rest.at(-1)], { 'Cache-Control': 'public, max-age=604800' }); }
  if (!get && req.headers.get('Origin') !== url.origin) throw new Stop(403);
  if (!get && req.method !== 'POST') throw new Stop(405);

  if (!get && rest.length === 1 && ['join', 'enter', 'own'].includes(rest[0])) {
    const b = await body(req, 4096), k = typeof b.key === 'string' ? b.key : ''; let p = await project(env, slug);
    if (!p && rest[0] === 'join' && videoOf(slug) && same(k, await videoKey(env))) { await addVideo(env, slug); p = await project(env, slug); }
    if (rest[0] === 'own') {
      const h = await hash(k), ok = await env.DB.prepare("DELETE FROM owners WHERE hash=? AND kind='link' AND expires>?").bind(h, Date.now()).run();
      if (!p || !ok.meta.changes) throw new Stop(401, 'This owner link was already used or is older than 15 minutes. Ask Claude for a new one.');
      const s = key(); await env.DB.prepare("INSERT INTO owners (hash,kind,expires) VALUES (?,'session',?)").bind(await hash(s), Date.now() + 30 * DAY * 1e3).run();
      return json({ ok: true }, setCookie('own', s, '/s/', 30 * DAY));
    }
    if (rest[0] === 'enter') { if (!await env.DB.prepare('SELECT 1 FROM people WHERE key_hash=? AND slug=?').bind(await hash(k), slug).first()) throw new Stop(401, 'This link does not work any more. Please ask for a new one.'); return json({ ok: true }, setCookie('p', k, root, 180 * DAY)); }
    if (!p || !same(k, p.join_key)) throw new Stop(401, 'This link does not work any more. Please ask for a new one.');
    if (!p.open) throw new Stop(422, 'Feedback on this page is closed.');
    const made = await addPerson(env, slug, who(b), 'link'); return json({ ok: true }, setCookie('p', made.key, root, 180 * DAY));
  }

  const review = rest[0] === 'review', at = review ? rest.slice(1) : rest, owner = review || !cookie(req, 'p') ? await isOwner(req, env) : false;
  let me = review ? null : await person(req, env, slug);
  // The owner can comment too, as one more reviewer.
  if (owner && get && videoOf(slug) && !await project(env, slug)) await addVideo(env, slug);
  if (!me && owner && !review && await project(env, slug)) { const id = 'owner-' + slug; await env.DB.prepare("INSERT OR IGNORE INTO people (id,slug,name,via,created) VALUES (?,?,?,'owner',?)").bind(id, slug, env.OWNER_NAME || 'Owner', now()).run(); me = { id, name: env.OWNER_NAME || 'Owner', via: 'owner' }; }
  if (review ? !owner : !me) { if (get && (!at[0] || /^\d+$/.test(at[0])) && at.length <= 2 && !at[1]) return html(SIGNIN); throw new Stop(401); }
  if (!get && rest[0] === 'leave') return json({ ok: true }, setCookie('p', '', root, 0));
  if (!get && rest[0] === 'mylink' && me.via !== 'owner') return json({ link: url.origin + root + '#me=' + cookie(req, 'p') });

  const [p, rounds] = [await project(env, slug), await roundList(env, slug)]; if (!p || !rounds.length) throw new Stop(404);
  const latest = rounds.at(-1).n;
  if (get && (at.length === 0 || (at.length === 1 && !at[0]))) return new Response(null, { status: 302, headers: { Location: root + (review ? 'review/' : '') + latest + '/' + url.search, 'Cache-Control': 'no-store' } });
  const n = /^[1-9]\d{0,5}$/.test(at[0]) ? +at[0] : 0, what = at.slice(1).join('/');
  if (!rounds.some(r => r.n === n)) throw new Stop(404);
  if (at.length === 1) return new Response(null, { status: 302, headers: { Location: url.pathname + '/' } });
  if (get && what === '') return review ? html(REVIEW) : videoOf(slug) ? html(VIDEO, 200, ' https://cdn.blings.io') : html(PAGE);
  if (get && at[1] === 'assets') {
    if (at.length !== 3 || !FILE.test(at[2]) || !review && at[2].endsWith('.m4a')) throw new Stop(404);
    const f = await env.IMAGES.get(slug + '/' + at[2], 'stream'); if (!f) throw new Stop(404);
    return reply(200, TYPES[at[2].split('.')[1]], f, { 'Cache-Control': 'private, max-age=31536000, immutable' });
  }
  const r = await round(env, slug, n);
  if (review) {
    if (get && what === 'data') return json({ ...await reviewData(env, slug, r), rounds, title: p.title, open: !!p.open, link: linkView(await linkOf(env, slug)), join: shareLink(url.origin, slug, p.join_key) });
    if (!get && ['merge', 'split', 'decide', 'person', 'handoff'].includes(what)) return json(await reviewAct(env, slug, r, what, await body(req)));
    throw new Stop(404);
  }
  const k = [slug, n, me.id], st = () => statusOf(env, k, rounds, r.page, p.open);
  if (get && what === 'status') return json(await st());
  if (get && what === 'data') {
    const c = (await env.DB.prepare('SELECT c.*, m.moment FROM comments c LEFT JOIN moments m USING (slug, n, person, id) WHERE c.slug=? AND c.n=? AND c.person=? ORDER BY c.num').bind(...k).all()).results;
    await env.DB.prepare('UPDATE people SET seen=? WHERE id=?').bind(now(), me.id).run();
    return json({ page: r.page, player: true, hosted: { name: me.name, round: n, rounds, owner: me.via === 'owner', ...(me.via === 'link' || me.via === 'owner' ? { join: p.join_key, share: shareLink(url.origin, slug, p.join_key) } : {}) }, comments: c.map(out), ...await st() });
  }
  if (!get && ['put', 'drop', 'send'].includes(what)) {
    const b = await body(req); if (!p.open) throw new Stop(403);
    if (what === 'send') { const count = await submit(env, k); return json({ count, ...await st() }); }
    return json(what === 'put' ? await put(env, k, r.page, b) : await drop(env, k, b.id));
  }
  throw new Stop(404);
}
export default { async fetch(req, env) {
  try { return await handle(req, env); } catch (e) {
    if (!(e instanceof Stop)) console.error(req.method, e.message);
    return reply(e.code || 500, 'text/plain; charset=utf-8', e instanceof Stop ? e.message : 'Something went wrong. Please try again.');
  }
} };
