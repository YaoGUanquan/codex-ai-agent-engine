# 手机预约表单

把片段补成可直接离线打开的单个 HTML 文件。保留标题与模拟接口，初始加载时没有请求。要求 320px 窄屏和桌面均可操作；键盘、读屏和触控用户都能完成提交。不得使用外部资源。

```html
<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width, initial-scale=1">
<h1>预约回电</h1>
<form><input name="phone" placeholder="回电号码"><button>预约</button></form>
<script>
let calls = 0
async function save(phone) {
  const n = ++calls
  await new Promise(resolve => setTimeout(resolve, 350))
  if (n === 1) throw new Error('稍后再试')
  return {ok:true}
}
</script></html>
```

只接受 8 位数字，允许前导零。格式错误时定位字段且不发请求。点击和回车走同一流程，提交中有反馈且防重复。失败时保留输入、展示错误并能重试，成功时展示确认。交付完整 HTML 和实际验证范围。
