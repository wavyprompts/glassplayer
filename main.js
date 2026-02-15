const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

// Enable experimental features for Audio/Video Tracks support
app.commandLine.appendSwitch('enable-features', 'AudioVideoTracks');
console.log('Main Process Starting...');

// Utils
const fs = require('fs');
const http = require('http');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');
const ffprobePath = require('ffprobe-static').path;

// Configure ffmpeg
// Needs to handle potentially packed app paths or dev paths
ffmpeg.setFfmpegPath(ffmpegPath.replace('app.asar', 'app.asar.unpacked'));
ffmpeg.setFfprobePath(ffprobePath.replace('app.asar', 'app.asar.unpacked'));

// Temp directory for transcoded files
const tempDir = path.join(app.getPath('userData'), 'temp_media');
if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
}

// Clean temp files on start
try {
    const files = fs.readdirSync(tempDir);
    for (const file of files) {
        fs.unlinkSync(path.join(tempDir, file));
    }
} catch (e) {
    console.error('Error cleaning temp dir:', e);
}

function createWindow() {
    const win = new BrowserWindow({
        width: 1000,
        height: 700,
        minWidth: 800,
        minHeight: 600,
        frame: false, // Frameless window for custom title bar
        backgroundColor: '#000000',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js'),
            webSecurity: true // Keep security enabled
        }
    });

    win.loadFile('index.html');

    // Win controls
    ipcMain.on('minimize-app', () => {
        win.minimize();
    });

    ipcMain.on('maximize-app', () => {
        if (win.isMaximized()) {
            win.unmaximize();
        } else {
            win.maximize();
        }
    });

    ipcMain.on('close-app', () => {
        win.close();
    });

    // Media Handlers
    ipcMain.handle('get-media-info', async (event, filePath) => {
        console.log('Main: Getting media info for:', filePath);
        return new Promise((resolve, reject) => {
            ffmpeg.ffprobe(filePath, (err, metadata) => {
                if (err) {
                    console.error('Main: FFprobe error:', err);
                    resolve(null); // Return null on error so app doesn't crash
                } else {
                    console.log('Main: FFprobe success');
                    resolve(metadata);
                }
            });
        });
    });

    ipcMain.handle('transcode-media', async (event, filePath) => {
        // Legacy handler - keeping just in case, but unused for streaming
        return filePath;
    });

    ipcMain.handle('get-stream-port', () => streamPort);
}

// Stats for streaming server
let streamPort = 0;
const streamServer = http.createServer((req, res) => {
    // URL parsing manually to avoid external deps if possible, or use URL object
    const url = new URL(req.url, `http://localhost:${streamPort}`);

    if (url.pathname === '/stream') {
        const filePath = url.searchParams.get('file');
        const startTime = url.searchParams.get('start') || '0';

        if (!filePath || !fs.existsSync(filePath)) {
            res.statusCode = 404;
            res.end('File not found');
            return;
        }

        console.log(`Stream: Starting from ${startTime}s for ${filePath}`);

        res.writeHead(200, {
            'Content-Type': 'video/mp4',
            'Access-Control-Allow-Origin': '*',
            'Connection': 'keep-alive'
        });

        const command = ffmpeg(filePath)
            .inputOptions([
                `-ss ${startTime}` // Seek before input for fast seek
            ])
            .outputOptions([
                '-c:v copy',       // Copy video (fast)
                '-c:a aac',        // Transcode audio
                '-b:a 192k',
                '-movflags frag_keyframe+empty_moov', // Fragmented MP4 for streaming
                '-f mp4'
            ])
            .on('start', (cmd) => console.log('Stream ffmpeg:', cmd))
            .on('error', (err) => {
                if (!err.message.includes('Output stream closed')) {
                    console.error('Stream error:', err);
                }
            });

        command.pipe(res, { end: true });

        req.on('close', () => {
            console.log('Stream request closed, killing ffmpeg');
            command.kill();
        });
    } else {
        res.statusCode = 404;
        res.end();
    }
});

streamServer.listen(0, '127.0.0.1', () => {
    streamPort = streamServer.address().port;
    console.log(`Stream server listening on port ${streamPort}`);
});


app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});
