(() => {
  "use strict";

  const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const DAY_FULL = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"];
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  let companies = [];
  let activeCompanyId = "";
  let editingCompanyId = "";
  let pendingCompanyRemovalId = "";
  let participants = [];
  let nextPerson = 1;
  let resultExists = false;
  let coverageTargetValues = new Map();

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function number(value) {
    if (value === "" || value == null) return null;
    const parsed = Number(String(value).replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }

  function formatNumber(value, digits) {
    return Number.isFinite(value)
      ? new Intl.NumberFormat("pt-BR", { maximumFractionDigits: digits == null ? 2 : digits }).format(value)
      : "—";
  }

  function formatCurrency(value) {
    return Number.isFinite(value)
      ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 }).format(value)
      : "—";
  }

  function parseTime(value) {
    const match = /^(\d{2}):(\d{2})$/.exec(String(value || ""));
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    return hours > 23 || minutes > 59 ? null : hours * 60 + minutes;
  }

  function timeLabel(value) {
    const normalized = ((value % 1440) + 1440) % 1440;
    return String(Math.floor(normalized / 60)).padStart(2, "0") + ":" + String(normalized % 60).padStart(2, "0");
  }

  function cycleCount() {
    const count = Number($("#cycleWeeks").value);
    return [1, 2, 4].includes(count) ? count : 0;
  }

  function setMessage(id, message, kind) {
    const element = $("#" + id);
    if (!element) return;
    element.textContent = message || "";
    element.className = "action-message" + (kind ? " " + kind : "");
    element.hidden = !message;
  }

  function localDateValue() {
    const date = new Date();
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 10);
  }

  function onlyDigits(value) { return String(value || "").replace(/\D/g, ""); }

  function compactCnpj(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  function formatCnpj(value) {
    const raw = compactCnpj(value);
    const base = raw.slice(0, 12);
    const verifiers = raw.slice(12).replace(/\D/g, "").slice(0, 2);
    const cnpj = base + verifiers;
    const cnpjParts = [cnpj.slice(0, 2), cnpj.slice(2, 5), cnpj.slice(5, 8), cnpj.slice(8, 12), cnpj.slice(12, 14)];
    return cnpjParts[0] + (cnpjParts[1] ? "." + cnpjParts[1] : "") +
      (cnpjParts[2] ? "." + cnpjParts[2] : "") + (cnpjParts[3] ? "/" + cnpjParts[3] : "") +
      (cnpjParts[4] ? "-" + cnpjParts[4] : "");
  }

  function validCnpj(value) {
    const cnpj = compactCnpj(value);
    if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(cnpj) || /^([A-Z0-9])\1{13}$/.test(cnpj)) return false;
    const calculateDigit = (length) => {
      const weights = length === 12
        ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
      const sum = weights.reduce((total, weight, index) => total + (cnpj.charCodeAt(index) - 48) * weight, 0);
      const remainder = sum % 11;
      return remainder < 2 ? 0 : 11 - remainder;
    };
    const first = calculateDigit(12);
    if (first !== Number(cnpj[12])) return false;
    const second = calculateDigit(13);
    return second === Number(cnpj[13]);
  }

  function currentCompany() {
    return companies.find((company) => company.id === activeCompanyId) || null;
  }

  function emptyWorkspace() {
    return { fields: {}, operatingDays: [], targets: [], participants: [], nextPerson: 1 };
  }

  function captureWorkspace() {
    const fieldIds = ["openingTime", "closingTime", "minimumCoverage", "referenceHours", "cycleWeeks",
      "scaleTemplate", "proposalStart", "proposalEnd", "proposalBreakMinutes", "proposalBreakStart",
      "participantOffset", "weeklyRotation"];
    const fields = {};
    fieldIds.forEach((id) => { fields[id] = $("#" + id).value; });
    return {
      fields,
      operatingDays: $$("[data-operating-day]:checked").map((input) => Number(input.dataset.operatingDay)),
      targets: Array.from(coverageTargetValues.entries()),
      participants: readPeople(),
      nextPerson
    };
  }

  function applyWorkspace(workspace) {
    const data = workspace || emptyWorkspace();
    const fields = data.fields || {};
    Object.keys(fields).forEach((id) => { if ($("#" + id)) $("#" + id).value = fields[id]; });
    $$('[data-operating-day]').forEach((input) => {
      input.checked = (data.operatingDays || []).includes(Number(input.dataset.operatingDay));
    });
    coverageTargetValues = new Map(data.targets || []);
    participants = (data.participants || []).map((person) => ({
      ...person,
      currentDays: (person.currentDays || []).slice(),
      proposedWeeks: (person.proposedWeeks || []).map((week) => week.slice())
    }));
    nextPerson = Number(data.nextPerson) || participants.length + 1;
    resultExists = false;
    renderCoverageTargets();
    renderParticipants();
    $("#results").innerHTML = "";
    $("#results").hidden = true;
    $("#resultEmpty").hidden = false;
    $("#staleMessage").hidden = true;
    $("#resultMessage").hidden = true;
  }

  function readCompanyForm() {
    return {
      name: $("#companyName").value.trim(),
      cnpj: formatCnpj($("#companyCnpj").value),
      activity: $("#companyActivity").value,
      changeDate: $("#companyChangeDate").value,
      has12x36: $("#companyHas12x36").value,
      restCompensation: $("#companyRestCompensation").value,
      divisor: $("#companyDivisor").value.trim(),
      extendedDays: $("#companyExtendedDays").value,
      overtimePremium: $("#companyOvertimePremium").value.trim()
    };
  }

  function fillCompanyForm(company) {
    const data = company || {};
    $("#companyName").value = data.name || "";
    $("#companyCnpj").value = data.cnpj || "";
    $("#companyActivity").value = data.activity || "Outra";
    $("#companyChangeDate").value = data.changeDate || localDateValue();
    $("#companyHas12x36").value = data.has12x36 || "Não";
    $("#companyRestCompensation").value = data.restCompensation || "Não";
    $("#companyDivisor").value = data.divisor || "";
    $("#companyExtendedDays").value = data.extendedDays || "Não";
    $("#companyOvertimePremium").value = data.overtimePremium || "50";
  }

  function openCompanyForm(companyId) {
    editingCompanyId = companyId || "";
    const company = companies.find((item) => item.id === editingCompanyId) || null;
    $("#companyFormTitle").textContent = company ? "Editar empresa" : "Nova empresa";
    fillCompanyForm(company);
    $("#companyForm").hidden = false;
    setMessage("companyMessage", "", "");
    $("#companyName").focus();
  }

  function renderCompanies() {
    const select = $("#activeCompany");
    select.innerHTML = companies.length
      ? companies.map((company) => '<option value="' + escapeHtml(company.id) + '">' + escapeHtml(company.name) + "</option>").join("")
      : '<option value="">Nenhuma empresa cadastrada</option>';
    select.disabled = companies.length === 0;
    select.value = activeCompanyId;
    $("#companyEmpty").hidden = companies.length > 0;
    $("#companiesList").innerHTML = companies.map((company) => {
      const isActive = company.id === activeCompanyId;
      const meta = [company.cnpj || "CNPJ não informado", company.activity, company.changeDate ? "Virada: " + company.changeDate.split("-").reverse().join("/") : "Data não definida"];
      return '<article class="company-row' + (isActive ? " is-active" : "") + '"><div class="company-row-main"><div class="company-row-title"><strong>' +
        escapeHtml(company.name) + '</strong><span class="company-status">' + (isActive ? "Ativa" : "Na sessão") +
        '</span></div><div class="company-row-meta">' + meta.map(escapeHtml).join(" · ") +
        '</div></div><div class="company-row-actions"><button type="button" data-action="activate-company" data-id="' + escapeHtml(company.id) + '">' +
        (isActive ? "Empresa ativa" : "Ativar") + '</button><button type="button" data-action="edit-company" data-id="' + escapeHtml(company.id) +
        '">Editar</button><button type="button" class="company-remove" data-action="remove-company" data-id="' + escapeHtml(company.id) + '">' +
        (pendingCompanyRemovalId === company.id ? "Confirmar remoção" : "Remover") + "</button></div></article>";
    }).join("");
    const hasCompany = Boolean(currentCompany());
    $$('[data-company-required]').forEach((element) => { element.hidden = !hasCompany; });
    const startButton = $('[data-action="start-5x2"]');
    if (startButton) startButton.innerHTML = hasCompany
      ? 'Começar simulação 5x2 <span aria-hidden="true">→</span>'
      : 'Cadastrar primeira empresa <span aria-hidden="true">→</span>';
    renderChecklist();
  }

  function setActiveCompany(companyId) {
    if (activeCompanyId === companyId) return;
    const previous = currentCompany();
    if (previous) previous.workspace = captureWorkspace();
    activeCompanyId = companyId;
    pendingCompanyRemovalId = "";
    const next = currentCompany();
    applyWorkspace(next ? next.workspace : emptyWorkspace());
    renderCompanies();
    if (next) say("Empresa ativa: " + next.name + ". Dados separados nesta sessão.");
  }

  function saveCompany() {
    const values = readCompanyForm();
    if (!values.name) return setMessage("companyMessage", "Informe o nome da empresa.", "error");
    if (!values.changeDate) return setMessage("companyMessage", "Informe a data da virada da escala.", "error");
    if (values.cnpj && !validCnpj(values.cnpj)) return setMessage("companyMessage", "Confira o CNPJ: os dígitos verificadores não são válidos.", "error");
    if (values.divisor && (!Number.isInteger(Number(values.divisor)) || Number(values.divisor) < 1 || Number(values.divisor) > 999)) {
      return setMessage("companyMessage", "O divisor deve ser um número inteiro entre 1 e 999.", "error");
    }
    const premium = Number(values.overtimePremium);
    if (!Number.isFinite(premium) || premium < 0 || premium > 500) {
      return setMessage("companyMessage", "Informe o adicional de hora extra entre 0% e 500%.", "error");
    }
    const duplicateCnpj = values.cnpj && companies.some((company) => company.id !== editingCompanyId && company.cnpj && compactCnpj(company.cnpj) === compactCnpj(values.cnpj));
    if (duplicateCnpj) return setMessage("companyMessage", "Já existe uma empresa com este CNPJ nesta sessão.", "error");

    let company;
    if (editingCompanyId) {
      company = companies.find((item) => item.id === editingCompanyId);
      if (!company) return setMessage("companyMessage", "Empresa não encontrada nesta sessão.", "error");
      Object.assign(company, values);
    } else {
      if (currentCompany()) currentCompany().workspace = captureWorkspace();
      company = { id: "company-" + Date.now() + "-" + companies.length, ...values, workspace: emptyWorkspace() };
      companies.push(company);
      activeCompanyId = company.id;
      applyWorkspace(company.workspace);
    }
    editingCompanyId = "";
    pendingCompanyRemovalId = "";
    $("#companyForm").hidden = true;
    renderCompanies();
    markStale();
    say("Empresa " + company.name + " cadastrada nesta sessão.");
  }

  function removeCompany(companyId) {
    if (pendingCompanyRemovalId !== companyId) {
      pendingCompanyRemovalId = companyId;
      renderCompanies();
      return;
    }
    const wasActive = activeCompanyId === companyId;
    companies = companies.filter((company) => company.id !== companyId);
    pendingCompanyRemovalId = "";
    if (wasActive) {
      activeCompanyId = companies.length ? companies[0].id : "";
      applyWorkspace(currentCompany() ? currentCompany().workspace : emptyWorkspace());
    }
    renderCompanies();
    say("Empresa e dados associados removidos da sessão atual.");
  }

  function say(message) {
    $("#liveStatus").textContent = message;
  }

  function markStale() {
    if (resultExists) $("#staleMessage").hidden = false;
    renderChecklist();
  }

  function readPeople() {
    return $$(".participant-card").map((card) => {
      const value = (name) => {
        const input = $('[data-field="' + name + '"]', card);
        return input ? input.value : "";
      };
      const currentDays = $$("[data-current-day]:checked", card)
        .map((input) => Number(input.dataset.currentDay));
      const weeks = cycleCount() || 1;
      const proposedWeeks = Array.from({ length: weeks }, (_, week) =>
        $$('[data-proposed-week="' + week + '"]:checked', card)
          .map((input) => Number(input.dataset.proposedDay))
      );
      return {
        id: card.dataset.personId,
        code: value("code").trim(),
        name: value("name").trim(),
        admissionDate: value("admissionDate"),
        role: value("role").trim(),
        team: value("team").trim(),
        salary: value("salary"),
        payBasis: value("payBasis") || "Mensal",
        currentDays,
        currentStart: value("currentStart"),
        currentEnd: value("currentEnd"),
        currentBreakMinutes: value("currentBreakMinutes"),
        currentBreakStart: value("currentBreakStart"),
        proposedWeeks,
        proposedStart: value("proposedStart"),
        proposedEnd: value("proposedEnd"),
        proposedBreakMinutes: value("proposedBreakMinutes"),
        proposedBreakStart: value("proposedBreakStart")
      };
    });
  }

  function dayPicker(kind, week, selectedDays) {
    const options = [];
    DAYS.forEach((day, index) => {
      const checked = selectedDays.includes(index) ? " checked" : "";
      const data = kind === "current"
        ? ' data-current-day="' + index + '"'
        : ' data-proposed-week="' + week + '" data-proposed-day="' + index + '"';
      const label = kind === "current"
        ? day + " na escala atual"
        : day + " na proposta, semana " + (week + 1);
      options.push('<label class="day-chip"><input type="checkbox"' + data + checked +
        ' aria-label="' + escapeHtml(label) + '"><span>' + day + "</span></label>");
    });
    return '<div class="day-options person-days">' + options.join("") + "</div>";
  }

  function textField(label, key, value, type, attributes, hint) {
    return '<label class="field"><span>' + escapeHtml(label) + '</span><input type="' + type +
      '" data-field="' + key + '" value="' + escapeHtml(value) + '" autocomplete="off"' +
      (attributes ? " " + attributes : "") + ">" +
      (hint ? '<span class="field-hint">' + escapeHtml(hint) + "</span>" : "") + "</label>";
  }

  function initializeBrandImages() {
    $$("[data-brand-image]").forEach((image) => {
      const fallback = $("[data-brand-fallback]", image.parentElement);
      const useImage = () => {
        if (!image.naturalWidth) return;
        image.classList.add("is-ready");
        if (fallback) fallback.hidden = true;
      };
      if (image.complete) useImage();
      else image.addEventListener("load", useImage, { once: true });
    });
  }

  function renderPerson(person) {
    const weeks = cycleCount() || 1;
    const currentDays = person.currentDays || [];
    const proposalWeeks = person.proposedWeeks || [];
    const weekCards = Array.from({ length: weeks }, (_, week) =>
      '<div class="week-editor"><div class="week-label">Semana ' + (week + 1) + "</div>" +
      dayPicker("proposal", week, proposalWeeks[week] || []) + "</div>"
    ).join("");

    return '<article class="participant-card" data-person-id="' + escapeHtml(person.id) + '">' +
      '<header class="participant-head"><div><span class="participant-index">' +
      escapeHtml(person.code) + '</span><span class="participant-subtitle">' + escapeHtml(person.name || "Empregado sem nome") + '</span></div>' +
      '<button type="button" class="remove-person" data-action="remove-person" data-id="' +
      escapeHtml(person.id) + '">Remover linha</button></header>' +
      '<div class="person-meta-grid">' +
      textField("Nome completo", "name", person.name, "text",
        'maxlength="120" required', "Conforme cadastro da empresa") +
      textField("Código ou matrícula", "code", person.code, "text",
        'maxlength="20" spellcheck="false" required', "Ex.: E001") +
      textField("Data de admissão", "admissionDate", person.admissionDate || "", "date", "", "Opcional") +
      textField("Cargo", "role", person.role || "", "text", 'maxlength="80"', "Opcional") +
      textField("Equipe ou turno", "team", person.team, "text",
        'maxlength="24" spellcheck="false"', "Opcional. Ex.: A ou T2") +
      textField("Salário base (R$)", "salary", person.salary || "", "number",
        'min="0" max="99999999" step="0.01" inputmode="decimal"', "Opcional") +
      '<label class="field"><span>Forma de pagamento</span><select data-field="payBasis"><option value="Mensal"' +
      (person.payBasis === "Por hora" ? "" : " selected") + '>Mensal</option><option value="Por hora"' +
      (person.payBasis === "Por hora" ? " selected" : "") + '>Por hora</option></select></label>' +
      "</div><div class=\"schedule-pair\">" +
      '<section class="person-schedule"><div class="subsection-head"><h4>Jornada atual</h4><span>Repetida no ciclo</span></div>' +
      '<div class="field"><span class="field-label">Dias de trabalho</span>' +
      dayPicker("current", 0, currentDays) + "</div>" +
      '<div class="form-grid person-time-grid">' +
      textField("Entrada", "currentStart", person.currentStart, "time", "", "") +
      textField("Saída", "currentEnd", person.currentEnd, "time", "", "") +
      textField("Intervalo (minutos)", "currentBreakMinutes", person.currentBreakMinutes, "number",
        'min="0" max="720" step="5" inputmode="numeric"', "Informe inclusive 0") +
      textField("Início do intervalo", "currentBreakStart", person.currentBreakStart, "time", "",
        "Necessário se houver intervalo") +
      "</div></section>" +
      '<section class="person-schedule proposed-schedule"><div class="subsection-head"><h4>Jornada proposta</h4><span>Horários vazios usam o padrão</span></div>' +
      '<div class="weeks-editor">' + weekCards + "</div>" +
      '<div class="form-grid person-time-grid">' +
      textField("Entrada individual (opcional)", "proposedStart", person.proposedStart, "time", "",
        "Vazio usa a entrada padrão") +
      textField("Saída individual (opcional)", "proposedEnd", person.proposedEnd, "time", "",
        "Vazio usa a saída padrão") +
      textField("Intervalo individual (opcional)", "proposedBreakMinutes", person.proposedBreakMinutes, "number",
        'min="0" max="720" step="5" inputmode="numeric"', "Vazio usa o intervalo padrão") +
      textField("Início individual do intervalo", "proposedBreakStart", person.proposedBreakStart, "time", "",
        "Vazio usa o início padrão") +
      "</div></section></div></article>";
  }

  function renderParticipants() {
    const list = $("#participantsList");
    list.innerHTML = participants.length
      ? participants.map(renderPerson).join("")
      : '<div class="empty-state"><span class="empty-state-icon" aria-hidden="true">+</span><div><strong>Nenhum empregado cadastrado</strong><span>Adicione uma ficha por empregado para comparar horários e cobertura.</span></div></div>';
    renderCalendar();
    renderChecklist();
  }

  function renderCalendar() {
    const target = $("#cycleCalendar");
    const weeks = cycleCount();
    if (!participants.length) {
      target.innerHTML = '<div class="calendar-empty">Adicione códigos temporários para abrir o editor do ciclo.</div>';
      return;
    }
    if (!weeks) {
      target.innerHTML = '<div class="calendar-empty">Escolha o ciclo da simulação para exibir a grade semanal e mensal.</div>';
      return;
    }
    const columns = [];
    for (let week = 0; week < weeks; week += 1) {
      DAYS.forEach((day) => columns.push("<th scope=\"col\"><span>S" + (week + 1) + "</span>" + day + "</th>"));
    }
    const rows = participants.map((person) => {
      const cells = [];
      for (let week = 0; week < weeks; week += 1) {
        const working = person.proposedWeeks[week] || [];
        DAYS.forEach((day, index) => {
          const isWorking = working.includes(index);
          cells.push('<td><span class="calendar-state ' + (isWorking ? "is-work" : "is-rest") +
            '" aria-label="' + day + (isWorking ? " trabalho" : " folga") + '">' +
            (isWorking ? "T" : "F") + "</span></td>");
        });
      }
      return "<tr><th scope=\"row\"><strong>" + escapeHtml(person.code || "Código") +
        "</strong><span>" + escapeHtml(person.team || "Sem equipe/turno") + "</span></th>" +
        cells.join("") + "</tr>";
    }).join("");
    target.innerHTML = '<div class="calendar-scroll"><table class="cycle-table"><thead><tr><th scope="col">Código / equipe</th>' +
      columns.join("") + "</tr></thead><tbody>" + rows + "</tbody></table></div>" +
      '<p class="calendar-caption">' + (weeks === 4 ? "Ciclo de 4 semanas · aproximação mensal" :
        "Ciclo de " + weeks + (weeks === 1 ? " semana" : " semanas")) +
      " · T = trabalho, F = folga. Edite a grade nos cartões acima.</p>";
  }

  function addPerson() {
    participants = readPeople();
    const code = "P" + String(nextPerson).padStart(2, "0");
    participants.push({
      id: "person-" + nextPerson, code, name: "", admissionDate: "", role: "", team: "", salary: "", payBasis: "Mensal", currentDays: [],
      currentStart: "", currentEnd: "", currentBreakMinutes: "", currentBreakStart: "",
      proposedWeeks: Array.from({ length: cycleCount() || 1 }, () => []),
      proposedStart: "", proposedEnd: "", proposedBreakMinutes: "", proposedBreakStart: ""
    });
    nextPerson += 1;
    renderParticipants();
    setMessage("participantMessage", "Ficha criada. Informe o cadastro do empregado e preencha as jornadas.", "success");
    markStale();
  }

  function resizeCycle() {
    participants = readPeople();
    const count = cycleCount();
    if (!count) {
      markStale();
      renderCalendar();
      return;
    }
    participants = participants.map((person) => {
      const weeks = (person.proposedWeeks || []).slice(0, count);
      while (weeks.length < count) weeks.push([]);
      person.proposedWeeks = weeks;
      return person;
    });
    renderParticipants();
    markStale();
  }

  function applyModel() {
    participants = readPeople();
    const model = $("#scaleTemplate").value;
    const weeks = cycleCount();
    const offset = number($("#participantOffset").value);
    const rotation = number($("#weeklyRotation").value);
    const issues = [];
    if (!model) issues.push("Escolha o modelo de escala.");
    if (!weeks) issues.push("Escolha um ciclo de 1, 2 ou 4 semanas.");
    if (!participants.length) issues.push("Adicione ao menos um código temporário.");
    if (model !== "custom" &&
        (offset == null || offset < 0 || offset > (model === "12x36" ? 1 : 6) || !Number.isInteger(offset))) {
      issues.push(model === "12x36" ? "Informe a defasagem 0 ou 1 dia para o 12x36." :
        "Informe a defasagem inicial entre códigos, de 0 a 6.");
    }
    if ((model === "5x2" || model === "6x1") &&
        (rotation == null || rotation < 0 || rotation > 6 || !Number.isInteger(rotation))) {
      issues.push("Informe o deslocamento semanal entre 0 e 6 dias.");
    }
    if (model === "12x36" && weeks === 1) {
      issues.push("O modelo 12x36 precisa de um ciclo de pelo menos 2 semanas para mostrar a alternância.");
    }
    if (issues.length) {
      setMessage("modelMessage", issues.join(" "), "error");
      return;
    }

    participants = participants.map((person, personIndex) => {
      const proposedWeeks = [];
      for (let week = 0; week < weeks; week += 1) {
        let selected = [];
        if (model === "5x2" || model === "6x1") {
          const amount = model === "5x2" ? 5 : 6;
          const start = (personIndex * offset + week * rotation) % 7;
          selected = Array.from({ length: amount }, (_, index) => (start + index) % 7);
        } else if (model === "12x36") {
          const phase = (personIndex * offset + week * 7) % 2;
          selected = DAYS.map((_, day) => day).filter((day) => (day + phase) % 2 === 0);
        }
        proposedWeeks.push(selected);
      }
      person.proposedWeeks = proposedWeeks;
      return person;
    });
    renderParticipants();
    setMessage("modelMessage", model === "custom"
      ? "Grade personalizada criada vazia. Marque os dias de trabalho em cada semana."
      : "Padrão " + model + " gerado com as defasagens informadas. Revise e edite a distribuição de cada código.", "success");
    markStale();
  }

  function shiftMinutes(startValue, endValue) {
    const start = parseTime(startValue);
    let end = parseTime(endValue);
    if (start == null || end == null || start === end) return null;
    if (end <= start) end += 1440;
    return end - start;
  }

  function effectiveSchedule(person, type) {
    const proposed = type === "proposed";
    const start = proposed ? (person.proposedStart || $("#proposalStart").value) : person.currentStart;
    const end = proposed ? (person.proposedEnd || $("#proposalEnd").value) : person.currentEnd;
    const breakText = proposed
      ? (person.proposedBreakMinutes !== "" ? person.proposedBreakMinutes : $("#proposalBreakMinutes").value)
      : person.currentBreakMinutes;
    const breakMinutes = number(breakText);
    const breakStart = proposed
      ? (person.proposedBreakStart || $("#proposalBreakStart").value)
      : person.currentBreakStart;
    const startMinute = parseTime(start);
    let endMinute = parseTime(end);
    if (startMinute != null && endMinute != null && endMinute <= startMinute) endMinute += 1440;
    let breakStartMinute = parseTime(breakStart);
    if (breakStartMinute != null && startMinute != null && endMinute != null &&
        breakStartMinute < startMinute && endMinute > 1440) breakStartMinute += 1440;
    return { start, end, breakMinutes, breakStart, startMinute, endMinute, breakStartMinute };
  }

  function selectedDaysFor(person, type, week) {
    return type === "current" ? person.currentDays : (person.proposedWeeks[week] || []);
  }

  function netMinutes(schedule) {
    const span = schedule.endMinute - schedule.startMinute;
    return !Number.isFinite(span) || schedule.breakMinutes == null ? null : span - schedule.breakMinutes;
  }

  function validateSchedule(schedule, label, errors) {
    if (parseTime(schedule.start) == null || parseTime(schedule.end) == null ||
        schedule.startMinute == null || schedule.endMinute == null) {
      errors.push(label + ": informe entrada e saída diferentes e válidas.");
      return;
    }
    if (schedule.breakMinutes == null || schedule.breakMinutes < 0 || schedule.breakMinutes > 720) {
      errors.push(label + ": informe o intervalo em minutos; use 0 se não houver intervalo.");
      return;
    }
    const shiftLength = schedule.endMinute - schedule.startMinute;
    if (schedule.breakMinutes > shiftLength) {
      errors.push(label + ": o intervalo é maior que o turno.");
      return;
    }
    if (schedule.breakMinutes > 0) {
      if (schedule.breakStartMinute == null) errors.push(label + ": informe o início do intervalo.");
      else if (schedule.breakStartMinute < schedule.startMinute ||
          schedule.breakStartMinute + schedule.breakMinutes > schedule.endMinute) {
        errors.push(label + ": o intervalo informado fica fora do turno.");
      }
    }
  }

  function operationSlots() {
    const open = parseTime($("#openingTime").value);
    let close = parseTime($("#closingTime").value);
    if (open == null || close == null || open === close) return [];
    if (close <= open) close += 1440;
    const slots = [];
    for (let start = open; start < close; start += 60) {
      const end = Math.min(start + 60, close);
      slots.push({ start, end, label: timeLabel(start) + "–" + timeLabel(end) });
    }
    return slots;
  }

  function coverageTargetKey(day, start) {
    return day + "|" + start;
  }

  function renderCoverageTargets() {
    const target = $("#coverageTargets");
    if (!target) return;
    $$("[data-coverage-target]").forEach((input) => {
      coverageTargetValues.set(
        coverageTargetKey(Number(input.dataset.targetDay), Number(input.dataset.targetStart)), input.value
      );
    });
    const operatingDays = $$("[data-operating-day]:checked").map((input) => Number(input.dataset.operatingDay));
    const slots = operationSlots();
    if (!operatingDays.length || !slots.length) {
      target.innerHTML = '<div class="coverage-target-empty">Selecione os dias e informe a abertura e o fechamento para montar a grade.</div>';
      return;
    }

    const defaultValue = $("#minimumCoverage").value;
    const placeholder = defaultValue || "Meta padrão";
    const headings = operatingDays.map((day) => "<th scope=\"col\">" + DAYS[day] + "</th>").join("");
    const rows = slots.map((slot) => {
      const cells = operatingDays.map((day) => {
        const key = coverageTargetKey(day, slot.start);
        const value = coverageTargetValues.has(key) ? coverageTargetValues.get(key) : "";
        const label = "Meta mínima: " + DAY_FULL[day] + ", " + slot.label;
        return '<td><input type="number" min="1" max="999" step="1" inputmode="numeric"' +
          ' data-coverage-target data-target-day="' + day + '" data-target-start="' + slot.start + '"' +
          ' aria-label="' + escapeHtml(label) + '" placeholder="' + escapeHtml(placeholder) + '" value="' +
          escapeHtml(value) + '" autocomplete="off"></td>';
      }).join("");
      return "<tr><th scope=\"row\">" + slot.label + "</th>" + cells + "</tr>";
    }).join("");
    target.innerHTML = '<div class="coverage-target-scroll"><table class="coverage-target-table"><thead><tr>' +
      '<th scope="col">Faixa horária</th>' + headings + "</tr></thead><tbody>" + rows + "</tbody></table></div>";
  }

  function updateCoverageTargetPlaceholders() {
    const value = $("#minimumCoverage").value || "Meta padrão";
    $$("[data-coverage-target]").forEach((input) => { input.placeholder = value; });
  }

  function coverageFor(type, day, week, weeks, slot, scheduleById) {
    let coverage = 0;
    participants.forEach((person) => {
      const schedule = scheduleById.get(person.id);
      const covered = [-1, 0, 1].some((offset) => {
        const cycleDays = weeks * 7;
        const position = ((week * 7 + day + offset) % cycleDays + cycleDays) % cycleDays;
        const shiftWeek = Math.floor(position / 7);
        const shiftDay = position % 7;
        const works = type === "current"
          ? person.currentDays.includes(shiftDay)
          : (person.proposedWeeks[shiftWeek] || []).includes(shiftDay);
        if (!works) return false;

        const shiftStart = schedule.startMinute + offset * 1440;
        const shiftEnd = schedule.endMinute + offset * 1440;
        if (!(shiftStart < slot.end && shiftEnd > slot.start)) return false;
        if (schedule.breakMinutes > 0) {
          const breakStart = schedule.breakStartMinute + offset * 1440;
          const breakEnd = breakStart + schedule.breakMinutes;
          if (breakStart < slot.end && breakEnd > slot.start) return false;
        }
        return true;
      });
      if (covered) coverage += 1;
    });
    return coverage;
  }

  function buildCoverage(type, operatingDays, weeks, slots, scheduleById, targets) {
    const rows = [];
    let gaps = 0, deficit = 0, worst = Infinity, evaluated = 0;
    operatingDays.forEach((day) => slots.forEach((slot) => {
      const target = targets.get(coverageTargetKey(day, slot.start));
      const weekly = Array.from({ length: weeks }, (_, week) =>
        coverageFor(type, day, week, weeks, slot, scheduleById));
      const minimum = Math.min.apply(null, weekly);
      const totalMissing = weekly.reduce((sum, value) => sum + Math.max(0, target - value), 0);
      gaps += weekly.filter((value) => value < target).length;
      deficit += totalMissing;
      worst = Math.min(worst, minimum);
      evaluated += weeks;
      rows.push({ day, slot, target, minimum, totalMissing });
    }));
    return { rows, gaps, deficit, worst: Number.isFinite(worst) ? worst : 0, evaluated };
  }

  function weeklyHours(person, type, schedules, weeks) {
    const minutes = netMinutes(schedules.get(person.id));
    if (minutes == null) return null;
    let days = 0;
    for (let week = 0; week < weeks; week += 1) days += selectedDaysFor(person, type, week).length;
    return days * minutes / 60 / weeks;
  }

  function collectValidation() {
    const errors = [];
    const operatingDays = $$("[data-operating-day]:checked").map((input) => Number(input.dataset.operatingDay));
    const weeks = cycleCount();
    const open = parseTime($("#openingTime").value);
    const close = parseTime($("#closingTime").value);
    const targetText = $("#minimumCoverage").value.trim();
    const defaultTarget = number(targetText);
    const defaultTargetValid = defaultTarget != null && defaultTarget >= 1 && defaultTarget <= 999 && Number.isInteger(defaultTarget);
    const model = $("#scaleTemplate").value;
    const slots = operationSlots();
    if (!operatingDays.length) errors.push("Selecione os dias em que a operação funciona.");
    if (open == null || close == null || open === close) errors.push("Informe horários de abertura e fechamento diferentes.");
    if (targetText && !defaultTargetValid) errors.push("A meta padrão precisa ser um número inteiro entre 1 e 999.");

    const enteredTargets = new Map($$("[data-coverage-target]").map((input) => [
      coverageTargetKey(Number(input.dataset.targetDay), Number(input.dataset.targetStart)), input.value.trim()
    ]));
    const targets = new Map();
    let missingTargets = 0;
    let invalidTargets = 0;
    operatingDays.forEach((day) => slots.forEach((slot) => {
      const key = coverageTargetKey(day, slot.start);
      const entered = enteredTargets.get(key) || "";
      const specificTarget = entered === "" ? null : number(entered);
      if (entered !== "" && (specificTarget == null || specificTarget < 1 || specificTarget > 999 || !Number.isInteger(specificTarget))) {
        invalidTargets += 1;
        return;
      }
      const resolvedTarget = entered !== "" ? specificTarget : (defaultTargetValid ? defaultTarget : null);
      if (resolvedTarget == null) missingTargets += 1;
      else targets.set(key, resolvedTarget);
    }));
    if (invalidTargets) errors.push("Corrija " + invalidTargets + " meta(s) por faixa; use números inteiros entre 1 e 999.");
    if (missingTargets) errors.push("Defina uma meta padrão ou preencha as " + missingTargets + " faixa(s) sem meta de cobertura.");
    if (!weeks) errors.push("Escolha o ciclo da simulação.");
    if (!model) errors.push("Escolha o modelo da nova escala.");
    if (!participants.length) errors.push("Adicione ao menos um código temporário.");
    if (model === "12x36" && weeks === 1) errors.push("Use um ciclo de 2 ou 4 semanas para visualizar a alternância do modelo 12x36.");

    const codes = new Set();
    const currentSchedules = new Map();
    const proposedSchedules = new Map();
    const warnings = [];
    participants.forEach((person) => {
      const code = person.code || "sem código";
      if (!person.name) errors.push(code + ": informe o nome do empregado.");
      if (!person.code) errors.push("Cada linha precisa de um código temporário.");
      const normalizedCode = person.code.toLocaleLowerCase("pt-BR");
      if (codes.has(normalizedCode)) errors.push("O código " + person.code + " está repetido.");
      codes.add(normalizedCode);
      if (!person.currentDays.length) errors.push(code + ": selecione os dias da escala atual.");
      if (person.proposedWeeks.length !== weeks || person.proposedWeeks.some((days) => !days.length)) {
        errors.push(code + ": selecione ao menos um dia de trabalho em cada semana proposta.");
      }
      const current = effectiveSchedule(person, "current");
      const proposed = effectiveSchedule(person, "proposed");
      validateSchedule(current, code + " · escala atual", errors);
      validateSchedule(proposed, code + " · proposta", errors);
      currentSchedules.set(person.id, current);
      proposedSchedules.set(person.id, proposed);

      if (model === "5x2") person.proposedWeeks.forEach((days, week) => {
        if (days.length !== 5) warnings.push(code + " · semana " + (week + 1) +
          ": o modelo sugere 5 dias trabalhados; a grade editada tem " + days.length + ".");
      });
      if (model === "6x1") person.proposedWeeks.forEach((days, week) => {
        if (days.length !== 6) warnings.push(code + " · semana " + (week + 1) +
          ": o modelo sugere 6 dias trabalhados; a grade editada tem " + days.length + ".");
      });
      if (model === "12x36" && shiftMinutes(proposed.start, proposed.end) !== 720) {
        warnings.push(code + ": o modelo selecionado é 12x36, mas o turno informado não tem 12 horas de relógio.");
      }
    });

    const referenceHours = number($("#referenceHours").value);
    if (referenceHours != null && referenceHours <= 0) errors.push("A jornada semanal de referência precisa ser maior que zero.");
    if (referenceHours != null && referenceHours > 0) participants.forEach((person) => {
      const hours = weeklyHours(person, "proposed", proposedSchedules, weeks || 1);
      if (hours != null && hours > referenceHours) {
        warnings.push(person.code + ": proposta de " + formatNumber(hours) + " h/semana, acima das " +
          formatNumber(referenceHours) + " h de referência informadas.");
      }
    });

    if (errors.length) return { errors, warnings };
    return { errors, warnings, operatingDays, weeks, targets, model, slots, currentSchedules, proposedSchedules };
  }

  function renderCoverageTable(currentCoverage, proposedCoverage) {
    const proposed = new Map(proposedCoverage.rows.map((row) => [row.day + "|" + row.slot.start, row]));
    const rows = currentCoverage.rows.map((row) => {
      const next = proposed.get(row.day + "|" + row.slot.start);
      const currentClass = row.minimum < row.target ? "coverage-low" : "coverage-ok";
      const proposedClass = next.minimum < next.target ? "coverage-low" : "coverage-ok";
      return "<tr><th scope=\"row\">" + DAY_FULL[row.day] + "</th><td>" + row.slot.label + "</td>" +
        '<td><span class="coverage-value ' + currentClass + '">' + row.minimum + " / " + row.target + "</span></td>" +
        '<td><span class="coverage-value ' + proposedClass + '">' + next.minimum + " / " + next.target + "</span></td></tr>";
    }).join("");
    return '<div class="table-scroll"><table class="coverage-table"><thead><tr><th>Dia</th><th>Faixa horária</th>' +
      "<th>Atual · mínimo/meta</th><th>Proposta · mínimo/meta</th></tr></thead><tbody>" + rows +
      "</tbody></table></div>";
  }

  function renderHoursTable(config) {
    const rows = participants.map((person) => {
      const current = weeklyHours(person, "current", config.currentSchedules, config.weeks);
      const proposed = weeklyHours(person, "proposed", config.proposedSchedules, config.weeks);
      const currentSchedule = config.currentSchedules.get(person.id);
      const proposedSchedule = config.proposedSchedules.get(person.id);
      const averageDays = person.proposedWeeks.reduce((sum, days) => sum + days.length, 0) / config.weeks;
      const currentRest = DAYS.filter((_, day) => !person.currentDays.includes(day)).join(", ");
      const proposedRest = DAYS.filter((_, day) => !(person.proposedWeeks[0] || []).includes(day)).join(", ");
      const delta = proposed - current;
      return "<tr><th scope=\"row\"><strong>" + escapeHtml(person.name || person.code) + "</strong><span>" +
        escapeHtml(person.code + (person.team ? " · " + person.team : "")) + "</span></th><td>" + person.currentDays.length +
        "</td><td>" + (currentRest || "—") + "</td><td>" +
        formatNumber((currentSchedule.endMinute - currentSchedule.startMinute - currentSchedule.breakMinutes) / 60) +
        " h</td><td>" + formatNumber(current) + " h</td><td>" + formatNumber(averageDays) +
        "</td><td>" + (proposedRest || "—") + "</td><td>" +
        formatNumber((proposedSchedule.endMinute - proposedSchedule.startMinute - proposedSchedule.breakMinutes) / 60) +
        " h</td><td>" + formatNumber(proposed) + " h</td><td class=\"" +
        (delta > 0 ? "delta-up" : delta < 0 ? "delta-down" : "") + "\">" +
        (delta > 0 ? "+" : "") + formatNumber(delta) + " h</td></tr>";
    }).join("");
    return '<div class="table-scroll"><table class="hours-table"><thead><tr>' +
      "<th>Código / equipe</th><th>Dias atuais/sem.</th><th>Folgas atuais</th><th>Horas líquidas/dia atuais</th>" +
      "<th>Horas atuais/sem.</th><th>Dias propostos/sem. em média</th><th>Folgas propostas · S1</th>" +
      "<th>Horas líquidas/dia propostas</th><th>Horas propostas/sem. em média</th><th>Variação</th>" +
      "</tr></thead><tbody>" + rows + "</tbody></table></div>";
  }

  function renderCalculationSummary(config) {
    const company = currentCompany();
    const divisor = company && Number(company.divisor) > 0 ? Number(company.divisor) : null;
    const premium = company ? Number(company.overtimePremium) || 0 : 0;
    const rows = participants.map((person) => {
      const current = weeklyHours(person, "current", config.currentSchedules, config.weeks);
      const proposed = weeklyHours(person, "proposed", config.proposedSchedules, config.weeks);
      const salary = number(person.salary);
      const hourlyBase = salary == null ? null : person.payBasis === "Por hora" ? salary : (divisor ? salary / divisor : null);
      const overtimeHour = hourlyBase == null ? null : hourlyBase * (1 + premium / 100);
      return "<tr><th scope=\"row\"><strong>" + escapeHtml(person.name || person.code) + "</strong><span>" +
        escapeHtml(person.code) + "</span></th><td>" + formatNumber(current) + " h</td><td>" +
        formatNumber(proposed) + " h</td><td class=\"" + (proposed > current ? "delta-up" : proposed < current ? "delta-down" : "") + "\">" +
        (proposed > current ? "+" : "") + formatNumber(proposed - current) + " h</td><td>" +
        (salary == null ? "—" : formatCurrency(salary) + " / " + (person.payBasis === "Por hora" ? "h" : "mês")) + "</td><td>" +
        (hourlyBase == null ? "—" : formatCurrency(hourlyBase) + "/h") + "</td><td>" +
        (overtimeHour == null ? "—" : formatCurrency(overtimeHour) + "/h") + "</td></tr>";
    }).join("");
    const currentTotal = participants.reduce((sum, person) => sum + (weeklyHours(person, "current", config.currentSchedules, config.weeks) || 0), 0);
    const proposedTotal = participants.reduce((sum, person) => sum + (weeklyHours(person, "proposed", config.proposedSchedules, config.weeks) || 0), 0);
    const delta = proposedTotal - currentTotal;
    return '<div class="result-calc-grid"><article class="result-calc-card"><span>Total atual</span><strong>' + formatNumber(currentTotal) +
      ' h/sem.</strong><small>Soma das horas líquidas cadastradas</small></article><article class="result-calc-card"><span>Total proposto</span><strong>' +
      formatNumber(proposedTotal) + ' h/sem.</strong><small>Média semanal no ciclo</small></article><article class="result-calc-card"><span>Variação</span><strong class="' +
      (delta > 0 ? "delta-up" : delta < 0 ? "delta-down" : "") + '">' + (delta > 0 ? "+" : "") + formatNumber(delta) +
      ' h</strong><small>Proposta menos jornada atual</small></article></div><div class="table-scroll"><table class="calculation-table"><thead><tr>' +
      '<th>Empregado</th><th>Jornada atual</th><th>Proposta</th><th>Variação</th><th>Salário informado</th><th>Valor hora base</th><th>Hora extra estimada</th>' +
      "</tr></thead><tbody>" + rows + "</tbody></table></div><p class=\"calculation-note\">Valores-hora são aritmética informativa: salário mensal dividido pelo divisor informado pela empresa, ou valor cadastrado por hora. A hora extra usa o percentual informado. A página não determina horas extras devidas nem substitui a conferência da norma coletiva.</p>";
  }

  function demandHoursFor(config) {
    return config.operatingDays.reduce((dayTotal, day) => dayTotal +
      config.slots.reduce((slotTotal, slot) => slotTotal +
        (slot.end - slot.start) / 60 * config.targets.get(coverageTargetKey(day, slot.start)), 0), 0);
  }

  function renderDimensioningSummary(config) {
    const currentCoverage = buildCoverage("current", config.operatingDays, config.weeks,
      config.slots, config.currentSchedules, config.targets);
    const proposedCoverage = buildCoverage("proposed", config.operatingDays, config.weeks,
      config.slots, config.proposedSchedules, config.targets);
    const demandHours = demandHoursFor(config);
    const weeklyReference = number($("#referenceHours").value);
    const equivalentSchedules = weeklyReference && weeklyReference > 0 ? demandHours / weeklyReference : null;
    const uncoveredPersonHours = proposedCoverage.rows.reduce((sum, row) =>
      sum + row.totalMissing * (row.slot.end - row.slot.start) / 60, 0) / config.weeks;
    const peakTarget = config.targets.size ? Math.max.apply(null, Array.from(config.targets.values())) : 0;
    return '<div class="dimensioning-result"><div class="dimensioning-metrics"><article class="dimensioning-metric"><span>Equipe cadastrada</span><strong>' +
      participants.length + '</strong><small>Empregados na empresa ativa</small></article><article class="dimensioning-metric"><span>Demanda de cobertura</span><strong>' +
      formatNumber(demandHours) + ' h-pessoa/sem.</strong><small>Soma das horas simultâneas por faixa</small></article><article class="dimensioning-metric"><span>Jornadas equivalentes</span><strong>' +
      (equivalentSchedules == null ? '—' : formatNumber(equivalentSchedules, 1)) + '</strong><small>' +
      (equivalentSchedules == null ? 'Informe a jornada semanal de referência' : 'Relação matemática com ' + formatNumber(weeklyReference) + ' h/semana') +
      '</small></article><article class="dimensioning-metric"><span>Horas-pessoa em falta</span><strong>' +
      formatNumber(uncoveredPersonHours) + ' h/sem.</strong><small>Déficit acumulado na proposta, semana média</small></article><article class="dimensioning-metric"><span>Meta simultânea máxima</span><strong>' +
      peakTarget + '</strong><small>Pessoas necessárias ao mesmo tempo na faixa de maior demanda</small></article><article class="dimensioning-metric"><span>Faixas abaixo da meta</span><strong>' +
      proposedCoverage.gaps + '</strong><small>De ' + proposedCoverage.evaluated + ' blocos semanais · escala atual: ' + currentCoverage.gaps + ' lacunas</small></article></div>' +
      '<div class="result-section"><div class="result-section-head"><h3>Cobertura por horário</h3><p>Menor cobertura simultânea encontrada entre as semanas do ciclo.</p></div>' +
      renderCoverageTable(currentCoverage, proposedCoverage) + '</div><p class="calculation-note">A relação em jornadas equivalentes é apenas demanda de horas dividida pela referência semanal informada. Ela não monta uma escala nem considera descansos, intervalos, ausências ou regras coletivas. Use a tabela de cobertura para localizar faixas que precisam de ajuste.</p></div>';
  }

  function renderChecklist() {
    const target = $("#checklistItems");
    if (!target) return;
    const company = currentCompany();
    const operatingDays = $$('[data-operating-day]:checked').length;
    const timeRangeReady = parseTime($("#openingTime").value) != null && parseTime($("#closingTime").value) != null;
    const coverageReady = Boolean($("#minimumCoverage").value) ||
      ($$('[data-coverage-target]').length > 0 && $$('[data-coverage-target]').every((input) => input.value.trim() !== ""));
    const employeesReady = participants.length > 0 && participants.every((person) => person.name && person.code);
    const currentReady = participants.length > 0 && participants.every((person) => person.currentDays.length && person.currentStart && person.currentEnd && person.currentBreakMinutes !== "");
    const proposalReady = Boolean($("#scaleTemplate").value && cycleCount()) && participants.length > 0 &&
      participants.every((person) => person.proposedWeeks.length === cycleCount() && person.proposedWeeks.every((week) => week.length));
    const diagnosisReady = resultExists && $("#resultMessage").hidden && $("#staleMessage").hidden && !$("#results").hidden;
    const checklist = [
      [Boolean(company && company.name), "Empresa ativa", company ? company.name : "Cadastre uma empresa antes dos dados da equipe"],
      [Boolean(company && company.changeDate), "Data da virada definida", company && company.changeDate ? company.changeDate.split("-").reverse().join("/") : "Obrigatória no cadastro"],
      [Boolean(company && (!company.cnpj || validCnpj(company.cnpj))), "CNPJ conferido", company && company.cnpj ? company.cnpj : "Campo opcional"],
      [employeesReady, "Empregados identificados", participants.length ? participants.length + " registro(s) na empresa ativa" : "Adicione pelo menos um empregado"],
      [currentReady, "Jornadas atuais preenchidas", currentReady ? "Dias, entrada, saída e intervalo informados" : "Complete a jornada atual de cada empregado"],
      [Boolean(operatingDays && timeRangeReady && coverageReady), "Operação e meta configuradas", operatingDays && timeRangeReady && coverageReady ? "Dias, horários e cobertura informados" : "Defina dias, horários e uma meta de cobertura"],
      [proposalReady, "Nova escala configurada", proposalReady ? "Modelo, ciclo e dias de trabalho preenchidos" : "Escolha o modelo e complete a grade proposta"],
      [diagnosisReady, "Diagnóstico atualizado", diagnosisReady ? "Resultados correspondem aos dados atuais" : "Gere o diagnóstico após preencher os dados"]
    ];
    target.innerHTML = checklist.map((item) => '<div class="checklist-row' + (item[0] ? " is-done" : "") +
      '"><span class="checklist-indicator" aria-hidden="true">' + (item[0] ? "✓" : "·") +
      '</span><div><strong>' + escapeHtml(item[1]) + '</strong><small>' + escapeHtml(item[2]) + "</small></div></div>").join("");
  }

  function groupRows(config) {
    const groups = new Map();
    participants.forEach((person) => {
      const name = person.team || "Sem equipe/turno";
      if (!groups.has(name)) groups.set(name, { name, count: 0, current: 0, proposed: 0 });
      const group = groups.get(name);
      group.count += 1;
      group.current += weeklyHours(person, "current", config.currentSchedules, config.weeks) || 0;
      group.proposed += weeklyHours(person, "proposed", config.proposedSchedules, config.weeks) || 0;
    });
    return Array.from(groups.values()).map((group) =>
      "<tr><th scope=\"row\">" + escapeHtml(group.name) + "</th><td>" + group.count +
      "</td><td>" + formatNumber(group.current) + " h</td><td>" + formatNumber(group.proposed) +
      " h</td><td>" + (group.proposed - group.current > 0 ? "+" : "") +
      formatNumber(group.proposed - group.current) + " h</td></tr>"
    ).join("");
  }

  function renderAlerts(config, currentCoverage, proposedCoverage) {
    const items = [];
    if (currentCoverage.gaps) items.push({
      kind: "notice", title: "A escala atual tem lacunas de cobertura",
      text: currentCoverage.gaps + " intervalo(s) abaixo da meta; déficit acumulado de " +
        currentCoverage.deficit + " pessoa-hora(s) nos blocos avaliados."
    });
    if (proposedCoverage.gaps) items.push({
      kind: "warning", title: "A proposta tem lacunas de cobertura",
      text: proposedCoverage.gaps + " intervalo(s) abaixo da meta; déficit acumulado de " +
        proposedCoverage.deficit + " pessoa-hora(s) nos blocos avaliados."
    });
    config.warnings.forEach((message) => items.push({
      kind: "notice", title: "Revise uma premissa da grade", text: message
    }));
    if (!items.length) items.push({
      kind: "success", title: "Meta atingida nos blocos avaliados",
      text: "Leitura baseada nos dias, horários, intervalos e meta informados nesta simulação."
    });
    return '<ul class="alert-list">' + items.map((item) =>
      '<li class="alert-item ' + item.kind + '"><span class="alert-symbol" aria-hidden="true">' +
      (item.kind === "success" ? "✓" : "!") + "</span><div><strong>" + escapeHtml(item.title) +
      "</strong><span>" + escapeHtml(item.text) + "</span></div></li>"
    ).join("") + "</ul>";
  }

  function renderResults(config) {
    const currentSum = participants.reduce((sum, person) =>
      sum + weeklyHours(person, "current", config.currentSchedules, config.weeks), 0);
    const proposedSum = participants.reduce((sum, person) =>
      sum + weeklyHours(person, "proposed", config.proposedSchedules, config.weeks), 0);
    const delta = proposedSum - currentSum;
    const currentCoverage = buildCoverage("current", config.operatingDays, config.weeks,
      config.slots, config.currentSchedules, config.targets);
    const proposedCoverage = buildCoverage("proposed", config.operatingDays, config.weeks,
      config.slots, config.proposedSchedules, config.targets);
    const demandHours = config.operatingDays.reduce((dayTotal, day) => dayTotal +
      config.slots.reduce((slotTotal, slot) => slotTotal +
        (slot.end - slot.start) / 60 * config.targets.get(coverageTargetKey(day, slot.start)), 0), 0);

    return '<div class="results-content"><div class="result-summary-grid">' +
      '<article class="metric-card"><span>Horas atuais somadas</span><strong>' +
      formatNumber(currentSum) + ' h/sem.</strong><small>Horas líquidas no ciclo</small></article>' +
      '<article class="metric-card"><span>Horas propostas somadas</span><strong>' +
      formatNumber(proposedSum) + ' h/sem.</strong><small>Média das semanas do ciclo</small></article>' +
      '<article class="metric-card"><span>Variação de horas</span><strong class="' +
      (delta > 0 ? "delta-up" : delta < 0 ? "delta-down" : "") + '">' +
      (delta > 0 ? "+" : "") + formatNumber(delta) + ' h</strong><small>Proposta menos atual</small></article>' +
      '<article class="metric-card"><span>Blocos abaixo da meta</span><strong>' +
      proposedCoverage.gaps + '</strong><small>Proposta · de ' + proposedCoverage.evaluated + " blocos</small></article></div>" +
      '<div class="result-section"><div class="result-section-head"><h3>Alertas da simulação</h3>' +
      "<p>As mensagens explicam a meta e os valores considerados.</p></div>" +
      renderAlerts(config, currentCoverage, proposedCoverage) + "</div>" +
      '<div class="result-section"><div class="result-section-head"><h3>Jornada por código</h3>' +
      "<p>Horas diárias líquidas e média semanal do ciclo.</p></div>" + renderHoursTable(config) + "</div>" +
      '<div class="result-section"><div class="result-section-head"><h3>Resumo por equipe ou turno</h3>' +
      "<p>Os nomes e códigos são usados somente no relatório desta sessão.</p></div>" +
      '<div class="table-scroll"><table class="team-table"><thead><tr><th>Equipe / turno</th><th>Pessoas</th>' +
      "<th>Atual</th><th>Proposta</th><th>Variação</th></tr></thead><tbody>" + groupRows(config) +
      "</tbody></table></div></div>" +
      '<div class="result-section"><div class="result-section-head"><h3>Cobertura por faixa horária</h3>' +
      "<p>Mostra o menor número simultâneo entre as semanas. Se um intervalo cruzar qualquer parte do bloco, a pessoa não conta nesse bloco.</p></div>" +
      renderCoverageTable(currentCoverage, proposedCoverage) + "</div>" +
      '<div class="result-grid-bottom"><article class="formula-card"><p class="eyebrow">DEMANDA BRUTA DE COBERTURA</p>' +
      "<h3>" + formatNumber(demandHours) + " horas-pessoa/semana</h3>" +
      "<p>Somatório das faixas informadas, considerando a duração e a meta de cada horário em cada dia selecionado.</p>" +
      '<div class="formula-line">Σ (duração da faixa × meta da faixa) = ' +
      formatNumber(demandHours) + " horas-pessoa/semana</div>" +
      "<small>Demanda matemática informativa; não converte automaticamente em quadro de pessoas.</small></article>" +
      '<article class="unavailable-card"><span class="unavailable-tag">Referência descritiva</span>' +
      "<h3>Quadro final e custos</h3><p>A equivalência horária ajuda a visualizar a demanda, mas não determina o quadro necessário nem estima custos. A cobertura depende dos turnos, descansos, intervalos e condições informadas.</p></article></div>" +
      '<div class="assumptions-box"><strong>Premissas usadas</strong><span>Dias: ' +
      config.operatingDays.map((day) => DAYS[day]).join(", ") + " · Operação: " +
      escapeHtml($("#openingTime").value) + "–" + escapeHtml($("#closingTime").value) +
      " · Meta: " + ( $("#minimumCoverage").value
        ? "padrão de " + escapeHtml($("#minimumCoverage").value) + " pessoa(s), com valores por faixa"
        : "definida por faixa") + ", repetida nas semanas do ciclo · Ciclo: " + config.weeks +
      (config.weeks === 1 ? " semana" : " semanas") + " · Modelo: " +
      escapeHtml($("#scaleTemplate").selectedOptions[0].textContent) + ".</span>" +
      "<span>Horas líquidas = (saída − entrada, com ajuste de virada do dia − intervalo) × dias trabalhados; proposta é a média do ciclo.</span>" +
      "<span>Não é análise legal. Não inclui feriados por data, DSR, adicionais, encargos, faltas ou ausências.</span></div></div>";
  }

  function calculate() {
    if (!currentCompany()) {
      openCompanyForm();
      setMessage("companyMessage", "Cadastre uma empresa antes de gerar o diagnóstico.", "error");
      return;
    }
    participants = readPeople();
    const config = collectValidation();
    if (config.errors.length) {
      $("#results").innerHTML = '<div class="validation-panel"><h3>Complete os dados para calcular</h3><ul>' +
        config.errors.map((message) => "<li>" + escapeHtml(message) + "</li>").join("") + "</ul></div>";
      $("#results").hidden = false;
      $("#resultEmpty").hidden = true;
      $("#staleMessage").hidden = true;
      resultExists = true;
      $("#resultMessage").textContent = "Ainda faltam dados obrigatórios. Corrija os itens listados e calcule novamente.";
      $("#resultMessage").hidden = false;
      $("#calculationResults").innerHTML = '<div class="validation-panel"><h3>Dados incompletos</h3><p>Corrija os itens do diagnóstico para atualizar os cálculos.</p></div>';
      $("#dimensioningResults").innerHTML = '<div class="validation-panel"><h3>Dados incompletos</h3><p>Corrija os itens do diagnóstico para atualizar o dimensionamento.</p></div>';
      renderChecklist();
      say("Faltam dados para calcular a simulação.");
      return;
    }
    $("#results").innerHTML = renderResults(config);
    $("#calculationResults").innerHTML = renderCalculationSummary(config);
    $("#dimensioningResults").innerHTML = renderDimensioningSummary(config);
    $("#results").hidden = false;
    $("#resultEmpty").hidden = true;
    $("#staleMessage").hidden = true;
    $("#resultMessage").hidden = true;
    resultExists = true;
    renderChecklist();
    say("Comparação calculada somente nesta sessão.");
  }

  function clearSimulation(showStatus) {
    participants = [];
    nextPerson = 1;
    resultExists = false;
    coverageTargetValues = new Map();
    const workspace = $("#simulador");
    $$("input", workspace).forEach((input) => {
      if (input.type === "checkbox") input.checked = false;
      else input.value = "";
    });
    $$("select", workspace).forEach((select) => { select.selectedIndex = 0; });
    renderCoverageTargets();
    coverageTargetValues.clear();
    $("#results").innerHTML = "";
    $("#results").hidden = true;
    $("#resultEmpty").hidden = false;
    $("#staleMessage").hidden = true;
    $("#resultMessage").hidden = true;
    $("#calculationResults").innerHTML = '<div class="result-empty"><span class="empty-symbol" aria-hidden="true">Σ</span><strong>Os cálculos aparecem aqui</strong><span>Gere o diagnóstico depois de preencher os dados.</span></div>';
    $("#dimensioningResults").innerHTML = '<div class="result-empty"><span class="empty-symbol" aria-hidden="true">↗</span><strong>Dimensionamento após o diagnóstico</strong><span>Os resultados usam as metas e os horários configurados para a empresa.</span></div>';
    setMessage("participantMessage", "", "");
    setMessage("modelMessage", "", "");
    renderParticipants();
    const company = currentCompany();
    if (company) company.workspace = captureWorkspace();
    if (showStatus) say("Simulação limpa. Os campos estão vazios.");
  }

  function resetSession() {
    companies = [];
    activeCompanyId = "";
    editingCompanyId = "";
    pendingCompanyRemovalId = "";
    clearSimulation(false);
    fillCompanyForm(null);
    $("#companyForm").hidden = true;
    setMessage("companyMessage", "", "");
    renderCompanies();
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function csvCell(value) {
    return '"' + String(value == null ? "" : value).replace(/"/g, '""') + '"';
  }

  function exportCsv() {
    const active = currentCompany();
    if (active) active.workspace = captureWorkspace();
    const headers = ["Empresa", "CNPJ", "Atividade", "Data da virada", "Prevê 12x36", "Compensa repousos", "Divisor", "Compensa jornada até 10h", "Adicional extra (%)", "Empregado", "Código", "Admissão", "Cargo", "Equipe/turno", "Salário base", "Forma de pagamento", "Dias atuais", "Entrada atual", "Saída atual", "Intervalo atual (min)", "Início intervalo atual", "Dias propostos por semana", "Entrada proposta", "Saída proposta", "Intervalo proposto (min)", "Início intervalo proposto", "Ciclo (semanas)", "Modelo", "Abertura operação", "Fechamento operação", "Dias de operação", "Meta padrão", "Jornada semanal referência"];
    const rows = [headers];
    const dayNames = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
    companies.forEach((company) => {
      const workspace = company.id === activeCompanyId ? captureWorkspace() : (company.workspace || emptyWorkspace());
      const fields = workspace.fields || {};
      const people = workspace.participants || [];
      const common = [company.name, company.cnpj, company.activity, company.changeDate, company.has12x36,
        company.restCompensation, company.divisor, company.extendedDays, company.overtimePremium];
      const operation = [fields.openingTime, fields.closingTime,
        (workspace.operatingDays || []).map((day) => dayNames[day]).join(", "), fields.minimumCoverage, fields.referenceHours];
      const addPersonRow = (person) => rows.push(common.concat([
        person.name, person.code, person.admissionDate, person.role, person.team, person.salary, person.payBasis,
        (person.currentDays || []).map((day) => dayNames[day]).join(", "), person.currentStart, person.currentEnd,
        person.currentBreakMinutes, person.currentBreakStart,
        (person.proposedWeeks || []).map((week) => week.map((day) => dayNames[day]).join(",")).join(" | "),
        person.proposedStart, person.proposedEnd, person.proposedBreakMinutes, person.proposedBreakStart,
        fields.cycleWeeks, fields.scaleTemplate].concat(operation)));
      if (people.length) people.forEach(addPersonRow);
      else rows.push(common.concat(["", "", "", "", "", "", "", "", "", "", "", "", "", fields.proposalStart, fields.proposalEnd,
        fields.proposalBreakMinutes, fields.proposalBreakStart, fields.cycleWeeks, fields.scaleTemplate].concat(operation)));
    });
    const csv = "\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\r\n");
    downloadFile("gcont-empresas-e-escalas.csv", csv, "text/csv;charset=utf-8");
    setMessage("documentMessage", "Planilha CSV gerada para abrir no Excel.", "success");
  }

  function savedWorkspace(company) {
    return company.id === activeCompanyId ? captureWorkspace() : (company.workspace || emptyWorkspace());
  }

  function addWorkbookSheet(book, name, rows, headers) {
    const sheet = window.XLSX.utils.json_to_sheet(rows, { header: headers });
    sheet["!cols"] = headers.map((header) => ({ wch: Math.max(14, Math.min(34, header.length + 4)) }));
    window.XLSX.utils.book_append_sheet(book, sheet, name);
  }

  function exportXlsx() {
    if (!window.XLSX) {
      setMessage("documentMessage", "A biblioteca de planilhas não foi carregada. Atualize a página e tente novamente.", "error");
      return;
    }
    if (!companies.length) {
      setMessage("documentMessage", "Cadastre uma empresa antes de exportar os dados.", "error");
      return;
    }
    try {
      const workspaces = new Map(companies.map((company) => [company.id, savedWorkspace(company)]));
      const companyHeaders = ["Empresa", "CNPJ", "Atividade", "Data da virada", "Prevê 12x36?", "Compensa repousos?", "Divisor", "Autoriza jornada estendida?", "Adicional de hora extra (%)", "Empresa ativa"];
      const operationHeaders = ["Empresa", "CNPJ", "Dias de funcionamento", "Abertura", "Fechamento", "Meta padrão", "Jornada semanal referência", "Ciclo da escala (semanas)", "Modelo de escala", "Entrada padrão", "Saída padrão", "Intervalo padrão (min)", "Início padrão do intervalo", "Defasagem inicial (dias)", "Deslocamento semanal (dias)"];
      const employeeHeaders = ["Empresa", "CNPJ", "Nome", "Código", "Data de admissão", "Cargo", "Equipe / turno", "Salário base", "Forma de pagamento", "Dias atuais", "Entrada atual", "Saída atual", "Intervalo atual (min)", "Início intervalo atual", "Semanas propostas (JSON)", "Entrada proposta", "Saída proposta", "Intervalo proposto (min)", "Início intervalo proposto"];
      const targetHeaders = ["Empresa", "CNPJ", "Dia índice", "Dia", "Minutos desde meia-noite", "Meta de pessoas simultâneas"];
      const companyRows = [];
      const operationRows = [];
      const employeeRows = [];
      const targetRows = [];
      companies.forEach((company) => {
        const workspace = workspaces.get(company.id) || emptyWorkspace();
        const fields = workspace.fields || {};
        const cnpj = company.cnpj || "";
        companyRows.push({
          "Empresa": company.name, "CNPJ": cnpj, "Atividade": company.activity, "Data da virada": company.changeDate,
          "Prevê 12x36?": company.has12x36, "Compensa repousos?": company.restCompensation, "Divisor": company.divisor,
          "Autoriza jornada estendida?": company.extendedDays, "Adicional de hora extra (%)": company.overtimePremium,
          "Empresa ativa": company.id === activeCompanyId ? "Sim" : "Não"
        });
        operationRows.push({
          "Empresa": company.name, "CNPJ": cnpj, "Dias de funcionamento": JSON.stringify(workspace.operatingDays || []),
          "Abertura": fields.openingTime || "", "Fechamento": fields.closingTime || "", "Meta padrão": fields.minimumCoverage || "",
          "Jornada semanal referência": fields.referenceHours || "", "Ciclo da escala (semanas)": fields.cycleWeeks || "",
          "Modelo de escala": fields.scaleTemplate || "", "Entrada padrão": fields.proposalStart || "", "Saída padrão": fields.proposalEnd || "",
          "Intervalo padrão (min)": fields.proposalBreakMinutes || "", "Início padrão do intervalo": fields.proposalBreakStart || "",
          "Defasagem inicial (dias)": fields.participantOffset || "", "Deslocamento semanal (dias)": fields.weeklyRotation || ""
        });
        (workspace.participants || []).forEach((person) => employeeRows.push({
          "Empresa": company.name, "CNPJ": cnpj, "Nome": person.name || "", "Código": person.code || "",
          "Data de admissão": person.admissionDate || "", "Cargo": person.role || "", "Equipe / turno": person.team || "",
          "Salário base": person.salary || "", "Forma de pagamento": person.payBasis || "Mensal",
          "Dias atuais": JSON.stringify(person.currentDays || []), "Entrada atual": person.currentStart || "", "Saída atual": person.currentEnd || "",
          "Intervalo atual (min)": person.currentBreakMinutes || "", "Início intervalo atual": person.currentBreakStart || "",
          "Semanas propostas (JSON)": JSON.stringify(person.proposedWeeks || []), "Entrada proposta": person.proposedStart || "",
          "Saída proposta": person.proposedEnd || "", "Intervalo proposto (min)": person.proposedBreakMinutes || "",
          "Início intervalo proposto": person.proposedBreakStart || ""
        }));
        (workspace.targets || []).forEach((entry) => {
          const parts = String(entry[0]).split("|");
          if (parts.length !== 2 || entry[1] === "") return;
          const day = Number(parts[0]);
          const start = Number(parts[1]);
          if (!Number.isInteger(day) || !Number.isFinite(start)) return;
          targetRows.push({ "Empresa": company.name, "CNPJ": cnpj, "Dia índice": day, "Dia": DAYS[day] || "", "Minutos desde meia-noite": start, "Meta de pessoas simultâneas": entry[1] });
        });
      });
      const book = window.XLSX.utils.book_new();
      addWorkbookSheet(book, "Empresas", companyRows, companyHeaders);
      addWorkbookSheet(book, "Operação", operationRows, operationHeaders);
      addWorkbookSheet(book, "Empregados", employeeRows, employeeHeaders);
      addWorkbookSheet(book, "Metas por faixa", targetRows, targetHeaders);
      window.XLSX.writeFile(book, "gcont-empresas-empregados-escalas.xlsx", { compression: true });
      setMessage("documentMessage", "Arquivo Excel gerado com empresas, operação, empregados e metas por faixa.", "success");
    } catch (error) {
      setMessage("documentMessage", "Não foi possível gerar o Excel: " + (error.message || "erro inesperado"), "error");
    }
  }

  function normalizedHeader(value) {
    return String(value == null ? "" : value).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]+/g, " ").trim();
  }

  function workbookValue(row, aliases) {
    const normalized = {};
    Object.keys(row || {}).forEach((key) => { normalized[normalizedHeader(key)] = row[key]; });
    for (const alias of aliases) {
      const key = normalizedHeader(alias);
      if (Object.prototype.hasOwnProperty.call(normalized, key)) return normalized[key];
    }
    return "";
  }

  function workbookText(value) {
    return value == null ? "" : String(value).trim();
  }

  function workbookNumber(value) {
    if (value == null || value === "") return "";
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    let text = String(value).trim().replace(/R\$|\s/gi, "").replace(/[^0-9,.-]/g, "");
    if (text.includes(",")) text = text.replace(/\./g, "").replace(",", ".");
    const numeric = Number(text);
    return Number.isFinite(numeric) ? String(numeric) : "";
  }

  function workbookTime(value) {
    if (typeof value === "number" && value >= 0 && value < 1) {
      const minutes = Math.round(value * 1440) % 1440;
      return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
    }
    const text = workbookText(value);
    const match = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m)?$/i.exec(text);
    if (!match) return text;
    let hour = Number(match[1]);
    const minute = Number(match[2]);
    const suffix = (match[3] || "").toLowerCase();
    if (suffix && hour <= 12) hour = (hour % 12) + (suffix === "pm" ? 12 : 0);
    if (hour > 23 || minute > 59) return "";
    return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
  }

  function workbookDate(value) {
    if (typeof value === "number" && value >= 1 && value < 100000) {
      return new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000).toISOString().slice(0, 10);
    }
    const text = workbookText(value);
    const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
    if (br) return br[3] + "-" + br[2].padStart(2, "0") + "-" + br[1].padStart(2, "0");
    return text;
  }

  function workbookDays(value) {
    if (Array.isArray(value)) return value.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
    let text = workbookText(value);
    if (!text) return [];
    try {
      const json = JSON.parse(text);
      if (Array.isArray(json)) return json.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
    } catch (_) { /* A comma-separated weekday list is also accepted. */ }
    return text.split(/[,;|/]+/).map((part) => {
      const token = normalizedHeader(part).replace(/\s/g, "");
      if (/^[0-6]$/.test(token)) return Number(token);
      const index = DAYS.findIndex((day, i) => token.startsWith(normalizedHeader(day).slice(0, 3)) || token.startsWith(normalizedHeader(DAY_FULL[i]).slice(0, 3)));
      return index;
    }).filter((day) => day >= 0);
  }

  function workbookWeeks(value, count) {
    const fallback = Math.max(1, Number(count) || 1);
    if (Array.isArray(value)) return value.map(workbookDays);
    const text = workbookText(value);
    if (text) {
      try {
        const json = JSON.parse(text);
        if (Array.isArray(json)) return json.map(workbookDays);
      } catch (_) { /* Accept the displayed week-separated format as well. */ }
      if (text.includes("|")) return text.split("|").map(workbookDays);
      return [workbookDays(text)];
    }
    return Array.from({ length: fallback }, () => []);
  }

  function workbookCompanyKey(name, cnpj) {
    return normalizedHeader(name) + "|" + compactCnpj(cnpj || "");
  }

  async function importWorkbookFile(file) {
    try {
      if (!window.XLSX) throw new Error("A biblioteca de planilhas não foi carregada. Atualize a página e tente novamente.");
      const workbook = window.XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
      const sheets = workbook.SheetNames.map((name) => ({
        name,
        rows: window.XLSX.utils.sheet_to_json(workbook.Sheets[name], { defval: "", raw: false })
      }));
      const findSheet = (name) => sheets.find((sheet) => normalizedHeader(sheet.name) === normalizedHeader(name));
      const companiesSheet = findSheet("Empresas");
      const companiesData = companiesSheet ? companiesSheet.rows : [];
      const fullSession = companiesData.some((row) => workbookText(workbookValue(row, ["Empresa", "Nome da empresa", "Nome"])));
      if (fullSession) {
        const importedCompanies = [];
        const companyMap = new Map();
        let activeImportedId = "";
        companiesData.forEach((row, index) => {
          const name = workbookText(workbookValue(row, ["Empresa", "Nome da empresa", "Nome"]));
          if (!name) return;
          const cnpj = formatCnpj(workbookValue(row, ["CNPJ"]));
          const key = workbookCompanyKey(name, cnpj);
          if (companyMap.has(key)) return;
          const company = {
            id: "imported-company-" + Date.now() + "-" + index,
            name,
            cnpj,
            activity: normalizedHeader(workbookValue(row, ["Atividade"])) === "comercio" ? "Comércio" : "Outra",
            changeDate: workbookDate(workbookValue(row, ["Data da virada", "Data da virada da escala"])),
            has12x36: normalizedHeader(workbookValue(row, ["Prevê 12x36?", "Prevê 12x36"])) === "sim" ? "Sim" : "Não",
            restCompensation: normalizedHeader(workbookValue(row, ["Compensa repousos?", "Compensa repousos"])) === "sim" ? "Sim" : "Não",
            divisor: workbookNumber(workbookValue(row, ["Divisor"])),
            extendedDays: normalizedHeader(workbookValue(row, ["Autoriza jornada estendida?", "Compensa jornada até 10h"])) === "sim" ? "Sim" : "Não",
            overtimePremium: workbookNumber(workbookValue(row, ["Adicional de hora extra (%)", "Adicional extra (%)"])) || "50",
            workspace: emptyWorkspace()
          };
          companyMap.set(key, company);
          importedCompanies.push(company);
          const active = normalizedHeader(workbookValue(row, ["Empresa ativa", "Ativa"]));
          if (["sim", "true", "1", "yes"].includes(active)) activeImportedId = company.id;
        });
        if (!importedCompanies.length) throw new Error("A planilha não contém empresas com nome preenchido.");
        const matchCompany = (row) => companyMap.get(workbookCompanyKey(
          workbookValue(row, ["Empresa", "Nome da empresa", "Nome"]), workbookValue(row, ["CNPJ"])
        )) || importedCompanies.find((company) => normalizedHeader(company.name) === normalizedHeader(workbookValue(row, ["Empresa", "Nome da empresa", "Nome"])));
        const operationSheet = findSheet("Operação");
        (operationSheet ? operationSheet.rows : []).forEach((row) => {
          const company = matchCompany(row);
          if (!company) return;
          const fields = company.workspace.fields;
          fields.openingTime = workbookTime(workbookValue(row, ["Abertura"]));
          fields.closingTime = workbookTime(workbookValue(row, ["Fechamento"]));
          fields.minimumCoverage = workbookNumber(workbookValue(row, ["Meta padrão", "Meta padrão de cobertura"]));
          fields.referenceHours = workbookNumber(workbookValue(row, ["Jornada semanal referência", "Jornada semanal de referência"]));
          fields.cycleWeeks = workbookNumber(workbookValue(row, ["Ciclo da escala (semanas)", "Ciclo (semanas)"]));
          fields.scaleTemplate = workbookText(workbookValue(row, ["Modelo de escala", "Modelo"]));
          fields.proposalStart = workbookTime(workbookValue(row, ["Entrada padrão"]));
          fields.proposalEnd = workbookTime(workbookValue(row, ["Saída padrão"]));
          fields.proposalBreakMinutes = workbookNumber(workbookValue(row, ["Intervalo padrão (min)", "Intervalo padrão (minutos)"]));
          fields.proposalBreakStart = workbookTime(workbookValue(row, ["Início padrão do intervalo"]));
          fields.participantOffset = workbookNumber(workbookValue(row, ["Defasagem inicial (dias)"]));
          fields.weeklyRotation = workbookNumber(workbookValue(row, ["Deslocamento semanal (dias)"]));
          company.workspace.operatingDays = workbookDays(workbookValue(row, ["Dias de funcionamento", "Dias da operação"]));
        });
        const employeeSheet = findSheet("Empregados");
        (employeeSheet ? employeeSheet.rows : []).forEach((row, index) => {
          const company = matchCompany(row);
          if (!company) return;
          const weeks = Number(company.workspace.fields.cycleWeeks) || 1;
          const proposedWeeks = workbookWeeks(workbookValue(row, ["Semanas propostas (JSON)", "Dias propostos por semana", "Dias propostos"]), weeks);
          company.workspace.participants.push({
            id: "imported-person-" + (company.workspace.participants.length + 1) + "-" + index,
            name: workbookText(workbookValue(row, ["Nome", "Nome completo", "Empregado"])),
            code: workbookText(workbookValue(row, ["Código", "Codigo temporário", "Matrícula", "Matricula"])),
            admissionDate: workbookDate(workbookValue(row, ["Data de admissão", "Admissão", "Data de admissao"])),
            role: workbookText(workbookValue(row, ["Cargo", "Função", "Funcao"])),
            team: workbookText(workbookValue(row, ["Equipe / turno", "Equipe", "Turno", "Equipe/turno"])),
            salary: workbookNumber(workbookValue(row, ["Salário base", "Salário", "Salario base", "Salario", "Valor hora"])),
            payBasis: normalizedHeader(workbookValue(row, ["Forma de pagamento", "Forma pagamento"])) === "por hora" ? "Por hora" : "Mensal",
            currentDays: workbookDays(workbookValue(row, ["Dias atuais", "Dias da escala atual", "Dias de trabalho atuais"])),
            currentStart: workbookTime(workbookValue(row, ["Entrada atual"])),
            currentEnd: workbookTime(workbookValue(row, ["Saída atual"])),
            currentBreakMinutes: workbookNumber(workbookValue(row, ["Intervalo atual (min)", "Intervalo atual (minutos)"])),
            currentBreakStart: workbookTime(workbookValue(row, ["Início intervalo atual", "Início do intervalo atual"])),
            proposedWeeks,
            proposedStart: workbookTime(workbookValue(row, ["Entrada proposta"])),
            proposedEnd: workbookTime(workbookValue(row, ["Saída proposta"])),
            proposedBreakMinutes: workbookNumber(workbookValue(row, ["Intervalo proposto (min)", "Intervalo proposto (minutos)"])),
            proposedBreakStart: workbookTime(workbookValue(row, ["Início intervalo proposto", "Início do intervalo proposto"]))
          });
        });
        const targetsSheet = findSheet("Metas por faixa");
        (targetsSheet ? targetsSheet.rows : []).forEach((row) => {
          const company = matchCompany(row);
          if (!company) return;
          const day = Number(workbookValue(row, ["Dia índice", "Índice do dia"]));
          const start = Number(workbookValue(row, ["Minutos desde meia-noite", "Minuto inicial"]));
          const target = workbookNumber(workbookValue(row, ["Meta de pessoas simultâneas", "Meta", "Pessoas simultâneas"]));
          if (Number.isInteger(day) && day >= 0 && day <= 6 && Number.isFinite(start) && target !== "") {
            company.workspace.targets.push([coverageTargetKey(day, start), target]);
          }
        });
        importedCompanies.forEach((company) => {
          company.workspace = sanitizeWorkspace(company.workspace);
          company.workspace.nextPerson = company.workspace.participants.length + 1;
        });
        companies = importedCompanies;
        activeCompanyId = activeImportedId || companies[0].id;
        pendingCompanyRemovalId = "";
        editingCompanyId = "";
        $("#companyForm").hidden = true;
        applyWorkspace(currentCompany().workspace);
        renderCompanies();
        setMessage("documentMessage", "Sessão Excel importada: " + companies.length + " empresa(s). Confira os campos e gere novamente o diagnóstico.", "success");
        say("Sessão importada da planilha Excel.");
        return;
      }

      const employeeSheet = findSheet("Empregados") || sheets.find((sheet) => sheet.rows.length);
      if (!employeeSheet) throw new Error("Não encontrei uma aba com linhas de empregados.");
      const company = currentCompany();
      if (!company) throw new Error("Cadastre e ative uma empresa antes de importar apenas a lista de empregados.");
      const employeeCompanyNames = Array.from(new Set(employeeSheet.rows.map((row) => workbookText(workbookValue(row, ["Empresa", "Nome da empresa"]))).filter(Boolean)));
      if (employeeCompanyNames.some((name) => normalizedHeader(name) !== normalizedHeader(company.name))) {
        throw new Error("A planilha identifica outra empresa. Ative a empresa correspondente ou importe um arquivo completo exportado pelo sistema.");
      }
      participants = readPeople();
      const weeks = cycleCount() || 1;
      let importedCount = 0;
      employeeSheet.rows.forEach((row) => {
        const name = workbookText(workbookValue(row, ["Nome", "Nome completo", "Empregado"]));
        const code = workbookText(workbookValue(row, ["Código", "Codigo", "Código temporário", "Matrícula", "Matricula"]));
        if (!name && !code) return;
        const proposedWeeks = workbookWeeks(workbookValue(row, ["Semanas propostas (JSON)", "Dias propostos por semana", "Dias propostos"]), weeks);
        participants.push({
          id: "person-" + nextPerson++, code: code || "P" + String(nextPerson - 1).padStart(2, "0"), name,
          admissionDate: workbookDate(workbookValue(row, ["Data de admissão", "Admissão", "Data de admissao"])),
          role: workbookText(workbookValue(row, ["Cargo", "Função", "Funcao"])),
          team: workbookText(workbookValue(row, ["Equipe / turno", "Equipe", "Turno", "Equipe/turno"])),
          salary: workbookNumber(workbookValue(row, ["Salário base", "Salário", "Salario base", "Salario", "Valor hora"])),
          payBasis: normalizedHeader(workbookValue(row, ["Forma de pagamento", "Forma pagamento"])) === "por hora" ? "Por hora" : "Mensal",
          currentDays: workbookDays(workbookValue(row, ["Dias atuais", "Dias da escala atual", "Dias de trabalho atuais"])),
          currentStart: workbookTime(workbookValue(row, ["Entrada atual"])), currentEnd: workbookTime(workbookValue(row, ["Saída atual"])),
          currentBreakMinutes: workbookNumber(workbookValue(row, ["Intervalo atual (min)", "Intervalo atual (minutos)"])),
          currentBreakStart: workbookTime(workbookValue(row, ["Início intervalo atual", "Início do intervalo atual"])),
          proposedWeeks, proposedStart: workbookTime(workbookValue(row, ["Entrada proposta"])),
          proposedEnd: workbookTime(workbookValue(row, ["Saída proposta"])),
          proposedBreakMinutes: workbookNumber(workbookValue(row, ["Intervalo proposto (min)", "Intervalo proposto (minutos)" ])),
          proposedBreakStart: workbookTime(workbookValue(row, ["Início intervalo proposto", "Início do intervalo proposto"]))
        });
        importedCount += 1;
      });
      if (!importedCount) throw new Error("Não encontrei empregados com nome ou código preenchido.");
      renderParticipants();
      company.workspace = captureWorkspace();
      markStale();
      setMessage("documentMessage", importedCount + " empregado(s) importado(s) para " + company.name + ". Confira os dados e gere o diagnóstico.", "success");
      say(importedCount + " empregados importados para a empresa ativa.");
    } catch (error) {
      setMessage("documentMessage", error.message || "Não foi possível importar a planilha.", "error");
    }
  }

  function exportPdf() {
    const company = currentCompany();
    if (!company) {
      setMessage("documentMessage", "Cadastre e ative uma empresa antes de gerar o relatório.", "error");
      return;
    }
    if (!window.jspdf || !window.jspdf.jsPDF) {
      setMessage("documentMessage", "A biblioteca de PDF não foi carregada. Atualize a página e tente novamente.", "error");
      return;
    }
    try {
      company.workspace = captureWorkspace();
      participants = readPeople();
      const fields = captureWorkspace().fields;
      const doc = new window.jspdf.jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      if (typeof doc.autoTable !== "function") throw new Error("O gerador das tabelas do PDF não foi carregado.");
      const pageWidth = doc.internal.pageSize.getWidth();
      doc.setFillColor(17, 17, 16);
      doc.rect(0, 0, pageWidth, 27, "F");
      doc.setTextColor(250, 211, 43);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(17);
      doc.text("GCONT | JORNADAS & ESCALAS", 14, 12);
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.text("Relatório de simulação · " + new Intl.DateTimeFormat("pt-BR").format(new Date()), 14, 20);
      doc.setTextColor(17, 17, 16);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text("Empresa", 14, 37);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.text("Nome: " + company.name + "  |  CNPJ: " + (company.cnpj || "não informado"), 14, 43);
      doc.text("Atividade: " + company.activity + "  |  Virada da escala: " + (company.changeDate ? company.changeDate.split("-").reverse().join("/") : "não informada"), 14, 49);
      doc.text("Parâmetros coletivos informados: 12x36 " + company.has12x36 + " · compensação de repousos " + company.restCompensation +
        " · jornada estendida " + company.extendedDays + " · divisor " + (company.divisor || "não informado") + " · adicional " + company.overtimePremium + "%", 14, 55, { maxWidth: pageWidth - 28 });
      doc.setFont("helvetica", "bold");
      doc.text("Operação e cenário", 14, 65);
      doc.setFont("helvetica", "normal");
      const operatingDays = $$('[data-operating-day]:checked').map((input) => DAYS[Number(input.dataset.operatingDay)]).join(", ") || "não informados";
      const cycleLabel = fields.cycleWeeks ? fields.cycleWeeks + (fields.cycleWeeks === "1" ? " semana" : " semanas") : "não definido";
      doc.text("Dias: " + operatingDays + "  |  Horário: " + (fields.openingTime || "—") + "–" + (fields.closingTime || "—") +
        "  |  Meta padrão: " + (fields.minimumCoverage || "por faixa") + "  |  Ciclo: " + cycleLabel + "  |  Modelo: " + (fields.scaleTemplate || "não definido"), 14, 71, { maxWidth: pageWidth - 28 });
      const employeeRows = participants.map((person) => {
        const currentDays = (person.currentDays || []).map((day) => DAYS[day]).join(", ") || "—";
        const proposalWeeks = (person.proposedWeeks || []).map((week, index) => "S" + (index + 1) + ": " + week.map((day) => DAYS[day]).join(", ")).join("\n") || "—";
        return [person.name || "—", person.code || "—", person.role || "—", person.team || "—", currentDays,
          (person.currentStart || "—") + "–" + (person.currentEnd || "—"), (person.proposedStart || fields.proposalStart || "—") + "–" + (person.proposedEnd || fields.proposalEnd || "—"),
          proposalWeeks, person.salary ? formatCurrency(Number(person.salary)) + (person.payBasis === "Por hora" ? "/h" : "/mês") : "—"];
      });
      doc.autoTable({
        startY: 78,
        head: [["Empregado", "Código", "Cargo", "Equipe", "Dias atuais", "Horário atual", "Horário proposto", "Dias propostos", "Salário informado"]],
        body: employeeRows.length ? employeeRows : [["Nenhum empregado cadastrado", "—", "—", "—", "—", "—", "—", "—", "—"]],
        theme: "grid", margin: { left: 14, right: 14 }, styles: { font: "helvetica", fontSize: 7, cellPadding: 2.2, overflow: "linebreak" },
        headStyles: { fillColor: [17, 17, 16], textColor: [250, 211, 43], fontStyle: "bold" },
        alternateRowStyles: { fillColor: [248, 248, 244] },
        columnStyles: { 0: { cellWidth: 33 }, 1: { cellWidth: 17 }, 2: { cellWidth: 27 }, 3: { cellWidth: 22 }, 4: { cellWidth: 29 }, 5: { cellWidth: 24 }, 6: { cellWidth: 27 }, 7: { cellWidth: 45 }, 8: { cellWidth: 27 } }
      });
      const config = collectValidation();
      if (!config.errors.length) {
        const currentCoverage = buildCoverage("current", config.operatingDays, config.weeks, config.slots, config.currentSchedules, config.targets);
        const proposedCoverage = buildCoverage("proposed", config.operatingDays, config.weeks, config.slots, config.proposedSchedules, config.targets);
        const demand = demandHoursFor(config);
        const reference = number(fields.referenceHours);
        const equivalent = reference && reference > 0 ? formatNumber(demand / reference, 1) : "não informadas";
        doc.addPage();
        doc.setFont("helvetica", "bold");
        doc.setFontSize(13);
        doc.text("Diagnóstico e dimensionamento descritivo", 14, 18);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.text("Demanda: " + formatNumber(demand) + " h-pessoa/semana  |  Jornadas equivalentes pela referência: " + equivalent +
          "  |  Lacunas propostas: " + proposedCoverage.gaps + "  |  Lacunas atuais: " + currentCoverage.gaps, 14, 25, { maxWidth: pageWidth - 28 });
        const coverageRows = currentCoverage.rows.map((row, index) => {
          const next = proposedCoverage.rows[index];
          return [DAY_FULL[row.day], row.slot.label, row.target, row.minimum, next.minimum, Math.max(0, row.target - next.minimum)];
        });
        doc.autoTable({
          startY: 32,
          head: [["Dia", "Faixa", "Meta simultânea", "Atual · mínimo", "Proposta · mínimo", "Falta na proposta"]],
          body: coverageRows,
          theme: "grid", margin: { left: 14, right: 14 }, styles: { font: "helvetica", fontSize: 8, cellPadding: 2.5 },
          headStyles: { fillColor: [17, 17, 16], textColor: [250, 211, 43], fontStyle: "bold" },
          alternateRowStyles: { fillColor: [248, 248, 244] }
        });
        let noteY = doc.lastAutoTable.finalY + 8;
        if (noteY > 185) { doc.addPage(); noteY = 20; }
        doc.setFontSize(8);
        doc.text("Cálculo informativo com base nos horários, dias e metas preenchidos. A relação de jornadas equivalentes é uma divisão de horas e não valida uma escala, quadro final ou regra coletiva.", 14, noteY, { maxWidth: pageWidth - 28 });
      } else {
        doc.setFontSize(8);
        doc.text("Diagnóstico não gerado: complete a operação, os empregados e a escala para incluir a cobertura no relatório.", 14, doc.lastAutoTable.finalY + 8, { maxWidth: pageWidth - 28 });
      }
      const slug = normalizedHeader(company.name).replace(/\s+/g, "-").slice(0, 40) || "empresa";
      doc.save("gcont-relatorio-" + slug + ".pdf");
      setMessage("documentMessage", "Relatório PDF gerado para " + company.name + ".", "success");
    } catch (error) {
      setMessage("documentMessage", "Não foi possível gerar o PDF: " + (error.message || "erro inesperado"), "error");
    }
  }

  function exportJson() {
    const active = currentCompany();
    if (active) active.workspace = captureWorkspace();
    const backup = { format: "gcont-jornadas", version: 1, activeCompanyId, companies };
    downloadFile("gcont-backup-sessao.json", JSON.stringify(backup, null, 2), "application/json;charset=utf-8");
    setMessage("documentMessage", "Backup da sessão gerado. Guarde o arquivo em local seguro; ele pode conter CNPJ, nomes e salários.", "success");
  }

  function sanitizeWorkspace(source) {
    const data = source && typeof source === "object" ? source : {};
    const allowedFields = ["openingTime", "closingTime", "minimumCoverage", "referenceHours", "cycleWeeks",
      "scaleTemplate", "proposalStart", "proposalEnd", "proposalBreakMinutes", "proposalBreakStart", "participantOffset", "weeklyRotation"];
    const fields = {};
    allowedFields.forEach((id) => { fields[id] = String((data.fields || {})[id] || ""); });
    const participantsData = Array.isArray(data.participants) ? data.participants : [];
    return {
      fields,
      operatingDays: Array.isArray(data.operatingDays) ? data.operatingDays.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6) : [],
      targets: Array.isArray(data.targets) ? data.targets.filter((entry) => Array.isArray(entry) && entry.length === 2).map((entry) => [String(entry[0]), String(entry[1])]) : [],
      participants: participantsData.map((person, index) => ({
        id: "person-" + (index + 1), code: String(person.code || ""), name: String(person.name || ""),
        admissionDate: String(person.admissionDate || ""), role: String(person.role || ""), team: String(person.team || ""),
        salary: String(person.salary || ""), payBasis: person.payBasis === "Por hora" ? "Por hora" : "Mensal",
        currentDays: Array.isArray(person.currentDays) ? person.currentDays.map(Number).filter((day) => day >= 0 && day <= 6) : [],
        currentStart: String(person.currentStart || ""), currentEnd: String(person.currentEnd || ""),
        currentBreakMinutes: String(person.currentBreakMinutes || ""), currentBreakStart: String(person.currentBreakStart || ""),
        proposedWeeks: Array.isArray(person.proposedWeeks) ? person.proposedWeeks.map((week) => Array.isArray(week) ? week.map(Number).filter((day) => day >= 0 && day <= 6) : []) : [],
        proposedStart: String(person.proposedStart || ""), proposedEnd: String(person.proposedEnd || ""),
        proposedBreakMinutes: String(person.proposedBreakMinutes || ""), proposedBreakStart: String(person.proposedBreakStart || "")
      })),
      nextPerson: Math.max(1, Number(data.nextPerson) || participantsData.length + 1)
    };
  }

  async function importJsonFile(file) {
    try {
      const data = JSON.parse(await file.text());
      if (!data || data.format !== "gcont-jornadas" || data.version !== 1 || !Array.isArray(data.companies)) {
        throw new Error("Formato de backup não reconhecido.");
      }
      const restored = data.companies.filter((item) => item && typeof item.name === "string" && item.name.trim()).map((item, index) => ({
        id: "restored-company-" + (index + 1), name: item.name.trim(), cnpj: formatCnpj(item.cnpj || ""),
        activity: item.activity === "Comércio" ? "Comércio" : "Outra", changeDate: String(item.changeDate || ""),
        has12x36: item.has12x36 === "Sim" ? "Sim" : "Não", restCompensation: item.restCompensation === "Sim" ? "Sim" : "Não",
        divisor: String(item.divisor || ""), extendedDays: item.extendedDays === "Sim" ? "Sim" : "Não",
        overtimePremium: String(item.overtimePremium || "50"), workspace: sanitizeWorkspace(item.workspace)
      }));
      if (!restored.length) throw new Error("O arquivo não contém empresas válidas.");
      companies = restored;
      const activeIndex = data.companies.findIndex((item) => item.id === data.activeCompanyId);
      activeCompanyId = restored[Math.max(0, activeIndex)].id;
      pendingCompanyRemovalId = "";
      editingCompanyId = "";
      $("#companyForm").hidden = true;
      applyWorkspace(currentCompany().workspace);
      renderCompanies();
      setMessage("documentMessage", companies.length + " empresa(s) restaurada(s) do backup selecionado.", "success");
      say("Backup importado nesta sessão.");
    } catch (error) {
      setMessage("documentMessage", error.message || "Não foi possível ler o backup.", "error");
    }
  }

  function updateFlowNav(section) {
    const current = section || window.location.hash || "#inicio";
    $$(".flow-nav a").forEach((link) => {
      if (link.getAttribute("href") === current) link.setAttribute("aria-current", "step");
      else link.removeAttribute("aria-current");
    });
  }

  function syncFlowNavToScroll() {
    const marker = window.scrollY + 150;
    let current = "#inicio";
    $$(".flow-nav a").forEach((link) => {
      const target = $(link.getAttribute("href"));
      if (target && target.getBoundingClientRect().top + window.scrollY <= marker) {
        current = link.getAttribute("href");
      }
    });
    updateFlowNav(current);
  }

  let flowNavFramePending = false;
  window.addEventListener("scroll", () => {
    if (flowNavFramePending) return;
    flowNavFramePending = true;
    window.requestAnimationFrame(() => {
      syncFlowNavToScroll();
      flowNavFramePending = false;
    });
  }, { passive: true });
  window.addEventListener("resize", syncFlowNavToScroll);

  document.addEventListener("click", (event) => {
    const quickLink = event.target.closest(".hero-steps a");
    if (quickLink && !currentCompany()) {
      event.preventDefault();
      openCompanyForm();
      $("#empresas").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const control = event.target.closest("[data-action]");
    if (!control) return;
    if (control.dataset.action === "clear") { clearSimulation(true); return; }
    if (control.dataset.action === "start-5x2") {
      if (!currentCompany()) {
        openCompanyForm();
        $("#empresas").scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      $("#cycleWeeks").value = "1";
      $("#scaleTemplate").value = "5x2";
      $("#participantOffset").value = "0";
      $("#weeklyRotation").value = "0";
      resizeCycle();
      window.location.hash = "operacao";
      say("Modelo 5x2 selecionado. Informe a operação e a escala atual, adicione códigos e aplique o modelo à grade.");
      return;
    }
    if (control.dataset.action === "new-company") { openCompanyForm(); $("#companyForm").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    if (control.dataset.action === "save-company") { saveCompany(); return; }
    if (control.dataset.action === "cancel-company") {
      editingCompanyId = "";
      $("#companyForm").hidden = true;
      setMessage("companyMessage", "", "");
      return;
    }
    if (control.dataset.action === "activate-company") { setActiveCompany(control.dataset.id); return; }
    if (control.dataset.action === "edit-company") { openCompanyForm(control.dataset.id); return; }
    if (control.dataset.action === "remove-company") { removeCompany(control.dataset.id); return; }
    if (control.dataset.action === "export-csv") { exportCsv(); return; }
    if (control.dataset.action === "export-xlsx") { exportXlsx(); return; }
    if (control.dataset.action === "import-xlsx") { $("#workbookFile").click(); return; }
    if (control.dataset.action === "export-pdf") { exportPdf(); return; }
    if (control.dataset.action === "export-json") { exportJson(); return; }
    if (control.dataset.action === "import-json") { $("#restoreFile").click(); return; }
    if (control.dataset.action === "print-report") { window.print(); return; }
    if (control.dataset.action === "add-person") { addPerson(); return; }
    if (control.dataset.action === "remove-person") {
      participants = readPeople().filter((person) => person.id !== control.dataset.id);
      renderParticipants();
      markStale();
      say("Linha removida da simulação temporária.");
      return;
    }
    if (control.dataset.action === "apply-model") { applyModel(); return; }
    if (control.dataset.action === "calculate") calculate();
  });

  document.addEventListener("change", (event) => {
    const target = event.target;
    if (target.id === "activeCompany") { setActiveCompany(target.value); return; }
    if (target.id === "restoreFile" && target.files && target.files[0]) {
      importJsonFile(target.files[0]);
      target.value = "";
      return;
    }
    if (target.id === "workbookFile" && target.files && target.files[0]) {
      importWorkbookFile(target.files[0]);
      target.value = "";
      return;
    }
    if (target.id === "cycleWeeks") { resizeCycle(); return; }
    if (target.matches("#openingTime, #closingTime, [data-operating-day]")) renderCoverageTargets();
    if (target.matches("[data-current-day], [data-proposed-week], [data-operating-day], #scaleTemplate")) {
      participants = readPeople();
      renderCalendar();
      markStale();
    }
  });

  document.addEventListener("input", (event) => {
    const target = event.target;
    if (target.id === "companyCnpj") { target.value = formatCnpj(target.value); return; }
    if (!target.matches("input, select") || !target.closest("#simulador")) return;
    if (target.matches("#openingTime, #closingTime")) renderCoverageTargets();
    if (target.id === "minimumCoverage") updateCoverageTargetPlaceholders();
    if (target.matches("[data-coverage-target]")) {
      coverageTargetValues.set(
        coverageTargetKey(Number(target.dataset.targetDay), Number(target.dataset.targetStart)),
        target.value
      );
    }
    if (target.closest(".participant-card")) {
      participants = readPeople();
      renderCalendar();
    }
    markStale();
  });

  window.addEventListener("pagehide", resetSession);
  window.addEventListener("pageshow", (event) => { if (event.persisted) resetSession(); });
  window.addEventListener("hashchange", () => {
    updateFlowNav();
    syncFlowNavToScroll();
  });
  initializeBrandImages();
  fillCompanyForm(null);
  renderCoverageTargets();
  renderParticipants();
  renderCompanies();
  syncFlowNavToScroll();
})(); 
