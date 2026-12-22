import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises'
import {join,sep} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {installedSite} from '../server/site.mjs'
import {userDataDirectory} from '../server/paths.mjs'

test('Installed data lives outside the app and respects each user’s application directory',()=>{
  const home=tmpdir(),base=join(home,'ユーザー 1')
  assert.equal(userDataDirectory('darwin',{},home),join(home,'Library','Application Support','ap-note','data'))
  assert.equal(userDataDirectory('win32',{LOCALAPPDATA:base},home),join(base,'ap-note','data'))
  assert.equal(userDataDirectory('linux',{XDG_DATA_HOME:base},home),join(base,'ap-note','data'))
  assert.equal(userDataDirectory('linux',{XDG_DATA_HOME:'relative'},home),join(home,'.local','share','ap-note','data'))
})

test('Installed site serves the built app and downloaded PDFs without exposing other files',async t=>{
  const root=await mkdtemp(join(tmpdir(),'AP 演習 '))
  const data=join(root,'data'),assets=join(root,'public')
  await mkdir(join(data,'ipa'),{recursive:true})
  await mkdir(join(assets,'assets'),{recursive:true})
  await writeFile(join(assets,'index.html'),'AP')
  await writeFile(join(assets,'assets','pdf.worker.mjs'),'worker')
  await writeFile(join(data,'morning-extra.json'),'[1]')
  await writeFile(join(data,'ipa','example.pdf'),'%PDF-1.7')
  await writeFile(join(data,'passwords.json'),'private')
  await writeFile(join(root,'config.json'),'private')
  const dir=path=>pathToFileURL(path+sep)
  const server=createServer(installedSite(root,dir(assets),dir(data)))
  t.after(async()=>{
    server.close()
    server.closeAllConnections()
    await rm(root,{force:true,recursive:true})
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port
  assert.equal(await (await fetch(url)).text(),'AP')
  const worker=await fetch(url+'/assets/pdf.worker.mjs?v=1')
  assert.equal(worker.headers.get('content-type'),'text/javascript')
  assert.equal(await worker.text(),'worker')
  assert.equal(await (await fetch(url+'/ipa/example.pdf')).text(),'%PDF-1.7')
  assert.deepEqual(await (await fetch(url+'/morning-extra.json')).json(),[1])
  assert.deepEqual(await (await fetch(url+'/written-extra.json')).json(),[])
  for(const path of ['/passwords.json','/assets/%2e%2e%2fconfig.json','//assets/file','/ipa/not-listed.json']){
    assert.equal((await fetch(url+path)).status,404,path)
  }
  assert.equal((await fetch(url+'/api/ap-tutor/models',{method:'POST'})).status,403)
  assert.equal((await fetch(url+'/api/ap-note/instance',{method:'HEAD'})).status,204)
})
