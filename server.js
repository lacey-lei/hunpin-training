import express from 'express';
import Ioredis from 'ioredis';
import crypto from 'crypto';

const app = express();
app.use(express.json());
app.use(express.static('public'));

// ==================== Redis connection ====================
let redisClient = null;
function getRedis() {
  if (!redisClient) {
    redisClient = new Ioredis(process.env.UPSTASH_REDIS_URL, {
      maxRetriesPerRequest: 3,
    });
    redisClient.on('error', (err) => console.error('Redis error:', err));
  }
  return redisClient;
}

// ==================== Redis helpers (replace readJSON/writeJSON) ====================
const USERS_KEY = 'hunpin:users';
const PRACTICE_KEY = 'hunpin:practice';
const EXAM_KEY = 'hunpin:exam';

async function readJSON(key) {
  const r = getRedis();
  const raw = await r.get(key);
  if (!raw) return {};
  try { return JSON.parse(raw); } catch (e) { return {}; }
}

async function writeJSON(key, data) {
  const r = getRedis();
  await r.set(key, JSON.stringify(data, null, 2));
}

// ==================== Session helpers (Redis-backed) ====================
async function createSession(username) {
  const token = crypto.randomBytes(32).toString('hex');
  const sessionData = JSON.stringify({ username, createdAt: Date.now() });
  // 24h expiry
  await getRedis().set(`hunpin:session:${token}`, sessionData, 'EX', 86400);
  return token;
}

async function getUserByToken(token) {
  const raw = await getRedis().get(`hunpin:session:${token}`);
  if (!raw) return null;
  try {
    const session = JSON.parse(raw);
    const users = await readJSON(USERS_KEY);
    return users[session.username] || null;
  } catch (e) { return null; }
}

// ==================== Init default admin ====================
async function ensureAdmin() {
  const users = await readJSON(USERS_KEY);
  if (!users.admin) {
    users.admin = { username: 'admin', password: 'hunliji2026', role: 'admin', name: '管理员' };
    await writeJSON(USERS_KEY, users);
  }
}
ensureAdmin().catch(console.error);

// ==================== Auth middleware ====================
async function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  const user = await getUserByToken(token);
  if (!user) return res.status(401).json({ error: '未登录或登录已过期' });
  req.user = user;
  next();
}

async function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: '需要管理员权限' });
  next();
}

// ==================== Auth APIs ====================
app.post('/api/register', async (req, res) => {
  const { username, password, name } = req.body;
  if (!username || !password || !name) return res.status(400).json({ error: '请填写完整信息' });
  if (username.length < 2 || username.length > 20) return res.status(400).json({ error: '账号需2-20个字符' });
  if (password.length < 4) return res.status(400).json({ error: '密码至少4位' });

  const users = await readJSON(USERS_KEY);
  if (users[username]) return res.status(409).json({ error: '账号已存在' });

  users[username] = { username, password, role: 'trainee', name, createdAt: new Date().toISOString() };
  await writeJSON(USERS_KEY, users);

  const token = await createSession(username);
  res.json({ token, user: { username, role: 'trainee', name } });
});

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: '请输入账号和密码' });

  const users = await readJSON(USERS_KEY);
  const user = users[username];
  if (!user || user.password !== password) return res.status(401).json({ error: '账号或密码错误' });

  const token = await createSession(username);
  res.json({ token, user: { username, role: user.role, name: user.name } });
});

app.get('/api/me', requireAuth, (req, res) => {
  res.json({ user: { username: req.user.username, role: req.user.role, name: req.user.name } });
});

// ==================== Practice APIs ====================
app.get('/api/practice', requireAuth, async (req, res) => {
  const data = await readJSON(PRACTICE_KEY);
  const userData = data[req.user.username] || { completed: [], currentIndex: 0, answers: {} };
  res.json(userData);
});

app.post('/api/practice', requireAuth, async (req, res) => {
  const { completed, currentIndex, answers } = req.body;
  const data = await readJSON(PRACTICE_KEY);
  data[req.user.username] = { completed: completed || [], currentIndex: currentIndex || 0, answers: answers || {} };
  await writeJSON(PRACTICE_KEY, data);
  res.json({ ok: true });
});

