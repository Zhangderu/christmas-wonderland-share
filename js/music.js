/**
 * 圣诞音乐：用 Web Audio 现场合成《Jingle Bells》片段，不需要外部音频文件。
 * 只在用户点击按钮后启动，符合浏览器自动播放策略。
 */
const STORAGE_KEY = 'cw-music-volume';

const NOTES = {
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00,
    A4: 440.00, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99,
};

// [音名, 拍数]，一段约 8 秒的旋律，循环播放
const MELODY = [
    ['E5', .5], ['E5', .5], ['E5', 1],
    ['E5', .5], ['E5', .5], ['E5', 1],
    ['E5', .5], ['G5', .5], ['C4', .75], ['D4', .25], ['E5', 2],
    ['F5', .5], ['F5', .5], ['F5', .75], ['F5', .25],
    ['F5', .5], ['E5', .5], ['E5', .5], ['E5', .25], ['E5', .25],
    ['E5', .5], ['D5', .5], ['D5', .5], ['E5', .5], ['D4', 1], ['G4', 1],
];

const BEAT = 0.36;

let audioContext = null;
let master = null;
let timer = null;
let activeNodes = [];
let volume = 0.25;

export function initMusic() {
    if (document.getElementById('cw-music-player')) return;

    try {
        volume = Number(localStorage.getItem(STORAGE_KEY)) / 100 || 0.25;
    } catch { /* 隐私模式忽略 */ }
    volume = Math.max(0, Math.min(1, volume));

    const style = document.createElement('style');
    style.textContent = `
      #cw-music-player {
        position: fixed; right: 24px; bottom: 24px; z-index: 10000;
        display: flex; align-items: center; gap: 10px; padding: 10px 14px;
        border: 1px solid rgba(220,185,255,.4); border-radius: 14px;
        background: rgba(12,19,38,.94); color: #f5e8ff;
        box-shadow: 0 5px 28px rgba(0,0,0,.35); backdrop-filter: blur(14px);
        font: 12px system-ui, sans-serif;
      }
      #cw-music-player button {
        border: 0; background: none; color: #f4d8ff; cursor: pointer; font-size: 22px;
      }
      #cw-music-player button:hover { color: #fff; }
      #cw-music-player .cw-label { letter-spacing: 1.2px; white-space: nowrap; }
      #cw-music-player input { width: 80px; accent-color: #d9a8ff; cursor: pointer; }
      #cw-music-player .cw-status { color: #cbb8dc; font-size: 10px; min-width: 42px; }
      @media (max-width: 520px) {
        #cw-music-player { right: 12px; bottom: 12px; gap: 6px; padding: 8px; }
        #cw-music-player input { width: 50px; }
        #cw-music-player .cw-label { display: none; }
      }
    `;
    document.head.appendChild(style);

    const panel = document.createElement('div');
    panel.id = 'cw-music-player';
    panel.innerHTML = `
      <button id="cw-music-toggle" type="button" aria-label="播放音乐" title="播放 Jingle Bells">🔔</button>
      <span class="cw-label">JINGLE BELLS</span>
      <span class="cw-status" id="cw-music-status">READY</span>
      <input id="cw-music-volume" type="range" min="0" max="100"
             value="${Math.round(volume * 100)}" aria-label="音乐音量">
    `;
    document.body.appendChild(panel);

    const toggle = panel.querySelector('#cw-music-toggle');
    const slider = panel.querySelector('#cw-music-volume');
    const status = panel.querySelector('#cw-music-status');

    slider.addEventListener('input', () => {
        volume = Number(slider.value) / 100;
        if (master) master.gain.setTargetAtTime(volume, audioContext.currentTime, 0.03);
        try { localStorage.setItem(STORAGE_KEY, String(Math.round(volume * 100))); } catch { /* 忽略 */ }
    });

    toggle.addEventListener('click', async () => {
        if (timer) {
            stop();
            status.textContent = 'PAUSED';
            toggle.textContent = '🔔';
            toggle.setAttribute('aria-label', '播放音乐');
            return;
        }

        try {
            if (!audioContext) {
                audioContext = new (window.AudioContext || window.webkitAudioContext)();
                master = audioContext.createGain();
                master.gain.value = volume;
                master.connect(audioContext.destination);
            }
            await audioContext.resume();
            schedule();
            status.textContent = 'PLAYING';
            toggle.textContent = '🎵';
            toggle.setAttribute('aria-label', '暂停音乐');
        } catch (err) {
            status.textContent = 'ERROR';
            console.error('[music] 播放失败:', err);
        }
    });
}

function schedule() {
    if (!audioContext) return;

    const start = audioContext.currentTime + 0.08;
    let cursor = 0;

    for (const [name, beats] of MELODY) {
        const duration = beats * BEAT;
        playNote(NOTES[name], start + cursor, duration * 0.88);
        cursor += duration;
    }

    // 两小节后的休止，让循环不那么赶
    const loopLength = cursor + 0.8;
    timer = setTimeout(() => {
        timer = null;
        if (audioContext?.state === 'running') schedule();
    }, loopLength * 1000);
}

function playNote(frequency, at, duration) {
    const oscillator = audioContext.createOscillator();
    const envelope = audioContext.createGain();

    oscillator.type = 'triangle';
    oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(0.22, at + 0.025);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);

    oscillator.connect(envelope);
    envelope.connect(master);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.02);

    activeNodes.push(oscillator);
    oscillator.onended = () => {
        activeNodes = activeNodes.filter((node) => node !== oscillator);
        oscillator.disconnect();
        envelope.disconnect();
    };
}

function stop() {
    clearTimeout(timer);
    timer = null;
    for (const node of activeNodes) {
        try { node.stop(); } catch { /* 已经结束 */ }
    }
    activeNodes = [];
}
