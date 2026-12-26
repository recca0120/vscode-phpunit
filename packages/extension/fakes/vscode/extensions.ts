import { FakeEventEmitter } from './types';

const changed = new FakeEventEmitter<void>();

const extensions = {
    missing: new Set<string>(),
    getExtension: (id: string) => (extensions.missing.has(id) ? undefined : true),
    onDidChange: changed.event,
    change() {
        changed.fire();
    },
};

export { extensions };
