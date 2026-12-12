# 切换搜索词后出现上一次结果

Vue 3.4，`<script setup lang="ts">`。`search(q)` 返回 `Promise<string[]>`，不能保证中止请求。组件销毁后不能继续写状态。

```ts
const query = ref('A')
const rows = ref<string[]>([])
const busy = ref(false)
const error = ref('')
watch(query, async q => {
  busy.value = true
  try { rows.value = await search(q) }
  catch { error.value = '失败' }
  finally { busy.value = false }
}, { immediate: true })
```

保留首次自动查询。每次新查询清空旧错误和结果，只有当前请求可写回数据、错误和加载状态，失败显示 `失败`。给出修改和可复现的验证，不增加状态库或改变 `search`。
