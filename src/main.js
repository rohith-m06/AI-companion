// src/main.js - Electron Main Process
const { app, BrowserWindow, ipcMain, desktopCapturer } = require('electron');
const path = require('path');
require('dotenv').config();

let mainWindow;

function createWindow() {
  const { width, height } = require('electron').screen.getPrimaryDisplay().workAreaSize;

  mainWindow = new BrowserWindow({
    width: width,
    height: height,
    x: 0,
    y: 0,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: false, // Fixed size for overlay
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      enableRemoteModule: true,
      backgroundThrottling: false
    },
    icon: path.join(__dirname, 'assets/icon.png')
  });

  // Default: Ignore mouse events (pass through)
  mainWindow.setIgnoreMouseEvents(true, { forward: true });

  // Mouse event forwarding handler
  ipcMain.on('set-ignore-mouse-events', (event, ignore, options) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (ignore) {
      win.setIgnoreMouseEvents(true, { forward: true });
    } else {
      win.setIgnoreMouseEvents(false);
    }
  });

  // Desktop Capturer for screen sharing - get available screens and windows
  ipcMain.handle('get-screen-sources', async () => {
    try {
      const sources = await desktopCapturer.getSources({ 
        types: ['window', 'screen'],
        thumbnailSize: { width: 320, height: 180 }
      });
      return sources.map(source => ({
        id: source.id,
        name: source.name,
        thumbnail: source.thumbnail.toDataURL()
      }));
    } catch (err) {
      console.error('Failed to get screen sources:', err);
      return [];
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  // Open DevTools in dev mode
  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  console.log('🚀 AI Companion Started!');
  console.log('📍 Environment loaded:', {
    hasGeminiKey: !!process.env.GEMINI_API_KEY,
    hasElevenLabsKey: !!process.env.ELEVENLABS_API_KEY
  });

  // Grant permissions for voice/mic
  mainWindow.webContents.session.setPermissionRequestHandler((webContents, permission, callback) => {
    const allowedPermissions = ['media', 'audioCapture'];
    if (allowedPermissions.includes(permission)) {
      callback(true);
    } else {
      callback(false);
    }
  });
}

// App lifecycle
app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

const Automation = require('./automation');
const GameAgent = require('./ai/GameAgent');

let gameAgentInstance = null;
function getGameAgent() {
  if (!gameAgentInstance) {
    gameAgentInstance = new GameAgent(
      process.env.GEMINI_API_KEY,
      (msg) => {
        // Logger callback: Send to all windows
        BrowserWindow.getAllWindows().forEach(win => {
          win.webContents.send('agent-log', msg);
        });
        console.log(msg); // Keep server log too
      }
    );
  }
  return gameAgentInstance;
}

// IPC handlers
ipcMain.handle('get-env', (event, key) => {
  return process.env[key];
});

// Screen Capture Handler
ipcMain.handle('take-screenshot', async () => {
  const { captureScreen } = require('./services/ScreenObserver');
  return await captureScreen();
});

// Browser Automation Handler
ipcMain.handle('perform-action', async (event, action) => {
  try {
    console.log('🤖 Performing action:', action);

    if (action.type === 'open') {
      await Automation.navigate(action.url);
      return "Opened " + action.url;
    }

    if (action.type === 'search') {
      await Automation.search(action.query);
      return "Searched for " + action.query;
    }

    // Phase 7: Desktop Control
    if (action.type === 'app') {
      const { exec } = require('child_process');
      const appName = action.app.toLowerCase();
      let command = `start ${action.app}`;

      const appMap = {
        'calculator': 'calc',
        'calc': 'calc',
        'notepad': 'notepad',
        'vscode': 'code',
        'vs code': 'code',
        'visual studio code': 'code',
        'code': 'code',
        'terminal': 'cmd',
        'cmd': 'cmd',
        'command prompt': 'cmd',
        'powershell': 'powershell',
        'explorer': 'explorer',
        'file explorer': 'explorer',
        'files': 'explorer',
        'chrome': 'chrome',
        'google chrome': 'chrome',
        'firefox': 'firefox',
        'edge': 'msedge',
        'microsoft edge': 'msedge',
        'whatsapp': 'whatsapp:',
        'spotify': 'spotify:',
        'discord': 'discord:',
        'slack': 'slack:',
        'teams': 'msteams:',
        'microsoft teams': 'msteams:',
        'outlook': 'outlook:',
        'mail': 'outlookmail:',
        'settings': 'ms-settings:',
        'control panel': 'control',
        'task manager': 'taskmgr',
        'paint': 'mspaint',
        'word': 'winword',
        'excel': 'excel',
        'powerpoint': 'powerpnt',
        'snipping tool': 'snippingtool',
        'photos': 'ms-photos:',
        'camera': 'microsoft.windows.camera:',
        'store': 'ms-windows-store:',
        'xbox': 'xbox:',
        'clock': 'ms-clock:',
        'weather': 'bingweather:',
        'maps': 'bingmaps:',
        'calendar': 'outlookcal:'
      };

      if (appMap[appName]) {
        command = `start ${appMap[appName]}`;
      } else {
        // Handle names with spaces by quoting
        command = `start "" "${action.app}"`;
      }

      exec(command, (err) => {
        if (err) console.error("Failed to launch app:", err);
      });
      return "Launching " + action.app;
    }

    // Phase 7: Typing (Keyboard Simulation)
    if (action.type === 'type') {
      const InputController = require('./services/InputController');
      InputController.type(action.text);
      return "Typing: " + action.text;
    }

    // Phase 8: Real-time Input
    if (action.type === 'pressKey') {
      const InputController = require('./services/InputController');
      InputController.pressKey(action.key);
      return "Pressed " + action.key;
    }

    if (action.type === 'click') {
      const InputController = require('./services/InputController');
      InputController.click();
      return "Clicked mouse";
    }

    // --- BEAST MODE: Files & Shell ---
    if (action.type === 'file') {
      const { handleFileAction } = require('./tools/files');
      return await handleFileAction(action);
    }

    if (action.type === 'shell') {
      const { handleShellAction } = require('./tools/shell');
      return await handleShellAction(action);
    }

    return "Unknown action";
  } catch (error) {
    console.error('Automation failed:', error);
    return "Failed: " + error.message;
  }
});

// Game Agent IPC
ipcMain.handle('start-game-agent', async (event, instruction) => {
  const agent = getGameAgent();
  agent.start(instruction);
  return "Game Agent Started";
});

ipcMain.handle('stop-game-agent', async () => {
  const agent = getGameAgent();
  agent.stop();
  return "Game Agent Stopped";
});

console.log('✅ Electron app initialized');