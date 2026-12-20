# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概览

快接龙（QUICK-JIELONG）是一个微信小程序 + 自建 Node.js 后端的接龙信息收集工具。pnpm workspace 单仓：

- `packages/server` — Fastify + Objection.js/Knex + SQLite（可切换 MySQL），CommonJS，可用 rsbuild 打包为单个 `server.js`
- `packages/weapp` — 微信原生小程序（非 uni-app/Taro），使用 TDesign 组件库，入口 `app.js`
- `docs/` — 功能日志、上线成本等文档；`docs/功能日志.md` 按版本记录功能增减

## 常用命令

```shell
# 根目录安装依赖
pnpm i

# 后端开发（默认 sqlite3，端口 10002）
pnpm serve            # = pnpm -F server dev = node src/server.js
pnpm serve:init       # 初始化数据表（等价于 node src/server.js --init）
pnpm serve:sql        # 启动并打印 SQL
pnpm serve:query <id> # 查询指定接龙详情
pnpm serve:key        # 随机生成 SM4 密钥

# 生产打包（输出 packages/server/dist/server.js）
pnpm serve:build
```

- 生成配置文件模板：`node src/server.js --config`（在 `packages/server` 下），生成 `config.json` 并自动填充 sm4Key/jwtKey。`config.json` 被 gitignore，运行时与默认 `config.js` 深度合并。
- 测试是可直接执行的 plain Node 脚本，没有测试框架。在 `packages/server` 下运行，例如 `node test/join.test.js`、`node test/wxSession.test.js`。测试会直连真实数据库/微信 API，脚本结束自行 `process.exit()`。
- 小程序端：进入 `packages/weapp` 执行 `pnpm i`，然后在微信开发者工具执行「工具 → 构建 npm」。**不要勾选「使用 SWC 编译脚本文件」**，否则 TDesign 时间选择器无法显示。
- `better-sqlite3` 是原生模块。`pnpm i` 在**全新安装**（node_modules 不存在）时会自动编译/下载预编译包；但若 node_modules 已存在而 binding 丢失，`pnpm i` 会因"已是最新"而**跳过重建**。此时用 `pnpm rebuild:native` 重建——**根目录的 `pnpm rebuild better-sqlite3` 会静默无效**（它不是根依赖）。
- 已清理的死代码：`common/tool.js`（`uuid/emptyDir/runOSCmd/osAndAppStats`）、`common/secret.js`（`sm4Encrypt/sm4Decrypt/sm3/stringToBase64/base64ToString`）均无调用方。`createSm4Key` 因 `--config/--key` 仍在使用而保留。
- `buildQuery` 的**多字段 LIKE 分支**回调参数必须写 `b.orWhere(...)`，误写成外层 `q.orWhere(...)` 会把 OR 条件作用到错误的 builder 上（已修）。
- 部署：`pnpm serve:build` 后，在产物目录执行 `node server.js --init` 建表，再由 pm2 启动；生产必须设置 `NODE_ENV=production`，SQLite 原生模块从 `lib/better_sqlite3.node` 加载。

## 后端架构

### 请求生命周期

- `src/server.js` 解析命令行参数（`--init/--query/--sql/--key/--config`）并设置全局 `isPro/isDebug/showSQL`，然后 `setupDB` → `setupApp` → 注册路由 → `listen`。
- `src/common/fastify.js` 是横切逻辑所在：
  - 全局错误处理：路由中直接 `throw "错误文本"`，由 `setErrorHandler` 转成 **HTTP 200 + `{success:false,message}`**；JWT 过期返回 403，未匹配路由返回 404。
  - `preHandler`：除 `/common/**` 外，若请求头带 token（头名由 `config.secret.header` 配置，默认 `token`），校验 JWT 并挂载 `req.user`；`/system/**` 额外校验 ADMIN 角色或 `config.secret.adminIds`。**没有 token 时不会报错，鉴权由各 handler 自己 assert**。
  - `onSend`：`/common/**` 加缓存头；handler 返回 `undefined` 时自动补 `success({})`。
- 统一响应格式为 `{data, message, success}`，由 `src/common/index.js` 的 `success/error/assert` 提供。

### 路由

全部为 POST（`/common/status` 例外），定义在两处：

- `src/routes/index.js`：`/common/login`（微信 code 换 openid 并签发 JWT）、接龙 CRUD（`/create /list /overview /detail-:id /copy /del /modify`）、参与（`/join /cancel`）、权限申请（`/apply-auth`）。
- `src/routes/adminCtrl.js`：`/system/**` 管理端接口（仪表盘、申请审核、用户角色、全量接龙管理）。

