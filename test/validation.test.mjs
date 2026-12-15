import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
    DEFAULT_THEME,
    generateJSON,
    updateBaseColor,
    updateUtilityColor,
} from '@gravity-ui/uikit-themer';

import {ThemeMetadataValidationError, toThemeId, validateThemeMetadata} from '../dist/schema.js';
import {
    SubmissionMetadataError,
    SubmissionValidationError,
    buildThemeMetadata,
    themeBrandColor,
    validateThemePayload,
} from '../dist/validation.js';

const VALID_DRAFT = {
    name: 'Nordic Slate',
    descriptionEn: 'Calm slate palette with crisp contrast.',
    descriptionRu: '',
    tags: ['minimal', 'corporate', 'minimal'],
    brandColor: '#3a82f6',
};

const VALID_AUTHOR = {login: 'octocat', name: 'The Octocat'};

const modeColor = (light, dark = light) => ({light: {value: light}, dark: {value: dark}});
const modeRef = (ref, fallback = '#000000') => ({
    light: {value: fallback, ref},
    dark: {value: fallback, ref},
});

test('toThemeId transliterates Cyrillic and normalizes punctuation', () => {
    assert.equal(toThemeId('  Привет, Мир! 2026  '), 'privet-mir-2026');
    assert.equal(toThemeId('Lime Orbit'), 'lime-orbit');
});

test('buildThemeMetadata normalizes fields, deduplicates tags, and falls back ru description', () => {
    const meta = buildThemeMetadata(VALID_DRAFT, VALID_AUTHOR);
    assert.deepEqual(meta, {
        id: 'nordic-slate',
        name: 'Nordic Slate',
        author: {name: 'The Octocat', url: 'https://github.com/octocat'},
        description: {
            en: 'Calm slate palette with crisp contrast.',
            ru: 'Calm slate palette with crisp contrast.',
        },
        tags: ['minimal', 'corporate'],
        brandColor: '#3A82F6',
    });
});

test('buildThemeMetadata rejects invalid draft fields and invalid brandColor', () => {
    assert.throws(
        () => buildThemeMetadata({...VALID_DRAFT, name: '   '}, VALID_AUTHOR),
        (err) => err instanceof SubmissionMetadataError && Boolean(err.fields.name),
    );
    assert.throws(
        () => buildThemeMetadata({...VALID_DRAFT, brandColor: 'not-a-color'}, VALID_AUTHOR),
        (err) => err instanceof SubmissionValidationError && /brandColor/.test(err.message),
    );
});

test('validateThemeMetadata rejects mismatched id, bad author url, unknown/extra tags, and unknown keys', () => {
    const valid = buildThemeMetadata(VALID_DRAFT, VALID_AUTHOR);
    assert.doesNotThrow(() => validateThemeMetadata(valid));

    assert.throws(
        () => validateThemeMetadata({...valid, id: 'wrong-id'}),
        (err) =>
            err instanceof ThemeMetadataValidationError && /derived from name/.test(err.message),
    );
    assert.throws(
        () => validateThemeMetadata({...valid, author: {name: 'A', url: 'https://evil.example/a'}}),
        (err) =>
            err instanceof ThemeMetadataValidationError && /GitHub profile URL/.test(err.message),
    );
    assert.throws(
        () => validateThemeMetadata({...valid, tags: ['not-a-tag']}),
        (err) => err instanceof ThemeMetadataValidationError && /unknown tag/.test(err.message),
    );
    assert.throws(
        () =>
            validateThemeMetadata({...valid, tags: ['minimal', 'corporate', 'pastel', 'colorful']}),
        (err) => err instanceof ThemeMetadataValidationError && /at most 3/.test(err.message),
    );
    assert.throws(
        () => validateThemeMetadata({...valid, extra: true}),
        (err) => err instanceof ThemeMetadataValidationError && /unknown keys/.test(err.message),
    );
});

