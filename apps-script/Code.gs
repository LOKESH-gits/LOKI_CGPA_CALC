/**
 * LOKI_CGPA CALC — Google Sheets metadata backend (Google Apps Script Web App)
 *
 * WHAT IT STORES
 *   Sheet tab "Accounts"  : every account holder — username, name, register no, department, year,
 *                           email, phone, status, created/updated time, bio (their description) and an empty photo metadata column
 *   Sheet tab "Records"   : every saved GPA / CGPA result of account holders (with the per-subject details)
 *   Sheet tab "PublicLog" : every calculation made by public (not-signed-in) users
 *   Sheet tab "Creator"   : the creator account + creator page (name, role, intro, philosophy, why-built and links)
 *   Profile photos remain in private Supabase Storage; no photo bytes or links are sent to Sheets.
 *
 * SETUP (3 minutes)
 *  1. Create a Google Sheet (any name). Open  Extensions > Apps Script.
 *  2. Delete the sample code, paste this whole file, and change SECRET below to a long random phrase.
 *  3. Press Run once on the function  setup  and accept the permission screen (Sheets). This creates the four tabs.
 *  4. Deploy > New deployment > type "Web app".   Execute as: Me     Who has access: Anyone
 *     Copy the Web App URL (ends with /exec).
 *  5. In Creator Studio > Google Sheet paste the URL and the SAME secret, Save, then "Test connection" and "Send everything now".
 *  After you change this script later, use Deploy > Manage deployments > Edit > New version, so the /exec URL stays the same.
 *
 * SECURITY NOTES
 *  - Authentication credentials and password hashes are never sent to this sheet.
 *  - Every request must carry SECRET, otherwise nothing is written. Do not share the secret or the sheet publicly.
 *  - Photos stay in private Supabase Storage. Sheets receives metadata only.
 */
var SECRET = 'REPLACE_WITH_YOUR_PRIVATE_SECRET';

var HEADERS = {
  Accounts: ['id', 'username', 'name', 'registerNo', 'department', 'year', 'email', 'phone', 'status', 'createdAt', 'updatedAt', 'bio', 'photoMetadata'],
  Records: ['id', 'userId', 'username', 'type', 'name', 'registerNo', 'department', 'year', 'semester', 'credits', 'gradePoints', 'result', 'percent', 'savedAt', 'details'],
  PublicLog: ['id', 'time', 'source', 'type', 'name', 'registerNo', 'department', 'year', 'semester', 'credits', 'result'],
  Creator: ['key', 'value', 'updatedAt']
};

/** Run this once from the editor (it asks for permissions and prepares everything). */
function setup() {
  if (!SECRET || SECRET === 'CHANGE-ME-to-a-long-random-phrase') throw new Error('Set a unique random SECRET before running setup().');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HEADERS).forEach(function (n) { sheet_(ss, n); });
  sanitizeLegacyPhotoData_();
  sanitizeLegacyPublicLog_();
  Logger.log('Ready. Tabs: ' + Object.keys(HEADERS).join(', ') + '. Photos are stored privately in Supabase Storage.');
}


/** Clear legacy Google Drive photo URLs from the old Accounts and Creator sheet rows. */
function sanitizeLegacyPhotoData_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var accounts = ss.getSheetByName('Accounts');
  if (accounts && accounts.getLastRow() > 1) {
    var header = accounts.getRange(1, 1, 1, accounts.getLastColumn()).getValues()[0];
    var photoCol = header.indexOf('photoMetadata') + 1;
    var oldPhotoCol = header.indexOf('photo') + 1;
    var col = photoCol || oldPhotoCol;
    if (col > 0) accounts.getRange(2, col, accounts.getLastRow() - 1, 1).clearContent();
  }
  var creator = ss.getSheetByName('Creator');
  if (creator && creator.getLastRow() > 1) {
    var values = creator.getRange(2, 1, creator.getLastRow() - 1, 1).getValues();
    for (var i = values.length - 1; i >= 0; i--) {
      if (String(values[i][0]).toLowerCase() === 'photo') creator.deleteRow(i + 2);
    }
  }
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
        return out_({ ok: true, message: 'Connected to "' + ss.getName() + '". Accounts, Records, PublicLog and Creator tabs are ready. Photos remain in private Supabase Storage.' });
      case 'upsert':
        upsert_(sheet_(ss, d.sheet), d.id, d.row);
        return out_({ ok: true });
      case 'delete':
        remove_(sheet_(ss, d.sheet), d.id);
        return out_({ ok: true });
      case 'bulk':
        bulk_(sheet_(ss, d.sheet), d.rows || []);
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
  var clean = row; // Sheets rows are full metadata snapshots; no Drive-photo preservation marker remains.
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
