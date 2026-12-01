import {
    DEFAULT_THEME,
    generateJSON,
    generateCSS as generateThemerCSS,
} from '@gravity-ui/uikit-themer';
import {parse} from 'postcss';

import type {ThemePayload} from './schema';
import type {GenerateOptions as CSSOptions} from './themer-types/types';

import uikitColors from './.generated/uikit-colors.json';

const defaultDeclarations = new Map<string, Map<string, string>>();
parse(generateThemerCSS({theme: DEFAULT_THEME, libraries: ['illustrations']})).walkRules((rule) => {
    const declarations = new Map<string, string>();
    rule.walkDecls(({prop, value}) => {
        declarations.set(prop, value);
    });
    defaultDeclarations.set(rule.selector, declarations);
});

// Include referenced shades that Themer prunes as defaults but UIKit does not define.
// The catalog supplies its validated payload. The editor can retain references to external colors.
function completeCss(css: string, options: CSSOptions, validatedPayload?: ThemePayload) {
    const sheet = parse(css);
    // Compare emitted values so a literal, a reference and an edited shade remain distinct.
    sheet.walkRules((rule) => {
        const defaults = defaultDeclarations.get(rule.selector);
        rule.walkDecls((decl) => {
            if (decl.value === defaults?.get(decl.prop)) {
                decl.remove();
            }
        });
    });
    let payload = validatedPayload;
    const getPayload = () => {
        payload ??= generateJSON(options);
        return payload;
    };
    for (const mode of ['light', 'dark'] as const) {
        sheet.walkRules(`.g-root_theme_${mode}`, (rule) => {
            const declared = new Set(Object.keys(uikitColors[mode]));
            const references = new Set<string>();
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
                const entry = getPayload()[ref];
                const leaf = entry && ('value' in entry ? entry : entry[mode]);
                if (leaf?.value) {
                    rule.append({prop: ref, value: leaf.value, important: options.forPreview});
                } else if (validatedPayload) {
                    throw new Error(`missing ${mode} CSS color reference ${ref}`);
                }
            }
        });
    }
    return sheet.toString();
}

export function generateCSS(options: CSSOptions, validatedPayload?: ThemePayload): string {
    if (!options.ignoreDefaultValues) {
        return generateThemerCSS(options);
    }
    const css = generateThemerCSS({...options, ignoreDefaultValues: false});
    return completeCss(css, options, validatedPayload);
}
