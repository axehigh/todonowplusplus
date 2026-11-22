import { ref } from 'vue';
import { DropboxService } from './DropboxService';
import type { GameTrackService } from './GameTrackService';

export type TaskCategory = 'Reminders' | 'Quick' | 'Deep' | '';

export interface TodoItem {
    raw: string;
    text: string;
    completed: boolean;
    completedDate?: string;
    priority?: string;
    dueDate?: string;
    projects: string[];
    contexts: string[];
    category?: TaskCategory;
    timeSpent?: number; // Time spent in minutes (for Long Task category)
    note?: string;
    url?: string; // Link attached to the task (stored as url:... in todo.txt)
}

export interface TodoList {
    name: string;
    items: TodoItem[];
    removeOnComplete?: boolean;
}

export class TodoService {
    private dropbox: DropboxService;
    public lists = ref<TodoList[]>([]);
    private readonly BASE_PATH = '/';
    private readonly TODO_FILE_NAME = 'todo.txt';
    private readonly DONE_FILE_NAME = 'done.txt';
    private gameTracker: GameTrackService | null = null;
    public isSyncing = ref<boolean>(false);
    public lastSyncTime = ref<string | null>(null);
    private syncPromise: Promise<void> | null = null;
    private loadPromise: Promise<void> | null = null;
    private needsSyncAgain = false;
    private dirty = false;

    private markDirty() {
        this.dirty = true;
    }

    constructor(dropbox: DropboxService) {
        this.dropbox = dropbox;
    }

    /** Optional: allow wiring the game tracker so we can reflect task renames */
    setGameTracker(tracker: GameTrackService) {
        this.gameTracker = tracker;
    }

    async loadTodos() {
        if (!this.dropbox.isAuthenticated()) {
            console.warn('Dropbox not authenticated');
            return;
        }

        // Wait for any pending save and any previous load to finish first, so we
        // never read mid-write and never run concurrent loads.
        if (this.syncPromise) {
            await this.syncPromise;
        }
        if (this.loadPromise) {
            await this.loadPromise;
        }

        this.loadPromise = (async () => {
            const syncStart = Date.now();
            try {
                this.isSyncing.value = true;
                const content = await this.dropbox.readFile(this.BASE_PATH + this.TODO_FILE_NAME);
                const lines = content.split('\n').map(l => l.trim()).filter(l => l.length > 0);

                const newLists: TodoList[] = [];
                let currentList: TodoList = { name: 'General', items: [] };

                for (const line of lines) {
                    if (line.startsWith('#')) {
                        if (currentList.items.length > 0 || currentList.name !== 'General') {
                            newLists.push(currentList);
                        }
                        let listHeader = line.substring(1).trim();
                        let removeOnComplete = false;
                        if (/\bremove\b/i.test(listHeader) || /\[remove\]/i.test(listHeader)) {
                            removeOnComplete = true;
                            listHeader = listHeader.replace(/\[remove\]/gi, '').replace(/\bremove\b/gi, '').trim();
                        }
                        currentList = { name: listHeader, items: [], removeOnComplete };
                    } else {
                        currentList.items.push(this.parseTodoLine(line));
                    }
                }

                if (currentList.items.length > 0 || currentList.name !== 'General' || newLists.length === 0) {
                    newLists.push(currentList);
                }

                this.lists.value = newLists;
                this.dirty = false;
                this.lastSyncTime.value = new Date().toISOString();
                console.log(`Sync (load) completed in ${Date.now() - syncStart}ms`);
            } catch (error) {
                console.error('Error loading todos:', error);
            } finally {
                this.isSyncing.value = false;
            }
        })();

        try {
            await this.loadPromise;
        } finally {
            this.loadPromise = null;
        }
    }

