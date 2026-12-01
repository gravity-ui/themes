import {
    DEFAULT_THEME,
    type ThemizedColorOptions,
    generateJSON,
    generateCSS as generateThemerCSS,
} from '@gravity-ui/uikit-themer';
import {parse} from 'postcss';

import type {ThemePayload} from './schema';

import uikitColors from './.generated/uikit-colors.json';

function preserveReferences<K extends string>(
    colors: Record<K, ThemizedColorOptions>,
    defaults?: Record<K, ThemizedColorOptions>,
) {
    const result = {...colors};
    for (const token of Object.keys(colors) as K[]) {
        for (const mode of ['light', 'dark'] as const) {
            const color = colors[token][mode];
            const standard = defaults?.[token]?.[mode];
            // Themer prunes by literal even when the reference points to a different palette.
            if (color.ref && color.ref !== standard?.ref && color.value === standard?.value) {
                result[token] = {...result[token], [mode]: {...color, value: color.ref}};
            }
        }
    }
    return result;
}

type CSSOptions = Parameters<typeof generateThemerCSS>[0];

// Include referenced shades that Themer prunes as defaults but UIKit does not define.
// The catalog supplies its validated payload. The editor can retain references to external colors.
function completeCss(css: string, options: CSSOptions, validatedPayload?: ThemePayload) {
    const sheet = parse(css);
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
    const {theme} = options;
    const illustrations = theme.libraries?.illustrations;
    const css = generateThemerCSS({
        ...options,
        theme: {
            ...theme,
            utilityColors: preserveReferences(theme.utilityColors, DEFAULT_THEME.utilityColors),
            libraries:
                illustrations && options.libraries?.includes('illustrations')
                    ? {
                          ...theme.libraries,
                          illustrations: preserveReferences(
                              illustrations,
                              DEFAULT_THEME.libraries?.illustrations,
                          ),
                      }
                    : theme.libraries,
        },
    });
    return completeCss(css, options, validatedPayload);
}
