# TurboWarp Multiplayer

Load `multiplayer.js` in TurboWarp using **Add Extension → Custom Extension → Load from URL**. The extension requires the companion WebSocket relay server in `multiplayer-server/`.

For LAN, run the server locally and use `ws://COMPUTER-LAN-IP:3000/ws`. For hosted play, deploy the repository service with Render and use `wss://YOUR-SERVICE.onrender.com/ws`.

The relay is a prototype: room IDs are public, there are no accounts or moderation, and messages are not encrypted end-to-end. Do not use it for private data or production-critical games.
