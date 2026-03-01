import { ItemView, WorkspaceLeaf, TFile, Notice, moment } from "obsidian";
import { DeduplicatorEngine, DuplicateGroup, ScanProgress } from "./engine";

export const VIEW_TYPE_DEDUPLICATOR = "deduplicator-view";

type SortKey = 'name' | 'path' | 'size' | 'mtime';
type SortOrder = 'asc' | 'desc';

/**
 * Professional High-Density View for the Duplicate Detector.
 * Features: Batch Trash, Batch Merge with target selection, and Column Sorting.
 */
export class DeduplicatorView extends ItemView {
	engine: DeduplicatorEngine;
	results: DuplicateGroup[] = [];
	selectedFiles: Set<string> = new Set();
	mergeTarget: string | null = null; // Path of the file that will survive the merge

	private progressBar: HTMLProgressElement;
	private statusText: HTMLElement;
	private resultsArea: HTMLElement;
	private batchBar: HTMLElement;
	private currentResultsText = "";

	private sortKey: SortKey = 'mtime';
	private sortOrder: SortOrder = 'desc';

	constructor(leaf: WorkspaceLeaf) {
		super(leaf);
		this.engine = new DeduplicatorEngine(this.app);
	}

	getViewType() { return VIEW_TYPE_DEDUPLICATOR; }

	getDisplayText() {
		const plugin = (this.app as any).plugins.getPlugin("obsidian-deduplicator-plugin");
		return `Duplicate Detector (v${plugin?.manifest.version || "0.0.1"})`;
	}

	async onOpen() {
		const container = this.containerEl.children[1] as HTMLElement;
		if (!container) return;

		container.empty();
		container.addClass("deduplicator-view-container");

		const plugin = (this.app as any).plugins.getPlugin("obsidian-deduplicator-plugin");

		// 1. TOP CONTROLS
		const controlPanel = container.createEl("div", { cls: "deduplicator-control-panel" });

		const critItem = controlPanel.createDiv({ cls: "setting-item" });
		critItem.createDiv({ cls: "setting-item-info" }).createDiv({ cls: "setting-item-name", text: "Criterion" });
		const criterionSelect = critItem.createDiv({ cls: "setting-item-control" }).createEl("select", { cls: "dropdown" });
		[['name', 'Filename'], ['name-properties', 'Filename + Meta'], ['content', 'Content']].forEach(([val, label]) => {
			const opt = criterionSelect.createEl("option", { text: label });
			opt.value = val;
			if (val === plugin.settings.criterion) opt.selected = true;
		});

		const folderItem = controlPanel.createDiv({ cls: "setting-item" });
		folderItem.createDiv({ cls: "setting-item-info" }).createDiv({ cls: "setting-item-name", text: "Target Folder" });
		const folderInput = folderItem.createDiv({ cls: "setting-item-control" }).createEl("input", { cls: "text-input", attr: { type: "text", placeholder: "All vault" } });
		folderInput.value = plugin.settings.targetFolder || "";

		// 2. ACTION BAR
		const navBar = container.createEl("div", { cls: "deduplicator-action-bar" });
		const startBtn = navBar.createEl("button", { text: "Start Scan", cls: "mod-cta" });

		const progressArea = navBar.createDiv({ attr: { style: "display: none; flex-grow: 1; align-items: center; gap: 8px;" } });
		this.progressBar = progressArea.createEl("progress", { attr: { max: 100, value: 0 } });
		this.statusText = progressArea.createEl("span", { text: "0%", attr: { style: "font-size: 0.75em; color: var(--text-muted);" } });

		// 3. BATCH ACTION BAR (Hidden when no selection)
		this.batchBar = container.createEl("div", { cls: "deduplicator-batch-actions", attr: { style: "display: none;" } });
		this.batchBar.createEl("button", { text: "Trash Selected", cls: "mod-warning" }).onClickEvent(() => this.handleBatchTrash());
		this.batchBar.createEl("button", { text: "Merge into Target", cls: "mod-cta" }).onClickEvent(() => this.handleBatchMerge());
		this.batchBar.createEl("button", { text: "Clear Selection" }).onClickEvent(() => { this.selectedFiles.clear(); this.mergeTarget = null; this.renderResults(); });

		this.resultsArea = container.createEl("div", { cls: "deduplicator-results-area" });

		startBtn.addEventListener("click", async () => {
			try {
				progressArea.style.display = "flex";
				this.resultsArea.empty();
				startBtn.disabled = true;
				startBtn.innerText = "Scanning...";
				this.selectedFiles.clear();
				this.mergeTarget = null;
				this.batchBar.style.display = "none";

				const criterion = criterionSelect.value as any;
				const folder = folderInput.value.trim();
				const ignoreProps = plugin.settings.ignoredProperties.split(",").map((s: string) => s.trim()).filter(Boolean);

				this.results = await this.engine.findDuplicates(criterion, folder, ignoreProps, (p: ScanProgress) => {
					const pct = p.total > 0 ? Math.round((p.current / p.total) * 100) : 0;
					this.progressBar.value = pct;
					this.statusText.innerText = `${pct}%`;
				});

				this.renderResults();
			} catch (err) {
				new Notice("Scan failed.");
			} finally {
				startBtn.disabled = false;
				startBtn.innerText = "Start Scan";
				progressArea.style.display = "none";
			}
		});
	}