    private parseTodoLine(line: string): TodoItem {
        const item: TodoItem = {
            raw: line,
            text: line,
            completed: false,
            projects: [],
            contexts: []
        };

        // 1. Completed (x YYYY-MM-DD )
        const completedRegex = /^x\s(\d{4}-\d{2}-\d{2}\s)?/;
        const completedMatch = line.match(completedRegex);
        if (completedMatch) {
            item.completed = true;
            item.completedDate = completedMatch[1]?.trim();
            item.text = item.text.replace(completedRegex, '');
        }

        // 2. Priority ((A) )
        const priorityRegex = /^\(([A-Z])\)\s/;
        const priorityMatch = item.text.match(priorityRegex);
        if (priorityMatch) {
            item.priority = priorityMatch[1];
            item.text = item.text.replace(priorityRegex, '');
        }

        // 3. Due Date (due:YYYY-MM-DD)
        const dueRegex = /\bdue:(\d{4}-\d{2}-\d{2})\b/;
        const dueMatch = item.text.match(dueRegex);
        if (dueMatch) {
            item.dueDate = dueMatch[1];
            item.text = item.text.replace(dueRegex, '').trim();
        }

        // 4. Category (cat:Reminders, cat:Quick, cat:Deep)
        const catRegex = /\bcat:(Reminders|Quick|Deep)\b/;
        const catMatch = item.text.match(catRegex);
        if (catMatch) {
            item.category = catMatch[1] as TaskCategory;
            item.text = item.text.replace(catRegex, '').trim();
        }

        // 5. Time Spent (spent:123) - in minutes, for Long Task category
        const spentRegex = /\bspent:(\d+)\b/;
        const spentMatch = item.text.match(spentRegex);
        if (spentMatch) {
            item.timeSpent = parseInt(spentMatch[1], 10);
            item.text = item.text.replace(spentRegex, '').trim();
        }
        
        // 6. URL (url:https://...)
        const urlRegex = /\burl:(https?:\/\/[^\s]+)/i;
        const urlMatch = item.text.match(urlRegex);
        if (urlMatch) {
            item.url = urlMatch[1];
            item.text = item.text.replace(urlRegex, '').trim();
        }

        // 7. Note (note:Longer text)
        const noteRegex = /\bnote:(.+)$/;
        const noteMatch = item.text.match(noteRegex);
        if (noteMatch) {
            item.note = noteMatch[1].trim().replace(/\\n/g, '\n');
            item.text = item.text.replace(noteRegex, '').trim();
        }

        // A pasted link in the task text is still a link, even without an explicit url: tag.
        if (!item.url) {
            const plainUrl = item.text.match(/https?:\/\/[^\s]+/i);
            if (plainUrl) item.url = plainUrl[0];
        }

        // A task that is only a link should still have a readable title.
        if (!item.text && item.url) {
            item.text = item.url;
        }

        return item;
    }

    async addTodo(listIndex: number, todoText: string) {
        if (!todoText.trim()) return;
        if (!this.lists.value[listIndex]) return;
        this.markDirty();

        // We just append the raw text. The user can type "due:..." or "(A) ..." manually if they want,
        // or we can add UI helpers later.
        const newItem = this.parseTodoLine(todoText.trim());
        this.lists.value[listIndex].items.unshift(newItem);
        await this.saveTodos();
    }

    async toggleTodo(listIndex: number, todoIndex: number) {
        // If we are currently syncing, we still allow the toggle locally (reactive).
        // saveTodos() will handle queuing the sync if one is already in flight.
        const list = this.lists.value[listIndex];
        if (!list || !list.items[todoIndex]) return;
        this.markDirty();

        if (list.removeOnComplete) {
            list.items.splice(todoIndex, 1);
        } else {
            const item = list.items[todoIndex];
            item.completed = !item.completed;

            if (item.completed) {
                const today = new Date().toISOString().split('T')[0];
                item.completedDate = today;
            } else {
                item.completedDate = undefined;
            }
        }

        await this.saveTodos();
    }

    async setListRemoveOnComplete(listIndex: number, removeOnComplete: boolean) {
        const list = this.lists.value[listIndex];
        if (!list) return;
        this.markDirty();
        list.removeOnComplete = removeOnComplete;
        await this.saveTodos();
    }

