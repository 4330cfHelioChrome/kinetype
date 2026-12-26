const { app, dialog, shell } = require('electron')

// Updates come from the GitHub releases of this project. They are downloaded in the background and installed on closing.
const RELEASES = 'https://github.com/4330cfHelioChrome/kinetype/releases/latest'
let updater = null, manual = false

/** Whether this copy can replace itself: the Windows installer and the AppImage can, macOS asks for a paid signature. */
const able = () => app.isPackaged && (process.platform === 'win32' || (process.platform === 'linux' && !!process.env.APPIMAGE))
const tell = (type, message, detail) => dialog.showMessageBox({ type, message, detail, title: 'Kinetype' })

/** byUser: also reports when there is nothing new. busy: tells whether an export is running. */
exports.checkUpdates = (byUser, busy) => {
  if (!able()) { if (byUser) void shell.openExternal(RELEASES); return }
  manual = byUser
  if (!updater) {
    updater = require('electron-updater').autoUpdater
    updater.on('update-available', (i) => { if (manual) void tell('info', `Version ${i.version} is being downloaded.`, 'You can go on working.') })
    updater.on('update-not-available', () => { if (manual) void tell('info', 'You have the newest version.') })
    updater.on('error', (e) => { if (manual) void tell('warning', 'Could not check for updates.', e.message) })
    updater.on('update-downloaded', async (i) => {
      if (busy()) return
      const r = await dialog.showMessageBox({ type: 'info', title: 'Kinetype', buttons: ['Restart now', 'Later'], defaultId: 0, cancelId: 1, message: `Version ${i.version} is ready.`, detail: 'Later installs it when you close the program.' })
      if (r.response === 0) updater.quitAndInstall()
    })
  }
  updater.checkForUpdates().catch(() => { /* reported by the error event */ })
}
