import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readPublicAssets} from '../server/public-assets.mjs';
import {verifyProductionExamBundle} from './verify-built-exam.mjs';
import {verifyPrivateArtifacts} from './verify-private-artifacts.mjs';

try{
  const dist=process.argv[2]?resolve(process.argv[2]):fileURLToPath(new URL('../dist',import.meta.url));
  await verifyProductionExamBundle(resolve(dist,'index.html'));
  verifyPrivateArtifacts(dist);
  const {files,digest}=await readPublicAssets(dist);
  console.log(JSON.stringify({bundleSha256:files.get('index.html'),assetsSha256:digest,files:files.size},null,2));
}catch(error){
  console.error(error.message);
  process.exitCode=1;
}