	private async handleBatchTrash() {
		const files = this.getSelectedFiles();
		if (files.length === 0) return;
		if (!confirm(`Move ${files.length} files to trash?`)) return;

		for (const file of files) {
			await this.app.vault.trash(file, true);
		}
		new Notice(`${files.length} files removed.`);
		this.selectedFiles.clear();
		this.refreshResults();
	}

	private async handleBatchMerge() {
		const files = this.getSelectedFiles();
		if (files.length < 2) {
			new Notice("At least 2 files are needed to merge.");
			return;
		}

		// Use mergeTarget or default to first file
		let targetFile = files.find(f => f.path === this.mergeTarget);
		if (!targetFile) targetFile = files[0];

		if (!confirm(`Merge ${files.length - 1} files into ${targetFile.name}? CONTENT WILL BE APPENDED.`)) return;

		let finalContent = await this.app.vault.read(targetFile);

		for (const file of files) {
			if (file.path === targetFile.path) continue;
			const content = await this.app.vault.read(file);
			finalContent += `\n\n--- MERGED FROM ${file.name} (${moment().format("YYYY-MM-DD")}) ---\n\n` + content;
			await this.app.vault.trash(file, true);
		}

		await this.app.vault.modify(targetFile, finalContent);
		new Notice(`Successfully merged into ${targetFile.name}`);
		this.selectedFiles.clear();
		this.mergeTarget = null;
		this.refreshResults();
	}

	private getSelectedFiles(): TFile[] {
		const files: TFile[] = [];
		this.app.vault.getFiles().forEach(f => {
			if (this.selectedFiles.has(f.path)) files.push(f);
		});
		return files;
	}

	private refreshResults() {
		// Filter out deleted files from current state
		this.results = this.results.map(g => ({
			...g,
			files: g.files.filter(f => this.app.vault.getAbstractFileByPath(f.path) !== null)
		})).filter(g => g.files.length > 1);
		this.renderResults();
	}

	private toggleSort(key: SortKey) {
		if (this.sortKey === key) this.sortOrder = this.sortOrder === 'asc' ? 'desc' : 'asc';
		else { this.sortKey = key; this.sortOrder = 'asc'; }
		this.renderResults();
	}

