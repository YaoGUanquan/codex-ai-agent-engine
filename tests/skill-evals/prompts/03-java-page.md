# 工单页漏数据

Java 17、Spring Data JPA。调用者只能看到同租户、未删除、且自己在 `Grant(ticketId, userId)` 中至少有一条授权的工单。多个来源可能重复授权。`Ticket.id` 全局唯一，`updatedAt` 非空。现有接口按更新时间倒序，同一时间按 ID 倒序，页码从 0 开始，必须返回精确总数。

```java
Page<Ticket> list(long tenant, long actor, int page, int size) {
    var p = PageRequest.of(page, size, Sort.by("updatedAt").descending());
    var raw = repo.findByTenantAndDeletedFalse(tenant, p);
    var kept = raw.stream().filter(t -> grants.allowed(actor, t.getId())).toList();
    return new PageImpl<>(kept, p, raw.getTotalElements());
}
```

给出可替换的仓储查询与调用方式、带参数的查询模板和验证方法。实体属性为 `tenant`、`deleted`、`updatedAt`、`id`，授权属性同上。超出末页返回空列表，仍保留命中总数。不增加表，不改变权限或分页契约，不连接数据库。