`/list` 的 `mode` 语义容易看反：`mode==1` 是「我参与的」，其余是「我发起的」；而小程序 `view/list.js` 里客户端的 `mine` 布尔值映射为 `mode: mine?0:1`，即 `mine=true`（我发起的）传的是 `mode=0`。

### 分层与数据模型

- `db/*.js` 是基于 Objection 的模型（`User/Jielong/Entry/Apply/System.OpLog`），表名由静态 `tableName` 指定；`db/abstract.js` 的 `BaseModel` 提供 `count/updateById/buildQuery/pageSelect`。`buildQuery` 用字段名前缀表达条件：`LIKE_/EQ_/IN_/LT_/LTE_/GT_/GTE_/NE_/SORT_`，字段名中的 `@` 代表 `_`。
- 表结构在 `src/db/schema/index.js` 集中定义，**新增字段需要同时改 schema、模型类和 `--init`**。建表逻辑只处理不存在的表，**不会修改已存在的表**；`schema/index.js` 里另有 `columns` 映射用于补字段迁移，`--init` 时会执行 `alterTable` 补齐缺失列（幂等）。
- `src/service/` 承载业务：`JielongService`（创建/参与/取消/复制/列表）、`UserService`、`SystemService`（操作日志、仪表盘）、`CacheService`、`WeixinService`（`jscode2session`）。
- 接龙两种模式：`Jielong.NORMAL=0` 按顺序报名（每人一条 Entry，受 `quantity` 上限约束，不可重复参与）；`Jielong.FREEDOM=1` 预置条目自由选座（参与时更新 `uid` 为空的 Entry）。
- 同系列频次限制：复制接龙时继承 `origin`；若发布者的 uid 配置在 `config.periodLimits`（uid → 天数）中，则在该天数内参与任一 `origin` 相同的接龙会被拒绝。
- 过期时间：`expire` 为空时按 `addOn + config.expireDay(默认5)天` 计算。`expire` 由发布者在创建页指定具体时间戳，存在时优先。

### 角色与权限模型

角色定义在 `src/fields.js` 的 `Roles`：`ADMIN`（管理员）/ `DATA`（数据员），存于 `User.role`。

- `hasRole(...roles)` 是 `User` 模型上的方法。
- `ADMIN` 才能访问 `/system/**` 管理接口；`config.secret.adminIds` 里的 openid 可**无角色**直接进管理端（用于首位管理员自助开通）。
- `DATA` 或 `ADMIN` 才能**发起接龙**（`/create` 里 assert）。
- 普通用户走 `/apply-auth` 提交申请（管理员在 dashboard 审核）→ `/system/apply-done` 通过后把该用户 `role` 设为 `DATA`。同一用户存在 `PENDING` 申请时不允许重复申请。

### 缓存

- `src/common/cache.js` 封装 node-cache（进程内）。`CacheService` 提供 `withCache/loadUser/loadJielong`，用户和接龙均缓存 2 小时。
- **任何修改 Jielong 的写操作都必须调用 `clearJielong(id)`**（现有代码在 modify/del/copy 中已这样做），否则详情接口会读到旧数据。
- **修改用户信息（尤其是 role）后必须调用 `clearUser(id)`**，否则旧的权限会一直生效到缓存过期（最长 2 小时）。`UserService.updateUser` 内部已统一处理；`/system/apply-done` 必须走 `updateUser` 而不是直接 `User.query().update()`。

### 配置要点（`src/config.js`）

- 默认 appId 与 `project.config.json` 一致；`appSecret` 需在 `config.json` 中配置，否则登录失败。
- 生产模式会 `watch` `config.json` 并热重载；开发模式不监听。
- `secret.sm4Key/jwtKey/jwtExpire/adminIds`、`db.*`（`type: sqlite3|mysql`）、`periodLimits`、`sys.log/logMax`、`cors` 是主要可调项。
- **默认密钥是公开的**（随仓库分发）。`secret.autoInit=true` 时，服务启动会检测到仍在使用默认值就自动重新生成并**写回 `config.json` 持久化**（持久化是必需的，否则重启后密钥变化会导致已签发的 TOKEN 全部失效）。生产环境仍建议执行 `node server.js --config` 显式生成配置文件。
- `cors` 为真时注册 `@fastify/cors`（开发环境默认开启，生产默认关闭）。

### 字段与数据约定（易踩坑）

