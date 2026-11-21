<template>
  <ion-header>
    <ion-toolbar>
      <ion-title>{{ isEdit ? 'Edit Todo' : 'New Todo' }}</ion-title>
      <ion-buttons slot="end">
        <ion-button @click="cancel">Cancel</ion-button>
      </ion-buttons>
    </ion-toolbar>
  </ion-header>

  <ion-content class="ion-padding">
    <ion-item>
      <ion-label position="stacked">Task</ion-label>
      <ion-input v-model="text" placeholder="What needs to be done?"></ion-input>
    </ion-item>

    <ion-item>
      <ion-label position="stacked">Link</ion-label>
      <ion-input
        type="url"
        inputmode="url"
        v-model="url"
        placeholder="https://example.com/article"
      ></ion-input>
      <ion-button slot="end" fill="clear" @click="pasteUrl">Paste</ion-button>
    </ion-item>
    <ion-text color="danger" class="field-hint" v-if="urlError">{{ urlError }}</ion-text>
    <ion-text color="medium" class="field-hint" v-else-if="clipboardMessage">{{ clipboardMessage }}</ion-text>

    <!-- List selector (only in edit mode and when there are multiple lists) -->
    <ion-item v-if="isEdit && listNames.length > 1">
      <ion-label>List</ion-label>
      <ion-select v-model.number="selectedListIndex" interface="popover">
        <ion-select-option v-for="list in sortedLists" :key="list.originalIndex" :value="list.originalIndex">
          {{ list.name }}
        </ion-select-option>
      </ion-select>
    </ion-item>

    <ion-item>
      <ion-label>Priority</ion-label>
      <ion-select v-model="priority" interface="popover">
        <ion-select-option value="">None</ion-select-option>
        <ion-select-option value="A">High (A)</ion-select-option>
        <ion-select-option value="B">Medium (B)</ion-select-option>
        <ion-select-option value="C">Low (C)</ion-select-option>
        <ion-select-option value="D">Optional (D)</ion-select-option>
      </ion-select>
    </ion-item>

    <ion-item>
      <ion-label>Category</ion-label>
      <ion-select v-model="category" interface="popover">
        <ion-select-option value="">None</ion-select-option>
        <ion-select-option v-for="cat in sortedCategories" :key="cat" :value="cat">
          {{ cat }}
        </ion-select-option>
      </ion-select>
    </ion-item>

    <!-- Due Date: only for Reminders category -->
    <ion-item
      id="open-date-modal"
      v-if="category === 'Reminders'"
    >
      <ion-label>Due Date</ion-label>
      <ion-text slot="end">{{ dueDate || 'None' }}</ion-text>
      <ion-icon :icon="calendarOutline" slot="end"></ion-icon>
    </ion-item>

    <ion-modal
      v-if="category === 'Reminders'"
      trigger="open-date-modal"
      :keep-contents-mounted="true"
    >
      <ion-content>
        <ion-datetime
          presentation="date"
          v-model="dueDate"
          :show-default-buttons="true"
          @ionChange="onDateChange"
        ></ion-datetime>
      </ion-content>
    </ion-modal>

    <!-- Time Spent (only shown when editing Deep tasks) -->
    <ion-item v-if="isEdit && category === 'Deep'">
      <ion-label position="stacked">Time Spent (minutes)</ion-label>
      <ion-input
        type="number"
        inputmode="numeric"
        v-model.number="timeSpentLocal"
        min="0"
        placeholder="e.g. 30"
      ></ion-input>
    </ion-item>

    <ion-item>
      <ion-label position="stacked">Note</ion-label>
      <ion-textarea
        v-model="note"
        placeholder="Add more details..."
        :auto-grow="true"
        :rows="3"
      ></ion-textarea>
    </ion-item>

    <div class="ion-padding-top">
      <ion-button expand="block" @click="save" :disabled="(!text && !url) || !!urlError">{{ isEdit ? 'Save' : 'Add Task' }}</ion-button>
    </div>
  </ion-content>
</template>

<script setup lang="ts">
import { IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonContent, IonItem, IonLabel, IonInput, IonTextarea, IonSelect, IonSelectOption, IonModal, IonDatetime, IonText, IonIcon, modalController } from '@ionic/vue';
import { calendarOutline } from 'ionicons/icons';
import { ref, computed, watch } from 'vue';

