const isolated=process.env.AP_NOTE_LAUNCHER_QUIT_AFTER_READY==='1'&&process.env.AP_NOTE_LAUNCHER_NO_BROWSER==='1'
export const origin=isolated&&process.env.AP_NOTE_TEST_PORT==='15173'?'http://127.0.0.1:15173':'http://127.0.0.1:5173'

export function linkKind(value){
  let url
  try{url=new URL(value)}catch{return 'deny'}
  if(url.username||url.password)return 'deny'
  if(url.origin===origin){
    if(url.protocol==='blob:'||/^\/ipa\/[\w/-]+\.pdf$/.test(url.pathname))return 'pdf'
    if(url.pathname==='/'||url.pathname==='/index.html')return 'main'
  }
  if(['https://www.ipa.go.jp','https://www.ap-siken.com','https://pasuteku.com'].includes(url.origin))
    return 'external'
  return 'deny'
}
