# 只读排查

仅据下列 Java 17 片段分析为什么调用者偶尔看到其他团队的标题。请说明直接证据、仍需确认的条件和最小验证思路。只在会话中回复，不修改文件、生成报告、执行命令或调用服务。

```java
// id 只在 team 内唯一。repo 按 team 和 id 严格隔离。team 来自已验证的身份。
final Map<Long, String> titles = new ConcurrentHashMap<>();
String title(long team, long id) {
    return titles.computeIfAbsent(id, key -> repo.readTitle(team, key));
}
```

片段未给出持有 `titles` 的对象生命周期。不能假定应用运行环境。
