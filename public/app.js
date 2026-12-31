
const loginPanel = document.getElementById("loginPanel");
const dashboard = document.getElementById("dashboard");
const requestForm = document.getElementById("requestForm");
const verifyForm = document.getElementById("verifyForm");
const notice = document.getElementById("notice");
const discordIdInput = document.getElementById("discordId");

let currentUser = null;

function showNotice(message, isError = true) {
  notice.textContent = message;
  notice.style.color = isError ? "#f4c77c" : "#7fe0b0";
}

async function api(url, data, method = "POST") {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(data === undefined ? {} : { body: JSON.stringify(data) })
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || "Wystąpił błąd.");
  }

  return result;
}

function showDashboard(user) {
  currentUser = user;

  loginPanel.classList.add("hidden");
  dashboard.classList.remove("hidden");

  document.getElementById("welcomeText").textContent =
    `Zalogowano jako ${user.displayName} • Discord ID: ${user.id}`;

  loadNavigationPermissions();
}

function loadNavigationPermissions() {
  const usersNav = document.getElementById("usersNav");

  if (currentUser?.role === "Administrator") {
    usersNav.classList.remove("hidden");
document.getElementById("civilianIdsNav").classList.remove("hidden");
  } else {
    usersNav.classList.add("hidden");
document.getElementById("civilianIdsNav").classList.add("hidden");
  }
}

function showPage(page) {
  document.querySelectorAll(".mdt-page").forEach(section => {
    section.classList.add("hidden");
  });

  const selected = document.getElementById(`page-${page}`);

  if (selected) selected.classList.remove("hidden");

  if (page === "persons") loadPersons();
  if (page === "users") loadUsers();
if (page === "civilian-ids") loadCivilianIds();
}

document.querySelectorAll("[data-page]").forEach(button => {
  button.addEventListener("click", () => {
    showPage(button.dataset.page);
  });
});

// LOGOWANIE

requestForm.addEventListener("submit", async event => {
  event.preventDefault();

  const button = document.getElementById("sendButton");
  button.disabled = true;

  showNotice("Wysyłanie kodu…", false);

  try {
    const result = await api("/api/login/request", {
      discordId: discordIdInput.value.trim()
    });

    requestForm.classList.add("hidden");
    verifyForm.classList.remove("hidden");

    showNotice(result.message, false);
    document.getElementById("code").focus();
  } catch (error) {
    showNotice(error.message);
  } finally {
    button.disabled = false;
  }
});

verifyForm.addEventListener("submit", async event => {
  event.preventDefault();

  try {
    const result = await api("/api/login/verify", {
      code: document.getElementById("code").value.trim()
    });

    const me = await fetch("/api/me").then(response => response.json());
    showDashboard(me.user || result.user);
  } catch (error) {
    showNotice(error.message);
  }
});

document.getElementById("backButton").addEventListener("click", () => {
  verifyForm.classList.add("hidden");
  requestForm.classList.remove("hidden");
  showNotice("");
});

document.getElementById("logoutButton").addEventListener("click", async () => {
  await fetch("/api/logout", { method: "POST" });

  currentUser = null;
  dashboard.classList.add("hidden");
  loginPanel.classList.remove("hidden");
  requestForm.classList.remove("hidden");
  verifyForm.classList.add("hidden");

  document.getElementById("code").value = "";
  showNotice("Wylogowano.", false);
});

// BAZA OSÓB

async function loadPersons() {
  const list = document.getElementById("personsList");
  const search = document.getElementById("personSearch").value.trim();

  list.textContent = "Ładowanie kartotek...";

  try {
    const result = await api(
      `/api/persons?search=${encodeURIComponent(search)}`,
      undefined,
      "GET"
    );

    list.replaceChildren();

    if (!result.persons.length) {
      list.textContent = "Nie znaleziono kartotek.";
      return;
    }

    result.persons.forEach(person => {
      const card = document.createElement("div");
      card.className = "dash-tile";

      const title = document.createElement("strong");
      title.textContent = person.name;

      const details = document.createElement("p");
      details.className = "muted";
      details.textContent =
        `ID: ${person.id} • Data urodzenia: ${person.birth_date || "Brak danych"}`;

      const description = document.createElement("p");
      description.textContent = person.description || "";

      const notes = document.createElement("p");
      notes.textContent = person.notes || "";

      card.append(title, details, description, notes);
      list.appendChild(card);
    });
  } catch (error) {
    list.textContent = error.message;
  }
}

document.getElementById("searchPersons").addEventListener("click", loadPersons);

document.getElementById("personForm").addEventListener("submit", async event => {
  event.preventDefault();

  const message = document.getElementById("personNotice");

  try {
    await api("/api/persons", {
      name: document.getElementById("personName").value.trim(),
      birth_date: document.getElementById("personBirth").value,
      description: document.getElementById("personDescription").value.trim(),
      notes: document.getElementById("personNotes").value.trim()
    });

    message.textContent = "Kartoteka została zapisana.";
    message.style.color = "#7fe0b0";

    event.target.reset();
    await loadPersons();
  } catch (error) {
    message.textContent = error.message;
    message.style.color = "#f4c77c";
  }
});

