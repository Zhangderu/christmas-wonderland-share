<div align="center">

# 🎄 Christmas Wonderland

**把回忆挂上一棵会发光的圣诞树，做成一份可以隔空翻看的礼物。**

[**▶ 在线体验**](https://zhangderu.github.io/christmas-wonderland-share/) · [English](README.en.md)

[![Three.js](https://img.shields.io/badge/three.js-r160-000000?style=flat-square&logo=three.js&logoColor=white)](https://threejs.org/)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-hand%20tracking-00897b?style=flat-square)](https://developers.google.com/mediapipe)
[![License](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)

</div>

---

这是一个纯前端的圣诞礼物网页：上传照片、写一句想说的话，生成链接发给喜欢的人。对方打开后，能看到照片沿着粉紫色粒子圣诞树螺旋飘动，并用**手势或鼠标一张张翻看**。

不需要服务器，不需要注册，不需要构建步骤。

## 🎁 完整流程

1. **创建者上传照片**：点「选择照片」或「选择文件夹」，最多 8 张。照片只在本机压缩，不会传到任何服务器。
2. **写标题和留言**：比如「给我们的第一个圣诞」。
3. **点「生成分享链接」**：链接会出现在输入框里，点「复制链接」发给 TA。
4. **如果链接太长**：点「下载分享页」得到一个 HTML 小文件，把这个文件发给对方，双击即可自动打开礼物。
5. **对方打开礼物**：照片自动挂在树上并聚焦第一张，用手势、箭头、滑动或方向键翻看。

> 分享照片被压缩到长边 560px 的 JPEG，再 gzip + base64url 编码进 URL 的 `#gift=` 片段。这个片段不会发送给服务器。照片越多链接越长；聊天软件可能截断超长链接，此时请改用「下载分享页」。

## ✌️ 手势控制

页面打开时会自动尝试开启手势并弹出摄像头授权；也可以点「开启手势」/「📷 开启手势控制」重试。摄像头是可选项，拒绝授权也能正常浏览。

| 手势 | 效果 |
| --- | --- |
| ✊ 握拳 | 粒子聚合成圣诞树 |
| 🖐️ 张开手掌 | 粒子散开成旋转星云，彩带变成爱心；左右移动可转动视角 |
| ✌️ 比 V | **下一张照片** |
| 👍 伸拇指、其余收拢 | **上一张照片** |
| 🤏 捏合手指 | 重新把当前照片放大到眼前 |

识别用相对比例（以手腕到中指指根长度为基准），手离摄像头远近都能触发。阈值可在 `js/config.js` 的 `gestures` 中调整，按 `D` 查看实时数值。

## 🖱️ 鼠标 / 触摸 / 键盘

| 操作 | 效果 |
| --- | --- |
| 点击 `‹` / `›` 按钮 | 上一张 / 下一张 |
| 在画面上左右滑动 / 拖拽 | 上一张 / 下一张（横向位移超过 55px 才算） |
| `←` / `→` / 空格 | 上一张 / 下一张 |
| 拖拽旋转、滚轮缩放 | 调整视角（创建者模式） |
| `T` / `S` | 聚成树 / 散开 |
| `H` | 隐藏界面，方便截图 |
| `D` | 显示手势调试数值 |

## 🚀 本地运行

不要直接双击 `index.html`：项目用了 ES Modules，摄像头也要求 HTTPS 或 localhost。

```bash
cd ChristmasWonderland_V8
python3 -m http.server 8000
# 或者：npx http-server .
```

打开 <http://localhost:8000>。本地生成的分享链接会指向线上站点（在 `js/config.js` 的 `gift.canonicalUrl` 配置），确保发给别人能打开。

URL 参数：

| 参数 | 作用 |
| --- | --- |
| `?demo=1` | 自动循环演示，隐藏 UI |
| `?quality=high\|medium\|low` | 强制画质档位 |

## 📁 项目结构

```
index.html                页面入口（创建者面板 / 礼物面板）
css/style.css             样式
js/
  main.js                 启动与渲染主循环
  config.js               颜色、数量、画质、分享与手势参数
  scene.js                Three.js 场景 / Bloom / 鼠标控制
  tree.js                 粒子树、星星、金尘
  particle.js             粒子在树形 / 散开 / 聚焦间插值
  photos.js               照片纹理、螺旋排布、相册
  snow.js                 飘雪
  gift.js                 礼物模式：上传、翻页、分享生成
  share.js                照片压缩 + gzip/base64url 编解码 + 分享文件
  gestures.js             MediaPipe 手势识别
  ui.js                   按钮、引导层、快捷键、状态条
  capture.js              导出画面 PNG
  demo.js                 演示模式
  music.js                圣诞音乐播放器
  utils.js                工具函数
vendor/
  three/                  Three.js 核心与 5 个 addons（本地）
  mediapipe/              vision_bundle.mjs + hand_landmarker.task + wasm/（本地）
fonts/                    Cinzel 字体（本地）
images/                   可选的预置照片（manifest.json）
.github/workflows/        GitHub Pages 自动部署
```

依赖已全部本地化到 `vendor/`：Three.js 0.160、MediaPipe Tasks Vision 0.10、手势模型 `hand_landmarker.task`、WASM 运行时与 Cinzel 字体。页面不请求任何海外 CDN，国内可稳定加载手势（首次需从本站下载约 16MB 的手势模型与 WASM，之后走浏览器缓存）。

## 📄 License

MIT，见 [LICENSE](LICENSE)。
