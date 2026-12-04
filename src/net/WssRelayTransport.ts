/**
 * Minimal, zero-dependency MQTT 3.1.1 over TLS WebSocket (WSS) relay transport.
 *
 * Used as a firewall- & CGNAT-proof fallback when direct WebRTC P2P cannot punch
 * through Symmetric NATs (e.g. 4G/5G mobile hotspots, college/corporate Wi-Fi).
 * Works over standard outbound port 443/8084/8884 TLS WebSockets with zero accounts.
 */

export const RELAY_BROKERS: readonly string[] = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function encodeRemainingLength(len: number): number[] {
  const out: number[] = [];
  let x = len;
  do {
    let byte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) byte |= 0x80;
    out.push(byte);
  } while (x > 0);
  return out;
}

function decodeRemainingLength(
  buf: Uint8Array,
  offset: number
): { value: number; bytesRead: number } | null {
  let multiplier = 1;
  let value = 0;
  let bytesRead = 0;
  while (true) {
    if (offset + bytesRead >= buf.length) return null;
    const encodedByte = buf[offset + bytesRead];
    bytesRead++;
    value += (encodedByte & 0x7f) * multiplier;
    if ((encodedByte & 0x80) === 0) break;
    multiplier *= 128;
    if (bytesRead > 4) return null;
  }
  return { value, bytesRead };
}

