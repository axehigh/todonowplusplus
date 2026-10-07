---
sessionId: session-260525-193824-n91i
isActive: true
---

# Requirements

### Overview & Goals
Major upgrade for TodoNow++ to improve reliability, add support for multiple storage files, and introduce rich task features like image attachments and URL links.

### Scope
- **In Scope**:
    - Critical fix for the "file erased" bug.
    - Support for multiple `.txt` files in Dropbox (e.g., `work.txt`, `personal.txt`).
    - Image attachments uploaded directly to Dropbox.
    - Clickable URLs in task descriptions.
    - Auto-removal of completed tasks for specific lists.
    - Fixes for sorting bugs and UI reactivity (icons not updating).
    - Deployment documentation for Cloud Mac.
- **Out of Scope**:
    - Real-time multi-user collaboration.
    - Attachment types other than images (e.g., PDFs).


# Technical Design

### Current Implementation
- Tasks are stored in a single `todo.txt` in Dropbox.
- Syncing overwrites the entire file on every change.
- List rendering uses raw text as keys, which causes issues with identical tasks or updates.

### Key Decisions
- **Unique Ephemeral IDs**: We will generate unique IDs for tasks when they are loaded into memory. These IDs will NOT be persisted to the `.txt` file but will serve as stable keys for Vue's virtual DOM, fixing sorting and icon update bugs.
- **Multiple Files**: `TodoService` will be updated to manage a collection of files. The UI will allow switching between them, similar to how it currently switches between lists within a file.
- **Dropbox Image Storage**: Images will be uploaded to a `/images` folder in Dropbox. The task text will store a reference tag like `img:images/my_photo.jpg`.
- **List-level Metadata**: We will extend the `# List Name` syntax to include optional tags, such as `# List Name {rm}`, to trigger auto-removal of completed items.

### Proposed Changes
- **TodoService.ts**:
    - Add `id` property to `TodoItem`.
    - Support multiple filenames in `loadTodos` and `saveTodos`.
    - Implement `autoRemove` logic based on list tags.
- **DropboxService.ts**:
    - Add `uploadBinary` and `downloadBinary` for image handling.
    - Add basic retry logic for file writes to mitigate mobile sync issues.
- **UI Components**:
    - `AddTodoModal.vue`: Add "Attach Image" button.
    - `TodoItemDisplay.vue`: Detect `url:` and `img:` tags for rendering.
    - `TodoListView.vue`: Use IDs for keys and add layout padding for better drag-and-drop.

### Architecture Diagram
```mermaid
graph TD
    App[Ionic Vue App] --> TodoService
    TodoService --> DropboxService
    TodoService --> MultiFile[Multiple .txt Files]
    DropboxService --> DropboxAPI[Dropbox Cloud]
    DropboxAPI --> Images[/images/ folder]
    DropboxAPI --> Todos[todo.txt, work.txt, ...]
```


# Testing

### Validation Approach
- **Reliability**: Verify that failing to load from Dropbox (e.g., airplane mode) does not result in an empty file being saved later.
- **Multi-file**: Test creating a new `work.txt` file and moving tasks between `todo.txt` and `work.txt`.
- **Images**: Confirm photos taken on mobile are correctly uploaded to Dropbox and visible on other devices.
- **Auto-remove**: Ensure tasks in lists tagged with `{rm}` are deleted when checked, while others remain.
- **UI**: Verify that changing a category icon in the edit modal is immediately reflected in the list.


# Delivery Steps

###   Step 1: Stage 1: Reliability & Multi-file Foundation
Address critical bugs and prepare the architecture for multiple files.

- Implement an `isLoaded` flag in `TodoService` to prevent `saveTodos` from wiping files if they haven't been successfully loaded.
- Introduce unique ephemeral IDs for `TodoItem` objects upon loading to fix list rendering bugs and ensure reactivity.
- Update `TodoListView.vue` to use these unique IDs as keys in the `v-for` loop.
- Refactor `TodoService` to support a list of files instead of a hardcoded `todo.txt`.
- Add a bottom spacer to `TodoListView.vue` to fix the "drag to bottom" sorting issue.


###   Step 2: Stage 2: URLs & Auto-removal Logic
Enhance task functionality with URLs and automated cleanup.

- Update `TodoService.parseTodoLine` and `reconstructTodoLine` to handle `url:...` tags.
- Modify `TodoItemDisplay.vue` to detect and render clickable links.
- Implement list-level configuration parsing (e.g., `# List Name {rm}`) to support auto-removal of completed items.
- Update `toggleTodo` logic to automatically delete tasks from lists marked with the removal tag.


###   Step 3: Stage 3: Dropbox Image Uploads
Enable image attachments via Dropbox.

- Update `DropboxService` to support binary file uploads for images.
- Add image selection/camera support to `AddTodoModal.vue`.
- Store image references in tasks using an `img:path/to/image.jpg` tag.
- Implement image preview in `TodoItemDisplay.vue` (fetching from Dropbox when needed).
- Fix the bug where category icons don't update during editing by ensuring the underlying object change is correctly detected.


###   Step 4: Stage 4: Multi-file UI & Mac Deploy
Finalize multi-file support and provide deployment guidance.

- Add UI to `SideMenu.vue` and `HomePage.vue` for creating, switching, and deleting `.txt` files (e.g., `work.txt`).
- Implement the "Separate file for Work tasks" feature by allowing users to move tasks between files.
- Create a deployment guide and script for "Cloud Mac deploy".
- Perform final testing on mobile to ensure sync issues are minimized (with added retry logic in `DropboxService`).
