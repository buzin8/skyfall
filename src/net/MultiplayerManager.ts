import Peer, { DataConnection } from 'peerjs';
import {
  BOT_EMBER_ID,
  CharacterId,
  LobbyPlayer,
  LobbyState,
  LobbyTeam,
  MAX_PLAYERS_PER_TEAM,
  MIN_PLAYERS_PER_TEAM,
  MapId,
  WeaponId,
} from '../types';
import { MqttWssLink, RELAY_BROKERS } from './WssRelayTransport';

export interface NetVec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayerPoseInput {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  weaponSlot: number;
}

export interface SnapshotPlayerState extends PlayerPoseInput {
  id: string;
  hp: number;
  shield: number;
  alive: boolean;
  spawnShield: number;
}

export interface WorldSnapshot {
  roundNumber: number;
  roundTimer: number;
  roundActive: boolean;
  blueScore: number;
  redScore: number;
  players: SnapshotPlayerState[];
}

export interface NetShotPayload {
  shooterId: string;
  weaponId: WeaponId;
  weaponName: string;
  muzzle: NetVec3;
  endPoint: NetVec3;
  hitWall: boolean;
  wallNormal?: NetVec3;
  hitTargetId?: string;
  hitZone?: 'head' | 'body' | 'leg';
  hitPoint?: NetVec3;
  shotDir: NetVec3;
  damage?: number;
}

export interface NetOrdnancePayload {
  ownerId: string;
  kind: 'frag' | 'flash' | 'smoke';
  origin: NetVec3;
  dir: NetVec3;
}

export interface UtilityBundle {
  frag: number;
  flash: number;
  smoke: number;
  bandage: number;
  medkit: number;
}

export interface NetHealPayload {
  playerId: string;
  kind: 'bandage' | 'medkit';
}

export interface NetLootSpawnPayload {
  dropId: string;
  victimName: string;
  pos: NetVec3;
  contents: UtilityBundle;
}

export interface NetLootPickupPayload {
  dropId: string;
  pickerId: string;
  pickerName: string;
  contents: UtilityBundle;
}

export interface NetDamagePayload {
  victimId: string;
  attackerId: string;
  attackerName: string;
  attackerPos: NetVec3;
  weaponName: string;
  damage: number;
  hpAfter: number;
  shieldAfter: number;
  headshot: boolean;
}

export interface NetKillPayload {
  victimId: string;
  victimName: string;
  victimTeam: LobbyTeam;
  attackerId: string;
  attackerName: string;
  attackerTeam: LobbyTeam;
  weaponName: string;
  headshot: boolean;
  impulseDir: NetVec3;
  victimPos: NetVec3;
}

export interface RoundSpawnAssignment {
  id: string;
  pos: NetVec3;
  yaw: number;
}

export interface RoundStartPayload {
  roundNumber: number;
  roundTimer: number;
  blueScore: number;
  redScore: number;
  spawns: RoundSpawnAssignment[];
}

export interface RoundEndPayload {
  winner: LobbyTeam | 'draw';
  reason: string;
  blueScore: number;
  redScore: number;
}

export interface MatchEndPayload {
  winner: LobbyTeam;
  blueScore: number;
  redScore: number;
  players: LobbyPlayer[];
}

type WirePacket =
  | { type: 'JOIN_REQ'; playerId: string; name: string; characterId?: CharacterId }
  | { type: 'WELCOME'; state: LobbyState; assignedId: string }
  | { type: 'LINK_CONFIRM'; playerId: string }
  | { type: 'JOIN_REJECT'; reason: string }
  | { type: 'SWITCH_TEAM'; playerId: string; team: LobbyTeam }
  | { type: 'SELECT_CHARACTER'; playerId: string; characterId: CharacterId }
  | { type: 'LOBBY_STATE'; state: LobbyState }
  | { type: 'LEAVE'; playerId: string }
  | { type: 'HOST_CLOSED' }
  | { type: 'MATCH_START'; state: LobbyState; round: RoundStartPayload }
  | { type: 'ROUND_START'; round: RoundStartPayload }
  | { type: 'ROUND_END'; data: RoundEndPayload }
  | { type: 'MATCH_END'; data: MatchEndPayload }
  | { type: 'RETURN_TO_LOBBY'; state: LobbyState }
  | { type: 'CLIENT_STATE'; playerId: string; pose: PlayerPoseInput }
  | { type: 'WORLD_SNAPSHOT'; snapshot: WorldSnapshot }
  | { type: 'SHOT_EVENT'; shot: NetShotPayload }
  | { type: 'SHOT_FX'; shot: NetShotPayload }
  | { type: 'ORDNANCE_THROW'; data: NetOrdnancePayload }
  | { type: 'DAMAGE_EVENT'; data: NetDamagePayload }
  | { type: 'KILL_EVENT'; data: NetKillPayload }
  | { type: 'HEAL_COMPLETE'; data: NetHealPayload }
  | { type: 'LOOT_SPAWN'; data: NetLootSpawnPayload }
  | { type: 'LOOT_PICKUP_REQ'; dropId: string; pickerId: string }
  | { type: 'LOOT_PICKED'; data: NetLootPickupPayload }
  | { type: 'KEEPALIVE' };

type TransportKind = 'local' | 'webrtc' | 'relay';

interface Envelope {
  fromId: string;
  toId: string; // '*' or target playerId
  excludeId?: string;
  packet: WirePacket;
}

export interface MultiplayerCallbacks {
  onLobbyState: (state: LobbyState) => void;
  onStatus: (text: string, ready: boolean) => void;
  onError: (msg: string) => void;
  onMatchStart: (state: LobbyState, round: RoundStartPayload) => void;
  onRoundStart: (round: RoundStartPayload) => void;
  onRoundEnd: (data: RoundEndPayload) => void;
  onMatchEnd: (data: MatchEndPayload) => void;
  onReturnToLobby: (state: LobbyState) => void;
  onSnapshot: (snapshot: WorldSnapshot) => void;
  onClientPose: (playerId: string, pose: PlayerPoseInput) => void;
  onHostShotReceived: (shot: NetShotPayload) => void;
  onShotFx: (shot: NetShotPayload) => void;
  onOrdnance: (data: NetOrdnancePayload) => void;
  onDamage: (data: NetDamagePayload) => void;
  onKill: (data: NetKillPayload) => void;
  onHostHealReceived: (data: NetHealPayload) => void;
  onLootSpawn: (data: NetLootSpawnPayload) => void;
  onHostLootPickupReq: (dropId: string, pickerId: string) => void;
  onLootPicked: (data: NetLootPickupPayload) => void;
  onPlayerDisconnected: (playerId: string, name: string) => void;
  onHostDisconnected: () => void;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'skyfall-tdm-';
const LEGACY_PEER_PREFIX = 'sunfire-tdm-';
const RELAY_TOPIC_PREFIX = 'skyfall/tdm/v1/';

// Fast, verified STUN servers only (dead TURN relays like openrelay.metered.ca stall ICE for 15-30s!).
// Strict Symmetric NAT / 4G/5G CGNAT / firewall peers automatically route over our WSS Cloud Relay.
const ICE_CONFIG: RTCConfiguration = {
  iceCandidatePoolSize: 2,
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:global.stun.twilio.com:3478' },
  ],
};

function relayTopicC2H(code: string): string {
  return `${RELAY_TOPIC_PREFIX}${code}/c2h`;
}

function relayTopicH2C(code: string): string {
  return `${RELAY_TOPIC_PREFIX}${code}/h2c`;
}

function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

