import { type AbilitySlot } from '../../shared/src/combat';
import { IsPlayableCreep } from '../../shared/src/creeps';
import { ClientToServerEvent, LobbyError } from '../../shared/src/types';
import { Lobby } from './lobby/Lobby';
import { LobbyManager } from './lobby/LobbyManager';
import { PlayerProfile } from './lobby/player_factory';

const CHAT_COOLDOWN_MS = 1000; // 1 second between chat messages
const NICKNAME_MAX_LENGTH = 20;
const CHAT_MAX_LENGTH = 200;
const ACTION_ANIMATION_DURATION_MS = 600;
const chatCooldowns = new Map<string, number>();

function castAndAnimate(lobby: Lobby, playerId: string, slot: AbilitySlot, x?: number, y?: number): void {
  const gameState = lobby.GetGame(playerId);
  const success = gameState.tryCastAbility(playerId, slot, x, y);
  if (!success) return;
  lobby.SendState();
  const player = gameState.getPlayer(playerId);
  const castDuration = player?.castState?.castDurationMs ?? ACTION_ANIMATION_DURATION_MS;
  const resetDelay = Math.max(ACTION_ANIMATION_DURATION_MS, castDuration);
  setTimeout(() => {
    if (gameState.isBatUltimateChanneling(playerId)) return;
    const p = gameState.getPlayer(playerId);
    if (p && p.action !== 'move') {
      p.action = 'idle';
      p.castState = null;
      lobby.SendState();
    }
  }, resetDelay);
}

function ReadProfile(id: string, nickname: unknown, design: unknown): PlayerProfile | null {
  if (typeof nickname !== 'string' || !IsPlayableCreep(design)) return null;
  const trimmed = nickname.trim().slice(0, NICKNAME_MAX_LENGTH);
  return trimmed ? { id, nickname: trimmed, design } : null;
}

export function ForgetClient(playerId: string, lobbies: LobbyManager): void {
  lobbies.Leave(playerId);
  chatCooldowns.delete(playerId);
}

export function handleClientMessage(playerId: string, message: ClientToServerEvent, lobbies: LobbyManager): void {
  const lobby = lobbies.Get(playerId);
  if (!lobby) {
    let error: LobbyError | null = null;
    if (message.type === 'lobby_create') {
      const profile = ReadProfile(playerId, message.nickname, message.creepDesign);
      if (profile) error = lobbies.Create(profile);
    } else if (message.type === 'lobby_join') {
      const profile = ReadProfile(playerId, message.nickname, message.creepDesign);
      if (profile && typeof message.code === 'string') error = lobbies.Join(message.code, profile);
    }
    if (error) lobbies.Send(playerId, { type: 'lobby_error', reason: error });
    return;
  }

  const gameState = lobby.GetGame(playerId);
  switch (message.type) {
    case 'lobby_select_creep': {
      if (IsPlayableCreep(message.creepDesign)) lobby.SelectCreep(playerId, message.creepDesign);
      break;
    }

    case 'lobby_set_public': {
      if (typeof message.isPublic === 'boolean') lobby.SetPublic(playerId, message.isPublic);
      break;
    }

    case 'lobby_start': {
      lobby.Start(playerId);
      break;
    }

    case 'lobby_enter': {
      lobby.EnterMatch(playerId);
      break;
    }

    case 'player_move': {
      if (typeof message.x !== 'number' || typeof message.y !== 'number') return;
      const player = gameState.getPlayer(playerId);
      if (!player) return;
      gameState.updatePlayerPosition(playerId, message.x, message.y, message.epoch);
      break;
    }

    case 'player_attack': {
      const player = gameState.getPlayer(playerId);
      if (!player) return;
      if (player.isDead) return;
      castAndAnimate(lobby, playerId, 'basic', message.x, message.y);
      break;
    }

    case 'player_dodge': {
      const player = gameState.getPlayer(playerId);
      if (!player) return;
      if (player.isDead) return;
      castAndAnimate(lobby, playerId, 'dodge', message.x, message.y);
      break;
    }

    case 'ability_cast': {
      const player = gameState.getPlayer(playerId);
      if (!player) return;
      if (player.isDead) return;
      castAndAnimate(lobby, playerId, message.slot, message.x, message.y);
      break;
    }

    case 'ability_hold': {
      const player = gameState.getPlayer(playerId);
      if (!player) return;
      if (player.isDead) return;
      if (message.slot !== 'ultimate') return;

      if (message.isHolding) {
        castAndAnimate(lobby, playerId, message.slot, message.x, message.y);
      } else {
        gameState.releaseHeldAbility(playerId, message.slot);
        lobby.SendState();
      }
      break;
    }

    case 'ascension_pick': {
      if (gameState.PickAscension(playerId, message.cardIndex)) lobby.SendState();
      break;
    }

    case 'player_toggle_pvp': {
      const player = gameState.getPlayer(playerId);
      if (!player) return;
      if (typeof message.enabled !== 'boolean') return;
      player.pvpEnabled = message.enabled;
      lobby.SendState();
      break;
    }

    case 'chat_message': {
      if (!message.text || typeof message.text !== 'string') return;
      const player = gameState.getPlayer(playerId);
      if (!player) return;

      // Rate limiting
      const now = Date.now();
      const lastChat = chatCooldowns.get(playerId) || 0;
      if (now - lastChat < CHAT_COOLDOWN_MS) return;
      chatCooldowns.set(playerId, now);

      const text = message.text.trim().slice(0, CHAT_MAX_LENGTH);
      if (!text) return;

      const payload = {
        type: 'chat_broadcast' as const,
        playerId,
        nickname: player.nickname,
        text,
        timestamp: now,
      };

      for (const id of lobby.GetMemberIds()) lobbies.Send(id, payload);
      break;
    }
  }
}
