/**
 * Clean zero-dependency RFC 6455 WebSocket Server implementation.
 * Supports HTTP Upgrade handshake, 7-bit / 16-bit / 64-bit frame lengths,
 * client frame unmasking, fragmented continuation frames, Ping/Pong, and Close frames.
 */
import { createHash, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const DEFAULT_MAX_PAYLOAD = 16 * 1024 * 1024; // 16 MiB

export const OPCODES = {
  CONTINUATION: 0x0,
  TEXT: 0x1,
  BINARY: 0x2,
  CLOSE: 0x8,
  PING: 0x9,
  PONG: 0x0a,
};

export function computeAcceptKey(secWebSocketKey) {
  return createHash('sha1')
    .update(`${String(secWebSocketKey).trim()}${WS_GUID}`, 'utf8')
    .digest('base64');
}

/**
 * Encode an unmasked server-to-client RFC 6455 frame.
 */
export function encodeFrame(opcode, payload = Buffer.alloc(0), fin = true) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  const len = body.length;
  const firstByte = (fin ? 0x80 : 0x00) | (opcode & 0x0f);

  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = firstByte;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = firstByte;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = firstByte;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return len === 0 ? header : Buffer.concat([header, body]);
}

/**
 * Encode a masked client-to-server RFC 6455 frame (useful for tests & WS clients).
 */
export function encodeClientFrame(opcode, payload = Buffer.alloc(0), fin = true, maskKey = null) {
  const raw = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  const len = raw.length;
  const mask = Buffer.isBuffer(maskKey) && maskKey.length === 4 ? maskKey : randomBytes(4);
  const firstByte = (fin ? 0x80 : 0x00) | (opcode & 0x0f);

  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(6);
    header[0] = firstByte;
    header[1] = 0x80 | len;
    mask.copy(header, 2);
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(8);
    header[0] = firstByte;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
    mask.copy(header, 4);
  } else {
    header = Buffer.allocUnsafe(14);
    header[0] = firstByte;
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
    mask.copy(header, 10);
  }

  const maskedBody = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i += 1) {
    maskedBody[i] = raw[i] ^ mask[i & 3];
  }
  return len === 0 ? header : Buffer.concat([header, maskedBody]);
}

export function unmaskPayload(buffer, mask) {
  const out = Buffer.allocUnsafe(buffer.length);
  for (let i = 0; i < buffer.length; i += 1) {
    out[i] = buffer[i] ^ mask[i & 3];
  }
  return out;
}

/**
 * Streaming RFC 6455 frame parser handling arbitrary TCP chunk boundaries,
 * 7-bit / 16-bit / 64-bit lengths, masking, and fragmented continuation frames.
 */
export class FrameParser {
  constructor(options = {}) {
    this.maxPayloadBytes = Number.isInteger(options.maxPayloadBytes) && options.maxPayloadBytes > 0
      ? options.maxPayloadBytes
      : DEFAULT_MAX_PAYLOAD;
    this.requireMask = options.requireMask !== false;
    this.buffer = Buffer.alloc(0);
    this.fragmentOpcode = null;
    this.fragments = [];
    this.fragmentBytes = 0;
  }

  push(chunk) {
    if (!chunk || chunk.length === 0) return [];
    this.buffer = this.buffer.length === 0 ? Buffer.from(chunk) : Buffer.concat([this.buffer, chunk]);
    const events = [];

    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = Boolean(b0 & 0x80);
      const rsv = b0 & 0x70;
      const opcode = b0 & 0x0f;
      const masked = Boolean(b1 & 0x80);
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (rsv !== 0) {
        const err = new Error('RSV bits are not supported without negotiated extensions.');
        err.wsCloseCode = 1002;
        throw err;
      }

      if (this.requireMask && !masked) {
        const err = new Error('Client frames must be masked per RFC 6455.');
        err.wsCloseCode = 1002;
        throw err;
      }

      if (payloadLen === 126) {
        if (this.buffer.length < 4) break;
        payloadLen = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) break;
        const bigLen = this.buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(this.maxPayloadBytes)) {
          const err = new Error(`Frame payload exceeds maximum allowed size (${this.maxPayloadBytes} bytes).`);
          err.wsCloseCode = 1009;
          throw err;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > this.maxPayloadBytes) {
        const err = new Error(`Frame payload exceeds maximum allowed size (${this.maxPayloadBytes} bytes).`);
        err.wsCloseCode = 1009;
        throw err;
      }

      const maskLen = masked ? 4 : 0;
      const totalFrameLen = offset + maskLen + payloadLen;
      if (this.buffer.length < totalFrameLen) break;

