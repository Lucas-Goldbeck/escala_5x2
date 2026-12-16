(() => {
  "use strict";

  const form = document.querySelector("#loginForm");
  const emailField = document.querySelector("#email");
  const passwordField = document.querySelector("#password");
  const rememberField = document.querySelector("#rememberMe");
  const statusBox = document.querySelector("#formStatus");
  const submitButton = document.querySelector("#submitButton");
  const buttonLabel = submitButton.querySelector(".button-label");
  const successDialog = document.querySelector("#authSuccess");
  const successCard = document.querySelector("#authSuccessCard");
  const successMark = document.querySelector("#authSuccessMark");
  const successRing = document.querySelector("#authSuccessRing");
  const successCheck = document.querySelector("#authSuccessCheck");
  const successProgress = document.querySelector("#authSuccessProgress");
  const successContinue = document.querySelector("#authSuccessContinue");
  const passwordToggle = document.querySelector("#passwordToggle");
  const forgotButton = document.querySelector("#forgotPassword");
  const config = window.PLANEJA_AUTH_CONFIG || {};
  const internalPaths = new Set(["/", "/index.html", "/atual", "/atual/", "/atual/index.html"]);
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let redirecting = false;
  let successDestination = null;
  let successTimer = 0;
  let navigationStarted = false;
  let motionAnimate = null;

  function setStatus(message, state) {
    statusBox.textContent = message;
    statusBox.dataset.state = state || "info";
    statusBox.setAttribute("role", state === "error" ? "alert" : "status");
    statusBox.hidden = !message;
  }

  function clearStatus() {
    statusBox.textContent = "";
    statusBox.hidden = true;
    delete statusBox.dataset.state;
    statusBox.setAttribute("role", "status");
  }

  function setInvalid(field, invalid) {
    const wrapper = field.closest(".input-wrap");
    if (invalid) {
      field.setAttribute("aria-invalid", "true");
      wrapper.classList.add("has-error");
    } else {
      field.removeAttribute("aria-invalid");
      wrapper.classList.remove("has-error");
    }
  }

  function validateEmail() {
    const value = emailField.value.trim();
    const valid = value.length > 0 && emailField.validity.valid;
    setInvalid(emailField, !valid);
    return valid;
  }

  function validateCredentials() {
    const emailValid = validateEmail();
    const passwordValid = passwordField.value.length > 0;
    setInvalid(passwordField, !passwordValid);
    if (!emailValid) {
      setStatus("Informe um endereço de e-mail válido.", "error");
      emailField.focus();
      return false;
    }
    if (!passwordValid) {
      setStatus("Informe sua senha para continuar.", "error");
      passwordField.focus();
      return false;
    }
    return true;
  }

  function getSameOriginUrl(value) {
    if (typeof value !== "string" || !value.trim()) return null;
    try {
      const url = new URL(value, window.location.origin);
      if (url.origin !== window.location.origin || url.protocol !== window.location.protocol) return null;
      return url;
    } catch (_) {
      return null;
    }
  }

  function isSecureContextForAuth() {
    return window.location.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  }

  function setBusy(busy) {
    form.setAttribute("aria-busy", String(busy));
    submitButton.disabled = busy;
    submitButton.classList.toggle("is-loading", busy);
    buttonLabel.textContent = busy ? "Entrando…" : "Entrar";
    submitButton.setAttribute("aria-label", busy ? "Verificando acesso" : "Entrar");
  }

  async function showSuccess(destination) {
    successDestination = destination;
    if (prefersReducedMotion.matches) {
      successProgress.style.transform = "scaleX(1)";
    } else {
      successDialog.style.opacity = "0";
      successCard.style.opacity = "0";
      successCard.style.transform = "translateY(18px) scale(.94)";
      successMark.style.transform = "scale(.72)";
      successRing.style.opacity = "0";
      successRing.style.transform = "scale(.75)";
      successProgress.style.transform = "scaleX(0)";
    }

    try { successDialog.showModal(); }
    catch (_) {
      window.location.assign(destination.href);
      return;
    }
    successContinue.focus({ preventScroll: true });

    if (!prefersReducedMotion.matches) {
      try {
        const motion = await import("./assets/vendor/motion-login.js?v=20261216-motion-1");
        if (!successDialog.open || navigationStarted) return;
        motionAnimate = motion.animate;
        motionAnimate(successDialog, { opacity: [0, 1] }, { duration: .24, ease: "easeOut" });
        motionAnimate(successCard, { opacity: [0, 1], y: [18, 0], scale: [.94, 1] }, { type: "spring", stiffness: 320, damping: 26 });
        motionAnimate(successMark, { scale: [.72, 1.08, 1], rotate: [-8, 0] }, { type: "spring", stiffness: 420, damping: 22 });
        motionAnimate(successRing, { opacity: [0, .52, 0], scale: [.75, 1.32] }, { duration: .82, ease: "easeOut" });
        motionAnimate(successCheck, { pathLength: [0, 1] }, { duration: .46, delay: .12, ease: "easeOut" });
        motionAnimate(successProgress, { scaleX: [0, 1] }, { duration: 1.75, ease: "linear" });
      } catch (_) {
        successDialog.style.opacity = "1";
        successCard.style.opacity = "1";
        successCard.style.transform = "none";
        successMark.style.transform = "none";
        successRing.style.opacity = ".2";
        successRing.style.transform = "none";
        successProgress.style.transform = "scaleX(1)";
      }
    }

    if (successDialog.open) {
      successTimer = window.setTimeout(() => {
        void continueToSystem(destination);
      }, prefersReducedMotion.matches ? 600 : 1850);
    }
  }

  async function continueToSystem(destination) {
    if (navigationStarted) return;
    navigationStarted = true;
    window.clearTimeout(successTimer);
    try {
      if (successDialog.open && motionAnimate && !prefersReducedMotion.matches) {
        const exitCard = motionAnimate(successCard, { opacity: [1, 0], y: [0, 8], scale: [1, .98] }, { duration: .18, ease: "easeIn" });
        const exitDialog = motionAnimate(successDialog, { opacity: [1, 0] }, { duration: .18, ease: "easeIn" });
        await Promise.all([exitCard.finished, exitDialog.finished]);
      }
    } catch (_) {}
    if (successDialog.open) successDialog.close();
    window.location.assign(destination.href);
  }

  function missingAuthMessage() {
    return "A autenticação ainda não está configurada neste ambiente. Nenhum dado foi enviado. Conecte um backend seguro antes de liberar o acesso.";
  }

  async function postJson(url, payload) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      return await fetch(url.href, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async function readJson(response) {
    try { return await response.json(); } catch (_) { return null; }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearStatus();
    if (!validateCredentials()) return;

    const loginUrl = getSameOriginUrl(config.loginEndpoint);
    const requestedPath = new URLSearchParams(window.location.search).get("next");
    const destination = getSameOriginUrl(requestedPath || config.authenticatedPath);
    if (!loginUrl || !destination || !internalPaths.has(destination.pathname)) {
      setStatus(missingAuthMessage(), "error");
      return;
    }
    if (!isSecureContextForAuth()) {
      setStatus("O acesso só pode ser feito por uma conexão HTTPS segura.", "error");
      return;
    }

    setBusy(true);
    try {
      const response = await postJson(loginUrl, {
        email: emailField.value.trim(),
        password: passwordField.value,
        rememberMe: rememberField.checked
      });
      const result = await readJson(response);

      if (response.status === 401 || response.status === 403) {
        setStatus("E-mail ou senha inválidos.", "error");
      } else if (response.status === 429) {
        setStatus("Muitas tentativas. Aguarde um pouco e tente novamente.", "error");
      } else if (!response.ok) {
        setStatus("Não foi possível concluir o acesso. Tente novamente.", "error");
      } else if (!result || result.authenticated !== true) {
        setStatus("O serviço de autenticação não confirmou a sessão.", "error");
      } else {
        redirecting = true;
        void showSuccess(destination);
      }
    } catch (error) {
      setStatus(error && error.name === "AbortError"
        ? "O serviço demorou para responder. Tente novamente."
        : "Não foi possível conectar ao serviço de autenticação.", "error");
    } finally {
      if (!redirecting) setBusy(false);
    }
  });

  successContinue.addEventListener("click", () => {
    if (successDestination) void continueToSystem(successDestination);
  });
  successDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (successDestination) void continueToSystem(successDestination);
  });

  passwordToggle.addEventListener("click", () => {
    const isVisible = passwordField.type === "text";
    passwordField.type = isVisible ? "password" : "text";
    passwordToggle.setAttribute("aria-label", isVisible ? "Mostrar senha" : "Ocultar senha");
    passwordToggle.setAttribute("aria-pressed", String(!isVisible));
    passwordToggle.querySelector(".eye-icon").hidden = !isVisible;
    passwordToggle.querySelector(".eye-off-icon").hidden = isVisible;
    passwordField.focus();
  });

  emailField.addEventListener("input", () => {
    setInvalid(emailField, false);
    if (!statusBox.hidden) clearStatus();
  });
  passwordField.addEventListener("input", () => {
    setInvalid(passwordField, false);
    if (!statusBox.hidden) clearStatus();
  });

  forgotButton.addEventListener("click", async () => {
    clearStatus();
    if (!validateEmail()) {
      setStatus("Informe o e-mail associado à sua conta.", "error");
      emailField.focus();
      return;
    }
    const resetUrl = getSameOriginUrl(config.passwordResetEndpoint);
    if (!resetUrl) {
      setStatus("A recuperação de senha depende da configuração do serviço de autenticação.", "error");
      return;
    }
    if (!isSecureContextForAuth()) {
      setStatus("A recuperação só pode ser feita por uma conexão HTTPS segura.", "error");
      return;
    }

    forgotButton.disabled = true;
    setStatus("Solicitando recuperação de senha…", "info");
    try {
      const response = await postJson(resetUrl, { email: emailField.value.trim() });
      if (response.status === 429) {
        setStatus("Muitas solicitações. Aguarde um pouco e tente novamente.", "error");
      } else if (response.ok) {
        setStatus("Se houver uma conta associada a esse e-mail, enviaremos as instruções.", "success");
      } else {
        setStatus("Não foi possível solicitar a recuperação agora.", "error");
      }
    } catch (_) {
      setStatus("Não foi possível conectar ao serviço de autenticação.", "error");
    } finally {
      forgotButton.disabled = false;
    }
  });
})();
