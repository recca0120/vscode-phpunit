export class TaskQueue {
    private lastTask: Promise<void> = Promise.resolve();

    add(task: () => Promise<void>): Promise<void> {
        const result = this.lastTask.then(task);
        this.lastTask = result.catch(() => {});

        return result;
    }
}
