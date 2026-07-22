import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  updateDoc,
  where
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { auth, db } from "./firebase-config.js";

const APP_VERSION = "1.1.0";
const DEMO_ACTIVE_KEY = "cranAgendaDemoActive";
const DEMO_DATA_KEY = "cranAgendaDemoDataV1";

const PAGE_META = {
  home: ["Portal do profissional", "Início"],
  agenda: ["Organização dos atendimentos", "Agenda"],
  patients: ["Carteira vinculada", "Meus pacientes"],
  profile: ["Dados do acesso", "Meu perfil"]
};

const state = {
  user: null,
  profile: null,
  professional: null,
  demo: false,
  currentPage: "home",
  agendaView: "day",
  selectedDate: todayISO(),
  statusFilter: "",
  data: {
    patients: [],
    care: [],
    appointments: []
  },
  loaded: {
    patients: false,
    care: false,
    appointments: false
  },
  listeners: [],
  appointmentWindow: { start: "", end: "" },
  deferredInstallPrompt: null,
  registration: null
};

const el = {
  loading: document.querySelector("#loading-screen"),
  loginView: document.querySelector("#login-view"),
  loginForm: document.querySelector("#login-form"),
  loginEmail: document.querySelector("#login-email"),
  loginPassword: document.querySelector("#login-password"),
  loginMessage: document.querySelector("#login-message"),
  togglePassword: document.querySelector("#toggle-password"),
  forgotPassword: document.querySelector("#forgot-password"),
  demoButton: document.querySelector("#demo-button"),
  appShell: document.querySelector("#app-shell"),
  pageContent: document.querySelector("#page-content"),
  pageKicker: document.querySelector("#page-kicker"),
  pageTitle: document.querySelector("#page-title"),
  desktopNav: document.querySelector("#desktop-nav"),
  mobileNav: document.querySelector("#mobile-nav"),
  profileButton: document.querySelector("#profile-button"),
  userAvatar: document.querySelector("#user-avatar"),
  userName: document.querySelector("#user-name"),
  userSpecialty: document.querySelector("#user-specialty"),
  refreshButton: document.querySelector("#refresh-button"),
  logoutSide: document.querySelector("#logout-button-side"),
  installButton: document.querySelector("#install-button"),
  installButtonSide: document.querySelector("#install-button-side"),
  demoBanner: document.querySelector("#demo-banner"),
  resetDemo: document.querySelector("#reset-demo"),
  syncStatus: document.querySelector("#sync-status"),
  dialog: document.querySelector("#app-dialog"),
  dialogForm: document.querySelector("#dialog-form"),
  dialogKicker: document.querySelector("#dialog-kicker"),
  dialogTitle: document.querySelector("#dialog-title"),
  dialogSubtitle: document.querySelector("#dialog-subtitle"),
  dialogBody: document.querySelector("#dialog-body"),
  dialogFooter: document.querySelector("#dialog-footer"),
  dialogClose: document.querySelector("#dialog-close"),
  toastContainer: document.querySelector("#toast-container"),
  updateBanner: document.querySelector("#update-banner"),
  updateButton: document.querySelector("#update-button")
};

function escapeHTML(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalize(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function onlyDigits(value = "") {
  return String(value).replace(/\D/g, "");
}

function formatPhone(value = "") {
  const digits = onlyDigits(value).slice(0, 11);
  if (!digits) return "Não informado";
  if (digits.length <= 10) {
    return digits.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d)/, "$1-$2");
  }
  return digits.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2");
}

function dateToISO(date) {
  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return adjusted.toISOString().slice(0, 10);
}

function todayISO() {
  return dateToISO(new Date());
}

function addDaysISO(baseISO, amount) {
  const date = parseISODate(baseISO);
  date.setDate(date.getDate() + amount);
  return dateToISO(date);
}

function parseISODate(value) {
  const [year, month, day] = String(value || todayISO()).split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1, 12, 0, 0, 0);
}

function dateToBR(value, options = {}) {
  if (!value) return "—";
  const date = parseISODate(value);
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: options.long ? "long" : "2-digit",
    year: options.year === false ? undefined : "numeric",
    ...(options.weekday ? { weekday: "long" } : {})
  }).format(date);
}

function shortWeekday(value) {
  return new Intl.DateTimeFormat("pt-BR", { weekday: "short" })
    .format(parseISODate(value))
    .replace(".", "")
    .toUpperCase();
}

