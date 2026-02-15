// Elements
const video = document.getElementById('video');
const dropZone = document.getElementById('dropZone');
const controls = document.getElementById('controls');
const playlistPanel = document.getElementById('playlistPanel');
const videoWrapper = document.getElementById('videoWrapper');
const menuOverlay = document.getElementById('menuOverlay');
const audioTrackMenu = document.getElementById('audioTrackMenu');

// State
let playlist = [];
let currentIndex = -1;
let currentSpeed = 1;
let currentAspect = 'fit';
let subtitles = [];
let currentSubtitleTrack = -1;
let currentAudioTrack = 0;
let hideControlsTimeout;
let isLooping = false;
let isShuffling = false;
let videoRotation = 0;
let activeMenu = null;
let audioTrackMenuOpen = false;
let recentFiles = JSON.parse(localStorage.getItem('recentFiles') || '[]');

const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const aspects = ['fit', '16-9', '4-3', '21-9', 'fill', 'stretch'];

// Initialize
updateRecentMenu();

// Progress Listener
if (window.electronAPI.onTranscodeProgress) {
    window.electronAPI.onTranscodeProgress((percent) => {
        const msg = `Transcoding: ${percent}%`;
        // Log to debug console only every 10% to avoid spamming?
        // Actually, just log it. The debug console scrolls.
        // Better: update the indicator
        showIndicator(msg);
        console.log(msg);
    });
}

// ==================== MENU SYSTEM ====================
document.querySelectorAll('.menu-item').forEach(item => {
    item.addEventListener('click', (e) => {
        e.stopPropagation();
        const menuName = item.getAttribute('data-menu');
        const dropdown = document.getElementById('menu-' + menuName);

        if (activeMenu === dropdown) {
            closeAllMenus();
        } else {
            closeAllMenus();
            dropdown.classList.add('show');
            item.classList.add('active');
            menuOverlay.classList.add('show');
            activeMenu = dropdown;
        }
    });
});

menuOverlay.addEventListener('click', closeAllMenus);

function closeAllMenus() {
    document.querySelectorAll('.menu-dropdown').forEach(d => d.classList.remove('show'));
    document.querySelectorAll('.menu-item').forEach(i => i.classList.remove('active'));
    menuOverlay.classList.remove('show');
    activeMenu = null;
    closeAudioTrackMenu();
}

// Close menu when clicking dropdown items
document.querySelectorAll('.dropdown-item').forEach(item => {
    if (!item.closest('.submenu')) {
        item.addEventListener('click', () => {
            setTimeout(closeAllMenus, 50);
        });
    }
});

// ==================== AUDIO TRACK MENU IN CONTROL PANEL ====================
function toggleAudioTrackMenu() {
    if (audioTrackMenuOpen) {
        closeAudioTrackMenu();
    } else {
        openAudioTrackMenu();
    }
}

function openAudioTrackMenu() {
    updateAudioTrackListUI();
    audioTrackMenu.classList.add('show');
    audioTrackMenuOpen = true;
}

function closeAudioTrackMenu() {
    audioTrackMenu.classList.remove('show');
    audioTrackMenuOpen = false;
}

function updateAudioTrackListUI() {
    const list = document.getElementById('audioTrackList');
    if (video.audioTracks && video.audioTracks.length > 0) {
        list.innerHTML = '';
        for (let i = 0; i < video.audioTracks.length; i++) {
            const t = video.audioTracks[i];
            const item = document.createElement('div');
            item.className = 'audio-track-item' + (t.enabled ? ' active' : '');
            item.innerHTML = '<span class="check">' + (t.enabled ? '✓' : '') + '</span>' +
                (t.label || t.language || 'Track ' + (i + 1));
            item.onclick = () => selectAudioTrackFromPanel(i);
            list.appendChild(item);
        }
    } else {
        list.innerHTML = '<div class="audio-track-item" style="opacity: 0.5; pointer-events: none;">No audio tracks available</div>';
    }
}

function selectAudioTrackFromPanel(i) {
    selectAudioTrack(i);
    closeAudioTrackMenu();
}

