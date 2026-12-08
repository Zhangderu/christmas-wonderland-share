/**
 * 界面：上传 / 分享面板、礼物面板、首次引导、音乐、手势开关、快捷键、状态提示。
 */
import { STATE } from './config.js';
import { focusPhotoByIndex, photoCount } from './photos.js';
import { initGestures } from './gestures.js';
import { saveImage } from './capture.js';
import { isDemoMode } from './demo.js';
import { initMusic } from './music.js';
import {
    clearGiftPhotos,
    generateShare,
    handleGiftUpload,
    initGiftInput,
    isGiftActive,
    removeGiftPhoto,
    saveShareFile,
} from './gift.js';

const SEEN_KEY = 'christmas-wonderland:onboarded';

let statusEl = null;
let debugEl = null;
let onboardingEl = null;

export function initUI() {
    statusEl = document.getElementById('status-info');
    debugEl = document.getElementById('debug-info');
    onboardingEl = document.getElementById('onboarding');

    initMusic();
    initGiftInput();

    document.getElementById('file-input')?.addEventListener('change', handleGiftUpload);
    document.getElementById('folder-input')?.addEventListener('change', handleGiftUpload);

    document.getElementById('photo-gallery')?.addEventListener('click', (event) => {
        const remove = event.target.closest('[data-remove-photo]');
        if (remove) {
            removeGiftPhoto(Number(remove.dataset.removePhoto));
            return;
        }
        const thumb = event.target.closest('[data-focus-photo]');
        if (thumb) {
            const index = Number(thumb.dataset.focusPhoto);
            if (Number.isInteger(index) && focusPhotoByIndex(index)) {
                setStatus(`正在查看照片 ${index + 1}`);
            }
        }
    });

    document.getElementById('clear-photos-btn')?.addEventListener('click', () => {
        if (photoCount() && window.confirm('确定清空所有已上传的照片吗？')) {
            clearGiftPhotos();
        }
    });

    document.getElementById('save-btn')?.addEventListener('click', onSave);
    document.getElementById('help-btn')?.addEventListener('click', () => toggleOnboarding(true));
    document.getElementById('onboarding-close')?.addEventListener('click', () => toggleOnboarding(false));

    document.getElementById('share-link-btn')?.addEventListener('click', onShare);
    document.getElementById('copy-share-btn')?.addEventListener('click', copyShareUrl);
    document.getElementById('share-file-btn')?.addEventListener('click', () => {
        saveShareFile(document.getElementById('gift-title-input')?.value);
    });

    document.getElementById('camera-btn')?.addEventListener('click', (event) => startCamera(event.currentTarget));
    document.getElementById('gift-camera-btn')?.addEventListener('click', (event) => startCamera(event.currentTarget));

    window.addEventListener('keydown', onKeyDown);

    if (!isGiftActive() && !isDemoMode() && !hasSeenOnboarding()) toggleOnboarding(true);
}

/* ---------- 分享 ---------- */

async function onShare(event) {
    const button = event.currentTarget;
    const label = button.textContent;
    button.disabled = true;
    button.textContent = '生成中…';

    try {
        const title = document.getElementById('gift-title-input')?.value || '';
        const message = document.getElementById('gift-message-input')?.value || '';
        const result = await generateShare(title, message);

        const panel = document.getElementById('share-result');
        const urlInput = document.getElementById('share-url');
        if (!result.ok) {
            panel.hidden = false;
            urlInput.value = '';
            setHint(result.message, true);
            return;
        }

        panel.hidden = false;
        urlInput.value = result.url;
        setHint(
            result.long
                ? `链接较长（${Math.round(result.url.length / 1024)} KB），有些聊天软件会截断；建议点「下载分享页」发文件。`
                : '链接已生成，发给 TA 就可以啦！',
            result.long
        );
    } catch (err) {
        console.error('[ui] 生成分享链接失败', err);
        setHint('生成失败，请刷新后重试', true);
    } finally {
        button.textContent = label;
        button.disabled = false;
    }
}

async function copyShareUrl() {
    const input = document.getElementById('share-url');
    if (!input?.value) return;

    try {
        await navigator.clipboard.writeText(input.value);
        setHint('已复制，快去发给 TA 吧 💌');
    } catch {
        input.select();
        document.execCommand('copy');
        setHint('已复制');
    }
}

function setHint(text, permanent = false) {
    const hint = document.getElementById('share-hint');
    if (!hint) return;
    hint.textContent = text;
    hint.hidden = false;
    clearTimeout(setHint.timer);
    if (!permanent) setHint.timer = setTimeout(() => { hint.hidden = true; }, 4000);
}

/* ---------- 手势摄像头 ---------- */

async function startCamera(button) {
    if (button.disabled) return;
    const label = button.textContent;
    button.disabled = true;
    button.textContent = '加载手势模型…';

    const ok = await initGestures();
    button.textContent = ok ? '手势已开启 ✓' : '重试开启手势';
    button.disabled = ok;
    if (!ok) setTimeout(() => { button.textContent = label; }, 2500);
}

/* ---------- 保存画面 ---------- */

async function onSave(event) {
    const btn = event.currentTarget;
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Saving…';

    try {
        const ok = await saveImage();
        btn.textContent = ok ? 'Saved' : 'Failed';
    } catch (err) {
        console.error('[ui] 保存图片失败', err);
        btn.textContent = 'Failed';
    }

    setTimeout(() => {
        btn.textContent = label;
        btn.disabled = false;
    }, 1600);
}

/* ---------- 首次引导 ---------- */

function hasSeenOnboarding() {
    try {
        return localStorage.getItem(SEEN_KEY) === '1';
    } catch {
        return false;
    }
}

function toggleOnboarding(show) {
    if (!onboardingEl) return;
    onboardingEl.hidden = !show;
    if (show) return;
    try {
        localStorage.setItem(SEEN_KEY, '1');
    } catch { /* 隐私模式忽略 */ }
}

/* ---------- 快捷键 ---------- */

function onKeyDown(event) {
    if (event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (isDemoMode()) return;

    if (event.key === 'Escape') {
        toggleOnboarding(false);
        return;
    }

    switch (event.key.toLowerCase()) {
        case 'h':
            document.body.classList.toggle('ui-hidden-all');
            break;
        case 'd':
            document.body.classList.toggle('debug-visible');
            break;
        case 't':
            STATE.mode = 'TREE';
            STATE.focusTarget = null;
            break;
        case 's':
            STATE.mode = 'SCATTER';
            STATE.focusTarget = null;
            break;
    }
}

/* ---------- 状态显示 ---------- */

export function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
}

export function setDebug(text) {
    if (debugEl) debugEl.textContent = text;
}

export function hideLoader() {
    const loader = document.getElementById('loader');
    if (!loader) return;
    loader.style.opacity = '0';
    setTimeout(() => loader.remove(), 800);
}