function timestampToDate(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate();
  if (value instanceof Date) return value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatTimestamp(value) {
  const date = timestampToDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(date);
}

function appointmentDateTime(item) {
  if (!item?.data) return new Date(0);
  const [year, month, day] = item.data.split("-").map(Number);
  const [hour, minute] = String(item.horario || "00:00").split(":").map(Number);
  return new Date(year, month - 1, day, hour || 0, minute || 0, 0, 0);
}

function statusLabel(status = "agendado") {
  return ({ agendado: "Agendado", realizado: "Realizado", falta: "Falta", cancelado: "Cancelado" })[status] || status;
}

function statusBadge(status = "agendado") {
  return `<span class="status-badge ${escapeHTML(status)}">${escapeHTML(statusLabel(status))}</span>`;
}

function initials(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "PR";
  return (parts.length > 1 ? `${parts[0][0]}${parts.at(-1)[0]}` : parts[0].slice(0, 2)).toUpperCase();
}

function firstName(name = "Profissional") {
  return String(name).trim().split(/\s+/)[0] || "Profissional";
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

function weekStartISO(value) {
  const date = parseISODate(value);
  const day = date.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + offset);
  return dateToISO(date);
}

function weekDates(value) {
  const start = weekStartISO(value);
  return Array.from({ length: 7 }, (_, index) => addDaysISO(start, index));
}

function nextAppointmentForPatient(patientId) {
  const now = new Date();
  return [...state.data.appointments]
    .filter(item => item.pacienteId === patientId && item.status === "agendado" && appointmentDateTime(item) >= now)
    .sort((a, b) => appointmentDateTime(a) - appointmentDateTime(b))[0] || null;
}

function careForPatient(patientId) {
  return state.data.care.find(item => item.pacienteId === patientId && ["ativo", "alta_solicitada"].includes(item.status))
    || state.data.care.find(item => item.pacienteId === patientId)
    || null;
}

function patientById(patientId) {
  return state.data.patients.find(item => item.id === patientId) || null;
}

function appointmentById(id) {
  return state.data.appointments.find(item => item.id === id) || null;
}

function careById(id) {
  return state.data.care.find(item => item.id === id) || null;
}

function setLoading(visible, message = "Preparando sua agenda...") {
  el.loading.querySelector("p").textContent = message;
  el.loading.classList.toggle("hidden", !visible);
}

function toast(message, type = "success") {
  const item = document.createElement("div");
  item.className = `toast ${type}`;
  item.textContent = message;
  el.toastContainer.appendChild(item);
  window.setTimeout(() => item.remove(), 3600);
}

function friendlyError(error) {
  const code = String(error?.code || "");
  if (code.includes("invalid-credential")) return "E-mail ou senha incorretos.";
  if (code.includes("too-many-requests")) return "Muitas tentativas. Aguarde alguns minutos e tente novamente.";
  if (code.includes("network-request-failed")) return "Não foi possível conectar. Confira sua internet.";
  if (code.includes("permission-denied")) return "Seu acesso não possui permissão para estes dados.";
  return error?.message || "Não foi possível concluir a operação.";
}

function saveDemoData() {
  if (!state.demo) return;
  localStorage.setItem(DEMO_DATA_KEY, JSON.stringify({
    professional: state.professional,
    profile: state.profile,
    patients: state.data.patients,
    care: state.data.care,
    appointments: state.data.appointments
  }));
}

function createDemoData() {
  const today = todayISO();
  const professional = {
    id: "demo-profissional-001",
    nome: "Dra. Marina Alves",
    especialidade: "Fisioterapia",
    registro: "CREFITO 000000-F",
    email: "marina.demo@cran.local",
    telefone: "64900000000",
    horarios: "Segunda a sexta, das 07h às 13h",
    modalidades: ["Presencial", "Domiciliar"],
    ativo: true
  };
  const profile = {
    id: "demo-usuario-001",
    nome: professional.nome,
    email: professional.email,
    perfil: "profissional",
    profissionalId: professional.id,
    ativo: true
  };
  const patients = [
    ["pac-demo-01", "Ana Paula Ribeiro", "64900000001", "Fisioterapia", "Pós-operatório", "Prioritário", "Presencial", "Reabilitação após cirurgia de joelho. Evitar sobrecarga nas primeiras sessões."],
    ["pac-demo-02", "João Victor Nunes", "64900000002", "Fisioterapia", "AVC", "Urgência", "Domiciliar", "Paciente com mobilidade reduzida. Atendimento domiciliar confirmado com a família."],
    ["pac-demo-03", "Maria Helena Costa", "64900000003", "Fisioterapia", "Respiratório", "Prioritário", "Presencial", "Exercícios respiratórios e acompanhamento de saturação conforme orientação."],
    ["pac-demo-04", "Lucas Gabriel Souza", "64900000004", "Fisioterapia", "Geral", "Eletivo", "Presencial", "Dor lombar recorrente. Reforçar orientações posturais."],
    ["pac-demo-05", "Tereza Alves Ferreira", "64900000005", "Fisioterapia", "Pós-operatório", "Prioritário", "Presencial", "Pós-operatório de ombro. Amplitude ainda limitada."],
    ["pac-demo-06", "Rafael Henrique Lima", "64900000006", "Fisioterapia", "Geral", "Eletivo", "Presencial", "Fortalecimento de membros inferiores."],
    ["pac-demo-07", "Camila Martins Rocha", "64900000007", "Fisioterapia", "Respiratório", "Prioritário", "Domiciliar", "Atendimento domiciliar no período da manhã."],
    ["pac-demo-08", "José Antônio Pereira", "64900000008", "Fisioterapia", "AVC", "Prioritário", "Presencial", "Treino de marcha com apoio. Acompanhante participa das orientações."]
  ].map(([id, nome, telefone, especialidade, tipoAtendimento, classificacao, modalidade, observacoes], index) => ({
    id,
    nome,
    nomeBusca: normalize(nome),
    telefone,
    especialidade,
    tipoAtendimento,
    classificacao,
    modalidade,
    observacoes,
    status: "em_atendimento",
    profissionalId: professional.id,
    profissionalNome: professional.nome,
    dataNascimento: `19${70 + index}-0${(index % 8) + 1}-15`,
    endereco: index % 3 === 1 ? `Rua Demonstrativa, ${110 + index} — Pontalina` : "Endereço cadastrado no sistema principal"
  }));
  const care = patients.map((patient, index) => ({
    id: `atend-demo-${String(index + 1).padStart(2, "0")}`,
    pacienteId: patient.id,
    pacienteNome: patient.nome,
    telefone: patient.telefone,
    profissionalId: professional.id,
    profissionalNome: professional.nome,
    especialidade: patient.especialidade,
    tipoAtendimento: patient.tipoAtendimento,
    classificacao: patient.classificacao,
    modalidade: patient.modalidade,
    dataInicio: addDaysISO(today, -(20 + index * 3)),
    observacoesRecepcao: patient.observacoes,
    observacoesProfissional: index === 0 ? "Paciente respondeu bem aos exercícios iniciais." : "",
    status: index === 7 ? "alta_solicitada" : "ativo"
  }));
  const appt = (id, patientIndex, dayOffset, horario, status = "agendado", observacoes = "") => ({
    id,
    atendimentoId: care[patientIndex].id,
    pacienteId: patients[patientIndex].id,
    pacienteNome: patients[patientIndex].nome,
    profissionalId: professional.id,
    profissionalNome: professional.nome,
    especialidade: patients[patientIndex].especialidade,
    modalidade: patients[patientIndex].modalidade,
    data: addDaysISO(today, dayOffset),
    horario,
    duracaoMinutos: 60,
    status,
    observacoes
  });
  const appointments = [
    appt("ag-demo-01", 0, -2, "08:00", "realizado", "Boa evolução de amplitude."),
    appt("ag-demo-02", 1, -2, "10:00", "falta", "Família informou imprevisto."),
    appt("ag-demo-03", 2, -1, "07:30", "realizado", "Exercícios respiratórios realizados."),
    appt("ag-demo-04", 3, -1, "09:30", "realizado"),
    appt("ag-demo-05", 0, 0, "07:00"),
    appt("ag-demo-06", 1, 0, "08:15", "agendado", "Atendimento domiciliar."),
    appt("ag-demo-07", 2, 0, "09:30"),
    appt("ag-demo-08", 4, 0, "10:45"),
    appt("ag-demo-09", 5, 0, "12:00"),
    appt("ag-demo-10", 6, 1, "07:30", "agendado", "Atendimento domiciliar."),
    appt("ag-demo-11", 7, 1, "09:00"),
    appt("ag-demo-12", 3, 2, "08:00"),
    appt("ag-demo-13", 4, 2, "10:00"),
    appt("ag-demo-14", 5, 3, "07:30"),
    appt("ag-demo-15", 0, 5, "09:30")
  ];
  return { professional, profile, patients, care, appointments };
}

function loadDemoData(reset = false) {
  let data = null;
  if (!reset) {
    try {
      data = JSON.parse(localStorage.getItem(DEMO_DATA_KEY) || "null");
    } catch {
      data = null;
    }
  }
  if (!data?.professional || !Array.isArray(data?.patients)) data = createDemoData();
  state.demo = true;
  state.user = { uid: "demo-usuario-001", email: data.profile.email };
  state.profile = data.profile;
  state.professional = data.professional;
  state.data = {
    patients: data.patients,
    care: data.care,
    appointments: data.appointments
  };
  state.loaded = { patients: true, care: true, appointments: true };
  localStorage.setItem(DEMO_ACTIVE_KEY, "true");
  saveDemoData();
}

function clearListeners() {
  state.listeners.forEach(unsubscribe => {
    try { unsubscribe(); } catch { /* listener already closed */ }
  });
  state.listeners = [];
}

function showLogin(message = "") {
  clearListeners();
  state.demo = false;
  state.user = null;
  state.profile = null;
  state.professional = null;
  state.data = { patients: [], care: [], appointments: [] };
  el.appShell.classList.add("hidden");
  el.loginView.classList.remove("hidden");
  el.loginMessage.textContent = message;
  setLoading(false);
}

function showApp() {
  el.loginView.classList.add("hidden");
  el.appShell.classList.remove("hidden");
  el.demoBanner.classList.toggle("hidden", !state.demo);
  const name = state.professional?.nome || state.profile?.nome || "Profissional";
  el.userAvatar.textContent = initials(name);
  el.userName.textContent = name;
  el.userSpecialty.textContent = state.professional?.especialidade || "Profissional CRAN";
  setLoading(false);
  renderCurrentPage();
}

async function startDemo(reset = false) {
  state.demo = true;
  setLoading(true, "Carregando pacientes simulados...");
  await signOut(auth).catch(() => {});
  clearListeners();
  loadDemoData(reset);
  state.currentPage = "home";
  state.selectedDate = todayISO();
  showApp();
  toast("Modo demonstração carregado. Todos os dados são fictícios.");
}

async function startRealSession(user) {
  setLoading(true, "Validando seu acesso profissional...");
  const profileSnapshot = await getDoc(doc(db, "usuarios", user.uid));
  if (!profileSnapshot.exists()) throw new Error("Seu usuário não está autorizado no Sistema CRAN.");
  const profile = { id: profileSnapshot.id, ...profileSnapshot.data() };
  if (profile.ativo === false) throw new Error("Seu acesso está inativo. Procure a administração do CRAN.");
  if (profile.perfil !== "profissional" || !profile.profissionalId) {
    throw new Error("Este portal é exclusivo para usuários vinculados a profissionais.");
  }
  const professionalSnapshot = await getDoc(doc(db, "profissionais", profile.profissionalId));
  if (!professionalSnapshot.exists()) throw new Error("O cadastro profissional vinculado não foi encontrado.");
  const professional = { id: professionalSnapshot.id, ...professionalSnapshot.data() };
  if (professional.ativo === false) throw new Error("Seu cadastro profissional está inativo.");

  state.demo = false;
  localStorage.removeItem(DEMO_ACTIVE_KEY);
  state.user = user;
  state.profile = profile;
  state.professional = professional;
  state.loaded = { patients: false, care: false, appointments: false };
  state.data = { patients: [], care: [], appointments: [] };
  showApp();
  await startRealListeners(true);
}

async function startRealListeners(force = false) {
  clearListeners();
  const professionalId = state.profile.profissionalId;
  state.loaded = { patients: false, care: false, appointments: false };
  updateSyncStatus();

  try {
    const [patientsSnapshot, careSnapshot] = await Promise.all([
      getDocs(query(collection(db, "pacientes"), where("profissionalId", "==", professionalId))),
      getDocs(query(collection(db, "atendimentos"), where("profissionalId", "==", professionalId), where("status", "in", ["ativo", "alta_solicitada"])))
    ]);
    state.data.patients = patientsSnapshot.docs.map(item => ({ id: item.id, ...item.data() }));
    state.data.care = careSnapshot.docs.map(item => ({ id: item.id, ...item.data() }));
    state.loaded.patients = true;
    state.loaded.care = true;
    await ensureAppointmentWindow(state.selectedDate, force);
  } catch (error) {
    state.loaded.patients = true;
    state.loaded.care = true;
    state.loaded.appointments = true;
    updateSyncStatus(true);
    toast(friendlyError(error), "error");
    renderCurrentPage();
  }
}

function appointmentWindowFor(dateISO) {
  const base = parseISODate(dateISO || todayISO());
  const start = new Date(base.getFullYear(), base.getMonth(), 1, 12);
  start.setDate(start.getDate() - 31);
  const end = new Date(base.getFullYear(), base.getMonth() + 1, 0, 12);
  end.setDate(end.getDate() + 62);
  return { start: dateToISO(start), end: dateToISO(end) };
}

async function ensureAppointmentWindow(dateISO, force = false) {
  if (state.demo) return;
  const desired = appointmentWindowFor(dateISO);
  const inside = state.appointmentWindow.start
    && dateISO >= state.appointmentWindow.start
    && dateISO <= state.appointmentWindow.end;
  if (!force && inside) return;

  clearListeners();
  state.appointmentWindow = desired;
  state.loaded.appointments = false;
  renderCurrentPage();
  const professionalId = state.profile.profissionalId;
  const sourceQuery = query(
    collection(db, "agendamentos"),
    where("profissionalId", "==", professionalId),
    where("data", ">=", desired.start),
    where("data", "<=", desired.end),
    orderBy("data", "asc"),
    orderBy("horario", "asc")
  );

  const unsubscribe = onSnapshot(sourceQuery, snapshot => {
    state.data.appointments = snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
    state.loaded.appointments = true;
    updateSyncStatus();
    renderCurrentPage();
  }, error => {
    state.loaded.appointments = true;
    updateSyncStatus(true);
    toast(friendlyError(error), "error");
    renderCurrentPage();
  });
  state.listeners.push(unsubscribe);
}



function updateSyncStatus(hasError = false) {
  const offline = !navigator.onLine || hasError;
  el.syncStatus.classList.toggle("offline", offline);
  el.syncStatus.querySelector("strong").textContent = offline ? "Sem conexão" : "Sincronizado";
}

function loadingDataHTML() {
  return `<div class="panel"><div class="empty-state"><div class="loading-ring"></div><h3>Sincronizando sua agenda</h3><p>Buscando pacientes e atendimentos vinculados.</p></div></div>`;
}

function emptyHTML(title, text, icon = "▦") {
  return `<div class="empty-state"><div class="empty-icon">${icon}</div><h3>${escapeHTML(title)}</h3><p>${escapeHTML(text)}</p></div>`;
}

function navigate(page) {
  if (!PAGE_META[page]) return;
  state.currentPage = page;
  renderCurrentPage();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateNavigation() {
  const [kicker, title] = PAGE_META[state.currentPage];
  el.pageKicker.textContent = kicker;
  el.pageTitle.textContent = title;
  document.querySelectorAll("[data-page]").forEach(button => {
    button.classList.toggle("active", button.dataset.page === state.currentPage);
  });
}

function renderCurrentPage() {
  if (el.appShell.classList.contains("hidden")) return;
  updateNavigation();
  if (!Object.values(state.loaded).every(Boolean)) {
    el.pageContent.innerHTML = loadingDataHTML();
    return;
  }
  const renderers = {
    home: renderHome,
    agenda: renderAgenda,
    patients: renderPatients,
    profile: renderProfile
  };
  (renderers[state.currentPage] || renderHome)();
}

function appointmentsForDate(date) {
  return state.data.appointments
    .filter(item => item.data === date)
    .filter(item => !state.statusFilter || item.status === state.statusFilter)
    .sort((a, b) => String(a.horario || "").localeCompare(String(b.horario || "")));
}

function nextProfessionalAppointment() {
  const now = new Date();
  return [...state.data.appointments]
    .filter(item => item.status === "agendado" && appointmentDateTime(item) >= now)
    .sort((a, b) => appointmentDateTime(a) - appointmentDateTime(b))[0] || null;
}

function agendaListHTML(items, compact = false) {
  if (!items.length) return emptyHTML("Agenda livre", "Nenhum atendimento encontrado para este período.", "✓");
  return `<div class="agenda-list">${items.map(item => {
    const patient = patientById(item.pacienteId);
    const subtitle = [item.modalidade || patient?.modalidade, patient?.tipoAtendimento || item.especialidade].filter(Boolean).join(" · ");
    return `<article class="agenda-item ${escapeHTML(item.status || "agendado")}">
      <div class="agenda-time"><strong>${escapeHTML(item.horario || "—")}</strong><span>${Number(item.duracaoMinutos || 60)} MIN</span></div>
      <div class="agenda-info"><strong>${escapeHTML(item.pacienteNome || patient?.nome || "Paciente")}</strong><span>${escapeHTML(subtitle || "Atendimento")}</span>${!compact && item.observacoes ? `<span>${escapeHTML(item.observacoes)}</span>` : ""}</div>
      <div class="agenda-actions">${statusBadge(item.status)}<button class="open-button" type="button" data-appointment-id="${escapeHTML(item.id)}" aria-label="Abrir atendimento">›</button></div>
    </article>`;
  }).join("")}</div>`;
}

function renderHome() {
  const today = todayISO();
  const todayItems = appointmentsForDate(today);
  const next = nextProfessionalAppointment();
  const scheduledToday = todayItems.filter(item => item.status === "agendado").length;
  const doneToday = todayItems.filter(item => item.status === "realizado").length;
  const missedToday = todayItems.filter(item => item.status === "falta").length;
  const activePatients = state.data.care.filter(item => ["ativo", "alta_solicitada"].includes(item.status)).length || state.data.patients.length;
  const name = firstName(state.professional?.nome || state.profile?.nome);

  el.pageContent.innerHTML = `
    <section class="welcome-card">
      <div>
        <span class="eyebrow">${escapeHTML(dateToBR(today, { long: true, weekday: true }))}</span>
        <h2>${greeting()}, ${escapeHTML(name)}.</h2>
        <p>${scheduledToday ? `Você ainda possui ${scheduledToday} ${scheduledToday === 1 ? "atendimento agendado" : "atendimentos agendados"} para hoje.` : "Sua agenda de hoje está concluída ou sem novos horários."}</p>
      </div>
      <div class="next-appointment">
        <span>Próximo atendimento</span>
        ${next ? `<strong>${escapeHTML(next.pacienteNome)}</strong><p>${escapeHTML(next.modalidade || "Presencial")} · ${escapeHTML(next.data === today ? "Hoje" : dateToBR(next.data))}</p><time>${escapeHTML(next.horario)}</time>` : `<strong>Agenda livre</strong><p>Não há outro atendimento futuro cadastrado.</p><time>—</time>`}
      </div>
    </section>

    <section class="summary-grid">
      <article class="summary-card"><div class="summary-icon">▦</div><strong>${todayItems.length}</strong><span>Horários de hoje</span></article>
      <article class="summary-card success"><div class="summary-icon">✓</div><strong>${doneToday}</strong><span>Realizados hoje</span></article>
      <article class="summary-card warning"><div class="summary-icon">!</div><strong>${missedToday}</strong><span>Faltas hoje</span></article>
      <article class="summary-card"><div class="summary-icon">♙</div><strong>${activePatients}</strong><span>Pacientes vinculados</span></article>
    </section>

    <section class="section-grid">
      <div class="panel">
        <header class="panel-header"><div><h3>Agenda de hoje</h3><p>${escapeHTML(dateToBR(today, { long: true, weekday: true }))}</p></div><button type="button" data-go="agenda">Ver agenda completa</button></header>
        ${agendaListHTML(todayItems)}
      </div>
      <div class="panel">
        <header class="panel-header"><div><h3>Acesso rápido</h3><p>Ações mais usadas no dia</p></div></header>
        <div class="panel-body quick-actions">
          <button class="quick-action" type="button" data-go="agenda"><span>▦</span><div><strong>Abrir agenda semanal</strong><small>Veja todos os horários da semana</small></div></button>
          <button class="quick-action" type="button" data-go="patients"><span>♙</span><div><strong>Consultar pacientes</strong><small>Contatos, observações e próximos horários</small></div></button>
          <button class="quick-action" type="button" data-first-pending><span>✓</span><div><strong>Registrar atendimento</strong><small>Abrir o próximo paciente agendado</small></div></button>
        </div>
      </div>
    </section>`;

  bindCommonPageEvents();
  document.querySelector("[data-first-pending]")?.addEventListener("click", () => {
    const pending = todayItems.find(item => item.status === "agendado") || next;
    if (pending) openAppointmentDialog(pending);
    else toast("Não há atendimento pendente para abrir.", "error");
  });
}

function renderAgenda() {
  const date = state.selectedDate;
  const dayItems = appointmentsForDate(date);
  const week = weekDates(date);
  const weekEnd = week.at(-1);
  const dateTitle = state.agendaView === "day"
    ? dateToBR(date, { long: true, weekday: true })
    : `${dateToBR(week[0], { year: false })} a ${dateToBR(weekEnd)}`;

  el.pageContent.innerHTML = `
    <div class="page-toolbar">
      <div class="date-navigation">
        <button type="button" data-date-nav="prev" aria-label="Período anterior">‹</button>
        <strong>${escapeHTML(dateTitle)}</strong>
        <button type="button" data-date-nav="next" aria-label="Próximo período">›</button>
        <button type="button" data-date-nav="today">Hoje</button>
      </div>
      <div class="segmented">
        <button type="button" data-agenda-view="day" class="${state.agendaView === "day" ? "active" : ""}">Dia</button>
        <button type="button" data-agenda-view="week" class="${state.agendaView === "week" ? "active" : ""}">Semana</button>
      </div>
    </div>
    <div class="page-toolbar">
      <div class="filters">
        <select id="agenda-status-filter" aria-label="Filtrar por situação">
          <option value="">Todas as situações</option>
          <option value="agendado" ${state.statusFilter === "agendado" ? "selected" : ""}>Agendados</option>
          <option value="realizado" ${state.statusFilter === "realizado" ? "selected" : ""}>Realizados</option>
          <option value="falta" ${state.statusFilter === "falta" ? "selected" : ""}>Faltas</option>
          <option value="cancelado" ${state.statusFilter === "cancelado" ? "selected" : ""}>Cancelados</option>
        </select>
      </div>
      <span class="status-badge">${state.agendaView === "day" ? `${dayItems.length} horário(s)` : `${state.data.appointments.filter(item => week.includes(item.data) && (!state.statusFilter || item.status === state.statusFilter)).length} horário(s) na semana`}</span>
    </div>
    ${state.agendaView === "day" ? `<div class="panel">${agendaListHTML(dayItems)}</div>` : weekAgendaHTML(week)}
  `;

  document.querySelectorAll("[data-date-nav]").forEach(button => button.addEventListener("click", async () => {
    const action = button.dataset.dateNav;
    if (action === "today") state.selectedDate = todayISO();
    else state.selectedDate = addDaysISO(state.selectedDate, action === "prev" ? (state.agendaView === "week" ? -7 : -1) : (state.agendaView === "week" ? 7 : 1));
    await ensureAppointmentWindow(state.selectedDate);
    renderAgenda();
  }));
  document.querySelectorAll("[data-agenda-view]").forEach(button => button.addEventListener("click", () => {
    state.agendaView = button.dataset.agendaView;
    renderAgenda();
  }));
  document.querySelector("#agenda-status-filter")?.addEventListener("change", event => {
    state.statusFilter = event.target.value;
    renderAgenda();
  });
  bindAppointmentButtons();
}

function weekAgendaHTML(week) {
  return `<div class="week-grid">${week.map(date => {
    const items = appointmentsForDate(date);
    return `<section class="week-day ${date === todayISO() ? "today" : ""}">
      <header class="week-day-header"><span>${escapeHTML(shortWeekday(date))}</span><strong>${escapeHTML(String(parseISODate(date).getDate()).padStart(2, "0"))}</strong></header>
      <div class="week-day-list">
        ${items.length ? items.map(item => `<button class="week-appointment ${escapeHTML(item.status || "agendado")}" type="button" data-appointment-id="${escapeHTML(item.id)}"><time>${escapeHTML(item.horario || "—")}</time><strong>${escapeHTML(item.pacienteNome)}</strong><small>${escapeHTML(statusLabel(item.status))}</small></button>`).join("") : `<div class="empty-state"><p>Sem horários</p></div>`}
      </div>
    </section>`;
  }).join("")}</div>`;
}

function renderPatients(searchTerm = "") {
  const term = normalize(searchTerm);
  const items = [...state.data.patients]
    .filter(patient => patient.profissionalId === state.profile.profissionalId || state.demo)
    .filter(patient => !term || normalize(`${patient.nome} ${patient.telefone} ${patient.tipoAtendimento} ${patient.classificacao}`).includes(term))
    .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));

  el.pageContent.innerHTML = `
    <div class="page-toolbar">
      <div class="filters"><input id="patient-search" type="search" placeholder="Buscar paciente, telefone ou atendimento" value="${escapeHTML(searchTerm)}"></div>
      <span class="status-badge">${items.length} paciente(s)</span>
    </div>
    ${items.length ? `<div class="patient-grid">${items.map(patientCardHTML).join("")}</div>` : `<div class="panel">${emptyHTML("Nenhum paciente encontrado", "Altere o termo da pesquisa ou aguarde uma atribuição da recepção.", "♙")}</div>`}
  `;

  const search = document.querySelector("#patient-search");
  search?.addEventListener("input", event => {
    const value = event.target.value;
    renderPatients(value);
    requestAnimationFrame(() => {
      const nextInput = document.querySelector("#patient-search");
      nextInput?.focus();
      nextInput?.setSelectionRange(value.length, value.length);
    });
  });
  document.querySelectorAll("[data-patient-id]").forEach(button => button.addEventListener("click", () => openPatientDialog(patientById(button.dataset.patientId))));
}

