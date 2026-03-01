import { App, TFile } from "obsidian";
import { CleaningPattern } from "./main";

/**
 * Result group representing files sharing the same signature.
 */
export interface DuplicateGroup {
    signature: string;
    files: TFile[];
}

/**
 * Progress tracking for long-running scans.
 */
export interface ScanProgress {
    step: 'reading' | 'analyzing' | 'done';
    current: number;
    total: number;
    filesScanned?: number;
    foldersScanned?: number;
}

/**
 * The core logic for detecting duplicate files in the vault.
 */
export class DeduplicatorEngine {
    app: App;

    constructor(app: App) {
        this.app = app;
    }

    /**
     * Normalizes a string for comparison by:
     * 1. Collapsing multiple spaces.
     * 2. Converting to lowercase.
     * 3. Trimming.
     * 4. Applying user regex patterns (if enabled).
     */
    private normalize(str: string, patterns: CleaningPattern[]): string {
        let result = str;

        // 1. Apply user patterns
        patterns.forEach(p => {
            if (p.enabled && p.pattern.trim() !== "") {
                try {
                    const regex = new RegExp(p.pattern, 'gi');
                    result = result.replace(regex, '');
                } catch (e) {
                    console.error(`Invalid regex: ${p.pattern}`, e);
                }
            }
        });

        // 2. Collapse spaces + trim + lowercase
        return result.replace(/\s+/g, ' ').trim().toLowerCase();
    }

    /**
     * Scans the vault to find duplicate files based on a specific criterion.
     */
    async findDuplicates(
        criterion: 'name' | 'name-properties' | 'content',
        targetFolder: string,
        ignoredProperties: string[],
        onProgress: (progress: ScanProgress) => void
    ): Promise<DuplicateGroup[]> {

        const plugin = (this.app as any).plugins.getPlugin("obsidian-deduplicator-plugin");
        const patterns = plugin?.settings.patterns || [];

        // 1. Collecting files
        const allFiles = this.app.vault.getFiles();
        let files = allFiles;

        // Folder filtering with trailing slash robustness
        if (targetFolder && targetFolder.trim() !== "") {
            const folderPath = targetFolder.trim().replace(/\/$/, "");
            files = allFiles.filter(f => f.path.startsWith(folderPath));
        }

        const totalFiles = files.length;
        const signatures = new Map<string, TFile[]>();
        const folders = new Set(files.map(f => f.parent?.path || "/"));

        onProgress({ step: 'reading', current: 0, total: totalFiles, filesScanned: totalFiles, foldersScanned: folders.size });

        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            if (!file) continue;

            let signature = "";

            // Criterion 1: Filename (Super Robust Normalization)
            if (criterion === 'name') {
                signature = `BASE:${this.normalize(file.basename, patterns)}`;
            }
            // Criterion 2: Filename + Metadata properties
            else if (criterion === 'name-properties') {
                const cache = this.app.metadataCache.getFileCache(file);
                const frontmatter = cache?.frontmatter || {};
                const filteredFM = { ...frontmatter };
                ignoredProperties.forEach(p => delete filteredFM[p]);

                signature = `NAME:${this.normalize(file.basename, patterns)}|META:${JSON.stringify(filteredFM)}`;
            }
            // Criterion 3: Full content comparison
            else if (criterion === 'content') {
                signature = await this.app.vault.read(file);
            }

            if (signature) {
                const group = signatures.get(signature) || [];
                group.push(file);
                signatures.set(signature, group);
            }

            if (i % 200 === 0 || i === files.length - 1) {
                onProgress({ step: 'reading', current: i + 1, total: totalFiles });
            }
        }

        // 2. Analyzing groups
        onProgress({ step: 'analyzing', current: 0, total: signatures.size });

        const results: DuplicateGroup[] = [];
        let processed = 0;

        for (const groupFiles of signatures.values()) {
            if (groupFiles.length > 1) {
                results.push({ signature: "", files: groupFiles });
            }
            processed++;
            if (processed % 200 === 0) {
                onProgress({ step: 'analyzing', current: processed, total: signatures.size });
            }
        }

        onProgress({ step: 'done', current: results.length, total: results.length });
        return results;
    }
}