type Mode = 'add' | 'edit';

const props = defineProps<{
  mode?: Mode;
  initialText?: string;
  initialPriority?: string;
  initialCategory?: string;
  initialDueDate?: string; // YYYY-MM-DD
  initialTimeSpent?: number; // minutes
  initialNote?: string;
  initialUrl?: string;
  listNames?: string[];
  initialListIndex?: number;
}>();

const isEdit = computed(() => (props.mode || 'add') === 'edit');

const text = ref(props.initialText || '');
const priority = ref(props.initialPriority || '');
const category = ref(props.initialCategory || '');
const dueDate = ref(props.initialDueDate || '');
const timeSpentLocal = ref<number | undefined>(props.initialTimeSpent);
const note = ref(props.initialNote || '');
const url = ref(props.initialUrl || '');
const clipboardMessage = ref('');
const listNames = computed(() => props.listNames ?? []);

const urlError = computed(() => {
  const value = url.value.trim();
  if (!value) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'Use a http:// or https:// link.';
    }
    return '';
  } catch {
    return 'Enter a valid link.';
  }
});

const pasteUrl = async () => {
  clipboardMessage.value = '';
  try {
    if (!navigator.clipboard?.readText) throw new Error('Clipboard API unavailable');
    const pasted = (await navigator.clipboard.readText()).trim();
    if (!pasted) return;
    url.value = pasted;
    if (!text.value.trim()) text.value = pasted;
  } catch {
    clipboardMessage.value = 'Clipboard access unavailable — long-press the Link field to paste.';
  }
};
const selectedListIndex = ref<number>(typeof props.initialListIndex === 'number' ? props.initialListIndex : 0);

const sortedCategories = computed(() => {
  const cats = ['Quick', 'Deep', 'Reminders'];
  return cats.sort((a, b) => a.localeCompare(b));
});

const sortedLists = computed(() => {
  return listNames.value
    .map((name, index) => ({ name, originalIndex: index }))
    .sort((a, b) => a.name.localeCompare(b.name));
});

const cancel = () => {
  modalController.dismiss(null, 'cancel');
};

watch(category, (newVal, oldVal) => {
  if (oldVal === 'Reminders' && newVal !== 'Reminders') {
    dueDate.value = '';
  }
});

const save = () => {
  if (!isEdit.value) {
    // Construct the todo string for adding
    let todoString = '';

    if (priority.value) {
      todoString += `(${priority.value}) `;
    }

    todoString += text.value;

    // Only attach due:... for Reminders tasks
    if (category.value === 'Reminders' && dueDate.value) {
      const datePart = dueDate.value.split('T')[0];
      todoString += ` due:${datePart}`;
    }

    if (category.value) {
      todoString += ` cat:${category.value}`;
    }

    if (url.value.trim()) {
      todoString += ` url:${url.value.trim()}`;
    }

    if (note.value) {
      todoString += ` note:${note.value.replace(/\n/g, '\\n')}`;
    }

    modalController.dismiss(todoString, 'confirm');
  } else {
    // Return structured updates for editing
    const updates: any = {
      text: text.value,
      priority: priority.value || '',
      category: category.value || '',
      note: note.value || '',
      url: url.value.trim(),
    };

    // Only persist dueDate for Reminders; otherwise clear it
    if (category.value === 'Reminders' && dueDate.value) {
      const datePart = dueDate.value.includes('T') ? dueDate.value.split('T')[0] : dueDate.value;
      updates.dueDate = datePart;
    } else {
      updates.dueDate = '';
    }

    // Only allow editing timeSpent for Deep tasks; otherwise leave unchanged
    if (category.value === 'Deep' && typeof timeSpentLocal.value === 'number' && timeSpentLocal.value >= 0) {
      updates.timeSpent = timeSpentLocal.value;
    }

    // Always include destination list index so caller can decide whether to move
    updates.moveToListIndex = selectedListIndex.value;

    modalController.dismiss(updates, 'confirm');
  }
};

const onDateChange = () => {
    // Optional: handle date change if needed, but v-model handles it
};
</script>

<style scoped>
.field-hint {
  display: block;
  padding: 0 16px 4px;
  font-size: 0.75rem;
}
</style>