function patientCardHTML(patient) {
  const care = careForPatient(patient.id);
  const next = nextAppointmentForPatient(patient.id);
  const phone = patient.telefone || care?.telefone || "";
  const whatsApp = onlyDigits(phone) ? `https://wa.me/55${onlyDigits(phone)}` : "";
  return `<article class="patient-card">
    <header class="patient-card-header"><div class="patient-avatar">${escapeHTML(initials(patient.nome))}</div><div><strong>${escapeHTML(patient.nome)}</strong><span>${escapeHTML(patient.tipoAtendimento || patient.especialidade || "Atendimento")}</span></div></header>
    <div class="patient-meta"><div><span>Classificação</span><strong>${escapeHTML(patient.classificacao || care?.classificacao || "—")}</strong></div><div><span>Modalidade</span><strong>${escapeHTML(patient.modalidade || care?.modalidade || "Presencial")}</strong></div></div>
    <div class="patient-next">${next ? `<strong>Próximo:</strong> ${escapeHTML(dateToBR(next.data))} às ${escapeHTML(next.horario)}` : "Sem próximo agendamento"}</div>
    <div class="patient-actions"><button type="button" data-patient-id="${escapeHTML(patient.id)}">Ver detalhes</button>${whatsApp ? `<button class="whatsapp" type="button" onclick="window.open('${whatsApp}', '_blank', 'noopener')">WhatsApp</button>` : `<button class="whatsapp" type="button" disabled>Sem telefone</button>`}</div>
  </article>`;
}

