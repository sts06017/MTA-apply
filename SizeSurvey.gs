/**
 * 2027MTA 단체티 사이즈 전원 재조사 - 구글폼 + 신청내역 자동 기입
 * Code.gs와 같은 Apps Script 프로젝트에 "새 파일"로 추가하는 코드예요. Code.gs를 지우거나 덮어쓰지 마세요.
 *
 * 쓰는 법 (컴퓨터에서, 한 번만)
 * 1) [2027MTA 동계 수련회 신청내역] 시트에서 확장 프로그램 > Apps Script 를 열어요.
 * 2) 왼쪽 파일 목록의 + 버튼 > 스크립트 로 새 파일을 만들고 이름을 SizeSurvey 로 정해요.
 * 3) 새 파일에 이 코드 전체를 붙여넣고 저장해요.
 * 4) 위쪽 함수 선택에서 setupSizeSurvey 를 고르고 [실행]을 눌러요. 권한 요청이 뜨면 본인 계정으로 허용해요.
 * 5) 실행 로그와 [단체티 재조사 기록] 탭 맨 위에 폼 응답 링크(전체 공유용)와 편집 링크가 적혀요.
 *
 * 하는 일
 * - [신청내역] 탭의 '옷 사이즈' 열 바로 오른쪽에 '새 단체티 사이즈' 열을 만들어요 (이미 있으면 그대로 써요).
 * - 이름·전화번호·새 사이즈를 받는 구글폼을 만들어요 (사이즈표 이미지 포함).
 * - 폼이 제출되면 이름과 전화번호가 둘 다 맞는 행의 '새 단체티 사이즈' 칸에 적어요.
 *   같은 사람이 다시 내면 마지막 응답으로 바뀌어요.
 * - 맞는 행이 없거나 여러 개면 시트에는 적지 않고 [단체티 재조사 기록] 탭에 남겨요.
 *   전화번호만 맞고 이름이 다르면 그 행의 이름도 같이 적어 두니, 확인 후 직접 고쳐 주세요.
 *
 * setupSizeSurvey 는 한 번만 실행하면 돼요. 다시 실행해도 열이나 폼이 두 번 생기지 않아요.
 */

const MAIN_SHEET = '신청내역';
const LOG_SHEET = '단체티 재조사 기록';
const OLD_SIZE_HEADER = '옷 사이즈';
const NEW_SIZE_HEADER = '새 단체티 사이즈';
const NAME_HEADER = '이름';
const PHONE_HEADER = '연락처';
const CHART_IMAGE_ID = '1KsjGwdtSLv5pBR9zNNuBMJ-JVBuUH_8o'; // 드라이브에 올려 둔 사이즈표 이미지

const SIZE_CHOICES = [
  'XS (85) · 기존 S(85) 크기',
  'S (90) · 기존 M(90) 크기',
  'M (95) · 기존 L(95) 크기',
  'L (100) · 기존 XL(100) 크기',
  'XL (105) · 기존 2XL(105) 크기',
  '2XL (110) · 기존 3XL(110) 크기',
  '3XL (115) · 기존 4XL(115) 크기'
];