// Close audio menu when clicking outside
document.addEventListener('click', (e) => {
    if (!e.target.closest('.audio-track-dropdown') && audioTrackMenuOpen) {
        closeAudioTrackMenu();
    }
});

// ==================== FILE HANDLING ====================
function openFile() {
    closeAllMenus();
    document.getElementById('fileInput').click();
}

function openMultiple() {
    closeAllMenus();
    document.getElementById('multiFileInput').click();
}

function openFolder() {
    closeAllMenus();
    document.getElementById('folderInput').click();
}

function openSubtitle() {
    closeAllMenus();
    document.getElementById('subtitleInput').click();
}

function openURL() {
    closeAllMenus();
    document.getElementById('urlModal').classList.add('show');
    document.getElementById('urlInput').focus();
}

function loadURL() {
    const url = document.getElementById('urlInput').value.trim();
    if (url) {
        video.src = url;
        dropZone.classList.add('hidden');
        controls.classList.add('show');
        video.play();
        closeModal('urlModal');
    }
}

document.getElementById('fileInput').addEventListener('change', e => {
    if (e.target.files.length) loadFile(e.target.files[0]);
    e.target.value = '';
});

document.getElementById('multiFileInput').addEventListener('change', e => {
    addFilesToPlaylist(Array.from(e.target.files));
    e.target.value = '';
});

document.getElementById('folderInput').addEventListener('change', e => {
    const videoFiles = Array.from(e.target.files).filter(f =>
        f.type.startsWith('video/') || /\.(mkv|avi|mov|wmv|flv|webm|mp4)$/i.test(f.name)
    );
    addFilesToPlaylist(videoFiles);
    e.target.value = '';
});

document.getElementById('subtitleInput').addEventListener('change', e => {
    if (e.target.files.length) loadSubtitle(e.target.files[0]);
    e.target.value = '';
});

async function loadFile(file) {
    // Initial load to show something immediately
    const url = URL.createObjectURL(file);
    video.src = url;
    dropZone.classList.add('hidden');
    controls.classList.add('show');
    addToRecent(file.name);
    document.getElementById('appTitle').textContent = 'GlassPlayer - ' + file.name;

    if (!playlist.find(p => p.name === file.name)) {
        playlist.push({ name: file.name, file, url });
        currentIndex = playlist.length - 1;
        updatePlaylistUI();
    } else {
        currentIndex = playlist.findIndex(p => p.name === file.name);
        updatePlaylistUI();
    }

    // Check for supported audio
    console.log('Checking file support for:', file.name);

    // Get real path using webUtils via preload
    let filePath;
    try {
        filePath = window.electronAPI.getFilePath(file);
        console.log('File path resolved:', filePath);
    } catch (e) {
        console.error('Error getting file path:', e);
        // Fallback for older electron / direct input
        filePath = file.path;
    }

    console.log('Final file path:', filePath);

    if (filePath) {
        try {
            console.log('Calling getMediaInfo...');
            const metadata = await window.electronAPI.getMediaInfo(filePath);
            console.log('Metadata received:', metadata ? 'YES' : 'NO');
            if (metadata && metadata.streams) {
                const audioStream = metadata.streams.find(s => s.codec_type === 'audio');

                if (audioStream) {
                    console.log('Audio Stream detected:', audioStream);
                    const supportedCodecs = ['aac', 'mp3', 'opus', 'vorbis', 'flac', 'pcm_s16le', 'pcm_s24le'];
                    const codec = audioStream.codec_name ? audioStream.codec_name.toLowerCase() : 'unknown';

                    console.log('Audio Codec:', codec);

                    // If codec is NOT in supported list, or if it's unknown, try to fix it
                    // If codec is NOT in supported list, or if it's unknown, try to fix it
                    if (!supportedCodecs.includes(codec)) {
                        console.log('Unsupported audio detected. Switching to Instant Stream...');
                        showIndicator('⚡ Instant Playback');

                        try {
                            const port = await window.electronAPI.getStreamPort();
                            // Encode path to handle spaces/special chars
                            const streamUrl = `http://127.0.0.1:${port}/stream?file=${encodeURIComponent(filePath)}`;

                            console.log('Streaming from:', streamUrl);

                            const currentTime = video.currentTime;
                            const wasPaused = video.paused;

                            // Set special flag to know we are streaming (for seeking logic)
                            video.dataset.isStreaming = 'true';
                            video.dataset.streamFile = filePath; // Store original path
                            video.dataset.streamPort = port;

                            video.src = streamUrl;

                            // Note: when streaming starts, current time is 0 relative to the stream
                            // If we want to restore time we'd need ?start=... but usually we start from 0 on load
                        } catch (err) {
                            console.error('Stream setup failed:', err);
                            showIndicator('❌ Stream Failed');
                        }
                    } else {
                        console.log('Audio codec is supported natively.');
                        delete video.dataset.isStreaming;
                    }
                } else {
                    console.log('No audio stream found in file.');
                }
            }
        } catch (err) {
            console.error('Error checking media:', err);
        }
    }

    video.play();
}