function renderProfile() {
  const professional = state.professional || {};
  const profile = state.profile || {};
  el.pageContent.innerHTML = `
    <div class="profile-layout">
      <section class="panel profile-card">
        <div class="profile-large-avatar">${escapeHTML(initials(professional.nome || profile.nome))}</div>
        <h2>${escapeHTML(professional.nome || profile.nome || "Profissional")}</h2>
        <p>${escapeHTML(professional.especialidade || "Profissional CRAN")}</p>
        <div class="profile-data">
          <div><span>Registro profissional</span><strong>${escapeHTML(professional.registro || "Não informado")}</strong></div>
          <div><span>E-mail de acesso</span><strong>${escapeHTML(profile.email || professional.email || "—")}</strong></div>
          <div><span>Telefone</span><strong>${escapeHTML(formatPhone(professional.telefone))}</strong></div>
          <div><span>Modalidades</span><strong>${escapeHTML((professional.modalidades || []).join(", ") || "Presencial")}</strong></div>
          <div><span>Horários informados</span><strong>${escapeHTML(professional.horarios || "Não informados")}</strong></div>
        </div>
      </section>
      <div class="info-stack">
        <section class="panel info-card">
          <h3>Instalar como aplicativo</h3>
          <p>Instale a Agenda CRAN para abrir em tela cheia, ter acesso rápido pelo ícone e receber atualizações automáticas.</p>
          <ul class="info-list"><li>No Android ou computador, use o botão abaixo.</li><li>No iPhone, abra o menu Compartilhar e toque em “Adicionar à Tela de Início”.</li></ul>
          <button class="primary-button" type="button" data-install-profile ${state.deferredInstallPrompt ? "" : "disabled"}>Instalar Agenda CRAN</button>
        </section>
        <section class="panel info-card">
          <h3>Sobre seus dados</h3>
          <p>Este portal apresenta somente pacientes e agendamentos vinculados ao seu cadastro profissional. A fila de espera, o arquivo morto, os usuários e os relatórios administrativos permanecem restritos ao sistema principal.</p>
        </section>
        <section class="panel info-card">
          <h3>Versão do aplicativo</h3>
          <p>Agenda CRAN Profissional v${APP_VERSION}${state.demo ? " · modo demonstração" : " · conectado ao Firebase cran2026"}.</p>
        </section>
      </div>
    </div>`;
  document.querySelector("[data-install-profile]")?.addEventListener("click", installApp);
}

