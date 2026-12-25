/**
 * LOKI_CGPA CALC — Google Sheets + Google Drive backend (Google Apps Script Web App)
 *
 * WHAT IT STORES
 *   Sheet tab "Accounts"  : every account holder — username, name, register no, department, year,
 *                           email, phone, status, created/updated time, bio (their description) and photo (Drive link)
 *   Sheet tab "Records"   : every saved GPA / CGPA result of account holders (with the per-subject details)
 *   Sheet tab "PublicLog" : every calculation made by public (not-signed-in) users
 *   Sheet tab "Creator"   : the creator account + creator page (name, role, intro, philosophy, why-built, links, photo link)
 *   Drive folder "LOKI_CGPA_CALC Photos" : the actual profile photos (account holders + creator). Private to you.
 *
 * SETUP (3 minutes)
 *  1. Create a Google Sheet (any name). Open  Extensions > Apps Script.
 *  2. Delete the sample code, paste this whole file, and change SECRET below to a long random phrase.
 *  3. Press Run once on the function  setup  and accept the permission screen (Sheets + Drive). This creates the
 *     four tabs and the photo folder.
 *  4. Deploy > New deployment > type "Web app".   Execute as: Me     Who has access: Anyone
 *     Copy the Web App URL (ends with /exec).
 *  5. In Creator Studio > Google Sheet paste the URL and the SAME secret, Save, then "Test connection" and "Send everything now".
 *  After you change this script later, use Deploy > Manage deployments > Edit > New version, so the /exec URL stays the same.
 *
 * SECURITY NOTES
 *  - Authentication credentials and password hashes are never sent to this sheet.
 *  - Every request must carry SECRET, otherwise nothing is written. Do not share the secret or the sheet publicly.
 *  - Photos stay private in your Drive (the Sheet only holds a link that opens for you, the owner).
 */
var SECRET = 'CHANGE-ME-to-a-long-random-phrase';
var PHOTO_FOLDER = 'LOKI_CGPA_CALC Photos';
var KEEP = '@keep';                        // a cell value meaning "leave what is already there"

var HEADERS = {
  Accounts: ['id', 'username', 'name', 'registerNo', 'department', 'year', 'email', 'phone', 'status', 'createdAt', 'updatedAt', 'bio', 'photo'],
  Records: ['id', 'userId', 'username', 'type', 'name', 'registerNo', 'department', 'year', 'semester', 'credits', 'gradePoints', 'result', 'percent', 'savedAt', 'details'],
  PublicLog: ['id', 'time', 'source', 'type', 'name', 'registerNo', 'department', 'year', 'semester', 'credits', 'result'],
  Creator: ['key', 'value', 'updatedAt']
};

/** Run this once from the editor (it asks for permissions and prepares everything). */
function setup() {
  if (!SECRET || SECRET === 'CHANGE-ME-to-a-long-random-phrase') throw new Error('Set a unique random SECRET before running setup().');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HEADERS).forEach(function (n) { sheet_(ss, n); });
  var f = folder_();
  sanitizeLegacyPublicLog_();
  Logger.log('Ready. Tabs: ' + Object.keys(HEADERS).join(', ') + '. Photo folder: ' + f.getUrl());
}

/** Remove names and register numbers from older public analytics rows. */
function sanitizeLegacyPublicLog_() {
  var sh = sheet_(SpreadsheetApp.getActiveSpreadsheet(), 'PublicLog');
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 5, last - 1, 2).clearContent(); // name + registerNo
}

