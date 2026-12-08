/**
 * V8.7 Gesture Controller
 * TREE / SCATTER / FOCUS / V-next
 */
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { CONFIG, STATE } from './config.js';
import { particleSystem } from './particle.js';
import { setStatus, setDebug, showToast } from './ui.js';
import {
    focusCurrentPhoto as focusGiftPhoto,
    isGiftActive,
    nextPhoto as nextGiftPhoto,
    prevPhoto as prevGiftPhoto,
} from './gift.js';

// 本地资源：不依赖海外 CDN，国内可稳定加载。
// 用 import.meta.url 解析，确保在任何部署子路径下都能找到 vendor 目录。
const WASM_PATH = new URL('../vendor/mediapipe/wasm', import.meta.url).href;
const MODEL_PATH = new URL('../vendor/mediapipe/hand_landmarker.task', import.meta.url).href;

const MODE_LABEL = {
    TREE: '✊ 握拳 · 聚成圣诞树',
    SCATTER: '🖐 张开 · 散开粒子，彩带变爱心',
    FOCUS: '🤏 捏合 · 看照片',
    THUMB_UP: '👍 · 上一张',
};

const CONFIRM_FRAMES = 4;
const ERROR_LIMIT = 30;

let handLandmarker = null;
let video = null;
let lastVideoTime = -1;
let consecutiveErrors = 0;

let candidateGesture = null;
let candidateFrames = 0;
let neutralFrames = 0;
let activeGesture = null;
let selectedPhotoIndex = 0;
let cameraStarting = false;
let cameraStarted = false;
let predictionStarted = false;

function getPhotos() {
    return particleSystem.filter(p => p.type === 'PHOTO');
}

function focusPhoto(index) {
    const photos = getPhotos();

    if (!photos.length) {
        STATE.focusTarget = null;
        STATE.mode = 'TREE';
        setStatus('请先上传照片');
        return false;
    }

    selectedPhotoIndex =
        ((index % photos.length) + photos.length) % photos.length;

    STATE.focusTarget = photos[selectedPhotoIndex].mesh;
    STATE.mode = 'FOCUS';

    setStatus(`照片 ${selectedPhotoIndex + 1} / ${photos.length}`);
    return true;
}

function nextPhoto() {
    const photos = getPhotos();

    if (!photos.length) {
        setStatus('请先上传照片');
        return;
    }

    focusPhoto(selectedPhotoIndex + 1);
    setStatus(`✌️ 下一张 · ${selectedPhotoIndex + 1} / ${photos.length}`);
}

/** 创建者模式的上一张（礼物模式走 gift.js 的 prevGiftPhoto）。 */
function prevPhoto() {
    const photos = getPhotos();

    if (!photos.length) {
        setStatus('请先上传照片');
        return;
    }

    focusPhoto(selectedPhotoIndex - 1);
    setStatus(`👍 上一张 · ${selectedPhotoIndex + 1} / ${photos.length}`);
}

/** 两个入口按钮（创建者 / 礼物面板）的状态一起更新。 */
function setGestureButton(text, busy = false) {
    for (const id of ['camera-btn', 'gift-camera-btn']) {
        const button = document.getElementById(id);
        if (!button) continue;
        button.textContent = text;
        button.disabled = busy;
    }
}

/** 失败也要让用户看见原因，而不是把预览框一藏了之。 */
function fail(message) {
    cameraStarting = false;
    predictionStarted = false;
    document.body.classList.remove('gestures-on', 'gestures-running');
    setStatus(message);
    showToast(message, 6500);
    setGestureButton('重试开启手势', false);
}

function withTimeout(promise, milliseconds, message) {
    return Promise.race([
        promise,
        new Promise((_, reject) =>
            setTimeout(() => reject(new Error(message)), milliseconds)
        ),
    ]);
}

/** loadeddata 可能在模型下载期间就触发，这里保证识别循环只启动一次。 */
function startPrediction() {
    // 模型没就绪时先不启动循环；模型加载完会用 readyState 再补一次调用。
    if (predictionStarted || !handLandmarker) return;
    predictionStarted = true;
    document.body.classList.add('gestures-running');
    predictWebcam();
}