function addFilesToPlaylist(files) {
    files.forEach(file => {
        if (!playlist.find(p => p.name === file.name)) {
            playlist.push({ name: file.name, file, url: URL.createObjectURL(file) });
        }
    });
    updatePlaylistUI();
    if (currentIndex === -1 && playlist.length) playPlaylistItem(0);
    showIndicator(files.length + ' file(s) added');
}

function loadSubtitle(file) {
    const reader = new FileReader();
    reader.onload = e => {
        const parsed = parseSubtitle(e.target.result, file.name);
        if (parsed.length) {
            subtitles.push({ name: file.name, cues: parsed });
            updateSubtitleMenu();
            setSubtitleTrack(subtitles.length - 1);
            showIndicator('Subtitle: ' + file.name);
        }
    };
    reader.readAsText(file);
}

function parseSubtitle(content, filename) {
    const cues = [];
    if (filename.endsWith('.srt')) {
        content.trim().split(/\n\s*\n/).forEach(block => {
            const lines = block.split('\n');
            if (lines.length >= 3) {
                const m = lines[1].match(/(\d{2}):(\d{2}):(\d{2}),(\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2}),(\d{3})/);
                if (m) {
                    cues.push({
                        start: +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000,
                        end: +m[5] * 3600 + +m[6] * 60 + +m[7] + +m[8] / 1000,
                        text: lines.slice(2).join('<br>')
                    });
                }
            }
        });
    } else if (filename.endsWith('.vtt')) {
        content.trim().split(/\n\s*\n/).slice(1).forEach(block => {
            const lines = block.split('\n');
            const tl = lines.find(l => l.includes('-->'));
            if (tl) {
                const m = tl.match(/(\d{2}):(\d{2}):(\d{2})\.(\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})\.(\d{3})/);
                if (m) {
                    cues.push({
                        start: +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000,
                        end: +m[5] * 3600 + +m[6] * 60 + +m[7] + +m[8] / 1000,
                        text: lines.slice(lines.indexOf(tl) + 1).join('<br>')
                    });
                }
            }
        });
    }
    return cues;
}

// ==================== DRAG & DROP ====================
document.addEventListener('dragover', e => {
    e.preventDefault();
    dropZone.classList.add('dragging');
    if (dropZone.classList.contains('hidden')) dropZone.classList.remove('hidden');
});

document.addEventListener('dragleave', e => {
    if (!e.relatedTarget) {
        dropZone.classList.remove('dragging');
        if (video.src) dropZone.classList.add('hidden');
    }
});

document.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('dragging');
    const files = Array.from(e.dataTransfer.files).filter(f =>
        f.type.startsWith('video/') || /\.(mkv|avi|mov|wmv|flv|srt|vtt|webm|mp4)$/i.test(f.name)
    );
    const subs = files.filter(f => /\.(srt|vtt|ass|ssa)$/i.test(f.name));
    const vids = files.filter(f => !subs.includes(f));
    subs.forEach(loadSubtitle);
    if (vids.length === 1) loadFile(vids[0]);
    else if (vids.length > 1) addFilesToPlaylist(vids);
});

