import {
    DEFAULT_THEME,
    generateJSON,
    isPrivateColorCssVariable,
    validateJSON,
} from '@gravity-ui/uikit-themer';
import chroma from 'chroma-js';

import {colorReference, normalizeColorLiteral} from './color-reference';
import {
    type SubmissionDraft,
    type SubmissionFieldErrors,
    cleanSubmissionText as cleanText,
    validateSubmissionDraft,
} from './draft';
import {DEFAULT_FONT_FAMILIES, isBuiltInFontFamily} from './fonts';
import {
    type ThemeMetadata,
    type ThemeModeValue,
    type ThemePayload,
    type ThemePreviewMode,
    type ThemeTag,
    type ThemeValue,
    toThemeId,
    validateThemeMetadata,
} from './schema';

import stockColors from './.generated/uikit-colors.json';

// Shared validation for catalog entries and submitted themes.

export class SubmissionValidationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'SubmissionValidationError';
    }
}

// Metadata fields accepted when preparing a theme submission.
export type ThemeMetaDraft = SubmissionDraft & {brandColor: string};

export interface SubmissionAuthor {
    login: string;
    name: string | null;
}

export class SubmissionMetadataError extends SubmissionValidationError {
    readonly fields: SubmissionFieldErrors;

    constructor(fields: SubmissionFieldErrors) {
        super('invalid metadata fields');
        this.fields = fields;
        this.name = 'SubmissionMetadataError';
    }
}

function normalizeBrandColor(value: unknown) {
    if (typeof value !== 'string' || !chroma.valid(value)) {
        throw new SubmissionValidationError('brandColor is not a color');
    }
    return chroma(value).hex('rgb').toUpperCase();
}

export function buildThemeMetadata(draft: unknown, author: SubmissionAuthor): ThemeMetadata {
    const fields = validateSubmissionDraft(draft);
    if (Object.keys(fields).length) {
        throw new SubmissionMetadataError(fields);
    }
    const value = draft as Record<keyof ThemeMetaDraft, unknown>;
    const name = cleanText(value.name);
    const id = toThemeId(name);
    const descriptionEn = cleanText(value.descriptionEn);
    const descriptionRu = cleanText(value.descriptionRu) || descriptionEn;
    const tags = Array.from(new Set(value.tags as ThemeTag[]));

    const metadata: ThemeMetadata = {
        id,
        name,
        author: {
            name: author.name?.trim() || author.login,
            url: `https://github.com/${author.login}`,
        },
        description: {en: descriptionEn, ru: descriptionRu},
        tags,
        brandColor: normalizeBrandColor(value.brandColor),
    };

    try {
        validateThemeMetadata(metadata);
    } catch (error) {
        throw new SubmissionValidationError(error instanceof Error ? error.message : 'invalid');
    }
    return metadata;
}

const MAX_PAYLOAD_KEYS = 2000;
const MAX_VALUE_LENGTH = 500;
const PAYLOAD_KEY_RE = /^--[a-z][a-z0-9-]*$/;

