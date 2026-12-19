const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'MY PHOTOSHOP',
    backgroundColor: '#18191b',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Load locally bundled offline dist build
  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
  if (fs.existsSync(distIndex)) {
    mainWindow.loadFile(distIndex);
  } else {
    mainWindow.loadURL('http://localhost:3000');
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC: Installed Windows printers
ipcMain.handle('myps:get-printers', async () => {
  if (!mainWindow) return [];
  const list = await mainWindow.webContents.getPrintersAsync();
  return list.map((p) => ({
    name: p.name,
    displayName: p.displayName,
    isDefault: p.isDefault,
    status: p.status,
  }));
});

// IPC: Print high-DPI image sheet directly to selected Windows printer
ipcMain.handle('myps:print-image', async (_event, options) => {
  try {
    const printWin = new BrowserWindow({
      show: false,
      webPreferences: { contextIsolation: true, sandbox: true },
    });

    const html = `<!doctype html>
      <html>
        <head>
          <style>
            @page { margin: ${options.marginsMm || 0}mm; }
            html, body { margin: 0; padding: 0; background: #fff; }
            img { width: 100vw; height: 100vh; object-fit: contain; display: block; }
          </style>
        </head>
        <body><img src="${options.dataUrl}" /></body>
      </html>`;

    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

    const result = await new Promise((resolve) => {
      printWin.webContents.print(
        {
          silent: false,
          printBackground: true,
          deviceName: options.printerName || undefined,
          copies: Math.max(1, options.copies || 1),
          landscape: Boolean(options.landscape),
          pageSize:
            options.pageWidthMicrons && options.pageHeightMicrons
              ? { width: options.pageWidthMicrons, height: options.pageHeightMicrons }
              : undefined,
        },
        (success, failureReason) => {
          printWin.destroy();
          resolve(success ? { ok: true } : { ok: false, error: failureReason });
        }
      );
    });

    return result;
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Print failed' };
  }
});

// IPC: Native Save File dialog
ipcMain.handle('myps:save-file', async (_event, options) => {
  try {
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      defaultPath: options.defaultPath,
      filters: options.filters,
    });
    if (canceled || !filePath) {
      return { ok: false, canceled: true };
    }
    const buffer = Buffer.from(options.base64Data, 'base64');
    fs.writeFileSync(filePath, buffer);
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Save failed' };
  }
});

// IPC: Native Open File dialog
ipcMain.handle('myps:open-file', async () => {
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'bmp', 'webp'] }],
    });
    if (canceled || !filePaths || filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    const fp = filePaths[0];
    const ext = path.extname(fp).toLowerCase();
    const mimeMap = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.bmp': 'image/bmp',
      '.webp': 'image/webp',
    };
    const base64Data = fs.readFileSync(fp).toString('base64');
    return {
      ok: true,
      filePath: fp,
      name: path.basename(fp),
      mimeType: mimeMap[ext] || 'image/png',
      base64Data,
    };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Open failed' };
  }
});

ipcMain.handle('myps:version', () => app.getVersion());

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
