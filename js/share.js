/**
 * 分享数据编解码。
 *
 * 站点是纯静态的（GitHub Pages），所以照片不走服务器：上传时在浏览器里压缩，
 * 再把「标题 + 留言 + 照片 data URL」序列化、gzip、base64url，塞进 URL 的 #gift= 里。
 * 片段（hash）不会发给服务器，长辈/朋友点开链接即可看到完整礼物。
 *
 * 如果链接被聊天软件截断，可以改用 downloadShareFile() 生成一个自动跳转的
 * HTML 小文件，直接把文件发过去更可靠。
 */
import { CONFIG } from './config.js';

const HASH_KEY = '#gift=';
const CHUNK = 0x8000;

export function isGiftLink() {
    return location.hash.startsWith(HASH_KEY);
}

/** 把用户填写的内容和压缩后的照片编码成 URL 片段 token。 */
export async function makeShareToken({ title, message, photos }) {
    const payload = {
        v: 1,
        t: String(title || 'Merry Christmas').slice(0, 40),
        m: String(message || '').slice(0, 160),
        p: photos.slice(0, CONFIG.gift.maxPhotos),
    };

    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let output = bytes;
    let tag = 'r';

    if (typeof CompressionStream === 'function') {
        try {
            const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
            output = new Uint8Array(await new Response(stream).arrayBuffer());
            tag = 'g';
        } catch (err) {
            console.warn('[share] gzip 失败，改用原始数据', err);
            output = bytes;
            tag = 'r';
        }
    }

    return tag + encodeBase64Url(output);
}

/** 解析 URL 片段；格式不对时抛出可读错误。 */
export async function readGiftFromHash(hash = location.hash) {
    if (!hash.startsWith(HASH_KEY)) return null;

    const token = decodeURIComponent(hash.slice(HASH_KEY.length));
    const tag = token.slice(0, 1);
    let bytes = decodeBase64Url(token.slice(1));

    if (tag === 'g') {
        if (typeof DecompressionStream !== 'function') {
            throw new Error('当前浏览器无法解压这条链接，请让对方改用「下载分享页」');
        }
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    } else if (tag !== 'r') {
        throw new Error('分享链接格式不正确');
    }

    let data;
    try {
        data = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
        throw new Error('分享链接内容已损坏');
    }

    if (!data || !Array.isArray(data.p)) {
        throw new Error('分享链接里没有照片');
    }

    const photos = data.p.filter(
        (item) => typeof item === 'string' && item.startsWith('data:image/')
    ).slice(0, CONFIG.photos.maxCount);

    if (!photos.length) throw new Error('分享链接里没有可显示的照片');

    return {
        title: typeof data.t === 'string' ? data.t.slice(0, 40) : 'Merry Christmas',
        message: typeof data.m === 'string' ? data.m.slice(0, 160) : '',
        photos,
    };
}

/** 本地开发时指向线上地址，线上则直接用当前站点地址。 */
export function buildShareUrl(token) {
    const local = location.protocol === 'file:' ||
        location.hostname === 'localhost' ||
        location.hostname === '127.0.0.1';
    const base = local
        ? CONFIG.gift.canonicalUrl.replace(/\/$/, '')
        : location.origin + location.pathname.replace(/\/$/, '');
    return `${base}${HASH_KEY}${token}`;
}

/** 把选中的图片压成适合放进链接的 JPEG data URL。 */
export function compressImageFile(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const image = new Image();

        image.onload = () => {
            try {
                const maxSide = Math.max(image.naturalWidth, image.naturalHeight);
                const scale = Math.min(1, CONFIG.gift.imageMaxSide / maxSide);
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
                canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

                const ctx = canvas.getContext('2d');
                // 透明 PNG 直接转 JPEG 会变黑，先垫一层白底
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

                resolve(canvas.toDataURL('image/jpeg', CONFIG.gift.imageQuality));
            } catch (err) {
                reject(err);
            } finally {
                URL.revokeObjectURL(url);
            }
        };

        image.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error(`无法读取图片：${file.name}`));
        };

        image.src = url;
    });
}

/**
 * 生成一个很小的 HTML 文件，双击即可跳转到带礼物的页面。
 * 聊天软件发文件比发超长链接可靠得多。
 */
export function downloadShareFile(url, title) {
    const safeUrl = escapeAttr(url);
    const safeTitle = escapeHtml(title || 'Merry Christmas');
    const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0;url=${safeUrl}">
<title>${safeTitle} · 圣诞礼物</title>
<style>
  body{min-height:100vh;margin:0;display:flex;align-items:center;justify-content:center;
    background:radial-gradient(circle at 50% 30%,#24304d,#050d1a 70%);
    color:#f6e7c1;font:16px/1.8 system-ui,sans-serif;text-align:center;padding:24px}
  a{color:#ffd97a}
</style>
</head>
<body>
  <div>
    <div style="font-size:44px">🎄</div>
    <p>正在打开你的圣诞礼物…</p>
    <p><a href="${safeUrl}">如果没有自动跳转，点这里</a></p>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = `${safeTitle.replace(/[\\/:*?"<>|]/g, '_')}-圣诞礼物.html`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
}

function encodeBase64Url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += CHUNK) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(text) {
    const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
}

function escapeAttr(text) {
    return escapeHtml(text);
}
