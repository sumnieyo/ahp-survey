/**
 * AHP 설문 응답 저장용 Google Apps Script
 * 이 코드를 응답을 모을 구글 시트의 [확장 프로그램 → Apps Script]에 붙여 넣고
 * 웹 앱으로 배포합니다(README의 순서 참고).
 *
 * 시트 구성(자동 생성)
 *  - 응답     : 완료한 응답 1명 = 1행. 통계 프로그램에 바로 넣을 수 있는 넓은(wide) 형식
 *  - 선별종료 : 자격 확인 문항에서 종료된 기록
 *  - 변수설명 : 열 이름과 의미(코드북)
 */
// 응답을 쌓을 구글 시트 ID(주소의 /d/ 와 /edit 사이). 시트에 연결된 스크립트라면 비워 둬도 됨
var SHEET_ID = '1UL0JPdFVibFISDXqNP54LNwzJrtGsb9dhCDe6gNm7uo';
var ALLOWED_SHEETS = ['응답', '선별종료'];

function ss_() {
  return SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var rec = JSON.parse(e.postData.contents);
    if (ALLOWED_SHEETS.indexOf(rec.sheet) < 0) throw new Error('unknown sheet');
    if (!rec.row || !rec.row.length) throw new Error('empty row');
    var ss = ss_();
    appendRow_(ss, rec.sheet, rec.row);
    if (rec.codebook && rec.codebook.length) updateCodebook_(ss, rec.codebook);
    return json_({ result: 'ok' });
  } catch (err) {
    return json_({ result: 'error', error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

// 주소가 살아 있는지 브라우저로 확인할 때 사용
function doGet() {
  var sh = ss_().getSheetByName('응답');
  var n = sh ? Math.max(0, sh.getLastRow() - 1) : 0;
  return json_({ result: 'ok', responses: n });
}

function appendRow_(ss, name, row) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  var keys = row.map(function (kv) { return String(kv[0]); });
  var header = [];
  if (sh.getLastRow() === 0) {
    header = keys;
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
    sh.setFrozenRows(1);
  } else {
    header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    var added = keys.filter(function (k) { return header.indexOf(k) < 0; });
    if (added.length) {
      sh.getRange(1, header.length + 1, 1, added.length).setValues([added]).setFontWeight('bold');
      header = header.concat(added);
    }
  }
  var map = {};
  row.forEach(function (kv) { map[String(kv[0])] = kv[1]; });
  var values = header.map(function (k) {
    var v = map.hasOwnProperty(k) ? map[k] : '';
    if (v === null || v === undefined) return '';
    if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v; // 수식으로 해석되지 않게
    return v;
  });
  sh.getRange(sh.getLastRow() + 1, 1, 1, values.length).setValues([values]);
}

function updateCodebook_(ss, codebook) {
  var sh = ss.getSheetByName('변수설명') || ss.insertSheet('변수설명');
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, 2).setValues([['변수', '설명']]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  var last = sh.getLastRow();
  var have = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var add = codebook.filter(function (kv) { return have.indexOf(String(kv[0])) < 0; })
                    .map(function (kv) { return [String(kv[0]), String(kv[1])]; });
  if (add.length) sh.getRange(last + 1, 1, add.length, 2).setValues(add);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