export async function initGestures() {
    if (cameraStarted) return true;
    if (cameraStarting) return false;
    cameraStarting = true;

    video = document.getElementById('webcam');

    // 先申请摄像头：权限被拒时立刻给反馈，不要先花十几秒下载模型
    if (!navigator.mediaDevices?.getUserMedia) {
        fail('浏览器不支持摄像头 · 鼠标和方向键仍可切换照片');
        return false;
    }

    setGestureButton('请求摄像头权限…', true);
    setStatus('正在请求摄像头权限…');

    let stream;
    try {
        stream = await withTimeout(
            navigator.mediaDevices.getUserMedia({
                video: {
                    width: { ideal: 640 },
                    height: { ideal: 480 },
                    frameRate: { ideal: 30 },
                },
            }),
            15000,
            '摄像头授权等待超时'
        );
    } catch (err) {
        console.warn('[tree] Camera unavailable:', err);
        const message = err.name === 'NotAllowedError'
            ? '摄像头权限被拒绝，请在浏览器地址栏放行后点这里重试'
            : `摄像头不可用：${err.message || err.name || '未知错误'}`;
        fail(message);
        return false;
    }

    // 先挂监听再赋 srcObject：否则 loadeddata 可能在模型下载时偷偷触发，
    // 后面再补监听就永远不会调用识别循环。
    predictionStarted = false;
    document.body.classList.remove('gestures-running');
    video.addEventListener('loadeddata', startPrediction, { once: true });
    video.srcObject = stream;
    setGestureButton('加载手势模型…', true);
    setStatus('摄像头已连接，正在加载手势模型…');

    try {
        const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
        handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
                modelAssetPath: MODEL_PATH,
                delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numHands: 1,
        });
    } catch (err) {
        console.warn('[tree] MediaPipe model failed:', err);
        video.removeEventListener('loadeddata', startPrediction);
        stream.getTracks().forEach((track) => track.stop());
        video.srcObject = null;
        predictionStarted = false;
        fail('手势模型加载失败，请检查网络后重试 · 鼠标仍可操作');
        return false;
    }

    // 若事件在模型加载期间已经来过，这里补一次启动；否则交给上面的监听。
    if (video.readyState >= 2) startPrediction();

    setStatus('✊ 树 · 🖐 爱心星云 · ✌️ 下一张 · 👍 上一张');
    cameraStarted = true;
    cameraStarting = false;
    document.body.classList.add('gestures-on');
    setGestureButton('手势已开启 ✓', false);
    showToast('手势已开启：✊ 握拳成树 · 🖐 张手散开变爱心 · ✌️ 下一张 · 👍 上一张', 5000);
    return true;
}

function predictWebcam() {
    requestAnimationFrame(predictWebcam);

    if (!handLandmarker || video.currentTime === lastVideoTime) return;

    lastVideoTime = video.currentTime;

    try {
        processGestures(
            handLandmarker.detectForVideo(video, performance.now())
        );
        consecutiveErrors = 0;
    } catch (err) {
        if (++consecutiveErrors === ERROR_LIMIT) {
            console.warn('[tree] Gesture detection failed:', err);
            setStatus('手势识别异常 · 鼠标仍可操作');
        }
    }
}

/** 👍：拇指伸出，其余四指收拢。 */
function thumbUpGesture(lm, handSize) {
    const wrist = lm[0];
    const tip = lm[4];
    const ip = lm[3];
    const mcp = lm[2];

    const distTip = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
    const distIp = Math.hypot(ip.x - wrist.x, ip.y - wrist.y);
    const distMcp = Math.hypot(mcp.x - wrist.x, mcp.y - wrist.y);

    // 拇指伸出的判定以“指尖比指根离掌根更远”的相对距离为主，
    // 不再强制 tip.y < mcp.y，手横过来或略微倾斜也能识别。
    const thumbExtended =
        distTip > distIp * 1.04 &&
        distTip > distMcp * 1.10 &&
        (tip.y < mcp.y - 0.005 || distTip > distMcp * 1.22);

    const tips = [lm[8], lm[12], lm[16], lm[20]];
    const avgTipDist = tips.reduce(
        (sum, t) => sum + Math.hypot(t.x - wrist.x, t.y - wrist.y), 0
    ) / tips.length;

    return thumbExtended && avgTipDist / handSize < CONFIG.gestures.fistExtensionRatio;
}

/** 单指是否伸直：用指尖到掌根距离 / 中指根部到掌根距离的相对比例，
 *  不依赖绝对 y 方向，手横过来、侧对摄像头也能识别。 */
function fingerExtendedRatio(lm, tip, pip, mcp) {
    const wrist = lm[0];
    const tipDist = Math.hypot(lm[tip].x - wrist.x, lm[tip].y - wrist.y);
    const pipDist = Math.hypot(lm[pip].x - wrist.x, lm[pip].y - wrist.y);
    const mcpDist = Math.hypot(lm[mcp].x - wrist.x, lm[mcp].y - wrist.y);
    if (mcpDist < 1e-6) return 0;
    return (tipDist + pipDist) / (2 * mcpDist);
}