// Payload values must be safe CSS declarations. Each key accepts only
// the syntax its kind needs: no
// `url()`, `image-set()`, `@import` or any other function that fetches.
const COLOR_KEY_RE = /^--(?:g|gil)-color-/;
const FONT_FAMILY_KEY_PREFIX = '--g-font-family-';
const TEXT_FONT_FAMILY_KEY_RE = /^--g-text-[a-z0-9-]+-font-family$/;
// One color: hex (the Themer also keeps it without `#`), a named color or a
// single color function with numeric arguments; `chroma.valid` confirms it.
const COLOR_SYNTAX_RE =
    /^(?:#?[0-9a-f]{3,8}|[a-z]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([\d\s.,%/+-]*\))$/i;
const COLOR_VAR_RE = /^var\(--g-[a-z0-9-]+\)$/;
// Sizes, font weights and keywords.
const PLAIN_VALUE_RE = /^(?:-?(?:\d+(?:\.\d*)?|\.\d+)(?:px|em|rem|%)?|[a-z][a-z-]*)$/i;
const FONT_NAME = `(?:'[\\w -]+'|"[\\w -]+"|[\\w-]+)`;
const FONT_FAMILY_VALUE_RE = new RegExp(`^${FONT_NAME}(?:\\s*,\\s*${FONT_NAME})*$`);
const BUILT_IN_FONT_REFS = DEFAULT_FONT_FAMILIES.map((type) => `${FONT_FAMILY_KEY_PREFIX}${type}`);

const isColorValue = (value: string) =>
    value === '' ||
    COLOR_VAR_RE.test(value) ||
    (COLOR_SYNTAX_RE.test(value) && chroma.valid(value));

// A font stack whose main font is a built-in font of the given family.
function isBuiltInFontStack(value: string, fontType: string) {
    if (!FONT_FAMILY_VALUE_RE.test(value)) {
        return false;
    }
    const mainFont = value
        .split(',')[0]
        .trim()
        .replace(/^['"]|['"]$/g, '');
    return isBuiltInFontFamily(fontType, mainFont);
}

function isValidLeaf(key: string, {value, ref}: ThemeValue) {
    if (ref !== undefined && !PAYLOAD_KEY_RE.test(ref)) {
        return false;
    }
    if (COLOR_KEY_RE.test(key)) {
        const internalRef = colorReference(value);
        return internalRef ? ref === undefined || ref === internalRef : isColorValue(value);
    }
    if (key.startsWith(FONT_FAMILY_KEY_PREFIX)) {
        return isBuiltInFontStack(value, key.slice(FONT_FAMILY_KEY_PREFIX.length));
    }
    if (TEXT_FONT_FAMILY_KEY_RE.test(key)) {
        return (
            ref !== undefined &&
            BUILT_IN_FONT_REFS.includes(ref) &&
            isBuiltInFontStack(value, ref.slice(FONT_FAMILY_KEY_PREFIX.length))
        );
    }
    return PLAIN_VALUE_RE.test(value);
}

function readThemeValue(key: string, value: unknown): ThemeValue | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }
    const {value: itemValue, ref, ...rest} = value as Record<string, unknown>;
    if (
        Object.keys(rest).length ||
        typeof itemValue !== 'string' ||
        itemValue.length > MAX_VALUE_LENGTH ||
        (ref !== undefined && typeof ref !== 'string')
    ) {
        return null;
    }
    const leaf: ThemeValue = {value: itemValue};
    if (ref !== undefined) {
        leaf.ref = ref;
    }
    return isValidLeaf(key, leaf) ? leaf : null;
}

function readThemeModeValue(key: string, record: Record<string, unknown>): ThemeModeValue {
    const {light, dark, ...rest} = record;
    if (Object.keys(rest).length) {
        throw new SubmissionValidationError(`invalid value of ${key}`);
    }
    // The Themer parser reads a per-mode entry only when both modes are set.
    if (light === undefined || dark === undefined) {
        throw new SubmissionValidationError(`${key} needs both light and dark values`);
    }
    const lightLeaf = readThemeValue(key, light);
    if (!lightLeaf) {
        throw new SubmissionValidationError(`invalid light value of ${key}`);
    }
    const darkLeaf = readThemeValue(key, dark);
    if (!darkLeaf) {
        throw new SubmissionValidationError(`invalid dark value of ${key}`);
    }
    return {light: lightLeaf, dark: darkLeaf};
}

// Validates Themer `generateJSON` output and rebuilds it from known fields
// only. An entry is either `{value, ref?}` or a per-mode
// `{light, dark}` pair of those; the key order of the input is kept.
export function validateThemePayload(value: unknown): ThemePayload {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new SubmissionValidationError('theme must be an object');
    }
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length > MAX_PAYLOAD_KEYS) {
        throw new SubmissionValidationError(`too many theme variables (max ${MAX_PAYLOAD_KEYS})`);
    }
    const validation = validateJSON(value);
    if (!validation.valid) {
        const details = validation.errors
            .slice(0, 5)
            .map((error) => error.message)
            .filter(Boolean)
            .join('; ');
        throw new SubmissionValidationError(
            details ? `invalid Themer variables: ${details}` : 'invalid Themer variables',
        );
    }
    const payload: ThemePayload = {};
    for (const [key, item] of entries) {
        if (!PAYLOAD_KEY_RE.test(key) || !item || typeof item !== 'object') {
            throw new SubmissionValidationError(`unexpected theme variable ${key}`);
        }
        const record = item as Record<string, unknown>;
        if ('value' in record) {
            const leaf = readThemeValue(key, record);
            if (!leaf) {
                throw new SubmissionValidationError(`invalid value of ${key}`);
            }
            payload[key] = leaf;
            continue;
        }
        payload[key] = readThemeModeValue(key, record);
    }
    const normalized = resolveThemeColors(payload, true);
    const brand = normalized['--g-color-base-brand'];
    if (brand && ('value' in brand ? !brand.value : !brand.light.value || !brand.dark.value)) {
        throw new SubmissionValidationError('theme has an empty brand color');
    }
    return normalized;
}

