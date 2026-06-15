const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data', 'store.json');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function readStore() {
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function writeStore(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function genId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// מילות מפתח שמעידות על משימה/פעולה בסיכום פגישה
const ACTION_KEYWORDS = [
  'לשלוח', 'לתאם', 'לבדוק', 'להתקשר', 'לעדכן', 'להכין', 'למלא', 'לקבוע',
  'לוודא', 'להעביר', 'לחתום', 'לפתוח', 'לסגור', 'ליצור קשר', 'לחזור',
  'להזמין', 'להגיש', 'לבצע', 'לדאוג', 'לטפל', 'לאסוף', 'להפיק', 'לערוך',
  'להשלים', 'לבקש', 'לשתף', 'לתזכר', 'לתזכיר', 'לוודא', 'לבחון', 'להזין'
];

// ---------- Reps ----------
app.get('/api/reps', (req, res) => {
  res.json(readStore().reps);
});

app.post('/api/reps', (req, res) => {
  const { name, role } = req.body;
  if (!name) return res.status(400).json({ error: 'שם חוקי נדרש' });
  const store = readStore();
  const rep = { id: genId('rep'), name, role: role || '' };
  store.reps.push(rep);
  writeStore(store);
  res.json(rep);
});

app.delete('/api/reps/:id', (req, res) => {
  const store = readStore();
  store.reps = store.reps.filter(r => r.id !== req.params.id);
  writeStore(store);
  res.json({ ok: true });
});

// ---------- Extraction (heuristic, no AI) ----------
app.post('/api/extract', (req, res) => {
  const { text } = req.body;
  if (!text) return res.json({ suggestions: [] });

  const lines = text
    .split(/\r?\n|[••\-–]\s+|(?<=[.;])\s+/)
    .map(l => l.trim())
    .filter(l => l.length > 2);

  const suggestions = lines.map(line => {
    const isAction = ACTION_KEYWORDS.some(kw => line.includes(kw));
    return { text: line, suggested: isAction };
  });

  res.json({ suggestions });
});

// ---------- Meetings ----------
app.get('/api/meetings', (req, res) => {
  const store = readStore();
  const meetings = store.meetings.map(m => summarizeMeeting(m));
  res.json(meetings);
});

app.get('/api/meetings/:id', (req, res) => {
  const store = readStore();
  const meeting = store.meetings.find(m => m.id === req.params.id);
  if (!meeting) return res.status(404).json({ error: 'פגישה לא נמצאה' });
  res.json(meeting);
});

app.post('/api/meetings', (req, res) => {
  const { title, clientName, date, rawText, tasks } = req.body;
  if (!title) return res.status(400).json({ error: 'כותרת חוקית נדרשת' });

  const store = readStore();
  const meeting = {
    id: genId('meeting'),
    title,
    clientName: clientName || '',
    date: date || new Date().toISOString().slice(0, 10),
    rawText: rawText || '',
    createdAt: new Date().toISOString(),
    tasks: (tasks || []).map(t => ({
      id: genId('task'),
      text: t.text,
      assigneeId: t.assigneeId || null,
      status: 'pending',
      dueDate: t.dueDate || null,
      notes: '',
      updatedAt: new Date().toISOString()
    }))
  };

  store.meetings.unshift(meeting);
  writeStore(store);
  res.json(meeting);
});

app.delete('/api/meetings/:id', (req, res) => {
  const store = readStore();
  store.meetings = store.meetings.filter(m => m.id !== req.params.id);
  writeStore(store);
  res.json({ ok: true });
});

// ---------- Tasks ----------
app.post('/api/meetings/:id/tasks', (req, res) => {
  const { text, assigneeId, dueDate } = req.body;
  if (!text) return res.status(400).json({ error: 'טקסט המשימה נדרש' });

  const store = readStore();
  const meeting = store.meetings.find(m => m.id === req.params.id);
  if (!meeting) return res.status(404).json({ error: 'פגישה לא נמצאה' });

  const task = {
    id: genId('task'),
    text,
    assigneeId: assigneeId || null,
    status: 'pending',
    dueDate: dueDate || null,
    notes: '',
    updatedAt: new Date().toISOString()
  };
  meeting.tasks.push(task);
  writeStore(store);
  res.json(task);
});

app.patch('/api/meetings/:id/tasks/:taskId', (req, res) => {
  const store = readStore();
  const meeting = store.meetings.find(m => m.id === req.params.id);
  if (!meeting) return res.status(404).json({ error: 'פגישה לא נמצאה' });

  const task = meeting.tasks.find(t => t.id === req.params.taskId);
  if (!task) return res.status(404).json({ error: 'משימה לא נמצאה' });

  const allowed = ['text', 'assigneeId', 'status', 'dueDate', 'notes'];
  allowed.forEach(key => {
    if (key in req.body) task[key] = req.body[key];
  });
  task.updatedAt = new Date().toISOString();

  writeStore(store);
  res.json(task);
});

app.delete('/api/meetings/:id/tasks/:taskId', (req, res) => {
  const store = readStore();
  const meeting = store.meetings.find(m => m.id === req.params.id);
  if (!meeting) return res.status(404).json({ error: 'פגישה לא נמצאה' });
  meeting.tasks = meeting.tasks.filter(t => t.id !== req.params.taskId);
  writeStore(store);
  res.json({ ok: true });
});

// ---------- Dashboard ----------
function summarizeMeeting(m) {
  const total = m.tasks.length;
  const done = m.tasks.filter(t => t.status === 'done').length;
  const inProgress = m.tasks.filter(t => t.status === 'in_progress').length;
  const pending = m.tasks.filter(t => t.status === 'pending').length;
  const progress = total === 0 ? 0 : Math.round((done / total) * 100);
  return {
    id: m.id,
    title: m.title,
    clientName: m.clientName,
    date: m.date,
    createdAt: m.createdAt,
    total, done, inProgress, pending, progress
  };
}

app.get('/api/dashboard', (req, res) => {
  const store = readStore();
  const meetings = store.meetings.map(summarizeMeeting);

  const totals = meetings.reduce((acc, m) => {
    acc.total += m.total;
    acc.done += m.done;
    acc.inProgress += m.inProgress;
    acc.pending += m.pending;
    return acc;
  }, { total: 0, done: 0, inProgress: 0, pending: 0 });

  totals.progress = totals.total === 0 ? 0 : Math.round((totals.done / totals.total) * 100);

  // עומס לפי נציג
  const repLoad = {};
  store.reps.forEach(r => { repLoad[r.id] = { rep: r, total: 0, done: 0, inProgress: 0, pending: 0 }; });
  store.meetings.forEach(m => {
    m.tasks.forEach(t => {
      if (!t.assigneeId || !repLoad[t.assigneeId]) return;
      repLoad[t.assigneeId].total++;
      repLoad[t.assigneeId][t.status === 'in_progress' ? 'inProgress' : t.status]++;
    });
  });

  res.json({ meetings, totals, repLoad: Object.values(repLoad) });
});

app.listen(PORT, () => {
  console.log(`השרת פועל בכתובת http://localhost:${PORT}`);
});
