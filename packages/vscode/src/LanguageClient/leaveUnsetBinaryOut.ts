import { Uri, workspace } from 'vscode';
import type { ConfigurationItem, ConfigurationMiddleware } from 'vscode-languageclient/node';
import { Configuration } from '../Configuration';

const isUnsetBinary = ({ scopeUri, section }: ConfigurationItem): boolean =>
    section === 'phpunit.phpunit' &&
    !new Configuration(
        workspace.getConfiguration('phpunit', scopeUri ? Uri.parse(scopeUri) : undefined),
    ).has('phpunit');

export const leaveUnsetBinaryOut: ConfigurationMiddleware['configuration'] = async (
    params,
    token,
    next,
) => {
    const values = await next(params, token);

    return Array.isArray(values)
        ? values.map((value, index) => (isUnsetBinary(params.items[index]) ? null : value))
        : values;
};
