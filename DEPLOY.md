# 婚品新人训工具 - Vercel 部署指南

## 你需要准备的东西
- ✅ 代码已就绪（当前目录）
- 🔜 一个免费的 Upstash Redis 账号（存数据用）
- 🔜 一个免费的 Vercel 账号（部署用）
- 🔜 GitHub 账号（推送代码用）

---

## 第一步：注册 Upstash Redis（2分钟，无需信用卡）

1. 打开 https://console.upstash.com/redis
2. 点击 "Create Redis Database"
3. 随便取个名字，Region 选 `ap-northeast-1`（日本，国内访问快）
4. 点击 Create
5. 创建成功后，复制 **`UPSTASH_REDIS_URL`**（格式类似 `rediss://:password@xxx.upstash.io:6379`）
6. 保存好这个 URL，后面要用

---

## 第二步：把代码推送到 GitHub

在你的电脑终端执行：

```bash
cd /Users/hunliji/WorkBuddy/Claw/hunpin_training

# 在 GitHub 上创建一个新仓库（比如叫 hunpin-training），然后：
git remote add origin https://github.com/你的用户名/hunpin-training.git
git push -u origin main
```

---

## 第三步：部署到 Vercel

1. 打开 https://vercel.com
2. 用 GitHub 登录
3. 点击 "Add New" → "Project"
4. 选择你刚推送的 hunpin-training 仓库
5. 不需要改任何配置，直接点 **Deploy**
6. 部署成功后，进入项目设置：
   - 左侧菜单 → Settings → Environment Variables
   - 添加：
     - Key: `UPSTASH_REDIS_URL`
     - Value: 你在第一步复制的 Redis URL
   - 保存后，点击 **Redeploy** 重新部署

---

## 第四步：测试

部署后你会得到一个地址类似：
```
https://hunpin-training.vercel.app
```

打开它，用管理员账号登录：
- 账号：`admin`
- 密码：`hunliji2026`

在管理后台添加学员账号，然后让学员自己注册或你用分配好的账号登录使用。

---

## 默认账号
| 角色 | 账号 | 密码 |
|------|------|------|
| 管理员 | admin | hunliji2026 |

学员可以自己在登录页点「注册」按钮注册。

---

## 本地测试（可选）

如果你想在部署前本地先跑一下：

```bash
cd /Users/hunliji/WorkBuddy/Claw/hunpin_training
# 设置环境变量
export UPSTASH_REDIS_URL="你在第一步复制的Redis URL"
# 启动
node server.js
```

然后打开 http://localhost:3000