test('validateThemePayload accepts catalog themes and resolves color references', () => {
    const baseline = JSON.parse(
        fs.readFileSync(path.join(process.cwd(), 'themes/baseline.theme.json'), 'utf8'),
    );
    const validated = validateThemePayload(baseline);
    assert.match(themeBrandColor(validated), /^#[0-9A-F]{6}$/);

    const custom = validateThemePayload({
        '--g-color-private-brand-550-solid': modeColor('#112233', '#445566'),
        '--g-color-base-brand': modeRef('--g-color-private-brand-550-solid'),
        '--g-border-radius-m': {value: '6px'},
        '--g-font-family-sans': {value: "'Inter', sans-serif"},
    });
    assert.equal(themeBrandColor(custom), '#112233');
    assert.deepEqual(custom['--g-color-base-brand'], {
        light: {value: '#112233', ref: '--g-color-private-brand-550-solid'},
        dark: {value: '#445566', ref: '--g-color-private-brand-550-solid'},
    });
});

test('validateThemePayload rejects CSS injection, non-builtin fonts, and malformed entries', () => {
    assert.throws(
        () => validateThemePayload(null),
        (err) => err instanceof SubmissionValidationError && /must be an object/.test(err.message),
    );
    assert.throws(
        () =>
            validateThemePayload({
                '--g-color-base-brand': modeColor('url(https://evil.example/leak.svg)'),
            }),
        (err) => err instanceof SubmissionValidationError,
    );
    assert.throws(
        () =>
            validateThemePayload({
                '--g-font-family-sans': {value: "'Comic Sans MS', sans-serif"},
            }),
        (err) => err instanceof SubmissionValidationError,
    );
    assert.throws(
        () =>
            validateThemePayload({
                '--g-border-radius-m': {value: '6px; background: url(https://evil.example)'},
            }),
        (err) => err instanceof SubmissionValidationError,
    );
    assert.throws(
        () =>
            validateThemePayload({
                '--g-color-base-brand': {light: {value: '#112233'}},
            }),
        (err) => err instanceof SubmissionValidationError,
    );
    assert.throws(
        () =>
            validateThemePayload({
                '--g-color-base-brand': {light: {value: ''}, dark: {value: '#112233'}},
            }),
        (err) => err instanceof SubmissionValidationError && /empty brand color/.test(err.message),
    );
});

test('validateThemePayload rejects circular, missing, and too-deep color references', () => {
    assert.throws(
        () =>
            validateThemePayload({
                '--g-color-base-brand': modeRef('--g-color-base-brand'),
            }),
        (err) => err instanceof SubmissionValidationError,
    );
    assert.throws(
        () =>
            validateThemePayload({
                '--g-color-base-brand': modeRef('--g-color-nonexistent-token'),
            }),
        (err) => err instanceof SubmissionValidationError,
    );
    const deepChain = {
        '--g-color-private-brand-50': modeColor('#112233'),
    };
    const shades = [100, 150, 200, 250, 300, 350, 400, 450, 500, 550];
    let prev = '--g-color-private-brand-50';
    for (const shade of shades) {
        const key = `--g-color-private-brand-${shade}`;
        deepChain[key] = modeRef(prev);
        prev = key;
    }
    assert.throws(
        () => validateThemePayload(deepChain),
        (err) => err instanceof SubmissionValidationError && /longer than 8/.test(err.message),
    );
});

test('validateThemePayload accepts compact Themer export after brand preset update and surfaces validateJSON errors', () => {
    const withBrandLight = updateBaseColor({
        theme: DEFAULT_THEME,
        colorToken: 'brand',
        themeVariant: 'light',
        value: '#2f6feb',
    });
    const withBrand = updateBaseColor({
        theme: withBrandLight,
        colorToken: 'brand',
        themeVariant: 'dark',
        value: '#58a6ff',
    });
    const withPreset = updateUtilityColor({
        theme: withBrand,
        colorToken: 'base-brand',
        themeVariant: 'light',
        value: 'private.brand.550-solid',
    });
    const exported = generateJSON({
        theme: withPreset,
        ignoreDefaultValues: true,
        libraries: ['illustrations'],
    });
    const validated = validateThemePayload(exported);
    assert.match(themeBrandColor(validated), /^#[0-9A-F]{6}$/);

    assert.throws(
        () => validateThemePayload({'--g-color-text-primry': modeColor('#112233')}),
        (err) =>
            err instanceof SubmissionValidationError &&
            err.message.includes('invalid Themer variables:') &&
            err.message.includes('--g-color-text-primry'),
    );
});
