export const origin='http://127.0.0.1:5173'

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
