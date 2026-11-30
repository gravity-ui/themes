import {
    createPrivateColorCssVariable,
    createUtilityColorCssVariable,
    parseInternalPrivateColorReference,
    parseInternalUtilityColorReference,
} from '@gravity-ui/uikit-themer';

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
