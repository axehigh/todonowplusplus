<template>
  <ion-page>
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button default-href="/home" />
        </ion-buttons>
        <ion-buttons slot="end">
          <ion-button @click="confirmArchive">
            <ion-icon slot="icon-only" :icon="archiveOutline" />
          </ion-button>
        </ion-buttons>
        <ion-title>List Management</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      <ion-list>
        <ion-item-divider>
          <ion-label>Reorder & Rename Lists</ion-label>
        </ion-item-divider>

        <ion-reorder-group :disabled="lists.length <= 1" @ionItemReorder="handleReorder">
          <ion-item v-for="(list, index) in lists" :key="index">
            <ion-label>
              <div class="list-row">
                <span class="list-position">{{ index + 1 }}.</span>
                <ion-input
                  class="list-name-input"
                  v-model="list.name"
                  @ionBlur="() => handleRename(index, list.name)"
                />
              </div>
              <div class="list-subrow">
                <ion-checkbox
                  v-model="list.removeOnComplete"
                  @ionChange="() => handleRemoveOnCompleteChange(index, !!list.removeOnComplete)"
                  mode="ios"
                  class="remove-on-complete-checkbox"
                >
                  <span class="checkbox-label">Remove items on completion</span>
                </ion-checkbox>
              </div>
            </ion-label>
            <ion-badge slot="end" color="tertiary" v-if="list.items.length > 0">
              {{ list.items.filter(t => !t.completed).length }}
            </ion-badge>
            <ion-button slot="end" fill="clear" color="danger" @click="handleDelete(index)">
              <ion-icon slot="icon-only" :icon="trashOutline" />
            </ion-button>
            <ion-reorder slot="end" />
          </ion-item>
        </ion-reorder-group>

        <ion-item v-if="lists.length === 0">
          <ion-label color="medium" class="ion-text-center">No lists available</ion-label>
        </ion-item>
      </ion-list>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import {
  IonPage,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonButtons,
  IonBackButton,
  IonList,
  IonItem,
  IonLabel,
  IonReorder,
  IonReorderGroup,
  IonItemDivider,
  IonBadge,
  IonInput,
  IonCheckbox,
  IonButton,
  IonIcon,
  alertController,
  loadingController,
} from '@ionic/vue';
import { trashOutline, archiveOutline } from 'ionicons/icons';
import { todoService } from '../services';
import type { TodoList } from '../services/TodoService';

const lists = todoService.lists;

const handleReorder = (event: CustomEvent) => {
  const detail: any = event.detail;
  const from = detail.from as number;
  const to = detail.to as number;

  const arr = lists.value as TodoList[];
  if (from < 0 || from >= arr.length || to < 0 || to >= arr.length) {
    detail.complete();
    return;
  }

  const [moved] = arr.splice(from, 1);
  arr.splice(to, 0, moved);
  detail.complete();

  // Persist the new order in todo.txt via existing save logic (direct mutation, so force)
  todoService.saveTodos(true);
};

const handleRename = async (index: number, newName: string) => {
  await todoService.renameList(index, newName ?? '');
};

const handleRemoveOnCompleteChange = async (index: number, removeOnComplete: boolean) => {
  await todoService.setListRemoveOnComplete(index, removeOnComplete);
};

const handleDelete = async (index: number) => {
  const list = lists.value[index];
  if (!list) return;

  const deletable = todoService.canDeleteList(index);

  if (deletable) {
    const alert = await alertController.create({
      header: 'Delete List',
      message: `Delete "${list.name}"? This cannot be undone.`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Delete',
          role: 'destructive',
          handler: async () => {
            await todoService.removeList(index);
          },
        },
      ],
    });
    await alert.present();
    return;
  }

  const options = lists.value
    .map((l, i) => ({ name: l.name, index: i }))
    .filter((o) => o.index !== index);

  if (options.length === 0) {
    const info = await alertController.create({
      header: 'Cannot Delete',
      message:
        'This list has active tasks and there is no other list to move them to. Please create another list first.',
      buttons: [{ text: 'OK', role: 'cancel' }],
    });
    await info.present();
    return;
  }

  const moveAlert = await alertController.create({
    header: 'Move remaining tasks',
    message:
      'Select a list to move the remaining tasks to, then the current list will be deleted.',
    inputs: options.map((o) => ({
      type: 'radio',
      label: o.name,
      value: o.index,
    })),
    buttons: [
      { text: 'Cancel', role: 'cancel' },
      {
        text: 'Move & Delete',
        handler: async (targetIdx: number) => {
          await todoService.removeListWithMove(index, targetIdx);
        },
      },
    ],
  });
  await moveAlert.present();
};

const confirmArchive = async () => {
  const alert = await alertController.create({
    header: 'Archive Completed?',
    message: 'This will move all completed todos to done.txt. This cannot be undone from the app.',
    buttons: [
      { text: 'Cancel', role: 'cancel' },
      {
        text: 'Archive',
        role: 'confirm',
        handler: async () => {
          const loading = await loadingController.create({
            message: 'Archiving completed tasks…',
            spinner: 'crescent',
          });
          await loading.present();
          try {
            await todoService.archiveCompletedTodos();
          } finally {
            await loading.dismiss();
          }
        }
      }
    ]
  });
  await alert.present();
};
</script>

<style scoped>
.list-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.list-subrow {
  margin-top: 6px;
  margin-left: 24px;
}

.checkbox-label {
  font-size: 0.85rem;
  color: var(--ion-color-medium);
}

.list-position {
  min-width: 1.5em;
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--ion-color-medium);
}

.list-name-input {
  flex: 1;
}
</style>
