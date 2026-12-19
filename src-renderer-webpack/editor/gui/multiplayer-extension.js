/*
 * Multiplayer extension for the TurboWarp Studio desktop build.
 * Uses a WebSocket relay; the relay never executes project code.
 */
class MultiplayerExtension {
    constructor (runtime) {
        this.runtime = runtime;
        this.socket = null;
        this.playerId = '';
        this._roomId = '';
        this.players = new Map();
        this.variables = new Map();
        this._lastMessage = '';
        this.lastSender = '';
        this.lastError = '';
        this.pendingJoin = null;
    }

    getInfo () {
        return {
            id: 'multiplayer',
            name: 'Multiplayer',
            color1: '#2878D0',
            color2: '#1D5FAE',
            color3: '#174B8A',
            blocks: [
                {
                    opcode: 'connect',
                    blockType: 'command',
                    text: 'connect to [SERVER] room [ROOM] as [NAME]',
                    arguments: {
                        SERVER: {type: 'string', defaultValue: 'wss://your-server.onrender.com/ws'},
                        ROOM: {type: 'string', defaultValue: 'lobby'},
                        NAME: {type: 'string', defaultValue: 'Player'}
                    }
                },
                {opcode: 'disconnect', blockType: 'command', text: 'disconnect'},
                {opcode: 'connected', blockType: 'Boolean', text: 'connected?'},
                {opcode: 'myId', blockType: 'reporter', text: 'my player ID'},
                {opcode: 'roomId', blockType: 'reporter', text: 'room ID'},
                {opcode: 'playerCount', blockType: 'reporter', text: 'players in room'},
                {
                    opcode: 'playerIdAt',
                    blockType: 'reporter',
                    text: 'player ID at [INDEX]',
                    arguments: {INDEX: {type: 'number', defaultValue: 1}}
                },
                {
                    opcode: 'playerNameAt',
                    blockType: 'reporter',
                    text: 'player name at [INDEX]',
                    arguments: {INDEX: {type: 'number', defaultValue: 1}}
                },
                {
                    opcode: 'setPosition',
                    blockType: 'command',
                    text: 'set my position x: [X] y: [Y]',
                    arguments: {
                        X: {type: 'number', defaultValue: 0},
                        Y: {type: 'number', defaultValue: 0}
                    }
                },
                {
                    opcode: 'playerX',
                    blockType: 'reporter',
                    text: 'player [PLAYER] x',
                    arguments: {PLAYER: {type: 'string', defaultValue: ''}}
                },
                {
                    opcode: 'playerY',
                    blockType: 'reporter',
                    text: 'player [PLAYER] y',
                    arguments: {PLAYER: {type: 'string', defaultValue: ''}}
                },
                {
                    opcode: 'setVariable',
                    blockType: 'command',
                    text: 'set shared variable [KEY] to [VALUE]',
                    arguments: {
                        KEY: {type: 'string', defaultValue: 'score'},
                        VALUE: {type: 'string', defaultValue: '0'}
                    }
                },
                {
                    opcode: 'getVariable',
                    blockType: 'reporter',
                    text: 'player [PLAYER] variable [KEY]',
                    arguments: {
                        PLAYER: {type: 'string', defaultValue: ''},
                        KEY: {type: 'string', defaultValue: 'score'}
                    }
                },
                {
                    opcode: 'broadcastMessage',
                    blockType: 'command',
                    text: 'send message to everyone [MESSAGE]',
                    arguments: {MESSAGE: {type: 'string', defaultValue: 'Hello!'}}
                },
                {
                    opcode: 'sendToPlayer',
                    blockType: 'command',
                    text: 'send [MESSAGE] to player [PLAYER]',
                    arguments: {
                        MESSAGE: {type: 'string', defaultValue: 'Hello!'},
                        PLAYER: {type: 'string', defaultValue: ''}
                    }
                },
                {opcode: 'lastMessage', blockType: 'reporter', text: 'last message'},
                {opcode: 'lastSender', blockType: 'reporter', text: 'last message sender'},
                {
                    opcode: 'whenMessageReceived',
                    blockType: 'hat',
                    text: 'when multiplayer message received',
                    isEdgeActivated: false
                },
                {
                    opcode: 'whenPlayerJoined',
                    blockType: 'hat',
                    text: 'when a player joins',
                    isEdgeActivated: false
                },
                {
                    opcode: 'whenPlayerLeft',
                    blockType: 'hat',
                    text: 'when a player leaves',
                    isEdgeActivated: false
                },
                {opcode: 'lastError', blockType: 'reporter', text: 'multiplayer error'}
            ]
        };
    }