- **`sm-crypto` 声明在根 `package.json`，不在 `packages/server`**——服务端 `common/secret.js` 依赖它，靠 `.npmrc` 的 `shamefully-hoist=true` 提升到根才能 require。单独安装 server 子包会缺依赖。
- **`Jielong.day` 存的是 `YYYY-MM-DD` 字符串**（发起人选的接龙日期），schema 已声明为 `string`。`Entry.day` 则是参与时间戳（毫秒），声明为 `bigint`。两者类型不同，不要混用。
- **`Entry.day` 才是参与时间戳**（毫秒）。`loadJoined` 会把查到的 `Entry.day` **覆写回 `Jielong.addOn`**，所以首页/「我参与的」列表是按**参与时间**排序而非创建时间。
- `config.secret.autoInit` 目前无任何引用，是遗留配置项。

## 小程序端架构

- 原生小程序 + TDesign（`tdesign-miniprogram`），全局引入 `t-navbar/t-button`，页面按需 `import` ActionSheet 等组件。支持 darkmode，自定义导航栏。
- `utils/http.js` 是唯一网络层：`RESULT(path, data, onOk, onFail)` 统一 POST、统一错误弹窗（`onFail` 返回 `true` 可抑制默认提示）。baseURL 按 `envVersion == "develop"` 在 `localhost:10002` 与线上域名间切换。
- 登录由 `app.js onLaunch` 完成：本地 token 未过期则复用，否则 `wx.login` → `/common/login` → 存 token 并写入全局 `uid`。
- **登录是异步的**：页面需要当前用户信息时，必须先 `await getApp().globalData.loginReady`，否则读到的 `uid` 是 `undefined`。`globalData.uid` 只在登录完成后才有值。
- **`uid` 不能在模块作用域捕获**（如 `const uid = getApp().globalData.uid`）——模块求值早于登录完成，会永久拿到 `undefined`。应在 `onLoad` 里读并放进 `data`。
- 判断"是否已参与"时必须排除未占用条目：`items.some(v=>!!v.uid && v.uid==uid)`。直接写 `v.uid==uid` 会因 `null == undefined` 为真而误判。
- 权限在客户端只做导航控制：角色存 storage，`utils/tool.js checkRoleOfData()` 判断是否能进入创建/管理页面；真正的鉴权在后端。
- 页面：首页（我最近参与的接龙列表 + 管理员菜单/申请入口）、create/success（发起）、view/list（我发起的）、view/detail（参与/取消/复制/修改）、admin/dashboard（仪表盘、审核申请、撤销角色）、other/about。
- 条目前缀支持递增语法 `第1(+1)排`、`10:00(+30m)`、`2025-01-01(+1d)`，实现在 `utils/tool.js buildEntryPrefixs`。

### 定时任务

- `SystemService.setupScheduledJobs()` 在启动时注册，每日 03:00 执行 `cleanOpLog()`，按 `config.sys.logMax`（默认 360 天）清理 `sys_log`。仅当 `sys.log` 开启且 `logMax>0` 时注册。
- 返回值为 `node-schedule` 的删除数量（`OpLog.query().delete()` 返回受影响行数，不是 count 查询的结果）。

## 注意事项

- 依赖版本：`nanoid` 固定 v3（CommonJS 需要），`.ncurc` 已拒绝其升级；npm registry 走 npmmirror。
- `@fastify/cors` 已加入 `packages/server` 依赖（用于 `config.cors`）。
- **仓库不提交 `pnpm-lock.yaml`**（已在 `.gitignore`），依赖版本不锁定——安装结果可能随时间漂移，涉及 `better-sqlite3` 原生模块时尤其注意。
- 操作日志通过 `SystemService.saveOpLog` + `routes/common.js buildOpByWechat` 记录，新增管理类写操作应一并记录。
- 小程序版本号硬编码在 `packages/weapp/app.js` 的 `globalData.version`（当前 `v26.12.20`）；功能变更同步更新 `docs/功能日志.md`（两者需保持一致，改动时注意别只改一处）。
- `docs/` 下有 [PRD.md](docs/PRD.md)（产品需求）、[功能日志.md](docs/功能日志.md)（版本变更）、[问题排查与修复记录.md](docs/问题排查与修复记录.md)（缺陷与验证过程）、[小程序上线成本.md](docs/小程序上线成本.md)。
- 后端代码为 CommonJS，小程序代码混用 CommonJS `require` 与 ES `import`（TDesign 组件），保持现有风格即可。
- `config.cors` 目前没有生效——后端未注册 `@fastify/cors` 插件，该配置项是死的。
- `common/secret.js` 的 `sm4Encrypt/sm4Decrypt/sm3/stringToBase64` 以及 `common/tool.js` 的 `runOSCmd/osAndAppStats/emptyDir/uuid` 目前都**没有调用方**，属于预留工具函数。SM4 密钥仅用于生成 JWT 之外的遗留用途，实际鉴权只靠 JWT。
