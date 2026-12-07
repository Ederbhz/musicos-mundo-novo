import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config.js";

const elements = {
  notice: document.querySelector("#notice"),
  setupPanel: document.querySelector("#setup-panel"),
  authPanel: document.querySelector("#auth-panel"),
  dashboard: document.querySelector("#dashboard"),
  signOutButton: document.querySelector("#sign-out-button"),
  loginTab: document.querySelector("#login-tab"),
  signupTab: document.querySelector("#signup-tab"),
  loginForm: document.querySelector("#login-form"),
  signupForm: document.querySelector("#signup-form"),
  welcomeTitle: document.querySelector("#welcome-title"),
  roleLabel: document.querySelector("#role-label"),
  coordinatorPanel: document.querySelector("#coordinator-panel"),
  eventForm: document.querySelector("#event-form"),
  membersList: document.querySelector("#members-list"),
  refreshButton: document.querySelector("#refresh-button"),
  eventsList: document.querySelector("#events-list"),
};

let supabase;
let currentUser;
let currentProfile;
let musicians = [];

function showNotice(message, type = "info") {
  elements.notice.textContent = message;
  elements.notice.className = `notice${type === "info" ? "" : ` ${type}`}`;
  elements.notice.hidden = false;
}

function clearNotice() {
  elements.notice.hidden = true;
  elements.notice.textContent = "";
  elements.notice.className = "notice";
}

function throwOnError(result) {
  if (result.error) {
    throw result.error;
  }
  return result.data;
}

function showAuthPanel() {
  elements.setupPanel.hidden = true;
  elements.authPanel.hidden = false;
  elements.dashboard.hidden = true;
  elements.signOutButton.hidden = true;
}

function showLoginForm() {
  elements.loginForm.hidden = false;
  elements.signupForm.hidden = true;
  elements.loginTab.classList.add("active");
  elements.signupTab.classList.remove("active");
  elements.loginTab.setAttribute("aria-selected", "true");
  elements.signupTab.setAttribute("aria-selected", "false");
}

function showSignupForm() {
  elements.loginForm.hidden = true;
  elements.signupForm.hidden = false;
  elements.loginTab.classList.remove("active");
  elements.signupTab.classList.add("active");
  elements.loginTab.setAttribute("aria-selected", "false");
  elements.signupTab.setAttribute("aria-selected", "true");
}

function makeButton(label, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

function responseLabel(response) {
  const labels = {
    pending: "Aguardando resposta",
    confirmed: "Confirmado",
    declined: "Não poderá ir",
  };
  const label = document.createElement("span");
  label.className = `response-label ${response}`;
  label.textContent = labels[response] || "Aguardando resposta";
  return label;
}

function formatEventDate(value) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "full",
    timeStyle: "short",
  }).format(new Date(value));
}

function makeAssignmentRow(assignment) {
  const item = document.createElement("li");
  item.className = "assignment";

  const copy = document.createElement("div");
  copy.className = "assignment-copy";
  const role = document.createElement("strong");
  role.textContent = assignment.function_name;
  const musician = assignment.musician || {};
  const person = document.createElement("span");
  person.textContent = [musician.full_name, musician.instrument].filter(Boolean).join(" · ");
  copy.append(role, person);
  item.append(copy);

  const actions = document.createElement("div");
  actions.className = "assignment-actions";
  if (currentProfile.role === "coordinator") {
    actions.append(responseLabel(assignment.response));
    actions.append(
      makeButton("Remover", "button button-small button-danger", async () => {
        if (!window.confirm("Remover esta pessoa da escala deste evento?")) {
          return;
        }
        try {
          throwOnError(await supabase.from("assignments").delete().eq("id", assignment.id));
          await loadDashboard();
          showNotice("Pessoa removida da escala.", "success");
        } catch (error) {
          showNotice(`Não foi possível remover a escala: ${error.message}`, "error");
        }
      }),
    );
  } else if (assignment.musician_id === currentUser.id) {
    actions.append(
      makeButton(
        "Confirmar",
        `button button-small${assignment.response === "confirmed" ? " is-confirmed" : ""}`,
        () => updateResponse(assignment.id, "confirmed"),
      ),
      makeButton(
        "Não poderei ir",
        `button button-small${assignment.response === "declined" ? " is-declined" : ""}`,
        () => updateResponse(assignment.id, "declined"),
      ),
    );
  } else {
    actions.append(responseLabel(assignment.response));
  }
  item.append(actions);
  return item;
}

async function updateResponse(assignmentId, response) {
  try {
    throwOnError(
      await supabase.from("assignments").update({ response }).eq("id", assignmentId),
    );
    await loadDashboard();
    showNotice(response === "confirmed" ? "Presença confirmada." : "Coordenação avisada da sua indisponibilidade.", "success");
  } catch (error) {
    showNotice(`Não foi possível atualizar sua resposta: ${error.message}`, "error");
  }
}

