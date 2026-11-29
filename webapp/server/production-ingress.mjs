import {lstatSync,readFileSync} from 'node:fs';
import {isIP} from 'node:net';
import {isAbsolute,join} from 'node:path';
import {assertPlainFile,privateRuntimePath} from './maintenance-lock.mjs';

export function publicDnsHostname(value){
 return typeof value==='string'&&value.length<=253&&!isIP(value)&&value.includes('.')&&
  value.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

export const isOriginToken=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);

export function readDirectOriginToken(env=process.env){
 const error=()=>Error('검토한 비공개 origin-token 자격 증명을 확인해 주세요.');
 try{
  const path=env.READX_ORIGIN_TOKEN_FILE||(env.CREDENTIALS_DIRECTORY&&join(env.CREDENTIALS_DIRECTORY,'origin-token'));
  if(!path||!isAbsolute(path))throw error();
  const file=privateRuntimePath(path);
  assertPlainFile(file);
  if(lstatSync(file).size>96)throw error();
  const value=readFileSync(file,'utf8').trim();
  if(!isOriginToken(value))throw error();
  return value;
 }catch{throw error();}
}

export const privateDirectRoutes=path=>path.startsWith('/health')||path.startsWith('/api/exam-demo')||
 path==='/api/exam/setup'||path.startsWith('/api/exam/commission');
