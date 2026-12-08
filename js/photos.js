/**
 * 照片：加载、做成金框拍立得、沿树身螺旋排布。
 */
import * as THREE from 'three';
import { CONFIG, STATE } from './config.js';
import { mainGroup } from './scene.js';
import { Particle, particleSystem } from './particle.js';
import { createPlaceholderTexture } from './utils.js';

/**
 * 黄金角。照片沿螺旋排布时只按高度算角度会退化：
 * 当照片数正好是 loops 的倍数（例如 3 张 / 3 圈），每张相差整圈，
 * 结果所有照片叠在同一条竖线上。叠加黄金角可以保证任意数量都均匀散开。
 */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const photoMeshGroup = new THREE.Group();
const textureLoader = new THREE.TextureLoader();

// 框体几何/材质共享，每张照片只新建一个平面
const FRAME_GEO = new THREE.BoxGeometry(1.32, 1.32, 0.045);
const FRAME_MAT = new THREE.MeshStandardMaterial({
    color: 0xe8a9ff,
    metalness: 0.35,
    roughness: 0.28,
    emissive: 0x6b2c91,
    emissiveIntensity: 0.28,
});

let layoutQueued = false;

function updatePhotoCountLabel() {
    const el = document.getElementById('photo-count');
    if (el) {
        el.textContent = `PHOTOS ${photoCount()} / ${CONFIG.photos.maxCount}`;
    }
}

export function initPhotos() {
    mainGroup.add(photoMeshGroup);
    updatePhotoCountLabel();
    renderPhotoGallery();
}

export function photoCount() {
    return photoMeshGroup.children.length;
}

/**
 * 启动时加载照片。
 *
 * 旧版本会盲扫 `./images/(1..200).jpg`，失败再试 `.png` —— 每次打开页面最多
 * 400 个 404，控制台和 Network 面板直接被刷满。现在改成读一个可选的
 * manifest.json：文件不存在就静默回退到示例图。
 */
export async function loadInitialPhotos() {
    const local = await readManifest();

    if (local.length) {
        await Promise.all(local.map((name) => loadPhoto(`./images/${name}`)));
    } else {
        await Promise.all(CONFIG.preload.fallbackImages.map((url) => loadPhoto(url)));
    }

    // 一张都没加载成功（离线、或者外链图床挂了）就用本地生成的占位图兜底
    if (photoCount() === 0) {
        console.info('[tree] 未加载到任何照片，已挂上占位图。把照片放进 ./images/ 并列进 manifest.json 即可替换。');
        for (let i = 0; i < CONFIG.photos.placeholderCount; i++) {
            addPhotoToScene(createPlaceholderTexture(i));
        }
    }
}

async function readManifest() {
    try {
        const res = await fetch(CONFIG.preload.manifest, { cache: 'no-cache' });
        if (!res.ok) return [];
        const list = await res.json();
        return Array.isArray(list) ? list.filter((n) => typeof n === 'string') : [];
    } catch {
        // 没有 manifest 是完全正常的情况，不值得打扰用户
        return [];
    }
}

/** 加载一张图；无论成功失败都 resolve，这样调用方可以等「全部尝试完毕」。 */
function loadPhoto(url) {
    return new Promise((resolve) => {
        textureLoader.load(
            url,
            (texture) => {
                texture.colorSpace = THREE.SRGBColorSpace;
                addPhotoToScene(texture);
                resolve(true);
            },
            undefined,
            () => {
                console.warn(`[tree] 照片加载失败：${url}`);
                resolve(false);
            }
        );
    });
}

export function addPhotoToScene(texture) {
    if (photoCount() >= CONFIG.photos.maxCount) {
        texture.dispose();
        return false;
    }

    // 按原图比例缩放，长边固定 1.2，避免照片被拉变形
    let width = 1.05;
    let height = 1.05;
    if (texture.image) {
        const aspect = texture.image.width / texture.image.height;
        if (aspect > 1) height = width / aspect;
        else width = height * aspect;
    }

    const frame = new THREE.Mesh(FRAME_GEO, FRAME_MAT);
    frame.scale.set(width / 1.05, height / 1.05, 1);

    const photo = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })
    );
    photo.position.z = 0.04;

    const group = new THREE.Group();
    group.add(frame, photo);
    group.scale.setScalar(0.85);

    photoMeshGroup.add(group);
    particleSystem.push(new Particle(group, 'PHOTO'));
    updatePhotoCountLabel();
    renderPhotoGallery();

    queueLayout();
    return true;
}

/**
 * 沿树的锥面把照片排成螺旋。
 * 每加一张就重排一次是 O(n²)，所以合并到下一个微任务里只跑一次。
 */
function queueLayout() {
    if (layoutQueued) return;
    layoutQueued = true;
    queueMicrotask(() => {
        layoutQueued = false;
        updatePhotoLayout();
    });
}

