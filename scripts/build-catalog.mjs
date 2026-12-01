import {createHash} from 'node:crypto';
import {copyFile, mkdir, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';

import {parseJSON} from '@gravity-ui/uikit-themer';
import postcss from 'postcss';

const require = createRequire(import.meta.url);
/** @type {Record<'light' | 'dark', Record<string, string>>} */
/** @type {typeof import('../lib/css')} */
const {generateCSS} = require('../dist/css.js');
/** @type {typeof import('../lib/files')} */
const {formatThemeMetadataFile, formatThemePayloadFile} = require('../dist/files.js');
/** @type {typeof import('../lib/index')} */
const {
    CATALOG_FORMAT_VERSION,
    CATALOG_MANIFEST_PATH,
    CATALOG_NAMES_PATH,
    CATALOG_PAGE_SIZE,
    getCatalogPagePath,
    getThemeCssPath,
    getThemeMetadataPath,
    getThemePayloadPath,
    getThemePreviewPath,
} = require('../dist/index.js');
/** @type {typeof import('../lib/normalize-imported')} */
const {normalizeImportedTheme} = require('../dist/normalize-imported.js');
/** @type {typeof import('../lib/schema')} */
const {THEME_TAGS, validateThemeMetadata} = require('../dist/schema.js');
/** @type {typeof import('../lib/validation')} */
const {validateThemePayload} = require('../dist/validation.js');

const uikitColors = require('../dist/.generated/uikit-colors.json');

/** @typedef {import('../lib/schema').ThemeMetadata} ThemeMetadata */
/** @typedef {import('../lib/schema').ThemeTag} ThemeTag */

const OUT_DIR = 'dist/catalog';
const MODES = /** @type {const} */ (['light', 'dark']);
/** @type {ThemeMetadata[]} */
const themes = [];
/** Catalog path to serialized JSON. */
/** @type {Map<string, string>} */
const jsonFiles = new Map();
/** Catalog path to source PNG; copied as is, never inlined. */
/** @type {Map<string, string>} */
const previewFiles = new Map();
/**
 * @param {string} file
 * @param {unknown} value
 */
const addJson = (file, value) => {
    jsonFiles.set(file, JSON.stringify(value));
};
/** Catalog path to ready-to-import theme CSS, the same output as CSS export in the Themer. */
/** @type {Map<string, string>} */
const cssFiles = new Map();

/**
 * Rejects a source file whose text is not the canonical output for its content.
 * @param {string} subject
 * @param {string} text
 * @param {string} expected
 * @param {string} formatter
 */
const assertCanonicalFile = (subject, text, expected, formatter) => {
    if (text !== expected) {
        throw new Error(
            `${subject} is not in the canonical format; write it with ${formatter} ` +
                'from @gravity-ui/themes/files: 4-space JSON, "$schema" first in metadata, trailing newline',
        );
    }
};

/**
 * A standalone export also needs referenced shades that Themer prunes as defaults
 * although UIKit does not declare them in this mode.
 * @param {string} css
 * @param {import('../lib/schema').ThemePayload} payload
 * @returns {string}
 */
function completeCatalogCss(css, payload) {
    const sheet = postcss.parse(css);
    for (const mode of MODES) {
        sheet.walkRules(`.g-root_theme_${mode}`, (rule) => {
            const declared = new Set(Object.keys(uikitColors[mode]));
            const references = new Set();
            rule.walkDecls((decl) => {
                declared.add(decl.prop);
                const ref = /^var\((--(?:g|gil)-color-[a-z0-9-]+)\)$/.exec(decl.value);
                if (ref) {
                    references.add(ref[1]);
                }
            });
            for (const ref of references) {
                if (declared.has(ref)) {
                    continue;
                }
                const entry = payload[ref];
                const value = entry && ('value' in entry ? entry : entry[mode]).value;
                if (!value) {
                    throw new Error(`missing ${mode} CSS color reference ${ref}`);
                }
                rule.append({prop: ref, value});
            }
        });
    }
    return sheet.toString();
}

const names = new Map();
// Listings follow the order of ids; sorting file names would put `a-b.meta.json` before `a.meta.json`.
const sourceFiles = new Set(await readdir('themes'));
const themeIds = [];
for (const name of sourceFiles) {
    if (name.endsWith('.theme.json')) {
        const id = name.slice(0, -'.theme.json'.length);
        if (!sourceFiles.has(`${id}.meta.json`)) {
            throw new Error(`Missing themes/${id}.meta.json for themes/${name}`);
        }
        themeIds.push(id);
    } else if (name.endsWith('.meta.json')) {
        const id = name.slice(0, -'.meta.json'.length);
        if (!sourceFiles.has(`${id}.theme.json`)) {
            throw new Error(`Missing themes/${id}.theme.json for themes/${name}`);
        }
    }
}
themeIds.sort();
for (const expectedId of themeIds) {
    const file = `${expectedId}.meta.json`;
    try {
        const metadataText = await readFile(`themes/${file}`, 'utf8');
        const metadata = JSON.parse(metadataText);
        // The editor hint is not part of the published metadata.
        delete metadata.$schema;
        validateThemeMetadata(metadata);
        assertCanonicalFile(
            'metadata file',
            metadataText,
            formatThemeMetadataFile(metadata),
            'formatThemeMetadataFile',
        );
        if (metadata.id !== expectedId) {
            throw new Error(`id "${metadata.id}" must match file name "${expectedId}"`);
        }
        const name = metadata.name.trim().toLowerCase();
        if (names.has(name)) {
            throw new Error(
                `Duplicate theme name "${metadata.name}"; first declared in themes/${names.get(name)}`,
            );
        }
        names.set(name, file);
        const payloadFile = `themes/${metadata.id}.theme.json`;
        const payloadText = await readFile(payloadFile, 'utf8');
        const sourcePayload = JSON.parse(payloadText);
        assertCanonicalFile(
            payloadFile,
            payloadText,
            formatThemePayloadFile(sourcePayload),
            'formatThemePayloadFile',
        );
        const payload = validateThemePayload(sourcePayload);
        addJson(getThemeMetadataPath(metadata.id), metadata);
        addJson(getThemePayloadPath(metadata.id), payload);
        const theme = normalizeImportedTheme(parseJSON(payload), payload);
        const css = generateCSS({
            theme,
            ignoreDefaultValues: true,
            forPreview: false,
            libraries: ['illustrations'],
        });
        cssFiles.set(getThemeCssPath(metadata.id), completeCatalogCss(css, payload));
        for (const mode of MODES) {
            previewFiles.set(
                getThemePreviewPath(metadata.id, mode),
                `previews/${metadata.id}-${mode}.png`,
            );
        }
        themes.push(metadata);
    } catch (error) {
        throw new Error(
            `themes/${file}: ${error instanceof Error ? error.message : String(error)}`,
            {cause: error},
        );
    }
}

/**
 * Writes the pages of one listing.
 * @param {ThemeMetadata[]} list
 * @param {ThemeTag} [tag]
 * @returns {import('../lib/index').CatalogListing}
 */
const addPages = (list, tag) => {
    const pageCount = Math.ceil(list.length / CATALOG_PAGE_SIZE);
    for (let page = 1; page <= pageCount; page++) {
        addJson(
            getCatalogPagePath(page, tag),
            list.slice((page - 1) * CATALOG_PAGE_SIZE, page * CATALOG_PAGE_SIZE),
        );
    }
    return {themeCount: list.length, pageCount};
};

addJson(
    CATALOG_NAMES_PATH,
    themes.map(({id, name}) => ({id, name})),
);
const listing = addPages(themes);
const tags = Object.fromEntries(
    THEME_TAGS.map((tag) => [
        tag,
        addPages(
            themes.filter((theme) => theme.tags.includes(tag)),
            tag,
        ),
    ]),
);

// One hash over every file lets consumers serve a catalog copy under an immutable URL.
const manifest = {
    formatVersion: CATALOG_FORMAT_VERSION,
    pageSize: CATALOG_PAGE_SIZE,
    ...listing,
    tags,
};
const hash = createHash('sha256').update(JSON.stringify(manifest));
for (const file of [...jsonFiles.keys(), ...cssFiles.keys(), ...previewFiles.keys()].sort()) {
    const source = previewFiles.get(file);
    const content = source
        ? await readFile(source)
        : (jsonFiles.get(file) ?? cssFiles.get(file) ?? '');
    hash.update(`${file}\0${content.length}\0`).update(content);
}
addJson(CATALOG_MANIFEST_PATH, {...manifest, hash: hash.digest('hex')});

await rm(OUT_DIR, {recursive: true, force: true});
/**
 * Creates the directory for a catalog file.
 * @param {string} file
 * @returns {Promise<string>}
 */
const prepare = async (file) => {
    const target = path.join(OUT_DIR, file);
    await mkdir(path.dirname(target), {recursive: true});
    return target;
};
for (const [file, content] of [...jsonFiles, ...cssFiles]) {
    await writeFile(await prepare(file), content);
}
for (const [file, source] of previewFiles) {
    await copyFile(source, await prepare(file));
}
