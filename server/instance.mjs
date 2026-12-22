import {createHash} from 'node:crypto'
import {realpathSync} from 'node:fs'

// Refuse to open a different checkout (or an unrelated server on the same port).
export function projectId(root) {
  const path=realpathSync.native(root)
  return createHash('sha256').update(process.platform==='win32'?path.toLowerCase():path).digest('hex')
}

export function instanceMiddleware(root) {
  const id=projectId(root)
  return (req,res,next)=>{
    if(req.method!=='HEAD'||req.url!=='/api/ap-note/instance')return next()
    res.writeHead(204,{'X-AP-Note-Project':id,'Cache-Control':'no-store'}).end()
  }
}
