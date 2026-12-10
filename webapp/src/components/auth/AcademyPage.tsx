import React, { useCallback, useEffect, useState } from 'react';
import { useAuth, type UserProfile } from '../../store/useAuth';
import { useAcademy } from '../../store/useAcademy';
import {
  AcademyError, INVITE_DAYS, createAcademy, createClass, createInvite, formatCode, joinWithInvite, leaveAcademy, listClasses,
  listMembers, listMyInvites, readInvite, readMember, removeMember, setInviteActive, type Membership, type WithId,
} from '../../services/academy';
import type { ClassDoc, InviteDoc, MemberDoc } from '../../types/cloud';
import { Busy, Button, Card, Chip, Field, KeyValues, Notice, PageHeader, Select, TableWrap, TextInput } from '../../ui';
import { CloudShell } from '../../next/shell';
import '../../next/account.css';
import '../../next/cloud.css';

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
  return <Card title="초대 코드로 들어가기">
    <p className="ac-quiet">{profile.role === 'parent' ? '선생님께 받은 보호자용 코드를 입력해 주세요.' : '선생님께 받은 코드를 입력해 주세요.'}</p>
    {error && <Notice tone="danger">{error}</Notice>}
    {invite ? <>
      <Notice tone="ok" role="status"><strong>{invite.academyName}</strong>{invite.className ? ` · ${invite.className}` : ''}에 {roleLabels[invite.role]}(으)로 들어갑니다.</Notice>
      <div className="ui-form__actions">
        <Button disabled={busy} onClick={() => void run(async () => { await joinWithInvite(invite, profile); await refresh(); })}>{busy ? '들어가는 중…' : '들어가기'}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => setInvite(null)}>다른 코드 입력</Button>
      </div>
    </> : <form className="ui-form" onSubmit={e => { e.preventDefault(); const typed = text(new FormData(e.currentTarget), 'code'); void run(async () => setInvite(await readInvite(typed, profile))); }}>
      <fieldset className="ac-set" disabled={busy}>
        <Field label="초대 코드"><TextInput className="cl-code" name="code" required maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-XXXX"/></Field>
        <div className="ui-form__actions"><Button type="submit" variant="secondary">{busy ? '확인 중…' : '코드 확인'}</Button></div>
      </fieldset>
    </form>}
  </Card>;
}

