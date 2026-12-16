// Public editorial metadata only; no passages, answers or scoring keys.
export const learningGrades=[1,2,3,4,5,6];
export const courseOrder=['words','evidence','connect','interpret','evaluate','integrate'];
export const courseNames={words:'뜻 익히기',evidence:'단서 짚기',connect:'관계 엮기',interpret:'의미 풀기',evaluate:'근거 따지기',integrate:'새롭게 엮기'};
export const gradeProfiles=Object.fromEntries(learningGrades.map(grade=>[grade,{
 grade,commonCount:grade<=2?6:12,branchCount:grade<=2?6:8,explanationCount:2,
 totalCount:grade<=2?14:22,estimatedMinutes:grade<=2?'15~20':'25~35',
 oralAllowed:grade<=2,choiceCount:grade<=2?3:grade<=4?4:5,
 explanationPrompt:grade<=2?'글을 보고 왜 그렇게 생각했는지 짧게 쓰거나 선생님에게 말해 주세요.':'두 가지 이상의 정보와 근거를 연결해 설명해 주세요.',
 editorialFocus:grade===1?'생활 낱말·짧은 문장·행동의 앞뒤':grade===2?'문장 연결·생활 규칙·간단한 조건':grade===3?'문단의 중심·비교·인과':grade===4?'문단 사이 관계·조건·예외':grade===5?'추상어·자료 비교·근거의 범위':'복합 조건·자료의 충돌·판단의 한계'
} ]));
// 진단 g16-placement-6의 길이. 5·6학년은 분기 글마다 2문항을 더해 끝났을 때 여섯 기능이 4문항씩이다.
// gradeProfiles는 성취 확인 묶음의 해시에 들어가므로 그대로 두고, 진단 화면과 서식은 이 값을 쓴다.
export const placementProfiles=Object.fromEntries(learningGrades.map(grade=>[grade,{...gradeProfiles[grade],
 ...(grade>=5?{branchCount:12,totalCount:26,estimatedMinutes:'30~40'}:{})}]));
