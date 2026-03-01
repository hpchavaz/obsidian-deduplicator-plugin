import { Plugin, WorkspaceLeaf } from 'obsidian';
import { DeduplicatorView, VIEW_TYPE_DEDUPLICATOR } from "./view";
import { DeduplicatorSettingTab } from "./settings";

/**
 * Categorized Pattern Type.
 */
export type PatternType = 'prefix' | 'suffix' | 'complex';

/**
 * Interface for a cleaning Regex pattern.
 */
export interface CleaningPattern {
	id: string;
	name: string;
	pattern: string;     // Regex or simple string
	replacement: string; // Substitution string
	enabled: boolean;
	type: PatternType;
	isPredetermined?: boolean; // If true, UI will hide regex/replace inputs
}

export interface DeduplicatorPreset {
	id: string;
	name: string;
	criterion: string;
	targetFolder: string;
	ignoredProperties: string;
	autoCleanNames: boolean;
	patterns: CleaningPattern[];
}

interface DeduplicatorSettings {
	criterion: string;
	targetFolder: string;
	ignoredProperties: string;
	autoCleanNames: boolean;
	patterns: CleaningPattern[];
	presets: DeduplicatorPreset[];
}

const DEFAULT_SETTINGS: DeduplicatorSettings = {
	criterion: 'name',
	targetFolder: '',
	ignoredProperties: 'created, modified',
	autoCleanNames: false,
	patterns: [
		// Suffixes (Predetermined)
		{ id: 'seq-suffix', name: 'Sequential Numbering (1, 2, ...)', pattern: '\\s*\\(\\d+\\)$|(\\s*\\d+)+$', replacement: '', enabled: true, type: 'suffix', isPredetermined: true },
		{ id: 'copy-suffix', name: 'Copy Suffix ("copy")', pattern: '\\s+copy$', replacement: '', enabled: true, type: 'suffix', isPredetermined: true },
		{ id: 'date-suffix', name: 'Date at End (YYYY-MM-DD)', pattern: '\\s*\\d{4}-\\d{2}-\\d{2}$', replacement: '', enabled: false, type: 'suffix', isPredetermined: true },

		// Prefixes (Predetermined)
		{ id: 'date-prefix', name: 'Date at Start (YYYY-MM-DD)', pattern: '^\\d{4}-\\d{2}-\\d{2}\\s*', replacement: '', enabled: false, type: 'prefix', isPredetermined: true },
		{ id: 'note-prefix', name: 'Standard "Note: " Prefix', pattern: '^Note:\\s+', replacement: '', enabled: false, type: 'prefix', isPredetermined: true }
	],
	presets: []
}

export default class DeduplicatorPlugin extends Plugin {
	settings: DeduplicatorSettings;

	async onload() {
		await this.loadSettings();
		this.registerView(VIEW_TYPE_DEDUPLICATOR, (leaf) => new DeduplicatorView(leaf));
		this.addRibbonIcon('documents', 'Deduplicator', () => { this.activateView(); });
		this.addCommand({ id: 'open-deduplicator', name: 'Open Deduplicator', callback: () => { this.activateView(); } });
		this.addSettingTab(new DeduplicatorSettingTab(this.app, this));
	}

	async activateView() {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(VIEW_TYPE_DEDUPLICATOR)[0];
		if (!leaf) {
			const newLeaf = (workspace as any).getLeaf('tab') as WorkspaceLeaf | null;
			if (newLeaf) {
				leaf = newLeaf;
				await leaf.setViewState({ type: VIEW_TYPE_DEDUPLICATOR, active: true });
			}
		}
		if (leaf) workspace.revealLeaf(leaf);
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
		this.app.workspace.getLeavesOfType(VIEW_TYPE_DEDUPLICATOR).forEach(leaf => {
			if (leaf.view instanceof DeduplicatorView) leaf.view.renderResults();
		});
	}
}
