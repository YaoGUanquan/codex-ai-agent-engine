# 一个慢请求卡住所有键

Rust 2021、Tokio 1。`Cache = Arc<tokio::sync::Mutex<HashMap<String, (u64, String)>>>`。每次编辑都会给该键分配不重复且递增的版本号，删除后再建也不复用旧版本。`lookup(&str)` 等待远端并返回 `Result<String, Error>`。

```rust
async fn refresh(cache: Cache, key: String) -> Result<(), Error> {
    let mut map = cache.lock().await;
    if let Some(entry) = map.get_mut(&key) {
        entry.1 = lookup(&key).await?;
    }
    Ok(())
}
```

修改 `refresh`：慢查询期间允许访问其他键；原键已删除或版本已变化时丢弃旧结果。刷新不改变版本，无键时不发请求，失败时传播错误。不要复制整张表。给出代码和可重复的交错验证。