// UŻYTKOWNICY

async function loadUsers() {
  const list = document.getElementById("usersList");
  list.textContent = "Ładowanie użytkowników...";

  try {
    const result = await api("/api/admin/users", undefined, "GET");
    list.replaceChildren();

    result.users.forEach(user => {
      const card = document.createElement("div");
      card.className = "dash-tile";

      const title = document.createElement("strong");
      title.textContent = user.display_name || user.username;

      const details = document.createElement("p");
      details.className = "muted";
      details.textContent =
        `Discord ID: ${user.id} • Rola: ${user.role} • ${user.blocked ? "Zablokowany" : "Aktywny"}`;

      card.append(title, details);
      list.appendChild(card);
    });
  } catch (error) {
    list.textContent = error.message;
  }
}
// DOWODY CYWILNE

async function loadCivilianIds() {
  const list = document.getElementById("civilianIdsList");

  list.textContent = "Ładowanie wniosków...";

  try {
    const result = await api("/api/civilian-ids", undefined, "GET");

    list.replaceChildren();

    if (result.applications.length === 0) {
      list.textContent = "Brak wniosków o dowód.";
      return;
    }

    result.applications.forEach(application => {
      const card = document.createElement("div");
      card.className = "dash-tile";

      const title = document.createElement("strong");
      title.textContent =
        `${application.first_name} ${application.last_name}`;

      const details = document.createElement("p");
      details.textContent =
        `Numer wniosku: ${application.id} | Status: ${application.status}`;

      card.append(title, details);

      if (application.status === "Oczekuje") {
        const approve = document.createElement("button");
        approve.textContent = "Zatwierdź";

        approve.addEventListener("click", async () => {
          try {
            await api(`/api/civilian-ids/${application.id}/approve`, {});
            await loadCivilianIds();
          } catch (error) {
            alert(error.message);
          }
        });

        const reject = document.createElement("button");
        reject.textContent = "Odrzuć";
        reject.className = "secondary";

        reject.addEventListener("click", async () => {
          try {
            await api(`/api/civilian-ids/${application.id}/reject`, {});
            await loadCivilianIds();
          } catch (error) {
            alert(error.message);
          }
        });

        card.append(approve, reject);
      }

      const remove = document.createElement("button");
      remove.textContent = "Usuń dowód";
      remove.className = "secondary";

      remove.addEventListener("click", async () => {
        const confirmed = confirm(
          `Czy na pewno chcesz usunąć dowód ${application.first_name} ${application.last_name}? Tej operacji nie można cofnąć.`
        );

        if (!confirmed) return;

        try {
          await api(`/api/civilian-ids/${application.id}`, {
            method: "DELETE"
          });

          await loadCivilianIds();
        } catch (error) {
          alert(error.message);
        }
      });

      card.appendChild(remove);
      list.appendChild(card);
    });
  } catch (error) {
    list.textContent = error.message;
  }
}


    result.applications.forEach(application => {
      const card = document.createElement("div");
      card.className = "dash-tile";

      const title = document.createElement("strong");
      title.textContent =
        `${application.first_name} ${application.last_name}`;

      const details = document.createElement("p");
      details.textContent =
        `Numer wniosku: ${application.id} | Status: ${application.status}`;

      card.append(title, details);

      if (application.status === "Oczekuje") {
        const approve = document.createElement("button");
        approve.textContent = "Zatwierdź";
        approve.addEventListener("click", async () => {
          try {
            await api(`/api/civilian-ids/${application.id}/approve`, {});
            await loadCivilianIds();
          } catch (error) {
            alert(error.message);
          }
        });

        const reject = document.createElement("button");
        reject.textContent = "Odrzuć";
        reject.className = "secondary";

        reject.addEventListener("click", async () => {
          try {
            await api(`/api/civilian-ids/${application.id}/reject`, {});
            await loadCivilianIds();
          } catch (error) {
            alert(error.message);
          }
        });
card.append(approve, reject);
      }

      // Przycisk usuwania dostępny przy każdym statusie
      const remove = document.createElement("button");
      remove.textContent = "Usuń dowód";
      remove.className = "secondary";

      remove.addEventListener("click", async () => {
        if (!confirm("Czy na pewno chcesz usunąć ten dowód?")) {
          return;
        }

        try {
          await api(`/api/civilian-ids/${application.id}`, {
            method: "DELETE"
          });

          alert("Dowód został usunięty.");
          await loadCivilianIds();
        } catch (error) {
          alert(error.message);
        }
      });

      card.appendChild(remove);
      list.appendChild(card);
       
    });
  } catch (error) {
    list.textContent = error.message;
  }
}
// PRZYWRACANIE SESJI

fetch("/api/me")
  .then(response => response.json())
  .then(data => {
    if (data.user) showDashboard(data.user);
  })
  .catch(() => {});
