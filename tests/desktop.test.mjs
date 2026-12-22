import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {resolve} from 'node:path'
import {startDesktop} from '../scripts/desktop.mjs'

const signal=AbortSignal.timeout(30000)
const prepareFiles=async()=>assert.fail('Must not scan the PDF cache a second time')

test('Launcher serves AP, reopens the same project, and closes only its own server',async t=>{
  let checks=0
  const owned=await startDesktop({signal,port:0,prepareFiles:async()=>{checks++}})
  t.after(owned.close)
  const {port}=owned
  assert.equal(owned.reused,false)
  assert.equal(checks,1)
  const url='http://127.0.0.1:'+port
  const other=await startDesktop({signal,port,prepareFiles})
  assert.equal(other.reused,true)
  await other.close()
  await assert.rejects(startDesktop({signal,port,root:resolve('src'),prepareFiles}),/ポート/)
  assert.match(await (await fetch(url)).text(),/AP 演習ノート/)
  const denied=await fetch(url+'/api/ap-tutor/models',{method:'POST'})
  assert.equal(denied.status,403)
})

test('An unrelated listener on the configured port is left alone',async t=>{
  const other=createServer((req,res)=>res.end('other app'))
  other.listen(0,'127.0.0.1')
  await once(other,'listening')
  t.after(()=>other.close())
  const {port}=other.address()
  await assert.rejects(startDesktop({signal,port,prepareFiles}),/ポート/)
  assert.equal(await (await fetch('http://127.0.0.1:'+port)).text(),'other app')
})

test('Cancelled startup never enters the PDF importer',async()=>{
  await assert.rejects(startDesktop({signal:AbortSignal.abort(),port:0,prepareFiles}),{name:'AbortError'})
})
