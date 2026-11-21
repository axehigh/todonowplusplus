import { describe, expect, it } from 'vitest';
import { TodoService } from '../../src/services/TodoService';

function createService(initialContent = '# Links\n') {
  let stored = initialContent;
  const dropbox = {
    isAuthenticated: () => true,
    readFile: async () => stored,
    writeFile: async (_path: string, content: string) => {
      stored = content;
    },
  } as any;

  return { service: new TodoService(dropbox), getStored: () => stored };
}

describe('TodoService url tag', () => {
  it('parses url:... without losing the task text or note', async () => {
    const { service } = createService(
      '# Links\n(A) Read article url:https://example.com/a?b=1 note:hello\n'
    );

    await service.loadTodos();

    const item = service.lists.value[0].items[0];
    expect(item.priority).toBe('A');
    expect(item.url).toBe('https://example.com/a?b=1');
    expect(item.text).toBe('Read article');
    expect(item.note).toBe('hello');
  });

  it('round-trips a url through todo.txt when adding and editing', async () => {
    const { service, getStored } = createService();

    await service.loadTodos();
    await service.addTodo(0, 'Watch url:https://youtu.be/abc');

    expect(service.lists.value[0].items[0].url).toBe('https://youtu.be/abc');
    expect(getStored()).toContain('url:https://youtu.be/abc');

    await service.updateTodo(0, 0, { url: 'https://example.com/new' });
    expect(getStored()).toContain('url:https://example.com/new');
    expect(getStored()).not.toContain('https://youtu.be/abc');
  });

  it('linkifies a pasted URL in the task text without duplicating the tag', async () => {
    const { service, getStored } = createService('# Links\n');

    await service.loadTodos();
    await service.addTodo(0, 'See https://example.com/plain');

    expect(service.lists.value[0].items[0].url).toBe('https://example.com/plain');
    expect(getStored()).not.toContain('url:https://example.com/plain');
  });

  it('exports a single list with its header and todo lines', async () => {
    const { service } = createService('# Work\nWrite docs\n(A) Send report\n');

    await service.loadTodos();

    expect(service.exportListToText(0)).toBe('# Work\nWrite docs\n(A) Send report');
  });

  it('formats a single item for sharing', async () => {
    const { service } = createService(
      '# Work\n(A) Send report due:2026-12-01 cat:Quick url:https://example.com/r\n'
    );

    await service.loadTodos();
    const item = service.lists.value[0].items[0];

    expect(service.formatTodoForSharing(item)).toBe(
      '(A) Send report due:2026-12-01 cat:Quick url:https://example.com/r'
    );
  });

  it('uses the link as the title when it is the only content', async () => {
    const { service } = createService('# Links\nurl:https://example.com/only\n');

    await service.loadTodos();

    const item = service.lists.value[0].items[0];
    expect(item.text).toBe('https://example.com/only');
    expect(item.url).toBe('https://example.com/only');
  });
});
