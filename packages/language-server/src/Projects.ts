import type { EditedDocuments } from './EditedDocuments';
import type { Editor } from './Editor';
import { Project } from './Project';

export class Projects {
    private readonly projects = new Map<string, Project>();

    constructor(
        private readonly editor: Editor,
        private readonly documents: EditedDocuments,
    ) {}

    [Symbol.iterator]() {
        return this.projects.values();
    }

    open(folder: string): Project {
        const existing = this.projects.get(folder);
        if (existing) {
            return existing;
        }

        const project = new Project(folder, this.editor, this.documents);
        this.projects.set(folder, project);

        return project;
    }

    close(folder: string): void {
        this.projects.get(folder)?.close();
        this.projects.delete(folder);
    }

    closeAll(): void {
        for (const folder of [...this.projects.keys()]) {
            this.close(folder);
        }
    }

    containing(uri: string): Project | undefined {
        const [innermost] = [...this.projects]
            .filter(([, project]) => project.contains(uri))
            .sort(([a], [b]) => b.length - a.length);

        return innermost?.[1];
    }
}
