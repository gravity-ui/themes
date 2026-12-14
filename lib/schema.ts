import {MAX_DESCRIPTION_LENGTH, MAX_TAGS, MAX_THEME_NAME_LENGTH} from './limits';

export const THEME_TAGS = [
    'high-contrast',
    'accessible',
    'creative',
    'modern',
    'high-readability',
    'corporate',
    'minimal',
    'colorful',
    'pastel',
] as const;

export type ThemeTag = (typeof THEME_TAGS)[number];

export const SUBMISSION_THEME_TAGS = [
    'corporate',
    'high-contrast',
    'minimal',
    'colorful',
    'pastel',
] as const satisfies readonly ThemeTag[];

export type ThemePreviewMode = 'light' | 'dark';

export interface LocalizedString {
    en: string;
    ru: string;
}

export interface ThemeAuthor {
    name: string;
    url?: string;
}

/** Metadata shipped with each public catalog entry. */
export interface ThemeMetadata {
    id: string;
    name: string;
    author: ThemeAuthor;
    description: LocalizedString;
    tags: ThemeTag[];
    brandColor: string;
}

/** A single CSS-variable value. */
export interface ThemeValue {
    value: string;
    ref?: string;
}

export type ThemeModeValue = Record<ThemePreviewMode, ThemeValue>;

/** CSS-variable values stored as common values or light/dark pairs in the Themer JSON format. */
export type ThemePayload = Record<string, ThemeValue | ThemeModeValue>;

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;
export const KEBAB_CASE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Russian letters for theme ids; anything else outside a-z0-9 becomes a separator.
const CYRILLIC_TO_LATIN: Record<string, string> = {
    а: 'a',
    б: 'b',
    в: 'v',
    г: 'g',
    д: 'd',
    е: 'e',
    ё: 'e',
    ж: 'zh',
    з: 'z',
    и: 'i',
    й: 'y',
    к: 'k',
    л: 'l',
    м: 'm',
    н: 'n',
    о: 'o',
    п: 'p',
    р: 'r',
    с: 's',
    т: 't',
    у: 'u',
    ф: 'f',
    х: 'kh',
    ц: 'ts',
    ч: 'ch',
    ш: 'sh',
    щ: 'shch',
    ъ: '',
    ы: 'y',
    ь: '',
    э: 'e',
    ю: 'yu',
    я: 'ya',
};

