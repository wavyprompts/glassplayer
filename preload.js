const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    // File Utils
    getFilePath: (file) => webUtils.getPathForFile(file),

    minimize: () => ipcRenderer.send('minimize-app'),
    maximize: () => ipcRenderer.send('maximize-app'),
    close: () => ipcRenderer.send('close-app'),

    getMediaInfo: (filePath) => ipcRenderer.invoke('get-media-info', filePath),
    transcodeMedia: (filePath) => ipcRenderer.invoke('transcode-media', filePath),
    getStreamPort: () => ipcRenderer.invoke('get-stream-port'),
    onTranscodeProgress: (callback) => ipcRenderer.on('transcode-progress', (event, value) => callback(value))
});
