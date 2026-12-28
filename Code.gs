/**
 * Google Sheets > 확장 프로그램 > Apps Script에 붙여넣을 서버 코드.
 * GitHub Pages에는 배포하지 않습니다.
 */
const SHEET_NAME = '신청내역';
const ALLOWED_DAYS = ['2027-01-22', '2027-01-23'];
const SITE_ORIGIN = 'https://sts06017.github.io';
const OLD_SIZES = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'];
const NEW_SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'];
const OLD_SIZE_COLUMN = '옷 사이즈';
const NEW_SIZE_COLUMN = '새 단체티 사이즈';
// 시트 1행 열 제목 (현재 시트 제목과 SETUP.md 제목을 모두 인식)
const COLUMN_HEADERS = {
  submittedAt: ['접수시각', '접수시간'],
  youthGroup: ['청년구분(하이/홀리)', '청년구분'],
  cell: ['소속셀'],
  name: ['이름'],
  phone: ['연락처', '전화번호'],
  rrn: ['주민번호'],
  oldSize: [OLD_SIZE_COLUMN, '단체티사이즈'],
  newSize: [NEW_SIZE_COLUMN],
  attendance: ['참석구분(전,부분)', '참석구분'],
  days: ['참석날짜'],
  arrival: ['도착 예정 시간', '도착예정시간'],
  transport: ['이동수단(자차/버스)', '이동수단'],
  sleep: ['취침여부'],
  prayer: ['기도제목'],
  request: ['요청사항']
};

function doGet(e) {
  const requestId = safeRequestId(e && e.parameter && e.parameter.mtaProbe);
  if (requestId) return resultPage('ready', requestId);
  return HtmlService.createHtmlOutput('MTA 신청 접수 웹 앱입니다.');
}

function doPost(e) {
  const requestId = safeRequestId(e && e.parameter && e.parameter.requestId);
  try {
    const p = e && e.parameter ? e.parameter : {};
    const days = e && e.parameters && e.parameters.days ? e.parameters.days : [];
    const name = clean(p.name, 40);
    const phone = clean(p.phone, 20);
    const cell = clean(p.cell, 40);
    const youthGroup = clean(p.youthGroup, 20);
    const attendance = clean(p.attendance, 10);
    const transport = clean(p.transport, 10);
    const rrn = clean(p.rrn, 14);
    const arrival = clean(p.arrival, 5);
    const sleep = clean(p.sleep, 10);
    // 새 신청서는 newSize(새 업체 기준), 예전 화면이 캐시된 경우만 size(구 기준)를 보냅니다.
    const newSize = clean(p.newSize, 5);
    const oldSize = newSize ? '' : clean(p.size, 5);
    const prayer = clean(p.prayer, 500);
    const request = clean(p.request, 500);

    if (!name || !youthGroup || !/^[0-9+() -]{9,20}$/.test(phone)) throw new Error('invalid');
    if (!/^\d{6}-\d{7}$/.test(rrn)) throw new Error('invalid');
    if (!['전', '부분'].includes(attendance)) throw new Error('invalid');
    if (p.consent !== 'yes') throw new Error('invalid');
    if (!['자차', '버스'].includes(transport)) throw new Error('invalid');
    if (transport === '자차' ? !/^\d{2}:\d{2}$/.test(arrival) : arrival) throw new Error('invalid');
    if (!['취침', '취침 안 함'].includes(sleep)) throw new Error('invalid');
    if (newSize ? !NEW_SIZES.includes(newSize) : !OLD_SIZES.includes(oldSize)) throw new Error('invalid');
    if (!days.length || days.some(day => !ALLOWED_DAYS.includes(day))) throw new Error('invalid');
    if (new Set(days).size !== days.length) throw new Error('invalid');
    if (attendance === '전' && days.length !== ALLOWED_DAYS.length) throw new Error('invalid');
    if (attendance === '부분' && days.length !== 1) throw new Error('invalid');
    if (attendance === '부분' && days[0] === '2027-01-23' && transport === '버스') throw new Error('invalid');

    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = spreadsheet && spreadsheet.getSheetByName(SHEET_NAME);
    if (!sheet) throw new Error('missing-sheet');
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      // 열 순서가 아니라 1행의 열 제목을 보고 저장합니다. 중간에 열을 추가해도 값이 밀리지 않아요.
      const newSizeCol = ensureNewSizeColumn(sheet);
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0].map(h => String(h).trim());
      const values = {
        submittedAt: new Date(), youthGroup: youthGroup, cell: cell, name: name,
        phone: phone, rrn: rrn, oldSize: oldSize, newSize: newSize, attendance: attendance,
        days: days.join(', '), arrival: arrival, transport: transport,
        sleep: sleep, prayer: prayer, request: request
      };
      const row = new Array(headers.length).fill('');
      Object.keys(COLUMN_HEADERS).forEach(function (key) {
        const col = key === 'newSize' ? newSizeCol - 1 : headers.findIndex(h => COLUMN_HEADERS[key].includes(h));
        if (col < 0) throw new Error('missing-column:' + key);
        row[col] = values[key];
      });
      const target = sheet.getRange(sheet.getLastRow() + 1, 1, 1, row.length);
      // 접수시간을 제외한 모든 칸을 텍스트로 저장합니다. 전화번호 앞자리 0이 사라지지 않고, 수식 문자(=, + 등)로 시작해도 실행되지 않습니다.
      target.setNumberFormat('@');
      const timeCol = headers.findIndex(h => COLUMN_HEADERS.submittedAt.includes(h)) + 1;
      sheet.getRange(target.getRow(), timeCol).setNumberFormat('yyyy-mm-dd hh:mm:ss');
      target.setValues([row]);
    } finally {
      lock.releaseLock();
    }
    return resultPage('success', requestId);
  } catch (error) {
    console.error('Submission failed: ' + error.message);
    return resultPage('error', requestId);
  }
}

