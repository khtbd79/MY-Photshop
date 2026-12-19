const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getPrinters: () => ipcRenderer.invoke('myps:get-printers'),
  printImage: (options) => ipcRenderer.invoke('myps:print-image', options),
  saveFileDialog: (options) => ipcRenderer.invoke('myps:save-file', options),
  openFileDialog: () => ipcRenderer.invoke('myps:open-file'),
  getAppVersion: () => ipcRenderer.invoke('myps:version'),
});
