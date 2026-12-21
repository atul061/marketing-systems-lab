/**
 * LevelUp IAS — Office Secret Santa backend (Google Apps Script)
 *
 * Paste this into the Google Sheet: Extensions → Apps Script.
 * 1. Run setup() once (approve the permissions). It creates the tabs and an
 *    organiser key, shown in the log and in Project Settings → Script properties.
 * 2. Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone.
 * 3. Copy the /exec URL into secret-santa/config.js (apiUrl).
 *
 * The "Draw" tab holds every pairing, so don't open it in front of people.
 */

const SHEET_PEOPLE = 'Participants';
const SHEET_DRAW = 'Draw';
const MIN_PEOPLE = 3;
const ENTRIES_CLOSE = new Date('2026-12-21T17:14:00+05:30');   // registrations stop at this time
const ENTRIES_CLOSE_TEXT = '5:14 PM on Mon, 21 Dec';

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const p = ss.getSheetByName(SHEET_PEOPLE) || ss.insertSheet(SHEET_PEOPLE);
  if (p.getLastRow() === 0) p.appendRow(['Joined at', 'ID', 'Name', 'Team', 'Gift hint', 'PIN hash']);
  p.setFrozenRows(1);
  const d = ss.getSheetByName(SHEET_DRAW) || ss.insertSheet(SHEET_DRAW);
  if (d.getLastRow() === 0) d.appendRow(['Santa ID', 'Santa', 'Gives a gift to (ID)', 'Gives a gift to', 'Drawn at']);
  d.setFrozenRows(1);
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ORGANISER_KEY')) {
    props.setProperty('ORGANISER_KEY', 'santa-' + Utilities.getUuid().replace(/-/g, '').slice(0, 8));
  }
  Logger.log('Organiser key: ' + props.getProperty('ORGANISER_KEY'));
  return 'Ready';
}

function organiserKey_() {
  return PropertiesService.getScriptProperties().getProperty('ORGANISER_KEY') || '';
}

/* ---------- HTTP ---------- */

function doGet(e) {
  return respond_((e && e.parameter) || {});
}

function doPost(e) {
  let body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { body = {}; }
  return respond_(body);
}