const defaultBrand = generateJSON({theme: DEFAULT_THEME, libraries: ['illustrations']})[
    '--g-color-base-brand'
];

export function themeBrandColor(payload: ThemePayload) {
    const brand = payload['--g-color-base-brand'] ?? defaultBrand;
    return normalizeBrandColor('value' in brand ? brand.value : brand.light.value);
}

// Themer chains color references two or three links deep; longer chains are
// rejected so that resolution stays cheap for any submitted payload.
const MAX_COLOR_REFERENCE_DEPTH = 8;
const uikitColors: Record<ThemePreviewMode, Record<string, string>> = stockColors;

interface ResolvedColor {
    value: string;
    ref?: string;
    depth: number;
}

/** Normalizes Themer JSON colors for import and export without applying submission rules. */
export function normalizeThemePayload(payload: ThemePayload): ThemePayload {
    return resolveThemeColors(payload, false);
}

// generateJSON fills the missing variant of a one-sided private shade with an empty value.
function isMissingDraftShade(payload: ThemePayload, key: string, mode: ThemePreviewMode) {
    const entry = payload[key];
    return (
        isPrivateColorCssVariable(key) &&
        entry &&
        !('value' in entry) &&
        entry[mode].value === '' &&
        !entry[mode].ref &&
        Boolean(entry[mode === 'light' ? 'dark' : 'light'].value)
    );
}

function getColorLeaf(payload: ThemePayload, key: string, mode: ThemePreviewMode) {
    const entry = payload[key];
    const stock = uikitColors[mode][key];
    if (!entry || (stock && isMissingDraftShade(payload, key, mode))) {
        return {value: stock};
    }
    return 'value' in entry ? entry : entry[mode];
}

function resolveThemeColors(payload: ThemePayload, requireTargets: boolean): ThemePayload {
    // Each key is resolved once per mode, so the whole payload takes linear time.
    const resolved: Record<ThemePreviewMode, Map<string, ResolvedColor>> = {
        light: new Map(),
        dark: new Map(),
    };
    const visiting = new Set<string>();
    const resolveColor = (key: string, mode: ThemePreviewMode): ResolvedColor => {
        const cached = resolved[mode].get(key);
        if (cached) {
            return cached;
        }
        if (visiting.has(key)) {
            throw new SubmissionValidationError(`circular color reference ${key}`);
        }
        const leaf = getColorLeaf(payload, key, mode);
        if (leaf?.value === undefined || !COLOR_KEY_RE.test(key)) {
            throw new SubmissionValidationError(`missing color reference ${key}`);
        }
        const valueRef = COLOR_VAR_RE.test(leaf.value)
            ? leaf.value.slice(4, -1)
            : colorReference(leaf.value);
        const ref = leaf.ref && (colorReference(leaf.ref) ?? leaf.ref);
        const target = valueRef ?? ref;
        let result: ResolvedColor = {
            value: normalizeColorLiteral(leaf.value),
            ref,
            depth: 0,
        };
        // An editor can carry a literal alongside an external palette reference.
        if (
            target &&
            (requireTargets ||
                valueRef ||
                (Object.hasOwn(payload, target) &&
                    (!leaf.value || !isMissingDraftShade(payload, target, mode))) ||
                Object.hasOwn(uikitColors[mode], target))
        ) {
            visiting.add(key);
            const targetColor = resolveColor(target, mode);
            visiting.delete(key);
            if (!targetColor.value) {
                throw new SubmissionValidationError(`empty color reference ${target}`);
            }
            result = {value: targetColor.value, ref: target, depth: targetColor.depth + 1};
            if (result.depth > MAX_COLOR_REFERENCE_DEPTH) {
                throw new SubmissionValidationError(
                    `color reference chain of ${key} is longer than ${MAX_COLOR_REFERENCE_DEPTH}`,
                );
            }
        }
        resolved[mode].set(key, result);
        return result;
    };
    const normalized = {...payload};
    for (const key of Object.keys(payload).filter((name) => COLOR_KEY_RE.test(name))) {
        const normalize = (mode: ThemePreviewMode): ThemeValue => {
            if (isMissingDraftShade(payload, key, mode)) {
                return {value: ''};
            }
            const {value, ref} = resolveColor(key, mode);
            return ref === undefined ? {value} : {value, ref};
        };
        normalized[key] = {light: normalize('light'), dark: normalize('dark')};
    }
    return normalized;
}