      let payload;
      if (masked) {
        const mask = this.buffer.subarray(offset, offset + 4);
        const encrypted = this.buffer.subarray(offset + 4, totalFrameLen);
        payload = unmaskPayload(encrypted, mask);
      } else {
        payload = Buffer.from(this.buffer.subarray(offset, totalFrameLen));
      }

      this.buffer = this.buffer.subarray(totalFrameLen);

      // Control frames (0x8..0xF) must not be fragmented and must have payload <= 125
      if (opcode >= 0x08) {
        if (!fin || payloadLen > 125) {
          const err = new Error('Invalid control frame.');
          err.wsCloseCode = 1002;
          throw err;
        }
        if (opcode === OPCODES.CLOSE) {
          let code = 1005;
          let reason = '';
          if (payload.length === 1) {
            const err = new Error('Invalid 1-byte close frame payload.');
            err.wsCloseCode = 1002;
            throw err;
          }
          if (payload.length >= 2) {
            code = payload.readUInt16BE(0);
            reason = payload.subarray(2).toString('utf8');
          }
          events.push({ type: 'close', code, reason });
        } else if (opcode === OPCODES.PING) {
          events.push({ type: 'ping', data: payload });
        } else if (opcode === OPCODES.PONG) {
          events.push({ type: 'pong', data: payload });
        } else {
          const err = new Error(`Unsupported control opcode: ${opcode}`);
          err.wsCloseCode = 1002;
          throw err;
        }
        continue;
      }

      // Data frames (0x0, 0x1, 0x2)
      if (opcode === OPCODES.CONTINUATION) {
        if (this.fragmentOpcode === null) {
          const err = new Error('Unexpected continuation frame.');
          err.wsCloseCode = 1002;
          throw err;
        }
        this.fragmentBytes += payload.length;
        if (this.fragmentBytes > this.maxPayloadBytes) {
          const err = new Error('Fragmented message exceeds maximum payload size.');
          err.wsCloseCode = 1009;
          throw err;
        }
        this.fragments.push(payload);
        if (fin) {
          const full = Buffer.concat(this.fragments, this.fragmentBytes);
          const finishedOpcode = this.fragmentOpcode;
          this.fragmentOpcode = null;
          this.fragments = [];
          this.fragmentBytes = 0;
          events.push(
            finishedOpcode === OPCODES.TEXT
              ? { type: 'text', text: full.toString('utf8') }
              : { type: 'binary', data: full },
          );
        }
      } else if (opcode === OPCODES.TEXT || opcode === OPCODES.BINARY) {
        if (this.fragmentOpcode !== null) {
          const err = new Error('New data frame started before fragmented message completed.');
          err.wsCloseCode = 1002;
          throw err;
        }
        if (fin) {
          events.push(
            opcode === OPCODES.TEXT
              ? { type: 'text', text: payload.toString('utf8') }
              : { type: 'binary', data: payload },
          );
        } else {
          this.fragmentOpcode = opcode;
          this.fragments = [payload];
          this.fragmentBytes = payload.length;
        }
      } else {
        const err = new Error(`Unsupported data opcode: ${opcode}`);
        err.wsCloseCode = 1003;
        throw err;
      }
    }

    return events;
  }
}

export class WsConnection extends EventEmitter {
  constructor(socket, options = {}) {
    super();
    this.socket = socket;
    this.parser = new FrameParser({
      maxPayloadBytes: options.maxPayloadBytes,
      requireMask: options.requireMask !== false,
    });
    this.readyState = 1; // 1 = OPEN, 2 = CLOSING, 3 = CLOSED
    this.isAlive = true;
    this.lastSeenAt = Date.now();
    this.meta = options.meta || {};
    this._closedEmitted = false;

    socket.setNoDelay(true);

    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('error', (err) => {
      this._markClosed(1006, err && err.message ? err.message : 'socket error');
    });
    socket.on('close', () => {
      this._markClosed(1006, 'connection closed');
    });
    socket.on('end', () => {
      this._markClosed(1000, 'stream ended');
    });
  }

  _onData(chunk) {
    if (this.readyState === 3) return;
    this.isAlive = true;
    this.lastSeenAt = Date.now();

    let events;
    try {
      events = this.parser.push(chunk);
    } catch (err) {
      const code = err && err.wsCloseCode ? err.wsCloseCode : 1002;
      this.close(code, err && err.message ? err.message.slice(0, 80) : 'Protocol error');
      this.socket.destroy();
      return;
    }

    for (const evt of events) {
      if (evt.type === 'ping') {
        this.pong(evt.data);
        this.emit('ping', evt.data);
      } else if (evt.type === 'pong') {
        this.isAlive = true;
        this.emit('pong', evt.data);
      } else if (evt.type === 'close') {
        if (this.readyState === 1) {
          this.readyState = 2;
          const replyCode = evt.code >= 1000 && evt.code <= 4999 && evt.code !== 1005 && evt.code !== 1006
            ? evt.code
            : 1000;
          const closeBuf = Buffer.allocUnsafe(2);
          closeBuf.writeUInt16BE(replyCode, 0);
          this._writeRaw(encodeFrame(OPCODES.CLOSE, closeBuf));
        }
        this.socket.end();
        this._markClosed(evt.code || 1000, evt.reason || '');
        return;
      } else if (evt.type === 'text') {
        this.emit('message', evt.text);
      } else if (evt.type === 'binary') {
        this.emit('binary', evt.data);
      }
    }
  }