function respond_(req) {
  let out;
  try {
    switch (req.action) {
      case 'status': out = status_(); break;
      case 'register': out = register_(req); break;
      case 'reveal': out = reveal_(req); break;
      case 'admin': out = admin_(req); break;
      default: out = { ok: false, error: 'Unknown action.' };
    }
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Data ---------- */

function sheet_(name) {
  const s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!s) throw new Error('Backend not set up yet: run setup() in Apps Script.');
  return s;
}

function people_() {
  return sheet_(SHEET_PEOPLE).getDataRange().getValues().slice(1)
    .map(function (r, i) {
      return { row: i + 2, joinedAt: r[0], id: String(r[1] || ''), name: String(r[2] || ''),
               team: String(r[3] || ''), hint: String(r[4] || ''), pin: String(r[5] || '') };
    })
    .filter(function (p) { return p.id; });
}

function pairs_() {
  return sheet_(SHEET_DRAW).getDataRange().getValues().slice(1)
    .filter(function (r) { return r[0]; })
    .map(function (r) { return { santa: String(r[0]), to: String(r[2]), at: r[4] }; });
}

function clean_(s, max) {
  s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);
  if (/^[=+\-@]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
  return s;
}

function norm_(s) { return String(s).replace(/^'/, '').toLowerCase().replace(/\s+/g, ' ').trim(); }

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function shuffle_(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}


/**
 * Random matching: nobody gets themselves; two people never get each other
 * unless there's no other way.
 */
function match_(ids) {
  const givers = ids, receivers = ids;
  function attempt(allowMutual) {
    const r = shuffle_(receivers.slice());
    const m = {};
    for (let i = 0; i < givers.length; i++) {
      if (givers[i] === r[i]) return null;
      m[givers[i]] = r[i];
    }
    if (!allowMutual && ids.length > 2) {
      for (let k = 0; k < ids.length; k++) { if (m[m[ids[k]]] === ids[k]) return null; }
    }
    return m;
  }
  for (let n = 0; n < 4000; n++) { const m = attempt(false); if (m) return m; }
  for (let n = 0; n < 4000; n++) { const m = attempt(true); if (m) return m; }
  return null;
}

/* ---------- Actions ---------- */

function status_() {
  const ppl = people_();
  const pr = pairs_();
  return {
    ok: true,
    phase: pr.length ? 'drawn' : 'open',
    entriesClosed: new Date() >= ENTRIES_CLOSE,
    drawnAt: pr.length ? pr[0].at : null,
    count: ppl.length,
    people: ppl.map(function (p) { return { id: p.id, name: p.name.replace(/^'/, ''), team: p.team.replace(/^'/, '') }; })
  };
}

function register_(req) {
  const name = clean_(req.name, 40);
  const team = clean_(req.team, 40);
  const hint = clean_(req.hint, 200);
  const pin = String(req.pin || '');
  if (name.replace(/^'/, '').length < 2) return { ok: false, error: 'Please enter your full name.' };
  if (!/^[a-f0-9]{64}$/.test(pin)) return { ok: false, error: 'PIN missing. Please set a 4-digit PIN.' };
  if (new Date() >= ENTRIES_CLOSE) return { ok: false, error: 'Entries closed at ' + ENTRIES_CLOSE_TEXT + '.' };

  return withLock_(function () {
    if (pairs_().length) return { ok: false, error: 'Sorry, the lucky draw is done and registrations are closed.' };
    const taken = people_().some(function (p) { return norm_(p.name) === norm_(name); });
    if (taken) return { ok: false, error: 'This name is already in. If that is you, you are all set. Add your surname if it is someone else.' };
    const id = Utilities.getUuid().replace(/-/g, '').slice(0, 10);
    sheet_(SHEET_PEOPLE).appendRow([new Date(), id, name, team, hint, pin]);
    return { ok: true, id: id };
  });
}

function reveal_(req) {
  const id = String(req.id || '');
  const cache = CacheService.getScriptCache();
  const key = 'fail_' + id;
  const fails = Number(cache.get(key) || 0);
  if (fails >= 6) return { ok: false, error: 'Too many wrong PINs. Try again in 10 minutes, or ask the organiser.' };

  const ppl = people_();
  const me = ppl.filter(function (p) { return p.id === id; })[0];
  if (!me) return { ok: false, error: 'Name not found.' };
  if (me.pin !== String(req.pin || '')) {
    cache.put(key, String(fails + 1), 600);
    return { ok: false, error: 'Wrong PIN. Try again.' };
  }
  const mine = pairs_().filter(function (x) { return x.santa === id; })[0];
  if (!mine) return { ok: false, error: 'The lucky draw has not happened yet. Check back after the draw.' };
  const g = ppl.filter(function (p) { return p.id === mine.to; })[0];
  if (!g) return { ok: false, error: 'Something is off with the draw. Please tell the organiser.' };
  return { ok: true, me: me.name.replace(/^'/, ''), giftee: { name: g.name.replace(/^'/, ''), team: g.team.replace(/^'/, ''), hint: g.hint.replace(/^'/, '') } };
}

function admin_(req) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('admin_fail') || 0);
  if (fails >= 10) return { ok: false, error: 'Locked for 10 minutes after too many wrong keys.' };
  const real = organiserKey_();
  if (!real || String(req.key || '') !== real) {
    cache.put('admin_fail', String(fails + 1), 600);
    return { ok: false, error: 'Wrong organiser key.' };
  }

  switch (req.op) {
    case 'list': {
      const s = status_();
      s.people = people_().map(function (p) {
        return { id: p.id, name: p.name.replace(/^'/, ''), team: p.team.replace(/^'/, ''), hint: p.hint.replace(/^'/, ''), joinedAt: p.joinedAt };
      });
      return s;
    }
    case 'draw':
      return withLock_(function () {
        if (pairs_().length) return { ok: false, error: 'The draw is already done.' };
        const ppl = people_();
        if (ppl.length < MIN_PEOPLE) return { ok: false, error: 'Need at least ' + MIN_PEOPLE + ' people for a draw.' };
        const m = match_(ppl.map(function (p) { return p.id; }));
        if (!m) return { ok: false, error: 'Could not complete the draw. Try again.' };
        const byId = {};
        ppl.forEach(function (p) { byId[p.id] = p; });
        const now = new Date();
        const rows = shuffle_(ppl.slice()).map(function (p) {
          const to = byId[m[p.id]];
          return [p.id, p.name, to.id, to.name, now];
        });
        sheet_(SHEET_DRAW).getRange(2, 1, rows.length, 5).setValues(rows);
        return { ok: true, count: rows.length };
      });
    case 'reset':
      return withLock_(function () {
        const d = sheet_(SHEET_DRAW);
        if (d.getLastRow() > 1) d.deleteRows(2, d.getLastRow() - 1);
        return { ok: true };
      });
    case 'remove':
      return withLock_(function () {
        if (pairs_().length) return { ok: false, error: 'Undo the draw before removing anyone.' };
        const p = people_().filter(function (x) { return x.id === String(req.id || ''); })[0];
        if (!p) return { ok: false, error: 'Not found.' };
        sheet_(SHEET_PEOPLE).deleteRow(p.row);
        return { ok: true };
      });
    case 'resetPin':
      return withLock_(function () {
        const p = people_().filter(function (x) { return x.id === String(req.id || ''); })[0];
        if (!p) return { ok: false, error: 'Not found.' };
        if (!/^[a-f0-9]{64}$/.test(String(req.pin || ''))) return { ok: false, error: 'Bad PIN.' };
        sheet_(SHEET_PEOPLE).getRange(p.row, 6).setValue(String(req.pin));
        CacheService.getScriptCache().remove('fail_' + p.id);
        return { ok: true };
      });
    default:
      return { ok: false, error: 'Unknown organiser action.' };
  }
}