    _send (payload) {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
            return false;
        }
        this.socket.send(JSON.stringify(payload));
        return true;
    }

    connect (args) {
        const url = String(args.SERVER || '').trim();
        const room = String(args.ROOM || '').trim();
        const name = String(args.NAME || 'Player').trim();
        if (!/^wss?:\/\//i.test(url)) {
            this.lastError = 'Server address must start with ws:// or wss://';
            return Promise.resolve();
        }
        if (!room) {
            this.lastError = 'Room ID cannot be empty';
            return Promise.resolve();
        }

        this.disconnect();
        this.lastError = '';
        this.players.clear();

        return new Promise(resolve => {
            let settled = false;
            const finish = () => {
                if (!settled) {
                    settled = true;
                    resolve();
                }
            };

            try {
                const socket = new WebSocket(url);
                this.socket = socket;
                const timeout = setTimeout(() => {
                    this.lastError = 'Connection timed out';
                    try { socket.close(); } catch (e) {}
                    finish();
                }, 10000);

                socket.addEventListener('open', () => {
                    socket.send(JSON.stringify({type: 'join', room, name}));
                });

                socket.addEventListener('message', event => {
                    let data;
                    try {
                        data = JSON.parse(event.data);
                    } catch (e) {
                        return;
                    }
                    this._handleMessage(data);
                    if (data.type === 'joined' || data.type === 'error') {
                        clearTimeout(timeout);
                        finish();
                    }
                });

                socket.addEventListener('error', () => {
                    this.lastError = 'Could not connect to multiplayer server';
                    clearTimeout(timeout);
                    finish();
                });

                socket.addEventListener('close', () => {
                    clearTimeout(timeout);
                    if (this.socket === socket) {
                        this.socket = null;
                        this.playerId = '';
                        this._roomId = '';
                        this.players.clear();
                    }
                    finish();
                });
            } catch (error) {
                this.lastError = String(error.message || error);
                finish();
            }
        });
    }

    _handleMessage (data) {
        switch (data.type) {
        case 'joined':
            this.playerId = data.playerId;
            this._roomId = data.room;
            this.players.clear();
            (data.players || []).forEach(player => this.players.set(player.id, player));
            break;
        case 'players':
            this.players.clear();
            (data.players || []).forEach(player => this.players.set(player.id, player));
            break;
        case 'player_joined':
            this.players.set(data.player.id, data.player);
            this.runtime.startHats('multiplayer_whenPlayerJoined');
            break;
        case 'player_left':
            this.players.delete(data.playerId);
            this.runtime.startHats('multiplayer_whenPlayerLeft');
            break;
        case 'position':
            if (this.players.has(data.playerId)) {
                Object.assign(this.players.get(data.playerId), {x: data.x, y: data.y});
            }
            break;
        case 'variable':
            this.variables.set(data.playerId + ':' + data.key, data.value);
            break;
        case 'message':
            this._lastMessage = data.message;
            this.lastSender = data.from;
            this.runtime.startHats('multiplayer_whenMessageReceived');
            break;
        case 'error':
            this.lastError = String(data.message || 'Server error');
            break;
        }
    }

    disconnect () {
        if (this.socket) {
            const socket = this.socket;
            this.socket = null;
            socket.close();
        }
        this.playerId = '';
        this._roomId = '';
        this.players.clear();
    }

    connected () {
        return !!this.socket && this.socket.readyState === WebSocket.OPEN && !!this.playerId;
    }

    myId () {
        return this.playerId;
    }

    roomId () {
        return this._roomId;
    }

    playerCount () {
        return this.players.size;
    }

    playerIdAt (args) {
        const player = Array.from(this.players.values())[Math.floor(Number(args.INDEX)) - 1];
        return player ? player.id : '';
    }

    playerNameAt (args) {
        const player = Array.from(this.players.values())[Math.floor(Number(args.INDEX)) - 1];
        return player ? player.name : '';
    }

    setPosition (args) {
        this._send({type: 'position', x: Number(args.X) || 0, y: Number(args.Y) || 0});
    }

    playerX (args) {
        const player = this.players.get(String(args.PLAYER));
        return player ? Number(player.x) || 0 : 0;
    }

    playerY (args) {
        const player = this.players.get(String(args.PLAYER));
        return player ? Number(player.y) || 0 : 0;
    }

    setVariable (args) {
        this._send({
            type: 'variable',
            key: String(args.KEY).slice(0, 40),
            value: String(args.VALUE).slice(0, 500)
        });
    }

    getVariable (args) {
        return this.variables.get(String(args.PLAYER) + ':' + String(args.KEY)) || '';
    }

    broadcastMessage (args) {
        this._send({type: 'broadcast', message: String(args.MESSAGE).slice(0, 1000)});
    }

    sendToPlayer (args) {
        this._send({
            type: 'direct',
            playerId: String(args.PLAYER),
            message: String(args.MESSAGE).slice(0, 1000)
        });
    }

    lastMessage () {
        return this._lastMessage;
    }

    lastSender () {
        return this.lastSender;
    }

    lastError () {
        return this.lastError;
    }

    whenMessageReceived () {
        return true;
    }

    whenPlayerJoined () {
        return true;
    }

    whenPlayerLeft () {
        return true;
    }
}

module.exports = MultiplayerExtension;
