import { mkdir, mkdtemp, realpath, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Uri } from 'vscode';
import { fireFileEvent } from '../fakes/fileSystemWatchers';
import { everyMessageIsHandled } from '../fakes/languageClient';

export const createTemporaryDirectory = async () =>
    Uri.file(await realpath(await mkdtemp(join(tmpdir(), 'vscode-phpunit-')))).fsPath;

export const temporaryFiles = (root: () => string) => {
    const writeFiles = async (files: Record<string, string>) => {
        for (const [file, content] of Object.entries(files)) {
            await mkdir(dirname(join(root(), file)), { recursive: true });
            await writeFile(join(root(), file), content);
        }
    };

    const createFile = async (file: string, content: string) => {
        await writeFiles({ [file]: content });
        fireFileEvent('create', join(root(), file));
        await everyMessageIsHandled();
    };

    const changeFile = async (file: string, content: string) => {
        await writeFile(join(root(), file), content);
        fireFileEvent('change', join(root(), file));
        await everyMessageIsHandled();
    };

    const deleteFile = async (file: string) => {
        await unlink(join(root(), file));
        fireFileEvent('delete', join(root(), file));
        await everyMessageIsHandled();
    };

    return { writeFiles, createFile, changeFile, deleteFile };
};
