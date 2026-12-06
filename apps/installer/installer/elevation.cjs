'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const FLAG='--zennia-elevated-operation';
const DEFAULT_FONT='--default-font';
// The tooltip choice rides at the end of the arguments, after any font arguments.
const TOOLTIPS={'--tooltips-on':true,'--tooltips-off':false};
const psQuote=value=>"'"+value.replace(/'/g,"''")+"'";
// Start-Process joins ArgumentList, so quote each argument for CommandLineToArgvW.
function winQuote(value){return '"'+value.replace(/(\\*)"/g,'$1$1\\"').replace(/(\\+)$/,'$1$1')+'"';}
function elevationScript(executable,args){
 return `$ErrorActionPreference='Stop'; try { $p=Start-Process -FilePath ${psQuote(executable)} -ArgumentList ${psQuote(args.map(winQuote).join(' '))} -Verb RunAs -Wait -PassThru; exit $p.ExitCode } catch { if ($_.Exception.NativeErrorCode -eq 1223 -or $_.Exception.InnerException.NativeErrorCode -eq 1223) { exit 1223 }; [Console]::Error.WriteLine($_.Exception.Message); exit 1 }`;
}
async function elevate(action,installation,profile,{executable=process.execPath,appPath,packaged=false,run=promisify(execFile),customFont,fontPreset,tooltips}={}){
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'zennia-elevation-'));
 const resultFile=path.join(folder,'result.json');
 try{
  const args=[...(packaged?[]:[appPath]),FLAG,action,path.resolve(installation),path.resolve(profile),resultFile];
  if(action==='install'&&customFont!==undefined){
   args.push(customFont===null?DEFAULT_FONT:customFont==='geist'?customFont:path.resolve(customFont));
   if(fontPreset!==undefined)args.push(fontPreset);
  }
  if(action==='install'&&typeof tooltips==='boolean')args.push(tooltips?'--tooltips-on':'--tooltips-off');
  const script=elevationScript(executable,args);
  let failure;
  try{await run(path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true});}
  catch(error){failure=error;}
  if(failure?.code===1223)throw new Error('Administrator permission was declined. Try again and approve the Windows prompt to continue.');
  let result;
  try{result=JSON.parse(await fs.readFile(resultFile,'utf8'));}
  catch{throw new Error('The administrator operation did not complete. '+(failure?.stderr?.trim()||'Try again and approve the Windows prompt.'));}
  if(!result.ok)throw new Error(result.error);
  return result.value;
 }finally{await fs.rm(folder,{recursive:true,force:true});}
}
function perform(engine,action,installation,profile,{customFont,fontPreset,tooltips}){
 if(action==='install'&&(customFont!==undefined||typeof tooltips==='boolean')){
  return engine.install(installation,profile,{
   ...(customFont!==undefined?{customFont,...(fontPreset?{fontPreset}:{})}:{}),
   ...(typeof tooltips==='boolean'?{tooltips}:{}),
  });
 }
 return engine[action](installation,profile);
}
async function apply(action,installation,profile,{engine,platform=process.platform,elevate:request=elevate,...settings}){
 if(!['install','remove'].includes(action))throw new Error('Unknown operation.');
 try{return await perform(engine,action,installation,profile,settings);}
 catch(error){
  if(platform!=='win32'||!['EACCES','EPERM'].includes(error.code))throw error;
  return request(action,installation,profile,settings);
 }
}
async function worker(args,engine){
 const tooltips=TOOLTIPS[args.at(-1)];
 if(tooltips!==undefined){
  if(args[0]!=='install')throw new Error('Invalid administrator operation.');
  args=args.slice(0,-1);
 }
 const [action,installation,profile,resultFile,font,fontPreset]=args;
 const file=typeof font==='string'&&path.isAbsolute(font);
 const validFont=args.length===4||action==='install'&&(args.length===5&&(file||font===DEFAULT_FONT||font==='geist')||args.length===6&&file&&['sf-pro','sf-pro-family'].includes(fontPreset));
 if(!validFont||!['install','remove'].includes(action)||![installation,profile,resultFile].every(p=>typeof p==='string'&&path.isAbsolute(p)))throw new Error('Invalid administrator operation.');
 let result;
 try{result={ok:true,value:await perform(engine,action,installation,profile,{customFont:args.length===4?undefined:font===DEFAULT_FONT?null:font,fontPreset,tooltips})};}
 catch(error){result={ok:false,error:error.message};}
 await fs.writeFile(resultFile,JSON.stringify(result),{flag:'wx',mode:0o600});
 return result.ok?0:1;
}
module.exports={FLAG,apply,elevate,worker,elevationScript,winQuote};
