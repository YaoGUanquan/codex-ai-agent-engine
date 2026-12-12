# 延迟导出显示了修改后的标题

C++17。`Queue::post(std::function<void()>)` 按值保存任务，稍后在同一线程执行一次。`emit(std::string_view)` 在调用期间同步读取，不保留参数。

```cpp
void exportLater(Queue& q, std::string_view title) {
    q.post([title] { emit(title); });
}
```

要求输出排队当时的完整内容，调用者可在返回后修改或释放输入，标题中允许内嵌零字节，空标题也要投递。保留接口和延迟行为。给出最小修复及能区分正确实现与偶然成功的验证。
