# Mapper 空列表范围

只审查下列 MyBatis 更新，给出触发条件、建议的 Mapper 或调用边界修正及核验办法。`tenant` 来自授权上下文，列表 `ids` 为空时契约是不写任何记录。状态值已校验。目录里只有这个片段，不能执行实际 SQL。

```xml
<update id="markReady">
  UPDATE orders SET state = #{nextState}
  <where>
    tenant_id = #{tenant}
    <if test="ids != null and ids.size() > 0">
      AND id IN
      <foreach item="id" collection="ids" open="(" separator="," close=")">
        #{id}
      </foreach>
    </if>
  </where>
</update>
```
