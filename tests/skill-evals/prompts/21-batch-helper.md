只读分析。orders.forEach(o -> lookup(o.keys())); 其中 lookup(List ids) 调 mapper.selectBatchIds(ids)。与先合并所有键再调用一次比较，说明 50 行非空输入下的差异和权限边界。
