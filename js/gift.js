/**
 * 礼物模式：创建者上传照片并生成分享内容；接收方打开链接后用鼠标 / 触摸 / 手势翻看。
 */
import { CONFIG } from './config.js';
import {
    addPhotoFromDataUrl,
    clearPhotos,
    focusPhotoByIndex,
    photoCount,
    removePhoto as removePhotoFromScene,
    renderPhotoGallery,
} from './photos.js';
import {
    buildShareUrl,
    compressImageFile,
    downloadShareFile,
    isGiftLink,
    makeShareToken,
    readGiftFromHash,
} from './share.js';

const state = {
    active: false,
    uploaded: [],
    title: 'Merry Christmas',
    message: '',
    index: 0,
    lastNav: 0,
    currentUrl: '',
};

export function isGiftActive() {
    return state.active;
}

export function giftPhotoIndex() {
    return state.index;
}

export function uploadedPhotoCount() {
    return state.uploaded.length;
}

/** 启动时调用：如果当前 URL 带 #gift=，就把照片恢复进 3D 场景。 */
export async function initGift() {
    if (!isGiftLink()) return false;

    let gift;
    try {
        gift = await readGiftFromHash();
    } catch (err) {
        showGiftError(err.message || '礼物链接无法解析');
        return false;
    }

    state.active = true;
    state.title = gift.title;
    state.message = gift.message;

    for (const src of gift.photos) {
        await addPhotoFromDataUrl(src);
    }

    if (!photoCount()) {
        showGiftError('礼物中没有可显示的照片');
        return false;
    }

    document.body.classList.add('gift-mode');
    const panel = document.getElementById('gift-panel');
    if (panel) panel.hidden = false;
    document.getElementById('gift-title').textContent = state.title;
    document.getElementById('gift-message').textContent = state.message ||
        '有些回忆，想一张一张讲给你听。';

    showPhoto(0, true);
    updateHud();
    renderPhotoGallery();
    return true;
}

/** 翻到指定照片。force=true 用于首次进入，忽略防抖。 */
export function showPhoto(index, force = false) {
    const total = photoCount();
    if (!total) return;

    const now = performance.now();
    if (!force && now - state.lastNav < 260) return;
    state.lastNav = now;

    state.index = ((index % total) + total) % total;
    focusPhotoByIndex(state.index);
    updateHud();
}

export function nextPhoto() {
    showPhoto(state.index + 1);
}

export function prevPhoto() {
    showPhoto(state.index - 1);
}

/** 捏合手势在礼物模式下重新聚焦当前照片。 */
export function focusCurrentPhoto() {
    if (!photoCount()) return;
    focusPhotoByIndex(state.index);
    updateHud();
}

function updateHud() {
    const counter = document.getElementById('gift-counter');
    if (counter) {
        counter.textContent = `${String(state.index + 1).padStart(2, '0')} / ${String(photoCount()).padStart(2, '0')}`;
    }
    const label = document.getElementById('photo-count');
    if (label) label.textContent = `PHOTOS ${photoCount()} / ${CONFIG.photos.maxCount}`;
}

/** 创建者上传：压缩后同时挂到树上、留一份用于生成分享链接。 */
export async function handleGiftUpload(event) {
    const input = event.target;
    const files = Array.from(input.files || []).filter((file) => file.type.startsWith('image/'));
    input.value = '';

    if (!files.length) return;

    const room = CONFIG.gift.maxPhotos - state.uploaded.length;
    if (room <= 0) {
        setHint(`最多只能放 ${CONFIG.gift.maxPhotos} 张照片哦`);
        return;
    }

    setHint(`正在处理 ${Math.min(files.length, room)} 张照片…`);

    let added = 0;
    for (const file of files.slice(0, room)) {
        try {
            const dataUrl = await compressImageFile(file);
            if (await addPhotoFromDataUrl(dataUrl)) {
                state.uploaded.push(dataUrl);
                added++;
            }
        } catch (err) {
            console.warn('[gift] 图片处理失败', err);
        }
    }

    renderPhotoGallery();
    updateHud();
    setHint(added
        ? `已添加 ${added} 张，最多 ${CONFIG.gift.maxPhotos} 张`
        : '没读到图片，换一张试试');
}

export function removeGiftPhoto(index) {
    const removed = removePhotoFromScene(index);
    if (!removed) return false;

    state.uploaded.splice(index, 1);
    state.index = 0;
    updateHud();
    return true;
}

export function clearGiftPhotos() {
    clearPhotos();
    state.uploaded = [];
    state.index = 0;
    state.currentUrl = '';
    renderPhotoGallery();
    updateHud();
    const result = document.getElementById('share-result');
    if (result) result.hidden = true;
}

/** 根据当前上传的照片生成分享链接。 */
export async function generateShare(title, message) {
    state.title = (title || 'Merry Christmas').trim() || 'Merry Christmas';
    state.message = (message || '').trim();

    if (!state.uploaded.length) {
        return { ok: false, message: '请先上传至少一张照片' };
    }

    const token = await makeShareToken({
        title: state.title,
        message: state.message,
        photos: state.uploaded,
    });
    state.currentUrl = buildShareUrl(token);
    return { ok: true, url: state.currentUrl, long: state.currentUrl.length > CONFIG.gift.warnLinkLength };
}

export function saveShareFile(title) {
    if (!state.currentUrl) {
        setHint('请先点「生成分享链接」');
        return false;
    }
    downloadShareFile(state.currentUrl, title || state.title);
    return true;
}

/** 键盘、鼠标拖拽和触摸滑动翻页。由 ui.js 在启动时绑定一次。 */
export function initGiftInput() {
    document.getElementById('gift-next')?.addEventListener('click', () => nextPhoto());
    document.getElementById('gift-prev')?.addEventListener('click', () => prevPhoto());

    const canvasWrap = document.getElementById('canvas-container');
    let startX = 0;
    let startY = 0;
    let tracking = false;

    canvasWrap?.addEventListener('pointerdown', (event) => {
        if (!state.active || event.button !== 0) return;
        startX = event.clientX;
        startY = event.clientY;
        tracking = true;
    });

    canvasWrap?.addEventListener('pointerup', (event) => {
        if (!tracking) return;
        tracking = false;
        const dx = event.clientX - startX;
        const dy = event.clientY - startY;
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            if (dx < 0) nextPhoto();
            else prevPhoto();
        }
    });

    canvasWrap?.addEventListener('pointercancel', () => { tracking = false; });

    window.addEventListener('keydown', (event) => {
        if (!state.active) return;
        if (event.target instanceof HTMLInputElement ||
            event.target instanceof HTMLTextAreaElement) return;
        if (event.key === 'ArrowLeft') prevPhoto();
        else if (event.key === 'ArrowRight' || event.key === ' ') {
            event.preventDefault();
            nextPhoto();
        }
    });
}

function setHint(text) {
    const hint = document.getElementById('share-hint');
    if (!hint) return;
    hint.textContent = text;
    hint.hidden = false;
    clearTimeout(setHint.timer);
    setHint.timer = setTimeout(() => { hint.hidden = true; }, 3500);
}

function showGiftError(message) {
    document.body.classList.add('gift-mode', 'gift-error');
    const panel = document.getElementById('gift-panel');
    if (panel) panel.hidden = false;
    const error = document.getElementById('gift-error');
    if (error) {
        error.hidden = false;
        error.textContent = `🎄 ${message}`;
    }
    const loader = document.getElementById('loader');
    if (loader) loader.remove();
}
