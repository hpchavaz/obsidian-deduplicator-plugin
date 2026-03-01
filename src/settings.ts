import { App, PluginSettingTab, Setting, ButtonComponent, TextComponent, Notice } from "obsidian";
import DeduplicatorPlugin, { CleaningPattern, DeduplicatorPreset, PatternType } from "./main";

export class DeduplicatorSettingTab extends PluginSettingTab {
	plugin: DeduplicatorPlugin;

	constructor(app: App, plugin: DeduplicatorPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		// --- PLUGIN HEADER ---
		const header = containerEl.createDiv({ cls: 'deduplicator-settings-header' });
		header.createEl('h1', { text: 'Obsidian Deduplicator', cls: 'deduplicator-title-h1' });
		header.createEl('p', {
			text: 'Efficiently find and manage duplicate notes and files across your vault using advanced comparison rules. Customize prefixes, suffixes, and regex patterns to normalize filenames before detection.',
			cls: 'setting-item-description'
		});

		const linkContainer = header.createEl('p', { cls: 'setting-item-description' });
		linkContainer.createEl('a', {
			text: 'Documentation and Bug Reports (GitHub)',
			href: 'https://github.com/hpchavaz/obsidian-deduplicator-plugin',
			cls: 'deduplicator-github-link'
		});

		containerEl.createEl('hr');

		containerEl.createEl('h2', { text: 'Core Detection Settings' });

		new Setting(containerEl)
			.setName('Search Criterion')
			.addDropdown(dropdown => dropdown
				.addOption('name', 'Normalized Filename')
				.addOption('name-properties', 'Filename + Frontmatter')
				.addOption('content', 'Full content comparison')
				.setValue(this.plugin.settings.criterion)
				.onChange(async (val) => { this.plugin.settings.criterion = val; await this.plugin.saveSettings(); }));

		new Setting(containerEl)
			.setName('Target Folder')
			.addText(text => text
				.setPlaceholder('All vault')
				.setValue(this.plugin.settings.targetFolder)
				.onChange(async (val) => { this.plugin.settings.targetFolder = val; await this.plugin.saveSettings(); }));

		containerEl.createEl('hr');

		// --- CATEGORIZED RULES ---
		containerEl.createEl('h2', { text: 'Matching Patterns' });

		this.renderSection('prefix', 'Prefix Rules (Start)', 'Removes text from the start of the filename (e.g., "Note: ") before comparison.');
		this.renderSection('suffix', 'Suffix Rules (End)', 'Removes text from the end of the filename (e.g., " (1)", " copy") before comparison.');
		this.renderSection('complex', 'Advanced Transformations', 'Custom Regex rules with support for replacement strings ($1, $2...).');

		containerEl.createEl('hr');

		// --- PRESETS ---
		this.renderPresets();
	}

	private renderSection(type: PatternType, title: string, helpText: string) {
		const { containerEl } = this;

		// Header row with Title + Info Icon + Add Button at the far right
		const headerRow = containerEl.createDiv({ cls: 'deduplicator-section-header' });

		headerRow.createEl('h4', { text: `• ${title}`, cls: 'deduplicator-subsection-title' });

		const infoIcon = headerRow.createSpan({ cls: 'section-info-icon-prominent', attr: { 'aria-label': helpText } });
		infoIcon.innerHTML = 'ⓘ';

		headerRow.createDiv({ cls: 'flex-spacer' });

		new ButtonComponent(headerRow)
			.setButtonText('+')
			.setTooltip(`Add custom ${type} rule`)
			.onClick(async () => {
				this.plugin.settings.patterns.push({
					id: Date.now().toString(),
					name: '',
					pattern: type === 'prefix' ? '^' : type === 'suffix' ? '$' : '',
					replacement: '',
					enabled: true,
					type: type,
					isPredetermined: false
				});
				await this.plugin.saveSettings();
				this.display();
			}).buttonEl.addClass('rule-add-inline-btn');

		const patternsContainer = containerEl.createDiv({ cls: 'deduplicator-rules-container' });
		const patterns = this.plugin.settings.patterns.filter(p => p.type === type);

		patterns.forEach(pattern => {
			const index = this.plugin.settings.patterns.indexOf(pattern);
			const ruleCard = patternsContainer.createDiv({
				cls: 'deduplicator-rule-card single-line' + (pattern.isPredetermined ? ' predetermined' : '')
			});

			const row = ruleCard.createDiv({ cls: 'rule-single-row' });

			// 1. Toggle
			const toggle = row.createEl("input", { attr: { type: "checkbox" }, cls: 'rule-toggle-compact' });
			toggle.checked = pattern.enabled;
			toggle.onchange = async () => {
				const patterns_ref = this.plugin.settings.patterns;
				if (patterns_ref && patterns_ref[index]) {
					patterns_ref[index].enabled = toggle.checked;
					await this.plugin.saveSettings();
				}
			};

			if (pattern.isPredetermined) {
				// 2. Name (Read-only label)
				row.createDiv({ text: pattern.name, cls: 'rule-name-text-compact' });
			} else {
				// 2. Regex
				new TextComponent(row).setPlaceholder('Pattern').setValue(pattern.pattern).onChange(async (val) => {
					const patterns_ref = this.plugin.settings.patterns;
					if (patterns_ref && patterns_ref[index]) {
						patterns_ref[index].pattern = val;
						await this.plugin.saveSettings();
					}
				}).inputEl.addClass('rule-regex-input-compact');

				// 3. Replacement
				new TextComponent(row).setPlaceholder('-> replacement').setValue(pattern.replacement || '').onChange(async (val) => {
					const patterns_ref = this.plugin.settings.patterns;
					if (patterns_ref && patterns_ref[index]) {
						patterns_ref[index].replacement = val;
						await this.plugin.saveSettings();
					}
				}).inputEl.addClass('rule-replace-input-compact');

				// 4. Trash
				const trashBtn = row.createEl("button", { cls: "clickable-icon compact-trash" });
				trashBtn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" fill="none"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"></path></svg>';
				trashBtn.onclick = async () => {
					const patterns_ref = this.plugin.settings.patterns;
					if (patterns_ref) {
						patterns_ref.splice(index, 1);
						await this.plugin.saveSettings();
						this.display();
					}
				};
			}
		});

	}

