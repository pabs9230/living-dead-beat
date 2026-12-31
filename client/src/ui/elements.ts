export function CreateElement<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
	const element = document.createElement(tag);
	element.className = className;
	element.textContent = text;
	return element;
}

export function CreateButton(className: string, text: string, onClick: () => void): HTMLButtonElement {
	const button = CreateElement('button', className, text);
	button.type = 'button';
	button.addEventListener('click', () => {
		onClick();
		// Otherwise the next Space, meant as a dash, would press it again.
		button.blur();
	});
	return button;
}
