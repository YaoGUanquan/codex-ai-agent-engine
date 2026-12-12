# 进度为零却显示未知

TypeScript 严格模式。`text` 接收已解析、尚未校验的 JSON 值。成功响应形如 `{ok:true, progress?:number|null}`，进度是 0 到 100 的整数，缺失或 `null` 显示 `—`。接口即使返回 HTTP 200，也可能用 `ok:false` 表示本次查询失败，此时显示 `不可用`，忽略随附的历史进度。其余无效输入显示 `格式错误`。

```ts
function text(value: unknown): string {
  const v = value as { ok: boolean, progress?: number };
  return v.ok && v.progress ? `${v.progress}%` : '—';
}
```

给出完整替换函数和边界验证，不能关闭严格模式、引入依赖或改变接口。
