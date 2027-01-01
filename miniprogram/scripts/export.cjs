// Package only client code and the exact shared source files required to rebuild it.
// Run "npm run check" first. No Git checkout or credentials are copied.
const fs=require('node:fs')
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const here=path.resolve(__dirname,'..')
const target=process.argv[2] && path.resolve(process.argv[2])
if(!target || fs.existsSync(target) || target.startsWith(here+path.sep))throw Error('Choose a new destination outside the source project')
const snapshot=path.join(here,'source-snapshot')
const frozen=fs.existsSync(path.join(snapshot,'server/src/shared/agenda.ts'))
const root=frozen?snapshot:path.dirname(here)
const items=[]
function add(file,from=here,to=file){
  const src=path.join(from,file)
  if(!fs.lstatSync(src).isFile() || !path.resolve(target,to).startsWith(target+path.sep))throw Error('Unexpected path '+file)
  items.push([src,path.join(target,to)])
}
function copyFiles(dir,allowed){
  for(const f of fs.readdirSync(path.join(here,dir),{withFileTypes:true})){
    if(f.name.startsWith('.')||f.name==='node_modules')continue
    const file=path.join(dir,f.name)
    if(f.isDirectory())copyFiles(file,allowed)
    else if(allowed.test(f.name))add(file)
    else throw Error('Check unexpected package file '+file)
  }
}
for(const file of ['package.json','package-lock.json','project.config.json','THIRD_PARTY.txt','README.md'])add(file)
copyFiles('app',/^[a-z0-9-]+\.(js|wxss|wxml|json|png)$/)
copyFiles('scripts',/^[a-z0-9-]+\.(ts|cjs|svg)$/)
copyFiles('tests',/^[a-z0-9.-]+\.cjs$/)
for(const file of ['deploy/test-proxy.cjs','deploy/miniapp.locations.conf','deploy/sso-update.py'])add(file)
const shared=[
  'server/src/shared/pharmacyWechat.ts','web/public/pharmacy-wechat.png',
  ...['scheduleWeeks','scheduleCustomTime','scheduleOccurrences','scheduleEdits','buildingBells','schedulePriority','jwxtGradeStats','agenda'].map(n=>'server/src/shared/'+n+'.ts'),
  ...['calendar','types','slots','sharedSchedules'].map(n=>'web/src/views/schedule/'+n+'.ts'),
  'web/src/utils/scheduleWeeks.ts','web/public/icon-192-v3.png'
]
for(const f of shared)add(f,root,'source-snapshot/'+f)
for(const n of ['privacy','terms','community-rules','about']){
  const f='web/public/'+n+'.html'
  add(f+(frozen?'.txt':''),root,'source-snapshot/'+f+'.txt')
}
const commit=frozen?fs.readFileSync(path.join(snapshot,'COMMIT.txt'),'utf8').trim():execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',cwd:root}).trim()
if(!/^[a-f0-9]{40}$/.test(commit))throw Error('Invalid shared source revision')
fs.mkdirSync(target,{recursive:false})
for(const [src,dest] of items){
  fs.mkdirSync(path.dirname(dest),{recursive:true})
  fs.copyFileSync(src,dest,fs.constants.COPYFILE_EXCL)
}
fs.writeFileSync(path.join(target,'source-snapshot','COMMIT.txt'),commit+'\n')
fs.writeFileSync(path.join(target,'.gitignore'),'node_modules/\nproject.private.config.json\n*.key\n*.pem\n*.p12\n.DS_Store\n')
console.log('Exported',items.length+2,'files. Shared CPU-web revision',commit)
