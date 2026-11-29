import {lstat,readFile,readdir,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {sha256} from './production-binding.mjs';

export async function readPublicAssets(directory){
  const root=await realpath(directory);
  const entries=[];
  async function walk(folder,prefix=''){
    for(const name of await readdir(folder)){
      if(name.includes('\\'))throw Error('운영 자산 경로를 확인해 주세요.');
      const path=join(folder,name);
      const relativeName=prefix+name;
      const info=await lstat(path);
      if(info.isDirectory()){
        await walk(path,relativeName+'/');
      }else{
        if(!info.isFile())throw Error('운영 자산은 일반 파일이어야 합니다.');
        entries.push([relativeName,sha256(await readFile(path))]);
      }
    }
  }
  await walk(root);
  entries.sort(([a],[b])=>a<b?-1:a>b?1:0);
  const files=new Map(entries);
  if(!files.has('index.html'))throw Error('운영 자산에 index.html이 필요합니다.');
  return {files,digest:sha256(JSON.stringify(entries))};
}