    async addList(name: string) {
        if (!name.trim()) return;
        this.markDirty();
        this.lists.value.push({ name: name.trim(), items: [] });
        await this.saveTodos();
    }

    async removeTodo(listIndex: number, todoIndex: number) {
        if (!this.lists.value[listIndex]) return;
        this.markDirty();
        this.lists.value[listIndex].items.splice(todoIndex, 1);
        await this.saveTodos();
    }

    async reorderTodos(listIndex: number, from: number, to: number) {
        if (!this.lists.value[listIndex]) return;
        this.markDirty();
        const list = this.lists.value[listIndex];
        const itemToMove = list.items.splice(from, 1)[0];
        list.items.splice(to, 0, itemToMove);
        await this.saveTodos();
    }

    /**
     * Move a single todo from one list to another.
     * The item will be appended to the end of the destination list.
     */
    async moveTodo(fromListIndex: number, todoIndex: number, toListIndex: number) {
        if (fromListIndex === toListIndex) return; // nothing to do
        const fromList = this.lists.value[fromListIndex];
        const toList = this.lists.value[toListIndex];
        if (!fromList || !toList) return;
        this.markDirty();
        if (todoIndex < 0 || todoIndex >= fromList.items.length) return;

        const [item] = fromList.items.splice(todoIndex, 1);
        toList.items.push(item);
        await this.saveTodos();
    }

    async updateTodo(listIndex: number, todoIndex: number, updates: Partial<Pick<TodoItem, 'text' | 'priority' | 'dueDate' | 'category' | 'timeSpent' | 'note' | 'url'>>) {
        const list = this.lists.value[listIndex];
        if (!list || !list.items[todoIndex]) return;
        this.markDirty();

        const item = list.items[todoIndex];
        const oldText = item.text;

        if (updates.text !== undefined) item.text = updates.text;
        if (updates.priority !== undefined) item.priority = updates.priority || undefined;
        if (updates.dueDate !== undefined) item.dueDate = updates.dueDate || undefined;
        if (updates.category !== undefined) item.category = updates.category || undefined;
        if (updates.timeSpent !== undefined) item.timeSpent = updates.timeSpent;
        if (updates.note !== undefined) item.note = updates.note || undefined;
        if (updates.url !== undefined) item.url = updates.url || undefined;

        // If the text changed, update the game tracking file to keep IDs in sync
        if (this.gameTracker && updates.text !== undefined && oldText !== updates.text) {
            try {
                await this.gameTracker.rename(oldText, updates.text);
            } catch (e) {
                console.warn('TodoService: failed to update game tracker on rename', e);
            }
        }

        await this.saveTodos();
    }

    async renameList(listIndex: number, newName: string) {
        if (!newName.trim()) return;
        if (!this.lists.value[listIndex]) return;
        this.markDirty();

        this.lists.value[listIndex].name = newName.trim();
        await this.saveTodos();
    }

    /**
     * Returns true if the list can be deleted directly:
     *  - when it has no items
     *  - or when all items are completed
     */
    canDeleteList(listIndex: number): boolean {
        const list = this.lists.value[listIndex];
        if (!list) return false;
        if (list.items.length === 0) return true;
        return list.items.every(i => i.completed);
    }

    /**
     * Remove the list at the given index (no checks). Caller should validate conditions.
     */
    async removeList(listIndex: number) {
        if (!this.lists.value[listIndex]) return;
        this.markDirty();
        this.lists.value.splice(listIndex, 1);
        await this.saveTodos();
    }

    /**
     * Move all incomplete (active) todos from one list to another.
     */
    async moveIncompleteTodos(fromIndex: number, toIndex: number) {
        const from = this.lists.value[fromIndex];
        const to = this.lists.value[toIndex];
        if (!from || !to) return;
        this.markDirty();

        const remaining: TodoItem[] = [];
        for (const item of from.items) {
            if (item.completed) {
                remaining.push(item);
            } else {
                to.items.push(item);
            }
        }
        from.items = remaining;
        await this.saveTodos();
    }