function bindCommonPageEvents() {
  document.querySelectorAll("[data-go]").forEach(button => button.addEventListener("click", () => navigate(button.dataset.go)));
  bindAppointmentButtons();
}

function bindAppointmentButtons() {
  document.querySelectorAll("[data-appointment-id]").forEach(button => button.addEventListener("click", () => {
    const item = appointmentById(button.dataset.appointmentId);
    if (item) openAppointmentDialog(item);
  }));
}

function openDialog({ kicker = "Atendimento", title, subtitle = "", body = "", footer = "" }) {
  el.dialogKicker.textContent = kicker;
  el.dialogTitle.textContent = title;
  el.dialogSubtitle.textContent = subtitle;
  el.dialogBody.innerHTML = body;
  el.dialogFooter.innerHTML = footer;
  if (!el.dialog.open) el.dialog.showModal();
}

function closeDialog() {
  if (el.dialog.open) el.dialog.close();
}

function openAppointmentDialog(item) {
  const patient = patientById(item.pacienteId);
  const care = careById(item.atendimentoId) || careForPatient(item.pacienteId);
  openDialog({
    kicker: "Atendimento agendado",
    title: item.pacienteNome || patient?.nome || "Paciente",
    subtitle: `${dateToBR(item.data, { long: true, weekday: true })} às ${item.horario || "—"}`,
    body: `<div class="detail-grid">
      <div class="detail-box"><span>Situação</span><strong>${escapeHTML(statusLabel(item.status))}</strong></div>
      <div class="detail-box"><span>Duração</span><strong>${Number(item.duracaoMinutos || 60)} minutos</strong></div>
      <div class="detail-box"><span>Modalidade</span><strong>${escapeHTML(item.modalidade || patient?.modalidade || "Presencial")}</strong></div>
      <div class="detail-box"><span>Classificação</span><strong>${escapeHTML(patient?.classificacao || care?.classificacao || "—")}</strong></div>
      <div class="detail-box span-2"><span>Observação da recepção</span><p>${escapeHTML(care?.observacoesRecepcao || patient?.observacoes || "Sem observações da recepção.")}</p></div>
      <div class="detail-box span-2"><span>Observação deste horário</span><p>${escapeHTML(item.observacoes || "Nenhuma observação registrada.")}</p></div>
    </div>
    <div class="action-form"><span class="action-form-title">Registro do atendimento</span><label>Observação<textarea id="appointment-note" placeholder="Registre uma observação breve sobre o horário...">${escapeHTML(item.observacoes || "")}</textarea></label></div>`,
    footer: `<button type="button" data-dialog-action="close">Fechar</button>
      <button type="button" class="warning" data-dialog-action="falta">Falta</button>
      <button type="button" class="danger" data-dialog-action="cancelado">Cancelar</button>
      <button type="button" data-dialog-action="save-note">Salvar observação</button>
      <button type="button" class="success" data-dialog-action="realizado">Marcar realizado</button>`
  });

  el.dialogFooter.querySelectorAll("[data-dialog-action]").forEach(button => button.addEventListener("click", async () => {
    const action = button.dataset.dialogAction;
    if (action === "close") return closeDialog();
    const note = document.querySelector("#appointment-note")?.value.trim() || "";
    if (action === "cancelado" && !note) {
      toast("Informe o motivo do cancelamento na observação.", "error");
      return;
    }
    button.disabled = true;
    try {
      await updateAppointment(item, action === "save-note" ? item.status : action, note);
      closeDialog();
    } catch (error) {
      toast(friendlyError(error), "error");
      button.disabled = false;
    }
  }));
}

