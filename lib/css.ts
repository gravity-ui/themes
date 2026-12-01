import {
    DEFAULT_THEME,
    type ThemizedColorOptions,
    generateCSS as generateThemerCSS,
} from '@gravity-ui/uikit-themer';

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

export const generateCSS: typeof generateThemerCSS = (options) => {
    if (!options.ignoreDefaultValues) {
        return generateThemerCSS(options);
    }
    const {theme} = options;
    const illustrations = theme.libraries?.illustrations;
    return generateThemerCSS({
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
};
