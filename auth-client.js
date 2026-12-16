(() => {
  "use strict";

  const logoutButton = document.querySelector("#logoutButton");
  const logoutStatus = document.querySelector("#logoutStatus");
  if (!logoutButton || !logoutStatus) return;

  function setLogoutStatus(message, isError) {
    logoutStatus.textContent = message || "";
    logoutStatus.dataset.state = isError ? "error" : "";
    logoutStatus.hidden = !message;
  }

  function loginUrl() {
    const next = `${window.location.pathname}${window.location.search}`;
    return `/login.html?next=${encodeURIComponent(next)}`;
  }

  async function confirmSession() {
    try {
      const response = await fetch("/api/auth/session", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Accept": "application/json" }
      });
      if (response.status === 401) {
        window.location.replace(loginUrl());
        return;
      }
      if (!response.ok) return;
      const session = await response.json();
      if (session && session.authenticated === true) logoutButton.hidden = false;
    } catch (_) {
      // A static local preview can run without the auth API; production routes
      // are protected by the server before this page is sent to the browser.
    }
  }

  logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    logoutButton.setAttribute("aria-busy", "true");
    const label = logoutButton.querySelector("span");
    const previousLabel = label.textContent;
    label.textContent = "Saindo…";
    setLogoutStatus("", false);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: "{}"
      });
      if (!response.ok) throw new Error("logout-failed");
      window.location.replace("/login.html?loggedOut=1");
    } catch (_) {
      label.textContent = previousLabel;
      logoutButton.disabled = false;
      logoutButton.removeAttribute("aria-busy");
      setLogoutStatus("Não foi possível encerrar a sessão. Tente novamente.", true);
    }
  });

  confirmSession();
})();