	renderResults() {
		this.resultsArea.empty();
		if (this.results.length === 0) {
			this.resultsArea.createEl("div", { text: "Clean! No duplicates found.", cls: "deduplicator-summary success" });
			this.batchBar.style.display = "none";
			return;
		}

		this.batchBar.style.display = this.selectedFiles.size > 0 ? "flex" : "none";

		const table = this.resultsArea.createEl("table", { cls: "deduplicator-results-table" });
		const thead = table.createEl("thead");
		const hrow = thead.createEl("tr");

		hrow.createEl("th", { attr: { style: "width: 30px;" } }); // Checkbox
		hrow.createEl("th", { attr: { style: "width: 30px;" }, text: "T" }); // Target indicator

		['FILE', 'PATH', 'SIZE', 'MODIFIED'].forEach((lab, i) => {
			const keys: SortKey[] = ['name', 'path', 'size', 'mtime'];
			const th = hrow.createEl("th", { text: lab, cls: "sortable" });
			if (this.sortKey === keys[i]) {
				th.setText(lab + (this.sortOrder === 'asc' ? ' ▲' : ' ▼'));
				th.addClass("sorted");
			}
			th.onClickEvent(() => this.toggleSort(keys[i]));
		});

		const tbody = table.createEl("tbody");
		this.results.forEach((group, gIdx) => {
			const gHeader = tbody.createEl("tr", { cls: "deduplicator-group-header" });
			gHeader.createEl("td", { text: `Group ${gIdx + 1}`, attr: { colspan: "6" } });

			const sortedFiles = [...group.files].sort((a, b) => {
				let vA: any, vB: any;
				if (this.sortKey === 'name') { vA = a.name; vB = b.name; }
				else if (this.sortKey === 'path') { vA = a.path; vB = b.path; }
				else if (this.sortKey === 'size') { vA = a.stat.size; vB = b.stat.size; }
				else { vA = a.stat.mtime; vB = b.stat.mtime; }
				return (vA < vB ? -1 : 1) * (this.sortOrder === 'asc' ? 1 : -1);
			});

			sortedFiles.forEach(file => {
				const row = tbody.createEl("tr", { cls: "deduplicator-file-row" });
				if (this.mergeTarget === file.path) row.addClass("is-merge-target");

				// 1. Selection Checkbox
				const cbCell = row.createEl("td");
				const cb = cbCell.createEl("input", { attr: { type: "checkbox" } });
				cb.checked = this.selectedFiles.has(file.path);
				cb.onchange = () => {
					if (cb.checked) this.selectedFiles.add(file.path);
					else {
						this.selectedFiles.delete(file.path);
						if (this.mergeTarget === file.path) this.mergeTarget = null;
					}
					this.renderResults(); // Partial refresh is better but let's be safe
				};

				// 2. Target Selector (Star/Radio)
				const targetCell = row.createEl("td", { attr: { style: "text-align: center; cursor: pointer;" } });
				if (this.selectedFiles.has(file.path)) {
					const targetIcon = targetCell.createSpan({ text: this.mergeTarget === file.path ? "🎯" : "⭕" });
					targetIcon.onClickEvent(() => {
						this.mergeTarget = file.path;
						this.renderResults();
					});
				}

				// 3. Metadata
				const nameCell = row.createEl("td");
				nameCell.createEl("a", { text: file.name, cls: "internal-link" }).onClickEvent(() => this.app.workspace.getLeaf().openFile(file));

				row.createEl("td", { text: file.parent?.path || "/", cls: "deduplicator-file-path" });
				row.createEl("td", { text: this.formatSize(file.stat.size), cls: "deduplicator-file-meta", attr: { style: "text-align: right;" } });
				row.createEl("td", { text: moment(file.stat.mtime).format("YYYY-MM-DD HH:mm"), cls: "deduplicator-file-meta" });
			});
		});
	}

	private formatSize(bytes: number): string {
		if (bytes === 0) return '0 B';
		const k = 1024;
		const sizes = ['B', 'KB', 'MB', 'GB'];
		const i = Math.floor(Math.log(bytes) / Math.log(k));
		return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
	}
}