function CreateAcademyCard({ profile }: { profile: UserProfile }) {
  const refresh = useAcademy(s => s.refresh);
  const { busy, error, run } = useAction();
  return <Card title="학원 만들기">
    <p className="ac-quiet">학원을 만들면 반을 만들고 학생·보호자를 초대할 수 있습니다.</p>
    {error && <Notice tone="danger">{error}</Notice>}
    <form className="ui-form" onSubmit={e => { e.preventDefault(); const name = text(new FormData(e.currentTarget), 'name'); void run(async () => { await createAcademy(name, profile); await refresh(); }); }}>
      <fieldset className="ac-set" disabled={busy}>
        <Field label="학원 이름"><TextInput name="name" required maxLength={60}/></Field>
        <div className="ui-form__actions"><Button type="submit">{busy ? '만드는 중…' : '학원 만들기'}</Button></div>
      </fieldset>
    </form>
  </Card>;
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
    {error && <Notice tone="danger">{error}</Notice>}
    {issued && <Notice tone="ok" role="status" title={<>새 초대 코드 <code className="cl-code">{formatCode(issued)}</code></>}>{INVITE_DAYS}일 동안 사용할 수 있습니다. 받는 분께 그대로 전해 주세요.</Notice>}
    <Card title="반">
      {!loaded && !error && <Busy label="반과 구성원을 불러오고 있습니다…"/>}
      {loaded && !classes.length && <p className="ac-quiet">아직 반이 없습니다. 반을 만들면 학생 초대 코드를 낼 수 있습니다.</p>}
      {!!classes.length && <TableWrap label="반 목록"><table className="ui-table"><thead><tr><th scope="col">반</th><th scope="col">학년</th><th scope="col">학생</th><th scope="col"><span className="sr-only">초대</span></th></tr></thead><tbody>
        {classes.map(c => <tr key={c.id}><th scope="row">{c.name}</th><td className="num">{c.grade}학년</td>
          <td className="num">{members.filter(m => m.role === 'student' && m.classIds.includes(c.id)).length}명</td>
          <td><div className="cl-rowactions"><Button variant="soft" disabled={busy} onClick={() => void issue({ role: 'student', classInfo: c })}>학생 초대 코드 만들기</Button></div></td></tr>)}
      </tbody></table></TableWrap>}
      <form className="ui-form" onSubmit={e => { e.preventDefault(); const form = e.currentTarget, data = new FormData(form); void change(() => createClass(academyId, text(data, 'name'), Number(data.get('grade')))).then(() => form.reset()); }}>
        <fieldset className="ac-set" disabled={busy}>
          <div className="ui-form__row">
            <Field label="새 반 이름"><TextInput name="name" required maxLength={60}/></Field>
            <Field label="학년"><Select name="grade" required defaultValue="">
              <option value="" disabled>선택</option>{[1, 2, 3, 4, 5, 6].map(g => <option key={g} value={g}>{g}학년</option>)}
            </Select></Field>
          </div>
          <div className="ui-form__actions"><Button type="submit" variant="secondary">반 만들기</Button></div>
        </fieldset>
      </form>
    </Card>
    <Card title="구성원" aside={owner && <Button variant="soft" disabled={busy} onClick={() => void issue({ role: 'teacher' })}>교사 초대 코드 만들기</Button>}>
      <TableWrap label="구성원 목록"><table className="ui-table"><thead><tr><th scope="col">이름</th><th scope="col">역할</th><th scope="col">반 · 자녀</th><th scope="col"><span className="sr-only">관리</span></th></tr></thead><tbody>
        {members.map(m => <tr key={m.id}><th scope="row">{m.name}{m.id === member.uid ? ' (나)' : ''}</th>
          <td>{roleLabels[m.role]}{m.role === 'student' && m.grade ? ` ${m.grade}학년` : ''}</td>
          <td>{m.role === 'parent' ? m.childUids.map(memberName).join(', ') : m.role === 'student' ? className(m.classIds) : '—'}</td>
          <td><div className="cl-rowactions">
            {m.role === 'student' && <Button variant="soft" disabled={busy || !classes.some(c => c.id === m.classIds[0])}
              onClick={() => void issue({ role: 'parent', classInfo: classes.find(c => c.id === m.classIds[0]), childUid: m.id })}>보호자 초대 코드</Button>}
            {(m.role === 'student' || m.role === 'parent' || owner && m.id !== member.uid) && <Button variant="ghost" disabled={busy}
              onClick={() => { if (window.confirm(`${m.name} 님을 학원에서 내보낼까요?`)) void change(() => removeMember(academyId, m.id)); }}>내보내기</Button>}
          </div></td></tr>)}
      </tbody></table></TableWrap>
    </Card>
    <Card title="내가 만든 초대 코드">
      {loaded && !invites.length && <p className="ac-quiet">아직 만든 초대 코드가 없습니다.</p>}
      {!!invites.length && <TableWrap label="내가 만든 초대 코드"><table className="ui-table"><thead><tr><th scope="col">코드</th><th scope="col">대상</th><th scope="col">만료</th><th scope="col">상태</th><th scope="col"><span className="sr-only">관리</span></th></tr></thead><tbody>
        {invites.map(i => { const expired = i.expiresAt.toMillis() <= Date.now(); return <tr key={i.id}>
          <th scope="row"><code className="cl-code">{formatCode(i.id)}</code></th><td>{inviteTarget(i)}</td><td className="num">{day.format(i.expiresAt.toDate())}</td>
          <td><Chip tone={expired ? undefined : i.active ? 'ok' : 'warn'}>{expired ? '기간 지남' : i.active ? '사용 가능' : '중지'}</Chip></td>
          <td><div className="cl-rowactions">{!expired && <Button variant="soft" disabled={busy} onClick={() => void change(() => setInviteActive(i.id, !i.active))}>{i.active ? '중지' : '다시 사용'}</Button>}</div></td>
        </tr>; })}
      </tbody></table></TableWrap>}
    </Card>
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
  return <Card title="내 소속">
    {error && <Notice tone="danger">{error}</Notice>}
    <KeyValues items={[
      { k: '역할', v: roleLabels[member.role] },
      { k: '반', v: classes.map(c => c.name).join(', ') || '—' },
      ...(member.role === 'parent' ? [{ k: '자녀', v: children.join(', ') || '—' }] : []),
    ]}/>
    <div className="ui-form__actions"><Button variant="ghost" disabled={busy} onClick={() => {
      if (window.confirm('학원에서 나갈까요? 다시 들어오려면 새 초대 코드가 필요합니다.')) void run(async () => { await leaveAcademy(academyId); await refresh(); });
    }}>학원 나가기</Button></div>
  </Card>;
}

/** #/academy — a person's academy: create or join one, and for staff, run classes, members and invites. */
export function AcademyPage() {
  const profile = useAuth(s => s.profile);
  const { status, membership, refresh } = useAcademy();
  if (!profile) return null;
  const staff = profile.role === 'teacher' || profile.role === 'director';
  return <CloudShell current="academy">
    <PageHeader title={membership ? membership.academy.name : '내 학원'}
      sub={status === 'ready' && !membership ? (staff ? '아직 소속된 학원이 없습니다. 학원을 만들거나, 받은 교사 초대 코드로 들어가 주세요.' : '아직 소속된 학원이 없습니다. 학원 없이도 혼자 학습할 수 있고, 초대 코드를 받으면 선생님과 기록을 함께 볼 수 있습니다.') : undefined}/>
    {status === 'loading' && <Busy label="학원 정보를 확인하고 있습니다…"/>}
    {status === 'error' && <Notice tone="danger" action={<Button variant="secondary" onClick={() => void refresh()}>다시 시도</Button>}>학원 정보를 불러오지 못했습니다.</Notice>}
    {status === 'ready' && !membership && <>
      {staff && <CreateAcademyCard profile={profile}/>}
      {profile.role !== 'director' && <JoinCard profile={profile}/>}
    </>}
    {status === 'ready' && membership && (membership.member.role === 'teacher' || membership.member.role === 'director'
      ? <StaffAcademy key={membership.academyId} membership={membership}/> : <LearnerAcademy key={membership.academyId} membership={membership}/>)}
  </CloudShell>;
}