function makeAssignmentForm(eventId) {
  const details = document.createElement("details");
  details.className = "assignment-details";
  const summary = document.createElement("summary");
  summary.textContent = "Adicionar músico à escala";
  details.append(summary);

  const form = document.createElement("form");
  form.className = "assignment-form";

  const personLabel = document.createElement("label");
  personLabel.textContent = "Músico";
  const personSelect = document.createElement("select");
  personSelect.name = "musician_id";
  personSelect.required = true;
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Selecione";
  personSelect.append(placeholder);
  musicians
    .filter((person) => person.role === "musician")
    .forEach((person) => {
      const option = document.createElement("option");
      option.value = person.id;
      option.textContent = [person.full_name, person.instrument].filter(Boolean).join(" · ");
      personSelect.append(option);
    });
  personLabel.append(personSelect);

  const functionLabel = document.createElement("label");
  functionLabel.textContent = "Função";
  const functionInput = document.createElement("input");
  functionInput.name = "function_name";
  functionInput.maxLength = 100;
  functionInput.placeholder = "Ex.: voz, violão";
  functionInput.required = true;
  functionLabel.append(functionInput);

  const submit = document.createElement("button");
  submit.className = "button button-primary";
  submit.type = "submit";
  submit.textContent = "Escalar";
  form.append(personLabel, functionLabel, submit);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    try {
      throwOnError(
        await supabase.from("assignments").insert({
          event_id: eventId,
          musician_id: formData.get("musician_id"),
          function_name: String(formData.get("function_name")).trim(),
        }),
      );
      await loadDashboard();
      showNotice("Músico adicionado à escala.", "success");
    } catch (error) {
      showNotice(`Não foi possível adicionar à escala: ${error.message}`, "error");
    }
  });
  details.append(form);
  return details;
}

function makeMemberRow(member) {
  const item = document.createElement("li");
  item.className = "member-row";
  const copy = document.createElement("div");
  copy.className = "member-copy";
  const name = document.createElement("strong");
  name.textContent = member.full_name;
  const details = document.createElement("span");
  details.textContent = [
    member.instrument || "Função não informada",
    member.role === "coordinator" ? "Coordenação" : "Músico",
  ].join(" · ");
  copy.append(name, details);
  item.append(copy);

  if (!member.approved_at) {
    item.append(
      makeButton("Aprovar acesso", "button button-small", async () => {
        try {
          throwOnError(
            await supabase
              .from("profiles")
              .update({ approved_at: new Date().toISOString() })
              .eq("id", member.id),
          );
          await loadDashboard();
          showNotice(`${member.full_name} agora pode acessar a agenda.`, "success");
        } catch (error) {
          showNotice(`Não foi possível aprovar o acesso: ${error.message}`, "error");
        }
      }),
    );
  } else {
    const status = document.createElement("span");
    status.className = "response-label confirmed";
    status.textContent = "Acesso liberado";
    item.append(status);
  }
  return item;
}

function makeEventCard(event) {
  const card = document.createElement("article");
  card.className = "event-card";

  const topline = document.createElement("div");
  topline.className = "event-topline";
  const titleAndDate = document.createElement("div");
  const title = document.createElement("h3");
  title.textContent = event.title;
  const date = document.createElement("p");
  date.className = "event-date";
  date.textContent = formatEventDate(event.starts_at);
  titleAndDate.append(title, date);
  topline.append(titleAndDate);

  if (currentProfile.role === "coordinator") {
    topline.append(
      makeButton("Excluir", "button button-small button-danger", async () => {
        if (!window.confirm(`Excluir o evento “${event.title}” e sua escala?`)) {
          return;
        }
        try {
          throwOnError(await supabase.from("events").delete().eq("id", event.id));
          await loadDashboard();
          showNotice("Evento excluído.", "success");
        } catch (error) {
          showNotice(`Não foi possível excluir o evento: ${error.message}`, "error");
        }
      }),
    );
  }
  card.append(topline);

  if (event.location) {
    const location = document.createElement("p");
    location.className = "event-meta";
    location.textContent = `Local: ${event.location}`;
    card.append(location);
  }
  if (event.notes) {
    const notes = document.createElement("p");
    notes.className = "event-meta";
    notes.textContent = event.notes;
    card.append(notes);
  }

  const assignmentList = document.createElement("ul");
  assignmentList.className = "assignment-list";
  if (event.assignments?.length) {
    event.assignments.forEach((assignment) => {
      assignmentList.append(makeAssignmentRow(assignment));
    });
  } else {
    const empty = document.createElement("li");
    empty.className = "event-meta";
    empty.textContent = "Ainda não há músicos escalados.";
    assignmentList.append(empty);
  }
  card.append(assignmentList);
  if (currentProfile.role === "coordinator") {
    card.append(makeAssignmentForm(event.id));
  }
  return card;
}

