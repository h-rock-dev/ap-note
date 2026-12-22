import {open} from 'node:fs/promises'
import {extname} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {instanceMiddleware} from './instance.mjs'
import {tutorMiddleware} from './tutor.mjs'
import {publicRoot,dataRoot} from './paths.mjs'

const types={
  '.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript',
  '.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.pdf':'application/pdf',
  '.wasm':'application/wasm','.woff2':'font/woff2','.ttf':'font/ttf',
}

// Never mount the entire writable data directory as a web root.
function asset(url,assets,data){
  const path=url.split('?')[0]
  if(path==='/')return new URL('index.html',assets)
  if(!/^\/[a-zA-Z0-9_.\/-]+$/.test(path)||path.includes('..')||path.includes('//'))return
  if(/^\/(?:ipa\/(?:update-status\.json|[\w/-]+\.pdf)|(?:morning|written)-extra\.json)$/.test(path))
    return new URL(path.slice(1),data)
  if(/^\/(?:(?:assets|pdfjs)\/.+|ap\.svg|(?:morning|written|explanations)\.json|index\.html)$/.test(path))
    return new URL(path.slice(1),assets)
}

async function serve(req,res,assets,data){
  let file
  try{
    const url=asset(req.url,assets,data)
    if(!url||!['GET','HEAD'].includes(req.method))return res.writeHead(404).end()
    file=await open(url)
    const info=await file.stat()
    if(!info.isFile())return res.writeHead(404).end()
    res.writeHead(200,{
      ...(url.pathname.endsWith('/index.html')?{'Content-Security-Policy':
        "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; "+
        "frame-src https://pasuteku.com; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "+
        "worker-src 'self' blob:; img-src 'self' data: blob:; connect-src 'self' data: blob:; font-src 'self' data: blob:"}:{}),
      'Content-Type':types[extname(url.pathname)]??'application/octet-stream',
      'Content-Length':info.size,
      'Cache-Control':'no-cache',
      'X-Content-Type-Options':'nosniff',
      'Cross-Origin-Resource-Policy':'same-origin',
    })
    if(req.method==='HEAD')return res.end()
    await pipeline(file.createReadStream(),res)
  }catch(error){
    if(error.code==='ENOENT'&&/^\/(?:morning|written)-extra\.json(?:\?|$)/.test(req.url))
      return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end('[]')
    if(res.headersSent)res.destroy()
    else res.writeHead(error.code==='ENOENT'?404:500).end()
  }finally{await file?.close()}
}

export function installedSite(root,assets=publicRoot,data=dataRoot){
  const instance=instanceMiddleware(root)
  const tutor=tutorMiddleware()
  return (req,res)=>{
    if(req.headers.host!=='127.0.0.1:'+req.socket.localPort)return res.writeHead(403).end()
    instance(req,res,()=>tutor(req,res,()=>serve(req,res,assets,data)))
  }
}