function doPost(e) {
  if (!SECRET || SECRET === 'CHANGE-ME-to-a-long-random-phrase') return out_({ ok: false, error: 'Apps Script SECRET has not been configured.' });
  var lock = LockService.getScriptLock();
  try {
    var body = JSON.parse(e.postData.contents);
    if (!body || body.secret !== SECRET) return out_({ ok: false, error: 'Wrong secret. Make sure the secret in Creator Studio matches SECRET in the script.' });
    lock.waitLock(25000);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var d = body.data || {};
    switch (body.action) {
      case 'ping':
        Object.keys(HEADERS).forEach(function (n) { sheet_(ss, n); });
        return out_({ ok: true, message: 'Connected to "' + ss.getName() + '". Accounts, Records, PublicLog and Creator tabs are ready; photos go to the Drive folder "' + PHOTO_FOLDER + '".' });
      case 'upsert':
        upsert_(sheet_(ss, d.sheet), d.id, d.row);
        return out_({ ok: true });
      case 'delete':
        remove_(sheet_(ss, d.sheet), d.id);
        return out_({ ok: true });
      case 'bulk':
        bulk_(sheet_(ss, d.sheet), d.rows || []);
        return out_({ ok: true });
      case 'photo':
        photo_(sheet_(ss, d.sheet), d);
        return out_({ ok: true });
      default:
        return out_({ ok: false, error: 'Unknown action: ' + body.action });
    }
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

function doGet() {
  return out_({ ok: true, message: 'LOKI_CGPA CALC sheet endpoint is running. Use POST from the app.' });
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Returns the tab, creating it (and repairing its header row if columns were added in a newer version). */
function sheet_(ss, name) {
  var want = HEADERS[name];
  if (!want) throw new Error('Unknown sheet: ' + name);
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  var have = sh.getLastColumn() ? sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), want.length)).getValues()[0] : [];
  var same = want.every(function (h, i) { return have[i] === h; });
  if (!same) {
    // Earlier versions stored password hashes in Accounts. Clear that legacy tab
    // before changing its schema so old hashes are not left behind in extra columns.
    if (name === 'Accounts' && have.indexOf('passwordHash') >= 0 && sh.getLastRow() > 1) {
      sh.getRange(2, 1, sh.getLastRow() - 1, sh.getMaxColumns()).clearContent();
    }
    sh.getRange(1, 1, 1, want.length).setValues([want]).setFontWeight('bold').setBackground('#222638').setFontColor('#ffb43b');
    sh.setFrozenRows(1);
  }
  return sh;
}

function find_(sh, id) {
  var last = sh.getLastRow();
  if (last < 2) return -1;
  var ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return -1;
}

function upsert_(sh, id, row) {
  var r = find_(sh, id);
  var cur = r > 0 ? sh.getRange(r, 1, 1, row.length).getValues()[0] : [];
  var clean = row.map(function (v, i) { return v === KEEP ? (cur[i] !== undefined ? cur[i] : '') : v; });
  if (r < 0) sh.appendRow(clean);
  else sh.getRange(r, 1, 1, clean.length).setValues([clean]);
}

function remove_(sh, id) {
  var r = find_(sh, id);
  if (r > 0) sh.deleteRow(r);
}

function bulk_(sh, rows) {
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, sh.getMaxColumns()).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}

/* ---------------------------------------------------------------- photos (Google Drive) */
function folder_() {
  var it = DriveApp.getFoldersByName(PHOTO_FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(PHOTO_FOLDER);
}

/**
 * d = { sheet, id, col, filename, dataUrl }  -> saves the image in Drive and writes its link into row `id`, column `col`
 * d = { sheet, id, col, clear: true }        -> deletes the saved image and empties that cell
 */
function photo_(sh, d) {
  var row = find_(sh, d.id);
  var colIndex = HEADERS[sh.getName()].indexOf(d.col) + 1;
  if (row < 1 || colIndex < 1) throw new Error('Row "' + d.id + '" not found in ' + sh.getName() + ' (it is created first by the normal sync).');
  var folder = folder_();
  var base = String(d.filename || ('photo-' + d.id)).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 60);
  trashOld_(folder, base + '.');
  if (d.clear) { sh.getRange(row, colIndex).setValue(''); return; }
  var m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(String(d.dataUrl || ''));
  if (!m) throw new Error('Photo must be a JPEG, PNG or WebP data URL.');
  var ext = m[1] === 'image/png' ? 'png' : m[1] === 'image/webp' ? 'webp' : 'jpg';
  var blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], base + '.' + ext);
  var file = folder.createFile(blob);          // stays private: only you (the owner) can open it
  sh.getRange(row, colIndex).setValue(file.getUrl());
}

function trashOld_(folder, prefix) {
  var it = folder.getFiles();
  while (it.hasNext()) { var f = it.next(); if (f.getName().indexOf(prefix) === 0) f.setTrashed(true); }
}
