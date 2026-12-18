// 생각 과정 이름 사전(2026-12-18 계획 4.1). 화면·채점·기록이 같은 낱말을 쓰도록 이름을 이 파일 한곳에만 둔다.
// 축이 셋이다. 서로 섞어 부르지 않는다.
//  1) 생각의 걸음: 한 질문을 풀 때 머릿속에서 하는 일(이 파일)
//  2) 도움의 단계: 그 일을 누가 얼마나 해 주는가(이 파일)
//  3) 질문의 계단: 질문이 요구하는 읽기 행동 5종(shared/taxonomy.mjs의 behaviorOrder)
// 공개 편집 정보만 둔다: 글·정답·채점 열쇠는 없다.

export const thinkingProcessVersion = 'thinking-1';
/** 걸음 이름은 채점 "설명 4기준"의 말을 그대로 쓴다. 학생 화면에도 그대로 쓸지는 사용자 확정 전이다(계획 10절 2번). */
export const thinkingProcessStatus = 'draft-2026-12-18';

/** 생각의 네 걸음. 열쇠는 관찰 기록(ProcessObservation.stage)과 같고, 차례는 채점 4기준과 같다. */
export const moveOrder = ['notice', 'connect', 'judge', 'express'];
export const moveLabels = { notice: '단서 찾기', connect: '관계 연결', judge: '조건 확인', express: '자기 설명' };
/** 1·2학년 화면에 곁들이는 쉬운 말. 질문의 계단 쉬운 말(글에서 찾기, 이어 보기 …)과 겹치지 않게 한다. */
export const moveLabelsYoung = { notice: '찾기', connect: '잇기', judge: '따져 보기', express: '내 말로 말하기' };
/** 걸음마다 스스로 묻는 한 가지. */
export const moveQuestions = {
  notice: '어디를 보면 알 수 있나요?',
  connect: '그 말이 답과 어떻게 이어지나요?',
  judge: '질문이 물은 것을 빠짐없이 맞췄나요?',
  express: '글을 바꾸지 않고 내 말로 말할 수 있나요?'
};
export const moveLabel = (move, grade) => (grade && grade <= 2 ? moveLabelsYoung : moveLabels)[move] || '';

/** 본문 표시 도구가 돕는 걸음. 도구는 걸음이 아니라 걸음을 본문에 남기는 수단이다. */
export const moveByMark = { target: 'notice', evidence: 'notice', link: 'connect', condition: 'judge', question: 'judge' };

/** 도움의 네 단계. 앞의 셋은 한 편의 수업 안에 있고, '새 글에서'는 코스의 성취 확인이다. */
export const supportStageOrder = ['model', 'guided', 'independent', 'transfer'];
export const supportStageLabels = { model: '시범 보기', guided: '같이 해보기', independent: '스스로', transfer: '새 글에서' };
/** 한 편의 수업에 보이는 세 칸. */
export const lessonStageLabels = supportStageOrder.slice(0, 3).map(stage => supportStageLabels[stage]);
/** 수업을 마무리하는 칸(쓴 것을 다시 보고 한 줄 남기기). 도움의 단계가 아니라 수업의 끝이다. */
export const lessonCloseLabel = '돌아보기';

/** 교사 검토의 결과를 부르는 말. 수업 검토 화면과 학생·학부모 기록이 같은 말을 쓴다(계획 3.4·7절). */
export const reviewOutcomeLabels = { success: '확인함', needs_support: '한 번 더' };
export const reviewPendingLabel = '설명 검토 전';
export const reviewLabel = review => reviewOutcomeLabels[review?.outcome] || reviewPendingLabel;
/** 걸음별 기록을 보여 주는 칸의 이름. */
export const moveRecordName = '생각의 네 걸음';

/** 질문의 계단을 부르는 이름. '생각의 다섯 계단'이라 부르면 걸음과 헷갈린다. */
export const questionLadderName = '질문의 다섯 계단';
/** 대표 수업의 이름. */
export const thinkingLessonName = '생각 과정 수업';
