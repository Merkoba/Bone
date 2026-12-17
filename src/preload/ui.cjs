// Bridge for the UI view. The only way the UI talks to main.
const { contextBridge, ipcRenderer } = require(`electron`)

contextBridge.exposeInMainWorld(`bone`, {
  send: (command, args) => ipcRenderer.send(`send`, command, args),
  invoke: (command, args) => ipcRenderer.invoke(`invoke`, command, args),
  on: (event, callback) => ipcRenderer.on(event, (e, data) => callback(data)),
})