app.post('/api/practice/answer', requireAuth, async (req, res) => {
  const { sceneIndex, answer } = req.body;
  if (sceneIndex === undefined) return res.status(400).json({ error: '缺少场景索引' });

  const data = await readJSON(PRACTICE_KEY);
  if (!data[req.user.username]) data[req.user.username] = { completed: [], currentIndex: 0, answers: {} };

  data[req.user.username].answers[sceneIndex] = answer || '';
  if (!data[req.user.username].completed.includes(sceneIndex)) {
    data[req.user.username].completed.push(sceneIndex);
  }
  await writeJSON(PRACTICE_KEY, data);
  res.json({ ok: true });
});

// ==================== Exam APIs ====================
app.get('/api/exam', requireAuth, async (req, res) => {
  const data = await readJSON(EXAM_KEY);
  const userResult = data[req.user.username] || null;
  res.json({ result: userResult });
});

app.post('/api/exam', requireAuth, async (req, res) => {
  const { score, correct, total, passed } = req.body;
  const data = await readJSON(EXAM_KEY);
  data[req.user.username] = { score, correct, total, passed, date: new Date().toISOString() };
  await writeJSON(EXAM_KEY, data);
  res.json({ ok: true });
});

// ==================== Admin APIs ====================
app.get('/api/admin/trainees', requireAuth, requireAdmin, async (req, res) => {
  const users = await readJSON(USERS_KEY);
  const practiceData = await readJSON(PRACTICE_KEY);
  const examData = await readJSON(EXAM_KEY);

  const trainees = Object.values(users)
    .filter(u => u.role === 'trainee')
    .map(u => {
      const practice = practiceData[u.username] || { completed: [], currentIndex: 0, answers: {} };
      const exam = examData[u.username] || null;
      return {
        username: u.username,
        name: u.name,
        createdAt: u.createdAt,
        practice: {
          completed: practice.completed.length,
          total: 8,
          currentIndex: practice.currentIndex
        },
        exam: exam ? {
          score: exam.score,
          correct: exam.correct,
          total: exam.total,
          passed: exam.passed,
          pct: Math.round(exam.score / exam.total * 100),
          date: exam.date
        } : null
      };
    })
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  res.json({ trainees });
});

app.post('/api/admin/trainees', requireAuth, requireAdmin, async (req, res) => {
  const { username, password, name } = req.body;
  if (!username || !password || !name) return res.status(400).json({ error: '请填写完整信息' });

  const users = await readJSON(USERS_KEY);
  if (users[username]) return res.status(409).json({ error: '账号已存在' });

  users[username] = { username, password, role: 'trainee', name, createdAt: new Date().toISOString() };
  await writeJSON(USERS_KEY, users);
  res.json({ ok: true });
});

app.delete('/api/admin/trainees/:username', requireAuth, requireAdmin, async (req, res) => {
  const { username } = req.params;
  const users = await readJSON(USERS_KEY);
  if (!users[username] || users[username].role !== 'trainee') return res.status(404).json({ error: '学员不存在' });

  delete users[username];
  await writeJSON(USERS_KEY, users);

  const practiceData = await readJSON(PRACTICE_KEY);
  delete practiceData[username];
  await writeJSON(PRACTICE_KEY, practiceData);

  const examData = await readJSON(EXAM_KEY);
  delete examData[username];
  await writeJSON(EXAM_KEY, examData);

  res.json({ ok: true });
});

app.put('/api/admin/password', requireAuth, requireAdmin, async (req, res) => {
  const { newPassword } = req.body;
  if (!newPassword || newPassword.length < 4) return res.status(400).json({ error: '密码至少4位' });

  const users = await readJSON(USERS_KEY);
  users.admin.password = newPassword;
  await writeJSON(USERS_KEY, users);
  res.json({ ok: true });
});

// ==================== Stats ====================
app.get('/api/admin/stats', requireAuth, requireAdmin, async (req, res) => {
  const users = await readJSON(USERS_KEY);
  const practiceData = await readJSON(PRACTICE_KEY);
  const examData = await readJSON(EXAM_KEY);

  const trainees = Object.values(users).filter(u => u.role === 'trainee');
  const passed = trainees.filter(t => examData[t.username]?.passed).length;
  const practiced = trainees.filter(t => (practiceData[t.username]?.completed?.length || 0) > 0).length;
  const scores = trainees
    .map(t => examData[t.username] ? Math.round(examData[t.username].score / examData[t.username].total * 100) : null)
    .filter(s => s !== null);
  const avgScore = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;

  res.json({ totalTrainees: trainees.length, passed, practiced, avgScore });
});

// ==================== Fallback to SPA ====================
app.use((req, res) => {
  res.sendFile('index.html', { root: 'public' });
});

// ==================== Start ====================
const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ 婚品新人训服务启动: http://0.0.0.0:${PORT}`);
});