function generatePlayerId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `p_${Date.now().toString(36)}_${rand}`;
}

function getNetModeOverride(): 'relay' | 'p2p' | null {
  try {
    const mode = new URLSearchParams(window.location.search).get('net');
    if (mode === 'relay' || mode === 'p2p') return mode;
  } catch {}
  return null;
}

export function sanitizePlayerName(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9 _\-]/g, '')
    .slice(0, 16)
    .toUpperCase();
}

export function sanitizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export class MultiplayerManager {
  public readonly localPlayerId = generatePlayerId();
  public isHost = false;
  public connected = false;
  public lobbyState: LobbyState | null = null;

  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null; // client -> host (WebRTC)
  private clientConns = new Map<string, DataConnection>(); // host -> client WebRTC
  private clientTransport = new Map<string, TransportKind>();
  private clientRelayBroker = new Map<string, string>(); // host -> client's active relay broker URL
  private relayLastSeen = new Map<string, number>();
  private activeClientLink: TransportKind | null = null;
  private bcChannels: BroadcastChannel[] = [];

  // WSS Cloud Relay links
  private hostRelayLinks = new Map<string, MqttWssLink>();
  private hostRelayRetryTimers = new Map<string, number>();
  private clientRelayLink: MqttWssLink | null = null;
  private clientRelayRoomCode: string | null = null;
  private clientRelayReconnectTimeout: number | null = null;

  // Host PeerJS state (prevents silent room-code wipe after tab sleep / ghost peer ID!)
  private hostPeerOpenedOnce = false;
  private hostPeerOpen = false;
  private hostCharacterId: CharacterId = 'shadow';

  // Timers
  private joinTimeout: number | null = null;
  private joinRetryInterval: number | null = null;
  private relayStartTimeout: number | null = null;
  private relayRetryInterval: number | null = null;
  private relayBrokerFailoverTimeout: number | null = null;
  private hostReconnectTimeout: number | null = null;
  private keepaliveInterval: number | null = null;

  constructor(private cb: MultiplayerCallbacks) {
    window.addEventListener('beforeunload', () => {
      this.sendDisconnectNotice();
    });

    // When returning from WhatsApp/Discord after sharing a Team Code, immediately revive
    // signaling or relay sockets without ever changing the room code!
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || !this.connected) return;
      if (this.isHost && this.lobbyState) {
        if (this.peer && this.peer.disconnected && !this.peer.destroyed) {
          try {
            this.peer.reconnect();
          } catch {}
        }
        this.ensureHostRelaysAlive(this.lobbyState.code);
        this.broadcastFromHost({ type: 'KEEPALIVE' });
      } else if (!this.isHost) {
        this.sendToHost({ type: 'KEEPALIVE' });
      }
    });
  }

  private startKeepalive(): void {
    this.stopKeepalive();
    this.keepaliveInterval = window.setInterval(() => {
      if (!this.connected) return;
      if (this.isHost) {
        this.broadcastFromHost({ type: 'KEEPALIVE' });
        this.sweepStaleRelayClients();
      } else {
        this.sendToHost({ type: 'KEEPALIVE' });
      }
    }, 5000);
  }

  private stopKeepalive(): void {
    if (this.keepaliveInterval !== null) {
      window.clearInterval(this.keepaliveInterval);
      this.keepaliveInterval = null;
    }
  }

  private sweepStaleRelayClients(): void {
    if (!this.isHost || !this.lobbyState) return;
    const now = Date.now();
    // Generous 65s timeout so players alt-tabbed in background browsers aren't falsely kicked
    const STALE_MS = 65000;
    for (const [playerId, transport] of [...this.clientTransport.entries()]) {
      if (transport !== 'relay') continue;
      const last = this.relayLastSeen.get(playerId) ?? now;
      if (now - last > STALE_MS) {
        this.removePlayerFromHost(playerId);
      }
    }
  }

  public getLocalPlayer(): LobbyPlayer | null {
    if (!this.lobbyState) return null;
    return this.lobbyState.players.find((p) => p.id === this.localPlayerId) ?? null;
  }

  public canStartMatch(): { ok: boolean; reason: string } {
    if (!this.lobbyState) return { ok: false, reason: 'NO ACTIVE LOBBY' };
    const blue = this.lobbyState.players.filter((p) => p.team === 'blue').length;
    const red = this.lobbyState.players.filter((p) => p.team === 'red').length;
    if (blue < MIN_PLAYERS_PER_TEAM || red < MIN_PLAYERS_PER_TEAM) {
      return {
        ok: false,
        reason: `NEED AT LEAST ${MIN_PLAYERS_PER_TEAM} PLAYER ON BLUE & ${MIN_PLAYERS_PER_TEAM} ON RED`,
      };
    }
    if (blue > MAX_PLAYERS_PER_TEAM || red > MAX_PLAYERS_PER_TEAM) {
      return { ok: false, reason: `MAX ${MAX_PLAYERS_PER_TEAM} PLAYERS PER TEAM` };
    }
    return { ok: true, reason: `READY // BLUE ${blue}v${red} RED` };
  }

  public hostLobby(rawName: string, map: MapId, characterId: CharacterId = 'shadow'): boolean {
    const name = sanitizePlayerName(rawName);
    if (!name) {
      this.cb.onError('Enter your player name before hosting.');
      return false;
    }

    this.leaveLobby(false);
    const code = generateRoomCode();
    const netMode = getNetModeOverride();
    this.isHost = true;
    this.connected = true;
    this.hostPeerOpenedOnce = false;
    this.hostPeerOpen = false;
    this.hostCharacterId = characterId;
    this.lobbyState = {
      code,
      map,
      inMatch: false,
      players: [
        {
          id: this.localPlayerId,
          name,
          team: 'blue',
          characterId,
          isHost: true,
          slotIndex: 0,
          kills: 0,
          deaths: 0,
        },
        {
          id: BOT_EMBER_ID,
          name: 'EMBER',
          team: 'red',
          characterId: 'shadow',
          isHost: false,
          isBot: true,
          slotIndex: 0,
          kills: 0,
          deaths: 0,
        },
      ],
    };

    this.cb.onStatus('INITIALIZING ONLINE LOBBY...', false);
    this.cb.onLobbyState(this.cloneLobbyState());
    this.startKeepalive();

    // 1. Instant same-browser BroadcastChannel link (unless testing online-only mode)
    if (netMode === null) {
      this.openBroadcastChannel(code);
    }

    // 2. Firewall- & 4G/5G CGNAT-proof WSS Cloud Relay (multi-broker redundancy!)
    this.openHostRelayLinks(code);

    // 3. Direct PeerJS WebRTC P2P host node (fast ultra-low-latency direct UDP when NAT permits)
    if (netMode !== 'relay') {
      this.registerHostPeer(code, name, map, characterId);
    }
    return true;
  }

  private hasReadyHostRelay(): boolean {
    for (const link of this.hostRelayLinks.values()) {
      if (link.ready) return true;
    }
    return false;
  }

  private updateHostOnlineStatus(): void {
    if (!this.isHost || !this.lobbyState) return;
    if (this.hostPeerOpen || this.hasReadyHostRelay()) {
      this.cb.onStatus('ONLINE // SHARE TEAM CODE WITH FRIENDS', true);
    }
  }

  private openHostRelayLinks(code: string): void {
    // Connect to all public MQTT-over-WSS relay brokers simultaneously so whichever broker
    // a remote friend's ISP/firewall reaches best will always have the host listening!
    for (const url of RELAY_BROKERS) {
      this.connectHostRelayBroker(code, url);
    }
  }

  private ensureHostRelaysAlive(code: string): void {
    for (const url of RELAY_BROKERS) {
      const existing = this.hostRelayLinks.get(url);
      if (!existing || existing.closed) {
        this.connectHostRelayBroker(code, url);
      }
    }
  }

  private connectHostRelayBroker(code: string, brokerUrl: string): void {
    if (!this.isHost || !this.lobbyState || this.lobbyState.code !== code) return;
    const prevTimer = this.hostRelayRetryTimers.get(brokerUrl);
    if (prevTimer !== undefined) {
      window.clearTimeout(prevTimer);
      this.hostRelayRetryTimers.delete(brokerUrl);
    }
    const prevLink = this.hostRelayLinks.get(brokerUrl);
    if (prevLink) {
      prevLink.close();
      this.hostRelayLinks.delete(brokerUrl);
    }

    const link = new MqttWssLink(
      brokerUrl,
      relayTopicC2H(code),
      {
        onReady: () => {
          if (this.hostRelayLinks.get(brokerUrl) !== link || !this.isHost) return;
          this.updateHostOnlineStatus();
        },
        onMessage: (raw) => {
          if (this.hostRelayLinks.get(brokerUrl) !== link || !this.isHost) return;
          const env = raw as Envelope | undefined;
          if (!env || !env.packet || env.fromId === this.localPlayerId) return;
          if (env.toId !== '*' && env.toId !== this.localPlayerId) return;
          this.relayLastSeen.set(env.fromId, Date.now());
          this.handleHostPacket(env.packet, env.fromId, 'relay', undefined, brokerUrl);
        },
        onClose: () => {
          if (this.hostRelayLinks.get(brokerUrl) !== link) return;
          this.hostRelayLinks.delete(brokerUrl);
          if (!this.isHost || !this.lobbyState || this.lobbyState.code !== code) return;
          // Quietly reconnect this broker in 3s while keeping the room and code intact!
          const timer = window.setTimeout(() => {
            this.hostRelayRetryTimers.delete(brokerUrl);
            if (this.isHost && this.lobbyState && this.lobbyState.code === code) {
              this.connectHostRelayBroker(code, brokerUrl);
            }
          }, 3000);
          this.hostRelayRetryTimers.set(brokerUrl, timer);
        },
      },
      5500
    );

    this.hostRelayLinks.set(brokerUrl, link);
  }

  private registerHostPeer(code: string, name: string, map: MapId, characterId: CharacterId): void {
    if (!this.isHost || !this.lobbyState || this.lobbyState.code !== code) return;
    if (this.hostReconnectTimeout !== null) {
      window.clearTimeout(this.hostReconnectTimeout);
      this.hostReconnectTimeout = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }

    try {
      const peer = new Peer(`${PEER_PREFIX}${code}`, { config: ICE_CONFIG, debug: 0 });
      this.peer = peer;

      peer.on('open', () => {
        if (this.peer !== peer) return;
        this.hostPeerOpenedOnce = true;
        this.hostPeerOpen = true;
        this.updateHostOnlineStatus();
      });

      peer.on('connection', (conn) => {
        this.attachHostWebRtcConn(conn);
      });

      peer.on('disconnected', () => {
        if (this.peer !== peer || peer.destroyed || !this.isHost) return;
        this.hostPeerOpen = false;
        if (!this.hasReadyHostRelay()) {
          this.cb.onStatus('RECONNECTING SIGNALING...', false);
        }
        try {
          peer.reconnect();
        } catch {
          this.scheduleHostReconnect(code, name, map, characterId, 3000);
        }
      });

      peer.on('error', (err) => {
        if (this.peer !== peer || !this.isHost) return;
        this.hostPeerOpen = false;
        if (err?.type === 'unavailable-id') {
          const onlyHostAndBots =
            this.lobbyState !== null &&
            !this.lobbyState.inMatch &&
            this.lobbyState.players.every((p) => p.isHost || p.isBot);
          // ONLY regenerate a brand new room code if this was a true initial collision BEFORE
          // the host ever went online! Never silently change the code after tab-sleep ghosting!
          if (!this.hostPeerOpenedOnce && onlyHostAndBots) {
            this.hostLobby(name, map, this.hostCharacterId);
            return;
          }
          // Ghost PeerJS ID after tab sleep: keep exact same Team Code & WSS Relay live,
          // and quietly retry reclaiming the PeerJS ID once the cloud server clears the ghost!
          this.scheduleHostReconnect(code, name, map, characterId, 5000);
          return;
        }
        if (!this.hasReadyHostRelay()) {
          this.cb.onStatus('RECONNECTING ONLINE LOBBY...', false);
        }
        this.scheduleHostReconnect(code, name, map, characterId, 3000);
      });
    } catch {
      if (!this.hasReadyHostRelay()) {
        this.cb.onStatus('LOCAL MULTI-TAB READY', true);
      }
    }
  }

  private scheduleHostReconnect(
    code: string,
    name: string,
    map: MapId,
    characterId: CharacterId,
    delayMs: number
  ): void {
    if (this.hostReconnectTimeout !== null || !this.isHost) return;
    this.hostReconnectTimeout = window.setTimeout(() => {
      this.hostReconnectTimeout = null;
      if (!this.isHost || !this.lobbyState || this.lobbyState.code !== code) return;
      this.registerHostPeer(code, name, map, characterId);
    }, delayMs);
  }

  public joinLobby(rawName: string, rawCode: string, characterId: CharacterId = 'shadow'): boolean {
    const name = sanitizePlayerName(rawName);
    const code = sanitizeRoomCode(rawCode);
    if (!name) {
      this.cb.onError('Enter your player name before joining.');
      return false;
    }
    if (code.length < 4) {
      this.cb.onError('Enter a valid 6-character Team Code.');
      return false;
    }

    this.leaveLobby(false);
    this.isHost = false;
    this.connected = false;
    this.activeClientLink = null;
    this.clientRelayRoomCode = code;
    const netMode = getNetModeOverride();
    this.cb.onStatus(`CONNECTING TO ${code}...`, false);

    // 1. Instant BroadcastChannel for same-browser tabs (< 15ms)
    if (netMode === null) {
      this.openBroadcastChannel(code);
      this.postLocal('*', { type: 'JOIN_REQ', playerId: this.localPlayerId, name, characterId });
      window.setTimeout(() => {
        if (!this.connected && !this.isHost && this.bcChannels.length > 0) {
          this.postLocal('*', { type: 'JOIN_REQ', playerId: this.localPlayerId, name, characterId });
        }
      }, 500);
    }

    // 2. Warm up WSS Cloud Relay in parallel so strict NAT / 4G / 5G CGNAT / firewall peers
    //    join seamlessly without waiting for WebRTC ICE to stall!
    let relayJoinActive = false;
    let relayBrokerIdx = 0;

    const sendRelayJoinReq = () => {
      if (this.connected || this.isHost || this.activeClientLink !== null) return;
      if (!this.clientRelayLink?.ready) return;
      this.clientRelayLink.publish(relayTopicC2H(code), {
        fromId: this.localPlayerId,
        toId: '*',
        packet: { type: 'JOIN_REQ', playerId: this.localPlayerId, name, characterId },
      } satisfies Envelope);
    };

    const connectClientRelayBroker = (idx: number) => {
      if (this.connected || this.isHost || this.activeClientLink !== null) return;
      if (idx >= RELAY_BROKERS.length) return;
      relayBrokerIdx = idx;
      const brokerUrl = RELAY_BROKERS[idx];

      if (this.relayBrokerFailoverTimeout !== null) {
        window.clearTimeout(this.relayBrokerFailoverTimeout);
        this.relayBrokerFailoverTimeout = null;
      }
      if (this.clientRelayLink) {
        this.clientRelayLink.close();
        this.clientRelayLink = null;
      }

      const link = new MqttWssLink(
        brokerUrl,
        relayTopicH2C(code),
        {
          onReady: () => {
            if (this.clientRelayLink !== link || this.connected || this.isHost) return;
            if (relayJoinActive) {
              sendRelayJoinReq();
            }
          },
          onMessage: (raw) => {
            if (this.clientRelayLink !== link || this.isHost) return;
            const env = raw as Envelope | undefined;
            if (!env || !env.packet || env.fromId === this.localPlayerId) return;
            if (env.excludeId === this.localPlayerId) return;
            if (env.toId !== '*' && env.toId !== this.localPlayerId) return;
            this.handleClientPacket(env.packet, 'relay');
          },
          onClose: () => {
            if (this.clientRelayLink !== link) return;
            this.clientRelayLink = null;
            if (this.connected && this.activeClientLink === 'relay') {
              // Mid-match relay blip: attempt one clean auto-reconnect before declaring host drop!
              this.attemptClientRelayReconnect(code, brokerUrl);
              return;
            }
            if (!this.connected && !this.isHost) {
              connectClientRelayBroker((relayBrokerIdx + 1) % RELAY_BROKERS.length);
            }
          },
        },
        4500
      );

      this.clientRelayLink = link;

      // If this broker hasn't delivered WELCOME after 4.8s, rotate cleanly to the next broker!
      this.relayBrokerFailoverTimeout = window.setTimeout(() => {
        this.relayBrokerFailoverTimeout = null;
        if (this.connected || this.isHost || this.clientRelayLink !== link) return;
        connectClientRelayBroker((relayBrokerIdx + 1) % RELAY_BROKERS.length);
      }, 4800);
    };

    const activateRelayJoin = (reasonStatus?: string) => {
      if (relayJoinActive || this.connected || this.isHost || this.activeClientLink !== null) return;
      relayJoinActive = true;
      if (this.relayStartTimeout !== null) {
        window.clearTimeout(this.relayStartTimeout);
        this.relayStartTimeout = null;
      }
      if (reasonStatus) {
        this.cb.onStatus(reasonStatus, false);
      }
      sendRelayJoinReq();
      if (this.relayRetryInterval !== null) {
        window.clearInterval(this.relayRetryInterval);
      }
      this.relayRetryInterval = window.setInterval(() => {
        if (this.connected || this.isHost || this.activeClientLink !== null) {
          if (this.relayRetryInterval !== null) {
            window.clearInterval(this.relayRetryInterval);
            this.relayRetryInterval = null;
          }
          return;
        }
        sendRelayJoinReq();
      }, 1200);
    };

    // Start warming up Relay Broker #0 immediately!
    connectClientRelayBroker(0);

    if (netMode === 'relay') {
      // Forced WSS Cloud Relay mode (great for strict firewalls & automated QA!)
      activateRelayJoin(`CONNECTING VIA CLOUD RELAY TO ${code}...`);
    } else {
      // Give direct WebRTC P2P a 1.6s head start on normal Wi-Fi; if not connected by 1.6s
      // (or instantly on ICE fail / peer-unavailable), seamlessly race WSS Cloud Relay too!
      this.relayStartTimeout = window.setTimeout(() => {
        this.relayStartTimeout = null;
        activateRelayJoin(`CONNECTING ONLINE TO ${code}...`);
      }, 1600);

      // 3. Direct PeerJS WebRTC P2P connection (fast STUN-only, zero dead TURN stalls!)
      let triedLegacyPrefix = false;
      let retriedOnce = false;
      let activePrefix = PEER_PREFIX;

      try {
        const peer = new Peer({ config: ICE_CONFIG, debug: 0 });
        this.peer = peer;

        const connectToHost = (prefix: string) => {
          if (this.peer !== peer || this.connected || this.activeClientLink !== null) return;
          activePrefix = prefix;
          this.cb.onStatus(`LOCATING LOBBY ${code}...`, false);

          if (this.hostConn) {
            try {
              this.hostConn.close();
            } catch {}
            this.hostConn = null;
          }

          const conn = peer.connect(`${prefix}${code}`, {
            reliable: true,
            serialization: 'json',
          });
          this.hostConn = conn;

          const sendJoinReq = () => {
            if (this.connected || this.activeClientLink !== null || this.hostConn !== conn) return;
            if (conn.open || conn.dataChannel?.readyState === 'open') {
              try {
                conn.send({ type: 'JOIN_REQ', playerId: this.localPlayerId, name, characterId } satisfies WirePacket);
              } catch {}
            }
          };

          const onConnOpen = () => {
            if (this.hostConn !== conn) return;
            if (this.activeClientLink !== null) {
              try {
                conn.close();
              } catch {}
              return;
            }
            this.cb.onStatus(`JOINING ${code}...`, false);
            sendJoinReq();
            this.clearJoinRetry();
            this.joinRetryInterval = window.setInterval(() => {
              if (this.connected || this.hostConn !== conn) {
                this.clearJoinRetry();
                return;
              }
              sendJoinReq();
            }, 1100);
          };

          conn.on('open', onConnOpen);
          if (conn.open) {
            onConnOpen();
          }
          conn.on('iceStateChanged', (iceState) => {
            if (this.connected || this.hostConn !== conn) return;
            if (iceState === 'checking') {
              this.cb.onStatus(`ESTABLISHING P2P LINK...`, false);
            } else if (iceState === 'failed' || iceState === 'disconnected') {
              // Strict NAT / mobile hotspot blocked direct UDP P2P -> immediately switch to WSS Cloud Relay!
              activateRelayJoin(`CONNECTING VIA CLOUD RELAY...`);
            }
          });
          conn.on('data', (raw) => {
            if (this.activeClientLink && this.activeClientLink !== 'webrtc') return;
            this.handleClientPacket(raw as WirePacket, 'webrtc');
          });
          conn.on('close', () => {
            if (this.activeClientLink === 'webrtc' && this.connected) {
              this.handleHostDrop();
            }
          });
          conn.on('error', () => {
            activateRelayJoin(`CONNECTING VIA CLOUD RELAY...`);
          });
        };

        peer.on('open', () => {
          if (this.peer !== peer || this.activeClientLink !== null) return;
          connectToHost(PEER_PREFIX);
        });

        peer.on('error', (err) => {
          if (this.peer !== peer || this.connected || this.activeClientLink !== null) return;
          if (err?.type === 'peer-unavailable') {
            // Immediately also try WSS Cloud Relay (Host may already be live on Relay while PeerJS recovers!)
            activateRelayJoin(`CONNECTING VIA CLOUD RELAY...`);
            if (!triedLegacyPrefix && activePrefix === PEER_PREFIX) {
              triedLegacyPrefix = true;
              connectToHost(LEGACY_PEER_PREFIX);
              return;
            }
            if (!retriedOnce) {
              retriedOnce = true;
              window.setTimeout(() => {
                if (this.peer === peer && !this.connected && this.activeClientLink === null) {
                  connectToHost(PEER_PREFIX);
                }
              }, 1800);
            }
            // Do NOT abort here — let WSS Cloud Relay complete the join or wait for joinTimeout!
            return;
          }
          if (err?.type === 'network' || err?.type === 'server-error' || err?.type === 'socket-error') {
            activateRelayJoin(`CONNECTING VIA CLOUD RELAY...`);
            try {
              if (!peer.destroyed && peer.disconnected) peer.reconnect();
            } catch {}
          }
        });
      } catch {
        activateRelayJoin(`CONNECTING VIA CLOUD RELAY...`);
      }
    }

    this.joinTimeout = window.setTimeout(() => {
      if (!this.connected) {
        this.leaveLobby(false);
        this.cb.onError(
          `Could not reach lobby "${code}". Double-check the Team Code and make sure the host still has the lobby open.`
        );
      }
    }, 22000);

    return true;
  }

  private attemptClientRelayReconnect(code: string, brokerUrl: string): void {
    if (!this.connected || this.isHost || this.activeClientLink !== 'relay') return;
    if (this.clientRelayReconnectTimeout !== null) return;
    this.cb.onStatus('RECONNECTING RELAY...', false);

    this.clientRelayReconnectTimeout = window.setTimeout(() => {
      this.clientRelayReconnectTimeout = null;
      if (!this.connected || this.isHost || this.activeClientLink !== 'relay') return;
      const link = new MqttWssLink(
        brokerUrl,
        relayTopicH2C(code),
        {
          onReady: () => {
            if (this.clientRelayLink !== link || !this.connected) return;
            this.cb.onStatus('CONNECTED ONLINE (RELAY)', true);
            this.sendToHost({ type: 'LINK_CONFIRM', playerId: this.localPlayerId });
          },
          onMessage: (raw) => {
            if (this.clientRelayLink !== link || this.isHost) return;
            const env = raw as Envelope | undefined;
            if (!env || !env.packet || env.fromId === this.localPlayerId) return;
            if (env.excludeId === this.localPlayerId) return;
            if (env.toId !== '*' && env.toId !== this.localPlayerId) return;
            this.handleClientPacket(env.packet, 'relay');
          },
          onClose: () => {
            if (this.clientRelayLink !== link) return;
            this.clientRelayLink = null;
            if (this.connected && this.activeClientLink === 'relay') {
              this.handleHostDrop();
            }
          },
        },
        5000
      );
      this.clientRelayLink = link;
    }, 1500);
  }

  public setMap(map: MapId): void {
    if (!this.isHost || !this.lobbyState) return;
    this.lobbyState.map = map;
    this.broadcastFromHost({ type: 'LOBBY_STATE', state: this.cloneLobbyState() });
    this.cb.onLobbyState(this.cloneLobbyState());
  }

  public switchTeam(team: LobbyTeam): void {
    if (!this.lobbyState || this.lobbyState.inMatch) return;
    if (this.isHost) {
      this.applySwitchTeamOnHost(this.localPlayerId, team);
    } else {
      this.sendToHost({ type: 'SWITCH_TEAM', playerId: this.localPlayerId, team });
    }
  }

  /**
   * Lets any player freely choose ANY character before match start (multiple users may pick the same character!).
   */
  public setCharacter(characterId: CharacterId): void {
    if (!this.lobbyState || this.lobbyState.inMatch) return;
    if (this.isHost) {
      this.hostCharacterId = characterId;
      this.applySelectCharacterOnHost(this.localPlayerId, characterId);
    } else {
      this.sendToHost({ type: 'SELECT_CHARACTER', playerId: this.localPlayerId, characterId });
    }
  }

  public removeBotEmber(): void {
    if (!this.isHost || !this.lobbyState || this.lobbyState.inMatch) return;
    const before = this.lobbyState.players.length;
    this.lobbyState.players = this.lobbyState.players.filter((p) => p.id !== BOT_EMBER_ID);
    if (this.lobbyState.players.length === before) return;
    this.reindexTeamSlots();
    const state = this.cloneLobbyState();
    this.broadcastFromHost({ type: 'LOBBY_STATE', state });
    this.cb.onLobbyState(state);
  }

  public addBotEmber(): void {
    if (!this.isHost || !this.lobbyState || this.lobbyState.inMatch) return;
    if (this.lobbyState.players.some((p) => p.id === BOT_EMBER_ID)) return;
    const redCount = this.lobbyState.players.filter((p) => p.team === 'red').length;
    if (redCount >= MAX_PLAYERS_PER_TEAM) return;
    this.lobbyState.players.push({
      id: BOT_EMBER_ID,
      name: 'EMBER',
      team: 'red',
      characterId: 'shadow',
      isHost: false,
      isBot: true,
      slotIndex: redCount,
      kills: 0,
      deaths: 0,
    });
    this.reindexTeamSlots();
    const state = this.cloneLobbyState();
    this.broadcastFromHost({ type: 'LOBBY_STATE', state });
    this.cb.onLobbyState(state);
  }

  public broadcastMatchStart(round: RoundStartPayload): void {
    if (!this.isHost || !this.lobbyState) return;
    this.lobbyState.inMatch = true;
    for (const p of this.lobbyState.players) {
      p.kills = 0;
      p.deaths = 0;
    }
    const state = this.cloneLobbyState();
    this.broadcastFromHost({ type: 'MATCH_START', state, round });
    this.cb.onMatchStart(state, round);
  }

  public broadcastRoundStart(round: RoundStartPayload): void {
    if (!this.isHost) return;
    this.broadcastFromHost({ type: 'ROUND_START', round });
    this.cb.onRoundStart(round);
  }

  public broadcastRoundEnd(data: RoundEndPayload): void {
    if (!this.isHost) return;
    this.broadcastFromHost({ type: 'ROUND_END', data });
    this.cb.onRoundEnd(data);
  }

  public broadcastMatchEnd(data: MatchEndPayload): void {
    if (!this.isHost || !this.lobbyState) return;
    this.lobbyState.inMatch = false;
    this.broadcastFromHost({ type: 'MATCH_END', data });
    this.cb.onMatchEnd(data);
  }

  public broadcastReturnToLobby(): void {
    if (!this.isHost || !this.lobbyState) return;
    this.lobbyState.inMatch = false;
    const state = this.cloneLobbyState();
    this.broadcastFromHost({ type: 'RETURN_TO_LOBBY', state });
    this.cb.onReturnToLobby(state);
  }

  public sendLocalPose(pose: PlayerPoseInput): void {
    if (!this.connected || this.isHost) return;
    this.sendToHost({ type: 'CLIENT_STATE', playerId: this.localPlayerId, pose });
  }

  public broadcastSnapshot(snapshot: WorldSnapshot): void {
    if (!this.isHost) return;
    this.broadcastFromHost({ type: 'WORLD_SNAPSHOT', snapshot });
  }

  public sendShot(shot: NetShotPayload): void {
    if (!this.connected) return;
    if (this.isHost) {
      this.cb.onHostShotReceived(shot);
    } else {
      this.sendToHost({ type: 'SHOT_EVENT', shot });
    }
  }

  public broadcastShotFx(shot: NetShotPayload, excludeId?: string): void {
    if (!this.isHost) return;
    this.broadcastFromHost({ type: 'SHOT_FX', shot }, excludeId);
  }

  public sendOrdnanceThrow(data: NetOrdnancePayload): void {
    if (!this.connected) return;
    if (this.isHost) {
      this.broadcastFromHost({ type: 'ORDNANCE_THROW', data }, data.ownerId);
    } else {
      this.sendToHost({ type: 'ORDNANCE_THROW', data });
    }
  }

  public broadcastDamage(data: NetDamagePayload): void {
    if (!this.isHost) return;
    this.broadcastFromHost({ type: 'DAMAGE_EVENT', data });
    this.cb.onDamage(data);
  }

  public broadcastKill(data: NetKillPayload): void {
    if (!this.isHost || !this.lobbyState) return;
    const attacker = this.lobbyState.players.find((p) => p.id === data.attackerId);
    if (attacker && data.attackerId !== data.victimId) attacker.kills += 1;
    const victim = this.lobbyState.players.find((p) => p.id === data.victimId);
    if (victim) victim.deaths += 1;
    this.broadcastFromHost({ type: 'KILL_EVENT', data });
    this.cb.onKill(data);
  }

  public sendHealComplete(kind: 'bandage' | 'medkit'): void {
    if (!this.connected) return;
    const data: NetHealPayload = { playerId: this.localPlayerId, kind };
    if (this.isHost) {
      this.cb.onHostHealReceived(data);
    } else {
      this.sendToHost({ type: 'HEAL_COMPLETE', data });
    }
  }

  public broadcastLootSpawn(data: NetLootSpawnPayload): void {
    if (!this.isHost) return;
    this.broadcastFromHost({ type: 'LOOT_SPAWN', data });
    this.cb.onLootSpawn(data);
  }

  public requestLootPickup(dropId: string): void {
    if (!this.connected) return;
    if (this.isHost) {
      this.cb.onHostLootPickupReq(dropId, this.localPlayerId);
    } else {
      this.sendToHost({ type: 'LOOT_PICKUP_REQ', dropId, pickerId: this.localPlayerId });
    }
  }

  public broadcastLootPicked(data: NetLootPickupPayload): void {
    if (!this.isHost) return;
    this.broadcastFromHost({ type: 'LOOT_PICKED', data });
    this.cb.onLootPicked(data);
  }

  public leaveLobby(notify = true): void {
    this.clearJoinTimers();
    if (this.hostReconnectTimeout !== null) {
      window.clearTimeout(this.hostReconnectTimeout);
      this.hostReconnectTimeout = null;
    }
    for (const t of this.hostRelayRetryTimers.values()) {
      window.clearTimeout(t);
    }
    this.hostRelayRetryTimers.clear();
    if (this.clientRelayReconnectTimeout !== null) {
      window.clearTimeout(this.clientRelayReconnectTimeout);
      this.clientRelayReconnectTimeout = null;
    }
    this.stopKeepalive();
    if (notify) {
      this.sendDisconnectNotice();
    }
    this.connected = false;
    this.isHost = false;
    this.hostPeerOpenedOnce = false;
    this.hostPeerOpen = false;
    this.lobbyState = null;
    this.activeClientLink = null;
    this.clientRelayRoomCode = null;

    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {}
      this.hostConn = null;
    }
    for (const c of this.clientConns.values()) {
      try {
        c.close();
      } catch {}
    }
    this.clientConns.clear();
    this.clientTransport.clear();
    this.clientRelayBroker.clear();
    this.relayLastSeen.clear();

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }
    for (const link of this.hostRelayLinks.values()) {
      link.close();
    }
    this.hostRelayLinks.clear();
    if (this.clientRelayLink) {
      this.clientRelayLink.close();
      this.clientRelayLink = null;
    }
    for (const bc of this.bcChannels) {
      try {
        bc.close();
      } catch {}
    }
    this.bcChannels = [];
  }

  private sendDisconnectNotice(): void {
    if (!this.connected) return;
    if (this.isHost) {
      this.broadcastFromHost({ type: 'HOST_CLOSED' });
    } else {
      this.sendToHost({ type: 'LEAVE', playerId: this.localPlayerId });
    }
  }

  private clearJoinRetry(): void {
    if (this.joinRetryInterval !== null) {
      window.clearInterval(this.joinRetryInterval);
      this.joinRetryInterval = null;
    }
  }

  private clearJoinTimers(): void {
    if (this.joinTimeout !== null) {
      window.clearTimeout(this.joinTimeout);
      this.joinTimeout = null;
    }
    this.clearJoinRetry();
    if (this.relayStartTimeout !== null) {
      window.clearTimeout(this.relayStartTimeout);
      this.relayStartTimeout = null;
    }
    if (this.relayRetryInterval !== null) {
      window.clearInterval(this.relayRetryInterval);
      this.relayRetryInterval = null;
    }
    if (this.relayBrokerFailoverTimeout !== null) {
      window.clearTimeout(this.relayBrokerFailoverTimeout);
      this.relayBrokerFailoverTimeout = null;
    }
  }

  private openBroadcastChannel(code: string): void {
    if (typeof BroadcastChannel === 'undefined') return;
    for (const prefix of [PEER_PREFIX, LEGACY_PEER_PREFIX]) {
      const bc = new BroadcastChannel(`${prefix}${code}`);
      this.bcChannels.push(bc);
      bc.onmessage = (ev) => {
        const env = ev.data as Envelope | undefined;
        if (!env || env.fromId === this.localPlayerId) return;
        if (env.excludeId === this.localPlayerId) return;
        if (env.toId !== '*' && env.toId !== this.localPlayerId) return;
        if (this.isHost) {
          this.handleHostPacket(env.packet, env.fromId, 'local');
        } else {
          this.handleClientPacket(env.packet, 'local');
        }
      };
    }
  }

  private postLocal(toId: string, packet: WirePacket, excludeId?: string): void {
    for (const bc of this.bcChannels) {
      try {
        bc.postMessage({ fromId: this.localPlayerId, toId, excludeId, packet } satisfies Envelope);
      } catch {}
    }
  }

  private attachHostWebRtcConn(conn: DataConnection): void {
    let boundPlayerId: string | null = null;
    conn.on('data', (raw) => {
      const pkt = raw as WirePacket;
      if (pkt.type === 'JOIN_REQ' || pkt.type === 'LINK_CONFIRM') {
        boundPlayerId = pkt.playerId;
      }
      this.handleHostPacket(pkt, boundPlayerId ?? conn.peer, 'webrtc', conn);
    });
    conn.on('close', () => {
      if (
        boundPlayerId &&
        this.clientTransport.get(boundPlayerId) === 'webrtc' &&
        this.clientConns.get(boundPlayerId) === conn
      ) {
        this.removePlayerFromHost(boundPlayerId);
      }
    });
  }

  private handleHostPacket(
    pkt: WirePacket,
    fromId: string,
    transport: TransportKind,
    conn?: DataConnection,
    relayBrokerUrl?: string
  ): void {
    if (!this.isHost || !this.lobbyState) return;

    if (pkt.type === 'LINK_CONFIRM') {
      // Client explicitly confirms its winning transport (eliminates any WebRTC vs Relay race!)
      if (this.lobbyState.players.some((p) => p.id === pkt.playerId)) {
        this.clientTransport.set(pkt.playerId, transport);
        if (transport === 'webrtc' && conn) {
          this.clientConns.set(pkt.playerId, conn);
          this.clientRelayBroker.delete(pkt.playerId);
        } else if (transport === 'relay' && relayBrokerUrl) {
          this.clientRelayBroker.set(pkt.playerId, relayBrokerUrl);
          this.relayLastSeen.set(pkt.playerId, Date.now());
        } else if (transport === 'local') {
          this.clientRelayBroker.delete(pkt.playerId);
        }
      }
      return;
    }

    if (pkt.type === 'JOIN_REQ') {
      // If the same player retries JOIN_REQ (e.g. racing WebRTC + Relay, or missed WELCOME),
      // avoid downgrading an already-open higher-priority link, and re-send WELCOME on this transport!
      if (this.lobbyState.players.some((p) => p.id === pkt.playerId)) {
        const current = this.clientTransport.get(pkt.playerId);
        const existingWebRtcOpen =
          current === 'webrtc' &&
          Boolean(
            this.clientConns.get(pkt.playerId)?.open ||
              this.clientConns.get(pkt.playerId)?.dataChannel?.readyState === 'open'
          );
        const shouldAdopt =
          !current ||
          transport === current ||
          transport === 'local' ||
          (transport === 'webrtc' && current === 'relay') ||
          (transport === 'relay' && current === 'webrtc' && !existingWebRtcOpen);

        if (shouldAdopt) {
          this.clientTransport.set(pkt.playerId, transport);
          if (transport === 'webrtc' && conn) {
            this.clientConns.set(pkt.playerId, conn);
          } else if (transport === 'relay' && relayBrokerUrl) {
            this.clientRelayBroker.set(pkt.playerId, relayBrokerUrl);
            this.relayLastSeen.set(pkt.playerId, Date.now());
          }
        }
        const snapshot = this.cloneLobbyState();
        this.sendDirectFromHost(
          pkt.playerId,
          { type: 'WELCOME', state: snapshot, assignedId: pkt.playerId },
          transport,
          conn,
          relayBrokerUrl
        );
        return;
      }
      if (this.lobbyState.inMatch) {
        this.sendDirectFromHost(
          pkt.playerId,
          { type: 'JOIN_REJECT', reason: 'Match is already in progress.' },
          transport,
          conn,
          relayBrokerUrl
        );
        return;
      }
      const blueCount = this.lobbyState.players.filter((p) => p.team === 'blue').length;
      const redCount = this.lobbyState.players.filter((p) => p.team === 'red').length;
      if (blueCount >= MAX_PLAYERS_PER_TEAM && redCount >= MAX_PLAYERS_PER_TEAM) {
        this.sendDirectFromHost(
          pkt.playerId,
          { type: 'JOIN_REJECT', reason: `Lobby full (max ${MAX_PLAYERS_PER_TEAM} per team).` },
          transport,
          conn,
          relayBrokerUrl
        );
        return;
      }

      // Auto-balance: prefer the team with fewer players (so 2nd joiner immediately goes Red -> 1v1 ready!)
      const assignedTeam: LobbyTeam = redCount <= blueCount && redCount < MAX_PLAYERS_PER_TEAM ? 'red' : 'blue';
      const slotIndex = assignedTeam === 'blue' ? blueCount : redCount;
      const cleanName = sanitizePlayerName(pkt.name) || `OP-${this.lobbyState.players.length + 1}`;

      this.clientTransport.set(pkt.playerId, transport);
      if (transport === 'webrtc' && conn) {
        this.clientConns.set(pkt.playerId, conn);
      } else if (transport === 'relay' && relayBrokerUrl) {
        this.clientRelayBroker.set(pkt.playerId, relayBrokerUrl);
        this.relayLastSeen.set(pkt.playerId, Date.now());
      }

      this.lobbyState.players.push({
        id: pkt.playerId,
        name: cleanName,
        team: assignedTeam,
        characterId: pkt.characterId ?? 'shadow',
        isHost: false,
        slotIndex,
        kills: 0,
        deaths: 0,
      });
      this.reindexTeamSlots();

      const snapshot = this.cloneLobbyState();
      this.sendDirectFromHost(
        pkt.playerId,
        { type: 'WELCOME', state: snapshot, assignedId: pkt.playerId },
        transport,
        conn,
        relayBrokerUrl
      );
      this.broadcastFromHost({ type: 'LOBBY_STATE', state: snapshot }, pkt.playerId);
      this.cb.onLobbyState(snapshot);
      return;
    }

    if (pkt.type === 'SWITCH_TEAM') {
      this.applySwitchTeamOnHost(pkt.playerId, pkt.team);
      return;
    }

    if (pkt.type === 'SELECT_CHARACTER') {
      this.applySelectCharacterOnHost(pkt.playerId, pkt.characterId);
      return;
    }

    if (pkt.type === 'LEAVE') {
      this.removePlayerFromHost(pkt.playerId);
      return;
    }

    if (pkt.type === 'CLIENT_STATE') {
      this.cb.onClientPose(pkt.playerId, pkt.pose);
      return;
    }

    if (pkt.type === 'SHOT_EVENT') {
      this.cb.onHostShotReceived(pkt.shot);
      return;
    }

    if (pkt.type === 'ORDNANCE_THROW') {
      // Relay to everyone else + spawn locally on Host!
      this.broadcastFromHost({ type: 'ORDNANCE_THROW', data: pkt.data }, pkt.data.ownerId);
      this.cb.onOrdnance(pkt.data);
      return;
    }

    if (pkt.type === 'HEAL_COMPLETE') {
      this.cb.onHostHealReceived(pkt.data);
      return;
    }

    if (pkt.type === 'LOOT_PICKUP_REQ') {
      this.cb.onHostLootPickupReq(pkt.dropId, pkt.pickerId);
      return;
    }

    void fromId;
  }

  private applySwitchTeamOnHost(playerId: string, targetTeam: LobbyTeam): void {
    if (!this.lobbyState || this.lobbyState.inMatch) return;
    const player = this.lobbyState.players.find((p) => p.id === playerId);
    if (!player || player.team === targetTeam) return;
    const targetCount = this.lobbyState.players.filter((p) => p.team === targetTeam).length;
    if (targetCount >= MAX_PLAYERS_PER_TEAM) return;
    player.team = targetTeam;
    this.reindexTeamSlots();
    const state = this.cloneLobbyState();
    this.broadcastFromHost({ type: 'LOBBY_STATE', state });
    this.cb.onLobbyState(state);
  }

  private applySelectCharacterOnHost(playerId: string, characterId: CharacterId): void {
    if (!this.lobbyState || this.lobbyState.inMatch) return;
    const player = this.lobbyState.players.find((p) => p.id === playerId);
    if (!player || player.isBot) return;
    // Allow multiple players in TDM to freely pick the exact same character!
    player.characterId = characterId;
    const state = this.cloneLobbyState();
    this.broadcastFromHost({ type: 'LOBBY_STATE', state });
    this.cb.onLobbyState(state);
  }

  private removePlayerFromHost(playerId: string): void {
    if (!this.lobbyState) return;
    const idx = this.lobbyState.players.findIndex((p) => p.id === playerId);
    if (idx < 0) return;
    const removed = this.lobbyState.players[idx];
    this.lobbyState.players.splice(idx, 1);
    this.clientConns.delete(playerId);
    this.clientTransport.delete(playerId);
    this.clientRelayBroker.delete(playerId);
    this.relayLastSeen.delete(playerId);
    this.reindexTeamSlots();

    const state = this.cloneLobbyState();
    this.broadcastFromHost({ type: 'LOBBY_STATE', state });
    this.cb.onLobbyState(state);
    this.cb.onPlayerDisconnected(removed.id, removed.name);
  }

  private reindexTeamSlots(): void {
    if (!this.lobbyState) return;
    let b = 0;
    let r = 0;
    for (const p of this.lobbyState.players) {
      if (p.team === 'blue') p.slotIndex = b++;
      else p.slotIndex = r++;
    }
  }

  private handleClientPacket(pkt: WirePacket, transport: TransportKind): void {
    if (this.isHost) return;

    if (pkt.type === 'WELCOME') {
      if (this.connected) return;
      this.clearJoinTimers();
      this.activeClientLink = transport;
      this.connected = true;
      this.lobbyState = pkt.state;

      // Clean up the losing transports so we never hold unused sockets/peers during a match
      if (transport !== 'webrtc') {
        if (this.hostConn) {
          try {
            this.hostConn.close();
          } catch {}
          this.hostConn = null;
        }
        if (this.peer) {
          try {
            this.peer.destroy();
          } catch {}
          this.peer = null;
        }
      }
      if (transport !== 'relay' && this.clientRelayLink) {
        this.clientRelayLink.close();
        this.clientRelayLink = null;
      }
      if (transport !== 'local' && this.bcChannels.length > 0) {
        for (const bc of this.bcChannels) {
          try {
            bc.close();
          } catch {}
        }
        this.bcChannels = [];
      }

      // Confirm exact winning transport back to Host so Host & Client agree 100%
      this.sendToHost({ type: 'LINK_CONFIRM', playerId: this.localPlayerId });

      const label =
        transport === 'webrtc'
          ? 'CONNECTED ONLINE'
          : transport === 'relay'
            ? 'CONNECTED ONLINE (RELAY)'
            : 'CONNECTED';
      this.cb.onStatus(label, true);
      this.cb.onLobbyState(this.cloneLobbyState());
      this.startKeepalive();
      return;
    }

    if (pkt.type === 'JOIN_REJECT') {
      this.clearJoinTimers();
      this.leaveLobby(false);
      this.cb.onError(pkt.reason);
      return;
    }

    // Ignore packets arriving on an inactive duplicate transport
    if (this.activeClientLink && transport !== this.activeClientLink) return;

    if (pkt.type === 'HOST_CLOSED') {
      this.handleHostDrop();
      return;
    }

    if (pkt.type === 'LOBBY_STATE') {
      this.lobbyState = pkt.state;
      this.cb.onLobbyState(this.cloneLobbyState());
    } else if (pkt.type === 'MATCH_START') {
      this.lobbyState = pkt.state;
      this.cb.onMatchStart(this.cloneLobbyState(), pkt.round);
    } else if (pkt.type === 'ROUND_START') {
      this.cb.onRoundStart(pkt.round);
    } else if (pkt.type === 'ROUND_END') {
      this.cb.onRoundEnd(pkt.data);
    } else if (pkt.type === 'MATCH_END') {
      if (this.lobbyState) {
        this.lobbyState.inMatch = false;
        this.lobbyState.players = pkt.data.players;
      }
      this.cb.onMatchEnd(pkt.data);
    } else if (pkt.type === 'RETURN_TO_LOBBY') {
      this.lobbyState = pkt.state;
      this.cb.onReturnToLobby(this.cloneLobbyState());
    } else if (pkt.type === 'WORLD_SNAPSHOT') {
      this.cb.onSnapshot(pkt.snapshot);
    } else if (pkt.type === 'SHOT_FX') {
      this.cb.onShotFx(pkt.shot);
    } else if (pkt.type === 'ORDNANCE_THROW') {
      this.cb.onOrdnance(pkt.data);
    } else if (pkt.type === 'DAMAGE_EVENT') {
      this.cb.onDamage(pkt.data);
    } else if (pkt.type === 'KILL_EVENT') {
      this.cb.onKill(pkt.data);
    } else if (pkt.type === 'LOOT_SPAWN') {
      this.cb.onLootSpawn(pkt.data);
    } else if (pkt.type === 'LOOT_PICKED') {
      this.cb.onLootPicked(pkt.data);
    }
  }

  private handleHostDrop(): void {
    this.leaveLobby(false);
    this.cb.onHostDisconnected();
  }

  private sendDirectFromHost(
    targetId: string,
    pkt: WirePacket,
    transport: TransportKind,
    conn?: DataConnection,
    relayBrokerUrl?: string
  ): void {
    if (transport === 'webrtc') {
      const c = conn ?? this.clientConns.get(targetId);
      if (!c) return;
      const ready = c.open || c.dataChannel?.readyState === 'open';
      if (ready) {
        if (pkt.type === 'WORLD_SNAPSHOT' && (c.dataChannel?.bufferedAmount ?? 0) > 32768) {
          return;
        }
        try {
          c.send(pkt);
        } catch {}
      } else if (pkt.type !== 'WORLD_SNAPSHOT') {
        c.once('open', () => {
          try {
            c.send(pkt);
          } catch {}
        });
      }
    } else if (transport === 'relay') {
      if (!this.lobbyState) return;
      const broker = relayBrokerUrl ?? this.clientRelayBroker.get(targetId);
      if (!broker) return;
      const link = this.hostRelayLinks.get(broker);
      if (!link?.ready) return;
      if (pkt.type === 'WORLD_SNAPSHOT' && link.bufferedAmount > 24576) return;
      link.publish(relayTopicH2C(this.lobbyState.code), {
        fromId: this.localPlayerId,
        toId: targetId,
        packet: pkt,
      } satisfies Envelope);
    } else {
      this.postLocal(targetId, pkt);
    }
  }

  private broadcastFromHost(pkt: WirePacket, excludeId?: string): void {
    if (!this.lobbyState) return;
    let hasLocalRecipient = false;
    const relayBrokersNeeded = new Set<string>();

    for (const p of this.lobbyState.players) {
      if (p.id === this.localPlayerId || p.id === excludeId) continue;
      const transport = this.clientTransport.get(p.id);
      if (!transport) continue;
      if (transport === 'webrtc') {
        this.sendDirectFromHost(p.id, pkt, 'webrtc');
      } else if (transport === 'local') {
        hasLocalRecipient = true;
      } else if (transport === 'relay') {
        const broker = this.clientRelayBroker.get(p.id);
        if (broker) relayBrokersNeeded.add(broker);
      }
    }

    if (hasLocalRecipient) {
      this.postLocal('*', pkt, excludeId);
    }

    // Batched 1-publish-per-broker fan-out for all relay clients (cuts upload up to 7x!)
    const h2cTopic = relayTopicH2C(this.lobbyState.code);
    for (const broker of relayBrokersNeeded) {
      const link = this.hostRelayLinks.get(broker);
      if (!link?.ready) continue;
      if (pkt.type === 'WORLD_SNAPSHOT' && link.bufferedAmount > 24576) continue;
      link.publish(h2cTopic, {
        fromId: this.localPlayerId,
        toId: '*',
        excludeId,
        packet: pkt,
      } satisfies Envelope);
    }
  }

  private sendToHost(pkt: WirePacket): void {
    if (this.activeClientLink === 'webrtc' && this.hostConn?.open) {
      if (pkt.type === 'CLIENT_STATE' && (this.hostConn.dataChannel?.bufferedAmount ?? 0) > 24576) {
        return;
      }
      try {
        this.hostConn.send(pkt);
      } catch {}
    } else if (this.activeClientLink === 'relay' && this.clientRelayLink?.ready && this.clientRelayRoomCode) {
      if (pkt.type === 'CLIENT_STATE' && this.clientRelayLink.bufferedAmount > 24576) {
        return;
      }
      this.clientRelayLink.publish(relayTopicC2H(this.clientRelayRoomCode), {
        fromId: this.localPlayerId,
        toId: '*',
        packet: pkt,
      } satisfies Envelope);
    } else if (this.activeClientLink === 'local') {
      this.postLocal('*', pkt);
    }
  }

  private cloneLobbyState(): LobbyState {
    const s = this.lobbyState!;
    return {
      code: s.code,
      map: s.map,
      inMatch: s.inMatch,
      players: s.players.map((p) => ({ ...p })),
    };
  }
}