// ==================== PLAYBACK CONTROLS ====================
function togglePlay() {
    closeAllMenus();
    if (video.src) {
        video.paused ? video.play() : video.pause();
    } else {
        openFile();
    }
}

function stopPlayback() {
    closeAllMenus();
    video.pause();
    video.currentTime = 0;
    showIndicator('⏹ Stopped');
}

function seek(s) {
    closeAllMenus();

    // Custom seeking for streams
    if (video.dataset.isStreaming === 'true') {
        const file = video.dataset.streamFile;
        const port = video.dataset.streamPort;
        if (!file || !port) return;

        const current = video.currentTime;
        let target = current + s;
        if (target < 0) target = 0;

        const streamUrl = `http://127.0.0.1:${port}/stream?file=${encodeURIComponent(file)}&start=${target}`;
        video.src = streamUrl;
        video.play();
        showIndicator((s > 0 ? '+' : '') + s + 's');
        return;
    }

    if (!video.duration) return;
    video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + s));
    showIndicator((s > 0 ? '+' : '') + s + 's');
}

function seekTo(p) {
    if (!video.duration) return;
    video.currentTime = (p / 100) * video.duration;
}

// ==================== SPEED CONTROL ====================
function setSpeed(s) {
    closeAllMenus();
    currentSpeed = s;
    video.playbackRate = s;
    document.getElementById('speedBtn').textContent = s + 'x';
    document.querySelectorAll('[id^="speed-"]').forEach(el => el.textContent = '');
    const el = document.getElementById('speed-' + s);
    if (el) el.textContent = '✓';
    showIndicator('Speed: ' + s + 'x');
}

function cycleSpeed() {
    setSpeed(speeds[(speeds.indexOf(currentSpeed) + 1) % speeds.length]);
}

function increaseSpeed() {
    const i = speeds.indexOf(currentSpeed);
    if (i < speeds.length - 1) setSpeed(speeds[i + 1]);
}

function decreaseSpeed() {
    const i = speeds.indexOf(currentSpeed);
    if (i > 0) setSpeed(speeds[i - 1]);
}

// ==================== VOLUME CONTROL ====================
const volumeSlider = document.getElementById('volumeSlider');

function toggleMute() {
    closeAllMenus();
    video.muted = !video.muted;
    updateVolumeIcon();
    updateMuteCheck();
    showIndicator(video.muted ? '🔇 Muted' : '🔊 Unmuted');
}

function changeVolume(d) {
    closeAllMenus();
    video.volume = Math.max(0, Math.min(1, video.volume + d / 100));
    volumeSlider.value = video.volume * 100;
    video.muted = false;
    updateVolumeIcon();
    updateMuteCheck();
    showIndicator('Volume: ' + Math.round(video.volume * 100) + '%');
}

function updateVolumeIcon() {
    const off = video.muted || video.volume === 0;
    document.getElementById('volumeIcon').style.display = off ? 'none' : 'block';
    document.getElementById('muteIcon').style.display = off ? 'block' : 'none';
}

function updateMuteCheck() {
    document.getElementById('mute-check').textContent = video.muted ? '✓' : '';
}

volumeSlider.addEventListener('input', () => {
    video.volume = volumeSlider.value / 100;
    video.muted = false;
    updateVolumeIcon();
    updateMuteCheck();
});

// ==================== LOOP & SHUFFLE ====================
function toggleLoop() {
    closeAllMenus();
    isLooping = !isLooping;
    video.loop = isLooping;
    document.getElementById('loop-check').textContent = isLooping ? '✓' : '';
    document.getElementById('loopBtn').classList.toggle('active', isLooping);
    showIndicator(isLooping ? '🔁 Loop On' : 'Loop Off');
}

function toggleShuffle() {
    closeAllMenus();
    isShuffling = !isShuffling;
    document.getElementById('shuffle-check').textContent = isShuffling ? '✓' : '';
    showIndicator(isShuffling ? '🔀 Shuffle On' : 'Shuffle Off');
}

