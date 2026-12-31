# Apex Horizon — Browser Racing Game

A 3D racing game that runs directly in a modern desktop or mobile browser.

## Run locally

**Requirements:** Node.js 20.19+ or 22.12+ and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:3000`).

## Production build

```bash
npm run build
npm run preview
```

The production-ready static site is generated in `dist/`. It can be hosted on Vercel, Netlify, GitHub Pages (with base-path configuration if hosted under a repository subpath), or any static web host.

## Controls

- **W / Up Arrow:** accelerate
- **S / Down Arrow:** brake / reverse
- **A / Left Arrow:** steer left
- **D / Right Arrow:** steer right
- **Space:** handbrake
- **Shift:** nitro
- **C:** change camera
- **Esc:** pause / resume
- **R:** reset vehicle (when supported by the current screen)

Touch controls are available on touch-screen devices.

## Performance

The game uses Three.js/WebGL. A browser with WebGL2 support and updated graphics drivers is recommended. If the game detects software rendering, it automatically reduces rendering quality to keep the game usable. For integrated graphics, start with the Performance or Balanced graphics setting.

## Notes

- Player profile and settings are stored locally in the browser.
- No API key or backend server is required for the racing game.
- The game is client-side; `dist/` is the deployable website output.