async function loadDashboard() {
  const profileResult = await supabase
    .from("profiles")
    .select("id, full_name, instrument, role, approved_at")
    .eq("id", currentUser.id)
    .single();
  currentProfile = throwOnError(profileResult);
  elements.welcomeTitle.textContent = `Olá, ${currentProfile.full_name}`;
  elements.roleLabel.textContent =
    currentProfile.role === "coordinator" ? "Acesso de coordenação" : "Acesso de músico";
  elements.coordinatorPanel.hidden = currentProfile.role !== "coordinator";

  if (currentProfile.role === "coordinator") {
    musicians = throwOnError(
      await supabase
        .from("profiles")
        .select("id, full_name, instrument, role, approved_at")
        .order("full_name", { ascending: true }),
    );
    elements.membersList.replaceChildren();
    if (musicians.length) {
      musicians.forEach((member) => elements.membersList.append(makeMemberRow(member)));
    } else {
      const empty = document.createElement("li");
      empty.className = "event-meta";
      empty.textContent = "Ainda não há músicos cadastrados.";
      elements.membersList.append(empty);
    }
  } else {
    musicians = [];
  }

  if (currentProfile.role !== "coordinator" && !currentProfile.approved_at) {
    elements.eventsList.replaceChildren();
    const waiting = document.createElement("div");
    waiting.className = "empty-state";
    waiting.textContent = "Seu cadastro está aguardando aprovação da coordenação. A agenda ficará disponível depois da liberação.";
    elements.eventsList.append(waiting);
    return;
  }

  const events = throwOnError(
    await supabase
      .from("events")
      .select(
        "id, title, starts_at, location, notes, assignments(id, function_name, response, musician_id, musician:profiles!assignments_musician_id_fkey(full_name, instrument))",
      )
      .gte("starts_at", new Date().toISOString())
      .order("starts_at", { ascending: true }),
  );
  elements.eventsList.replaceChildren();
  if (!events.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent =
      currentProfile.role === "coordinator"
        ? "A agenda está vazia. Crie o primeiro evento acima."
        : "Ainda não há eventos cadastrados na agenda.";
    elements.eventsList.append(empty);
    return;
  }
  events.forEach((event) => elements.eventsList.append(makeEventCard(event)));
}

async function renderSession(session) {
  clearNotice();
  currentUser = session?.user;
  if (!currentUser) {
    currentProfile = undefined;
    musicians = [];
    showAuthPanel();
    return;
  }

  elements.setupPanel.hidden = true;
  elements.authPanel.hidden = true;
  elements.dashboard.hidden = false;
  elements.signOutButton.hidden = false;
  try {
    await loadDashboard();
  } catch (error) {
    showNotice(`Não foi possível carregar a agenda: ${error.message}`, "error");
  }
}

function formValues(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function attachHandlers() {
  elements.loginTab.addEventListener("click", showLoginForm);
  elements.signupTab.addEventListener("click", showSignupForm);

  elements.loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearNotice();
    const values = formValues(elements.loginForm);
    try {
      throwOnError(
        await supabase.auth.signInWithPassword({
          email: values.email,
          password: values.password,
        }),
      );
    } catch (error) {
      showNotice(`Não foi possível entrar: ${error.message}`, "error");
    }
  });

  elements.signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearNotice();
    const values = formValues(elements.signupForm);
    try {
      const result = throwOnError(
        await supabase.auth.signUp({
          email: values.email,
          password: values.password,
          options: {
            data: {
              full_name: String(values.full_name).trim(),
              instrument: String(values.instrument || "").trim(),
            },
          },
        }),
      );
      if (!result.session) {
        showNotice("Cadastro iniciado. Confirme o e-mail; depois, aguarde a aprovação da coordenação para acessar a agenda.", "success");
      }
    } catch (error) {
      showNotice(`Não foi possível criar o acesso: ${error.message}`, "error");
    }
  });

  elements.signOutButton.addEventListener("click", async () => {
    try {
      throwOnError(await supabase.auth.signOut());
    } catch (error) {
      showNotice(`Não foi possível sair: ${error.message}`, "error");
    }
  });

  elements.refreshButton.addEventListener("click", async () => {
    try {
      await loadDashboard();
      showNotice("Agenda atualizada.", "success");
    } catch (error) {
      showNotice(`Não foi possível atualizar a agenda: ${error.message}`, "error");
    }
  });

  elements.eventForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearNotice();
    const values = formValues(elements.eventForm);
    try {
      throwOnError(
        await supabase.from("events").insert({
          title: String(values.title).trim(),
          starts_at: new Date(values.starts_at).toISOString(),
          location: String(values.location || "").trim(),
          notes: String(values.notes || "").trim(),
          created_by: currentUser.id,
        }),
      );
      elements.eventForm.reset();
      await loadDashboard();
      showNotice("Evento adicionado à agenda.", "success");
    } catch (error) {
      showNotice(`Não foi possível criar o evento: ${error.message}`, "error");
    }
  });
}

async function start() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    elements.setupPanel.hidden = false;
    elements.authPanel.hidden = true;
    elements.dashboard.hidden = true;
    return;
  }

  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  attachHandlers();
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    showNotice(`Não foi possível iniciar a sessão: ${error.message}`, "error");
    return;
  }
  await renderSession(data.session);
  supabase.auth.onAuthStateChange((_event, session) => {
    queueMicrotask(() => {
      void renderSession(session);
    });
  });
}

void start();
