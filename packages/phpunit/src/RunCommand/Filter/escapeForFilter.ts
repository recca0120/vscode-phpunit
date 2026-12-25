export const escapeForFilter = (text: string) =>
    text.replace(/([[\]()*+?|^{}$!\\])/g, '\\$1').replace(/@/g, '[\\W]');