// g16-placement-4·g16-course-3까지의 자료는 5·6학년도 4지였다. 옛 판본을 다시 만들 때만 쓴다.
export const legacyGradeProfiles=Object.fromEntries(learningGrades.map(grade=>[grade,{...gradeProfiles[grade],choiceCount:grade<=2?3:4}]));
// g16-course-3·g16-course-4가 코스에 이은 수업 글(목표당 글이 1편이던 때의 배치). 옛 계획을 다시 만들 때만 쓴다.
export const legacyCourseLessonIds={
 1:['P22-G1-S1-01','P22-G1-S1-02','passage:G1-EXP-V1-1:001','P22-G1-S2-02','passage:G1-EXP-V1-2:001','passage:G1-EXP-V1-4:001','P22-G1-S2-01','passage:G1-EXP-V1-3:001','passage:G1-EXP-V2-2:001','passage:G1-EXP-V2-1:001','passage:G1-EXP-V3-1:001','passage:G1-EXP-V2-4:001','passage:G1-EXP-W2:001','passage:G1-EXP-V2-3:001','passage:G1-EXP-W4:001','passage:G1-EXP-V3-3:001','passage:G1-EXP-W1:001','passage:G1-EXP-W5:001'],
 2:['P22-G2-S1-02','passage:G2-EXP-V1-2:001','passage:G2-EXP-V1-4:001','P22-G2-S2-01','passage:G2-EXP-V1-1:001','passage:G2-EXP-V1-3:001','P22-G2-S1-01','passage:G2-EXP-V2-2:001','passage:G2-EXP-V2-3:001','passage:G2-EXP-V2-1:001','passage:G2-EXP-V3-2:001','passage:G2-EXP-V3-3:001','P22-G2-S2-02','passage:G2-EXP-V2-4:001','passage:G2-EXP-W4:001','passage:G2-EXP-V3-1:001','passage:G2-EXP-W1:001','passage:G2-EXP-W5:001'],
 3:['P22-G3-S2-01','P22-G3-S2-02','passage:G3-EXP-V1-2:001','P22-G3-S1-02','P22-B02-G3-M-02','passage:G3-EXP-V2-4:001','P22-G3-S1-01','passage:G3-EXP-V2-1:001','passage:G3-EXP-V3-1:001','passage:G3-EXP-V2-2:001','passage:G3-EXP-V3-3:001','P22-B02-G3-S-01','passage:G3-EXP-V2-3:001','passage:G3-EXP-V3-2:001','P22-B02-G3-S-02','passage:G3-EXP-W1:001','passage:G3-EXP-W2:001','passage:G3-EXP-W5:001'],
 4:['passage:G4-EXP-V2-2:001','passage:G4-EXP-V1-1:001','passage:G4-EXP-V1-3:001','P22-G4-S1-02','P22-B02-G4-M-01','passage:G4-EXP-V1-4:001','P22-G4-S1-01','P22-B02-G4-C-01','P22-B02-G4-C-02','P22-G4-S2-02','passage:G4-EXP-V2-1:001','passage:G4-EXP-V2-4:001','P22-G4-S2-01','P22-B02-G4-S-02','passage:G4-EXP-V3-2:001','passage:G4-EXP-W1:001','passage:G4-EXP-W2:001','passage:G4-EXP-W5:001'],
 5:['P22-G5-S1-01','passage:G5-EXP-V1-1:001','passage:G5-EXP-V1-3:001','P22-G5-S1-02','P22-B02-G5-M-01','passage:G5-EXP-V2-1:001','passage:G5-EXP-V1-2:001','P22-B02-G5-C-02','passage:G5-EXP-V2-4:001','passage:G5-EXP-V2-2:001','passage:G5-EXP-V2-3:001','passage:G5-EXP-V3-2:001','P22-G5-S2-01','P22-G5-S2-02','P22-B02-G5-S-02','passage:G5-EXP-W1:001','passage:G5-EXP-W2:001','passage:G5-EXP-W5:001'],
 6:['passage:G6-EXP-V1-1:001','passage:G6-EXP-V1-4:001','passage:G6-EXP-V2-1:001','P22-G6-S1-01','P22-B02-G6-M-01','passage:G6-EXP-V3-3:001','passage:G6-EXP-V1-2:001','P22-B02-G6-S-01','P22-B02-G6-C-01','passage:G6-EXP-V1-3:001','passage:G6-EXP-V2-2:001','P22-B02-G6-C-02','P22-G6-S1-02','passage:G6-EXP-V3-2:001','P22-B02-G6-S-02','P22-G6-S2-01','passage:G6-EXP-W1:001','passage:G6-EXP-W2:001']
};
// g16-course-5(2026-12-16): 코스마다 대응표(shared/taxonomy)의 그 기능 목표 글 3편을 잇는다. 첫 글은 성취 확인에서 가장 많이 재는 목표의 글이다.
export const courseLessonIds={
 1:["passage:G1-EXP-V2-1:001","corpus-v1:A22-G1-V2-1-01","corpus-v1:A22-G1-V2-1-02","P22-G1-S1-01","P22-G1-S1-02","passage:G1-EXP-V1-1:001","P22-G1-S2-01","passage:G1-EXP-V1-3:001","P22-G1-S2-02","passage:G1-EXP-V2-2:001","passage:G1-EXP-V2-4:001","corpus-v1:A22-G1-V2-2-01","passage:G1-EXP-V3-2:001","passage:G1-EXP-V3-1:001","corpus-v1:A22-G1-V3-2-01","passage:G1-EXP-V3-3:001","passage:G1-EXP-W1:001","passage:G1-EXP-W5:001"],
 2:["P22-G2-S1-02","passage:G2-EXP-V2-1:001","passage:G2-EXP-V1-2:001","passage:G2-EXP-V1-1:001","corpus-v1:A22-G2-V1-1-01","corpus-v1:A22-G2-V1-1-02","passage:G2-EXP-V1-3:001","corpus-v1:A22-G2-V1-3-01","corpus-v1:A22-G2-V1-3-02","passage:G2-EXP-V2-2:001","passage:G2-EXP-V2-4:001","corpus-v1:A22-G2-V2-2-01","passage:G2-EXP-V3-2:001","passage:G2-EXP-V3-1:001","corpus-v1:A22-G2-V3-2-01","passage:G2-EXP-V3-3:001","passage:G2-EXP-W1:001","passage:G2-EXP-W5:001"],
 3:["passage:G3-EXP-V2-1:001","corpus-v1:A22-G3-V2-1-01","corpus-v1:A22-G3-V2-1-02","P22-B02-G3-C-01","P22-B02-G3-C-02","passage:G3-EXP-V1-1:001","P22-G3-S2-01","P22-G3-S1-01","P22-G3-S2-02","passage:G3-EXP-V2-2:001","passage:G3-EXP-V2-4:001","corpus-v1:A22-G3-V2-2-01","passage:G3-EXP-V3-2:001","passage:G3-EXP-V3-1:001","corpus-v1:A22-G3-V3-2-01","passage:G3-EXP-W2:001","passage:G3-EXP-W1:001","passage:G3-EXP-W5:001"],
 4:["passage:G4-EXP-V2-1:001","corpus-v1:A22-G4-V2-1-01","corpus-v1:A22-G4-V2-1-02","P22-B02-G4-M-01","P22-B02-G4-M-02","passage:G4-EXP-V1-1:001","P22-B02-G4-S-01","passage:G4-EXP-V1-3:001","P22-B02-G4-S-02","passage:G4-EXP-V2-4:001","P22-G4-S1-01","corpus-v1:A22-G4-V2-4-01","passage:G4-EXP-V3-2:001","passage:G4-EXP-V3-1:001","corpus-v1:A22-G4-V3-2-01","passage:G4-EXP-W2:001","passage:G4-EXP-W5:001","passage:G4-EXP-W1:001"],
 5:["passage:G5-EXP-V2-1:001","corpus-v1:A22-G5-V2-1-01","corpus-v1:A22-G5-V2-1-02","passage:G5-EXP-V1-1:001","corpus-v1:A22-G5-V1-1-01","corpus-v1:A22-G5-V1-1-02","passage:G5-EXP-V1-2:001","P22-B02-G5-S-01","P22-G5-S1-01","passage:G5-EXP-V2-2:001","passage:G5-EXP-V2-4:001","P22-B02-G5-C-01","P22-G5-S2-01","P22-B02-G5-M-01","P22-G5-S2-02","passage:G5-EXP-W1:001","passage:G5-EXP-W5:001","passage:G5-EXP-W2:001"],
 6:["passage:G6-EXP-V2-1:001","corpus-v1:A22-G6-V2-1-01","corpus-v1:A22-G6-V2-1-02","passage:G6-EXP-V1-1:001","corpus-v1:A22-G6-V1-1-01","corpus-v1:A22-G6-V1-1-02","passage:G6-EXP-V1-2:001","P22-B02-G6-S-01","corpus-v1:A22-G6-V1-2-01","passage:G6-EXP-V2-2:001","passage:G6-EXP-V2-4:001","P22-B02-G6-C-02","P22-G6-S1-02","passage:G6-EXP-V3-2:001","P22-G6-S1-01","P22-G6-S2-01","passage:G6-EXP-W1:001","passage:G6-EXP-W2:001"]
};
// 표의 ID는 정규 수업 ID에서 'corpus-v2:'를 뺀 값이다. 2026-12-14에 더한 수업(corpus-v1:A22-…)은 ID를 그대로 적는다.
export const lessonIdOf=id=>id.startsWith('corpus-v1:')?id:'corpus-v2:'+id;
const firstOf=ids=>Object.fromEntries(learningGrades.map(g=>[g,Object.fromEntries(courseOrder.map((c,i)=>[c,lessonIdOf(ids[g][i*3])]))]));
export const firstCourseLessons=firstOf(courseLessonIds);
export const legacyFirstCourseLessons=firstOf(legacyCourseLessonIds);
