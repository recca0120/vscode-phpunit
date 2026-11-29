export const splitFQN = (fqn: string): { namespace: string; className: string } => {
    const parts = fqn.split('\\');
    const className = parts.pop() ?? '';
    return { namespace: parts.join('\\'), className };
};

export const fqnToPath = (fqn: string): string => fqn.replace(/\\/g, '/');

export const stripPestPrefix = (fqn: string): string => fqn.replace(/^P\\/, '');
