<div align="center">

# 🎄 Christmas Wonderland

**Turn your photos into a glowing Christmas tree gift someone can flip through with gestures.**

[**Live demo**](https://zhangderu.github.io/christmas-wonderland-share/) · [中文](README.md)

</div>

---

A 100% front-end Christmas card. Upload up to 8 photos, write a note, generate a link, and send it to someone special. They get a pink/purple particle tree with polaroid-style photos, and can browse them with hand gestures or a mouse. No backend, no sign-up, no build step.

## How it works

1. Pick photos (files or a whole folder). They are compressed locally — never uploaded to a server.
2. Add a title and a short message.
3. Click **Generate share link** and copy it. If the link is too long for your chat app, click **Download share page** to get a tiny self-opening HTML file instead.
4. The recipient opens the gift. Photos are encoded into the URL fragment (`#gift=`), decoded in the browser, and placed back on the tree.

## Controls

| Gesture | Action |
| --- | --- |
| ✊ Fist | Gather particles into the tree |
| 🖐 Open palm | Scatter into a nebula and morph the ribbon into a heart; move sideways to rotate |
| ✌️ V sign | **Next photo** |
| 👍 Thumb up | **Previous photo** |
| 🤏 Pinch | Focus the current photo |

Mouse / touch: click the arrow buttons, swipe left/right, or use `←` / `→` / space. `T` / `S` switch shape, `H` hides the UI, `D` shows gesture debug values. Camera access is optional.

## Run locally

ES Modules and camera access require a local server:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Stack

Three.js 0.160 + MediaPipe Tasks Vision 0.10 and the hand-landmarker model are all vendored locally under `vendor/` — no overseas CDN requests, so gesture control works reliably in mainland China. Plain ES Modules, no bundler. MIT licensed.