// ==================== AUDIO TRACKS ====================
function updateAudioTracksMenu() {
    const menu = document.getElementById('audioTracksMenu');
    if (video.audioTracks && video.audioTracks.length) {
        menu.innerHTML = '';
        for (let i = 0; i < video.audioTracks.length; i++) {
            const t = video.audioTracks[i];
            const item = document.createElement('div');
            item.className = 'dropdown-item';
            item.innerHTML = '<span class="track-check">' + (t.enabled ? '✓' : '') + '</span>' + (t.label || t.language || 'Track ' + (i + 1));
            item.onclick = () => selectAudioTrack(i);
            menu.appendChild(item);
        }
    } else {
        menu.innerHTML = '<div class="dropdown-item disabled">No audio tracks</div>';
    }
}

function selectAudioTrack(i) {
    closeAllMenus();
    if (video.audioTracks) {
        for (let j = 0; j < video.audioTracks.length; j++) {
            video.audioTracks[j].enabled = (j === i);
        }
        currentAudioTrack = i;
        updateAudioTracksMenu();
        updateAudioTrackListUI();
        showIndicator('Audio Track ' + (i + 1));
    }
}

function cycleAudioTrack() {
    if (video.audioTracks && video.audioTracks.length > 1) {
        let c = 0;
        for (let i = 0; i < video.audioTracks.length; i++) {
            if (video.audioTracks[i].enabled) c = i;
        }
        selectAudioTrack((c + 1) % video.audioTracks.length);
    } else {
        showIndicator('No additional audio tracks');
    }
}

// ==================== SUBTITLES ====================
function updateSubtitleMenu() {
    const menu = document.getElementById('subtitleTracksMenu');
    menu.innerHTML = '<div class="dropdown-item" onclick="setSubtitleTrack(-1)"><span class="track-check">' + (currentSubtitleTrack === -1 ? '✓' : '') + '</span>Disabled</div>';
    subtitles.forEach((s, i) => {
        const item = document.createElement('div');
        item.className = 'dropdown-item';
        item.innerHTML = '<span class="track-check">' + (currentSubtitleTrack === i ? '✓' : '') + '</span>' + s.name;
        item.onclick = () => setSubtitleTrack(i);
        menu.appendChild(item);
    });
}

function setSubtitleTrack(i) {
    closeAllMenus();
    currentSubtitleTrack = i;
    updateSubtitleMenu();
    if (i === -1) {
        document.getElementById('subtitleDisplay').classList.remove('show');
        showIndicator('Subtitles Off');
    } else {
        showIndicator('Subtitle: ' + subtitles[i].name);
    }
}

function cycleSubtitleTrack() {
    if (!subtitles.length) {
        showIndicator('No subtitles');
        return;
    }
    setSubtitleTrack((currentSubtitleTrack + 2) % (subtitles.length + 1) - 1);
}

function setSubtitleSize(size) {
    closeAllMenus();
    document.getElementById('subtitleDisplay').style.fontSize = size + 'px';
    showIndicator('Subtitle size: ' + size + 'px');
}

function updateSubtitleDisplay() {
    if (currentSubtitleTrack === -1) return;
    const cue = subtitles[currentSubtitleTrack].cues.find(c => video.currentTime >= c.start && video.currentTime <= c.end);
    const d = document.getElementById('subtitleDisplay');
    if (cue) {
        d.innerHTML = cue.text;
        d.classList.add('show');
    } else {
        d.classList.remove('show');
    }
}

// ==================== ASPECT RATIO ====================
function setAspect(a) {
    closeAllMenus();
    aspects.forEach(x => {
        videoWrapper.classList.remove('aspect-' + x);
        const c = document.getElementById('aspect-' + x);
        if (c) c.textContent = '';
    });
    videoWrapper.classList.add('aspect-' + a);
    currentAspect = a;
    const c = document.getElementById('aspect-' + a);
    if (c) c.textContent = '✓';
    showIndicator('Aspect: ' + a);
}

function cycleAspect() {
    setAspect(aspects[(aspects.indexOf(currentAspect) + 1) % aspects.length]);
}

