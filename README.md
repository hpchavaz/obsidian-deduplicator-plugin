# Obsidian Deduplicator Plugin

This plugin helps you find and manage duplicate files in your Obsidian vault using multiple comparison criteria.

## Features

- **Filename scan**: Find files with the exact same name.
- **Properties scan**: Find files with the same name and metadata (frontmatter).
- **Content scan**: Find files with identical binary or text content.
- **Folder restriction**: Limit the scan to a specific folder path.
- **Result management**: Copy results to clipboard or clear the view.

## Usage

1. Open the **Deduplicator** view from the ribbon (notebook icon) or the Command Palette.
2. Select your search criteria.
3. Optionally enter a target folder.
4. Click **Start scan**.
5. View the results and use the links to open specific files.

## Configuration & Settings

### Core Detection

- **Search Criterion**: Choose how duplicates are identified:
  - *Normalized Filename*: Only file name (after applying cleaning rules).
  - *Filename + Frontmatter*: Name plus YAML/Properties equality.
  - *Full Content*: Byte-by-byte comparison of the actual files.
- **Target Folder**: Restrict scanning to a specific path (leave empty for the entire vault).

### Matching Patterns (Regex)

The plugin uses **Regular Expressions** to normalize filenames by removing prefixes (dates) or suffixes (sequential numbers) before comparing them.

- **Regex Engine**: JavaScript (V8) Regular Expressions.
- **Testing**: We recommend [Regex101.com](https://regex101.com/) (select "ECMAScript/JavaScript" flavor) for testing your patterns.
- **Documentation**: See [MDN Regular Expressions guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions).

#### Pattern Categories

1. **Prefix Rules**: Match patterns at the beginning of the filename (`^`).
2. **Suffix Rules**: Match patterns at the end of the filename (`$`).
3. **Advanced Transformations**: Full regex replacement support ($1, $2...) for complex renaming.

### Presets

Save multiple configurations as presets. You can **Export** your presets to a JSON file or **Import** them from another vault.

## Technical Notes

Built with TypeScript and Esbuild, targeting the latest Obsidian API.

## Roadmap & Ideas

- **Filename Cleanup**: Add an option to automatically rename duplicates (remove double spaces, standardizing casing, etc.).