    /**
     * Helper: move incomplete todos to target list, then remove the source list.
     */
    async removeListWithMove(listIndex: number, targetIndex: number) {
        if (listIndex === targetIndex) return;
        await this.moveIncompleteTodos(listIndex, targetIndex);
        // After moving, delete the (now possibly empty or completed-only) list
        await this.removeList(listIndex);
    }

    async updateTimeSpent(listIndex: number, todoIndex: number, minutes: number) {
        const list = this.lists.value[listIndex];
        if (!list || !list.items[todoIndex]) return;
        this.markDirty();

        const item = list.items[todoIndex];
        item.timeSpent = (item.timeSpent || 0) + minutes;
        await this.saveTodos();
    }

    moveList(listIndex: number, direction: 'up' | 'down') {
        const lists = this.lists.value;
        if (lists.length < 2) return;
        if (listIndex < 0 || listIndex >= lists.length) return;

        const targetIndex = direction === 'up' ? listIndex - 1 : listIndex + 1;
        if (targetIndex < 0 || targetIndex >= lists.length) return;
        this.markDirty();

        const [moved] = lists.splice(listIndex, 1);
        lists.splice(targetIndex, 0, moved);
        // Persist new list order to todo.txt
        this.saveTodos();
    }

    moveListUp(index: number) {
        this.moveList(index, 'up');
    }

    moveListDown(index: number) {
        this.moveList(index, 'down');
    }

    public async saveTodos(force = false) {
        if (!this.dropbox.isAuthenticated()) return;

        // If a load is in flight, wait for it to populate `lists` so we never
        // upload empty/stale in-memory state over the remote file.
        if (this.loadPromise) {
            await this.loadPromise;
        }

        // If nothing changed since the last successful load/save, skip the write
        // (unless forced). This prevents background flushes or stale call sites
        // from clobbering Dropbox with data that isn't derived from a user action.
        if (!force && !this.dirty) return;

        if (this.syncPromise) {
            this.needsSyncAgain = true;
            return this.syncPromise;
        }

        this.syncPromise = (async () => {
            try {
                this.isSyncing.value = true;
                const syncStart = Date.now();
                do {
                    this.needsSyncAgain = false;
                    this.dirty = false;
                    let content = '';

                    for (const list of this.lists.value) {
                        let header = `# ${list.name}`;
                        if (list.removeOnComplete) {
                            header += ' [remove]';
                        }
                        content += `${header}\n`;
                        for (const item of list.items) {
                            content += this.reconstructTodoLine(item) + '\n';
                        }
                        content += '\n';
                    }

                    // Only write if there's actually content or we want to allow empty files (todo.txt is normally never truly empty if we have at least one list)
                    await this.dropbox.writeFile(this.BASE_PATH + this.TODO_FILE_NAME, content.trim());
                    this.lastSyncTime.value = new Date().toISOString();
                } while (this.needsSyncAgain);
                console.log(`Sync (save) completed in ${Date.now() - syncStart}ms`);
            } catch (error) {
                console.error('Error saving todos to Dropbox:', error);
                // Keep the dirty flag so a later save retries the pending change.
                this.dirty = true;
            } finally {
                this.isSyncing.value = false;
                this.syncPromise = null;
            }
        })();

        return this.syncPromise;
    }

    private reconstructTodoLine(item: TodoItem): string {
        // Reconstructs the raw line from properties
        let line = '';

        if (item.completed) {
            line += 'x ';
            if (item.completedDate) {
                line += `${item.completedDate} `;
            }
        }

        if (item.priority) {
            line += `(${item.priority}) `;
        }

        // The 'text' field currently might still contain 'due:...' if we didn't strip it effectively
        // or if we want to preserve other tags.
        // If we stripped 'due:' from item.text in parse, we must add it back here.
        // In parseTodoLine I decided to strip it. So I must add it back.

        line += item.text;

        if (item.dueDate) {
            // Check if it's already in text to avoid duplication (simple check)
            if (!item.text.includes(`due:${item.dueDate}`)) {
                line += ` due:${item.dueDate}`;
            }
        }

        if (item.category) {
            line += ` cat:${item.category}`;
        }

        if (item.timeSpent !== undefined && item.timeSpent > 0) {
            line += ` spent:${item.timeSpent}`;
        }

        // Keep url before note so the note regex does not swallow it on the next parse.
        // If the URL is already in the text, don't store it twice.
        if (item.url && !item.text.includes(item.url)) {
            line += ` url:${item.url}`;
        }

        if (item.note) {
            line += ` note:${item.note.replace(/\n/g, '\\n')}`;
        }

        return line.trim();
    }