// Converts a theme name to a kebab-case catalog id.
export function toThemeId(name: string) {
    return name
        .toLowerCase()
        .replace(/[а-яё]/g, (letter) => CYRILLIC_TO_LATIN[letter] ?? '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

export class ThemeMetadataValidationError extends Error {
    constructor(message: string) {
        super(`Invalid theme metadata: ${message}`);
        this.name = 'ThemeMetadataValidationError';
    }
}

function assertKnownKeys(id: string, label: string, value: object, allowed: readonly string[]) {
    const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
    if (unknown.length) {
        throw new ThemeMetadataValidationError(
            `[${id}] ${label} has unknown keys: ${unknown.join(', ')}`,
        );
    }
}

export const GITHUB_PROFILE =
    /^https:\/\/github\.com\/[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;

const NON_BLANK = /\S/;

function validateAuthor(id: string, value: unknown) {
    if (!value || typeof value !== 'object') {
        throw new ThemeMetadataValidationError(`[${id}] author must be an object`);
    }
    assertKnownKeys(id, 'author', value, ['name', 'url']);
    const author = value as Record<string, unknown>;
    if (typeof author.name !== 'string' || !NON_BLANK.test(author.name)) {
        throw new ThemeMetadataValidationError(`[${id}] author.name must be a non-empty string`);
    }
    if (
        author.url !== undefined &&
        (typeof author.url !== 'string' || !GITHUB_PROFILE.test(author.url))
    ) {
        throw new ThemeMetadataValidationError(
            `[${id}] author.url must be a GitHub profile URL when present`,
        );
    }
}

function validateDescription(id: string, value: unknown) {
    if (!value || typeof value !== 'object') {
        throw new ThemeMetadataValidationError(`[${id}] description must be an object`);
    }
    assertKnownKeys(id, 'description', value, ['en', 'ru']);
    const description = value as Record<string, unknown>;
    for (const language of ['en', 'ru'] as const) {
        const text = description[language];
        if (typeof text !== 'string' || !NON_BLANK.test(text)) {
            throw new ThemeMetadataValidationError(
                `[${id}] description.${language} must be a non-empty string`,
            );
        }
        if (Array.from(text).length > MAX_DESCRIPTION_LENGTH) {
            throw new ThemeMetadataValidationError(
                `[${id}] description.${language} must be at most ${MAX_DESCRIPTION_LENGTH} characters`,
            );
        }
    }
}

function validateTags(id: string, value: unknown) {
    if (!Array.isArray(value)) {
        throw new ThemeMetadataValidationError(`[${id}] tags must be an array`);
    }
    if (value.length > MAX_TAGS) {
        throw new ThemeMetadataValidationError(`[${id}] tags must have at most ${MAX_TAGS} items`);
    }
    if (new Set(value).size !== value.length) {
        throw new ThemeMetadataValidationError(`[${id}] tags must be unique`);
    }
    for (const tag of value) {
        if (!THEME_TAGS.includes(tag as ThemeTag)) {
            throw new ThemeMetadataValidationError(
                `[${id}] unknown tag "${String(tag)}", allowed: ${THEME_TAGS.join(', ')}`,
            );
        }
    }
}

const METADATA_KEYS = ['id', 'name', 'author', 'description', 'tags', 'brandColor'] as const;

export function validateThemeMetadata(value: unknown): asserts value is ThemeMetadata {
    if (!value || typeof value !== 'object') {
        throw new ThemeMetadataValidationError('value is not an object');
    }
    const v = value as Record<string, unknown>;

    if (typeof v.id !== 'string' || !KEBAB_CASE.test(v.id)) {
        throw new ThemeMetadataValidationError(`id must be kebab-case string, got ${String(v.id)}`);
    }
    const id = v.id;

    assertKnownKeys(id, 'metadata', v, METADATA_KEYS);

    if (typeof v.name !== 'string' || !NON_BLANK.test(v.name)) {
        throw new ThemeMetadataValidationError(`[${id}] name must be a non-empty string`);
    }
    if (Array.from(v.name).length > MAX_THEME_NAME_LENGTH) {
        throw new ThemeMetadataValidationError(
            `[${id}] name must be at most ${MAX_THEME_NAME_LENGTH} characters`,
        );
    }
    // The id is a function of the name, so a free id means a free name.
    const expectedId = toThemeId(v.name);
    if (id !== expectedId) {
        throw new ThemeMetadataValidationError(
            `[${id}] id must be derived from name "${v.name}", expected "${expectedId}"`,
        );
    }

    validateAuthor(id, v.author);
    validateDescription(id, v.description);
    validateTags(id, v.tags);

    if (typeof v.brandColor !== 'string' || !HEX_COLOR.test(v.brandColor)) {
        throw new ThemeMetadataValidationError(`[${id}] brandColor must be a #RRGGBB hex string`);
    }
}

// Editor hint. Cross-field constraints are checked when building the catalog.
export const metadataSchema = {
    $schema: 'http://json-schema.org/draft-07/schema#',
    title: 'ThemeMetadata',
    description:
        'Metadata for a Theme Gallery entry. Pairs with a same-id <id>.theme.json payload file.',
    type: 'object',
    required: METADATA_KEYS,
    additionalProperties: false,
    properties: {
        $schema: {
            type: 'string',
        },
        id: {
            type: 'string',
            pattern: KEBAB_CASE.source,
            description:
                'Kebab-case identifier derived from the name by toThemeId. Must match the file name without the .meta.json suffix.',
        },
        name: {
            type: 'string',
            pattern: NON_BLANK.source,
            maxLength: MAX_THEME_NAME_LENGTH,
            description: 'Display name. Not localized (brand names stay original).',
        },
        author: {
            type: 'object',
            required: ['name'],
            additionalProperties: false,
            properties: {
                name: {
                    type: 'string',
                    pattern: NON_BLANK.source,
                },
                url: {
                    type: 'string',
                    pattern: GITHUB_PROFILE.source,
                },
            },
        },
        description: {
            type: 'object',
            required: ['en', 'ru'],
            additionalProperties: false,
            properties: {
                en: {
                    type: 'string',
                    pattern: NON_BLANK.source,
                    maxLength: MAX_DESCRIPTION_LENGTH,
                },
                ru: {
                    type: 'string',
                    pattern: NON_BLANK.source,
                    maxLength: MAX_DESCRIPTION_LENGTH,
                },
            },
        },
        tags: {
            type: 'array',
            items: {
                type: 'string',
                enum: THEME_TAGS,
            },
            maxItems: MAX_TAGS,
            uniqueItems: true,
        },
        brandColor: {
            type: 'string',
            pattern: HEX_COLOR.source,
            description:
                'Light theme brand color, verified against the payload by the catalog build.',
        },
    },
};