function writeUtf8String(str: string): Uint8Array {
  const bytes = textEncoder.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function buildConnectPacket(clientId: string, keepAliveSec = 30): Uint8Array {
  const cid = writeUtf8String(clientId);
  // Protocol Name "MQTT" (6) + Level 0x04 (1) + CleanSession 0x02 (1) + KeepAlive (2) = 10
  const remLen = 10 + cid.length;
  const remBytes = encodeRemainingLength(remLen);
  const pkt = new Uint8Array(1 + remBytes.length + remLen);
  let i = 0;
  pkt[i++] = 0x10; // CONNECT
  for (const b of remBytes) pkt[i++] = b;
  // Variable header
  pkt[i++] = 0x00;
  pkt[i++] = 0x04;
  pkt[i++] = 0x4d; // 'M'
  pkt[i++] = 0x51; // 'Q'
  pkt[i++] = 0x54; // 'T'
  pkt[i++] = 0x54; // 'T'
  pkt[i++] = 0x04; // MQTT 3.1.1
  pkt[i++] = 0x02; // Clean session = 1
  pkt[i++] = (keepAliveSec >> 8) & 0xff;
  pkt[i++] = keepAliveSec & 0xff;
  // Payload: Client Identifier
  pkt.set(cid, i);
  return pkt;
}

function buildSubscribePacket(packetId: number, topic: string): Uint8Array {
  const t = writeUtf8String(topic);
  const remLen = 2 + t.length + 1;
  const remBytes = encodeRemainingLength(remLen);
  const pkt = new Uint8Array(1 + remBytes.length + remLen);
  let i = 0;
  pkt[i++] = 0x82; // SUBSCRIBE (QoS 1 fixed flags)
  for (const b of remBytes) pkt[i++] = b;
  pkt[i++] = (packetId >> 8) & 0xff;
  pkt[i++] = packetId & 0xff;
  pkt.set(t, i);
  i += t.length;
  pkt[i] = 0x00; // Requested QoS 0
  return pkt;
}

function buildPublishPacket(topic: string, payloadStr: string): Uint8Array {
  const t = writeUtf8String(topic);
  const p = textEncoder.encode(payloadStr);
  const remLen = t.length + p.length;
  const remBytes = encodeRemainingLength(remLen);
  const pkt = new Uint8Array(1 + remBytes.length + remLen);
  let i = 0;
  pkt[i++] = 0x30; // PUBLISH QoS 0, no retain, no dup
  for (const b of remBytes) pkt[i++] = b;
  pkt.set(t, i);
  i += t.length;
  pkt.set(p, i);
  return pkt;
}

const PINGREQ_PACKET = new Uint8Array([0xc0, 0x00]);
const DISCONNECT_PACKET = new Uint8Array([0xe0, 0x00]);

export interface MqttWssLinkCallbacks {
  onReady: () => void;
  onMessage: (payload: unknown) => void;
  onClose: () => void;
}

/**
 * Single MQTT-3.1.1-over-WSS link subscribed to one topic and able to publish JSON
 * messages to any topic on the connected broker.
 */
export class MqttWssLink {
  public readonly brokerUrl: string;
  public ready = false;
  public closed = false;

  private ws: WebSocket | null = null;
  private rxBuf: Uint8Array = new Uint8Array(0);
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private subTopic: string;
  private cb: MqttWssLinkCallbacks;

  constructor(brokerUrl: string, subTopic: string, cb: MqttWssLinkCallbacks, connectTimeoutMs = 5000) {
    this.brokerUrl = brokerUrl;
    this.subTopic = subTopic;
    this.cb = cb;

    const clientId = `sf_${Math.random().toString(36).slice(2, 12)}`;

    try {
      const ws = new WebSocket(brokerUrl, ['mqtt']);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      this.connectTimer = setTimeout(() => {
        if (!this.ready && !this.closed) {
          this.handleClosed();
        }
      }, connectTimeoutMs);

      ws.onopen = () => {
        if (this.closed || this.ws !== ws) return;
        try {
          ws.send(buildConnectPacket(clientId, 30));
        } catch {
          this.handleClosed();
        }
      };

      ws.onmessage = (ev) => {
        if (this.closed || this.ws !== ws) return;
        if (ev.data instanceof ArrayBuffer) {
          this.ingestBytes(new Uint8Array(ev.data));
        } else if (ev.data instanceof Uint8Array) {
          this.ingestBytes(ev.data);
        }
      };

      ws.onerror = () => {
        // onclose will fire immediately after; avoid double callbacks
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.handleClosed();
      };
    } catch {
      this.handleClosed();
    }
  }

  public get bufferedAmount(): number {
    return this.ws?.bufferedAmount ?? 0;
  }

  public publish(topic: string, data: unknown): boolean {
    if (this.closed || !this.ready || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      const pkt = buildPublishPacket(topic, JSON.stringify(data));
      this.ws.send(pkt);
      return true;
    } catch {
      return false;
    }
  }

  public close(): void {
    if (this.closed) return;
    this.closed = true;
    this.ready = false;
    this.clearTimers();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(DISCONNECT_PACKET);
        }
      } catch {}
      try {
        ws.close();
      } catch {}
    }
  }

  private clearTimers(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.connectTimer !== null) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private handleClosed(): void {
    if (this.closed) return;
    this.closed = true;
    this.ready = false;
    this.clearTimers();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close();
      } catch {}
    }
    this.cb.onClose();
  }

  private ingestBytes(chunk: Uint8Array): void {
    if (chunk.length === 0) return;
    const merged = new Uint8Array(this.rxBuf.length + chunk.length);
    merged.set(this.rxBuf, 0);
    merged.set(chunk, this.rxBuf.length);
    this.rxBuf = merged;

    let offset = 0;
    while (offset < this.rxBuf.length) {
      if (offset + 2 > this.rxBuf.length) break;
      const byte0 = this.rxBuf[offset];
      const rem = decodeRemainingLength(this.rxBuf, offset + 1);
      if (!rem) break;

      const headerLen = 1 + rem.bytesRead;
      const packetEnd = offset + headerLen + rem.value;
      if (packetEnd > this.rxBuf.length) break;

      const bodyStart = offset + headerLen;
      this.handlePacket(byte0, this.rxBuf.subarray(bodyStart, packetEnd));
      offset = packetEnd;
    }

    if (offset > 0) {
      this.rxBuf = offset === this.rxBuf.length ? new Uint8Array(0) : this.rxBuf.slice(offset);
    }
  }

  private handlePacket(byte0: number, body: Uint8Array): void {
    const type = byte0 & 0xf0;

    if (type === 0x20) {
      // CONNACK
      if (body.length >= 2 && body[1] === 0x00) {
        try {
          this.ws?.send(buildSubscribePacket(1, this.subTopic));
        } catch {
          this.handleClosed();
        }
      } else {
        this.handleClosed();
      }
      return;
    }

    if (type === 0x90) {
      // SUBACK
      if (body.length >= 3 && body[2] !== 0x80) {
        if (!this.ready) {
          this.ready = true;
          if (this.connectTimer !== null) {
            clearTimeout(this.connectTimer);
            this.connectTimer = null;
          }
          this.pingTimer = setInterval(() => {
            if (!this.closed && this.ws && this.ws.readyState === WebSocket.OPEN) {
              try {
                this.ws.send(PINGREQ_PACKET);
              } catch {}
            }
          }, 20000);
          this.cb.onReady();
        }
      } else {
        this.handleClosed();
      }
      return;
    }

    if (type === 0x30) {
      // PUBLISH
      if (body.length < 2) return;
      const topicLen = (body[0] << 8) | body[1];
      const qos = (byte0 >> 1) & 0x03;
      const payloadOffset = 2 + topicLen + (qos > 0 ? 2 : 0);
      if (payloadOffset > body.length) return;
      const payloadStr = textDecoder.decode(body.subarray(payloadOffset));
      try {
        const parsed = JSON.parse(payloadStr);
        this.cb.onMessage(parsed);
      } catch {
        // Ignore malformed non-JSON messages
      }
    }
  }
}
