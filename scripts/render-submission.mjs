import {createHash} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

import {readSubmissionInput} from './read-submission-input.mjs';
import {renderPreviews} from './render-previews.mjs';

const require = createRequire(import.meta.url);
/** @type {typeof import('../lib/schema')} */
const {validateThemeMetadata} = require('../dist/schema.js');
/** @type {typeof import('../lib/validation')} */
const {validateThemePayload} = require('../dist/validation.js');
const {JOB_ID, THEME_HASH, RENDERER_REVISION, GITHUB_SHA, GITHUB_RUN_ID, USER_ID} = process.env;
if (
    !JOB_ID ||
    !/^[a-f0-9-]{36}$/.test(JOB_ID) ||
    !/^[a-f0-9]{40}$/.test(RENDERER_REVISION ?? '') ||
    GITHUB_SHA !== RENDERER_REVISION ||
    !/^[a-f0-9]{64}$/.test(THEME_HASH ?? '') ||
    !/^\d+$/.test(GITHUB_RUN_ID ?? '')
) {
    throw new Error('Invalid renderer correlation');
}
if (!/^[1-9]\d*$/.test(USER_ID ?? '') || !Number.isSafeInteger(Number(USER_ID))) {
    throw new Error('Invalid user id');
}
const {metadata, payload} = readSubmissionInput(process.env.SUBMISSION);
// The sender signed this representation. Renderer normalization may change between versions.
const input = {metadata, payload};
const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
if (hash !== THEME_HASH) {
    throw new Error('CI input correlation mismatch');
}
validateThemeMetadata(metadata);
const previews = await renderPreviews(validateThemePayload(payload));
/** @type {Record<import('../lib/schema').ThemePreviewMode, string>} */
const files = {light: '', dark: ''};
/** @type {Record<import('../lib/schema').ThemePreviewMode, string>} */
const hashes = {light: '', dark: ''};
for (const mode of /** @type {const} */ (['light', 'dark'])) {
    files[mode] = previews[mode].toString('base64');
    hashes[mode] = createHash('sha256').update(previews[mode]).digest('hex');
}
await mkdir('output', {recursive: true});
await writeFile(
    'output/result.json',
    JSON.stringify({
        userId: Number(USER_ID),
        input,
        jobId: JOB_ID,
        runId: Number(GITHUB_RUN_ID),
        revision: RENDERER_REVISION,
        themeHash: THEME_HASH,
        files,
        hashes,
    }),
);
