const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('touchGrass', {
  scheduleReminder: (id, deadline) => ipcRenderer.send('touch-grass:schedule', id, deadline),
  cancelReminder: (id) => ipcRenderer.send('touch-grass:cancel', id),
  onOpenBreak: (callback) => ipcRenderer.on('touch-grass:open-break', () => callback()),
});
