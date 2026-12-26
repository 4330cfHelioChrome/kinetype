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
    'libraryRead', 'libraryPicture', 'libraryKeepPicture', 'openProject', 'fileExists', 'saveProject', 'saveNew', 'saveProjectAs', 'askSave'].map((n) => [n, call(n)])),
  openDropped: (file) => call('openDropped')(webUtils.getPathForFile(file)),
  onOpenFile: (fn) => {
    ipcRenderer.on('openFile', (_e, file) => fn(file))
    ipcRenderer.send('ready')
  },
})
