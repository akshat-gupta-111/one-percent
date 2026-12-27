# 1%

Everything you own is about to die. You are the plug.

A one-finger 3D arcade game. Spin around the charging cable, dodge the notifications, get the battery from 1% to 100%. Then charge something bigger.

- **Tiny.** No 3D library and no audio files. About 17 KB of gzipped JavaScript plus two subset fonts.
- **Fast.** Hand-written WebGL2 with instancing: three draw calls a frame. Resolution adapts if a device can't keep up.
- **Fair.** A bot with limited sight and keyboard-speed steering plays every device in the test suite, so tracks are always beatable.

```bash
npm install
npm run dev      # http://localhost:5199
npm test         # bot plays 720 runs
npm run build
```

Add `?bot` to the URL to watch it play itself.

`src/sim.ts` is the whole game with no browser code in it. `src/view.ts` turns that state into instances, `src/gl.ts` draws them, `src/audio.ts` synthesises the sound.
