const params = new URLSearchParams(window.location.search);
const meetingId = params.get('id');

let reps = [];
let meeting = null;

const statusLabels = {
  pending: 'ממתין',
  in_progress: 'בטיפול',
  done: 'בוצע'
};

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2200);
}

async function api(url, options) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'שגיאה בבקשה');
  }
  return res.json();
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

async function load() {
  if (!meetingId) {
    document.querySelector('main').innerHTML = '<div class="empty-state">לא צוין מזהה פגישה.</div>';
    return;
  }
  reps = await api('/api/reps');
  meeting = await api(`/api/meetings/${meetingId}`);
  render();
}

function render() {
  document.title = `${meeting.title} - מעקב`;
  document.getElementById('meeting-title').textContent = meeting.title;
  document.getElementById('meeting-meta').textContent =
    `${meeting.clientName || 'ללא שם לקוח'} · ${meeting.date}`;
  document.getElementById('raw-text').textContent = meeting.rawText || '(לא הוזן סיכום)';

  renderStats();
  renderTasks();
  renderRepOptions();
}

function renderStats() {
  const total = meeting.tasks.length;
  const done = meeting.tasks.filter(t => t.status === 'done').length;
  const inProgress = meeting.tasks.filter(t => t.status === 'in_progress').length;
  const pending = meeting.tasks.filter(t => t.status === 'pending').length;
  const progress = total === 0 ? 0 : Math.round((done / total) * 100);

  document.getElementById('stats').innerHTML = `
    <div class="card stat-card total"><div class="value">${total}</div><div class="label">סה"כ משימות</div></div>
    <div class="card stat-card done"><div class="value">${done}</div><div class="label">בוצעו</div></div>
    <div class="card stat-card progress"><div class="value">${inProgress}</div><div class="label">בטיפול</div></div>
    <div class="card stat-card pending"><div class="value">${pending}</div><div class="label">ממתינים</div></div>
    <div class="card stat-card"><div class="value">${progress}%</div><div class="label">קצב התקדמות</div></div>
  `;
}

function repOptionsHtml(selectedId) {
  let html = '<option value="">לא משויך</option>';
  reps.forEach(r => {
    html += `<option value="${r.id}" ${r.id === selectedId ? 'selected' : ''}>${escapeHtml(r.name)}</option>`;
  });
  return html;
}

function renderTasks() {
  const el = document.getElementById('tasks-list');
  if (!meeting.tasks.length) {
    el.innerHTML = '<div class="empty-state">אין משימות בצ\'קליסט. הוסף משימה חדשה למטה.</div>';
    return;
  }

  el.innerHTML = meeting.tasks.map(t => `
    <div class="task-item" data-id="${t.id}">
      <span class="badge ${t.status}">${statusLabels[t.status]}</span>
      <div class="task-text">${escapeHtml(t.text)}</div>
      <select class="js-status">
        <option value="pending" ${t.status === 'pending' ? 'selected' : ''}>ממתין</option>
        <option value="in_progress" ${t.status === 'in_progress' ? 'selected' : ''}>בטיפול</option>
        <option value="done" ${t.status === 'done' ? 'selected' : ''}>בוצע</option>
      </select>
      <select class="js-assignee">${repOptionsHtml(t.assigneeId)}</select>
      <input type="date" class="js-due" value="${t.dueDate || ''}">
      <input type="text" class="notes js-notes" placeholder="הערה / היזון חוזר" value="${escapeHtml(t.notes || '')}">
      <button class="danger small js-delete">מחק</button>
    </div>
  `).join('');

  el.querySelectorAll('.task-item').forEach(row => {
    const id = row.dataset.id;
    row.querySelector('.js-status').addEventListener('change', e => updateTask(id, { status: e.target.value }));
    row.querySelector('.js-assignee').addEventListener('change', e => updateTask(id, { assigneeId: e.target.value || null }));
    row.querySelector('.js-due').addEventListener('change', e => updateTask(id, { dueDate: e.target.value || null }));
    row.querySelector('.js-notes').addEventListener('change', e => updateTask(id, { notes: e.target.value }));
    row.querySelector('.js-delete').addEventListener('click', () => deleteTask(id));
  });
}

function renderRepOptions() {
  document.getElementById('newTaskRep').innerHTML = repOptionsHtml(null);
}

async function updateTask(taskId, changes) {
  await api(`/api/meetings/${meetingId}/tasks/${taskId}`, {
    method: 'PATCH',
    body: JSON.stringify(changes)
  });
  meeting = await api(`/api/meetings/${meetingId}`);
  renderStats();
  renderTasks();
  showToast('המשימה עודכנה');
}

async function deleteTask(taskId) {
  if (!confirm('למחוק את המשימה?')) return;
  await api(`/api/meetings/${meetingId}/tasks/${taskId}`, { method: 'DELETE' });
  meeting = await api(`/api/meetings/${meetingId}`);
  renderStats();
  renderTasks();
  showToast('המשימה נמחקה');
}

document.getElementById('addTaskBtn').addEventListener('click', async () => {
  const text = document.getElementById('newTaskText').value.trim();
  const assigneeId = document.getElementById('newTaskRep').value || null;
  const dueDate = document.getElementById('newTaskDue').value || null;
  if (!text) return showToast('יש להזין תיאור משימה');

  await api(`/api/meetings/${meetingId}/tasks`, {
    method: 'POST',
    body: JSON.stringify({ text, assigneeId, dueDate })
  });

  document.getElementById('newTaskText').value = '';
  document.getElementById('newTaskDue').value = '';
  meeting = await api(`/api/meetings/${meetingId}`);
  renderStats();
  renderTasks();
  showToast('משימה נוספה');
});

load();
