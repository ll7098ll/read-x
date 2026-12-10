import React, { useCallback, useEffect, useState } from 'react';
import { useAuth, type UserProfile } from '../../store/useAuth';
import { useAcademy } from '../../store/useAcademy';
import {
  AcademyError, INVITE_DAYS, createAcademy, createClass, createInvite, formatCode, joinWithInvite, leaveAcademy, listClasses,
  listMembers, listMyInvites, readInvite, readMember, removeMember, setInviteActive, type Membership, type WithId,
} from '../../services/academy';
import type { ClassDoc, InviteDoc, MemberDoc } from '../../types/cloud';

const roleLabels = { student: '학생', parent: '보호자', teacher: '교사', director: '원장' } as const;
const day = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium' });
const message = (e: unknown) => e instanceof AcademyError ? e.message
  : (e as { code?: string })?.code === 'permission-denied' ? '권한이 없거나 더 이상 사용할 수 없는 요청입니다.'
  : '요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
const text = (data: FormData, key: string) => String(data.get(key) || '').trim();

/** Runs one request with a busy flag and a visible failure message. */
function useAction() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  return { busy, error, run };
}

function JoinCard({ profile }: { profile: UserProfile }) {
  const refresh = useAcademy(s => s.refresh);
  const [invite, setInvite] = useState<WithId<InviteDoc> | null>(null);
  const { busy, error, run } = useAction();
  return <section className="ex-card">
    <h2>초대 코드로 들어가기</h2>
    <p className="ex-muted">{profile.role === 'parent' ? '선생님께 받은 보호자용 코드를 입력해 주세요.' : '선생님께 받은 코드를 입력해 주세요.'}</p>
    {error && <p role="alert" className="ex-error">{error}</p>}
    {invite ? <>
      <p role="status" className="ex-success"><strong>{invite.academyName}</strong>{invite.className ? ` · ${invite.className}` : ''}에 {roleLabels[invite.role]}(으)로 들어갑니다.</p>
      <div className="ex-actions">
        <button type="button" className="ex-primary" disabled={busy} onClick={() => void run(async () => { await joinWithInvite(invite, profile); await refresh(); })}>{busy ? '들어가는 중…' : '들어가기'}</button>
        <button type="button" disabled={busy} onClick={() => setInvite(null)}>다른 코드 입력</button>
      </div>
    </> : <form onSubmit={e => { e.preventDefault(); const typed = text(new FormData(e.currentTarget), 'code'); void run(async () => setInvite(await readInvite(typed, profile))); }}>
      <fieldset disabled={busy}><div className="ex-fields">
        <label>초대 코드<input name="code" required maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-XXXX"/></label>
      </div><button className="ex-primary" type="submit">{busy ? '확인 중…' : '코드 확인'}</button></fieldset>
    </form>}
  </section>;
}

function CreateAcademyCard({ profile }: { profile: UserProfile }) {
  const refresh = useAcademy(s => s.refresh);
  const { busy, error, run } = useAction();
  return <section className="ex-card">
    <h2>학원 만들기</h2>
    <p className="ex-muted">학원을 만들면 반을 만들고 학생·보호자를 초대할 수 있습니다.</p>
    {error && <p role="alert" className="ex-error">{error}</p>}
    <form onSubmit={e => { e.preventDefault(); const name = text(new FormData(e.currentTarget), 'name'); void run(async () => { await createAcademy(name, profile); await refresh(); }); }}>
      <fieldset disabled={busy}><div className="ex-fields"><label>학원 이름<input name="name" required maxLength={60}/></label></div>
        <button className="ex-primary" type="submit">{busy ? '만드는 중…' : '학원 만들기'}</button></fieldset>
    </form>
  </section>;
}

