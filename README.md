# Gravity UI Themes

A public catalog of [Gravity UI](https://gravity-ui.com) themes with metadata, validated Themer JSON and light/dark previews. The package also provides shared submission validation, import normalization and a built-in font registry.

## Themes

All themes with previews and the import of each one are listed in **[GALLERY.md](GALLERY.md)**. You can also try them in the [gallery on gravity-ui.com](https://gravity-ui.com/themes).

## Installation

```sh
npm install @gravity-ui/themes
```

## Usage

### Apply a theme

Import the CSS of a theme after the UIKit styles. The id of a theme is its file name in `themes/`, for example `coffee`. [GALLERY.md](GALLERY.md) has the import of every theme.

```ts
import '@gravity-ui/uikit/styles/styles.css';
import '@gravity-ui/themes/css/coffee.css';
```

The file sets `--g-*` variables on `.g-root`, `.g-root_theme_light` and `.g-root_theme_dark`, so it works with the `ThemeProvider` theme switch. Gallery themes use only the built-in fonts listed in `@gravity-ui/themes/fonts`; load them in the app as you do for the default theme.

### Catalog

The catalog is a directory of small static files, `@gravity-ui/themes/catalog/*`, meant to be served as is and fetched on demand. No file except `names.json` grows with the number of themes, so a page that shows one theme or one page of the gallery downloads only that.

| File                       | Contents                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------- |
| `manifest.json`            | Format version, content hash, page size, theme and page counts in total and by tag |
| `names.json`               | `{id, name}` of every theme, for checking that a new name is free                  |
| `pages/<n>.json`           | Metadata of up to 50 themes, pages numbered from 1                                 |
| `tags/<tag>/<n>.json`      | The same pages for the themes with one tag                                         |
| `metadata/<id>.json`       | Metadata of one theme                                                              |
| `payloads/<id>.json`       | Validated Themer JSON of one theme                                                 |
| `previews/<id>-<mode>.png` | Light or dark preview PNG, 740 by 500 pixels                                       |
| `css/<id>.css`             | The theme as UIKit CSS variables, the same as CSS export in the Themer             |

Themes keep the order of their ids in every listing. The manifest `hash` covers the manifest fields (excluding `hash` itself) and every other catalog file, so a copy of the directory can be served under an immutable, hash-named URL. The root entry point exports the paths above and their types; resolve the directory with `require.resolve('@gravity-ui/themes/catalog/manifest.json')` to copy it into your static assets.

```ts
import {getCatalogPagePath, getThemePayloadPath, getThemePreviewPath} from '@gravity-ui/themes';
import type {CatalogPage} from '@gravity-ui/themes';
import type {ThemePayload} from '@gravity-ui/themes/schema';

// Wherever the copied `catalog/` directory is served from.
const base = '/static/themes';

const page: CatalogPage = await (await fetch(`${base}/${getCatalogPagePath(1)}`)).json();
const payload: ThemePayload = await (
  await fetch(`${base}/${getThemePayloadPath('coffee')}`)
).json();
const color = payload['--g-color-base-brand'];
const lightBrand = 'value' in color ? color.value : color.light.value;
const preview = `${base}/${getThemePreviewPath('coffee', 'light')}`;
// Use preview as an image src and lightBrand as the brand color.
```

TypeScript consumers should use `moduleResolution: "node16"`, `"nodenext"` or `"bundler"` to resolve the exported subpaths.

A payload entry is either `{value: string, ref?: string}` or a per-mode object with both `light` and `dark` leaves. Narrow with `'value' in entry` before reading a common value. `validateThemePayload` rejects incomplete mode pairs, so a validated payload can be passed to the pinned Themer `parseJSON` as is.

Editors can call `normalizeThemePayload` on Themer JSON before `parseJSON` or after `generateJSON`. It expands shared colors into both modes, prefixes bare hex colors and refreshes color literals from their references. Missing color definitions inherit from the pinned UIKit stylesheet for the same mode. A supplied palette override also applies when an inherited utility references it. Non-color entries, including custom font families, pass through. A partial editor export can keep a literal and a reference to an external palette. For publication, `validateThemePayload` requires each color reference to resolve in both modes from the theme or UIKit.

### Public entry points

| Import                                  | Contents                                                                                       |
| --------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `@gravity-ui/themes`                    | Catalog file paths, page size and file types                                                   |
| `@gravity-ui/themes/schema`             | Metadata/payload types, tags, id generation and metadata validation                            |
| `@gravity-ui/themes/validation`         | `normalizeThemePayload`, `buildThemeMetadata`, `validateThemePayload` and validation errors    |
| `@gravity-ui/themes/normalize-imported` | `normalizeImportedTheme`, which updates a parsed theme in place and returns it                 |
| `@gravity-ui/themes/draft`              | Submission draft types, text cleanup and field validation                                      |
| `@gravity-ui/themes/fonts`              | `DEFAULT_FONT_FAMILIES`, `BUILT_IN_FONTS` and `isBuiltInFontFamily`                            |
| `@gravity-ui/themes/files`              | `formatThemeMetadataFile` and `formatThemePayloadFile`, the canonical text of `themes/*` files |
| `@gravity-ui/themes/catalog/*`          | Catalog files described above                                                                  |
| `@gravity-ui/themes/css`                | `generateCSS` with Themer options, retaining alternate color references and required shades    |
| `@gravity-ui/themes/css/*`              | `<id>.css`, the theme as UIKit CSS variables                                                   |

Use these entry points instead of importing implementation files from `dist/`.

## Development

Use Node.js 24 and npm 11 or newer. `.nvmrc` selects the development Node major.

```sh
npm ci
npm test
npm run render:build
```

`npm ci` installs dependencies and builds the library/catalog through `prepare`. Keep this lifecycle so Git dependencies also receive `dist/` until consumers migrate to an npm version. The render workflow reuses that build; `npm test` deliberately rebuilds to validate any source changes made since installation before running typecheck (library, renderer and scripts), ESLint, Stylelint and Prettier. The script typecheck resolves the generated library declarations from `dist/`. It is a package-check command, not a unit-test suite. `npm run build` can also be used independently to produce `dist/`. CI runs `npm test` and the renderer build on pull requests and pushes to `main`.

## Contributing

### Add a theme

1. Export JSON from [Themer](https://gravity-ui.com/themer).
2. Choose a unique theme name. Its id is derived from the name: lowercase, Cyrillic transliterated to Latin, every other run of non-alphanumeric characters replaced with `-` (`toThemeId` in `@gravity-ui/themes/schema`; `Retro Wave Radio` becomes `retro-wave-radio`). Add `themes/<id>.theme.json` and `themes/<id>.meta.json`. The metadata `id` must equal the file name without `.meta.json`. Both files must be byte-equal to the output of `formatThemeMetadataFile` and `formatThemePayloadFile` from `@gravity-ui/themes/files` for their parsed content: 4-space JSON with a trailing newline, metadata starting with `"$schema": "./meta.schema.json"`. The catalog build rejects any other formatting, and Prettier does not touch these files.
3. Fill metadata according to [`themes/meta.schema.json`](themes/meta.schema.json): name, author, English/Russian descriptions, tags and `#RRGGBB` brand color. Names must be unique after trimming and case normalization, and their ids must be unique too.
4. Open a PR containing only the two JSON files and enable maintainer edits. Use a Conventional Commit title such as `feat(themes): add a new theme`.
5. CI renders both previews on Linux. Missing images intentionally fail verification until the bot adds them to the same branch and shows them in a PR comment. The next CI run checks the exact bytes. The Themer submits a theme as a `theme/*` branch of this repository created by the GitHub App, so visitors need neither a fork nor access to their repositories; the branch is deleted when its PR is closed. If the bot cannot write to a contributor's fork, add the two files from the `rendered-previews` artifact under `previews/`. Never regenerate those bytes on another platform.

The submission form offers five tags. The catalog also supports accessible, creative, modern and high-readability for existing entries. Run `npm run schema` after changing metadata rules. The catalog checks the name-derived id and the light brand color against the payload. Compact payloads omit defaults.

### Rollout

1. Merge the catalog workflows to main. Enable public forks and configure the GitHub App below. Verify permissions with a fork PR, including first-time contributor approval. The write job never runs contributor code and requires an unchanged head. An installation restricted to the upstream repository may lack write access to forks.
2. Publish the package through the release PR. Consumers must load UIKit and the fonts referenced by the theme separately. The CSS contains no font imports.
3. Switch Landing to the published version. Landing signs visitors in and commits their themes through the GitHub App: it needs write access to contents and pull requests of this repository. Configure the repository, the app credentials and the session key before enabling submissions. Remove the old renderer tag and revision settings only once the old Landing is retired.

## Releases

[`release.yml`](.github/workflows/release.yml) runs [gravity-ui/release-action](https://github.com/gravity-ui/release-action) on pushes to `main`. The action installs dependencies, runs `npm test`, and uses Conventional Commits to prepare a version/changelog release pull request. Merging that release pull request creates the GitHub release and publishes the public npm version. Ordinary feature pushes do not each publish a version. The same workflow regenerates [GALLERY.md](GALLERY.md) with `npm run gallery` and commits it to the open release pull request, so the file lists the themes of the released catalog; do not edit it by hand or in a theme pull request.

Repository maintainers configure `GRAVITY_UI_APP_ID`, `GRAVITY_UI_APP_PRIVATE_KEY` and `GRAVITY_UI_BOT_NPM_TOKEN` as GitHub Actions secrets. Keep them out of source files and submission inputs. Release approval and merge remain maintainer actions.

## License

[MIT](LICENSE). Bundled font license texts are in [`licenses/`](licenses/).
