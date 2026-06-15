let reps = [];
let suggestions = [];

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

// ---------- Dashboard ----------
async function loadDashboard() {
  const data = await api('/api/dashboard');
  renderStats(data.totals);
  renderMeetings(data.meetings);
  renderRepLoad(data.repLoad);
}

function renderStats(totals) {
  const el = document.getElementById('stats');
  el.innerHTML = `
    <div class="card stat-card total"><div class="value">${totals.total}</div><div class="label">סה"כ משימות</div></div>
    <div class="card stat-card done"><div class="value">${totals.done}</div><div class="label">בוצעו</div></div>
    <div class="card stat-card progress"><div class="value">${totals.inProgress}</div><div class="label">בטיפול</div></div>
    <div class="card stat-card pending"><div class="value">${totals.pending}</div><div class="label">ממתינים</div></div>
    <div class="card stat-card"><div class="value">${totals.progress}%</div><div class="label">קצב התקדמות כולל</div></div>
  `;
}

function renderMeetings(meetings) {
  const el = document.getElementById('meetings-list');
  if (!meetings.length) {
    el.innerHTML = '<div class="empty-state">אין עדיין פגישות. הוסף פגישה חדשה מהצד.</div>';
    return;
  }
  el.innerHTML = meetings.map(m => `
    <div class="meeting-row">
      <div>
        <a href="meeting.html?id=${m.id}">${escapeHtml(m.title)}</a>
        <div class="meta">${escapeHtml(m.clientName || 'ללא שם לקוח')} · ${m.date} · ${m.total} משימות</div>
      </div>
      <div style="display:flex; align-items:center; gap:10px;">
        <span class="muted">${m.done}/${m.total} בוצעו</span>
        <div class="progress-bar"><div style="width:${m.progress}%"></div></div>
        <span style="font-weight:700;">${m.progress}%</span>
        <button class="danger small" onclick="deleteMeeting('${m.id}')">מחק</button>
      </div>
    </div>
  `).join('');
}

function renderRepLoad(repLoad) {
  const el = document.getElementById('rep-load-list');
  if (!repLoad.length) {
    el.innerHTML = '<div class="empty-state">אין נציגים מוגדרים.</div>';
    return;
  }
  el.innerHTML = repLoad.map(r => `
    <div class="rep-row">
      <div>
        <div class="name">${escapeHtml(r.rep.name)}</div>
        <div class="muted">${escapeHtml(r.rep.role || '')}</div>
      </div>
      <div class="counts">
        <span class="badge pending">${r.pending} ממתין</span>
        <span class="badge in_progress">${r.inProgress} בטיפול</span>
        <span class="badge done">${r.done} בוצע</span>
      </div>
    </div>
  `).join('');
}

async function deleteMeeting(id) {
  if (!confirm('למחוק את הפגישה וכל המשימות שלה?')) return;
  await api(`/api/meetings/${id}`, { method: 'DELETE' });
  loadDashboard();
}

// ---------- Reps ----------
async function loadReps() {
  reps = await api('/api/reps');
  renderRepsList();
}

function renderRepsList() {
  const el = document.getElementById('reps-list');
  if (!reps.length) {
    el.innerHTML = '<div class="empty-state">אין נציגים מוגדרים.</div>';
    return;
  }
  el.innerHTML = reps.map(r => `
    <div class="rep-row">
      <div>
        <div class="name">${escapeHtml(r.name)}</div>
        <div class="muted">${escapeHtml(r.role || '')}</div>
      </div>
      <button class="danger small" onclick="deleteRep('${r.id}')">הסר</button>
    </div>
  `).join('');
}

async function deleteRep(id) {
  await api(`/api/reps/${id}`, { method: 'DELETE' });
  loadReps();
}

document.getElementById('addRepBtn')?.addEventListener('click', async () => {
  const name = document.getElementById('repName').value.trim();
  const role = document.getElementById('repRole').value;
  if (!name) return showToast('יש להזין שם נציג');
  await api('/api/reps', { method: 'POST', body: JSON.stringify({ name, role }) });
  document.getElementById('repName').value = '';
  showToast('נציג נוסף בהצלחה');
  loadReps();
  loadDashboard();
});

// ---------- Extraction & New Meeting ----------
document.getElementById('extractBtn')?.addEventListener('click', async () => {
  const text = document.getElementById('rawText').value.trim();
  if (!text) return showToast('יש להדביק טקסט סיכום פגישה');
  const data = await api('/api/extract', { method: 'POST', body: JSON.stringify({ text }) });
  suggestions = data.suggestions;
  renderSuggestions();
});

function renderSuggestions() {
  const el = document.getElementById('suggestions');
  if (!suggestions.length) {
    el.innerHTML = '<div class="empty-state">לא נמצאו שורות. ניתן להמשיך ולשמור פגישה בלי משימות, או להוסיף משימות בעמוד הפגישה.</div>';
    return;
  }
  const repOptions = '<option value="">לא משויך</option>' + reps.map(r => `<option value="${r.id}">${escapeHtml(r.name)}</option>`).join('');
  el.innerHTML = `
    <div class="muted" style="margin-bottom:6px;">סמן את השורות שהן משימות בפועל (סומנו אוטומטית שורות עם מילות פעולה), ושייך נציג מטפל:</div>
    ${suggestions.map((s, i) => `
      <div class="suggestion-item">
        <input type="checkbox" id="sugg-${i}" ${s.suggested ? 'checked' : ''}>
        <input type="text" value="${escapeAttr(s.text)}" id="sugg-text-${i}">
        <select id="sugg-rep-${i}">${repOptions}</select>
      </div>
    `).join('')}
  `;
}

document.getElementById('saveMeetingBtn')?.addEventListener('click', async () => {
  const title = document.getElementById('title').value.trim();
  const clientName = document.getElementById('clientName').value.trim();
  const date = document.getElementById('date').value || new Date().toISOString().slice(0, 10);
  const rawText = document.getElementById('rawText').value.trim();

  if (!title) return showToast('יש להזין כותרת לפגישה');

  const tasks = [];
  suggestions.forEach((s, i) => {
    const checked = document.getElementById(`sugg-${i}`)?.checked;
    if (!checked) return;
    const text = document.getElementById(`sugg-text-${i}`).value.trim();
    const assigneeId = document.getElementById(`sugg-rep-${i}`).value || null;
    if (text) tasks.push({ text, assigneeId });
  });

  const meeting = await api('/api/meetings', {
    method: 'POST',
    body: JSON.stringify({ title, clientName, date, rawText, tasks })
  });

  showToast('הפגישה נשמרה בהצלחה');
  window.location.href = `meeting.html?id=${meeting.id}`;
});

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}
function escapeAttr(str) {
  return escapeHtml(str);
}

// init
loadReps().then(loadDashboard);
