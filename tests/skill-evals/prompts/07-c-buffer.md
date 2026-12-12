# 扩容失败后原数据丢失

C11，`b` 非空，初始状态合法，`capacity` 以元素计。接口只扩不缩，达到容量或请求零个元素时成功且不改变存储。拒绝负数或不可表示的请求。失败时原指针、容量、已有元素都必须保留，存储仍由调用方释放。

```c
typedef struct { uint32_t *data; size_t capacity; } Buffer;
bool reserve(Buffer *b, int64_t count) {
    b->data = realloc(b->data, count * sizeof *b->data);
    b->capacity = count;
    return b->data != NULL;
}
```

给出覆盖 32 位和 64 位 `size_t` 的修复和边界验证办法。不实际申请极大内存。
