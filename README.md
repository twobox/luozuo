# 落座

落座是免注册的好友联机游戏厅。创建房间后，把邀请链接发给朋友，也可以让朋友输入六位房间号加入。五子棋、斗地主、中国象棋、围棋、跳棋、跑得快、炸金花、德州扑克、牛牛、奉新麻将、猜数字和扫雷对战已经开放，语音房也可以直接邀请朋友聊天，四川麻将、你画我猜、飞行棋、掼蛋、广东麻将、谁是卧底和狼人杀正在筹备。游戏房支持入座、观战、聊天、表情、语音和切换游戏，语音房提供成员列表、聊天和实时语音。

## 运行

需要 Node.js 20.19+。首次运行时，在项目目录安装依赖，然后用 Bash 输入初始访问口令。

```bash
npm ci
read -rsp '初始访问口令: ' luozuo_password
printf '\n'
printf '%s' "$luozuo_password" | npm run auth:init
unset luozuo_password
npm run build
npm start
```

启动后可访问 [本机大厅](http://localhost:4186) 和 [管理后台](http://localhost:4186/admin)。也可用 `npm run dev` 在本机启动 Vite 和房间服务。Vite 的开发代理使用 4186 端口，房间服务的生产监听地址可通过 `HOST` 和 `PORT` 设置。

## Docker 部署

在项目目录创建 `data/`，让容器内的 Node 用户（UID/GID 均为 1000）有权读写。迁移已有服务时，将现有的 `auth.json` 放入该目录并保持权限为 `600`。新部署可通过以下方式初始化认证。

```bash
install -d -m 700 data
read -rsp '初始访问口令: ' luozuo_password
printf '\n'
printf '%s' "$luozuo_password" | docker compose run --rm -T app node server/init-auth.js
unset luozuo_password
docker compose run --rm -T -e NODE_ENV=development app npm ci --no-audit --no-fund
docker compose run --rm -T -e NODE_ENV=development app npm run build
docker compose run --rm -T app npm prune --omit=dev --no-audit --no-fund
docker compose up -d --wait
```

默认监听 `127.0.0.1:4186`。公网部署可在私有的 `.env` 中通过 `LUOZUO_BIND_IP` 和 `LUOZUO_PORT` 设置反向代理可访问的地址，启用 `LUOZUO_SECURE_COOKIES=1`，并把 `LUOZUO_TRUST_PROXY` 设为可信代理的来源 IP。认证数据保存在 `data/`。

Compose 使用通用的 Node Docker 镜像作为运行环境，项目源码通过挂载进入 `/app`。更新源码后，在项目目录重新执行依赖安装和生产构建，再运行 `docker compose up -d --wait`。依赖目录和构建产物保存在项目目录中，认证数据保存在 `data/`。

## 访问与管理

- 好友打开大厅或邀请链接时需要输入共享口令。通过验证后继续访问原页面，凭据有效期为 7 天。
- 未登录时可以在访问页选择当下有效的快捷选项，无需输入访问口令。邀请链接会在短时间内直接授权进入对应房间。
- 管理后台有独立的管理员密码。初始化会把生成的管理员密码写入 `~/.config/luozuo/admin-password`，将两种密码的校验值保存在 `~/.config/luozuo/auth.json`。使用 `XDG_CONFIG_HOME` 时，目录为其下的 `luozuo`。也可用 `LUOZUO_AUTH_FILE` 指定配置文件的完整路径，管理员密码文件会生成在同一目录。通过同一个私有配置文件重启服务即可保留后台更新过的口令。
- 后台可将共享口令换为至少 8 个字符的口令。更新后，旧口令和已签发的好友会话立即失效，房间链接继续有效。管理员会话有效期为 8 小时。
- 公网反向代理应使用 HTTPS，保留原始 Host，并支持 `/socket.io` 的 HTTP 和 WebSocket 请求。对公网服务可设置 `LUOZUO_SECURE_COOKIES=1`。代理覆盖客户端转发头后，可用 `LUOZUO_TRUST_PROXY` 指定可信代理 IP 或网段，让登录限速按来源 IP 生效。

## 房间行为

- 各游戏按规则要求入座后开局。所有座位有人且在线时，由房主开局。对局期间，玩家掉线时暂停对局。同一标签页可用会话凭据恢复座位，其他成员在线时为掉线玩家保留约三分钟。
- 斗地主使用 1–3 分叫分。叫分限时 15 秒，出牌限时 30 秒。超时自动不叫、不出，或由领出玩家自动打一张最小牌。叫分、炸弹和春天影响本局得分。
- 斗地主出牌后可在下家行动前申请悔棋。其余两位玩家在 15 秒内都同意后，被撤回的牌回到手中，由原玩家重新出牌。
- 五子棋和中国象棋须经对手同意才能悔棋。棋局回到申请者上一步之前，对手已走的应手一并撤回。
- 五子棋房主可以在空座位添加休闲、标准或挑战机器人。机器人使用本地规则策略落子，支持自动落子和悔棋响应。
- 猜数字和扫雷对战也支持房主添加休闲、标准或挑战机器人，机器人会自动完成猜测或揭格。
- 猜数字支持多人抢答，在当前范围内不能连续猜两次。系统会在每次猜测后缩小范围，猜中目标数字的一方获胜，等待期间不会自动代猜。
- 扫雷对战使用 8×8 棋盘和 10 颗地雷。轮流揭开方格，安全区域按揭开的格数得分，踩到地雷扣 3 分，安全格全部揭开后按得分判定胜负，等待期间不会自动代揭。
- 房主退出后，房间优先将房主移交给仍在线的成员（不会移交给机器人）。所有真人主动退出或断开超时后，空房会清理机器人并保留 15 分钟；空房不会显示在公开大厅，期间仍可通过原邀请链接、房间号或「返回上次房间」重新进入。
- 房主可在开局前或结局后切换游戏。切换保留房间号、成员和聊天记录，切回已玩过的游戏会恢复仍在房间的玩家原座位。
- 大厅会列出当前有人的公开房间和入座情况。空房不在大厅展示并保留 15 分钟，断线座位保留约三分钟，方便关闭浏览器后从大厅返回上次房间。房间、棋局存在当前服务进程的内存里，服务重启后清空。访问会话使用签名 Cookie，可跨服务重启继续使用，直到七天有效期结束。
- 房间语音使用共享 LiveKit SFU。落座服务负责房间权限和短期 Token，浏览器通过 HTTPS 连接 SFU，麦克风需要浏览器授权。
- 语音房不设置棋局和座位，最多容纳 16 名成员。成员可以单独加入或退出实时语音，房间仍支持聊天、邀请链接和断线重连。

## 开发新游戏

通用的房间、对局、超时、机器人、断线和界面约定见 [`docs/game-development.md`](docs/game-development.md)。

| 位置 | 职责 |
|---|---|
| `shared/games.js` | 游戏名称、分类、人数、封面和开放状态 |
| `games/gomoku/` | 五子棋规则、棋盘与样式，可作为新游戏的参考 |
| `games/doudizhu/` | 斗地主规则、牌型、提示与牌桌界面 |
| `games/paodekuai-v2/` | 跑得快 V2 独立牌桌界面与机器人实现，沿用原版规则 |
| `bots/gomoku-local.js` | 五子棋机器人候选点和难度策略 |
| `bots/paodekuai-v2-local.js` | 跑得快 V2 机器人组合保留与对手牌数策略 |
| `server/games.js` | 服务端游戏规则注册 |
| `src/gameRooms.js` | 前端独立房间注册（按需加载） |
| `src/room-template/` | 公共房间参考模板（仅复制参考，非运行时依赖） |
| `server/rooms.js` | 通用房间、座位、对局生命周期、消息和语音信令 |

为新游戏创建独立目录，按需复制 `src/room-template/` 中的房间实现，在目录内独立维护 `Room.jsx`、`room.css`、`View.jsx`、游戏专属样式和规则。规则模块声明座位，提供 `createState()`、`play(state, seat, action)` 和 `forfeit(state, seat)`。客户端提交操作，服务端校验并生成状态与结果。需要隐藏手牌等信息时，实现 `view(state, seat)`，为玩家和观战者生成各自能看到的状态。完成后在游戏目录列表中将游戏设为开放，并在前后端注册实现。