function setZoom(l) {
    closeAllMenus();
    video.style.transform = 'scale(' + l + ') rotate(' + videoRotation + 'deg)';
    showIndicator('Zoom: ' + (l * 100) + '%');
}

function rotateVideo() {
    closeAllMenus();
    videoRotation = (videoRotation + 90) % 360;
    video.style.transform = 'rotate(' + videoRotation + 'deg)';
    showIndicator('Rotation: ' + videoRotation + '°');
}

// ==================== FULLSCREEN & PIP ====================
function toggleFullscreen() {
    closeAllMenus();
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen();
        document.body.classList.add('fullscreen');
    } else {
        document.exitFullscreen();
        document.body.classList.remove('fullscreen');
    }
}

document.addEventListener('fullscreenchange', () => {
    const fs = !!document.fullscreenElement;
    document.getElementById('expandIcon').style.display = fs ? 'none' : 'block';
    document.getElementById('compressIcon').style.display = fs ? 'block' : 'none';
    if (!fs) document.body.classList.remove('fullscreen');
});

async function togglePiP() {
    closeAllMenus();
    try {
        if (document.pictureInPictureElement) {
            await document.exitPictureInPicture();
        } else if (video.src) {
            await video.requestPictureInPicture();
        }
    } catch (e) {
        showIndicator('PiP not available');
    }
}

// ==================== PLAYLIST ====================
function updatePlaylistUI() {
    const c = document.getElementById('playlistItems');
    if (!playlist.length) {
        c.innerHTML = '<div class="playlist-empty">No files in playlist</div>';
        return;
    }
    c.innerHTML = playlist.map((item, i) =>
        '<div class="playlist-item ' + (i === currentIndex ? 'active' : '') + '" onclick="playPlaylistItem(' + i + ')">' +
        '<div class="playlist-item-icon">' + (i === currentIndex ? '▶' : '🎬') + '</div>' +
        '<div class="playlist-item-info"><div class="playlist-item-name">' + item.name + '</div></div></div>'
    ).join('');
}

function playPlaylistItem(i) {
    if (i >= 0 && i < playlist.length) {
        currentIndex = i;
        video.src = playlist[i].url;
        video.play();
        dropZone.classList.add('hidden');
        controls.classList.add('show');
        updatePlaylistUI();
        document.getElementById('appTitle').textContent = 'GlassPlayer - ' + playlist[i].name;
        addToRecent(playlist[i].name);
    }
}

function playNext() {
    closeAllMenus();
    if (!playlist.length) return;
    if (isShuffling) {
        playPlaylistItem(Math.floor(Math.random() * playlist.length));
    } else {
        playPlaylistItem((currentIndex + 1) % playlist.length);
    }
}

function playPrevious() {
    closeAllMenus();
    if (!playlist.length) return;
    playPlaylistItem((currentIndex - 1 + playlist.length) % playlist.length);
}

function clearPlaylist() {
    playlist = [];
    currentIndex = -1;
    updatePlaylistUI();
    showIndicator('Playlist cleared');
}

function togglePlaylist() {
    closeAllMenus();
    playlistPanel.classList.toggle('show');
    document.getElementById('playlist-check').textContent = playlistPanel.classList.contains('show') ? '✓' : '';
}

// ==================== PROGRESS BAR ====================
const progressBar = document.getElementById('progressBar');
const progressContainer = document.getElementById('progressContainer');
const progressCurrent = document.getElementById('progressCurrent');
const progressHandle = document.getElementById('progressHandle');
const progressBuffered = document.getElementById('progressBuffered');
const progressTooltip = document.getElementById('progressTooltip');

let isDragging = false;

progressContainer.addEventListener('mousedown', e => {
    isDragging = true;
    updateProgress(e);
});

document.addEventListener('mousemove', e => {
    if (isDragging) updateProgress(e);
    if (progressContainer.matches(':hover')) {
        const r = progressBar.getBoundingClientRect();
        const p = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        progressTooltip.textContent = formatTime(p * video.duration);
        progressTooltip.style.left = (e.clientX - r.left) + 'px';
    }
});

