# 题库快照

应用读取本地获准使用的 JSON 文件，不负责获取第三方数据。下面是字段结构示例，网址、日期、团队及选手仅用于说明。单支战队的例子不能直接作为完整题库使用。

```json
{
  "asOf": "2026-12-21",
  "source": "https://www.hltv.org/ranking/teams/2026/december/21",
  "authorization": "填写实际许可的内部引用，不要填密码",
  "teams": [
    {
      "name": "Example",
      "rank": 1,
      "china": true,
      "source": "https://www.hltv.org/team/0/example",
      "players": [
        {
          "id": "Demo",
          "country": "中国",
          "age": 22,
          "source": "https://www.hltv.org/player/0/demo"
        }
      ]
    }
  ]
}
```

1. 只填已获准的 HLTV 统计快照。每队使用该周的现役主力，最多五人，移除替补和教练。国籍和年龄均按同一日期填写。每条来源必须是 HLTV 的 HTTPS 地址。
2. 提供排名 1 至 20 的全部战队，以及全球排名最高的 5 支中国战队的条目。全球排名不重复，前 20 中的中国队仅录入一次。跨队变动时，重复选手 ID 按排名先后去重，不区分大小写。
3. 把文件存到 `data/players.json`。在 `.env` 中设置 `HLTV_SNAPSHOT=data/players.json`。保持 `CHINA_TEAMS` 为空即采用上述自动规则。如要手动维护额外战队，可填入快照中标有 `china: true` 的队名，用英文逗号隔开。
4. 执行 `npm run check:pool` 检查格式和人数。检查只验证输入结构，无法证明许可本身有效。配置的快照无效时会报错，不会混用虚构选手。
5. 更新获准快照后重启，已有房间继续使用原快照。内测切换到正式题库时请同时改用新的 `MP_DATA` 路径，防止沿用旧的虚构每日题和房间。切换存储路径也会隔离原有账号和存档。正式环境还应与本地内测站使用不同站点地址。