// '새 단체티 사이즈' 열이 없으면 '옷 사이즈' 바로 오른쪽에 만들고, 그 열 번호를 돌려줍니다.
function ensureNewSizeColumn(sheet) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0].map(h => String(h).trim());
  const existing = headers.indexOf(NEW_SIZE_COLUMN);
  if (existing >= 0) return existing + 1;
  const oldCol = headers.findIndex(h => COLUMN_HEADERS.oldSize.includes(h));
  if (oldCol < 0) throw new Error('missing-column:oldSize');
  sheet.insertColumnAfter(oldCol + 1);
  sheet.getRange(1, oldCol + 2).setValue(NEW_SIZE_COLUMN).setFontWeight('bold').setBackground('#FFF4CC');
  return oldCol + 2;
}

function clean(value, maxLength) {
  const text = String(value || '').trim();
  if (text.length > maxLength) throw new Error('too-long');
  return text;
}

function safeText(value) {
  const text = String(value || '');
  return /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
}

function safeRequestId(value) {
  const text = String(value || '');
  return /^[a-f0-9-]{20,64}$/i.test(text) ? text : '';
}

function resultPage(kind, requestId) {
  const success = kind === 'success';
  const ready = kind === 'ready';
  const title = ready ? '연결을 확인했습니다.' : success ? '신청이 접수되었습니다.' : '접수를 확인하지 못했습니다.';
  const message = ready ? '신청 페이지에서 계속 진행해 주세요.' : success ? '신청해 주셔서 감사합니다.' : '운영진에게 문의하거나 잠시 후 다시 시도해 주세요.';
  const payload = JSON.stringify({type: 'mta-apply-result', kind: kind, requestId: requestId});
  const script = requestId ? '<script>window.top.postMessage(' + payload + ',' + JSON.stringify(SITE_ORIGIN) + ');</script>' : '';
  const output = HtmlService.createHtmlOutput(
    '<!doctype html><html lang="ko"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + title + '</title>' +
    '<body style="font-family:system-ui;max-width:480px;margin:80px auto;padding:24px;color:#172a3a">' +
    '<h1>' + title + '</h1><p>' + message + '</p>' + script + '</body></html>'
  );
  return requestId ? output.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL) : output;
}
