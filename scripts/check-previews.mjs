import {existsSync, readFileSync} from 'node:fs';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';

import {renderPreviews} from './render-previews.mjs';

const require = createRequire(import.meta.url);
/** @type {typeof import('../lib/index')} */
const {getThemePreviewPath} = require('../dist/index.js');
/** @type {typeof import('../lib/validation')} */
const {validateThemePayload} = require('../dist/validation.js');
const modes = /** @type {const} */ (['light', 'dark']);
const artifactDir = process.argv[2];
const ids = new Set();
for (const file of readFileSync(0, 'utf8').split('\0')) {
    const match =
        /^themes\/([a-z0-9-]+)\.(?:theme|meta)\.json$/.exec(file) ??
        /^previews\/([a-z0-9-]+)-(?:light|dark)\.png$/.exec(file);
    if (match) {
        ids.add(match[1]);
    }
}
for (const id of ids) {
    const payloadFile = `themes/${id}.theme.json`;
    const paths = modes.map((mode) => getThemePreviewPath(id, mode));
    if (![payloadFile, `themes/${id}.meta.json`, ...paths].some((file) => existsSync(file))) {
        continue; // The PR removed the whole theme.
    }
    const payload = validateThemePayload(JSON.parse(await readFile(payloadFile, 'utf8')));
    const previews = await renderPreviews(payload);
    let mismatch = false;
    for (const mode of modes) {
        const file = getThemePreviewPath(id, mode);
        if (!existsSync(file) || !previews[mode].equals(await readFile(file))) {
            process.stderr.write(`${file}: expected the renderer's 740x500 PNG\n`);
            mismatch = true;
        }
    }
    if (mismatch) {
        await mkdir(artifactDir, {recursive: true});
        for (const mode of modes) {
            await writeFile(path.join(artifactDir, `${id}-${mode}.png`), previews[mode]);
        }
        process.exitCode = 1;
    }
}
