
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

clue.trim();

 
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

// DOWODY CYWILNE

async function loadCivilianIds() {
  const list = document.getElementById("civilianIdsList");
  list.textContent = "Ładowanie wniosków...";

  try {
    const result = await api("/api/civilian-ids", undefined, "GET");
    list.replaceChildren();

    if (!result.applications.length) {
      list.textContent = "Brak wniosków o dowód.";
      return;
    }

    result.applications.forEach(application => {
      const card = document.createElement("div");
      card.className = "dash-tile";

      const title = document.createElement("strong");
      title.textContent = `${application.first_name} ${application.last_name}`;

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
        if (!confirm("Czy na pewno chcesz usunąć ten dowód?")) return;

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
      // PRZYWRACANIE SESJI

fetch("/api/me")
  .then(response => response.json())
  .then(data => {
    if (data.user) showDashboard(data.user);
  })
  .catch(() => {});
