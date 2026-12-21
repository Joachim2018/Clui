# Clui

A browser image editor: background removal (Poof.bg), Pexels backgrounds, filters,
crop, colour wheel, text with animate.style motion, shapes, layers, undo, download.

## Run
1. Copy `config.example.js` to `config.js` and add your Poof.bg and Pexels keys.
2. Open `index.html` in Chrome, Edge, Firefox or Safari (internet needed).
3. If Remove background or Pexels says it cannot reach the service, install Node 18+, then:
       node server.js
   and open http://localhost:8000

## Keys
They go in `config.js`, which git ignores. Anyone with that file, or with access to a hosted copy, can use them.
Before putting Clui online, move the keys to a protected server (server.js only answers
your own machine) and generate new ones.

## Notes
- Text motion is an on-screen preview. Downloads (PNG, JPG, WebP) are still images.
- Photos larger than 2400 px on the long side are scaled down when opened.
- Shortcuts: Ctrl+Z / Ctrl+Y, Delete, arrow keys. Shift + corner drag stretches a shape.
- Palette: https://coolors.co/palette/264653-2a9d8f-e9c46a-f4a261-e76f51
