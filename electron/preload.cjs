const { contextBridge, ipcRenderer } = require('electron')
const call = (name) => async (...args) => {
  const r = await ipcRenderer.invoke(name, ...args)
  if (r && r.error) throw new Error(r.error)
  return r.value
}
contextBridge.exposeInMainWorld('kinetypeDesktop', {
  pickFile: call('pickFile'), pickFolder: call('pickFolder'), start: call('start'), frame: call('frame'),
  finish: call('finish'), cancel: call('cancel'), reveal: call('reveal'), update: call('update'),
  onOpenFile: (fn) => {
    ipcRenderer.on('openFile', (_e, name, text) => fn(name, text))
    ipcRenderer.send('ready')
  },
})
