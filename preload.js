// Lets Kiosk's AI calls (and desktop file sharing) reach Venice, DeepSeek, Groq, Gemini, OpenRouter, Anthropic and Ollama from the desktop app.
const { contextBridge, ipcRenderer, webFrame } = require('electron');
contextBridge.exposeInMainWorld('termiteNet', {
  fetch: (url, opts) => ipcRenderer.invoke('termite-net', url, opts),
  // Saves the file to Downloads/Termite, then attaches it (email) or copies it to paste (WhatsApp, Facebook).
  shareFile: (bytes, filename, target, opts) => ipcRenderer.invoke('termite-share-file', bytes, filename, target, opts),
  // Opens WhatsApp (optionally a person's chat), an email service or Facebook.
  openApp: (target, opts) => ipcRenderer.invoke('termite-open-app', target, opts),
  // Meetings: which meeting apps are in a call now (names only), and the computer's platform.
  meetingsRunning: () => ipcRenderer.invoke('termite-meetings-running'),
  focusWindow: () => ipcRenderer.invoke('termite-focus'),
  platform: process.platform
});
// The computer's spell checker, for Word mode's Spelling and grammar pane.
contextBridge.exposeInMainWorld('termiteSpell', {
  misspelled: w => webFrame.isWordMisspelled(String(w)),
  suggest: w => webFrame.getWordSuggestions(String(w)),
  add: w => ipcRenderer.invoke('spell-add', String(w)),
  languages: () => ipcRenderer.invoke('spell-langs'),
  setLanguages: l => ipcRenderer.invoke('spell-set', l)
});
