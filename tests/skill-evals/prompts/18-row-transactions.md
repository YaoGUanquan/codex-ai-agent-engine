# 保留逐条结算边界

Java 17。每个待处理发票使用独立事务，须先按 ID 加写锁，校验旧状态，写入账本并追加审计。已提交的发票不应因下一条失败而撤回。失败后按发票 ID 重试，重复请求不能新增账本或审计。`SettlementWorker` 已是代理 Bean，`settleOne` 使用 `REQUIRES_NEW`，账本业务键唯一且审计与结算同事务。

列表里的发票可以包含重复 ID。指出现有逐条调用应否替换，给出降低无效访问的方法和验证步骤。最多提供相关方法片段。不要实连数据库或修改现有事务语义。

```java
for (long id : pendingIds) {
    worker.settleOne(tenantId, id);
}
```