  _writeRaw(frame) {
    if (!this.socket || this.socket.destroyed || !this.socket.writable) return false;
    try {
      return this.socket.write(frame);
    } catch {
      return false;
    }
  }

  sendText(text) {
    if (this.readyState !== 1) return false;
    const payload = Buffer.from(String(text), 'utf8');
    return this._writeRaw(encodeFrame(OPCODES.TEXT, payload));
  }

  sendJson(data) {
    return this.sendText(JSON.stringify(data));
  }

  ping(payload = '') {
    if (this.readyState !== 1) return false;
    const buf = Buffer.isBuffer(payload) ? payload.subarray(0, 125) : Buffer.from(String(payload).slice(0, 40), 'utf8');
    return this._writeRaw(encodeFrame(OPCODES.PING, buf));
  }

  pong(payload = Buffer.alloc(0)) {
    if (this.readyState !== 1) return false;
    const buf = Buffer.isBuffer(payload) ? payload.subarray(0, 125) : Buffer.from(String(payload).slice(0, 40), 'utf8');
    return this._writeRaw(encodeFrame(OPCODES.PONG, buf));
  }

  close(code = 1000, reason = '') {
    if (this.readyState >= 2) return;
    this.readyState = 2;
    const reasonBuf = Buffer.from(String(reason), 'utf8').subarray(0, 123);
    const payload = Buffer.allocUnsafe(2 + reasonBuf.length);
    payload.writeUInt16BE(code, 0);
    reasonBuf.copy(payload, 2);
    this._writeRaw(encodeFrame(OPCODES.CLOSE, payload));
    setTimeout(() => {
      if (this.socket && !this.socket.destroyed) {
        this.socket.destroy();
      }
    }, 250).unref();
    this._markClosed(code, reason);
  }

  terminate() {
    this.readyState = 3;
    if (this.socket && !this.socket.destroyed) {
      this.socket.destroy();
    }
    this._markClosed(1006, 'terminated');
  }

  _markClosed(code, reason) {
    this.readyState = 3;
    if (this._closedEmitted) return;
    this._closedEmitted = true;
    this.emit('close', code, reason);
  }
}

export function rejectUpgrade(socket, statusCode = 400, statusText = 'Bad Request', message = '') {
  if (!socket || socket.destroyed) return;
  const body = message ? JSON.stringify({ ok: false, message }) : '';
  const headers = [
    `HTTP/1.1 ${statusCode} ${statusText}`,
    'Connection: close',
    'Content-Type: application/json; charset=utf-8',
    `Content-Length: ${Buffer.byteLength(body, 'utf8')}`,
    '',
    body,
  ].join('\r\n');
  try {
    socket.write(headers);
    socket.end();
  } catch {
    socket.destroy();
  }
}

/**
 * Perform the RFC 6455 HTTP Upgrade handshake and return a WsConnection instance.
 */
export function upgradeToWebSocket(req, socket, head, options = {}) {
  const upgradeHeader = String(req.headers.upgrade || '').toLowerCase();
  const key = req.headers['sec-websocket-key'];
  const version = String(req.headers['sec-websocket-version'] || '13').trim();

  if (upgradeHeader !== 'websocket' || !key || typeof key !== 'string') {
    rejectUpgrade(socket, 400, 'Bad Request', 'Missing WebSocket upgrade headers.');
    return null;
  }

  if (version !== '13') {
    try {
      socket.write(
        [
          'HTTP/1.1 426 Upgrade Required',
          'Sec-WebSocket-Version: 13',
          'Connection: close',
          '',
          '',
        ].join('\r\n'),
      );
      socket.end();
    } catch {
      socket.destroy();
    }
    return null;
  }

  const acceptKey = computeAcceptKey(key);
  const responseHeaders = [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${acceptKey}`,
    '',
    '',
  ].join('\r\n');

  socket.write(responseHeaders);
  const ws = new WsConnection(socket, options);
  if (head && head.length > 0) {
    ws._onData(head);
  }
  return ws;
}
