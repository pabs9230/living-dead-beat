import { ENHANCEMENTS, Enhancement, HIDDEN_ABILITIES, HiddenAbility } from '../../../shared/src/ascension';
import { AbilitySlot, AscensionCard, Player, SessionStateMeta } from '../../../shared/src/types';

const SLOT_LABELS: Record<AbilitySlot, string> = {
	basic: 'Basic attack',
	hidden: 'Hidden ability',
	dodge: 'Dash',
	special: 'Special',
	ultimate: 'Ultimate',
};

type CardText = { kind: string; name: string; description: string };

function DescribeCard(card: AscensionCard, player: Player): CardText {
	if (card.kind === 'hidden') {
		const ability: HiddenAbility = HIDDEN_ABILITIES[card.id];
		const current: HiddenAbility | null = player.hiddenAbilityId && HIDDEN_ABILITIES[player.hiddenAbilityId];
		const action = current?.path === ability.path ? 'Upgrade hidden' : 'Change hidden';
		return {
			kind: `${action} · Tier ${ability.tier}`,
			name: ability.name,
			description: `${ability.description} Cooldown ${ability.cooldownMs / 1000}s.`,
		};
	}
	const enhancement: Enhancement = ENHANCEMENTS[card.id];
	const owned = player.enhancements[card.id] ?? 0;
	const stacks = enhancement.maxStacks > 1 ? ` · ${owned + 1}/${enhancement.maxStacks}` : '';
	return {
		kind: `${enhancement.slot ? SLOT_LABELS[enhancement.slot] : 'General'}${stacks}`,
		name: enhancement.name,
		description: enhancement.description,
	};
}

function CreateText(className: string, text: string): HTMLSpanElement {
	const element = document.createElement('span');
	element.className = className;
	element.textContent = text;
	return element;
}

export class AscensionScreen {
	private readonly root = document.createElement('section');
	private readonly status = CreateText('ascension-status', '');
	private readonly cards = document.createElement('div');
	private shownOffer = '';

	constructor(parent: HTMLElement, private readonly onPick: (cardIndex: number) => void) {
		this.root.id = 'ascension-screen';
		this.root.hidden = true;
		this.root.setAttribute('aria-label', 'Crimson Ascension');
		this.cards.className = 'ascension-cards';
		this.root.append(CreateText('ascension-title', 'Crimson Ascension'), this.status, this.cards);
		parent.appendChild(this.root);

		window.addEventListener('keydown', (event) => {
			if (event.repeat || (event.target as HTMLElement).tagName === 'INPUT') return;
			const cardIndex = ['Digit1', 'Digit2', 'Digit3'].indexOf(event.code);
			if (cardIndex >= 0) this.Pick(cardIndex);
		});
	}

	Update(player: Player | undefined, session: SessionStateMeta | undefined): void {
		const remainingMs = session?.ascensionRemainingMs ?? null;
		// Late arrivals choose in the lobby, without a time limit.
		const hasTimer = remainingMs !== null;
		this.root.hidden = !player || player.isDead || (!hasTimer && !player.ascensionOffer);
		if (this.root.hidden || !player) return;

		const seconds = Math.ceil((remainingMs ?? 0) / 1000);
		const timer = hasTimer ? ` · ${seconds}s` : '';
		const extraPicks = player.pendingPicks > 1 ? ` · ${player.pendingPicks} picks left` : '';
		this.status.textContent = player.ascensionOffer
			? `Choose one${timer}${extraPicks}`
			: `Next wave in ${seconds}s`;

		const offer = JSON.stringify([player.ascensionOffer, player.pendingPicks]);
		if (offer === this.shownOffer) return;
		this.shownOffer = offer;
		this.cards.replaceChildren(...(player.ascensionOffer ?? []).map((card, index) => this.CreateCard(card, index, player)));
	}

	private CreateCard(card: AscensionCard, index: number, player: Player): HTMLButtonElement {
		const text = DescribeCard(card, player);
		const button = document.createElement('button');
		button.type = 'button';
		button.className = `ascension-card ${card.kind}`;
		button.append(
			CreateText('ascension-key', String(index + 1)),
			CreateText('ascension-kind', text.kind),
			CreateText('ascension-name', text.name),
			CreateText('ascension-description', text.description),
		);
		button.addEventListener('click', () => this.Pick(index));
		return button;
	}

	private Pick(cardIndex: number): void {
		const buttons = Array.from(this.cards.querySelectorAll('button'));
		const button = buttons[cardIndex];
		if (this.root.hidden || !button || button.disabled) return;
		for (const other of buttons) other.disabled = true;
		button.classList.add('picked');
		this.onPick(cardIndex);
	}
}