async function updateAppointment(item, status, note) {
  if (!item) throw new Error("Agendamento não encontrado.");
  const previousStatus = item.status;
  if (state.demo) {
    const target = appointmentById(item.id);
    target.status = status;
    target.observacoes = note;
    target.atualizadoEm = new Date().toISOString();
    target.atualizadoPor = state.user.uid;
    saveDemoData();
    toast(status === previousStatus ? "Observação salva." : `Atendimento marcado como ${statusLabel(status).toLowerCase()}.`);
    renderCurrentPage();
    return;
  }
  await updateDoc(doc(db, "agendamentos", item.id), {
    status,
    observacoes: note,
    atualizadoEm: serverTimestamp(),
    atualizadoPor: state.user.uid
  });
  const local = appointmentById(item.id);
  if (local) { local.status = status; local.observacoes = note; }
  toast(status === previousStatus ? "Observação salva." : `Atendimento marcado como ${statusLabel(status).toLowerCase()}.`);
}

function openPatientDialog(patient) {
  if (!patient) return;
  const care = careForPatient(patient.id);
  const appointments = state.data.appointments
    .filter(item => item.pacienteId === patient.id)
    .sort((a, b) => appointmentDateTime(b) - appointmentDateTime(a));
  const next = nextAppointmentForPatient(patient.id);
  const phone = patient.telefone || care?.telefone || "";
  const whatsApp = onlyDigits(phone) ? `https://wa.me/55${onlyDigits(phone)}` : "";

  openDialog({
    kicker: "Paciente vinculado",
    title: patient.nome,
    subtitle: `${patient.tipoAtendimento || care?.tipoAtendimento || patient.especialidade || "Atendimento"} · ${patient.modalidade || care?.modalidade || "Presencial"}`,
    body: `<div class="detail-grid">
      <div class="detail-box"><span>Telefone</span><strong>${escapeHTML(formatPhone(phone))}</strong></div>
      <div class="detail-box"><span>Classificação</span><strong>${escapeHTML(patient.classificacao || care?.classificacao || "—")}</strong></div>
      <div class="detail-box span-2"><span>Endereço</span><p>${escapeHTML(patient.endereco || "Não informado")}</p></div>
      <div class="detail-box span-2"><span>Orientações da recepção</span><p>${escapeHTML(care?.observacoesRecepcao || patient.observacoes || "Sem observações cadastradas.")}</p></div>
      <div class="detail-box span-2"><span>Minhas observações</span><p>${escapeHTML(care?.observacoesProfissional || "Nenhuma observação profissional registrada.")}</p></div>
      <div class="detail-box span-2"><span>Próximo atendimento</span><strong>${next ? `${dateToBR(next.data)} às ${next.horario}` : "Não agendado"}</strong></div>
      <div class="detail-box span-2"><span>Últimos horários</span><p>${appointments.slice(0, 5).map(item => `${dateToBR(item.data)} ${item.horario} — ${statusLabel(item.status)}`).join("<br>") || "Nenhum histórico encontrado."}</p></div>
    </div>
    <div class="action-form"><span class="action-form-title">Observação profissional / solicitação de alta</span><label>Registro<textarea id="patient-professional-note" placeholder="Descreva evolução, orientação ou justificativa...">${escapeHTML(care?.observacoesProfissional || "")}</textarea></label></div>`,
    footer: `<button type="button" data-patient-action="close">Fechar</button>${whatsApp ? `<button type="button" data-patient-action="whatsapp">WhatsApp</button>` : ""}<button type="button" data-patient-action="save">Salvar observação</button><button type="button" class="warning" data-patient-action="discharge" ${care?.status === "alta_solicitada" ? "disabled" : ""}>${care?.status === "alta_solicitada" ? "Alta já solicitada" : "Solicitar alta"}</button>`
  });

  el.dialogFooter.querySelectorAll("[data-patient-action]").forEach(button => button.addEventListener("click", async () => {
    const action = button.dataset.patientAction;
    if (action === "close") return closeDialog();
    if (action === "whatsapp") {
      window.open(whatsApp, "_blank", "noopener");
      return;
    }
    const note = document.querySelector("#patient-professional-note")?.value.trim() || "";
    if (!care) {
      toast("Não foi encontrado atendimento ativo para este paciente.", "error");
      return;
    }
    if (action === "discharge" && !note) {
      toast("Informe uma justificativa para solicitar a alta.", "error");
      return;
    }
    button.disabled = true;
    try {
      await updateCare(care, note, action === "discharge");
      closeDialog();
    } catch (error) {
      toast(friendlyError(error), "error");
      button.disabled = false;
    }
  }));
}

