const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');
const ffprobePath = require('ffprobe-static').path;
const fs = require('fs');

console.log('Testing dependencies...');
console.log('ffmpeg-static path:', ffmpegPath);
console.log('ffprobe-static path:', ffprobePath);

if (!ffmpegPath) {
    console.error('ffmpeg-static path is null or undefined');
} else if (!fs.existsSync(ffmpegPath)) {
    console.error('ffmpeg executable not found at:', ffmpegPath);
} else {
    console.log('ffmpeg executable exists');
}

if (!ffprobePath) {
    console.error('ffprobe-static path is null or undefined');
} else if (!fs.existsSync(ffprobePath)) {
    console.error('ffprobe executable not found at:', ffprobePath);
} else {
    console.log('ffprobe executable exists');
}

try {
    ffmpeg.setFfmpegPath(ffmpegPath);
    ffmpeg.setFfprobePath(ffprobePath);
    console.log('fluent-ffmpeg configuration successful');
} catch (error) {
    console.error('fluent-ffmpeg configuration failed:', error);
}
