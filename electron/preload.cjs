const { contextBridge, ipcRenderer, webUtils } = require('electron')
const call = (name) => async (...args) => {
  const r = await ipcRenderer.invoke(name, ...args)
  if (r && r.error) throw new Error(r.error)
  return r.value
}
contextBridge.exposeInMainWorld('kinetypeDesktop', {
  pickFile: call('pickFile'), pickFolder: call('pickFolder'), start: call('start'), frame: call('frame'),
  finish: call('finish'), cancel: call('cancel'), reveal: call('reveal'), update: call('update'),
  ...Object.fromEntries(['library', 'librarySearch', 'libraryFolders', 'libraryProjects', 'libraryChoose', 'libraryMkdir', 'libraryRename', 'libraryCopy', 'libraryMove', 'libraryTrash', 'libraryReveal', 'libraryLook',
    'libraryRead', 'libraryPicture', 'libraryKeepPicture', 'openProject', 'fileExists', 'saveProject', 'saveNew', 'saveProjectAs', 'askSave', 'videoConvert', 'videoSize', 'videoClean'].map((n) => [n, call(n)])),
  ...Object.fromEntries(['aiState', 'aiSwitch', 'aiNewKey', 'aiBundle', 'aiFile', 'aiTarget', 'listen', 'listenState', 'listenGet', 'listenStop', 'listenRemove'].map((n) => [n, call(n)])),
  onAi: (fn) => {
    ipcRenderer.on('ai', async (_e, { id, name, args }) => {
      try { ipcRenderer.send('aiDone', id, await fn(name, args), null) } catch (e) { ipcRenderer.send('aiDone', id, null, e.message || 'This did not work.') }
    })
    ipcRenderer.send('aiReady')
  },
  openDropped: (file) => call('openDropped')(webUtils.getPathForFile(file)),
  videoAdd: (file) => call('videoAdd')(webUtils.getPathForFile(file)),
  onOpenFile: (fn) => {
    ipcRenderer.on('openFile', (_e, file) => fn(file))
    ipcRenderer.send('ready')
  },
})
