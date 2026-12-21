# Clui

A browser image editor: background removal (Poof.bg), Pexels backgrounds, filters,
crop, colour wheel, text with animate.style motion, shapes, layers, undo, download.

`public/` is the app. `api/` is the backend (Vercel Functions) that holds the API keys.

## Deploy on Vercel (free Hobby plan, for personal, non-commercial use)
1. Sign in at https://vercel.com with GitHub, choose **Add New > Project**, import `Clui`.
2. Leave the framework preset as **Other** and the build settings empty.
3. Under **Environment Variables** add:
   - `POOF_API_KEY`: your Poof.bg key
   - `PEXELS_API_KEY`: your Pexels key
   - `CLUI_ACCESS_CODE`: a password you invent (12+ characters)
4. Press **Deploy**. Every later push to `main` redeploys automatically.

Changed a variable later? Redeploy for it to take effect.

## Run locally (Node 20.12+)
Copy `.env.example` to `.env`, fill it in, then `npm run dev` and open http://localhost:8000.

## Notes
- Removing a background asks for the access code, so visitors cannot spend your credits.
- Pexels search is open to anyone who visits the site.
- Text motion is an on-screen preview. Downloads (PNG, JPG, WebP) are still images.
- Photos larger than 2400 px on the long side are scaled down when opened.
- Shortcuts: Ctrl+Z / Ctrl+Y, Delete, arrow keys. Shift + corner drag stretches a shape.
- Palette: https://coolors.co/palette/264653-2a9d8f-e9c46a-f4a261-e76f51