function StaffAcademy({ membership }: { membership: Membership }) {
  const { academyId, academy, member } = membership;
  const owner = academy.ownerUid === member.uid;
  const [classes, setClasses] = useState<WithId<ClassDoc>[]>([]), [members, setMembers] = useState<WithId<MemberDoc>[]>([]), [invites, setInvites] = useState<WithId<InviteDoc>[]>([]);
  const [loaded, setLoaded] = useState(false), [issued, setIssued] = useState('');
  const { busy, error, run } = useAction();
  const reload = useCallback(async () => {
    const [c, m, i] = await Promise.all([listClasses(academyId), listMembers(academyId), listMyInvites(academyId)]);
    setClasses(c.sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name, 'ko')));
    setMembers(m.sort((a, b) => a.name.localeCompare(b.name, 'ko'))); setInvites(i); setLoaded(true);
  }, [academyId]);
  useEffect(() => { void run(reload); }, [reload]);
  const change = (action: () => Promise<unknown>) => run(async () => { await action(); await reload(); });
  const issue = (target: Parameters<typeof createInvite>[1]) => change(async () => setIssued(await createInvite(membership, target)));
  const className = (ids: string[]) => ids.map(id => classes.find(c => c.id === id)?.name || '삭제된 반').join(', ') || '—';
  const memberName = (uid: string) => members.find(m => m.id === uid)?.name || '학원을 나간 학생';
  const inviteTarget = (invite: InviteDoc) => invite.role === 'parent' ? `${memberName(invite.childUids[0])}의 보호자` : invite.role === 'teacher' ? '교사' : `${invite.className || ''} 학생`;
  return <>
    {error && <p role="alert" className="ex-error">{error}</p>}
    {issued && <p role="status" className="ex-success fa-issued">새 초대 코드 <strong>{formatCode(issued)}</strong> · {INVITE_DAYS}일 동안 사용할 수 있습니다. 받는 분께 그대로 전해 주세요.</p>}
    <section className="ex-card">
      <h2>반</h2>
      {loaded && !classes.length && <p className="ex-muted">아직 반이 없습니다. 반을 만들면 학생 초대 코드를 낼 수 있습니다.</p>}
      {!!classes.length && <table className="fa-table"><thead><tr><th>반</th><th>학년</th><th>학생</th><th></th></tr></thead><tbody>
        {classes.map(c => <tr key={c.id}><td>{c.name}</td><td>{c.grade}학년</td>
          <td>{members.filter(m => m.role === 'student' && m.classIds.includes(c.id)).length}명</td>
          <td><button type="button" disabled={busy} onClick={() => void issue({ role: 'student', classInfo: c })}>학생 초대 코드 만들기</button></td></tr>)}
      </tbody></table>}
      <form className="fa-inline" onSubmit={e => { e.preventDefault(); const form = e.currentTarget, data = new FormData(form); void change(() => createClass(academyId, text(data, 'name'), Number(data.get('grade')))).then(() => form.reset()); }}>
        <fieldset disabled={busy}>
          <label>새 반 이름<input name="name" required maxLength={60}/></label>
          <label>학년<select name="grade" required defaultValue="">
            <option value="" disabled>선택</option>{[1, 2, 3, 4, 5, 6].map(g => <option key={g} value={g}>{g}학년</option>)}
          </select></label>
          <button type="submit">반 만들기</button>
        </fieldset>
      </form>
    </section>
    <section className="ex-card">
      <h2>구성원</h2>
      <table className="fa-table"><thead><tr><th>이름</th><th>역할</th><th>반 · 자녀</th><th></th></tr></thead><tbody>
        {members.map(m => <tr key={m.id}><td>{m.name}{m.id === member.uid ? ' (나)' : ''}</td>
          <td>{roleLabels[m.role]}{m.role === 'student' && m.grade ? ` ${m.grade}학년` : ''}</td>
          <td>{m.role === 'parent' ? m.childUids.map(memberName).join(', ') : m.role === 'student' ? className(m.classIds) : '—'}</td>
          <td><div className="fa-row-actions">
            {m.role === 'student' && <button type="button" disabled={busy || !classes.some(c => c.id === m.classIds[0])}
              onClick={() => void issue({ role: 'parent', classInfo: classes.find(c => c.id === m.classIds[0]), childUid: m.id })}>보호자 초대 코드</button>}
            {(m.role === 'student' || m.role === 'parent' || owner && m.id !== member.uid) && <button type="button" disabled={busy}
              onClick={() => { if (window.confirm(`${m.name} 님을 학원에서 내보낼까요?`)) void change(() => removeMember(academyId, m.id)); }}>내보내기</button>}
          </div></td></tr>)}
      </tbody></table>
      {owner && <div className="ex-actions"><button type="button" disabled={busy} onClick={() => void issue({ role: 'teacher' })}>교사 초대 코드 만들기</button></div>}
    </section>
    <section className="ex-card">
      <h2>내가 만든 초대 코드</h2>
      {loaded && !invites.length && <p className="ex-muted">아직 만든 초대 코드가 없습니다.</p>}
      {!!invites.length && <table className="fa-table"><thead><tr><th>코드</th><th>대상</th><th>만료</th><th>상태</th><th></th></tr></thead><tbody>
        {invites.map(i => { const expired = i.expiresAt.toMillis() <= Date.now(); return <tr key={i.id}>
          <td><code>{formatCode(i.id)}</code></td><td>{inviteTarget(i)}</td><td>{day.format(i.expiresAt.toDate())}</td>
          <td>{expired ? '기간 지남' : i.active ? '사용 가능' : '중지'}</td>
          <td>{!expired && <button type="button" disabled={busy} onClick={() => void change(() => setInviteActive(i.id, !i.active))}>{i.active ? '중지' : '다시 사용'}</button>}</td>
        </tr>; })}
      </tbody></table>}
    </section>
  </>;
}

