/**
 * 入口：搭好 3D 场景 →（如果是礼物链接）恢复照片 → 绑定 UI → 开始渲染。
 */
import { CONFIG, STATE, applyQuality } from './config.js';
import { initScene, composer, controls, mainGroup, clock } from './scene.js';
import { createTree, createDust, updateStar, updateFoliageMode, updateRibbon } from './tree.js';
import { createSnow, updateSnow } from './snow.js';
import { initPhotos, loadInitialPhotos } from './photos.js';
import { updateParticles } from './particle.js';
import { initUI } from './ui.js';
import { initGestures } from './gestures.js';
import { initGift, isGiftActive } from './gift.js';
import { initDemo, updateDemo } from './demo.js';
import { particleSystem } from './particle.js';

async function boot() {
    const tier = applyQuality();
    console.info(
        `[tree] 画质档位：${tier}（装饰物 ${CONFIG.particles.count} / 金尘 ${CONFIG.particles.dustCount} / 雪花 ${CONFIG.particles.snowCount}）`
    );

    initDemo(pickRandomPhoto);

    initScene();
    createTree();
    createDust();
    createSnow();
    initPhotos();

    // 收到礼物时，先把链接里的照片挂回树上，再初始化界面
    const isGift = await initGift();

    initUI();

    // 像原项目一样自动尝试开启手势（浏览器会弹授权框）；
    // 被拒绝 / 没摄像头时会给出可见提示，按钮仍可重试。绝不阻塞首屏渲染。
    initGestures();

    // 先让画面动起来
    animate();
    hideLoader();

    if (!isGift) loadInitialPhotos();
}

function pickRandomPhoto() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    return photos.length ? photos[Math.floor(Math.random() * photos.length)].mesh : null;
}

function animate() {
    requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.1);

    updateDemo(dt, pickRandomPhoto);
    updateRotation(dt);

    mainGroup.updateMatrixWorld(true);
    updateParticles(dt, STATE.mode, STATE.focusTarget);
    updateRibbon(dt);
    updateSnow(dt);
    updateStar();
    updateFoliageMode(STATE.mode);

    controls.update();
    composer.render();
}

function updateRotation(dt) {
    if (STATE.mode === 'SCATTER' && STATE.hand.detected) {
        const targetY = STATE.hand.x * Math.PI * 0.9;
        const targetX = STATE.hand.y * Math.PI * 0.25;
        STATE.rotation.y += (targetY - STATE.rotation.y) * 3.0 * dt;
        STATE.rotation.x += (targetX - STATE.rotation.x) * 3.0 * dt;
    } else if (!STATE.userControllingCamera) {
        const spin = isGiftActive() ? 0.06 : (STATE.mode === 'TREE' ? 0.3 : 0.1);
        STATE.rotation.y += spin * dt;
        if (STATE.mode === 'TREE') {
            STATE.rotation.x += (0 - STATE.rotation.x) * 2.0 * dt;
        }
    }

    mainGroup.rotation.y = STATE.rotation.y;
    mainGroup.rotation.x = STATE.rotation.x;
}

function hideLoader() {
    const loader = document.getElementById('loader');
    if (!loader) return;
    loader.style.opacity = '0';
    setTimeout(() => loader.remove(), 800);
}

boot();
