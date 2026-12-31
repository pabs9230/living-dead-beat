import { HIDDEN_ABILITIES } from '../../../shared/src/ascension';
import { IsPlayableCreep } from '../../../shared/src/creeps';
import { CreepDesign, LobbyMember, LobbyView, MAX_LOBBY_PLAYERS } from '../../../shared/src/types';
import { CREEP_PRESENTATION_ORDER, DescribeEnhancements, getCreepPresentation } from '../domains/creeps/presentation';
import { CreateCreepMiniature } from '../rendering/creep_preview';
import { CreateButton, CreateElement } from './elements';

type LobbyActions = {
	SelectCreep: (design: CreepDesign) => void;
	SetPublic: (isPublic: boolean) => void;
	Start: () => void;
	Enter: () => void;
	Leave: () => void;
};

const STATUS_LABELS: Record<LobbyMember['status'], string> = {
	room: 'In the lobby',
	alive: 'Fighting',
	ghost: 'Ghost',
};

export class LobbyScreen {
	private readonly root = document.createElement('section');
	private readonly code = CreateElement('strong', 'lobby-code');
	private readonly status = CreateElement('p', 'lobby-status');
	private readonly members = CreateElement('ul', 'lobby-members');
	private readonly publicToggle = document.createElement('input');
	private readonly creepButtons = new Map<CreepDesign, HTMLButtonElement>();
	private readonly mainButton: HTMLButtonElement;
	private readonly restoreButton = CreateButton('lobby-button lobby-restore', '', () => this.SetMinimized(false));
	private readonly countdown = CreateElement('div', 'lobby-countdown');
	private shownMembers = '';
	private isPlaying = false;

	constructor(private readonly parent: HTMLElement, actions: LobbyActions) {
		this.root.id = 'lobby-screen';
		this.root.setAttribute('aria-label', 'Lobby');

		const header = CreateElement('div', 'lobby-header');
		header.append(CreateElement('span', '', 'Lobby code'), this.code);
		// Browsers only offer the clipboard on https or localhost.
		if (navigator.clipboard) {
			const copyButton = CreateButton('lobby-button', 'Copy', () => {
				void navigator.clipboard.writeText(this.code.textContent ?? '').then(() => {
					copyButton.textContent = 'Copied';
					window.setTimeout(() => { copyButton.textContent = 'Copy'; }, 1500);
				});
			});
			header.append(copyButton);
		}

		const minimizeButton = CreateButton('lobby-button', '–', () => this.SetMinimized(true));
		minimizeButton.setAttribute('aria-label', 'Minimize the lobby');
		header.append(minimizeButton);

		const publicLabel = CreateElement('label', 'lobby-public');
		this.publicToggle.type = 'checkbox';
		this.publicToggle.addEventListener('change', () => {
			actions.SetPublic(this.publicToggle.checked);
			this.publicToggle.blur();
		});
		publicLabel.append(this.publicToggle, 'Public, anyone can join');

		const creeps = CreateElement('div', 'lobby-creeps');
		for (const design of CREEP_PRESENTATION_ORDER) {
			const { displayName } = getCreepPresentation(design);
			const button = CreateButton('lobby-button lobby-creep', '', () => actions.SelectCreep(design));
			button.disabled = !IsPlayableCreep(design);
			button.title = button.disabled ? `${displayName}, work in progress` : displayName;
			button.setAttribute('aria-label', button.title);
			button.append(CreateCreepMiniature(design));
			if (button.disabled) button.append(CreateElement('span', 'lobby-creep-wip', 'WIP'));
			this.creepButtons.set(design, button);
			creeps.append(button);
		}

		this.mainButton = CreateButton('lobby-button lobby-main', '', () => (this.isPlaying ? actions.Enter() : actions.Start()));
		const footer = CreateElement('div', 'lobby-footer');
		footer.append(this.mainButton, CreateButton('lobby-button', 'Leave', actions.Leave));

		const content = CreateElement('div', 'lobby-content');
		content.append(header, publicLabel, this.status, this.members, CreateElement('h2', '', 'Your creep'), creeps);
		this.root.append(content, footer);
		this.countdown.setAttribute('role', 'status');
		parent.append(this.root, this.restoreButton, this.countdown);
	}

	Update(lobby: LobbyView, playerId: string): void {
		const local = lobby.members.find((member) => member.id === playerId);
		if (!local) return;
		const isInRoom = local.status === 'room';
		const isMaster = lobby.masterId === playerId;
		const seconds = lobby.countdownRemainingMs === null ? null : Math.ceil(lobby.countdownRemainingMs / 1000);
		this.isPlaying = lobby.phase === 'playing';
		this.parent.classList.toggle('in-lobby', isInRoom);
		if (!isInRoom) this.SetMinimized(false);

		this.countdown.textContent = seconds === null ? '' : String(seconds);
		this.code.textContent = lobby.code;
		this.restoreButton.textContent = `Lobby ${lobby.code}`;
		this.publicToggle.checked = lobby.isPublic;
		this.publicToggle.disabled = !isMaster;
		for (const [design, button] of this.creepButtons) button.setAttribute('aria-pressed', String(design === local.design));
		this.UpdateStatus(lobby);
		this.UpdateMainButton(lobby, local, isMaster, seconds);

		const shown = JSON.stringify([lobby.members, lobby.masterId]);
		if (shown === this.shownMembers) return;
		this.shownMembers = shown;
		this.members.replaceChildren(...lobby.members.map((member) => this.CreateMember(member, member.id === lobby.masterId, member === local)));
	}

	// Minimized, the room shows the combat controls so everyone can try their creep.
	SetMinimized(isMinimized: boolean): void {
		this.parent.classList.toggle('lobby-minimized', isMinimized);
	}

	private UpdateStatus({ match, members }: LobbyView): void {
		const players = `${members.length}/${MAX_LOBBY_PLAYERS} players`;
		const wave = match?.bossPhase ? 'Boss' : `Horde ${match?.hordeIndex}/3`;
		this.status.textContent = match ? `${players} · ${match.mapName} · Cycle ${match.cycleCount} · ${wave}` : players;
	}

	private UpdateMainButton(lobby: LobbyView, local: LobbyMember, isMaster: boolean, seconds: number | null): void {
		const master = lobby.members.find((member) => member.id === lobby.masterId);
		let text = isMaster ? 'Into Nihilia' : `Waiting for ${master?.nickname}`;
		let isEnabled = isMaster;
		if (seconds !== null) {
			text = `Into Nihilia in ${seconds}`;
			isEnabled = false;
		} else if (this.isPlaying) {
			isEnabled = local.pendingPicks === 0;
			text = isEnabled ? 'Join the match' : `Buffs left to choose: ${local.pendingPicks}`;
		}
		this.mainButton.textContent = text;
		this.mainButton.disabled = !isEnabled;
	}

	private CreateMember(member: LobbyMember, isMaster: boolean, isLocal: boolean): HTMLLIElement {
		const item = CreateElement('li', isLocal ? 'local' : '');
		const build = [
			member.hiddenAbilityId && HIDDEN_ABILITIES[member.hiddenAbilityId].name,
			DescribeEnhancements(member.enhancements),
		].filter(Boolean).join(', ');
		item.append(
			CreateElement('strong', '', `${isMaster ? '♛ ' : ''}${member.nickname}`),
			CreateElement('span', `lobby-member-status ${member.status}`, STATUS_LABELS[member.status]),
			CreateElement('span', 'lobby-build', `${getCreepPresentation(member.design).displayName}${build ? ` · ${build}` : ''}`),
		);
		return item;
	}
}