function setupSizeSurvey() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  props.setProperty('SHEET_ID', ss.getId());

  // 1) '옷 사이즈' 오른쪽에 새 열 추가 (이미 있으면 그대로 둠)
  const sheet = ss.getSheetByName(MAIN_SHEET);
  if (!sheet) throw new Error("'" + MAIN_SHEET + "' 탭을 찾지 못했어요.");
  if (findCol_(sheet, NEW_SIZE_HEADER) < 0) {
    const oldCol = findCol_(sheet, OLD_SIZE_HEADER);
    if (oldCol < 0) throw new Error("'" + OLD_SIZE_HEADER + "' 열을 찾지 못했어요.");
    sheet.insertColumnAfter(oldCol);
    sheet.getRange(1, oldCol + 1).setValue(NEW_SIZE_HEADER).setFontWeight('bold').setBackground('#FFF4CC');
  }

  // 2) 기록 탭
  let log = ss.getSheetByName(LOG_SHEET);
  if (!log) {
    log = ss.insertSheet(LOG_SHEET);
    log.getRange(4, 1, 1, 7).setValues([['응답 시각', '이름 (입력)', '전화번호 뒤 4자리', '새 사이즈', '결과', '반영 행', '메모']])
      .setFontWeight('bold').setBackground('#E8EEF9');
    log.setFrozenRows(4);
  }

  // 3) 폼 (이미 만들었으면 다시 만들지 않음)
  const existing = props.getProperty('FORM_ID');
  if (existing) {
    const f = FormApp.openById(existing);
    Logger.log('이미 만든 폼이 있어요. 응답 링크: ' + f.getPublishedUrl());
    return;
  }

  const form = FormApp.create('2027 More than Able 단체티 사이즈 재조사');
  form.setDescription(
    '단체티 업체가 바뀌면서 사이즈 표기가 한 치수씩 달라졌어요. 같은 크기를 입으려면 신청서에 적은 사이즈보다 한 치수 작은 표기를 고르면 돼요.\n' +
    '예) 신청서에 L을 적었다면 새 사이즈 M(95)이 같은 크기예요.\n\n' +
    '· 가슴단면은 거의 같고, 새 L 이상은 총길이가 2~5cm 길어져요. 아래 사이즈표를 꼭 확인해 주세요.\n' +
    '· 이름과 전화번호는 신청서에 적은 그대로 써 주세요. 신청 내역과 맞춰 보는 데만 써요.\n' +
    '· 다시 제출하면 마지막 응답으로 바뀌어요.\n' +
    '· 사이즈 교환은 원칙적으로 어려워요.'
  );
  form.setConfirmationMessage('제출됐어요. 감사합니다!');

  form.addTextItem().setTitle('이름').setHelpText('신청서에 적은 이름 그대로').setRequired(true);
  const phoneValidation = FormApp.createTextValidation()
    .setHelpText('010-1234-5678 형식으로 적어 주세요.')
    .requireTextMatchesPattern('^\\s*(\\+?82[- ]?)?0?1[0-9][- ]?[0-9]{3,4}[- ]?[0-9]{4}\\s*$')
    .build();
  form.addTextItem().setTitle('전화번호').setHelpText('신청서에 적은 번호 그대로').setValidation(phoneValidation).setRequired(true);

  try {
    form.addImageItem().setTitle('새 단체티 사이즈표').setImage(DriveApp.getFileById(CHART_IMAGE_ID).getBlob());
  } catch (err) {
    Logger.log('사이즈표 이미지를 넣지 못했어요: ' + err);
  }

  form.addMultipleChoiceItem()
    .setTitle('새 단체티 사이즈')
    .setHelpText('기존에 입던 크기와 같은 걸 원하면 신청서 사이즈 옆에 적힌 새 사이즈를 골라 주세요.')
    .setChoiceValues(SIZE_CHOICES)
    .setRequired(true);

  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'onSizeSurveySubmit') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('onSizeSurveySubmit').forForm(form).onFormSubmit().create();
  props.setProperty('FORM_ID', form.getId());

  let shareUrl = form.getPublishedUrl();
  try { shareUrl = form.shortenFormUrl(shareUrl); } catch (err) {}
  log.getRange(1, 1, 2, 2).setValues([
    ['폼 응답 링크 (전체 공유용)', shareUrl],
    ['폼 편집 링크 (총무팀용)', form.getEditUrl()]
  ]);
  Logger.log('응답 링크: ' + shareUrl);
  Logger.log('편집 링크: ' + form.getEditUrl());
}

function onSizeSurveySubmit(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
    const sheet = ss.getSheetByName(MAIN_SHEET);
    const log = ss.getSheetByName(LOG_SHEET);

    let name = '', phone = '', size = '';
    e.response.getItemResponses().forEach(function (ir) {
      const title = ir.getItem().getTitle();
      const v = String(ir.getResponse() || '').trim();
      if (title === '이름') name = v;
      else if (title === '전화번호') phone = v;
      else if (title === '새 단체티 사이즈') size = v.split(' ')[0];
    });
    const when = Utilities.formatDate(e.response.getTimestamp(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
    const nName = normName_(name), nPhone = normPhone_(phone);
    const last4 = nPhone.slice(-4);

    const nameCol = findCol_(sheet, NAME_HEADER), phoneCol = findCol_(sheet, PHONE_HEADER), newCol = findCol_(sheet, NEW_SIZE_HEADER);
    const lastRow = sheet.getLastRow();
    const names = sheet.getRange(2, nameCol, lastRow - 1, 1).getDisplayValues();
    const phones = sheet.getRange(2, phoneCol, lastRow - 1, 1).getDisplayValues();

    const both = [], phoneOnly = [];
    for (let i = 0; i < names.length; i++) {
      const pm = normPhone_(phones[i][0]) === nPhone && nPhone !== '';
      const nm = normName_(names[i][0]) === nName && nName !== '';
      if (pm && nm) both.push(i + 2);
      else if (pm) phoneOnly.push(i + 2);
    }

    let result, rowNote = '', memo = '';
    if (both.length === 1) {
      const cell = sheet.getRange(both[0], newCol);
      const prev = cell.getDisplayValue();
      cell.setValue(size);
      result = prev ? '반영 (이전 ' + prev + ' → ' + size + ')' : '반영';
      rowNote = both[0];
    } else if (both.length > 1) {
      result = '같은 이름·번호가 여러 행이라 적지 않음';
      rowNote = both.join(', ');
    } else if (phoneOnly.length > 0) {
      result = '번호만 일치, 적지 않음';
      rowNote = phoneOnly.join(', ');
      memo = '시트 이름: ' + phoneOnly.map(function (r) { return names[r - 2][0]; }).join(', ');
    } else {
      result = '일치하는 신청 없음';
    }
    log.appendRow([when, name, last4, size, result, String(rowNote), memo]);
  } finally {
    lock.releaseLock();
  }
}

function findCol_(sheet, header) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  for (let i = 0; i < headers.length; i++) {
    if (String(headers[i]).trim() === header) return i + 1;
  }
  return -1;
}

function normName_(s) {
  return String(s || '').replace(/\s+/g, '');
}

function normPhone_(s) {
  let d = String(s || '').replace(/[^0-9]/g, '');
  if (d.indexOf('82') === 0 && d.length >= 11) d = '0' + d.slice(2);
  if (d.length === 10 && d.indexOf('10') === 0) d = '0' + d;
  return d;
}