document.addEventListener('mouseup', () => { isDragging = false; });

function updateProgress(e) {
    const r = progressBar.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    if (video.duration) video.currentTime = p * video.duration;
}

// ==================== VIDEO EVENTS ====================
video.addEventListener('play', () => {
    document.getElementById('playIconMain').style.display = 'none';
    document.getElementById('pauseIconMain').style.display = 'block';
});

video.addEventListener('pause', () => {
    document.getElementById('playIconMain').style.display = 'block';
    document.getElementById('pauseIconMain').style.display = 'none';
});

video.addEventListener('timeupdate', () => {
    if (!isDragging && video.duration) {
        const p = (video.currentTime / video.duration) * 100;
        progressCurrent.style.width = p + '%';
        progressHandle.style.left = p + '%';
        document.getElementById('currentTime').textContent = formatTime(video.currentTime);
        updateSubtitleDisplay();
    }
});

video.addEventListener('loadedmetadata', () => {
    document.getElementById('duration').textContent = formatTime(video.duration);
    updateAudioTracksMenu();
    updateAudioTrackListUI();
});

video.addEventListener('progress', () => {
    if (video.buffered.length && video.duration) {
        progressBuffered.style.width = (video.buffered.end(video.buffered.length - 1) / video.duration) * 100 + '%';
    }
});

video.addEventListener('waiting', () => document.getElementById('loadingSpinner').classList.add('show'));
video.addEventListener('canplay', () => document.getElementById('loadingSpinner').classList.remove('show'));

video.addEventListener('ended', () => {
    if (!isLooping && playlist.length > 1) playNext();
});

video.addEventListener('dblclick', toggleFullscreen);
video.addEventListener('click', e => {
    if (e.detail === 1) setTimeout(() => { if (e.detail === 1) togglePlay(); }, 200);
});

// ==================== CONTROLS VISIBILITY ====================
document.getElementById('videoContainer').addEventListener('mousemove', () => {
    controls.classList.add('show');
    clearTimeout(hideControlsTimeout);
    hideControlsTimeout = setTimeout(() => {
        if (!video.paused) controls.classList.remove('show');
    }, 3000);
});

document.getElementById('videoContainer').addEventListener('mouseleave', () => {
    if (!video.paused) controls.classList.remove('show');
});

// ==================== CONTEXT MENU ====================
document.getElementById('videoContainer').addEventListener('contextmenu', e => {
    e.preventDefault();
    const m = document.getElementById('contextMenu');
    m.style.left = e.clientX + 'px';
    m.style.top = e.clientY + 'px';
    m.classList.add('show');
});

document.addEventListener('click', e => {
    if (!e.target.closest('.context-menu')) {
        document.getElementById('contextMenu').classList.remove('show');
    }
});

// ==================== KEYBOARD SHORTCUTS ====================
document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    const ctrl = e.ctrlKey || e.metaKey;

    switch (e.key.toLowerCase()) {
        case ' ': case 'k': e.preventDefault(); togglePlay(); break;
        case 's': if (ctrl) { e.preventDefault(); saveSnapshot(); } else { stopPlayback(); } break;
        case 'f': toggleFullscreen(); break;
        case 'm': toggleMute(); break;
        case 'arrowup': e.preventDefault(); changeVolume(10); break;
        case 'arrowdown': e.preventDefault(); changeVolume(-10); break;
        case 'arrowleft': e.preventDefault(); seek(ctrl ? -60 : -10); break;
        case 'arrowright': e.preventDefault(); seek(ctrl ? 60 : 10); break;
        case 'j': seek(-5); break;
        case 'l': if (ctrl) { e.preventDefault(); togglePlaylist(); } else { seek(5); } break;
        case '+': case '=': e.preventDefault(); increaseSpeed(); break;
        case '-': e.preventDefault(); decreaseSpeed(); break;
        case 'a': cycleAudioTrack(); break;
        case 'v': cycleSubtitleTrack(); break;
        case 'r': cycleAspect(); break;
        case 'p': if (ctrl) { e.preventDefault(); togglePiP(); } else { playPrevious(); } break;
        case 'n': playNext(); break;
        case 'o': if (ctrl) { e.preventDefault(); e.shiftKey ? openMultiple() : openFile(); } break;
        case 'u': if (ctrl) { e.preventDefault(); openURL(); } break;
        case 'i': if (ctrl) { e.preventDefault(); showMediaInfo(); } break;
        case 'f1': e.preventDefault(); showShortcuts(); break;
        case 'escape': if (document.fullscreenElement) document.exitFullscreen(); closeAllModals(); closeAllMenus(); break;
        case '0': case '1': case '2': case '3': case '4':
        case '5': case '6': case '7': case '8': case '9':
            if (video.duration) seekTo(+e.key * 10); break;
    }
});