	private renderPresets() {
		const { containerEl } = this;

		// Header Row for Presets with Import/Export
		const headerRow = containerEl.createDiv({ cls: 'deduplicator-section-header presets-header' });
		headerRow.createEl('h2', { text: 'Saved Presets' });
		headerRow.createDiv({ cls: 'flex-spacer' });

		// Export All
		new ButtonComponent(headerRow)
			.setIcon('download')
			.setTooltip('Export all presets to JSON file')
			.onClick(() => this.exportPresets());

		// Import
		new ButtonComponent(headerRow)
			.setIcon('upload')
			.setTooltip('Import presets from JSON file')
			.onClick(() => this.importPresets());

		const presetWrapper = containerEl.createDiv({ cls: 'deduplicator-presets-wrapper' });

		const presets = this.plugin.settings.presets || [];
		if (presets.length === 0) {
			presetWrapper.createEl('p', { text: 'No presets saved yet.', cls: 'setting-item-description' });
		}

		presets.forEach((preset, index) => {
			const presetItem = presetWrapper.createDiv({ cls: 'preset-item-card' });

			// Name Input (Rename on the fly)
			new TextComponent(presetItem)
				.setValue(preset.name)
				.setPlaceholder('Preset Name')
				.onChange(async (val) => {
					if (presets[index]) {
						presets[index].name = val;
						await this.plugin.saveSettings();
					}
				}).inputEl.addClass('preset-name-input');

			const presetActions = presetItem.createDiv({ cls: 'preset-actions' });

			// Load Button
			new ButtonComponent(presetActions)
				.setButtonText('Apply')
				.setTooltip('Load this configuration')
				.onClick(async () => {
					this.plugin.settings.criterion = preset.criterion;
					this.plugin.settings.targetFolder = preset.targetFolder;
					this.plugin.settings.patterns = JSON.parse(JSON.stringify(preset.patterns));
					await this.plugin.saveSettings();
					this.display();
				});

			// Update Button (Save current over this)
			const updateBtn = presetActions.createEl("button", { cls: "clickable-icon", attr: { "aria-label": "Update with current settings" } });
			updateBtn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" fill="none"><path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"></path></svg>';
			updateBtn.onclick = async () => {
				this.plugin.settings.presets[index] = {
					...preset,
					criterion: this.plugin.settings.criterion,
					targetFolder: this.plugin.settings.targetFolder,
					patterns: JSON.parse(JSON.stringify(this.plugin.settings.patterns))
				};
				await this.plugin.saveSettings();
				new Notice(`Preset "${preset.name}" updated with current settings.`);
			};

			// Delete Button
			const deleteBtn = presetActions.createEl("button", { cls: "clickable-icon trash-icon", attr: { "aria-label": "Delete preset" } });
			deleteBtn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" fill="none"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"></path></svg>';
			deleteBtn.onclick = async () => {
				this.plugin.settings.presets.splice(index, 1);
				await this.plugin.saveSettings();
				this.display();
			};
		});

		// Add New Preset Button
		new Setting(containerEl)
			.setName('Create New Preset')
			.setDesc('Save your current criteria and rules as a new preset.')
			.addButton(btn => btn
				.setButtonText('Save Current Config')
				.setCta()
				.onClick(async () => {
					const name = prompt("Enter a name for the new preset:");
					if (!name) return;

					this.plugin.settings.presets.push({
						id: Date.now().toString(),
						name: name,
						criterion: this.plugin.settings.criterion,
						targetFolder: this.plugin.settings.targetFolder,
						ignoredProperties: this.plugin.settings.ignoredProperties || '',
						autoCleanNames: !!this.plugin.settings.autoCleanNames,
						patterns: JSON.parse(JSON.stringify(this.plugin.settings.patterns))
					});
					await this.plugin.saveSettings();
					this.display();
				}));
	}

	private exportPresets() {
		const data = JSON.stringify(this.plugin.settings.presets, null, 2);
		const blob = new Blob([data], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `deduplicator-presets-${new Date().toISOString().split('T')[0]}.json`;
		a.click();
		URL.revokeObjectURL(url);
		new Notice("Presets exported successfully.");
	}

	private importPresets() {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = '.json';
		input.onchange = async (e) => {
			const file = (e.target as HTMLInputElement).files?.[0];
			if (!file) return;
			const reader = new FileReader();
			reader.onload = async (e) => {
				try {
					const content = e.target?.result as string;
					const imported = JSON.parse(content);
					if (Array.isArray(imported)) {
						this.plugin.settings.presets = [...(this.plugin.settings.presets || []), ...imported];
						await this.plugin.saveSettings();
						this.display();
						new Notice(`Imported ${imported.length} presets.`);
					} else {
						new Notice("Invalid file format: must be a JSON array of presets.");
					}
				} catch (err) {
					new Notice("Failed to import presets: Invalid JSON file.");
				}
			};
			reader.readAsText(file);
		};
		input.click();
	}
}