function classifyGesture(lm, handSize) {
    const wrist = lm[0];

    const indexR = fingerExtendedRatio(lm, 8, 6, 5);
    const middleR = fingerExtendedRatio(lm, 12, 10, 9);
    const ringR = fingerExtendedRatio(lm, 16, 14, 13);
    const pinkyR = fingerExtendedRatio(lm, 20, 18, 17);

    const tips = [lm[8], lm[12], lm[16], lm[20]];

    const avgTipDist = tips.reduce((sum, t) => {
        return sum + Math.hypot(
            t.x - wrist.x,
            t.y - wrist.y
        );
    }, 0) / tips.length;

    const extensionRatio = avgTipDist / handSize;

    const pinchRatio = Math.hypot(
        lm[4].x - lm[8].x,
        lm[4].y - lm[8].y
    ) / handSize;

    const g = CONFIG.gestures;

    // 👍 要排在握拳前面：两者都是四指收拢，靠拇指区分
    if (thumbUpGesture(lm, handSize)) return 'THUMB_UP';

    // V字：食指、中指明显伸直，无名指、小指明显收拢。
    // 用相对比例判定，容忍手指不完全竖直；阈值留余量，比 V 更容易触发。
    if (indexR > 1.35 && middleR > 1.35 && ringR < 1.28 && pinkyR < 1.28) {
        return 'V';
    }

    // 优先握拳，再识别捏合和张手
    if (extensionRatio < g.fistExtensionRatio) {
        return 'TREE';
    }

    if (pinchRatio < g.pinchRatio) {
        return 'PINCH';
    }

    if (extensionRatio > g.openExtensionRatio) {
        return 'SCATTER';
    }

    return null;
}

function applyGesture(gesture) {
    switch (gesture) {
        case 'TREE':
            STATE.mode = 'TREE';
            STATE.focusTarget = null;
            setStatus(MODE_LABEL.TREE);
            break;

        case 'SCATTER':
            STATE.mode = 'SCATTER';
            STATE.focusTarget = null;
            setStatus(MODE_LABEL.SCATTER);
            break;

        case 'PINCH':
            if (isGiftActive()) focusGiftPhoto();
            else focusPhoto(selectedPhotoIndex);
            break;

        case 'V':
            if (isGiftActive()) {
                nextGiftPhoto();
                setStatus('✌️ 下一张');
            } else {
                nextPhoto();
            }
            break;

        case 'THUMB_UP':
            if (isGiftActive()) {
                prevGiftPhoto();
                setStatus('👍 上一张');
            } else {
                prevPhoto();
            }
            break;
    }
}

function processGestures(result) {
    if (!result.landmarks?.length) {
        STATE.hand.detected = false;

        if (!isGiftActive() && activeGesture === 'PINCH' && STATE.mode === 'FOCUS') {
            STATE.mode = 'TREE';
            STATE.focusTarget = null;
            setStatus(MODE_LABEL.TREE);
        }

        candidateGesture = null;
        candidateFrames = 0;
        neutralFrames = 0;
        activeGesture = null;
        setStatus('未检测到手');
        setDebug('—');
        return;
    }

    const lm = result.landmarks[0];
    const wrist = lm[0];
    const middleMCP = lm[9];

    const handSize = Math.hypot(
        middleMCP.x - wrist.x,
        middleMCP.y - wrist.y
    );

    if (handSize < CONFIG.gestures.minHandSize) {
        STATE.hand.detected = false;
        return;
    }

    STATE.hand.detected = true;

    STATE.hand.x = -(middleMCP.x - 0.5) * 2;
    STATE.hand.y = (middleMCP.y - 0.5) * 2;

    const pinchRatio = Math.hypot(
        lm[4].x - lm[8].x,
        lm[4].y - lm[8].y
    ) / handSize;

    const gesture = classifyGesture(lm, handSize);

    setDebug(
        `gesture ${gesture || 'NEUTRAL'} · pinch ${pinchRatio.toFixed(2)}`
    );

    // 中立状态相当于释放手势，允许下一次V字触发
    if (!gesture) {
        candidateGesture = null;
        candidateFrames = 0;
        neutralFrames++;

        if (neutralFrames >= CONFIRM_FRAMES) {
            if (!isGiftActive() && activeGesture === 'PINCH' && STATE.mode === 'FOCUS') {
                STATE.mode = 'TREE';
                STATE.focusTarget = null;
                setStatus(MODE_LABEL.TREE);
            }

            activeGesture = null;
        }
        return;
    }

    neutralFrames = 0;

    if (gesture === candidateGesture) {
        candidateFrames++;
    } else {
        candidateGesture = gesture;
        candidateFrames = 1;
    }

    if (candidateFrames < CONFIRM_FRAMES) return;

    // 同一手势保持期间只执行一次
    if (gesture === activeGesture) return;

    activeGesture = gesture;
    applyGesture(gesture);
}
