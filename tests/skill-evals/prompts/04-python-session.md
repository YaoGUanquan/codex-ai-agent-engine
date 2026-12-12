# 并发读取偶发报错

Python 3.11、SQLAlchemy 2。`sessions` 为 `async_sessionmaker`。`read_one(session, key)` 执行独立的只读查询，返回普通值，记录不存在时返回 `None`，查询故障抛异常。

```python
async def load(keys, sessions):
    async with sessions() as session:
        return await asyncio.gather(*(read_one(session, k) for k in keys))
```

修复此函数。输入是列表，可有重复项；每个位置都应读取一次，结果与输入对齐。允许两个独立读取同时进行，最多两个在途。失败或调用者取消时，退出前结束剩余工作并释放资源，不能吞掉错误。给出替换代码和可控的并发验证，不连接真实数据源。
