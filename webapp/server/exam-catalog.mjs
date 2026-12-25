import {createHash} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {assertPlainFile,privateRuntimePath} from './maintenance-lock.mjs';
import {MAX_EXAM_ARTWORK_BYTES,pngSize} from './exam-illustration.mjs';

const id = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(value) &&
  !Object.hasOwn(Object.prototype, value);
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const list = (value, min, max) => Array.isArray(value) && value.length >= min && value.length <= max;
const distinct = values => new Set(values).size === values.length;
const readingBody = value => value.normalize('NFC').trim().replace(/\s+/g, ' ');
const keys = (value, allowed) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).every(key => allowed.includes(key));
const requireShape = (ok, area) => {
  if (!ok) throw Error(`시험지 형식을 확인해 주세요. (${area})`);
};
const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
const isDigest = value => typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
export const examReviewChecks = ['content','rights','pilot'];
export const examCatalogLimit = 8 * 1024 * 1024;

export const formDigest = form => createHash('sha256').update(JSON.stringify(stable(form))).digest('hex');

export function hasIndependentExamSources(forms) {
  const families = new Set(), bodies = new Set();
  for (const form of forms) {
    const sources = [
      ...form.passages.map(passage => ({familyId:passage.familyId,text:passage.paragraphs.map(p=>p.text).join(' ')})),
      ...form.transfers
    ];
    for (const source of sources) {
      const body = readingBody(source.text);
      if (families.has(source.familyId) || bodies.has(body)) return false;
      families.add(source.familyId);
      bodies.add(body);
    }
  }
  return true;
}

function validateChoices(item) {
  return list(item.options, 2, 5) && item.options.every(option => text(option, 1000)) &&
    distinct(item.options.map(option => option.trim())) && Number.isInteger(item.answer) &&
    item.answer >= 0 && item.answer < item.options.length;
}

function validateTable(t) {
  return keys(t, ['id','caption','columns','rows']) && id(t.id) && text(t.caption, 160) &&
    list(t.columns, 1, 10) && t.columns.every(column => text(column, 100)) &&
    list(t.rows, 1, 30) && t.rows.every(row => list(row, t.columns.length, t.columns.length) &&
      row.every(cell => text(cell, 200)));
}

export function validateExamForm(form) {
  requireShape(keys(form, ['id','version','grade','title','durationSec','editorialNotice','passages','transfers']) &&
    id(form.id) && form.id !== 'g5-01' && Number.isSafeInteger(form.version) && form.version > 0 &&
    Number.isInteger(form.grade) && form.grade >= 1 && form.grade <= 6 && text(form.title, 100) &&
    Number.isInteger(form.durationSec) && form.durationSec >= 60 && form.durationSec <= 7200 &&
    text(form.editorialNotice, 500) && list(form.passages, 1, 24) && list(form.transfers, 1, 60), '시험 정보');

  const itemIds = [], passageIds = [], goals = new Set();
  let artworkBytes = 0;
  for (const passage of form.passages) {
    requireShape(keys(passage, ['id','familyId','title','domain','goal','paragraphs','table','illustration','questions']) &&
      id(passage.id) && id(passage.familyId) && text(passage.title, 120) && text(passage.domain, 40) &&
      text(passage.goal, 120) && list(passage.paragraphs, 1, 30) && list(passage.questions, 1, 60), '지문');
    passageIds.push(passage.id);
    goals.add(passage.goal);
    const evidenceIds = passage.paragraphs.map(paragraph => {
      requireShape(keys(paragraph, ['id','text','label']) && id(paragraph.id) && text(paragraph.text, 3000) &&
        (paragraph.label === undefined || text(paragraph.label, 120)), '문단과 자료 제목');
      return paragraph.id;
    });
    if (passage.table !== undefined) {
      requireShape(validateTable(passage.table), '표');
      evidenceIds.push(passage.table.id);
    }
    if (passage.illustration !== undefined) {
      const figure = passage.illustration;
      requireShape(keys(figure, ['id','caption','description','png']) && id(figure.id) &&
        text(figure.caption, 160) && text(figure.description, 1200), '그림과 대체 설명');
      const bytes = pngSize(figure.png);
      artworkBytes += bytes;
      requireShape(bytes > 0 && artworkBytes <= MAX_EXAM_ARTWORK_BYTES, '그림 PNG 형식 또는 용량');
      evidenceIds.push(figure.id);
    }
    requireShape(distinct(evidenceIds), '본문 근거 식별자');
    for (const question of passage.questions) {
      requireShape(keys(question, ['id','number','prompt','skill','options','answer','evidence','reasons','explanation','scenario']) &&
        id(question.id) && question.number === itemIds.length + 1 && text(question.prompt, 1200) &&
        text(question.skill, 100) && validateChoices(question) &&
        list(question.evidence, 1, evidenceIds.length) && distinct(question.evidence) &&
        question.evidence.every(evidence => evidenceIds.includes(evidence)) &&
        list(question.reasons, question.options.length, question.options.length) && question.reasons.every(reason => text(reason, 1200)) &&
        text(question.explanation, 1800) && (question.scenario === undefined || text(question.scenario, 3000)), '문항과 해설');
      itemIds.push(question.id);
    }
  }
  requireShape(itemIds.length <= 60 && distinct(itemIds) && distinct(passageIds), '시험지 식별자');

  const transferIds = [], transferGoals = [];
  for (const transfer of form.transfers) {
    requireShape(keys(transfer, ['id','familyId','goal','title','text','prompt','options','answer','evidence','explanation','table']) &&
      id(transfer.id) && id(transfer.familyId) && goals.has(transfer.goal) && text(transfer.title, 120) &&
      text(transfer.text, 6000) && text(transfer.prompt, 1200) && validateChoices(transfer) &&
      text(transfer.evidence, 1000) && transfer.text.includes(transfer.evidence) && text(transfer.explanation, 1800) &&
      (transfer.table === undefined || validateTable(transfer.table)), '새 글 확인');
    transferIds.push(transfer.id);
    transferGoals.push(transfer.goal);
  }
  requireShape(hasIndependentExamSources([form]) && distinct(transferIds) && distinct(transferGoals) &&
    transferGoals.length === goals.size, '목표별 새 글 확인');
  return form;
}