export function updatePhotoLayout() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    if (!photos.length) return;

    const fullH = CONFIG.particles.treeHeight;
    const h = fullH * 0.9;
    const stepY = h / photos.length;

    photos.forEach((p, i) => {
        const y = -h / 2 + stepY * i + stepY / 2;
        const normalizedH = (y + fullH / 2) / fullH;

        // 比树身半径再外扩 3，让照片浮在装饰物外面
        const r = Math.max(CONFIG.particles.treeRadius * (1.0 - normalizedH) * 0.82, 0.65) + 0.30;
        const angle = normalizedH * Math.PI * 2 * CONFIG.photos.loops + i * GOLDEN_ANGLE;

        p.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    });
}

/** 从分享链接里的 data URL 恢复一张照片。 */
export function addPhotoFromDataUrl(dataUrl) {
    return new Promise((resolve) => {
        textureLoader.load(
            dataUrl,
            (texture) => {
                texture.colorSpace = THREE.SRGBColorSpace;
                resolve(addPhotoToScene(texture));
            },
            undefined,
            () => {
                console.warn('[tree] 分享照片加载失败');
                resolve(false);
            }
        );
    });
}

/** 从照片 Group 中找到独立照片平面，不释放共享相框资源。 */
function getPhotoPlane(group) {
    return group.children.find(
        (child) => child.isMesh && child.material && child.material.map
    );
}

/** 删除单张照片，并释放它独占的 GPU 资源。 */
export function removePhoto(index) {
    const groups = [...photoMeshGroup.children];
    const group = groups[index];

    if (!group) return false;

    if (STATE.focusTarget === group) {
        STATE.focusTarget = null;
        STATE.mode = 'TREE';
    }

    const particleIndex = particleSystem.findIndex(
        (particle) => particle.type === 'PHOTO' && particle.mesh === group
    );

    if (particleIndex !== -1) {
        particleSystem.splice(particleIndex, 1);
    }

    const photo = getPhotoPlane(group);

    if (photo) {
        if (photo.geometry) photo.geometry.dispose();

        if (Array.isArray(photo.material)) {
            photo.material.forEach((material) => {
                if (material.map) material.map.dispose();
                material.dispose();
            });
        } else {
            if (photo.material.map) photo.material.map.dispose();
            photo.material.dispose();
        }
    }

    photoMeshGroup.remove(group);

    updatePhotoCountLabel();
    queueLayout();
    renderPhotoGallery();

    return true;
}

/** 清空所有照片。 */
export function clearPhotos() {
    for (let i = photoMeshGroup.children.length - 1; i >= 0; i--) {
        removePhoto(i);
    }

    STATE.focusTarget = null;
    STATE.mode = 'TREE';

    updatePhotoCountLabel();
    renderPhotoGallery();
}

/** 生成本地缩略图，不上传照片到外部服务器。 */
function makePhotoThumbnail(group) {
    const photo = getPhotoPlane(group);
    const image = photo?.material?.map?.image;

    if (!image) return '';

    try {
        const canvas = document.createElement('canvas');
        canvas.width = 120;
        canvas.height = 120;

        const ctx = canvas.getContext('2d');
        const iw = image.naturalWidth || image.videoWidth || image.width;
        const ih = image.naturalHeight || image.videoHeight || image.height;

        if (!iw || !ih) return '';

        const scale = Math.max(120 / iw, 120 / ih);
        const w = iw * scale;
        const h = ih * scale;

        ctx.drawImage(image, (120 - w) / 2, (120 - h) / 2, w, h);
        return canvas.toDataURL('image/jpeg', 0.78);
    } catch (err) {
        console.warn('[tree] 缩略图生成失败', err);
        return '';
    }
}

/** 刷新照片管理面板。 */
export function renderPhotoGallery() {
    const gallery = document.getElementById('photo-gallery');
    if (!gallery) return;

    gallery.replaceChildren();

    const groups = [...photoMeshGroup.children];

    groups.forEach((group, index) => {
        const item = document.createElement('div');
        item.className = 'photo-gallery-item';

        const thumb = document.createElement('img');
        thumb.className = 'photo-gallery-thumb';
        thumb.alt = `Photo ${index + 1}`;
        thumb.src = makePhotoThumbnail(group);
        thumb.dataset.focusPhoto = String(index);
        thumb.title = '点击放大照片';

        const number = document.createElement('span');
        number.className = 'photo-gallery-number';
        number.textContent = String(index + 1).padStart(2, '0');

        const remove = document.createElement('button');
        remove.className = 'photo-gallery-remove';
        remove.type = 'button';
        remove.textContent = '×';
        remove.title = `删除照片 ${index + 1}`;
        remove.dataset.removePhoto = String(index);

        item.append(thumb, number, remove);
        gallery.appendChild(item);
    });

    const count = document.getElementById('photo-count');
    if (count) {
        count.textContent =
            `PHOTOS ${groups.length} / ${CONFIG.photos.maxCount}`;
    }
}


/** 点击缩略图时，将对应照片送到镜头前。 */
export function focusPhotoByIndex(index) {
    const groups = [...photoMeshGroup.children];
    const group = groups[index];

    if (!group) return false;

    STATE.focusTarget = group;
    STATE.mode = 'FOCUS';
    return true;
}
