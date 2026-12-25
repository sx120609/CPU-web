const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const { Resvg } = require('@resvg/resvg-js')
process.chdir(path.resolve(__dirname, '..'))
require('./pages.cjs')
const standalone = fs.existsSync('source-snapshot/server/src/shared/agenda.ts')
const root = path.resolve(standalone ? 'source-snapshot' : '..')
const publicDir = path.join(root,'web/public')
function bundle(source, name, options = {}) {
  esbuild.buildSync({
    entryPoints: ['scripts/' + source], outfile: 'app/lib/' + name + '.js',
    bundle: true, platform: 'browser', format: 'cjs', target: 'es2018',
    minify: true, legalComments: 'none', ...options
  })
}
bundle('shared.ts', 'shared', { alias: { '@repo':root, '@/utils/documentTitle': path.resolve('scripts/brand.ts'), '@': path.join(root,'web/src') } })
bundle('secure.cjs', 'secure', {
  banner: { js: '/* node-forge, see THIRD_PARTY.txt */ var self = {}, window = self, navigator = {appName:"Netscape"};' },
  define: { 'process.browser': 'true', 'process.versions': 'undefined' }
})
fs.mkdirSync('app/assets', {recursive: true})
fs.copyFileSync(path.join(publicDir,'icon-192-v3.png'), 'app/assets/mark.png')
fs.copyFileSync(path.join(publicDir,'pharmacy-wechat.png'), 'app/assets/pharmacy-wechat.png')
fs.writeFileSync('app/assets/campus.png',new Resvg(fs.readFileSync('scripts/campus.svg'),{font:{loadSystemFonts:false}}).render().asPng())
const tabs = ['house','graduation-cap','calendar-days','layout-grid','user-round']
const tools = ['calendar-check','calendar-plus','calendar-clock','book-open','clipboard-list','chart-column','file-text','map-pin','bell','contact','zap','search','backpack','messages-square','megaphone','book-marked','library','clock','link','list-checks','arrow-left-right','share-2','notebook-pen','flask-conical','building-2','coffee','mail','sun-moon','badge-check','chevron-left','chevron-right','refresh-cw','plus','settings-2','circle-help','shield-check','external-link','calendar-range','book-open-check','file-check-2','panels-top-left','graduation-cap','heart','moon','users','door-open','timer','circle-check','laptop','scroll-text','file-search','school','pen-line','trash-2','bookmark','globe','scan-line']
for (const name of new Set([...tabs,...tools,'qr-code'])) {
  const svg = fs.readFileSync('node_modules/lucide-static/icons/'+name+'.svg','utf8')
  const write = (suffix,color) => {
    const image = new Resvg(svg.replace(/currentColor/g,color), {fitTo:{mode:'width',value:72},font:{loadSystemFonts:false}})
    fs.writeFileSync('app/assets/'+name+suffix+'.png',image.render().asPng())
  }
  write('', '#108878')
  if (tabs.includes(name)) write('-off','#76828c')
}
fs.writeFileSync('THIRD_PARTY.txt', ['node-forge','lucide-static'].map(name=> name+'\n'+fs.readFileSync('node_modules/'+name+'/LICENSE','utf8')).join('\n\n'))
const docs = {}
for (const name of ['privacy','terms','community-rules','about']) {
  const source = fs.readFileSync(path.join(publicDir,name+(standalone?'.html.txt':'.html')),'utf8')
  const body = source.match(/<article[^>]*>([\s\S]*?)<\/article>/)?.[1] || source.match(/<main[^>]*>([\s\S]*?)<\/main>/)?.[1]
  if (!body) throw Error('没有找到协议正文 '+name)
  docs[name] = body.replace(/<\/(?:h\d|li|div|p|tr)>|<br\s*\/?>/gi,'\n')
    .replace(/<\/(?:td|th)>/gi,'  ').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ')
    .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').split('\n').map(s=>s.trim()).filter(Boolean)
}
fs.writeFileSync('app/lib/legal.js','module.exports = '+JSON.stringify(docs)+'\n')
