import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

import postcss from 'postcss';

const require = createRequire(import.meta.url);
const file = require.resolve('@gravity-ui/uikit/styles/styles.css');
const css = postcss.parse(await readFile(file, 'utf8'), {from: file});
const colors = Object.fromEntries(
    ['light', 'dark'].map((mode) => {
        /** @type {Record<string, string>} */
        const declarations = {};
        css.walkRules(`.g-root_theme_${mode}`, (rule) => {
            rule.walkDecls(/^--g-color-/, ({prop, value}) => {
                declarations[prop] = value;
            });
        });
        if (!Object.keys(declarations).length) {
            throw new Error(`UIKit stylesheet has no ${mode} colors`);
        }
        return [mode, declarations];
    }),
);

const output = new URL('../lib/.generated/', import.meta.url);
await mkdir(output, {recursive: true});
await writeFile(new URL('uikit-colors.json', output), JSON.stringify(colors));
