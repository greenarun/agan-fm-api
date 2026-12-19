import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const $ = (id) => document.getElementById(id);
const state = { supabase: null, session: null, stations: [] };

async function loadConfig() {
  const response = await fetch("/admin-config.json");
  if (!response.ok) throw new Error("Admin configuration is missing.");
  const config = await response.json();
  if (!config.supabaseUrl || !config.supabaseAnonKey) throw new Error("Supabase public configuration is missing.");
  state.supabase = createClient(config.supabaseUrl, config.supabaseAnonKey);
}

function showDashboard(isLoggedIn) {
  $("loginPanel").classList.toggle("hidden", isLoggedIn);
  $("dashboard").classList.toggle("hidden", !isLoggedIn);
  $("logoutBtn").classList.toggle("hidden", !isLoggedIn);
  $("sessionEmail").textContent = isLoggedIn ? state.session?.user?.email || "" : "";
}

async function api(path, options = {}) {
  const token = state.session?.access_token;
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    }
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success === false) throw new Error(result.error || `Request failed (${response.status})`);
  return result;
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}

// Disabled wins over everything; otherwise the station is Active or Inactive.
function stationStatus(s) {
  if (s.is_disabled) return "disabled";
  return s.is_active ? "active" : "inactive";
}

function renderStations() {
  const search = $("searchInput").value.toLowerCase();
  const status = $("statusFilter").value;
  const list = state.stations.filter(s => {
    const matches = `${s.name} ${s.language} ${s.category} ${s.country}`.toLowerCase().includes(search);
    const statusMatches = status === "all" || stationStatus(s) === status;
    return matches && statusMatches;
  });

  $("totalCount").textContent = state.stations.length;
  $("activeCount").textContent = state.stations.filter(s => stationStatus(s) === "active").length;
  $("recommendedCount").textContent = state.stations.filter(s => s.is_recommended).length;

  $("stationList").innerHTML = list.length ? list.map(s => `
    <article class="station">
      ${s.logo ? `<img class="station-logo" src="${escapeHtml(s.logo)}" alt="" onerror="this.style.visibility='hidden'">` : `<div class="station-logo"></div>`}
      <div class="station-info">
        <strong>${escapeHtml(s.name)}</strong>
        <div class="station-meta">${escapeHtml(s.language)}${s.languagecodes ? ` (${escapeHtml(s.languagecodes)})` : ""} · ${escapeHtml(s.category)} · ${escapeHtml(s.country)}${s.countrycode ? ` (${escapeHtml(s.countrycode)})` : ""}</div>
        <div class="pills"><span class="pill ${stationStatus(s) === "active" ? "" : "off"}">${stationStatus(s).toUpperCase()}</span>${s.is_recommended ? '<span class="pill">RECOMMENDED</span>' : ""}<span class="pill">${escapeHtml(s.source)}</span><span class="pill">${s.quality === "HD" ? "HD" : "SD"}</span></div>
      </div>
      <div class="station-actions">
        <button class="btn btn-ghost btn-small" data-edit="${s.id}">Edit</button>
        <button class="btn btn-ghost btn-small" data-toggle="${s.id}">${s.is_disabled ? "Re-enable" : "Disable"}</button>
        <button class="btn btn-ghost btn-small" data-delete="${s.id}">Delete</button>
      </div>
    </article>`).join("") : `<div class="stat">No stations match your search.</div>`;

  $("stationList").querySelectorAll("[data-edit]").forEach(b => b.addEventListener("click", () => openEdit(b.dataset.edit)));
  $("stationList").querySelectorAll("[data-toggle]").forEach(b => b.addEventListener("click", () => toggleStation(b.dataset.toggle)));
  $("stationList").querySelectorAll("[data-delete]").forEach(b => b.addEventListener("click", () => deleteStation(b.dataset.delete)));
}

async function loadStations() {
  $("dashboardMessage").textContent = "Loading stations…";
  try {
    const result = await api("/api/admin/stations");
    state.stations = result.stations || [];
    renderStations();
    $("dashboardMessage").textContent = `${state.stations.length} station record(s) loaded.`;
  } catch (error) {
    $("dashboardMessage").textContent = error.message;
  }
}

function openNew() {
  $("stationForm").reset();
  $("recordId").value = "";
  $("stationKey").disabled = false;
  $("language").value = "Tamil";
  $("category").value = "News";
  $("country").value = "India";
  $("countrycode").value = "";
  $("languagecodes").value = "";
  $("source").value = "Agan FM";
  $("quality").value = "SD";
  $("isActive").checked = true;
  $("isDisabled").checked = false;
  $("isRecommended").checked = false;
  $("dialogTitle").textContent = "Add station";
  $("formError").textContent = "";
  $("stationDialog").showModal();
}

