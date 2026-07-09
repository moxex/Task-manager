const API_BASE = "http://127.0.0.1:5000/api";

// ---------------------------------------------------------------------
// State
// ---------------------------------------------------------------------
let state = {
  token: localStorage.getItem("access_token") || null,
  user: JSON.parse(localStorage.getItem("user") || "null"),
  tasks: [],
  editingTaskId: null,
};

// ---------------------------------------------------------------------
// DOM refs
// ---------------------------------------------------------------------
const authView = document.getElementById("auth-view");
const dashboardView = document.getElementById("dashboard-view");

const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const loginError = document.getElementById("login-error");
const registerError = document.getElementById("register-error");

const userEmailEl = document.getElementById("user-email");
const logoutBtn = document.getElementById("logout-btn");

const taskForm = document.getElementById("task-form");
const taskIdField = document.getElementById("task-id");
const taskTitleField = document.getElementById("task-title");
const taskDescField = document.getElementById("task-description");
const taskDueField = document.getElementById("task-due-date");
const taskPriorityField = document.getElementById("task-priority");
const taskStatusField = document.getElementById("task-status");
const taskFormError = document.getElementById("task-form-error");
const taskSubmitBtn = document.getElementById("task-submit-btn");
const taskCancelBtn = document.getElementById("task-cancel-btn");
const formHeading = document.getElementById("form-heading");

const taskListEl = document.getElementById("task-list");
const emptyStateEl = document.getElementById("empty-state");
const filterStatus = document.getElementById("filter-status");
const filterPriority = document.getElementById("filter-priority");

const toastEl = document.getElementById("toast");

// ---------------------------------------------------------------------
// Toast helper
// ---------------------------------------------------------------------
let toastTimer = null;
function showToast(message, type = "success") {
  toastEl.textContent = message;
  toastEl.className = `toast ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 3000);
}

// ---------------------------------------------------------------------
// API helper
// ---------------------------------------------------------------------
async function apiFetch(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (state.token) headers["Authorization"] = `Bearer ${state.token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  let data = {};
  try {
    data = await res.json();
  } catch (_) {
    // no JSON body
  }

  if (!res.ok) {
    const message = data.error || "Something went wrong. Please try again.";
    const err = new Error(message);
    err.status = res.status;
    err.details = data.details;
    throw err;
  }
  return data;
}

// ---------------------------------------------------------------------
// Auth view <-> Dashboard view switching
// ---------------------------------------------------------------------
function showAuthView() {
  authView.classList.remove("hidden");
  dashboardView.classList.add("hidden");
}

function showDashboardView() {
  authView.classList.add("hidden");
  dashboardView.classList.remove("hidden");
  userEmailEl.textContent = state.user ? state.user.email : "";
  loadTasks();
}

function persistSession(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem("access_token", token);
  localStorage.setItem("user", JSON.stringify(user));
}

function clearSession() {
  state.token = null;
  state.user = null;
  localStorage.removeItem("access_token");
  localStorage.removeItem("user");
}

// ---------------------------------------------------------------------
// Tabs (login / register)
// ---------------------------------------------------------------------
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const tab = btn.dataset.tab;
    loginForm.classList.toggle("hidden", tab !== "login");
    registerForm.classList.toggle("hidden", tab !== "register");
    loginError.textContent = "";
    registerError.textContent = "";
  });
});

// ---------------------------------------------------------------------
// Auth form handlers
// ---------------------------------------------------------------------
loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.textContent = "";
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;

  try {
    const data = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    persistSession(data.access_token, data.user);
    loginForm.reset();
    showDashboardView();
    showToast(`Welcome back, ${data.user.email}`);
  } catch (err) {
    loginError.textContent = err.message;
  }
});

registerForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  registerError.textContent = "";
  const email = document.getElementById("register-email").value.trim();
  const password = document.getElementById("register-password").value;

  try {
    const data = await apiFetch("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    persistSession(data.access_token, data.user);
    registerForm.reset();
    showDashboardView();
    showToast("Account created. Welcome!");
  } catch (err) {
    if (err.details) {
      registerError.textContent = Object.values(err.details).join(" ");
    } else {
      registerError.textContent = err.message;
    }
  }
});

logoutBtn.addEventListener("click", async () => {
  try {
    await apiFetch("/auth/logout", { method: "POST" });
  } catch (_) {
    // even if the request fails, still clear local session
  }
  clearSession();
  showAuthView();
  showToast("Logged out.");
});

// ---------------------------------------------------------------------
// Task form (create / edit)
// ---------------------------------------------------------------------
function resetTaskForm() {
  taskForm.reset();
  taskIdField.value = "";
  taskPriorityField.value = "medium";
  taskStatusField.value = "todo";
  state.editingTaskId = null;
  taskSubmitBtn.textContent = "Add Task";
  formHeading.textContent = "New Task";
  taskCancelBtn.classList.add("hidden");
  taskFormError.textContent = "";
}

