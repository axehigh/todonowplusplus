import { describe, expect, test } from 'vitest';
import { TodoService } from '@/services/TodoService';
import type { DropboxService } from '@/services/DropboxService';

describe('TodoService removeOnComplete lists', () => {
  test('parses lists with [remove] flag correctly and removes item on toggle', async () => {
    const mockDropbox = {
      isAuthenticated: () => true,
      readFile: async () => `# General\nBuy milk\n\n# Shopping [remove]\nBuy apples\nBuy bread\n`,
      writeFile: async () => {},
    } as unknown as DropboxService;

    const todoService = new TodoService(mockDropbox);
    await todoService.loadTodos();

    expect(todoService.lists.value.length).toBe(2);
    expect(todoService.lists.value[0].name).toBe('General');
    expect(todoService.lists.value[0].removeOnComplete).toBeFalsy();

    expect(todoService.lists.value[1].name).toBe('Shopping');
    expect(todoService.lists.value[1].removeOnComplete).toBe(true);
    expect(todoService.lists.value[1].items.length).toBe(2);

    // Toggle item in Shopping list (removeOnComplete = true)
    await todoService.toggleTodo(1, 0);

    // Item should be removed from items, not marked completed
    expect(todoService.lists.value[1].items.length).toBe(1);
    expect(todoService.lists.value[1].items[0].text).toBe('Buy bread');
  });

  test('toggles completed status normally on regular lists', async () => {
    const mockDropbox = {
      isAuthenticated: () => true,
      readFile: async () => `# General\nBuy milk\n`,
      writeFile: async () => {},
    } as unknown as DropboxService;

    const todoService = new TodoService(mockDropbox);
    await todoService.loadTodos();

    expect(todoService.lists.value[0].items[0].completed).toBe(false);

    await todoService.toggleTodo(0, 0);
    expect(todoService.lists.value[0].items[0].completed).toBe(true);
    expect(todoService.lists.value[0].items.length).toBe(1);
  });
});