function LearnerAcademy({ membership }: { membership: Membership }) {
  const { academyId, member } = membership;
  const refresh = useAcademy(s => s.refresh);
  const [classes, setClasses] = useState<WithId<ClassDoc>[]>([]), [children, setChildren] = useState<string[]>([]);
  const { busy, error, run } = useAction();
  useEffect(() => { void run(async () => {
    setClasses((await listClasses(academyId)).filter(c => member.classIds.includes(c.id)));
    // A child who has left the academy can no longer be read; they are simply not listed.
    const found = await Promise.all(member.childUids.map(uid => readMember(academyId, uid).catch(() => undefined)));
    setChildren(found.flatMap(child => child ? [child.name] : []));
  }); }, [academyId]);
  return <section className="ex-card">
    <h2>내 소속</h2>
    {error && <p role="alert" className="ex-error">{error}</p>}
    <dl className="fa-facts">
      <dt>역할</dt><dd>{roleLabels[member.role]}</dd>
      <dt>반</dt><dd>{classes.map(c => c.name).join(', ') || '—'}</dd>
      {member.role === 'parent' && <><dt>자녀</dt><dd>{children.join(', ') || '—'}</dd></>}
    </dl>
    <div className="ex-actions"><button type="button" disabled={busy} onClick={() => {
      if (window.confirm('학원에서 나갈까요? 다시 들어오려면 새 초대 코드가 필요합니다.')) void run(async () => { await leaveAcademy(academyId); await refresh(); });
    }}>학원 나가기</button></div>
  </section>;
}

/** #/academy — a person's academy: create or join one, and for staff, run classes, members and invites. */
export function AcademyPage() {
  const profile = useAuth(s => s.profile);
  const { status, membership, refresh } = useAcademy();
  if (!profile) return null;
  const staff = profile.role === 'teacher' || profile.role === 'director';
  return <div className="rx-app" data-brand="read-x-v3"><main id="main-content" className="rx-workspace ex-app fa-academy">
    <a className="ex-back" href="#/">학습 화면으로 돌아가기</a>
    <h1>{membership ? membership.academy.name : '내 학원'}</h1>
    {status === 'loading' && <p role="status">학원 정보를 확인하고 있습니다…</p>}
    {status === 'error' && <section className="ex-card"><p role="alert" className="ex-error">학원 정보를 불러오지 못했습니다.</p>
      <div className="ex-actions"><button type="button" className="ex-primary" onClick={() => void refresh()}>다시 시도</button></div></section>}
    {status === 'ready' && !membership && <>
      <p>{staff ? '아직 소속된 학원이 없습니다. 학원을 만들거나, 받은 교사 초대 코드로 들어가 주세요.' : '아직 소속된 학원이 없습니다. 학원 없이도 혼자 학습할 수 있고, 초대 코드를 받으면 선생님과 기록을 함께 볼 수 있습니다.'}</p>
      {staff && <CreateAcademyCard profile={profile}/>}
      {profile.role !== 'director' && <JoinCard profile={profile}/>}
    </>}
    {status === 'ready' && membership && (membership.member.role === 'teacher' || membership.member.role === 'director'
      ? <StaffAcademy key={membership.academyId} membership={membership}/> : <LearnerAcademy key={membership.academyId} membership={membership}/>)}
  </main></div>;
}