function enterEditMode(task) {
  state.editingTaskId = task.id;
  taskIdField.value = task.id;
  taskTitleField.value = task.title;
  taskDescField.value = task.description || "";
  taskDueField.value = task.due_date || "";
  taskPriorityField.value = task.priority;
  taskStatusField.value = task.status;
  taskSubmitBtn.textContent = "Save Changes";
  formHeading.textContent = "Edit Task";
  taskCancelBtn.classList.remove("hidden");
  taskFormError.textContent = "";
  taskTitleField.focus();
}

taskCancelBtn.addEventListener("click", resetTaskForm);

taskForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  taskFormError.textContent = "";

  const payload = {
    title: taskTitleField.value.trim(),
    description: taskDescField.value.trim(),
    due_date: taskDueField.value || null,
    priority: taskPriorityField.value,
    status: taskStatusField.value,
  };

  try {
    if (state.editingTaskId) {
      await apiFetch(`/tasks/${state.editingTaskId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      showToast("Task updated.");
    } else {
      await apiFetch("/tasks", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      showToast("Task created.");
    }
    resetTaskForm();
    loadTasks();
  } catch (err) {
    if (err.details) {
      taskFormError.textContent = Object.values(err.details).join(" ");
    } else {
      taskFormError.textContent = err.message;
    }
  }
});

// ---------------------------------------------------------------------
// Task list rendering
// ---------------------------------------------------------------------
function buildQueryString() {
  const params = new URLSearchParams();
  if (filterStatus.value) params.set("status", filterStatus.value);
  if (filterPriority.value) params.set("priority", filterPriority.value);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

async function loadTasks() {
  try {
    const data = await apiFetch(`/tasks${buildQueryString()}`);
    state.tasks = data.tasks;
    renderTasks();
  } catch (err) {
    if (err.status === 401) {
      clearSession();
      showAuthView();
      showToast("Session expired. Please log in again.", "error");
    } else {
      showToast(err.message, "error");
    }
  }
}

function statusLabel(status) {
  return { todo: "To Do", inprogress: "In Progress", done: "Done" }[status] || status;
}

function isOverdue(task) {
  if (!task.due_date || task.status === "done") return false;
  const today = new Date().toISOString().slice(0, 10);
  return task.due_date < today;
}

function renderTasks() {
  taskListEl.innerHTML = "";

  if (state.tasks.length === 0) {
    emptyStateEl.classList.remove("hidden");
    return;
  }
  emptyStateEl.classList.add("hidden");

  state.tasks.forEach((task) => {
    const card = document.createElement("div");
    card.className = "task-card";

    const overdue = isOverdue(task);

    card.innerHTML = `
      <div class="task-card-top">
        <div class="task-title"></div>
      </div>
      <div class="task-desc"></div>
      <div class="task-meta">
        <span class="badge badge-priority-${task.priority}">${task.priority}</span>
        <span class="badge badge-status-${task.status}">${statusLabel(task.status)}</span>
        ${task.due_date ? `<span class="due-date ${overdue ? "overdue" : ""}">Due ${task.due_date}${overdue ? " (overdue)" : ""}</span>` : ""}
      </div>
      <div class="task-actions">
        <select class="status-select"></select>
        <button type="button" class="secondary edit-btn">Edit</button>
        <button type="button" class="danger delete-btn">Delete</button>
      </div>
    `;

    // Set text content safely (avoids HTML injection from user-entered title/description)
    card.querySelector(".task-title").textContent = task.title;
    card.querySelector(".task-desc").textContent = task.description || "";

    const statusSelect = card.querySelector(".status-select");
    ["todo", "inprogress", "done"].forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s;
      opt.textContent = statusLabel(s);
      if (s === task.status) opt.selected = true;
      statusSelect.appendChild(opt);
    });
    statusSelect.addEventListener("change", () => quickUpdateStatus(task.id, statusSelect.value));

    card.querySelector(".edit-btn").addEventListener("click", () => enterEditMode(task));
    card.querySelector(".delete-btn").addEventListener("click", () => deleteTask(task.id));

    taskListEl.appendChild(card);
  });
}

async function quickUpdateStatus(taskId, status) {
  try {
    await apiFetch(`/tasks/${taskId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    showToast("Status updated.");
    loadTasks();
  } catch (err) {
    showToast(err.message, "error");
    loadTasks();
  }
}

async function deleteTask(taskId) {
  if (!confirm("Delete this task? This cannot be undone.")) return;
  try {
    await apiFetch(`/tasks/${taskId}`, { method: "DELETE" });
    showToast("Task deleted.");
    if (state.editingTaskId === taskId) resetTaskForm();
    loadTasks();
  } catch (err) {
    showToast(err.message, "error");
  }
}

filterStatus.addEventListener("change", loadTasks);
filterPriority.addEventListener("change", loadTasks);

// ---------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------
if (state.token && state.user) {
  showDashboardView();
} else {
  showAuthView();
}
