import {
    createPrivateColorCssVariable,
    createUtilityColorCssVariable,
    parseInternalPrivateColorReference,
    parseInternalUtilityColorReference,
} from '@gravity-ui/uikit-themer';

export function normalizeColorLiteral(value: string): string {
    return /^(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ? `#${value}` : value;
}

export function colorReference(value: string): string | undefined {
    const privateColor = parseInternalPrivateColorReference(value);
    if (privateColor && /^[a-z0-9][a-z0-9-]*$/.test(privateColor.mainColorToken)) {
        return createPrivateColorCssVariable(
            privateColor.mainColorToken,
            privateColor.privateColorCode,
        );
    }
    const utilityColor = parseInternalUtilityColorReference(value);
    return utilityColor ? createUtilityColorCssVariable(utilityColor) : undefined;
}