function openEdit(id) {
  const s = state.stations.find(x => x.id === id);
  if (!s) return;
  $("recordId").value = s.id;
  $("stationKey").value = s.station_key;
  $("stationKey").disabled = false;
  $("name").value = s.name || "";
  $("language").value = s.language || "";
  $("category").value = s.category || "";
  $("country").value = s.country || "";
  $("countrycode").value = s.countrycode || "";
  $("languagecodes").value = s.languagecodes || "";
  $("source").value = s.source || "Agan FM";
  $("quality").value = s.quality === "HD" ? "HD" : "SD";
  $("streamUrl").value = s.stream_url || "";
  $("homepage").value = s.homepage || "";
  $("logo").value = s.logo || "";
  $("description").value = s.description || "";
  $("isActive").checked = !!s.is_active;
  $("isDisabled").checked = !!s.is_disabled;
  $("isRecommended").checked = !!s.is_recommended;
  $("dialogTitle").textContent = "Edit station";
  $("formError").textContent = "";
  $("stationDialog").showModal();
}

function formData() {
  return {
    id: $("recordId").value || undefined,
    stationKey: $("stationKey").value.trim(),
    name: $("name").value.trim(),
    language: $("language").value.trim(),
    category: $("category").value.trim(),
    country: $("country").value.trim(),
    countrycode: $("countrycode").value.trim(),
    languagecodes: $("languagecodes").value.trim(),
    source: $("source").value.trim(),
    quality: $("quality").value,
    streamUrl: $("streamUrl").value.trim(),
    homepage: $("homepage").value.trim(),
    logo: $("logo").value.trim(),
    description: $("description").value.trim(),
    isActive: $("isActive").checked,
    isDisabled: $("isDisabled").checked,
    isRecommended: $("isRecommended").checked
  };
}

async function saveStation(event) {
  event.preventDefault();
  $("saveBtn").disabled = true;
  $("formError").textContent = "";
  try {
    const payload = formData();
    const editing = !!payload.id;
    await api("/api/admin/stations", {
      method: editing ? "PATCH" : "POST",
      body: JSON.stringify(payload)
    });
    $("stationDialog").close();
    await loadStations();
  } catch (error) {
    $("formError").textContent = error.message;
  } finally {
    $("saveBtn").disabled = false;
  }
}

async function toggleStation(id) {
  const s = state.stations.find(x => x.id === id);
  if (!s) return;
  try {
    await api("/api/admin/stations", {
      method: "PATCH",
      body: JSON.stringify({
        id: s.id, stationKey: s.station_key, name: s.name,
        language: s.language, category: s.category, country: s.country,
        countrycode: s.countrycode || "", languagecodes: s.languagecodes || "",
        source: s.source, quality: s.quality === "HD" ? "HD" : "SD", streamUrl: s.stream_url, homepage: s.homepage,
        logo: s.logo, description: s.description,
        isActive: s.is_active, isDisabled: !s.is_disabled, isRecommended: s.is_recommended
      })
    });
    await loadStations();
  } catch (error) {
    $("dashboardMessage").textContent = error.message;
  }
}

async function deleteStation(id) {
  const s = state.stations.find(x => x.id === id);
  if (!s || !confirm(`Permanently delete "${s.name}"?`)) return;
  try {
    await api(`/api/admin/stations?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadStations();
  } catch (error) {
    $("dashboardMessage").textContent = error.message;
  }
}

async function init() {
  try {
    await loadConfig();
    const { data } = await state.supabase.auth.getSession();
    state.session = data.session;
    showDashboard(!!state.session);
    if (state.session) await loadStations();

    state.supabase.auth.onAuthStateChange((_event, session) => {
      state.session = session;
      showDashboard(!!session);
      if (session) loadStations();
    });
  } catch (error) {
    $("setupNotice").classList.remove("hidden");
    $("loginError").textContent = error.message;
  }
}

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("loginError").textContent = "";
  try {
    const { data, error } = await state.supabase.auth.signInWithPassword({
      email: $("email").value.trim(),
      password: $("password").value
    });
    if (error) throw error;
    state.session = data.session;
    showDashboard(true);
    await loadStations();
  } catch (error) {
    $("loginError").textContent = error.message;
  }
});
$("logoutBtn").addEventListener("click", async () => {
  await state.supabase.auth.signOut();
  state.session = null;
  showDashboard(false);
});
$("addBtn").addEventListener("click", openNew);
$("closeDialog").addEventListener("click", () => $("stationDialog").close());
$("cancelBtn").addEventListener("click", () => $("stationDialog").close());
$("stationForm").addEventListener("submit", saveStation);
$("searchInput").addEventListener("input", renderStations);
$("statusFilter").addEventListener("change", renderStations);

init();
