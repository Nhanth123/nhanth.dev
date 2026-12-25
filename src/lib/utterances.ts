export const UTTERANCES_ORIGIN = 'https://utteranc.es';
export const UTTERANCES_SCRIPT_SRC = 'https://utteranc.es/client.js';
export const DEFAULT_UTTERANCES_REPO = 'Nhanth123/nhanth.dev';
export const DEFAULT_UTTERANCES_ISSUE_TERM = 'pathname';
export const DEFAULT_UTTERANCES_LABEL = 'comment';

export type UtterancesTheme = 'github-light' | 'github-dark';

export interface UtterancesConfig {
	repo: string;
	issueTerm: string;
	label?: string;
}

export interface UtterancesScriptAttributes {
	src: string;
	repo: string;
	'issue-term': string;
	theme: UtterancesTheme;
	crossorigin: 'anonymous';
	label?: string;
}

export interface ScriptElementLike {
	async: boolean;
	src: string;
	setAttribute(name: string, value: string): void;
}

export interface IframeElementLike {
	readonly contentWindow: {
		postMessage(message: unknown, targetOrigin: string): void;
	} | null;
	addEventListener(type: string, listener: () => void): void;
	removeEventListener(type: string, listener: () => void): void;
}

export interface ElementLike<TScript extends ScriptElementLike = ScriptElementLike> {
	readonly firstChild: unknown;
	appendChild(node: TScript): unknown;
	querySelector(selector: string): unknown;
}

export interface UtterancesControllerOptions<TScript extends ScriptElementLike = ScriptElementLike> {
	container: ElementLike<TScript>;
	config: UtterancesConfig;
	getTheme: () => string | null | undefined;
	createScriptElement: () => TScript;
	observeTheme: (onChange: () => void) => () => void;
	observeIframeMount?: (
		container: ElementLike<TScript>,
		onIframeFound: (iframe: IframeElementLike) => void,
	) => () => void;
}

export interface UtterancesController {
	syncTheme(): void;
	destroy(): void;
}

function isIframeWithPostMessage(node: unknown): node is IframeElementLike {
	if (!node || typeof node !== 'object') return false;
	const candidate = node as { contentWindow?: { postMessage?: unknown } | null };
	return (
		candidate.contentWindow !== null &&
		candidate.contentWindow !== undefined &&
		typeof candidate.contentWindow.postMessage === 'function'
	);
}

export function resolveUtterancesTheme(siteTheme: string | null | undefined): UtterancesTheme {
	return siteTheme === 'dark' ? 'github-dark' : 'github-light';
}

export function buildUtterancesScriptAttributes(
	config: UtterancesConfig,
	siteTheme: string | null | undefined,
): UtterancesScriptAttributes {
	const attrs: UtterancesScriptAttributes = {
		src: UTTERANCES_SCRIPT_SRC,
		repo: config.repo,
		'issue-term': config.issueTerm,
		theme: resolveUtterancesTheme(siteTheme),
		crossorigin: 'anonymous',
	};

	const trimmedLabel = config.label?.trim();
	if (trimmedLabel) {
		attrs.label = trimmedLabel;
	}

	return attrs;
}

export function mountUtterances<TScript extends ScriptElementLike>(
	container: ElementLike<TScript>,
	config: UtterancesConfig,
	siteTheme: string | null | undefined,
	createScriptElement: () => TScript,
): boolean {
	if (container.firstChild) {
		return false;
	}

	const attrs = buildUtterancesScriptAttributes(config, siteTheme);
	const script = createScriptElement();
	script.async = true;
	script.src = attrs.src;
	script.setAttribute('repo', attrs.repo);
	script.setAttribute('issue-term', attrs['issue-term']);
	script.setAttribute('theme', attrs.theme);
	script.setAttribute('crossorigin', attrs.crossorigin);
	if (attrs.label) {
		script.setAttribute('label', attrs.label);
	}

	container.appendChild(script);
	return true;
}

export function syncUtterancesTheme(
	container: Pick<ElementLike, 'querySelector'>,
	siteTheme: string | null | undefined,
): boolean {
	const iframe = container.querySelector('iframe.utterances-frame');
	if (!isIframeWithPostMessage(iframe)) {
		return false;
	}

	iframe.contentWindow!.postMessage(
		{
			type: 'set-theme',
			theme: resolveUtterancesTheme(siteTheme),
		},
		UTTERANCES_ORIGIN,
	);
	return true;
}

export function createUtterancesController<TScript extends ScriptElementLike>(
	options: UtterancesControllerOptions<TScript>,
): UtterancesController {
	const { container, config, getTheme, createScriptElement, observeTheme, observeIframeMount } =
		options;

	let destroyed = false;
	let trackedIframe: IframeElementLike | null = null;

	const syncTheme = () => {
		syncUtterancesTheme(container, getTheme());
	};

	const handleIframeLoad = () => {
		if (!destroyed) {
			syncTheme();
		}
	};

	mountUtterances(container, config, getTheme(), createScriptElement);

	const disconnectTheme = observeTheme(syncTheme);

	let disconnectIframeObserver: (() => void) | null = null;
	if (observeIframeMount) {
		disconnectIframeObserver = observeIframeMount(container, (iframe) => {
			if (destroyed) return;
			if (trackedIframe && trackedIframe !== iframe) {
				trackedIframe.removeEventListener('load', handleIframeLoad);
			}
			trackedIframe = iframe;
			iframe.addEventListener('load', handleIframeLoad);
		});
	}

	return {
		syncTheme,
		destroy() {
			if (destroyed) return;
			destroyed = true;
			disconnectTheme();
			if (disconnectIframeObserver) {
				disconnectIframeObserver();
				disconnectIframeObserver = null;
			}
			if (trackedIframe) {
				trackedIframe.removeEventListener('load', handleIframeLoad);
				trackedIframe = null;
			}
		},
	};
}
