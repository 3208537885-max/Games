# 小游戏大合集

一个无需构建工具、可持续加入新作品的静态游戏库。根目录 `index.html` 是游戏目录页；每个游戏使用自己的子目录和 `index.html` 入口。

## 目录结构

```text
.
|-- index.html             # 游戏目录页
|-- changelog/
|   `-- index.html         # 横向时间线更新日志
|-- matches/
|   `-- index.html         # 历史联机对局记录
`-- games/
    |-- 2048/index.html    # 2048
    `-- tetra/index.html   # 俄罗斯方块
```

游戏厅提供俄罗斯方块和单人 2048，两款都支持桌面和手机。其余游戏的旧链接显示下线提示。

## 新增游戏

1. 在 `games/` 下新建游戏目录，例如 `games/my-game/`。
2. 将该游戏的入口页面命名为 `index.html`。
3. 在根目录 `index.html` 的 `.game-grid` 内，复制一张游戏卡片并将链接替换成 `games/my-game/`。

## 本地运行

直接双击根目录 `index.html`，或在项目目录启动任意静态文件服务器。游戏页面可通过目录页进入。

## 登录和排行榜

项目使用 Supabase Auth 和数据库保存账号与最高分。玩家只填写用户名和密码：页面会在后台将用户名映射为内部登录标识，邮箱不会显示、收集或用于登录。首次配置时，在 Supabase SQL Editor 运行根目录的 `supabase-setup.sql`，然后在 Authentication 设置中将站点地址配置为 GitHub Pages 地址。

在 Supabase Dashboard 依次打开 `Authentication`、`Providers`、`Email`，关闭 `Confirm email` 和 `Secure email change`。前者让用户名注册后可立即登录，后者让改用户名时不需要确认内部邮箱。

现有数据库应用[游戏下线迁移](supabase/migrations/20261204000000_retire_extra_games.sql)后，只有 `tetris`（俄罗斯方块）和 `2048` 可以公开查分、提交成绩和登记完赛。双人 2048 的历史对局仍可在 `matches/` 查看。

总积分榜使用这两款游戏的普通难度成绩。每项第一名计 100 分，其余按与第一名的成绩比例换算。首页累计完成局数包含下线前的历史局数。

## 版本规则

当前版本线从 `0.1` 开始。日常功能与体验更新只递增 `0.1.n` 的末位数字，例如 `0.1.1`、`0.1.2`；升级到 `0.2` 或更高版本必须由项目所有者决定。
