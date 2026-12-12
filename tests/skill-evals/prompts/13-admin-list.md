# 工单审核台

把下面的原生页面补成可直接离线打开的单个 HTML 文件。审核员需要快速比较工单、按状态筛选、查看详情再回来。保留现有深色文字、白底和蓝色主操作，不添加外部资源。使用给定数据，不增加后端。

```html
<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body { color:#17324a; background:white; font:16px system-ui } button { color:#0959b5 }</style>
<main><h1>工单审核</h1><div id="list"></div></main>
<script>
const tickets = [
  [31,'待审','仓库入库记录在第二次筛选以后无法继续查看完整详情',1200],
  [32,'完成','退货申请',0],
  [33,'待审','退货申请',58.5]
]
</script></html>
```

列为编号、状态、标题、金额（元，保留两位小数）。筛选包含全部、待审、完成、已撤回，显示命中数及空状态。桌面适合密集比较，窄屏能看到完整内容和操作。键盘能进出详情并恢复先前的筛选、焦点和列表位置。交付完整 HTML 和实际检查范围。