function decisionReviewed(record, now) {
  return keys(record,['reference','reviewer','reviewedAt','sha256']) &&
    text(record.reference,120) && text(record.reviewer,100) && text(record.reviewedAt,40) &&
    Number.isFinite(Date.parse(record.reviewedAt)) && Date.parse(record.reviewedAt)<=now && isDigest(record.sha256);
}

export function validateExamCatalog(catalog, now = Date.now()){
  requireShape(keys(catalog, ['kind','version','entries']) && catalog.kind === 'readx-exam-catalog' &&
    [1,2].includes(catalog.version) && list(catalog.entries, 0, 60), '목록');
  const forms = catalog.entries.map(entry => {
    requireShape(keys(entry, ['form','approval']), '검토 항목');
    const form = validateExamForm(entry.form);
    const digest = formDigest(form);
    const {checks,...approval}=entry.approval??{};
    requireShape(decisionReviewed(approval,now)&&approval.sha256===digest, '검토한 내용의 해시');
    if(catalog.version===2){
      requireShape(keys(checks,examReviewChecks)&&examReviewChecks.every(type=>decisionReviewed(checks[type],Date.parse(approval.reviewedAt))),
        '내용·사용 권리·학생 파일럿 검토 기록');
    }else requireShape(checks===undefined,'검토 항목 버전');
    return {...form, contentHash:digest};
  });
  requireShape(distinct(forms.map(form => form.id)), '활성 회차 중복');
  requireShape(hasIndependentExamSources(forms), '회차 사이 글 계열 또는 원문 중복');
  return forms;
}

export function readExamCatalogSnapshot(path, now = Date.now(), approvedHashes) {
  if (!path) return undefined;
  try {
    requireShape(isAbsolute(path) && path.toLowerCase().endsWith('.exam-catalog.json'), '비공개 목록의 절대 경로');
    const file = privateRuntimePath(path);
    assertPlainFile(file);
    requireShape(statSync(file).size <= examCatalogLimit, '파일 크기');
    const bytes=readFileSync(file);
    requireShape(bytes.length<=examCatalogLimit,'파일 크기');
    const sha256=createHash('sha256').update(bytes).digest('hex');
    requireShape(approvedHashes===undefined||approvedHashes.has(sha256),'운영 승인 명세의 시험지 목록 해시');
    const catalog=JSON.parse(bytes.toString('utf8'));
    const forms=validateExamCatalog(catalog,now);
    return {sha256,version:catalog.version,forms,reviewedAt:catalog.entries.map(entry=>entry.approval.reviewedAt)};
  } catch (error) {
    const hint = error.message.startsWith('시험지 형식을 확인해 주세요.') ? ' ' + error.message : '';
    throw Error('비공개 시험지 목록을 검증하지 못했습니다.' + hint);
  }
}

export function readExamCatalog(path, now = Date.now()){
  return readExamCatalogSnapshot(path,now)?.forms;
}
