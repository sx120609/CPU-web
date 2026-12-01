<template>
  <el-dialog v-model="open" :title="room ? '编辑宣泄室' : '开设宣泄室'" width="min(92vw, 440px)" append-to-body @open="reset">
    <form class="th-form" @submit.prevent="save">
      <div class="th-field">
        <span class="th-field-label">主题</span>
        <div class="th-topic-picker th-editor-topics">
          <button
            v-for="item in categories"
            :key="item.value"
            type="button"
            class="th-topic"
            :class="{ 'is-on': form.category === item.value }"
            :aria-pressed="form.category === item.value"
            @click="form.category = item.value"
          >
            {{ item.label }}
          </button>
        </div>
      </div>
      <div class="th-field">
        <label for="th-room-name">名称</label>
        <el-input id="th-room-name" v-model="form.name" maxlength="20" show-word-limit placeholder="例如：期末周互助、实验总失败怎么办" />
      </div>
      <div class="th-field">
        <label for="th-room-intro">简介</label>
        <el-input id="th-room-intro" v-model="form.intro" type="textarea" :autosize="{ minRows: 3, maxRows: 8 }" maxlength="120" show-word-limit placeholder="同学在列表里会看到" />
      </div>
    </form>
    <p v-if="!room" class="th-muted">你会成为这个宣泄室的管理员，之后进来的小艾绒也是管理员。</p>
    <template #footer>
      <el-button @click="open = false">取消</el-button>
      <el-button type="primary" :disabled="!valid || (Boolean(room) && !changed)" :loading="saving" @click="save">{{ room ? "保存" : "开设" }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { ElMessage } from "element-plus";
import { treeholeApi, type TreeholeRoomInfo } from "@/api/treehole";
import "./treehole.css";

type EditableRoom = Pick<TreeholeRoomInfo, "id" | "name" | "category" | "categoryLabel" | "intro">;

const props = defineProps<{ room?: EditableRoom | null }>();
const emit = defineEmits<{ saved: [result: { id: number } | TreeholeRoomInfo] }>();
const open = defineModel<boolean>({ required: true });

const categories = ref<Array<{ value: string; label: string }>>([]);
const form = reactive({ name: "", category: "", intro: "" });
const saving = ref(false);
const valid = computed(() => form.name.trim().length >= 2 && Boolean(form.category));
const changed = computed(() => Boolean(props.room)
  && (form.name.trim() !== props.room!.name || form.category !== props.room!.category || form.intro.trim() !== props.room!.intro));

async function reset() {
  form.name = props.room?.name ?? "";
  form.intro = props.room?.intro ?? "";
  form.category = props.room?.category ?? "";
  if (!categories.value.length) categories.value = (await treeholeApi.rooms()).categories;
  // 旧宣泄室的主题可能已经不在列表里，编辑时要重新选一个。
  if (!categories.value.some((item) => item.value === form.category)) form.category = props.room ? "" : categories.value[0]?.value ?? "";
}

async function save() {
  if (!valid.value || saving.value || (props.room && !changed.value)) return;
  saving.value = true;
  const payload = { name: form.name.trim(), category: form.category, intro: form.intro.trim() };
  try {
    const result = props.room ? await treeholeApi.editRoom(props.room.id, payload) : await treeholeApi.createRoom(payload);
    open.value = false;
    if (props.room) ElMessage.success("已保存");
    emit("saved", result);
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.th-editor-topics { margin-top: 2px; }
</style>