    /** Serialize a single list as todo.txt text for clipboard export. */
    exportListToText(listIndex: number): string {
        const list = this.lists.value[listIndex];
        if (!list) return '';
        return [`# ${list.name}`, ...list.items.map(item => this.reconstructTodoLine(item))].join('\n');
    }

    /** Human-readable todo.txt line used when sharing one item. */
    formatTodoForSharing(item: TodoItem): string {
        return this.reconstructTodoLine(item);
    }

    isOverdue(dateStr?: string): boolean {
        if (!dateStr) return false;
        const today = new Date().toISOString().split('T')[0];
        return dateStr < today;
    }

    isDueToday(dateStr?: string): boolean {
        if (!dateStr) return false;
        const today = new Date().toISOString().split('T')[0];
        return dateStr === today;
    }

    async archiveCompletedTodos() {
        if (!this.dropbox.isAuthenticated()) return;

        // Wait for any in-flight save/load so we operate on settled state.
        if (this.syncPromise) {
            await this.syncPromise;
        }
        if (this.loadPromise) {
            await this.loadPromise;
        }

        const completedItems: string[] = [];
        let hasChanges = false;

        // 1. Collect completed items and remove them from lists
        for (const list of this.lists.value) {
            const activeItems: TodoItem[] = [];
            for (const item of list.items) {
                if (item.completed) {
                    completedItems.push(this.reconstructTodoLine(item));
                    hasChanges = true;
                } else {
                    activeItems.push(item);
                }
            }
            list.items = activeItems;
        }

        if (!hasChanges) return;
        this.markDirty();

        // 2. Append to done.txt
        if (completedItems.length > 0) {
            const doneContent = completedItems.join('\n') + '\n';
            // We need to append. Dropbox doesn't natively support append easily in one go without reading first?
            // Actually, for simplicity and correctness with the current service structure:
            // We should probably read done.txt, append, and write back.
            // OR check if the DropboxService has an append method.
            // Looking at the file list, I don't see the content of DropboxService, but usually it's read/write.
            // Let's assume we need to read-modify-write for now to be safe, or just write if it doesn't exist.

            try {
                let currentDone = '';
                try {
                    currentDone = await this.dropbox.readFile(this.BASE_PATH + this.DONE_FILE_NAME);
                } catch (e) {
                    // File might not exist, that's fine
                }

                const newDoneContent = (currentDone + doneContent).trim() + '\n';
                await this.dropbox.writeFile(this.BASE_PATH + this.DONE_FILE_NAME, newDoneContent);
                this.lastSyncTime.value = new Date().toISOString();
            } catch (e) {
                console.error('Failed to archive completed todos to ' + this.DONE_FILE_NAME, e);
            }
        }

        // 3. Save the updated todo lists (without the completed items)
        await this.saveTodos();
    }

    async loadDoneItems(): Promise<TodoItem[]> {
        if (!this.dropbox.isAuthenticated()) {
            console.warn('Dropbox not authenticated while loading done items');
            return [];
        }
        try {
            const content = await this.dropbox.readFile(this.BASE_PATH + this.DONE_FILE_NAME);
            if (!content) return [];
            const lines = content
                .split('\n')
                .map(l => l.trim())
                .filter(l => l.length > 0);
            return lines.map(line => this.parseTodoLine(line));
        } catch (e) {
            // If done.txt does not exist yet or cannot be read, treat as no archived items
            console.warn('Failed to load done items from ' + this.DONE_FILE_NAME, e);
            return [];
        }
    }
}