// ==================== UTILITIES ====================
function formatTime(s) {
    if (isNaN(s) || !isFinite(s)) return '0:00';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = Math.floor(s % 60);
    if (h) return h + ':' + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
    return m + ':' + String(sec).padStart(2, '0');
}

function showIndicator(t) {
    const i = document.getElementById('centerIndicator');
    i.textContent = t;
    i.classList.add('show');
    setTimeout(() => i.classList.remove('show'), 1000);
}

function addToRecent(n) {
    recentFiles = [n, ...recentFiles.filter(f => f !== n)].slice(0, 10);
    localStorage.setItem('recentFiles', JSON.stringify(recentFiles));
    updateRecentMenu();
}

function updateRecentMenu() {
    const m = document.getElementById('recentMenu');
    if (recentFiles.length) {
        m.innerHTML = recentFiles.map(f => '<div class="dropdown-item">' + f + '</div>').join('');
    } else {
        m.innerHTML = '<div class="dropdown-item disabled">No recent items</div>';
    }
}

function saveSnapshot() {
    closeAllMenus();
    if (!video.src) { showIndicator('No video'); return; }
    const c = document.createElement('canvas');
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    const l = document.createElement('a');
    l.download = 'snapshot_' + Date.now() + '.png';
    l.href = c.toDataURL();
    l.click();
    showIndicator('📸 Saved');
}

function showMediaInfo() {
    closeAllMenus();
    const name = playlist[currentIndex]?.name || 'N/A';
    document.getElementById('mediaInfoBody').innerHTML =
        '<div class="info-row"><span class="info-label">File</span><span class="info-value">' + name + '</span></div>' +
        '<div class="info-row"><span class="info-label">Duration</span><span class="info-value">' + formatTime(video.duration) + '</span></div>' +
        '<div class="info-row"><span class="info-label">Resolution</span><span class="info-value">' + video.videoWidth + ' × ' + video.videoHeight + '</span></div>' +
        '<div class="info-row"><span class="info-label">Speed</span><span class="info-value">' + video.playbackRate + 'x</span></div>' +
        '<div class="info-row"><span class="info-label">Volume</span><span class="info-value">' + Math.round(video.volume * 100) + '%</span></div>' +
        '<div class="info-row"><span class="info-label">Audio Tracks</span><span class="info-value">' + (video.audioTracks ? video.audioTracks.length : 1) + '</span></div>';
    document.getElementById('mediaInfoModal').classList.add('show');
}

function showShortcuts() { closeAllMenus(); document.getElementById('shortcutsModal').classList.add('show'); }
function showAbout() { closeAllMenus(); document.getElementById('aboutModal').classList.add('show'); }
function closeModal(id) { document.getElementById(id).classList.remove('show'); }
function closeAllModals() { document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('show')); }
function minimizeApp() { if (window.electronAPI) window.electronAPI.minimize(); }
function maximizeApp() { if (window.electronAPI) window.electronAPI.maximize(); }
function closeApp() { if (window.electronAPI) window.electronAPI.close(); else window.close(); }

document.querySelectorAll('.modal-overlay').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m) m.classList.remove('show'); });
});

document.getElementById('urlInput').addEventListener('keydown', e => { if (e.key === 'Enter') loadURL(); });