async function updateCare(care, note, requestDischarge = false) {
  const status = requestDischarge ? "alta_solicitada" : care.status;
  const evolution = {
    tipo: requestDischarge ? "solicitacao_alta" : "observacao",
    observacao: note,
    data: new Date().toISOString(),
    usuarioUid: state.user.uid
  };
  if (state.demo) {
    const target = careById(care.id);
    target.status = status;
    target.observacoesProfissional = note;
    target.ultimaEvolucao = evolution;
    target.atualizadoEm = new Date().toISOString();
    target.atualizadoPor = state.user.uid;
    saveDemoData();
    toast(requestDischarge ? "Solicitação de alta enviada à recepção." : "Observação profissional salva.");
    renderCurrentPage();
    return;
  }
  await updateDoc(doc(db, "atendimentos", care.id), {
    status,
    observacoesProfissional: note,
    ultimaEvolucao: evolution,
    atualizadoEm: serverTimestamp(),
    atualizadoPor: state.user.uid
  });
  const local = careById(care.id);
  if (local) {
    local.status = status;
    local.observacoesProfissional = note;
    local.ultimaEvolucao = evolution;
  }
  toast(requestDischarge ? "Solicitação de alta enviada à recepção." : "Observação profissional salva.");
  renderCurrentPage();
}

