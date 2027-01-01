/* Packages Ironhold as one file per system. Run on Linux:
 *   node launcher/build.mjs <win|linux> <driver> <node binary> <three.min.js> <output>
 * Needs postject (npm), and osslsigncode for Windows. The Node binary must be the same version as the Node
 * running this script. See README.md.
 */
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {execFileSync} from 'node:child_process';import {gzipSync} from 'node:zlib';
import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url)),{sourceFiles,fingerprint,sha256,THREE}=createRequire(import.meta.url)('./files.cjs');
const [target,driver,node,three,out]=process.argv.slice(2);
if(!out||!['win','linux'].includes(target))throw Error('usage: build.mjs <win|linux> <driver> <node binary> <three.min.js> <output>');
const magic=fs.readFileSync(driver).subarray(0,2).toString('latin1');
if(magic!==(target==='win'?'MZ':'\x7fE'))throw Error('driver is for another system');
if(sha256(fs.readFileSync(three))!==THREE.sha256)throw Error('three.min.js is not the r128 build the game uses');
const work=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-build-'));
const entries=sourceFiles(path.resolve(here,'..')),driverPath=`driver/ironhold-moq-driver${target==='win'?'.exe':''}`;
const build=fingerprint(entries.map(e=>({path:e.path,data:fs.readFileSync(e.from)})));
const assets={...Object.fromEntries(entries.map(e=>[e.path,e.from])),[THREE.path]:path.resolve(three),[driverPath]:path.resolve(driver)};
const manifest=path.join(work,'manifest.json');
// Packed where that helps: postject gives up on a Linux app with about 300 MB added to it.
const files=Object.entries(assets).map(([file,from],i)=>{
  const data=fs.readFileSync(from),small=gzipSync(data,{level:9}),packed=small.length<data.length*.95;
  if(packed){assets[file]=path.join(work,`${i}.gz`);fs.writeFileSync(assets[file],small);}
  return {path:file,sha256:sha256(data),packed};
});
fs.writeFileSync(manifest,JSON.stringify({build,driver:driverPath,files}));
fs.writeFileSync(path.join(work,'sea.json'),JSON.stringify({main:path.join(here,'main.cjs'),output:path.join(work,'app.blob'),
  disableExperimentalSEAWarning:true,useCodeCache:false,useSnapshot:false,assets:{...assets,'manifest.json':manifest}}));
execFileSync(process.execPath,['--experimental-sea-config',path.join(work,'sea.json')],{stdio:'inherit'});
// Node's own signature can't cover the added files, and a broken one looks worse than none.
if(target==='win'){fs.rmSync(out,{force:true});execFileSync('osslsigncode',['remove-signature','-in',node,'-out',out],{stdio:'inherit'});}
else fs.copyFileSync(node,out);
fs.chmodSync(out,0o755);
execFileSync('npx',['--no-install','postject',path.resolve(out),'NODE_SEA_BLOB',path.join(work,'app.blob'),
  '--sentinel-fuse','NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'],{stdio:'inherit',cwd:process.env.POSTJECT_DIR||here});
fs.rmSync(work,{recursive:true});
console.log(`${out}  version ${build}  ${(fs.statSync(out).size/1e6).toFixed(0)} MB  sha256 ${sha256(fs.readFileSync(out))}`);
