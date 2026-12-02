//audio playback waveform and the result button.
const get = id => document.getElementById(id);
const audio = get('audio');
const fileInput = get('audioFile');
const seek = get('seek');
const play = get('playBtn');
const stop = get('stopBtn');
const result = get('resultBtn');
const upload = get('uploadBtn');
let audioUrl = '';
let loading = false;

// Send the summary status to the small React component.
function setSummaryStatus(message) {
    const status = get('react-status');
    status.dataset.message = message;
    window.dispatchEvent(new CustomEvent('summary-status', { detail: message }));
}

function formatTime(seconds) {
    if (!Number.isFinite(seconds)) return '00:00';
    const minutes = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return String(minutes).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
}

// Decode the file locally to draw its actual amplitude, not a sample animation.
async function drawWaveform(file) {
    const context = new (window.AudioContext || window.webkitAudioContext)();
    try {
        const buffer = await context.decodeAudioData(await file.arrayBuffer());
        const samples = buffer.getChannelData(0);
        const step = Math.ceil(samples.length / 200);
        let path = '';
        for (let i = 0; i < 200; i++) {
            let peak = 0;
            for (let j = i * step; j < Math.min((i + 1) * step, samples.length); j++) {
                peak = Math.max(peak, Math.abs(samples[j]));
            }
            const x = i * 4 + 2;
            const height = Math.max(1, Math.min(70, peak * 70));
            path += `M ${x} ${75 - height} V ${75 + height} `;
        }
        get('wavePath').setAttribute('d', path);
    } finally {
        await context.close();
    }
}

function updatePlayer() {
    const ready = !loading && Number.isFinite(audio.duration) && audio.duration > 0 && !audio.error;
    play.disabled = stop.disabled = seek.disabled = result.disabled = !ready;
    get('elapsed').textContent = formatTime(audio.currentTime);
    get('duration').textContent = formatTime(audio.duration);
    seek.max = ready ? audio.duration : 1;
    seek.value = audio.currentTime || 0;
    play.textContent = audio.paused ? '▶ Play' : 'Ⅱ Pause';
    get('playerStatus').textContent = loading ? 'Loading audio' : ready ? (audio.paused ? 'Ready' : 'Playing') : 'Waiting for audio';
    const x = ready ? audio.currentTime / audio.duration * 800 : 0;
    get('cursor').setAttribute('x1', x);
    get('cursor').setAttribute('x2', x);
    get('cursor').setAttribute('visibility', ready ? 'visible' : 'hidden');
}

upload.onclick = async function () {
    const file = fileInput.files[0];
    if (!file) {
        get('status').textContent = 'Please choose an audio file first.';
        return;
    }
    loading = true;
    upload.disabled = fileInput.disabled = true;
    upload.textContent = 'Loading...';
    audio.pause();
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl = URL.createObjectURL(file);
    get('wavePath').setAttribute('d', '');
    get('fileName').textContent = file.name;
    get('resultDetails').hidden = true;
    setSummaryStatus('Waiting for result');
    get('summaryText').textContent = 'Click View Result to open the summary section.';
    audio.src = audioUrl;
    get('status').textContent = 'Loading audio...';
    updatePlayer();
    try {
        await drawWaveform(file);
        get('status').textContent = 'Audio loaded successfully.';
    } catch (error) {
        get('status').textContent = 'Waveform unavailable. Try a WAV or MP3 recording.';
    } finally {
        loading = false;
        upload.disabled = fileInput.disabled = false;
        upload.textContent = 'Upload';
        if (audio.error) get('status').textContent = 'Cannot play this file. Choose another audio file.';
        updatePlayer();
    }
};

play.onclick = async function () {
    if (!audio.paused) audio.pause();
    else {
        try { await audio.play(); }
        catch (error) { get('status').textContent = 'Audio playback failed.'; }
    }
};
stop.onclick = function () { audio.pause(); audio.currentTime = 0; updatePlayer(); };
seek.oninput = function () { audio.currentTime = Number(seek.value); updatePlayer(); };
['loadedmetadata', 'durationchange', 'timeupdate', 'play', 'pause', 'ended'].forEach(event => {
    audio.addEventListener(event, updatePlayer);
});
audio.addEventListener('error', () => {
    get('status').textContent = 'Cannot play this file. Choose another audio file.';
    updatePlayer();
});

result.onclick = function () {
    get('resultFile').textContent = get('fileName').textContent;
    get('resultDuration').textContent = formatTime(audio.duration);
    get('resultDetails').hidden = false;
    setSummaryStatus('Result viewed — NLP pending');
    get('summaryText').textContent = 'Pending';
    get('summary-heading').scrollIntoView({ block: 'nearest' });
};