async function installApp() {
  if (!state.deferredInstallPrompt) {
    toast("Use o menu do navegador e escolha instalar ou adicionar à tela inicial.", "error");
    return;
  }
  state.deferredInstallPrompt.prompt();
  await state.deferredInstallPrompt.userChoice;
  state.deferredInstallPrompt = null;
  updateInstallButtons();
}

function updateInstallButtons() {
  const available = Boolean(state.deferredInstallPrompt);
  el.installButton.classList.toggle("hidden", !available);
  el.installButtonSide.classList.toggle("hidden", !available);
  const profileInstall = document.querySelector("[data-install-profile]");
  if (profileInstall) profileInstall.disabled = !available;
}

async function logout() {
  clearListeners();
  if (state.demo) {
    localStorage.removeItem(DEMO_ACTIVE_KEY);
    showLogin();
    return;
  }
  await signOut(auth);
}

function bindGlobalEvents() {
  el.loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    const email = el.loginEmail.value.trim().toLowerCase();
    const password = el.loginPassword.value;
    if (!email || !password) {
      el.loginMessage.textContent = "Informe o e-mail e a senha.";
      return;
    }
    el.loginMessage.textContent = "Entrando...";
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
      el.loginMessage.textContent = friendlyError(error);
    }
  });

  el.togglePassword.addEventListener("click", () => {
    const visible = el.loginPassword.type === "text";
    el.loginPassword.type = visible ? "password" : "text";
    el.togglePassword.textContent = visible ? "👁" : "🙈";
  });

  el.forgotPassword.addEventListener("click", async () => {
    const email = el.loginEmail.value.trim().toLowerCase();
    if (!email) {
      el.loginMessage.textContent = "Digite seu e-mail para receber a redefinição de senha.";
      el.loginEmail.focus();
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email);
      el.loginMessage.textContent = "E-mail de redefinição enviado.";
    } catch (error) {
      el.loginMessage.textContent = friendlyError(error);
    }
  });

  el.demoButton.addEventListener("click", () => startDemo(false));
  el.resetDemo.addEventListener("click", () => startDemo(true));
  el.logoutSide.addEventListener("click", logout);
  el.refreshButton.addEventListener("click", () => {
    if (state.demo) {
      renderCurrentPage();
      toast("Dados demonstrativos atualizados na tela.");
    } else {
      startRealListeners(true);
      toast("Dados profissionais e período da agenda atualizados.");
    }
  });
  el.installButton.addEventListener("click", installApp);
  el.installButtonSide.addEventListener("click", installApp);
  el.profileButton.addEventListener("click", () => navigate("profile"));
  el.desktopNav.addEventListener("click", event => {
    const button = event.target.closest("[data-page]");
    if (button) navigate(button.dataset.page);
  });
  el.mobileNav.addEventListener("click", event => {
    const button = event.target.closest("[data-page]");
    if (button) navigate(button.dataset.page);
  });
  el.dialogClose.addEventListener("click", closeDialog);
  el.dialog.addEventListener("click", event => {
    if (event.target === el.dialog) closeDialog();
  });
  window.addEventListener("online", () => updateSyncStatus());
  window.addEventListener("offline", () => updateSyncStatus());
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    state.deferredInstallPrompt = event;
    updateInstallButtons();
  });
  window.addEventListener("appinstalled", () => {
    state.deferredInstallPrompt = null;
    updateInstallButtons();
    toast("Agenda CRAN instalada com sucesso.");
  });
  el.updateButton.addEventListener("click", () => window.location.reload());
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  try {
    state.registration = await navigator.serviceWorker.register("./sw.js?v=1.1.0");
    state.registration.addEventListener("updatefound", () => {
      const worker = state.registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
          el.updateBanner.classList.remove("hidden");
        }
      });
    });
  } catch (error) {
    console.warn("Service Worker não registrado:", error);
  }
}

async function checkVersion() {
  try {
    const response = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
    const data = await response.json();
    if (data.version && data.version !== APP_VERSION) el.updateBanner.classList.remove("hidden");
  } catch {
    // O portal continua funcionando mesmo sem a verificação de versão.
  }
}

bindGlobalEvents();
registerServiceWorker();
checkVersion();
updateSyncStatus();

onAuthStateChanged(auth, async user => {
  if (state.demo) return;
  if (!user) {
    showLogin();
    return;
  }
  try {
    await startRealSession(user);
  } catch (error) {
    await signOut(auth).catch(() => {});
    showLogin(friendlyError(error));
  }
});

if (localStorage.getItem(DEMO_ACTIVE_KEY) === "true") {
  startDemo(false);
}
