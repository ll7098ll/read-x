import {createHmac,randomBytes} from 'node:crypto';
import {isIP} from 'node:net';

const paths=new Set(['/login','/activate','/recover']);
const windowMs=15*60*1000;
const accountLimit=8;
const networkLimit=48;

export const credentialThrottleTables=['credential_throttle_key','credential_failures'];
export const isCredentialRequest=(method,path)=>method==='POST'&&paths.has(path);

function bucketDigest(db){
  const secret=db.prepare('SELECT secret FROM credential_throttle_key WHERE id=1').get()?.secret;
  if(!/^[a-f0-9]{64}$/.test(secret??''))throw Error('인증 시도 제한 저장소를 확인해 주세요.');
  const key=Buffer.from(secret,'hex');
  return (...values)=>createHmac('sha256',key).update(JSON.stringify(values)).digest('hex');
}

export function eraseCredentialFailures(db,subjectId){
  const exists=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='credential_failures'").get();
  if(!exists)return;
  const subjectBucket=bucketDigest(db)('subject',subjectId);
  db.prepare('DELETE FROM credential_failures WHERE subject_bucket=?').run(subjectBucket);
  if(db.prepare('SELECT 1 FROM credential_failures WHERE subject_bucket=? LIMIT 1').get(subjectBucket)){
    throw Error('계정의 단기 인증 실패 기록을 제거하지 못했습니다.');
  }
}

function networkAddress(address){
  if(isIP(address??'')!==6)return address??'unavailable';
  const canonical=new URL('http://['+address.split('%')[0]+']').hostname.slice(1,-1);
  const [head,tail]=canonical.split('::');
  const left=head?head.split(':'):[];
  const right=tail?tail.split(':'):[];
  const segments=tail===undefined?left:[...left,...Array(8-left.length-right.length).fill('0'),...right];
  const words=segments.map(segment=>Number.parseInt(segment,16));
  if(words.slice(0,5).every(word=>word===0)&&words[5]===0xffff){
    return [words[6]>>8,words[6]&255,words[7]>>8,words[7]&255].join('.');
  }
  return words.slice(0,4).join(':')+'/64';
}

export function createCredentialThrottle(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS credential_throttle_key (
      id INTEGER PRIMARY KEY CHECK(id=1), secret TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS credential_failures (
      id INTEGER PRIMARY KEY, account_bucket TEXT, network_bucket TEXT NOT NULL,
      subject_bucket TEXT, expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS credential_failure_expiry ON credential_failures(expires_at);
    CREATE INDEX IF NOT EXISTS credential_failure_account ON credential_failures(account_bucket,expires_at);
    CREATE INDEX IF NOT EXISTS credential_failure_network ON credential_failures(network_bucket,expires_at);
    CREATE INDEX IF NOT EXISTS credential_failure_subject ON credential_failures(subject_bucket) WHERE subject_bucket IS NOT NULL;
  `);
  db.prepare('INSERT OR IGNORE INTO credential_throttle_key VALUES (1,?)').run(randomBytes(32).toString('hex'));
  const digest=bucketDigest(db);
  const prune=db.prepare('DELETE FROM credential_failures WHERE expires_at<=?');
  const attempts=db.prepare('SELECT expires_at FROM credential_failures WHERE account_bucket=? AND expires_at>? ORDER BY expires_at LIMIT ?');
  const network=db.prepare('SELECT expires_at FROM credential_failures WHERE network_bucket=? AND expires_at>? ORDER BY expires_at LIMIT ?');
  const failure=db.prepare('INSERT INTO credential_failures(account_bucket,network_bucket,subject_bucket,expires_at) VALUES (?,?,?,?)');
  const clear=db.prepare('UPDATE credential_failures SET account_bucket=NULL WHERE account_bucket=?');
  return {
    expire(at){prune.run(at);},
    begin({method,path,address,username,subjectId,at}){
      if(!isCredentialRequest(method,path))return;
      const normalized=typeof username==='string'?username.trim().toLowerCase():'';
      const identity=/^[a-z0-9._-]{3,40}$/.test(normalized)?normalized:'';
      const source=networkAddress(address);
      const accountBucket=digest('account',path,source,identity);
      const networkBucket=digest('network',source);
      prune.run(at);
      const accountRows=attempts.all(accountBucket,at,accountLimit);
      const networkRows=network.all(networkBucket,at,networkLimit);
      const until=Math.max(
        accountRows.length===accountLimit?accountRows[0].expires_at:at,
        networkRows.length===networkLimit?networkRows[0].expires_at:at
      );
      return {
        retryAfter:Math.ceil((until-at)/1000),
        reject(){failure.run(accountBucket,networkBucket,subjectId?digest('subject',subjectId):null,at+windowMs);},
        accept(){clear.run(accountBucket);}
      };
    }
  };
}
