const {contextBridge,ipcRenderer}=require('electron')
if(process.isMainFrame&&location.protocol==='http:'&&location.hostname==='127.0.0.1'){
  contextBridge.exposeInMainWorld('apUpdates',{
    state:()=>ipcRenderer.invoke('update:state'),
    setAutomatic:enabled=>ipcRenderer.invoke('update:auto',enabled),
    check:()=>ipcRenderer.invoke('update:check'),
    restart:()=>ipcRenderer.invoke('update:restart'),
    subscribe:listener=>{
      const changed=(_event,state)=>listener(state)
      ipcRenderer.on('update:changed',changed)
      return ()=>ipcRenderer.removeListener('update:changed',changed)
    },
  })
}
