const l10n = {
    bundle: undefined as Record<string, string> | undefined,
    t(message: string, ...args: (string | number | boolean)[]) {
        const translated = l10n.bundle?.[message] ?? message;
        return translated.replace(/\{(\d+)\}/g, (_, index) => String(args[Number(index)]));
    },
};

export { l10n };
