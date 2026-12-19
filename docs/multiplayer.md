# Multiplayer extension

The Multiplayer extension adds room-based online and LAN multiplayer to the TurboWarp clone.

## Blocks

- Connect to a WebSocket server and join a room.
- Disconnect and check connection status.
- Read your player ID and room player count.
- Synchronize your X/Y position.
- Publish and read per-player shared variables.
- Broadcast a message or send one to a specific player.
- React to message, player-join, and player-leave events.

Player IDs are unique for each connection. Use the player ID reporter to address another player; do not use display names as IDs.

## Hosted server

The relay is deployable as a Render web service:

1. Push this repository to GitHub.
2. In Render, choose **New → Blueprint** and select this repository.
3. Render reads `render.yaml` and creates the `turbowarp-multiplayer` service.
4. Copy the service URL and use `wss://YOUR-SERVICE.onrender.com/ws` in the extension's connect block.

The Render service plan is set to Starter so it can keep persistent WebSocket connections. Hosting is not provisioned automatically by the desktop app; the repository owner must create the service in their hosting account.

## LAN server

From the repository root:

```sh
cd multiplayer-server
npm install
npm start
```

Connect clients on the same network to `ws://HOST-LAN-IP:3000/ws`. Allow TCP port 3000 through the host firewall. For a public internet server, use HTTPS/WSS through a hosting provider or reverse proxy; do not expose an unencrypted ws:// endpoint to the public internet.

## Protocol and limits

- WebSocket endpoint: `/ws`; health endpoint: `/health`.
- Default room capacity: 12 players (configurable with `MAX_ROOM_SIZE`, hard cap 32).
- Message payload limit: 16 KiB; server rate limit: 80 messages per 10 seconds per connection.
- Room IDs are limited to letters, numbers, underscores, and hyphens.
- Position and variable updates are relayed to other players in the same room.

## Security notes

This first version is an open relay: room IDs are not passwords, there is no account system, and anyone who knows a room ID can join it. Do not send private information. For public deployment, add room passwords or signed room tokens, abuse monitoring, and persistent moderation controls before using it with untrusted users.
