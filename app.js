(() => {
  "use strict";

  const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const DAY_FULL = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"];
  const MONTH_NAMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  const NATIONAL_HOLIDAYS = {
    "01-01": "Confraternização Universal", "04-21": "Tiradentes", "05-01": "Dia do Trabalho",
    "09-07": "Independência do Brasil", "10-12": "Nossa Senhora Aparecida", "11-02": "Finados",
    "11-15": "Proclamação da República", "11-20": "Consciência Negra", "12-25": "Natal"
  };
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  let companies = [];
  let activeCompanyId = "";
  let editingCompanyId = "";
  let pendingCompanyRemovalId = "";
  let participants = [];
  let editingPersonId = "";
  let editingPersonOriginal = null;
  let nextPerson = 1;
  let resultExists = false;
  let activeTab = "inicio";
  let activeScaleWeek = 0;
  let pdfImportRows = [];
  let pdfJsPromise = null;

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
    return Number.isInteger(count) && count >= 1 && count <= 6 ? count : 0;
  }

  function setMessage(id, message, kind) {
    const element = $("#" + id);
    if (!element) return;
    element.textContent = message || "";
    element.className = "action-message" + (kind ? " " + kind : "");
    element.hidden = !message;
  }

  function setImportMessage(message, kind) {
    setMessage("companyImportMessage", message, kind);
    setMessage("employeeImportMessage", message, kind);
    setMessage("documentMessage", message, kind);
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
    const now = new Date();
    const fields = {
      openingTime: "", closingTime: "", minimumCoverage: "", referenceHours: "", proposalStart: "", proposalEnd: "",
      proposalBreakMinutes: "90", proposalBreakStart: "", scaleTeamFilter: "all", scalePolicy: "hours", scalePhase: "42",
      cycleWeeks: "6", scaleTemplate: "5x2", participantOffset: "0", weeklyRotation: "1",
      calculationMonth: String(now.getMonth() + 1), calculationYear: String(now.getFullYear()), calculationLocalHolidays: "[]",
      scaleMonth: String(now.getMonth() + 1), scaleYear: String(now.getFullYear()),
      dimensioningDays: "7", dimensioningHours: "14", dimensioningPosts: "6", dimensioningAbsences: "10",
      dimensioningCurrentTeam: "0", dimensioningShiftHours: "", dimensioningSalary: "", dimensioningTaxRegime: "Simples",
      dimensioningCharges: "8", dimensioningProvisions: "19.44"
    };
    DAYS.forEach((_, day) => { fields["operatingHours" + day] = ""; });
    return { fields, operatingDays: [0, 1, 2, 3, 4, 5], targets: [], participants: [], nextPerson: 1 };
  }

  function proposalShiftCell(person, week, day) {
    const stored = person.proposedWeekShifts && person.proposedWeekShifts[week] && person.proposedWeekShifts[week][day];
    const isWorking = Boolean((person.proposedWeeks && person.proposedWeeks[week] || []).includes(day));
    const oldMinutes = person.currentWeekMinutes && person.currentWeekMinutes[day];
    const fallbackMinutes = oldMinutes != null ? Number(oldMinutes) :
      Math.max(0, Number(person.hoursPerDay || 7) * 60 + Number(person.minutesPerDay || 20));
    const valueOr = (key, fallback) => stored && Object.prototype.hasOwnProperty.call(stored, key)
      ? String(stored[key] == null ? "" : stored[key]) : String(fallback == null ? "" : fallback);
    let hours = valueOr("hours", isWorking ? String(Math.round(fallbackMinutes / 60 * 100) / 100) : "");
    if (isWorking && hours === "") hours = String(Math.round(fallbackMinutes / 60 * 100) / 100);
    return {
      hours,
      start: valueOr("start", person.proposedStart || $("#proposalStart")?.value || ""),
      end: valueOr("end", person.proposedEnd || $("#proposalEnd")?.value || ""),
      breakMinutes: valueOr("breakMinutes", person.proposedBreakMinutes || $("#proposalBreakMinutes")?.value || "90"),
      breakStart: valueOr("breakStart", person.proposedBreakStart || $("#proposalBreakStart")?.value || "")
    };
  }

  function cloneProposalShiftWeeks(person, weeks) {
    return Array.from({ length: weeks }, (_, week) => DAYS.map((_, day) => ({ ...proposalShiftCell(person, week, day) })));
  }

  function initializeProposalBaseline(person, weeks) {
    const scale = person.currentScale || "6x1";
    const currentDays = (person.currentDays || []).slice();
    const workDays = scale === "5x2" ? 5 : scale === "12x36" ? 4 :
      Math.max(1, Math.min(7, Number(person.workDaysPerWeek) || 6));
    const baseDays = currentDays.length ? currentDays : scale === "12x36" ? [0, 2, 4, 6] :
      Array.from({ length: workDays }, (_, day) => day);
    const weekDays = (week) => scale === "12x36" && baseDays.length === 4 && week % 2
      ? DAYS.map((_, day) => day).filter((day) => !baseDays.includes(day)) : baseDays.slice();
    const shifts = person.currentShifts || [];
    person.proposedWeeks = Array.from({ length: weeks }, (_, week) => weekDays(week));
    person.proposedWeekShifts = Array.from({ length: weeks }, (_, week) => DAYS.map((_, day) => {
      const shift = shifts[day] || {};
      const currentMinutes = person.currentWeekMinutes && person.currentWeekMinutes[day];
      const explicitMinutes = currentMinutes != null && Number(currentMinutes) > 0 ? Number(currentMinutes) : null;
      const span = shift.start && shift.end ? shiftMinutes(shift.start, shift.end) : null;
      const interval = shift.breakMinutes !== "" && shift.breakMinutes != null ? Number(shift.breakMinutes) : Number(person.breakMinutes || 90);
      const net = explicitMinutes != null ? Number(explicitMinutes) : span == null ? null : Math.max(0, span - interval);
      const dailyFallback = Math.max(0, Number(person.hoursPerDay || 7) + Number(person.minutesPerDay || 20) / 60);
      const hours = net == null ? dailyFallback : net / 60;
      return {
        hours: weekDays(week).includes(day) ? String(Math.round(hours * 100) / 100) : "",
        start: shift.start || person.currentStart || "",
        end: shift.end || person.currentEnd || "",
        breakMinutes: shift.breakMinutes !== "" && shift.breakMinutes != null ? String(shift.breakMinutes) : String(person.breakMinutes || "90"),
        breakStart: shift.breakStart || person.currentBreakStart || ""
      };
    }));
    person.proposalInitialized = true;
    person.proposalMode = "current";
  }

  function ensureProposalBaseline() {
    const weeks = cycleCount() || 6;
    participants.forEach((person) => {
      if (person.proposalMode === "current") {
        initializeProposalBaseline(person, weeks);
        return;
      }
      if (person.proposalMode === "suggested" || person.proposalMode === "custom") return;
      const hasExistingProposal = (person.proposedWeeks || []).some((week) => Array.isArray(week) && week.length);
      if (hasExistingProposal) {
        person.proposalInitialized = true;
        person.proposalMode = "suggested";
      }
      else initializeProposalBaseline(person, weeks);
    });
  }

  function markProposalCustom(personId) {
    const person = participants.find((item) => item.id === personId);
    if (!person) return;
    person.proposalInitialized = true;
    person.proposalMode = "custom";
  }

  function captureWorkspace() {
    const fieldIds = ["openingTime", "closingTime", "minimumCoverage", "referenceHours", "cycleWeeks", "scaleTeamFilter", "scalePolicy", "scalePhase",
      "scaleTemplate", "proposalStart", "proposalEnd", "proposalBreakMinutes", "proposalBreakStart",
      "participantOffset", "weeklyRotation", "calculationMonth", "calculationYear", "calculationLocalHolidays", "scaleMonth", "scaleYear",
      "dimensioningDays", "dimensioningHours", "dimensioningPosts", "dimensioningAbsences", "dimensioningCurrentTeam",
      "dimensioningShiftHours", "dimensioningSalary", "dimensioningTaxRegime", "dimensioningCharges", "dimensioningProvisions"]
      .concat(DAYS.map((_, day) => "operatingHours" + day));
    const fields = {};
    fieldIds.forEach((id) => { const input = $("#" + id); fields[id] = input ? input.value : ""; });
    return {
      fields,
      operatingDays: $$("[data-operating-day]:checked").map((input) => Number(input.dataset.operatingDay)),
      targets: [],
      participants: readPeople(),
      nextPerson
    };
  }

  function applyWorkspace(workspace) {
    editingPersonId = "";
    editingPersonOriginal = null;
    const data = workspace || emptyWorkspace();
    const fields = { ...emptyWorkspace().fields, ...(data.fields || {}) };
    addCalculationYearOption(fields.calculationYear);
    addScaleYearOption(fields.scaleYear);
    Object.keys(fields).forEach((id) => { if ($("#" + id)) $("#" + id).value = fields[id]; });
    $("#localHolidayDate").value = "";
    activeScaleWeek = 0;
    $$('[data-operating-hours]').forEach((input) => { input.value = fields["operatingHours" + input.dataset.operatingHours] || ""; });
    $$('[data-operating-day]').forEach((input) => {
      input.checked = (data.operatingDays || []).includes(Number(input.dataset.operatingDay));
    });
    participants = (data.participants || []).map((person) => ({
      ...person,
      currentDays: (person.currentDays || []).slice(),
      currentWeekMinutes: (person.currentWeekMinutes || []).slice(),
      currentShifts: (person.currentShifts || DAYS.map(() => ({ start: "", end: "", breakMinutes: "", breakStart: "" }))).map((shift) => ({ ...shift })),
      proposedWeeks: (person.proposedWeeks || []).map((week) => week.slice()),
      proposedWeekShifts: cloneProposalShiftWeeks(person, Number(fields.cycleWeeks) || 6)
    }));
    nextPerson = Number(data.nextPerson) || participants.length + 1;
    resultExists = false;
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
    const exportButton = $("#companyExport");
    if (exportButton) exportButton.disabled = !companies.length;
    const startButton = $('[data-action="start-5x2"]');
    if (startButton) startButton.innerHTML = hasCompany
      ? 'Começar simulação 5x2 <span aria-hidden="true">→</span>'
      : 'Cadastrar primeira empresa <span aria-hidden="true">→</span>';
    renderChecklist();
    showTab(activeTab);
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
    const cards = $$(".participant-card");
    const editedPeople = cards.map((card) => {
      const storedPerson = participants.find((person) => person.id === card.dataset.personId) || {};
      const value = (name) => {
        const input = $('[data-field="' + name + '"]', card);
        return input ? input.value : "";
      };
      const currentWeekMinutes = DAYS.map((_, day) => {
        const hours = $('[data-week-hours="' + day + '"]', card);
        const minutes = $('[data-week-minutes="' + day + '"]', card);
        if (!hours || !minutes || (hours.value === "" && minutes.value === "")) return null;
        return Math.max(0, Number(hours.value || 0) * 60 + Number(minutes.value || 0));
      });
      const shiftRows = $$(".current-schedule-row").filter((row) => row.dataset.personId === card.dataset.personId);
      const currentShifts = DAYS.map((_, day) => {
        const row = shiftRows.find((item) => Number(item.dataset.day) === day);
        const read = (field) => {
          const input = row && $('[data-shift-field="' + field + '"]', row);
          return input ? input.value : "";
        };
        return { start: read("start"), end: read("end"), breakMinutes: read("breakMinutes"), breakStart: read("breakStart") };
      });
      const hasWeekInput = currentWeekMinutes.some((minutes) => minutes != null);
      const explicitDays = hasWeekInput
        ? currentWeekMinutes.map((minutes, day) => minutes > 0 ? day : -1).filter((day) => day >= 0)
        : currentShifts.map((shift, day) => shift.start && shift.end ? day : -1).filter((day) => day >= 0);
      const scale = value("currentScale") || "6x1";
      const workDays = Math.max(1, Math.min(7, Number(value("workDaysPerWeek")) || (scale === "5x2" ? 5 : scale === "12x36" ? 4 : 6)));
      const currentDays = hasWeekInput ? explicitDays : explicitDays.length ? explicitDays : scale === "12x36" ? [0, 2, 4, 6]
        : Array.from({ length: scale === "5x2" ? 5 : workDays }, (_, day) => day);
      const weeks = cycleCount() || 6;
      const proposedWeeks = Array.from({ length: weeks }, (_, week) =>
        storedPerson.proposedWeeks && storedPerson.proposedWeeks[week] ? storedPerson.proposedWeeks[week].slice() : []);
      const proposedWeekShifts = cloneProposalShiftWeeks(storedPerson, weeks);
      const firstShift = currentShifts.find((shift) => shift.start && shift.end) || {};
      const breakMinutes = firstShift.breakMinutes != null && firstShift.breakMinutes !== "" ? firstShift.breakMinutes : (value("breakMinutes") || "0");
      return {
        id: card.dataset.personId,
        code: value("code").trim(),
        name: value("name").trim(),
        admissionDate: value("admissionDate"),
        role: value("role").trim(),
        team: value("role").trim(),
        salary: value("salary"),
        payBasis: value("payBasis") || "Mensalista",
        contractualWeeklyHours: value("contractualWeeklyHours"),
        workDaysPerWeek: value("workDaysPerWeek"),
        hoursPerDay: value("hoursPerDay"),
        minutesPerDay: value("minutesPerDay"),
        currentScale: scale,
        rotatingShift: value("rotatingShift") || "Não",
        breakMinutes: value("breakMinutes"),
        sundayRotation: value("sundayRotation"),
        higherEducation: value("higherEducation"),
        monthlyCompensation: value("monthlyCompensation"),
        averageOvertime: value("averageOvertime"),
        publicContract: value("publicContract"),
        currentDays,
        currentWeekMinutes,
        currentShifts,
        currentStart: firstShift.start || "",
        currentEnd: firstShift.end || "",
        currentBreakMinutes: breakMinutes,
        currentBreakStart: firstShift.breakStart || "",
        proposedWeeks,
        proposedWeekShifts,
        proposalInitialized: Boolean(storedPerson.proposalInitialized),
        proposalMode: storedPerson.proposalMode || "current",
        proposedStart: value("proposedStart"),
        proposedEnd: value("proposedEnd"),
        proposedBreakMinutes: value("proposedBreakMinutes"),
        proposedBreakStart: value("proposedBreakStart")
      };
    });
    const editedById = new Map(editedPeople.map((person) => [person.id, person]));
    return participants.map((original) => {
      const person = editedById.get(original.id) || copyPerson(original);
      const shiftRows = $$(".current-schedule-row").filter((row) => row.dataset.personId === person.id);
      if (shiftRows.length) {
        person.currentShifts = DAYS.map((_, day) => {
          const row = shiftRows.find((item) => Number(item.dataset.day) === day);
          const read = (field) => {
            const input = row && $('[data-shift-field="' + field + '"]', row);
            return input ? input.value : "";
          };
          return { start: read("start"), end: read("end"), breakMinutes: read("breakMinutes"), breakStart: read("breakStart") };
        });
        const explicitWeek = person.currentWeekMinutes || [];
        const scheduledDays = explicitWeek.some((minutes) => minutes != null)
          ? explicitWeek.map((minutes, day) => Number(minutes) > 0 ? day : -1).filter((day) => day >= 0)
          : person.currentShifts.map((shift, day) => shift.start && shift.end ? day : -1).filter((day) => day >= 0);
        person.currentDays = scheduledDays.length ? scheduledDays : explicitWeek.some((minutes) => minutes != null) ? []
          : person.currentScale === "12x36" ? [0, 2, 4, 6]
            : Array.from({ length: person.currentScale === "5x2" ? 5 : Number(person.workDaysPerWeek) || 6 }, (_, day) => day);
        const firstShift = person.currentShifts.find((shift) => shift.start && shift.end) || {};
        person.currentStart = firstShift.start || "";
        person.currentEnd = firstShift.end || "";
        person.currentBreakMinutes = firstShift.breakMinutes || person.breakMinutes || "0";
        person.currentBreakStart = firstShift.breakStart || "";
      }
      const weeks = cycleCount() || 6;
      person.proposedWeeks = Array.from({ length: weeks }, (_, week) =>
        person.proposedWeeks && person.proposedWeeks[week] ? person.proposedWeeks[week].slice() : []);
      person.proposedWeekShifts = cloneProposalShiftWeeks(person, weeks);
      const workInputs = $$("#proposalEditor [data-proposed-week]").filter((input) => input.dataset.personId === person.id);
      Array.from(new Set(workInputs.map((input) => Number(input.dataset.proposedWeek)))).forEach((week) => {
        person.proposedWeeks[week] = workInputs.filter((input) => Number(input.dataset.proposedWeek) === week && input.checked)
          .map((input) => Number(input.dataset.proposedDay));
      });
      $$("#proposalEditor [data-proposed-schedule-field]").filter((input) => input.dataset.personId === person.id).forEach((input) => {
        const week = Number(input.dataset.scheduleWeek);
        const day = Number(input.dataset.scheduleDay);
        if (!person.proposedWeekShifts[week] || !person.proposedWeekShifts[week][day]) return;
        person.proposedWeekShifts[week][day][input.dataset.proposedScheduleField] = input.value;
      });
      if (workInputs.length) person.proposalInitialized = true;
      if (workInputs.length && !person.proposalMode) person.proposalMode = "current";
      return person;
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
    const fieldSelect = (label, key, value, options) => '<label class="field"><span>' + escapeHtml(label) +
      '</span><select data-field="' + key + '">' + options.map((option) => '<option value="' + escapeHtml(option) + '"' +
      (value === option ? " selected" : "") + ">" + escapeHtml(option) + "</option>").join("") + "</select></label>";
    const weekGrid = DAYS.map((day, index) => {
      const minutes = (person.currentWeekMinutes || [])[index];
      const hoursValue = minutes == null ? "" : Math.floor(minutes / 60);
      const minutesValue = minutes == null ? "" : minutes % 60;
      return '<div class="week-hour-day"><span>' + day + '</span><div class="week-hour-inputs">' +
        '<label><input type="number" min="0" max="24" step="1" inputmode="numeric" placeholder="0" data-week-hours="' + index + '" value="' +
        escapeHtml(hoursValue) + '" aria-label="Horas de ' + day + '"></label><b>h</b>' +
        '<label><input type="number" min="0" max="59" step="1" inputmode="numeric" placeholder="00" data-week-minutes="' + index + '" value="' +
        escapeHtml(minutesValue) + '" aria-label="Minutos de ' + day + '"></label><b>min</b></div></div>';
    }).join("");
    const dailyText = (Number(person.hoursPerDay || 7) * 60 + Number(person.minutesPerDay || 20));
    const scheduledDays = Number(person.workDaysPerWeek || 6);
    const defaultTotal = dailyText * scheduledDays;
    const contractTotal = Number(person.contractualWeeklyHours || 44) * 60;
    const conference = "Conferência: " + scheduledDays + " dias × " + Math.floor(dailyText / 60) + "h" +
      String(dailyText % 60).padStart(2, "0") + " = " + formatNumber(defaultTotal / 60) + "h por semana" +
      (contractTotal && defaultTotal !== contractTotal ? " · jornada contratual: " + formatNumber(contractTotal / 60) + "h" : "");
    return '<article class="participant-card" data-person-id="' + escapeHtml(person.id) + '">' +
      '<header class="participant-head"><div><span class="participant-index">' +
      escapeHtml(person.code) + '</span><span class="participant-subtitle">' + escapeHtml(editingPersonOriginal ? "Editar empregado" : "Novo empregado") +
      (person.name ? " · " + escapeHtml(person.name) : "") + '</span></div></header>' +
      '<div class="person-form-body"><div class="person-meta-grid employee-grid">' +
      textField("Matrícula", "code", person.code, "text", 'maxlength="20" spellcheck="false" required', "") +
      textField("Nome", "name", person.name, "text", 'maxlength="120" required', "") +
      textField("Cargo ou equipe", "role", person.role || person.team || "", "text", 'maxlength="80"', "") +
      fieldSelect("Forma de pagamento", "payBasis", person.payBasis || "Mensalista", ["Mensalista", "Horista"]) +
      textField("Salário mensal (R$)", "salary", person.salary || "", "number", 'min="0" max="99999999" step="0.01" inputmode="decimal"', "") +
      textField("Jornada semanal contratual (h)", "contractualWeeklyHours", person.contractualWeeklyHours || "44", "number", 'min="0" max="168" step="0.25" inputmode="decimal"', "") +
      textField("Dias trabalhados por semana", "workDaysPerWeek", person.workDaysPerWeek || "6", "number", 'min="0" max="7" step="1" inputmode="numeric"', "") +
      '<label class="field"><span>Horas por dia</span><span class="daily-hours-input"><input type="number" min="0" max="24" step="1" inputmode="numeric" data-field="hoursPerDay" value="' +
      escapeHtml(person.hoursPerDay || "7") + '" aria-label="Horas por dia"><b>h</b><input type="number" min="0" max="59" step="1" inputmode="numeric" data-field="minutesPerDay" value="' +
      escapeHtml(person.minutesPerDay || "20") + '" aria-label="Minutos por dia"><b>min</b></span><span class="field-hint">Horários de entrada e saída: informe na aba Escala, em cada dia.</span></label>' +
      fieldSelect("Escala atual", "currentScale", person.currentScale || "6x1", ["6x1", "5x2", "12x36", "Personalizada"]) +
      fieldSelect("Turno ininterrupto de revezamento", "rotatingShift", person.rotatingShift || "Não", ["Não", "Sim"]) +
      textField("Intervalo (min)", "breakMinutes", person.breakMinutes || "", "number", 'min="0" max="720" step="5" inputmode="numeric"', "Padrão conforme cadastro da empresa") +
      fieldSelect("Revezamento quinzenal de domingo", "sundayRotation", person.sundayRotation || "Não", ["Não", "Sim"]) +
      fieldSelect("Diploma de nível superior", "higherEducation", person.higherEducation || "Não", ["Não", "Sim"]) +
      textField("Remuneração mensal total (R$)", "monthlyCompensation", person.monthlyCompensation || "", "number", 'min="0" max="99999999" step="0.01" inputmode="decimal"', "") +
      textField("Média mensal de HE e outras variáveis (R$)", "averageOvertime", person.averageOvertime || "", "number", 'min="0" max="99999999" step="0.01" inputmode="decimal"', "") +
      fieldSelect("Contrato com o poder público", "publicContract", person.publicContract || "Não", ["Não", "Sim"]) +
      '</div><div class="week-hours-section"><div class="week-hours-heading"><div><strong>Semana atual (horas por dia)</strong><span>Opcional; 0 ou em branco = folga</span></div><span class="week-hours-hint">Informe a jornada observada em cada dia.</span></div>' +
      '<div class="week-hours-grid">' + weekGrid + '</div><p class="week-conference" data-week-conference>' + escapeHtml(conference) + '</p></div>' +
      '<input type="hidden" data-field="admissionDate" value="' + escapeHtml(person.admissionDate || "") + '"></div>' +
      '<div class="person-form-actions"><button type="button" class="button button-yellow" data-action="save-person">Salvar</button>' +
      '<button type="button" class="button button-outline-dark" data-action="cancel-person">Cancelar</button></div></article>';
  }

  function renderCurrentSchedule() {
    const target = $("#currentScheduleEditor");
    if (!target) return;
    if (!participants.length) {
      target.innerHTML = '<div class="calendar-empty">Adicione empregados para informar os horários atuais por dia.</div>';
      return;
    }
    const rows = participants.flatMap((person) => DAYS.map((dayName, day) => {
      const shift = (person.currentShifts || [])[day] || {};
      const timeField = (field, label, value, type) => '<td><label class="schedule-cell-field"><span class="visually-hidden">' + escapeHtml(label) +
        '</span><input type="' + type + '" data-shift-field="' + field + '" value="' + escapeHtml(value || "") + '" aria-label="' +
        escapeHtml(person.code + " · " + dayName + " · " + label) + '"></label></td>';
      return '<tr class="current-schedule-row" data-person-id="' + escapeHtml(person.id) + '" data-day="' + day + '"><th scope="row">' +
        escapeHtml(person.code || person.name || "Empregado") + '<small>' + dayName + '</small></th>' +
        timeField("start", "Entrada", shift.start, "time") + timeField("breakStart", "Início do intervalo", shift.breakStart, "time") +
        timeField("breakMinutes", "Intervalo (min)", shift.breakMinutes, "number") + timeField("end", "Saída", shift.end, "time") + "</tr>";
    })).join("");
    target.innerHTML = '<div class="table-scroll"><table class="current-schedule-table"><thead><tr><th>Empregado / dia</th><th>Entrada</th><th>Início do intervalo</th><th>Intervalo (min)</th><th>Saída</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>';
  }

  function renderProposalEditor() {
    const target = $("#proposalEditor");
    if (!target) return;
    ensureProposalBaseline();
    const weeks = cycleCount() || 6;
    activeScaleWeek = Math.max(0, Math.min(activeScaleWeek, weeks - 1));
    const weekTabs = $("#scaleWeekTabs");
    if (weekTabs) {
      weekTabs.hidden = !participants.length;
      weekTabs.innerHTML = Array.from({ length: weeks }, (_, week) =>
        '<button type="button" role="tab" aria-selected="' + (week === activeScaleWeek ? "true" : "false") +
        '" class="scale-week-tab' + (week === activeScaleWeek ? " is-active" : "") + '" data-scale-week="' + week +
        '" aria-controls="proposalEditor">Semana ' + (week + 1) + "</button>").join("");
    }
    const company = currentCompany();
    const heading = $("#operationTitle");
    if (heading) heading.textContent = "Escala" + (company ? " · " + (company.name || company.cnpj || "Empresa") : "");
    const badge = $("#scaleCompanyBadge");
    if (badge) badge.textContent = company && company.cnpj ? company.cnpj : "GCONT · JORNADAS";
    if (!participants.length) {
      target.innerHTML = '<div class="calendar-empty scale-empty">Cadastre ou importe empregados para montar a escala sugerida.</div>';
      return;
    }
    const selectedTeam = $("#scaleTeamFilter") ? $("#scaleTeamFilter").value : "all";
    const visiblePeople = selectedTeam === "all" ? participants : participants.filter((person) => (person.team || person.role || "Sem equipe") === selectedTeam);
    if (!visiblePeople.length) {
      target.innerHTML = '<div class="calendar-empty scale-empty">Nenhum empregado nesta equipe.</div>';
      return;
    }
    const week = activeScaleWeek;
    const rows = visiblePeople.map((person) => {
      const days = person.proposedWeeks && person.proposedWeeks[week] || [];
      const cells = DAYS.map((dayName, day) => {
        const isWorking = days.includes(day);
        const cell = proposalShiftCell(person, week, day);
        if (!isWorking) return '<td><div class="scale-day-cell is-rest"><label class="scale-day-toggle"><input type="checkbox" data-proposed-week="' + week +
          '" data-proposed-day="' + day + '" data-person-id="' + escapeHtml(person.id) + '" aria-label="' + dayName + ' · alternar trabalho e folga"><span>Folga</span></label></div></td>';
        const hours = proposedCellHours(person, week, day);
        const interval = Math.max(0, Number(cell.breakMinutes) || 0);
        const intervalLabel = interval ? "int. " + durationLabel(interval) : "sem intervalo";
        const field = (key, type, value, aria, attrs) => '<input type="' + type + '" value="' + escapeHtml(value) +
          '" data-proposed-schedule-field="' + key + '" data-schedule-week="' + week + '" data-schedule-day="' + day +
          '" data-person-id="' + escapeHtml(person.id) + '" aria-label="' + escapeHtml(person.name + " · " + dayName + " · " + aria) + '"' +
          (attrs ? " " + attrs : "") + ">";
        return '<td><div class="scale-day-cell"><label class="scale-day-toggle is-working"><input type="checkbox" data-proposed-week="' + week +
          '" data-proposed-day="' + day + '" data-person-id="' + escapeHtml(person.id) + '" checked aria-label="' + dayName + ' · alternar trabalho e folga"><span>Trabalha</span></label>' +
          '<label class="scale-hours-input">' + field("hours", "number", cell.hours, "horas de trabalho", 'min="0" max="24" step="0.01" inputmode="decimal"') +
          '<small data-scale-cell-hours data-person-id="' + escapeHtml(person.id) + '" data-schedule-week="' + week + '" data-schedule-day="' + day + '">' +
          (hours == null ? "—" : formatNumber(hours) + "h") + '</small></label>' +
          '<div class="scale-time-fields">' + field("start", "time", cell.start, "entrada") + field("end", "time", cell.end, "saída") + '</div>' +
          '<small class="scale-interval-note" data-interval-note>' + intervalLabel + '</small></div></td>';
      }).join("");
      const weekTotal = days.reduce((sum, day) => sum + proposedCellHours(person, week, day), 0);
      return '<tr data-person-id="' + escapeHtml(person.id) + '"><th scope="row" class="scale-employee-cell"><strong>' + escapeHtml(person.name || person.code || "Empregado") +
        '</strong><span>' + escapeHtml((person.role || person.team || "Sem equipe") + " · " + (person.currentScale || "6x1")) +
        '</span></th>' + cells + '<td class="scale-week-total" data-scale-week-total>' + formatNumber(weekTotal) + 'h</td></tr>';
    }).join("");
    target.innerHTML = '<div class="scale-grid-scroll"><table class="scale-grid"><thead><tr><th>Empregado</th>' +
      DAYS.map((day, index) => '<th>' + day + (index === 5 && number($("[data-operating-hours=\"5\"]")?.value) != null ? '<small>até ' + formatNumber(number($("[data-operating-hours=\"5\"]").value)) + 'h</small>' : "") + '</th>').join("") +
      '<th>Semana</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    const openDays = new Set($$("[data-operating-day]:checked").map((input) => Number(input.dataset.operatingDay)));
    $$(".scale-grid thead th", target).slice(1, 8).forEach((header, day) => {
      const enteredHours = number($('[data-operating-hours="' + day + '"]').value);
      const note = !openDays.has(day) ? "fechado" : enteredHours != null ? "até " + formatNumber(enteredHours) + "h" : "";
      let noteElement = $("small", header);
      if (note && !noteElement) {
        noteElement = document.createElement("small");
        header.appendChild(noteElement);
      }
      if (noteElement) {
        noteElement.textContent = note;
        noteElement.hidden = !note;
      }
    });
  }

  function updateWeekConference(card) {
    const target = $("[data-week-conference]", card);
    if (!target) return;
    const hoursPerDay = Number($('[data-field="hoursPerDay"]', card).value || 0);
    const minutesPerDay = Number($('[data-field="minutesPerDay"]', card).value || 0);
    const workDays = Number($('[data-field="workDaysPerWeek"]', card).value || 0);
    const entries = DAYS.map((_, day) => {
      const hours = $('[data-week-hours="' + day + '"]', card);
      const minutes = $('[data-week-minutes="' + day + '"]', card);
      if (hours.value === "" && minutes.value === "") return null;
      return Number(hours.value || 0) * 60 + Number(minutes.value || 0);
    });
    const explicit = entries.some((value) => value != null);
    const count = explicit ? entries.filter((value) => value > 0).length : workDays;
    const total = explicit ? entries.reduce((sum, value) => sum + (value || 0), 0) : workDays * (hoursPerDay * 60 + minutesPerDay);
    const daily = explicit ? null : (hoursPerDay * 60 + minutesPerDay);
    const dailyText = daily == null ? "" : Math.floor(daily / 60) + "h" + String(daily % 60).padStart(2, "0");
    const actual = Math.floor(total / 60) + "h" + String(total % 60).padStart(2, "0");
    const contract = Number($('[data-field="contractualWeeklyHours"]', card).value || 0);
    target.textContent = (explicit ? "Conferência: " + count + " dias · " : "Conferência: " + count + " dias × " + dailyText + " = ") +
      actual + " por semana" + (contract && total !== contract * 60 ? " · jornada contratual: " + formatNumber(contract) + "h" : "");
  }

  function durationLabel(minutes) {
    const total = Math.max(0, Math.round(minutes));
    return Math.floor(total / 60) + "h" + String(total % 60).padStart(2, "0");
  }

  function proposedCellHours(person, week, day) {
    if (!(person.proposedWeeks && person.proposedWeeks[week] || []).includes(day)) return 0;
    const cell = proposalShiftCell(person, week, day);
    const entered = number(cell.hours);
    if (entered != null && entered >= 0) return entered;
    const schedule = effectiveSchedule(person, "proposed", day, week);
    const net = netMinutes(schedule);
    if (net != null) return net / 60;
    const currentMinutes = person.currentWeekMinutes && person.currentWeekMinutes[day];
    return currentMinutes != null ? Number(currentMinutes) / 60 :
      Math.max(0, Number(person.hoursPerDay || 7) + Number(person.minutesPerDay || 20) / 60);
  }

  function refreshScaleSummaries() {
    $$(".scale-grid tbody tr[data-person-id]").forEach((row) => {
      const person = participants.find((item) => item.id === row.dataset.personId);
      if (!person) return;
      DAYS.forEach((_, day) => {
        const output = $('[data-scale-cell-hours][data-person-id="' + person.id + '"][data-schedule-week="' + activeScaleWeek + '"][data-schedule-day="' + day + '"]');
        if (output) {
          const hours = proposedCellHours(person, activeScaleWeek, day);
          output.textContent = (person.proposedWeeks[activeScaleWeek] || []).includes(day) ? formatNumber(hours) + "h" : "—";
        }
      });
      const total = (person.proposedWeeks[activeScaleWeek] || []).reduce((sum, day) => sum + proposedCellHours(person, activeScaleWeek, day), 0);
      const totalOutput = $$("[data-scale-week-total]").find((output) => output.closest("tr") === row);
      if (totalOutput) totalOutput.textContent = formatNumber(total) + "h";
    });
  }

  function syncScaleCellTime(input) {
    const person = participants.find((item) => item.id === input.dataset.personId);
    if (!person) return;
    const week = Number(input.dataset.scheduleWeek);
    const day = Number(input.dataset.scheduleDay);
    const cell = person.proposedWeekShifts && person.proposedWeekShifts[week] && person.proposedWeekShifts[week][day];
    if (!cell) return;
    const startMinute = parseTime(cell.start);
    const endMinute = parseTime(cell.end);
    const breakMinutes = Math.max(0, Number(cell.breakMinutes) || 0);
    const hoursInput = $$('#proposalEditor [data-proposed-schedule-field="hours"]').find((item) =>
      item.dataset.personId === person.id && Number(item.dataset.scheduleWeek) === week && Number(item.dataset.scheduleDay) === day);
    const endInput = $$('#proposalEditor [data-proposed-schedule-field="end"]').find((item) =>
      item.dataset.personId === person.id && Number(item.dataset.scheduleWeek) === week && Number(item.dataset.scheduleDay) === day);
    if ((input.dataset.proposedScheduleField === "hours" || input.dataset.proposedScheduleField === "start") && startMinute != null && number(cell.hours) != null) {
      cell.end = timeLabel(startMinute + Math.round(Number(cell.hours) * 60) + breakMinutes);
      if (endInput) endInput.value = cell.end;
    } else if (input.dataset.proposedScheduleField === "end" && startMinute != null && endMinute != null) {
      const workedMinutes = shiftMinutes(cell.start, cell.end) - breakMinutes;
      if (workedMinutes >= 0) {
        cell.hours = String(Math.round(workedMinutes / 60 * 100) / 100);
        if (hoursInput) hoursInput.value = cell.hours;
      }
    }
    renderProposalEditor();
    refreshScaleSummaries();
  }

  function employeeWeeklySummary(person) {
    const weekly = person.currentWeekMinutes || [];
    let total = 0;
    let days = 0;
    if (weekly.some((minutes) => minutes != null)) {
      total = weekly.reduce((sum, minutes) => sum + (Number(minutes) || 0), 0);
      days = weekly.filter((minutes) => Number(minutes) > 0).length;
    } else {
      const shifts = (person.currentShifts || []).map((shift) => {
        const span = shift && shift.start && shift.end ? shiftMinutes(shift.start, shift.end) : null;
        return span == null ? null : Math.max(0, span - (Number(shift.breakMinutes) || 0));
      });
      const worked = shifts.filter((minutes) => minutes != null);
      if (worked.length) {
        total = worked.reduce((sum, minutes) => sum + minutes, 0);
        days = worked.length;
      } else {
        days = Number(person.workDaysPerWeek) || 6;
        total = days * (Number(person.hoursPerDay || 7) * 60 + Number(person.minutesPerDay || 20));
      }
    }
    if (!days) return durationLabel(total) + " · 0d";
    return durationLabel(total) + " · " + days + "d × " + durationLabel(total / days);
  }

  function employeePaymentSummary(person) {
    const salary = number(person.salary);
    const label = salary == null ? "salário não informado" : new Intl.NumberFormat("pt-BR", {
      style: "currency", currency: "BRL", minimumFractionDigits: 2
    }).format(salary);
    return (person.payBasis || "Mensalista") + " · " + label;
  }

  function renderEmployeeRoster() {
    const roster = $("#employeeRoster");
    if (!roster) return;
    if (!participants.length) {
      roster.innerHTML = '<div class="empty-state"><span class="empty-state-icon" aria-hidden="true">+</span><div><strong>Nenhum empregado cadastrado</strong><span>Adicione um empregado ou importe uma planilha para começar.</span></div></div>';
      return;
    }
    const rows = participants.map((person) => '<tr><td>' + escapeHtml(person.code || "—") + '</td><td>' + escapeHtml(person.name || "—") +
      '</td><td>' + escapeHtml(person.role || person.team || "—") + '</td><td class="employee-payment">' + escapeHtml(employeePaymentSummary(person)) +
      '</td><td>' + escapeHtml(employeeWeeklySummary(person)) + '</td><td>' + escapeHtml(person.currentScale || "6x1") +
      '</td><td><div class="employee-actions"><button type="button" data-action="edit-person" data-id="' + escapeHtml(person.id) +
      '" aria-label="Editar ' + escapeHtml(person.name || person.code || "empregado") + '">Editar</button><button type="button" data-action="duplicate-person" data-id="' +
      escapeHtml(person.id) + '" aria-label="Duplicar ' + escapeHtml(person.name || person.code || "empregado") + '">Duplicar</button><button type="button" class="employee-delete" data-action="remove-person" data-id="' +
      escapeHtml(person.id) + '" aria-label="Excluir ' + escapeHtml(person.name || person.code || "empregado") + '">Excluir</button></div></td></tr>').join("");
    roster.innerHTML = '<div class="table-scroll"><table class="employee-roster-table" aria-label="Empregados cadastrados"><thead><tr><th>Matr.</th><th>Nome</th><th>Cargo</th><th>Pagamento</th><th>Jornada</th><th>Escala</th><th>Ações</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function renderScaleControls() {
    const select = $("#scaleTeamFilter");
    if (!select) return;
    const previous = select.value || "all";
    const teams = Array.from(new Set(participants.map((person) => person.team || person.role || "Sem equipe").filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, "pt-BR"));
    select.innerHTML = '<option value="all">Todas</option>' + teams.map((team) => '<option value="' + escapeHtml(team) + '">' + escapeHtml(team) + "</option>").join("");
    select.value = teams.includes(previous) ? previous : "all";
  }

  function renderParticipants() {
    const list = $("#participantsList");
    renderEmployeeRoster();
    const editing = participants.find((person) => person.id === editingPersonId);
    list.innerHTML = editing ? renderPerson(editing) : "";
    renderCurrentSchedule();
    renderScaleControls();
    renderProposalEditor();
    renderCalendar();
    renderScaleSupplementalViews();
    renderDimensioningSummary();
    updateRegisteredDimensionTeamCount();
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

  function scaleVisiblePeople() {
    const selectedTeam = $("#scaleTeamFilter")?.value || "all";
    return selectedTeam === "all" ? participants : participants.filter((person) =>
      (person.team || person.role || "Sem equipe") === selectedTeam);
  }

  function mondayOrdinal(dateValue) {
    const parts = String(dateValue || "").split("-").map(Number);
    if (parts.length !== 3 || parts.some((part) => !part)) return null;
    const timestamp = Date.UTC(parts[0], parts[1] - 1, parts[2]);
    const weekday = new Date(timestamp).getUTCDay();
    return Math.floor(timestamp / 86400000) - ((weekday + 6) % 7);
  }

  function positiveModulo(value, divisor) {
    return ((value % divisor) + divisor) % divisor;
  }

  function renderSundayRotation(people) {
    const target = $("#scaleSundayRotation");
    if (!target) return;
    if (!people.length) {
      target.innerHTML = '<div class="calendar-empty">Cadastre empregados para visualizar o rodízio de domingos.</div>';
      return;
    }
    const sourceWeeks = cycleCount() || 6;
    const rows = people.map((person) => {
      const weeks = Array.from({ length: 6 }, (_, week) => {
        const sourceWeek = week % sourceWeeks;
        const worksSunday = (person.proposedWeeks && person.proposedWeeks[sourceWeek] || []).includes(6);
        return '<td><span class="scale-sunday-day">Dom</span><span class="scale-sunday-status ' +
          (worksSunday ? "is-working" : "is-rest") + '">' + (worksSunday ? "Dom trabalha" : "Dom folga") + "</span></td>";
      }).join("");
      return '<tr><th scope="row"><strong>' + escapeHtml(person.name || person.code || "Empregado") +
        '</strong><small>' + escapeHtml(person.role || person.team || "Sem equipe") + "</small></th>" + weeks + "</tr>";
    }).join("");
    target.innerHTML = '<div class="scale-reference-scroll"><table class="scale-sunday-table"><thead><tr><th scope="col">Empregado</th>' +
      Array.from({ length: 6 }, (_, week) => '<th scope="col">Sem. ' + (week + 1) + "</th>").join("") +
      "</tr></thead><tbody>" + rows + "</tbody></table></div>";
  }

  function currentCalendarHours(person, day, date, referenceDate) {
    const weeklyMinutes = employeeWeekMinutes(person);
    if (person.currentScale !== "12x36") return Math.max(0, Number(weeklyMinutes[day]) || 0) / 60;
    const currentDays = person.currentDays && person.currentDays.length ? person.currentDays : [0, 2, 4, 6];
    const dateWeek = mondayOrdinal(date);
    const baseWeek = mondayOrdinal(referenceDate || date);
    const offset = dateWeek == null || baseWeek == null ? 0 : Math.floor((dateWeek - baseWeek) / 7);
    const days = positiveModulo(offset, 2) === 0 ? currentDays : DAYS.map((_, index) => index).filter((index) => !currentDays.includes(index));
    if (!days.includes(day)) return 0;
    const entered = Number(weeklyMinutes[day]) || 0;
    if (entered > 0) return entered / 60;
    const average = weeklyMinutes.filter((minutes) => Number(minutes) > 0)
      .reduce((sum, minutes, _, values) => sum + Number(minutes) / values.length, 0);
    return (average || Math.max(0, Number(person.hoursPerDay || 12) + Number(person.minutesPerDay || 0) / 60)) / 60;
  }

  function renderScaleMonthlyView(people) {
    const target = $("#scaleMonthlyView");
    if (!target) return;
    if (!people.length) {
      target.innerHTML = '<div class="calendar-empty">Cadastre empregados para montar a visão mensal da escala.</div>';
      return;
    }
    const now = new Date();
    const month = Math.max(1, Math.min(12, Number($("#scaleMonth")?.value) || now.getMonth() + 1));
    const year = Math.max(1900, Number($("#scaleYear")?.value) || now.getFullYear());
    const daysInMonth = new Date(year, month, 0).getDate();
    const company = currentCompany();
    const changeDate = company && /^\d{4}-\d{2}-\d{2}$/.test(company.changeDate || "") ? company.changeDate : "";
    const holidayNames = new Map();
    Object.keys(NATIONAL_HOLIDAYS).forEach((monthDay) => {
      const [holidayMonth, holidayDay] = monthDay.split("-").map(Number);
      if (holidayMonth === month) {
        holidayNames.set(year + "-" + String(month).padStart(2, "0") + "-" + String(holidayDay).padStart(2, "0"), NATIONAL_HOLIDAYS[monthDay]);
      }
    });
    localHolidayDates().forEach((date) => {
      if (Number(date.slice(5, 7)) === month && Number(date.slice(0, 4)) === year && !holidayNames.has(date)) {
        holidayNames.set(date, "Feriado local");
      }
    });
    const dates = Array.from({ length: daysInMonth }, (_, index) => {
      const day = index + 1;
      const iso = year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
      const weekday = new Date(year, month - 1, day).getDay();
      return { day, iso, weekday, scheduleDay: (weekday + 6) % 7, holiday: holidayNames.get(iso) || "" };
    });
    const weekdayInitials = ["D", "S", "T", "Q", "Q", "S", "S"];
    const headers = dates.map((date) => {
      const classes = [date.weekday === 0 ? "is-sunday" : "", date.holiday ? "is-holiday" : ""].filter(Boolean).join(" ");
      const title = date.holiday ? ' title="' + escapeHtml(date.holiday) + '"' : "";
      return '<th scope="col" class="' + classes + '"' + title + '><span>' + date.day + "</span><small>" +
        weekdayInitials[date.weekday] + "</small></th>";
    }).join("");
    const sourceWeeks = cycleCount() || 6;
    const weekAnchor = changeDate || (year + "-" + String(month).padStart(2, "0") + "-01");
    const anchorMonday = mondayOrdinal(weekAnchor);
    const rows = people.map((person) => {
      let monthlyTotal = 0;
      const cells = dates.map((date) => {
        const isBeforeChange = Boolean(changeDate && date.iso < changeDate);
        let hours = 0;
        if (!changeDate || isBeforeChange) {
          hours = currentCalendarHours(person, date.scheduleDay, date.iso, weekAnchor);
        } else {
          const dateMonday = mondayOrdinal(date.iso);
          const weekOffset = dateMonday == null || anchorMonday == null ? 0 : Math.floor((dateMonday - anchorMonday) / 7);
          const sourceWeek = positiveModulo(weekOffset, sourceWeeks);
          hours = proposedCellHours(person, sourceWeek, date.scheduleDay);
        }
        monthlyTotal += hours;
        const classes = [!changeDate ? "is-current" : isBeforeChange ? "is-before-change" : "is-after-change", date.weekday === 0 ? "is-sunday" : "", date.holiday ? "is-holiday" : ""]
          .filter(Boolean).join(" ");
        const note = date.holiday ? " · " + date.holiday : date.weekday === 0 ? " · Domingo" : "";
        const label = date.day + " de " + MONTH_NAMES[month - 1] + ": " + (hours > 0 ? formatNumber(hours) + " horas" : "folga") + note;
        return '<td class="' + classes + '" title="' + escapeHtml(label) + '">' + (hours > 0 ? formatNumber(hours) + "h" : "F") + "</td>";
      }).join("");
      return '<tr><th scope="row" class="scale-month-employee"><strong>' + escapeHtml(person.name || person.code || "Empregado") +
        "</strong></th>" + cells + '<td class="scale-month-total">' + formatNumber(monthlyTotal) + "h</td></tr>";
    }).join("");
    target.innerHTML = '<p class="scale-month-summary">' + MONTH_NAMES[month - 1] + " de " + year + " · " +
      (changeDate ? "virada em " + escapeHtml(formatShortDate(changeDate)) : "sem data de virada definida; escala atual em todo o mês") +
      (holidayNames.size ? " · domingos e feriados destacados" : " · domingos destacados") +
      '</p><div class="scale-reference-scroll scale-month-scroll"><table class="scale-month-table"><thead><tr><th scope="col">Empregado</th>' +
      headers + '<th scope="col" class="scale-month-total-heading">Horas<br>no mês</th></tr></thead><tbody>' + rows +
      "</tbody></table></div>";
  }

  function renderScaleValidations(people) {
    const target = $("#scaleValidationView");
    if (!target) return;
    if (!people.length) {
      target.innerHTML = '<div class="calendar-empty">Cadastre empregados para conferir as validações da escala.</div>';
      return;
    }
    const sourceWeeks = cycleCount() || 6;
    const phaseLimit = Number($("#scalePhase")?.value) || 42;
    target.innerHTML = people.map((person) => {
      const overLimitWeeks = [];
      const workingDaysPerWeek = [];
      const weeklyHours = [];
      for (let week = 0; week < 6; week += 1) {
        const sourceWeek = week % sourceWeeks;
        const days = person.proposedWeeks && person.proposedWeeks[sourceWeek] || [];
        workingDaysPerWeek.push(days.length);
        weeklyHours.push(days.reduce((sum, day) => sum + proposedCellHours(person, sourceWeek, day), 0));
        if (weeklyHours[week] > phaseLimit) overLimitWeeks.push(week + 1);
      }
      const weeksWithInsufficientRest = workingDaysPerWeek.map((count, week) => count > 5 ? week + 1 : null).filter((week) => week != null);
      const alerts = [];
      if (weeksWithInsufficientRest.length) {
        alerts.push('<div class="scale-validation-alert"><strong>Repouso:</strong> Semana(s) ' +
          weeksWithInsufficientRest.join(", ") + " com menos de 2 dias de repouso (obrigatório a partir da virada).</div>");
      }
      overLimitWeeks.forEach((week) => {
        alerts.push('<div class="scale-validation-alert"><strong>Horas:</strong> Semana ' + week + ": " +
          formatNumber(weeklyHours[week - 1]) + "h, acima de " + formatNumber(phaseLimit) + "h; o excesso é hora extra.</div>");
      });
      const name = person.name || person.code || "Empregado";
      const badgeClass = alerts.length ? "has-alerts" : "no-alerts";
      const alertContent = alerts.length ? alerts.join("") : '<div class="scale-validation-ok">Nenhum alerta para as seis semanas analisadas.</div>';
      return '<article class="scale-validation-card"><header><h4>' + escapeHtml(name) +
        '</h4><span class="scale-validation-count ' + badgeClass + '">' + alerts.length +
        (alerts.length === 1 ? " alerta" : " alertas") + '</span></header><div class="scale-validation-alerts">' + alertContent + "</div></article>";
    }).join("");
  }

  function renderScaleSupplementalViews() {
    if (!$("#scaleSundayRotation") || !$("#scaleMonthlyView") || !$("#scaleValidationView")) return;
    ensureProposalBaseline();
    const people = scaleVisiblePeople();
    renderSundayRotation(people);
    renderScaleMonthlyView(people);
    renderScaleValidations(people);
  }

  function nextPersonIdentity() {
    let index;
    let code;
    do {
      index = nextPerson++;
      code = "P" + String(index).padStart(2, "0");
    } while (participants.some((person) => normalizedHeader(person.code) === normalizedHeader(code)));
    return { id: "person-" + index, code };
  }

  function copyPerson(person) {
    return {
      ...person,
      currentDays: (person.currentDays || []).slice(),
      currentWeekMinutes: (person.currentWeekMinutes || []).slice(),
      currentShifts: (person.currentShifts || []).map((shift) => ({ ...shift })),
      proposedWeeks: (person.proposedWeeks || []).map((week) => week.slice()),
      proposedWeekShifts: (person.proposedWeekShifts || []).map((week) => week.map((shift) => ({ ...shift })))
    };
  }

  function openPersonEditor(personId) {
    participants = readPeople();
    const person = participants.find((item) => item.id === personId);
    if (!person) return;
    editingPersonId = person.id;
    editingPersonOriginal = copyPerson(person);
    renderParticipants();
    const nameField = $('#participantsList [data-field="name"]');
    if (nameField) nameField.focus();
  }

  function addPerson() {
    participants = readPeople();
    const identity = nextPersonIdentity();
    participants.push({
      id: identity.id, code: identity.code, name: "", admissionDate: "", role: "", team: "", salary: "", payBasis: "Mensalista",
      contractualWeeklyHours: "44", workDaysPerWeek: "6", hoursPerDay: "7", minutesPerDay: "20", currentScale: "6x1",
      rotatingShift: "Não", breakMinutes: "", sundayRotation: "Não", higherEducation: "Não", monthlyCompensation: "", averageOvertime: "", publicContract: "Não",
      currentDays: [], currentWeekMinutes: DAYS.map(() => null),
      currentShifts: DAYS.map(() => ({ start: "", end: "", breakMinutes: "", breakStart: "" })),
      currentStart: "", currentEnd: "", currentBreakMinutes: "", currentBreakStart: "",
      proposedWeeks: Array.from({ length: cycleCount() || 6 }, () => []),
      proposedWeekShifts: Array.from({ length: cycleCount() || 6 }, () => DAYS.map(() => ({ hours: "", start: "", end: "", breakMinutes: "90", breakStart: "" }))),
      proposedStart: "", proposedEnd: "", proposedBreakMinutes: "", proposedBreakStart: ""
    });
    editingPersonId = identity.id;
    editingPersonOriginal = null;
    renderParticipants();
    setMessage("participantMessage", "Ficha criada. Informe o cadastro do empregado e preencha as jornadas.", "success");
    markStale();
  }

  function duplicatePerson(personId) {
    participants = readPeople();
    const source = participants.find((person) => person.id === personId);
    if (!source) return;
    const identity = nextPersonIdentity();
    const copy = copyPerson(source);
    copy.id = identity.id;
    copy.code = identity.code;
    participants.push(copy);
    editingPersonId = copy.id;
    editingPersonOriginal = null;
    renderParticipants();
    setMessage("participantMessage", "Empregado duplicado. Revise os dados antes de salvar.", "success");
    markStale();
  }

  function savePerson() {
    participants = readPeople();
    const person = participants.find((item) => item.id === editingPersonId);
    if (!person) return;
    if (!person.name) {
      setMessage("participantMessage", "Informe o nome do empregado antes de salvar.", "error");
      const nameField = $('#participantsList [data-field="name"]');
      if (nameField) nameField.focus();
      return;
    }
    if (!person.code) person.code = nextPersonIdentity().code;
    const duplicate = participants.some((item) => item.id !== person.id && normalizedHeader(item.code) === normalizedHeader(person.code));
    if (duplicate) {
      setMessage("participantMessage", "Já existe outro empregado com essa matrícula. Informe uma matrícula diferente.", "error");
      const codeField = $('#participantsList [data-field="code"]');
      if (codeField) codeField.focus();
      return;
    }
    editingPersonId = "";
    editingPersonOriginal = null;
    renderParticipants();
    const company = currentCompany();
    if (company) company.workspace = captureWorkspace();
    setMessage("participantMessage", "Empregado salvo.", "success");
    markStale();
  }

  function cancelPersonEdit() {
    if (!editingPersonId) return;
    const editedId = editingPersonId;
    if (editingPersonOriginal) {
      const original = copyPerson(editingPersonOriginal);
      participants = participants.map((person) => person.id === editedId ? original : person);
    } else {
      participants = participants.filter((person) => person.id !== editedId);
    }
    editingPersonId = "";
    editingPersonOriginal = null;
    renderParticipants();
    const company = currentCompany();
    if (company) company.workspace = captureWorkspace();
    setMessage("participantMessage", "Edição cancelada.", "");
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
      person.proposedWeekShifts = cloneProposalShiftWeeks(person, count);
      return person;
    });
    activeScaleWeek = Math.min(activeScaleWeek, count - 1);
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
      person.proposalInitialized = true;
      person.proposalMode = model === "custom" ? "custom" : "suggested";
      return person;
    });
    renderParticipants();
    setMessage("modelMessage", model === "custom"
      ? "Grade personalizada criada vazia. Marque os dias de trabalho em cada semana."
      : "Padrão " + model + " gerado com as defasagens informadas. Revise e edite a distribuição de cada código.", "success");
    markStale();
  }

  function suggestScale() {
    participants = readPeople();
    if (!participants.length) {
      setMessage("modelMessage", "Cadastre ou importe empregados antes de sugerir uma escala.", "error");
      return;
    }
    let operatingDays = $$('[data-operating-day]:checked').map((input) => Number(input.dataset.operatingDay));
    if (!operatingDays.length) {
      operatingDays = [0, 1, 2, 3, 4, 5];
      $$('[data-operating-day]').forEach((input) => { input.checked = operatingDays.includes(Number(input.dataset.operatingDay)); });
    }
    const weeks = 6;
    $("#cycleWeeks").value = String(weeks);
    $("#scaleTemplate").value = "5x2";
    const phaseLimit = Number($("#scalePhase").value) || 42;
    const policy = $("#scalePolicy").value;
    const defaultDailyLimit = phaseLimit === 40 ? 8 : 8.4;
    const dayLimits = DAYS.map((_, day) => {
      const entered = number($('[data-operating-hours="' + day + '"]').value);
      return entered != null && entered > 0 ? Math.min(defaultDailyLimit, entered) : defaultDailyLimit;
    });
    const dayStarts = Math.min(5, operatingDays.length);
    const rotations = Math.max(1, operatingDays.length - dayStarts + 1);
    const filterTeam = $("#scaleTeamFilter").value || "all";
    const highIncomeLimit = 8475.55 * 2.5;
    participants.forEach((person, personIndex) => {
      const team = person.team || person.role || "Sem equipe";
      if (filterTeam !== "all" && team !== filterTeam) return;
      const weeklyMinutes = employeeWeekMinutes(person);
      const existingHours = employeeWeeklyHours(person, weeklyMinutes);
      const declared = number(person.monthlyCompensation);
      const remuneration = declared != null && declared > 0 ? declared : (number(person.salary) || 0) + (number(person.averageOvertime) || 0);
      const special = person.currentScale === "12x36" || person.rotatingShift === "Sim" ||
        (person.higherEducation === "Sim" && remuneration >= highIncomeLimit);
      const contractHours = number(person.contractualWeeklyHours);
      const requestedHours = policy === "phase" ? phaseLimit : policy === "contract" ? (contractHours || existingHours) : existingHours;
      const targetHours = Math.min(phaseLimit, Math.max(0, requestedHours));
      const firstCurrentShift = (person.currentShifts || []).find((shift) => shift && shift.start) || {};
      const defaultStart = person.proposedStart || $("#proposalStart").value || firstCurrentShift.start || person.currentStart || $("#openingTime").value || "07:30";
      const defaultBreak = $("#proposalBreakMinutes").value || person.proposedBreakMinutes || "90";
      const defaultBreakStart = $("#proposalBreakStart").value || person.proposedBreakStart || "";
      person.proposedWeeks = Array.from({ length: weeks }, (_, week) => {
        if (special) {
          if (person.currentScale === "12x36" && person.currentDays.length === 4) {
            const base = person.currentDays.slice().sort((a, b) => a - b);
            return week % 2 === 0 ? base : DAYS.map((_, day) => day).filter((day) => !base.includes(day));
          }
          return person.currentDays.length ? person.currentDays.slice() : operatingDays.slice(0, dayStarts);
        }
        const startIndex = (personIndex + week) % rotations;
        return operatingDays.slice(startIndex, startIndex + dayStarts);
      });
      person.proposedWeekShifts = Array.from({ length: weeks }, (_, week) => {
        const workedDays = person.proposedWeeks[week];
        const isSpecial = special;
        const hoursByDay = new Map();
        if (isSpecial) {
          workedDays.forEach((day) => {
            const explicit = weeklyMinutes[day];
            const currentShift = person.currentShifts && person.currentShifts[day] || {};
            const duration = explicit != null ? explicit / 60 : netMinutes(effectiveSchedule(person, "current", day));
            const fallback = person.currentScale === "12x36" ? 12 : Number(person.hoursPerDay || 7) + Number(person.minutesPerDay || 20) / 60;
            hoursByDay.set(day, duration != null && duration > 0 ? duration : fallback);
          });
        } else {
          let remaining = Math.min(targetHours, workedDays.reduce((sum, day) => sum + dayLimits[day], 0));
          let availableDays = workedDays.slice();
          while (remaining > 0.001 && availableDays.length) {
            const share = remaining / availableDays.length;
            let allocated = 0;
            availableDays.forEach((day) => {
              const prior = hoursByDay.get(day) || 0;
              const added = Math.min(Math.max(0, dayLimits[day] - prior), share);
              hoursByDay.set(day, prior + added);
              allocated += added;
            });
            remaining -= allocated;
            availableDays = availableDays.filter((day) => (hoursByDay.get(day) || 0) < dayLimits[day] - 0.001);
            if (allocated <= 0.001) break;
          }
        }
        return DAYS.map((_, day) => {
          if (!workedDays.includes(day)) return { hours: "", start: "", end: "", breakMinutes: String(defaultBreak), breakStart: defaultBreakStart };
          const hours = hoursByDay.get(day) || 0;
          const currentShift = person.currentShifts && person.currentShifts[day] || {};
          const start = isSpecial ? (currentShift.start || person.currentStart || defaultStart) : defaultStart;
          const breakMinutes = isSpecial && currentShift.breakMinutes !== "" && currentShift.breakMinutes != null
            ? String(currentShift.breakMinutes) : String(defaultBreak);
          const breakValue = Math.max(0, Number(breakMinutes) || 0);
          const startMinute = parseTime(start);
          const end = startMinute == null ? (isSpecial ? currentShift.end || person.currentEnd || "" : "") : timeLabel(startMinute + Math.round(hours * 60) + breakValue);
          const breakStart = (isSpecial && (currentShift.breakStart || person.currentBreakStart)) || defaultBreakStart ||
            (startMinute == null ? "" : timeLabel(startMinute + Math.round(hours * 30)));
          return { hours: String(Math.round(hours * 100) / 100), start, end, breakMinutes, breakStart };
        });
      });
      person.proposalInitialized = true;
      person.proposalMode = "suggested";
    });
    activeScaleWeek = 0;
    renderParticipants();
    setMessage("modelMessage", "Sugestão criada para " + weeks + " semanas. Revise os horários e as condições aplicáveis antes de exportar.", "success");
    markStale();
  }

  function shiftMinutes(startValue, endValue) {
    const start = parseTime(startValue);
    let end = parseTime(endValue);
    if (start == null || end == null || start === end) return null;
    if (end <= start) end += 1440;
    return end - start;
  }

  function effectiveSchedule(person, type, day, week) {
    const proposed = type === "proposed";
    const shift = !proposed && Number.isInteger(day) ? (person.currentShifts || [])[day] || {} : {};
    const proposedCell = proposed && Number.isInteger(day) ? proposalShiftCell(person, Number.isInteger(week) ? week : 0, day) : {};
    const start = proposed ? (proposedCell.start || person.proposedStart || $("#proposalStart").value) : (shift.start || person.currentStart);
    let end = proposed ? (proposedCell.end || person.proposedEnd || $("#proposalEnd").value) : (shift.end || person.currentEnd);
    const breakText = proposed
      ? (proposedCell.breakMinutes !== "" ? proposedCell.breakMinutes : person.proposedBreakMinutes !== "" ? person.proposedBreakMinutes : $("#proposalBreakMinutes").value)
      : (shift.breakMinutes !== "" && shift.breakMinutes != null ? shift.breakMinutes : person.breakMinutes || person.currentBreakMinutes || "0");
    const breakMinutes = number(breakText);
    const breakStart = proposed
      ? (proposedCell.breakStart || person.proposedBreakStart || $("#proposalBreakStart").value)
      : (shift.breakStart || person.currentBreakStart);
    const startMinute = parseTime(start);
    let endMinute = parseTime(end);
    const workHours = proposed ? number(proposedCell.hours) : null;
    if (proposed && startMinute != null && endMinute == null && workHours != null) {
      endMinute = startMinute + workHours * 60 + (breakMinutes || 0);
      end = timeLabel(endMinute);
    }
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

  function coverageFor(type, day, week, weeks, slot, scheduleById) {
    let coverage = 0;
    participants.forEach((person) => {
      const covered = [-1, 0, 1].some((offset) => {
        const cycleDays = weeks * 7;
        const position = ((week * 7 + day + offset) % cycleDays + cycleDays) % cycleDays;
        const shiftWeek = Math.floor(position / 7);
        const shiftDay = position % 7;
        const works = type === "current"
          ? person.currentDays.includes(shiftDay)
          : (person.proposedWeeks[shiftWeek] || []).includes(shiftDay);
        if (!works) return false;

        const schedule = type === "current" ? effectiveSchedule(person, "current", shiftDay) :
          scheduleById.get(person.id) && scheduleById.get(person.id)[shiftWeek] && scheduleById.get(person.id)[shiftWeek][shiftDay];
        if (!schedule || schedule.startMinute == null || schedule.endMinute == null) return false;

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

  function emptyCoverage() {
    return { rows: [], gaps: 0, deficit: 0, worst: 0, evaluated: 0 };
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
    if (type === "current") {
      const explicitWeek = person.currentWeekMinutes || [];
      if (explicitWeek.some((minutes) => minutes != null)) {
        return explicitWeek.reduce((sum, minutes) => sum + (minutes || 0), 0) / 60;
      }
      const baseMinutes = Math.max(0, Number(person.hoursPerDay || 7) * 60 + Number(person.minutesPerDay || 20));
      const total = person.currentDays.reduce((sum, day) => {
        const schedule = effectiveSchedule(person, "current", day);
        const duration = netMinutes(schedule);
        return sum + (duration == null ? baseMinutes : duration);
      }, 0);
      if (person.currentScale === "12x36") return total / Math.max(1, person.currentDays.length) * 3.5 / 60;
      return total / 60;
    }
    if (person.proposedWeekShifts) {
      let totalMinutes = 0;
      for (let week = 0; week < weeks; week += 1) {
        (person.proposedWeeks[week] || []).forEach((day) => { totalMinutes += proposedCellHours(person, week, day) * 60; });
      }
      return totalMinutes / 60 / weeks;
    }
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
    if (targetText && !defaultTargetValid) errors.push("A meta geral de cobertura precisa ser um n?mero inteiro entre 1 e 999.");

    const targets = new Map();
    if (defaultTargetValid) operatingDays.forEach((day) => slots.forEach((slot) => {
      targets.set(coverageTargetKey(day, slot.start), defaultTarget);
    }));
    if (!weeks) errors.push("Escolha o ciclo da simulação.");
    if (!model) errors.push("Escolha o modelo da nova escala.");
    if (!participants.length) errors.push("Adicione ao menos um código temporário.");
    if (model === "12x36" && weeks === 1) errors.push("Use um ciclo de 2 ou 4 semanas para visualizar a alternância do modelo 12x36.");

    const codes = new Set();
    const currentSchedules = new Map();
    const proposedSchedules = new Map();
    const warnings = [];
    const missingCurrent = [];
    const incompleteCurrent = [];
    const missingProposalDays = [];
    const missingProposalHours = [];
    const shortList = (items) => items.slice(0, 5).join(", ") + (items.length > 5 ? " e mais " + (items.length - 5) : "");
    participants.forEach((person) => {
      const code = person.code || "sem código";
      if (!person.name) errors.push(code + ": informe o nome do empregado.");
      if (!person.code) errors.push("Cada linha precisa de um código temporário.");
      const normalizedCode = person.code.toLocaleLowerCase("pt-BR");
      if (codes.has(normalizedCode)) errors.push("O código " + person.code + " está repetido.");
      codes.add(normalizedCode);
      if (!person.currentDays.length) errors.push(code + ": selecione os dias da escala atual.");
      if (weeks && (person.proposedWeeks.length !== weeks || person.proposedWeeks.some((days) => !days.length))) {
        missingProposalDays.push(code);
      }
      const currentByDay = person.currentDays.map((day) => ({ day, schedule: effectiveSchedule(person, "current", day) }));
      const current = currentByDay.length ? currentByDay[0].schedule : effectiveSchedule(person, "current");
      const currentHasAnyTime = currentByDay.some(({ schedule }) => schedule.start || schedule.end);
      if (!currentHasAnyTime && currentByDay.length) {
        missingCurrent.push(code);
      } else {
        currentByDay.forEach(({ day, schedule }) => {
          if (!schedule.start && !schedule.end) incompleteCurrent.push(code + " · " + DAYS[day]);
          else validateSchedule(schedule, code + " · " + DAYS[day] + " · escala atual", errors);
        });
      }
      currentSchedules.set(person.id, current);
      const proposedWeekSchedules = Array.from({ length: weeks || 1 }, (_, week) => DAYS.map((_, day) =>
        effectiveSchedule(person, "proposed", day, week)));
      proposedSchedules.set(person.id, proposedWeekSchedules);
      person.proposedWeeks.forEach((days, week) => days.forEach((day) => {
        const schedule = proposedWeekSchedules[week] && proposedWeekSchedules[week][day];
        if (!schedule || schedule.startMinute == null || schedule.endMinute == null) {
          missingProposalHours.push(code + " · " + DAYS[day]);
        } else {
          validateSchedule(schedule, code + " · " + DAYS[day] + " · proposta, semana " + (week + 1), errors);
        }
      }));
      const proposed = proposedWeekSchedules[0] && proposedWeekSchedules[0].find((schedule, day) =>
        (person.proposedWeeks[0] || []).includes(day)) || effectiveSchedule(person, "proposed");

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

    if (missingCurrent.length) errors.push("Horários atuais ausentes em " + missingCurrent.length + " empregado(s) (" +
      shortList(missingCurrent) + "). Preencha entrada e saída por dia na aba Escala.");
    if (incompleteCurrent.length) errors.push("Há " + incompleteCurrent.length + " dia(s) sem horário atual (" +
      shortList(incompleteCurrent) + "). Complete a tabela de horários atuais na aba Escala.");
    if (missingProposalDays.length) errors.push("A grade proposta está sem dias de trabalho em " + missingProposalDays.length +
      " empregado(s) (" + shortList(missingProposalDays) + "). Use Sugerir escala ou marque os dias de trabalho na aba Escala.");
    if (missingProposalHours.length) errors.push("Horários da nova escala ausentes em " + missingProposalHours.length +
      " dia(s) (" + shortList(missingProposalHours) + "). Informe entrada e saída nos dias de trabalho da grade.");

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
    return { errors, warnings, operatingDays, weeks, targets, coverageEnabled: defaultTargetValid, model, slots, currentSchedules, proposedSchedules };
  }

  function renderCoverageTable(currentCoverage, proposedCoverage) {
    if (!currentCoverage.rows.length) {
      return '<div class="coverage-empty-note">Informe a meta geral de cobertura para exibir a comparação por horário.</div>';
    }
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
      const currentDaily = person.currentDays.length ? current / person.currentDays.length : null;
      const averageDays = person.proposedWeeks.reduce((sum, days) => sum + days.length, 0) / config.weeks;
      const proposedDaily = averageDays ? proposed / averageDays : null;
      const currentRest = DAYS.filter((_, day) => !person.currentDays.includes(day)).join(", ");
      const proposedRest = DAYS.filter((_, day) => !(person.proposedWeeks[0] || []).includes(day)).join(", ");
      const delta = proposed - current;
      return "<tr><th scope=\"row\"><strong>" + escapeHtml(person.name || person.code) + "</strong><span>" +
        escapeHtml(person.code + (person.team ? " · " + person.team : "")) + "</span></th><td>" + person.currentDays.length +
        "</td><td>" + (currentRest || "—") + "</td><td>" +
        formatNumber(currentDaily) +
        " h</td><td>" + formatNumber(current) + " h</td><td>" + formatNumber(averageDays) +
        "</td><td>" + (proposedRest || "—") + "</td><td>" +
        formatNumber(proposedDaily) +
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

  function addCalculationYearOption(year) {
    const select = $("#calculationYear");
    if (!select || !year || Array.from(select.options).some((option) => option.value === String(year))) return;
    const option = document.createElement("option");
    option.value = String(year);
    option.textContent = String(year);
    select.add(option);
    Array.from(select.options).sort((a, b) => Number(a.value) - Number(b.value)).forEach((item) => select.add(item));
  }

  function addScaleYearOption(year) {
    const select = $("#scaleYear");
    if (!select || !year || Array.from(select.options).some((option) => option.value === String(year))) return;
    const option = document.createElement("option");
    option.value = String(year);
    option.textContent = String(year);
    select.add(option);
    Array.from(select.options).sort((a, b) => Number(a.value) - Number(b.value)).forEach((item) => select.add(item));
  }

  function initializeCalculationYears() {
    const select = $("#calculationYear");
    if (!select) return;
    const currentYear = new Date().getFullYear();
    select.innerHTML = Array.from({ length: 11 }, (_, index) => currentYear - 5 + index)
      .map((year) => '<option value="' + year + '">' + year + "</option>").join("");
  }

  function initializeScaleYears() {
    const select = $("#scaleYear");
    if (!select) return;
    const currentYear = new Date().getFullYear();
    select.innerHTML = Array.from({ length: 11 }, (_, index) => currentYear - 5 + index)
      .map((year) => '<option value="' + year + '">' + year + "</option>").join("");
  }

  function calculationPeriod() {
    const now = new Date();
    const month = Math.max(1, Math.min(12, Number($("#calculationMonth")?.value) || now.getMonth() + 1));
    const year = Math.max(1900, Number($("#calculationYear")?.value) || now.getFullYear());
    return { month, year, days: new Date(year, month, 0).getDate() };
  }

  function localHolidayDates() {
    try {
      const value = JSON.parse($("#calculationLocalHolidays")?.value || "[]");
      return Array.isArray(value) ? Array.from(new Set(value.filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)))) : [];
    } catch (_) { return []; }
  }

  function periodHolidayList(period) {
    const holidays = [];
    Object.keys(NATIONAL_HOLIDAYS).forEach((monthDay) => {
      const [month, day] = monthDay.split("-").map(Number);
      if (month === period.month) holidays.push({ date: period.year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0"), name: NATIONAL_HOLIDAYS[monthDay], local: false });
    });
    localHolidayDates().forEach((date) => {
      if (Number(date.slice(5, 7)) === period.month && Number(date.slice(0, 4)) === period.year && !holidays.some((holiday) => holiday.date === date)) {
        holidays.push({ date, name: "Feriado local", local: true });
      }
    });
    return holidays.sort((a, b) => a.date.localeCompare(b.date));
  }

  function formatShortDate(isoDate) {
    const [year, month, day] = isoDate.split("-");
    return day + "/" + month + "/" + year;
  }

  function payrollCalendarSummary(period, holidays) {
    const restDates = new Set(holidays.map((holiday) => holiday.date));
    let sundays = 0;
    for (let day = 1; day <= period.days; day += 1) {
      const date = new Date(period.year, period.month - 1, day);
      if (date.getDay() === 0) {
        sundays += 1;
        restDates.add(period.year + "-" + String(period.month).padStart(2, "0") + "-" + String(day).padStart(2, "0"));
      }
    }
    const restCount = restDates.size;
    return { usefulDays: period.days - restCount, restCount, sundays };
  }

  function payrollDivisor(weeklyHours, person, company) {
    const contract = number(person.contractualWeeklyHours);
    const referenceHours = weeklyHours > 0 ? Math.min(weeklyHours, contract && contract > 0 ? contract : weeklyHours) : contract;
    if (!referenceHours || referenceHours <= 0) return null;
    const calculated = Math.round(referenceHours * 5);
    const companyDivisor = company && Number(company.divisor) > 0 ? Number(company.divisor) : null;
    return companyDivisor ? Math.min(calculated, companyDivisor) : calculated;
  }

  function buildPayrollRecords(calendar) {
    const company = currentCompany();
    const configuredPremium = company ? number(company.overtimePremium) : null;
    const premium = configuredPremium == null ? 50 : Math.max(0, configuredPremium);
    const period = calculationPeriod();
    const monthCalendar = calendar || payrollCalendarSummary(period, periodHolidayList(period));
    return participants.map((person) => {
      const weekMinutes = employeeWeekMinutes(person);
      const weeklyHours = employeeWeeklyHours(person, weekMinutes);
      const isHourly = person.payBasis === "Horista" || person.payBasis === "Por hora";
      const salary = number(person.salary);
      const monthlyBase = isHourly ? null : salary;
      const hourlyBase = isHourly ? salary : null;
      const currentMonthlySalary = isHourly
        ? (hourlyBase == null ? null : hourlyBase * weeklyHours * 52 / 12)
        : monthlyBase;
      const monthlyVariables = number(person.averageOvertime);
      const scenarios = [
        { key: "today", label: "Hoje", cap: weeklyHours },
        { key: "phase1", label: "Fase 1 (42h)", cap: 42 },
        { key: "phase2", label: "Fase 2 (40h)", cap: 40 }
      ].map((scenario) => {
        const scenarioHours = Math.min(weeklyHours, scenario.cap);
        const divisor = isHourly ? null : payrollDivisor(scenarioHours, person, company);
        const base = isHourly ? hourlyBase : monthlyBase != null && divisor ? monthlyBase / divisor : null;
        const monthlyExtraHours = scenario.key === "today" ? 0 : Math.max(0, weeklyHours - scenario.cap) * 5;
        const overtimeRate = base == null ? null : base * (1 + premium / 100);
        const overtimeCost = monthlyExtraHours === 0 ? 0 : overtimeRate == null ? null : overtimeRate * monthlyExtraHours;
        return {
          ...scenario, hours: scenarioHours, divisor, hourlyBase: base, overtimeRate,
          monthlySalary: currentMonthlySalary, monthlyExtraHours, overtimeCost,
          dsrEstimate: monthlyVariables == null || monthCalendar.usefulDays <= 0
            ? null : monthlyVariables * monthCalendar.restCount / monthCalendar.usefulDays
        };
      });
      return {
        id: person.id, code: person.code || "", name: person.name || person.code || "Empregado",
        role: person.role || person.team || "", payBasis: isHourly ? "Horista" : "Mensalista", currentScale: person.currentScale || "—",
        weeklyHours, monthlyBase, currentMonthlySalary, monthlyVariables, scenarios
      };
    });
  }

  function payrollMoney(value) { return value == null || !Number.isFinite(value) ? "—" : formatCurrency(value); }
  function payrollHours(value) { return Number.isFinite(value) ? formatNumber(value, 2) + "h" : "—"; }
  function payrollTotal(records, scenarioIndex, key) {
    const values = records.map((record) => record.scenarios[scenarioIndex][key]).filter(Number.isFinite);
    return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
  }

  function payrollScenarioTable(records, aggregate) {
    const scenarios = [0, 1, 2].map((index) => records[0]?.scenarios[index]).filter(Boolean);
    const configuredPremium = number(currentCompany()?.overtimePremium);
    const premiumLabel = configuredPremium == null ? 50 : configuredPremium;
    const distinctCurrentHours = new Set(records.map((record) => Number(record.weeklyHours.toFixed(2))));
    const headers = scenarios.map((scenario) => "<th scope=\"col\">" + escapeHtml(scenario.label) +
      (scenario.key === "today" ? " (" + (aggregate && distinctCurrentHours.size > 1 ? "jornada informada" : formatNumber(records[0].weeklyHours) + "h") + ")" : "") + "</th>").join("");
    const valueFor = (scenario, key) => {
      if (key === "divisor") return scenario.divisor == null ? "Não se aplica" : formatNumber(scenario.divisor, 0);
      if (key === "hourlyBase" || key === "overtimeRate") return payrollMoney(scenario[key]);
      if (key === "monthlySalary" || key === "overtimeCost" || key === "dsrEstimate") return payrollMoney(scenario[key]);
      if (key === "monthlyExtraHours") return payrollHours(scenario[key]);
      return "—";
    };
    const rows = aggregate
      ? [
        ["Folha mensal estimada (salários)", "monthlySalary", payrollMoney],
        ["Se mantiver a jornada atual: horas extras/mês", "monthlyExtraHours", payrollHours],
        ["Se mantiver a jornada atual: custo mensal (sem reflexos)", "overtimeCost", payrollMoney]
      ].map(([label, key, format]) => {
        const values = scenarios.map((scenario, index) => {
          const valuesForScenario = records.map((record) => record.scenarios[index][key]);
          const known = valuesForScenario.filter((value) => Number.isFinite(value));
          return known.length ? format(known.reduce((sum, value) => sum + value, 0)) : "—";
        });
        return "<tr><th scope=\"row\">" + label + "</th>" + values.map((value) => "<td>" + value + "</td>").join("") + "</tr>";
      }).join("")
      : [
        ["Divisor", "divisor"], ["Valor-hora", "hourlyBase"], ["Salário mensal", "monthlySalary"],
        ["Hora extra (" + escapeHtml(String(premiumLabel)) + "%)", "overtimeRate"],
        ["Se mantiver a jornada: HE/mês", "monthlyExtraHours"], ["Se mantiver a jornada: custo/mês", "overtimeCost"]
      ].map(([label, key]) => "<tr><th scope=\"row\">" + label + "</th>" + scenarios.map((scenario) => "<td>" + valueFor(scenario, key) + "</td>").join("") + "</tr>").join("");
    return '<div class="table-scroll payroll-table-scroll"><table class="payroll-table"><thead><tr><th scope="col"></th>' + headers +
      "</tr></thead><tbody>" + rows + "</tbody></table></div>";
  }

  function renderPayrollCalculations() {
    const result = $("#calculationResults");
    if (!result) return;
    participants = readPeople();
    const company = currentCompany();
    if (!company) return;
    $("#calculationsTitle").textContent = "Cálculos · " + company.name;
    const period = calculationPeriod();
    const holidays = periodHolidayList(period);
    const calendar = payrollCalendarSummary(period, holidays);
    const dateInput = $("#localHolidayDate");
    if (dateInput) {
      dateInput.min = period.year + "-" + String(period.month).padStart(2, "0") + "-01";
      dateInput.max = period.year + "-" + String(period.month).padStart(2, "0") + "-" + String(period.days).padStart(2, "0");
      const addButton = $('[data-action="add-local-holiday"]');
      if (addButton) addButton.disabled = !dateInput.value;
    }
    const chips = $("#calculationHolidayChips");
    if (chips) chips.innerHTML = holidays.map((holiday) => '<span class="payroll-holiday-chip">' +
      escapeHtml(formatShortDate(holiday.date) + " · " + holiday.name) + (holiday.local
        ? '<button type="button" data-remove-holiday="' + escapeHtml(holiday.date) + '" aria-label="Remover feriado de ' + escapeHtml(formatShortDate(holiday.date)) + '">×</button>' : "") + "</span>").join("");
    const monthSummary = $("#calculationMonthSummary");
    if (monthSummary) monthSummary.textContent = period.days + " dias · " + calendar.usefulDays + " úteis e " + calendar.restCount + " domingos e feriados";

    const records = buildPayrollRecords(calendar);
    if (!records.length) {
      result.innerHTML = '<div class="result-empty"><span class="empty-symbol" aria-hidden="true">Σ</span><strong>Nenhum empregado nesta empresa</strong><span>Cadastre ou importe empregados na aba Empregados para gerar o resumo da folha.</span></div>';
      return;
    }
    const missingSalaryCount = records.filter((record) => record.currentMonthlySalary == null).length;
    const aggregateDsr = [0, 1, 2].map((index) => {
      const values = records.map((record) => record.scenarios[index].dsrEstimate).filter(Number.isFinite);
      return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
    });
    const hasVariables = records.some((record) => record.monthlyVariables != null);
    const aggregateNote = hasVariables
      ? "Reflexo mensal estimado no DSR pela competência (média de variáveis ÷ dias úteis × domingos e feriados): " + payrollMoney(aggregateDsr[0]) + ". O custo das horas extras projetadas não inclui esse reflexo."
      : "Sem variáveis informadas: não há reflexo estimado no DSR.";
    const totalHeader = '<div class="payroll-section-heading"><h3>Total da empresa · ' + records.length + " empregado(s)</h3></div>";
    const employeeCards = records.map((record, index) => {
      const variableNote = record.monthlyVariables != null
        ? "DSR mensal estimado pela competência: " + payrollMoney(record.scenarios[0].dsrEstimate) + " (média de variáveis ÷ " + calendar.usefulDays + " dias úteis × " + calendar.restCount + " domingos e feriados)."
        : "Sem variáveis informadas: não há reflexo no DSR.";
      const title = '<strong>' + escapeHtml(record.name) + '</strong><span> · ' + escapeHtml(record.payBasis) + " " +
        payrollMoney(record.currentMonthlySalary) + " · " + formatNumber(record.weeklyHours) + "h" + (record.currentScale !== "—" ? " · " + escapeHtml(record.currentScale) : "") + "</span>";
      return '<details class="payroll-person-card"' + (index === 0 ? " open" : "") + "><summary>" + title +
        '</summary><div class="payroll-person-body">' + payrollScenarioTable([record], false) +
        '<p class="payroll-person-meta">' + (record.code ? "Matrícula/código: " + escapeHtml(record.code) + " · " : "") +
        (record.role ? escapeHtml(record.role) + " · " : "") + "Jornada atual: " + formatNumber(record.weeklyHours) + "h semanais." +
        (record.payBasis === "Horista" ? " Valor-hora informado; divisor não aplicável." : " Divisores calculados pela jornada semanal informada.") + "</p>" +
        '<p class="payroll-person-dsr">' + escapeHtml(variableNote) + "</p></div></details>";
    }).join("");
    result.innerHTML = '<section class="payroll-company-card">' + totalHeader + payrollScenarioTable(records, true) +
      '<p class="payroll-note">' + escapeHtml(aggregateNote) + "</p>" + (missingSalaryCount
        ? '<p class="payroll-note">' + missingSalaryCount + " empregado(s) sem salário informado; a folha e os custos disponíveis são somados com os valores preenchidos.</p>" : "") +
      '</section><div class="payroll-employee-list" aria-label="Cálculos por empregado">' + employeeCards + "</div>" +
      '<p class="payroll-legal-note">Estimativas aritméticas sem encargos e sem reflexos incluídos nos custos. O DSR mensal desta tela segue a proporção de domingos e feriados por dias úteis da competência, para reproduzir o método de referência; a Portaria MTE nº 2.041/2026, art. 11, § 7º, descreve o reflexo das parcelas variáveis como um sexto do total apurado na semana, portanto confira a metodologia aplicável antes de usar o valor. Divisores de referência: 220 (44h), 210 (42h) e 200 (40h), sujeitos às condições mais favoráveis e ao instrumento coletivo. <a href="https://planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d13173.htm" target="_blank" rel="noopener noreferrer">Decreto 13.173/2026, art. 5º</a> · <a href="https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/legislacao/portarias-1/portarias-vigentes-3/Portaria2041de19denovembrode2026.pdf#page=5" target="_blank" rel="noopener noreferrer">Portaria MTE 2.041/2026, art. 11</a>.</p>';
    return records;
  }

  function addLocalHoliday() {
    const input = $("#localHolidayDate");
    const date = input && input.value;
    const period = calculationPeriod();
    if (!date) return setMessage("calculationMessage", "Escolha a data do feriado local.", "error");
    if (Number(date.slice(0, 4)) !== period.year || Number(date.slice(5, 7)) !== period.month) {
      return setMessage("calculationMessage", "A data precisa estar dentro do mês e do ano selecionados.", "error");
    }
    const dates = localHolidayDates();
    if (!dates.includes(date)) dates.push(date);
    $("#calculationLocalHolidays").value = JSON.stringify(dates.sort());
    input.value = "";
    if (currentCompany()) currentCompany().workspace = captureWorkspace();
    setMessage("calculationMessage", "Feriado local adicionado à competência.", "success");
    renderPayrollCalculations();
  }

  function removeLocalHoliday(date) {
    $("#calculationLocalHolidays").value = JSON.stringify(localHolidayDates().filter((item) => item !== date));
    if (currentCompany()) currentCompany().workspace = captureWorkspace();
    renderPayrollCalculations();
  }

  function exportPayrollXlsx() {
    if (!window.XLSX) return setMessage("calculationMessage", "A biblioteca de planilhas não foi carregada. Atualize a página e tente novamente.", "error");
    const records = renderPayrollCalculations() || buildPayrollRecords();
    if (!records.length) return setMessage("calculationMessage", "Cadastre ao menos um empregado para exportar os cálculos.", "error");
    const company = currentCompany();
    const period = calculationPeriod();
    const holidays = periodHolidayList(period);
    const scenarioRows = records.flatMap((record) => record.scenarios.map((scenario) => ({
      "Empresa": company.name, "Competência": MONTH_NAMES[period.month - 1] + "/" + period.year,
      "Matrícula": record.code, "Empregado": record.name, "Cargo/equipe": record.role,
      "Forma de pagamento": record.payBasis, "Escala atual": record.currentScale,
      "Jornada atual (h/semana)": record.weeklyHours, "Cenário": scenario.label,
      "Divisor": scenario.divisor == null ? "Não se aplica" : scenario.divisor,
      "Salário mensal estimado (R$)": scenario.monthlySalary,
      "Valor-hora (R$)": scenario.hourlyBase, "Hora extra (R$)": scenario.overtimeRate,
      "Horas extras projetadas/mês": scenario.monthlyExtraHours, "Custo mensal HE sem reflexos (R$)": scenario.overtimeCost,
      "Reflexo estimado DSR (R$)": scenario.dsrEstimate
    })));
    const totalRows = [
      ["Folha mensal estimada (salários)", "monthlySalary"],
      ["Horas extras projetadas/mês", "monthlyExtraHours"],
      ["Custo mensal HE sem reflexos (R$)", "overtimeCost"],
      ["Reflexo estimado DSR (R$)", "dsrEstimate"]
    ].map(([indicator, key]) => ({
      "Indicador": indicator, "Hoje": payrollTotal(records, 0, key),
      "Fase 1 (42h)": payrollTotal(records, 1, key), "Fase 2 (40h)": payrollTotal(records, 2, key)
    }));
    const monthDays = Array.from({ length: period.days }, (_, index) => {
      const date = period.year + "-" + String(period.month).padStart(2, "0") + "-" + String(index + 1).padStart(2, "0");
      const holiday = holidays.find((item) => item.date === date);
      return { "Data": formatShortDate(date), "Tipo": holiday ? holiday.name : new Date(period.year, period.month - 1, index + 1).getDay() === 0 ? "Domingo" : "Dia útil" };
    });
    try {
      const workbook = window.XLSX.utils.book_new();
      addWorkbookSheet(workbook, "Totais", totalRows, ["Indicador", "Hoje", "Fase 1 (42h)", "Fase 2 (40h)"]);
      addWorkbookSheet(workbook, "Empregados", scenarioRows, ["Empresa", "Competência", "Matrícula", "Empregado", "Cargo/equipe", "Forma de pagamento", "Escala atual", "Jornada atual (h/semana)", "Cenário", "Divisor", "Salário mensal estimado (R$)", "Valor-hora (R$)", "Hora extra (R$)", "Horas extras projetadas/mês", "Custo mensal HE sem reflexos (R$)", "Reflexo estimado DSR (R$)"]);
      addWorkbookSheet(workbook, "Calendário", monthDays, ["Data", "Tipo"]);
      const slug = normalizedHeader(company.name).replace(/\s+/g, "-").slice(0, 40) || "empresa";
      window.XLSX.writeFile(workbook, "gcont-calculos-" + slug + "-" + period.year + "-" + String(period.month).padStart(2, "0") + ".xlsx", { compression: true });
      setMessage("calculationMessage", "Resumo da competência exportado para Excel.", "success");
    } catch (error) {
      setMessage("calculationMessage", "Não foi possível gerar o Excel: " + (error.message || "erro inesperado"), "error");
    }
  }

  function exportPayrollPdf() {
    const PdfConstructor = window.jspdf && window.jspdf.jsPDF;
    if (!PdfConstructor) return setMessage("calculationMessage", "A biblioteca de PDF não foi carregada. Atualize a página e tente novamente.", "error");
    const records = renderPayrollCalculations() || buildPayrollRecords();
    if (!records.length) return setMessage("calculationMessage", "Cadastre ao menos um empregado para exportar os cálculos.", "error");
    const company = currentCompany();
    const period = calculationPeriod();
    try {
      const doc = new PdfConstructor({ orientation: "landscape", unit: "mm", format: "a4" });
      doc.setFillColor(17, 17, 16);
      doc.rect(0, 0, 297, 25, "F");
      doc.setTextColor(250, 211, 43);
      doc.setFontSize(14);
      doc.text("GCONT · CÁLCULOS", 14, 11);
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(10);
      doc.text(company.name + " · " + MONTH_NAMES[period.month - 1] + " de " + period.year, 14, 19);
      const totalRows = [
        ["Folha mensal estimada (salários)", "monthlySalary"],
        ["Horas extras projetadas/mês", "monthlyExtraHours"],
        ["Custo mensal HE sem reflexos", "overtimeCost"]
      ].map(([label, key]) => [label, key, payrollTotal(records, 0, key), payrollTotal(records, 1, key), payrollTotal(records, 2, key)]);
      doc.autoTable({ startY: 32, head: [["Total da empresa", "Hoje", "Fase 1 (42h)", "Fase 2 (40h)"]], body: totalRows.map(([label, key, ...values]) => [label, ...values.map((value) => value == null ? "—" : key === "monthlyExtraHours" ? payrollHours(value) : payrollMoney(value))]),
        theme: "grid", margin: { left: 12, right: 12 }, styles: { font: "helvetica", fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [17, 17, 16], textColor: [250, 211, 43], fontStyle: "bold" }, alternateRowStyles: { fillColor: [248, 248, 244] } });
      const summary = records.map((record) => [record.name, formatNumber(record.weeklyHours) + "h", ...record.scenarios.map((scenario) => payrollMoney(scenario.monthlySalary)), ...record.scenarios.map((scenario) => payrollMoney(scenario.overtimeCost))]);
      doc.autoTable({ startY: doc.lastAutoTable.finalY + 8, head: [["Empregado", "Hoje", "Folha Hoje", "Folha Fase 1", "Folha Fase 2", "HE Hoje", "HE Fase 1", "HE Fase 2"]], body: summary,
        theme: "grid", margin: { left: 12, right: 12 }, styles: { font: "helvetica", fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [17, 17, 16], textColor: [250, 211, 43], fontStyle: "bold" }, alternateRowStyles: { fillColor: [248, 248, 244] } });
      const detailRows = records.flatMap((record) => record.scenarios.map((scenario) => [record.name, scenario.label,
        scenario.divisor == null ? "—" : String(scenario.divisor), payrollMoney(scenario.hourlyBase), payrollMoney(scenario.overtimeRate),
        payrollHours(scenario.monthlyExtraHours), payrollMoney(scenario.overtimeCost), payrollMoney(scenario.dsrEstimate)]));
      doc.autoTable({ startY: doc.lastAutoTable.finalY + 8,
        head: [["Empregado", "Cenário", "Divisor", "Valor-hora", "Hora extra", "HE/mês", "Custo sem reflexos", "DSR estimado"]], body: detailRows,
        theme: "grid", margin: { left: 12, right: 12 }, styles: { font: "helvetica", fontSize: 7, cellPadding: 1.8 },
        headStyles: { fillColor: [17, 17, 16], textColor: [250, 211, 43], fontStyle: "bold" }, alternateRowStyles: { fillColor: [248, 248, 244] } });
      const slug = normalizedHeader(company.name).replace(/\s+/g, "-").slice(0, 40) || "empresa";
      doc.save("gcont-calculos-" + slug + "-" + period.year + "-" + String(period.month).padStart(2, "0") + ".pdf");
      setMessage("calculationMessage", "Resumo da competência exportado para PDF.", "success");
    } catch (error) {
      setMessage("calculationMessage", "Não foi possível gerar o PDF: " + (error.message || "erro inesperado"), "error");
    }
  }

  function demandHoursFor(config) {
    if (!config.coverageEnabled) return null;
    return config.operatingDays.reduce((dayTotal, day) => dayTotal +
      config.slots.reduce((slotTotal, slot) => slotTotal +
        (slot.end - slot.start) / 60 * config.targets.get(coverageTargetKey(day, slot.start)), 0), 0);
  }

  function dimensioningModel() {
    const read = (id, fallback) => number($("#" + id)?.value) ?? fallback;
    const days = Math.floor(Math.max(0, Math.min(7, read("dimensioningDays", 7))));
    const hoursPerDay = Math.max(0, Math.min(24, read("dimensioningHours", 14)));
    const posts = Math.floor(Math.max(0, Math.min(999, read("dimensioningPosts", 6))));
    const absences = Math.max(0, Math.min(100, read("dimensioningAbsences", 10)));
    const currentTeam = Math.max(0, Math.floor(read("dimensioningCurrentTeam", 0)));
    const shiftInput = number($("#dimensioningShiftHours")?.value);
    const shiftHours = shiftInput == null ? null : Math.max(0, Math.min(24, shiftInput));
    const salaryInput = number($("#dimensioningSalary")?.value);
    const salary = salaryInput == null ? null : Math.max(0, salaryInput);
    const charges = Math.max(0, Math.min(100, read("dimensioningCharges", 8)));
    const provisions = Math.max(0, Math.min(100, read("dimensioningProvisions", 19.44)));
    const taxRegime = $("#dimensioningTaxRegime")?.value || "Simples";
    const premiumValue = number(currentCompany()?.overtimePremium);
    const overtimePremium = premiumValue == null ? 50 : Math.max(0, premiumValue);
    const weeklyCoverage = days * hoursPerDay * posts;
    const adjustedCoverage = weeklyCoverage * (1 + absences / 100);
    const period = calculationPeriod();
    const monthCalendar = payrollCalendarSummary(period, periodHolidayList(period));
    const dsrRate = monthCalendar.usefulDays > 0 ? monthCalendar.restCount / monthCalendar.usefulDays : 0;
    const monthlyWeeks = 30 / 7;
    const scenarios = [
      { label: "Hoje", hours: 44 },
      { label: "Fase 1", hours: 42 },
      { label: "Fase 2", hours: 40 }
    ].map((scenario) => {
      const required = adjustedCoverage > 0 ? Math.ceil(adjustedCoverage / scenario.hours) : 0;
      const hires = Math.max(0, required - currentTeam);
      const weeklyShortage = Math.max(0, adjustedCoverage - currentTeam * scenario.hours);
      const monthlyOvertimeHours = weeklyShortage * monthlyWeeks;
      const hourlyBase = salary == null ? null : salary / (scenario.hours * 5);
      const overtimeCost = hourlyBase == null ? monthlyOvertimeHours === 0 ? 0 : null : monthlyOvertimeHours * hourlyBase *
        (1 + overtimePremium / 100) * (1 + dsrRate);
      const hiringCost = salary == null ? hires === 0 ? 0 : null : hires * salary * (1 + provisions / 100) * (1 + charges / 100);
      const turns = shiftHours != null && shiftHours > 0
        ? Math.min(scenario.hours === 44 ? 6 : 5, scenario.hours === 44
          ? Math.ceil(scenario.hours / shiftHours) : Math.floor(scenario.hours / shiftHours))
        : null;
      return { ...scenario, required, hires, weeklyShortage, monthlyOvertimeHours, hourlyBase, overtimeCost, hiringCost, turns };
    });
    return { days, hoursPerDay, posts, absences, currentTeam, shiftHours, salary, charges, provisions, taxRegime,
      overtimePremium, weeklyCoverage, adjustedCoverage, period, monthCalendar, dsrRate, monthlyWeeks, scenarios };
  }

  function renderDimensioningSummary() {
    const results = $("#dimensioningResults");
    if (!results) return "";
    const company = currentCompany();
    const title = $("#dimensioningTitle");
    if (title && company) title.textContent = "Dimensionamento · " + (company.cnpj || company.name);
    const model = dimensioningModel();
    const coverageSummary = $("#dimensioningCoverageHours");
    if (coverageSummary) coverageSummary.innerHTML = "Horas de cobertura por semana: <strong>" + model.days +
      (model.days === 1 ? " dia" : " dias") + " × " + formatNumber(model.hoursPerDay) + "h × " + model.posts +
      (model.posts === 1 ? " posto" : " postos") + " = " + formatNumber(model.weeklyCoverage) + "h</strong>";
    const cards = model.scenarios.map((scenario) => {
      let decision = "Informe o salário médio para comparar os custos.";
      let decisionClass = "is-neutral";
      if (scenario.monthlyOvertimeHours <= 0) {
        decision = "A equipe atual cobre as horas.";
        decisionClass = "is-covered";
      } else if (scenario.hiringCost != null && scenario.overtimeCost != null) {
        if (scenario.overtimeCost < scenario.hiringCost) {
          decision = 'Mais barato: <span>Hora extra</span>';
          decisionClass = "is-overtime-cheaper";
        } else {
          decision = 'Mais barato: <span>Contratar</span>';
          decisionClass = "is-hiring-cheaper";
        }
      }
      const hiringAmount = scenario.hiringCost == null ? "Informe o salário médio" : formatCurrency(scenario.hiringCost) + "/mês";
      const overtimeAmount = scenario.overtimeCost == null ? "Informe o salário médio" : formatCurrency(scenario.overtimeCost) + "/mês";
      const coverageFormula = formatNumber(model.weeklyCoverage) + "h × " + formatNumber(1 + model.absences / 100, 2) +
        " = " + formatNumber(model.adjustedCoverage) + "h ÷ " + scenario.hours + "h = " +
        formatNumber(model.adjustedCoverage / scenario.hours, 1) + " pessoas";
      return '<article class="dimensioning-scenario"><header><p>' + escapeHtml(scenario.label) + " (" + scenario.hours + 'h)</p></header>' +
        '<div class="dimensioning-needed"><strong>' + scenario.required + '</strong><span>pessoas necessárias</span></div>' +
        '<p class="dimensioning-team-note">Equipe atual: ' + model.currentTeam + ' · ' + escapeHtml(coverageFormula) + '</p>' +
        (scenario.turns == null ? "" : '<p class="dimensioning-turn-note">Até ' + scenario.turns + ' turnos por pessoa/semana</p>') +
        '<div class="dimensioning-cost-box"><span>Contratar ' + scenario.hires + (scenario.hires === 1 ? " pessoa" : " pessoas") + '</span><strong>' +
        escapeHtml(hiringAmount) + '</strong></div><div class="dimensioning-cost-box overtime-box' +
        (scenario.monthlyOvertimeHours > 0 ? " has-overtime" : "") + '"><span>Hora extra com a equipe atual: ' +
        formatNumber(scenario.monthlyOvertimeHours, 1) + 'h/mês</span><strong>' + escapeHtml(overtimeAmount) +
        '</strong></div><p class="dimensioning-decision ' + decisionClass + '">' + decision + '</p></article>';
    }).join("");
    results.innerHTML = '<div class="dimensioning-scenarios">' + cards + "</div>";
    const assumptions = $("#dimensioningAssumptions");
    if (assumptions) {
      const monthLabel = MONTH_NAMES[model.period.month - 1] + "/" + model.period.year;
      const turnNote = model.shiftHours != null && model.shiftHours > 0
        ? "Turnos semanais estimados com " + formatNumber(model.shiftHours) + "h por turno: " + model.scenarios.map((scenario) =>
          scenario.label + " até " + scenario.turns + (scenario.turns === 1 ? " turno" : " turnos")).join(", ") + "."
        : "A duração de cada turno é opcional; preencha para estimar quantos turnos cabem na jornada semanal.";
      assumptions.innerHTML = "<li>Pessoas necessárias = horas de cobertura ajustadas pela margem de ausências ÷ jornada semanal da fase, arredondado para cima.</li>" +
        "<li>Custo mensal de contratação = vagas em aberto × salário médio × (1 + provisões de " + formatNumber(model.provisions) + "%) × (1 + encargos de " + formatNumber(model.charges) + "%).</li>" +
        "<li>Hora extra = horas que faltam por semana × " + formatNumber(model.monthlyWeeks, 2) + " semanas por mês × valor-hora (salário ÷ jornada da fase ÷ 5) × (1 + " + formatNumber(model.overtimePremium) + "%) × (1 + DSR).</li>" +
        "<li>DSR estimado para " + escapeHtml(monthLabel) + ": " + model.monthCalendar.restCount + " domingos e feriados ÷ " + model.monthCalendar.usefulDays + " dias úteis = " + formatNumber(model.dsrRate * 100, 1) + "%. Sem reflexos em férias, 13º e FGTS.</li>" +
        "<li>Regime tributário selecionado: " + escapeHtml(model.taxRegime) + ". Encargos e provisões usam os percentuais informados; benefícios e regras específicas não entram nesta estimativa.</li>" +
        "<li>" + escapeHtml(turnNote) + "</li>";
    }
    return results.innerHTML;
  }

  function updateRegisteredDimensionTeamCount() {
    const target = $("#registeredDimensionTeamCount");
    const count = participants.filter((person) => person.name || person.code).length;
    if (target) target.textContent = String(count);
  }

  function useRegisteredDimensionTeam() {
    participants = readPeople();
    const registered = participants.filter((person) => person.name || person.code);
    $("#dimensioningCurrentTeam").value = String(registered.length);
    if (!$("#dimensioningSalary").value.trim()) {
      const salaries = registered.filter((person) => person.payBasis !== "Horista" && person.payBasis !== "Por hora")
        .map((person) => number(person.salary)).filter((salary) => salary != null && salary > 0);
      if (salaries.length) $("#dimensioningSalary").value = String(Math.round(salaries.reduce((sum, salary) => sum + salary, 0) / salaries.length * 100) / 100);
    }
    updateRegisteredDimensionTeamCount();
    renderDimensioningSummary();
    if (currentCompany()) currentCompany().workspace = captureWorkspace();
  }

  function dimensioningScenarioRows(model) {
    return model.scenarios.map((scenario) => ({
      "Cenário": scenario.label, "Jornada semanal (h)": scenario.hours,
      "Pessoas necessárias": scenario.required, "Equipe atual": model.currentTeam,
      "Vagas sugeridas": scenario.hires, "Cobertura semanal (h)": model.weeklyCoverage,
      "Cobertura com margem (h)": model.adjustedCoverage, "Margem de ausências (%)": model.absences,
      "Horas extras estimadas por mês": scenario.monthlyOvertimeHours,
      "Custo estimado das horas extras (R$)": scenario.overtimeCost,
      "Custo mensal para contratar (R$)": scenario.hiringCost,
      "Salário médio (R$)": model.salary, "Regime tributário": model.taxRegime,
      "Encargos patronais (%)": model.charges, "Provisões de férias e 13º (%)": model.provisions,
      "Adicional de hora extra (%)": model.overtimePremium, "DSR estimado (%)": model.dsrRate * 100
    }));
  }

  function exportDimensioningXlsx() {
    if (!window.XLSX) return setMessage("documentMessage", "A biblioteca de planilhas não foi carregada. Atualize a página e tente novamente.", "error");
    const model = dimensioningModel();
    const rows = dimensioningScenarioRows(model);
    const inputRows = [
      { "Premissa": "Dias de funcionamento por semana", "Valor": model.days },
      { "Premissa": "Horas de funcionamento por dia", "Valor": model.hoursPerDay },
      { "Premissa": "Postos simultâneos", "Valor": model.posts },
      { "Premissa": "Margem para ausências (%)", "Valor": model.absences },
      { "Premissa": "Equipe atual", "Valor": model.currentTeam },
      { "Premissa": "Duração do turno (h)", "Valor": model.shiftHours == null ? "" : model.shiftHours },
      { "Premissa": "Salário médio (R$)", "Valor": model.salary == null ? "" : model.salary },
      { "Premissa": "Regime tributário", "Valor": model.taxRegime },
      { "Premissa": "Encargos patronais (%)", "Valor": model.charges },
      { "Premissa": "Provisões de férias e 13º (%)", "Valor": model.provisions },
      { "Premissa": "Adicional de hora extra (%)", "Valor": model.overtimePremium },
      { "Premissa": "Competência usada no DSR", "Valor": MONTH_NAMES[model.period.month - 1] + "/" + model.period.year }
    ];
    try {
      const workbook = window.XLSX.utils.book_new();
      addWorkbookSheet(workbook, "Cenários", rows, Object.keys(rows[0]));
      addWorkbookSheet(workbook, "Premissas", inputRows, ["Premissa", "Valor"]);
      const slug = normalizedHeader(currentCompany()?.name || "empresa").replace(/\s+/g, "-").slice(0, 40) || "empresa";
      window.XLSX.writeFile(workbook, "gcont-dimensionamento-" + slug + ".xlsx", { compression: true });
      setMessage("documentMessage", "Dimensionamento exportado para Excel.", "success");
    } catch (error) {
      setMessage("documentMessage", "Não foi possível exportar o dimensionamento: " + (error.message || "erro inesperado"), "error");
    }
  }

  function exportDimensioningPdf() {
    const PdfConstructor = window.jspdf && window.jspdf.jsPDF;
    if (!PdfConstructor) return setMessage("documentMessage", "A biblioteca de PDF não foi carregada. Atualize a página e tente novamente.", "error");
    const model = dimensioningModel();
    const company = currentCompany();
    const rows = dimensioningScenarioRows(model);
    try {
      const doc = new PdfConstructor({ orientation: "landscape", unit: "mm", format: "a4" });
      doc.setFillColor(17, 17, 16);
      doc.rect(0, 0, 297, 25, "F");
      doc.setTextColor(250, 211, 43);
      doc.setFontSize(14);
      doc.text("GCONT · DIMENSIONAMENTO", 14, 11);
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(10);
      doc.text((company?.name || "Empresa") + " · " + model.days + " dias × " + formatNumber(model.hoursPerDay) + "h × " + model.posts + " postos", 14, 19);
      doc.autoTable({ startY: 32,
        head: [["Cenário", "Jornada", "Pessoas necessárias", "Equipe atual", "Contratações", "HE/mês", "Custo HE/mês", "Custo contratar/mês"]],
        body: rows.map((row) => [row["Cenário"], row["Jornada semanal (h)"] + "h", row["Pessoas necessárias"], row["Equipe atual"], row["Vagas sugeridas"],
          payrollHours(row["Horas extras estimadas por mês"]), payrollMoney(row["Custo estimado das horas extras (R$)"]), payrollMoney(row["Custo mensal para contratar (R$)"])]),
        theme: "grid", margin: { left: 12, right: 12 }, styles: { font: "helvetica", fontSize: 8, cellPadding: 3 },
        headStyles: { fillColor: [17, 17, 16], textColor: [250, 211, 43], fontStyle: "bold" }, alternateRowStyles: { fillColor: [248, 248, 244] }
      });
      doc.autoTable({ startY: doc.lastAutoTable.finalY + 8,
        head: [["Premissas da simulação", "Valor"]],
        body: [["Cobertura por semana", formatNumber(model.weeklyCoverage) + "h"], ["Cobertura com ausências", formatNumber(model.adjustedCoverage) + "h"],
          ["Margem de ausências", formatNumber(model.absences) + "%"], ["Salário médio", payrollMoney(model.salary)],
          ["Equipe atual", String(model.currentTeam)], ["Duração do turno", model.shiftHours == null ? "Não informada" : formatNumber(model.shiftHours) + "h"],
          ["Regime tributário", model.taxRegime], ["Encargos patronais", formatNumber(model.charges) + "%"],
          ["Provisões de 13º e férias", formatNumber(model.provisions) + "%"], ["Adicional de hora extra", formatNumber(model.overtimePremium) + "%"],
          ["DSR estimado · " + MONTH_NAMES[model.period.month - 1] + "/" + model.period.year, formatNumber(model.dsrRate * 100, 1) + "%"]],
        theme: "grid", margin: { left: 12, right: 12 }, styles: { font: "helvetica", fontSize: 8, cellPadding: 2.5 },
        headStyles: { fillColor: [17, 17, 16], textColor: [250, 211, 43], fontStyle: "bold" }
      });
      const slug = normalizedHeader(company?.name || "empresa").replace(/\s+/g, "-").slice(0, 40) || "empresa";
      doc.save("gcont-dimensionamento-" + slug + ".pdf");
      setMessage("documentMessage", "Dimensionamento exportado para PDF.", "success");
    } catch (error) {
      setMessage("documentMessage", "Não foi possível exportar o dimensionamento: " + (error.message || "erro inesperado"), "error");
    }
  }

  function renderChecklist() {
    const target = $("#checklistItems");
    if (!target) return;
    const company = currentCompany();
    const operatingDays = $$('[data-operating-day]:checked').length;
    const timeRangeReady = parseTime($("#openingTime").value) != null && parseTime($("#closingTime").value) != null;
    const targetText = $("#minimumCoverage").value.trim();
    const targetValue = number(targetText);
    const coverageReady = !targetText || (targetValue != null && targetValue >= 1 && targetValue <= 999 && Number.isInteger(targetValue));
    const employeesReady = participants.length > 0 && participants.every((person) => person.name && person.code);
    const currentReady = participants.length > 0 && participants.every((person) => person.currentDays.length && person.currentDays.every((day) => {
      const shift = (person.currentShifts || [])[day] || {};
      return Boolean(shift.start && shift.end);
    }));
    const proposalReady = Boolean($("#scaleTemplate").value && cycleCount()) && participants.length > 0 &&
      participants.every((person) => person.proposedWeeks.length === cycleCount() && person.proposedWeeks.every((week) => week.length));
    const diagnosisReady = resultExists && $("#resultMessage").hidden && $("#staleMessage").hidden && !$("#results").hidden;
    const checklist = [
      [Boolean(company && company.name), "Empresa ativa", company ? company.name : "Cadastre uma empresa antes dos dados da equipe"],
      [Boolean(company && company.changeDate), "Data da virada definida", company && company.changeDate ? company.changeDate.split("-").reverse().join("/") : "Obrigatória no cadastro"],
      [Boolean(company && (!company.cnpj || validCnpj(company.cnpj))), "CNPJ conferido", company && company.cnpj ? company.cnpj : "Campo opcional"],
      [employeesReady, "Empregados identificados", participants.length ? participants.length + " registro(s) na empresa ativa" : "Adicione pelo menos um empregado"],
      [currentReady, "Jornadas atuais preenchidas", currentReady ? "Dias e horários de cada dia informados" : "Complete entrada e saída por dia na aba Escala"],
      [Boolean(operatingDays && timeRangeReady && coverageReady), "Operação e meta configuradas", operatingDays && timeRangeReady && coverageReady ? (targetText ? "Dias, horários e meta geral informados" : "Dias e horários informados; meta geral opcional") : "Defina dias e horários e confira a meta geral"],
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
    if (!config.coverageEnabled) items.push({
      kind: "notice", title: "Cobertura sem meta informada",
      text: "A comparação de jornadas foi calculada. Informe a meta geral de cobertura para analisar horários e dimensionamento."
    });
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
    const currentCoverage = config.coverageEnabled ? buildCoverage("current", config.operatingDays, config.weeks,
      config.slots, config.currentSchedules, config.targets) : emptyCoverage();
    const proposedCoverage = config.coverageEnabled ? buildCoverage("proposed", config.operatingDays, config.weeks,
      config.slots, config.proposedSchedules, config.targets) : emptyCoverage();
    const demandHours = demandHoursFor(config);

    return '<div class="results-content"><div class="result-summary-grid">' +
      '<article class="metric-card"><span>Horas atuais somadas</span><strong>' +
      formatNumber(currentSum) + ' h/sem.</strong><small>Horas líquidas no ciclo</small></article>' +
      '<article class="metric-card"><span>Horas propostas somadas</span><strong>' +
      formatNumber(proposedSum) + ' h/sem.</strong><small>Média das semanas do ciclo</small></article>' +
      '<article class="metric-card"><span>Variação de horas</span><strong class="' +
      (delta > 0 ? "delta-up" : delta < 0 ? "delta-down" : "") + '">' +
      (delta > 0 ? "+" : "") + formatNumber(delta) + ' h</strong><small>Proposta menos atual</small></article>' +
      '<article class="metric-card"><span>Blocos abaixo da meta</span><strong>' +
      (config.coverageEnabled ? proposedCoverage.gaps : '—') + '</strong><small>' + (config.coverageEnabled ? 'Proposta · de ' + proposedCoverage.evaluated + " blocos" : 'Informe a meta geral de cobertura') + '</small></article></div>' +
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
      "<h3>" + (demandHours == null ? "Meta geral não informada" : formatNumber(demandHours) + " horas-pessoa/semana") + "</h3>" +
      "<p>" + (config.coverageEnabled ? "Horas de funcionamento multiplicadas pela meta geral de pessoas simultâneas, nos dias selecionados." : "Informe uma meta geral de pessoas simultâneas para calcular a demanda de cobertura.") + "</p>" +
      '<div class="formula-line">' + (config.coverageEnabled ? 'duração da operação × meta geral = ' + formatNumber(demandHours) + " horas-pessoa/semana" : 'Sem meta geral, a comparação de cobertura fica sem cálculo.') + '</div>' +
      "<small>Demanda matemática informativa; não converte automaticamente em quadro de pessoas.</small></article>" +
      '<article class="unavailable-card"><span class="unavailable-tag">Referência descritiva</span>' +
      "<h3>Quadro final e custos</h3><p>A equivalência horária ajuda a visualizar a demanda, mas não determina o quadro necessário nem estima custos. A cobertura depende dos turnos, descansos, intervalos e condições informadas.</p></article></div>" +
      '<div class="assumptions-box"><strong>Premissas usadas</strong><span>Dias: ' +
      config.operatingDays.map((day) => DAYS[day]).join(", ") + " · Operação: " +
      escapeHtml($("#openingTime").value) + "–" + escapeHtml($("#closingTime").value) +
      " · Meta geral: " + ( $("#minimumCoverage").value
        ? escapeHtml($("#minimumCoverage").value) + " pessoa(s) simultânea(s)"
        : "não informada") + " · Ciclo: " + config.weeks +
      (config.weeks === 1 ? " semana" : " semanas") + " · Modelo: " +
      escapeHtml($("#scaleTemplate").selectedOptions[0].textContent) + ".</span>" +
      "<span>Jornada atual usa as horas da semana informadas ou os turnos cadastrados por dia. A proposta usa a média das semanas configuradas no ciclo.</span>" +
      "<span>A análise operacional não valida conformidade legal nem inclui feriados por data, cálculos de DSR, adicionais, encargos, faltas ou ausências. Regimes especiais e instrumentos coletivos exigem revisão.</span></div></div>";
  }

  function employeeWeekMinutes(person) {
    const explicit = person.currentWeekMinutes || [];
    if (explicit.some((minutes) => minutes != null)) {
      return DAYS.map((_, day) => Math.max(0, Number(explicit[day]) || 0));
    }
    const scale = person.currentScale || "6x1";
    const days = person.currentDays && person.currentDays.length ? person.currentDays :
      scale === "12x36" ? [0, 2, 4, 6] :
        Array.from({ length: Number(person.workDaysPerWeek) || (scale === "5x2" ? 5 : 6) }, (_, day) => day);
    const fallback = Math.max(0, Number(person.hoursPerDay || 7) * 60 + Number(person.minutesPerDay || 20));
    return DAYS.map((_, day) => {
      if (!days.includes(day)) return 0;
      const schedule = effectiveSchedule(person, "current", day);
      const start = parseTime(schedule.start);
      const end = parseTime(schedule.end);
      const duration = start == null || end == null || start === end ? null : netMinutes(schedule);
      return duration != null && duration >= 0 ? duration : fallback;
    });
  }

  function employeeWeeklyHours(person, weekMinutes) {
    const worked = weekMinutes.filter((minutes) => minutes > 0);
    if (person.currentScale === "12x36") {
      const shiftMinutes = worked.length ? weekMinutes.reduce((sum, minutes) => sum + minutes, 0) / worked.length : 720;
      return shiftMinutes * 3.5 / 60;
    }
    return weekMinutes.reduce((sum, minutes) => sum + minutes, 0) / 60;
  }

  function employeeWeekLabel(weekMinutes) {
    const groups = [];
    let start = -1;
    let end = -1;
    let duration = 0;
    const flush = () => {
      if (start < 0) return;
      const dayRange = start === end ? DAYS[start] : DAYS[start] + " a " + DAYS[end];
      const hours = Math.floor(duration / 60);
      const minutes = Math.round(duration % 60);
      groups.push(dayRange + " " + hours + "h" + (minutes ? String(minutes).padStart(2, "0") : ""));
      start = -1;
      end = -1;
      duration = 0;
    };
    weekMinutes.forEach((minutes, day) => {
      if (minutes <= 0) { flush(); return; }
      if (start >= 0 && (minutes !== duration || day !== end + 1)) flush();
      if (start < 0) { start = day; duration = minutes; }
      end = day;
    });
    flush();
    return groups.join(", ");
  }

  function daysUntil(month, day, year) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(year, month - 1, day);
    return Math.ceil((target.getTime() - today.getTime()) / 86400000);
  }

  function phaseHeadline(days) {
    if (days > 1) return "Faltam " + days + " dias para 16/12/2026";
    if (days === 1) return "Falta 1 dia para 16/12/2026";
    if (days === 0) return "A primeira etapa começa hoje · 16/12/2026";
    const finalDays = daysUntil(12, 16, 2027);
    if (finalDays > 1) return "Etapa de 42h em vigor · faltam " + finalDays + " dias para 16/12/2027";
    if (finalDays === 1) return "Etapa de 42h em vigor · falta 1 dia para 16/12/2027";
    if (finalDays === 0) return "A etapa de 40h começa hoje · 16/12/2027";
    return "Jornada de até 40h em vigor desde 16/12/2027";
  }

  function phaseActionLabel(year) {
    const days = daysUntil(12, 16, year);
    if (days > 0) return "16/12/" + year + ":";
    if (days === 0) return "A partir de hoje:";
    return "Em vigor desde 16/12/" + year + ":";
  }

  function employeeDiagnosticRecord(person) {
    const tetoRgps2026 = 8475.55;
    const highIncomeLimit = tetoRgps2026 * 2.5;
    const weekMinutes = employeeWeekMinutes(person);
    const weeklyHours = employeeWeeklyHours(person, weekMinutes);
    const workDays = weekMinutes.filter((minutes) => minutes > 0).length;
    const restDays = Math.max(0, 7 - workDays);
    const declaredRemuneration = number(person.monthlyCompensation);
    const remuneration = declaredRemuneration != null && declaredRemuneration > 0
      ? declaredRemuneration
      : person.payBasis === "Horista" || person.payBasis === "Por hora"
        ? 0
        : (number(person.salary) || 0) + (number(person.averageOvertime) || 0);
    const hypersufficient = person.higherEducation === "Sim" && remuneration >= highIncomeLimit;
    const partTime = Number(person.contractualWeeklyHours || weeklyHours) > 0 && Number(person.contractualWeeklyHours || weeklyHours) <= 30;
    const specialHoursRegime = person.currentScale === "12x36" || person.rotatingShift === "Sim";
    const changesHours = weeklyHours > 40 && !hypersufficient && !specialHoursRegime;
    const changesRest = restDays < 2;
    const group = changesHours ? 3 : changesRest ? 2 : 1;
    const recommendations = [];
    if (weeklyHours > 42 && !hypersufficient && !specialHoursRegime) {
      recommendations.push(phaseActionLabel(2026) + " reduzir para 42h semanais" + (changesRest ? " e conceder 2 dias de repouso" : "") + ".");
    } else if (changesRest) {
      recommendations.push(phaseActionLabel(2026) + " conceder 2 dias de repouso semanal remunerado.");
    }
    if (weeklyHours > 40 && !hypersufficient && !specialHoursRegime) {
      recommendations.push(phaseActionLabel(2027) + " reduzir para 40h semanais.");
    }
    if (!recommendations.length) recommendations.push("Os dados informados não indicam mudança geral de jornada ou repousos.");
    const special = [];
    if (hypersufficient) special.push("Hipersuficiente");
    if (person.currentScale === "12x36") special.push("12x36");
    if (person.rotatingShift === "Sim") special.push("Turno de revezamento");
    if (person.publicContract === "Sim") special.push("Poder público");
    if (partTime) special.push("Tempo parcial");
    if (person.sundayRotation === "Sim") special.push("Revezamento quinzenal de domingo");
    const currentDaysLabel = workDays + (workDays === 1 ? " dia" : " dias");
    const currentAverage = workDays ? weekMinutes.reduce((sum, minutes) => sum + minutes, 0) / workDays : 0;
    const averageText = Math.floor(currentAverage / 60) + "h" + (Math.round(currentAverage % 60) ? String(Math.round(currentAverage % 60)).padStart(2, "0") : "");
    const weekLabel = employeeWeekLabel(weekMinutes);
    return { person, weekMinutes, weeklyHours, workDays, restDays, group, recommendations, special,
      currentDaysLabel, averageText, weekLabel, hypersufficient, partTime, specialHoursRegime };
  }

  function renderEmployeeDiagnostic() {
    const company = currentCompany();
    const records = participants.map(employeeDiagnosticRecord);
    const counts = [1, 2, 3].map((group) => records.filter((record) => record.group === group).length);
    const metrics = [
      [records.length, "Todos"], [counts[0], "Grupo 1 · Nada muda"], [counts[1], "Grupo 2 · Muda a escala"],
      [counts[2], "Grupo 3 · Horas e escala"],
      [records.filter((record) => record.hypersufficient).length, "Hipersuficiente"],
      [records.filter((record) => record.person.currentScale === "12x36").length, "12x36"],
      [records.filter((record) => record.person.rotatingShift === "Sim").length, "Turno de revezamento"],
      [records.filter((record) => record.person.publicContract === "Sim").length, "Poder público"],
      [records.filter((record) => record.partTime).length, "Tempo parcial"]
    ];
    const cards = metrics.map((metric, index) => '<article class="metric-card' + (index === 0 ? " metric-card-featured" : "") +
      '"><strong>' + metric[0] + '</strong><span>' + escapeHtml(metric[1]) + "</span></article>").join("");
    const groupNames = { 1: "Grupo 1 · Nada muda", 2: "Grupo 2 · Muda a escala", 3: "Grupo 3 · Horas e escala" };
    const employeeCards = records.map((record) => {
      const person = record.person;
      const weeklyLine = person.currentScale === "12x36"
        ? formatNumber(record.weeklyHours) + "h semanais em média · escala 12x36"
        : formatNumber(record.weeklyHours) + "h semanais · " + record.currentDaysLabel +
          " × " + record.averageText + " · " + escapeHtml(person.currentScale || "6x1") +
          (record.weekLabel ? " · Semana atual: " + escapeHtml(record.weekLabel) : "");
      const specialLabels = record.special.map((label) => '<span class="diagnostic-special-tag">' + escapeHtml(label) + "</span>").join("");
      return '<article class="employee-diagnostic-card"><header><span class="diagnostic-group-tag group-' + record.group + '">' +
        escapeHtml(groupNames[record.group]) + '</span><div><strong>' + escapeHtml(person.name || person.code || "Empregado") +
        '</strong><span> #' + escapeHtml(person.code || "—") + " · " + escapeHtml(person.role || person.team || "Cargo não informado") +
        '</span></div></header><p class="diagnostic-week-summary">' + weeklyLine + '</p>' +
        (specialLabels ? '<div class="diagnostic-special-tags">' + specialLabels + "</div>" : "") +
        '<ul>' + record.recommendations.map((recommendation) => "<li>" + escapeHtml(recommendation) + "</li>").join("") + "</ul>" +
        (person.currentScale === "12x36" || person.rotatingShift === "Sim" || person.publicContract === "Sim" || record.hypersufficient
          ? '<p class="diagnostic-special-note">Regime ou condição especial: confira a regra específica e o instrumento aplicável antes de alterar a jornada.</p>' : "") +
        "</article>";
    }).join("");
    const days = daysUntil(12, 16, 2026);
    const reviewInProgress = daysUntil(12, 14, 2026) <= 0 && daysUntil(12, 16, 2026) > 0;
    const reviewNote = reviewInProgress
      ? "As ADIs estão em julgamento virtual até 15/12/2026; confirme o resultado antes de aplicar. "
      : "";
    return '<div class="employee-diagnostic"><div class="employee-diagnostic-heading"><div><p class="eyebrow">DIAGNÓSTICO POR EMPREGADO</p><h3>Diagnóstico · ' +
      escapeHtml(company ? company.name : "Empresa") + '</h3><p>' + phaseHeadline(days) + '</p></div>' +
      '<div class="diagnostic-downloads"><button type="button" class="button button-outline-dark" data-action="export-xlsx">Baixar Excel</button>' +
      '<button type="button" class="button button-dark" data-action="export-pdf">Baixar PDF</button></div></div>' +
      '<div class="result-summary-grid employee-diagnostic-metrics">' + cards + '</div><div class="employee-diagnostic-list">' + employeeCards + '</div>' +
      '<div class="diagnostic-next-step"><strong>Diagnóstico preliminar gerado com os dados dos empregados.</strong>' +
      '<span>Preencha operação e proposta na aba Escala para calcular cobertura por horário e comparar uma nova escala.</span>' +
      '<button type="button" class="button button-yellow" data-open-tab="escala">Completar análise de cobertura</button></div>' +
      '<p class="diagnostic-legal-note">Leitura preliminar baseada na jornada informada. A regra geral prevê 42h semanais e 2 repousos desde 16/12/2026 e 40h desde 16/12/2027. A cautelar permite, sem ACT/CCT celebrado até 15/12/2026, distribuir 42h em 5 dias de até 8h24 até 15/12/2027. Regimes especiais e acordos devem ser conferidos. ' + reviewNote +
      '<a href="https://portal.stf.jus.br/processos/downloadPeca.asp?ext=.pdf&amp;id=15392894232#page=20" target="_blank" rel="noopener noreferrer">Decisão cautelar do STF · ADI 8063</a> · ' +
      '<a href="https://noticias.stf.jus.br/postsnoticias/entenda-stf-vai-decidir-regras-de-transicao-para-implementacao-da-jornada-5x2/" target="_blank" rel="noopener noreferrer">Julgamento das ADIs</a></p></div>';
  }

  function calculate() {
    if (!currentCompany()) {
      openCompanyForm();
      setMessage("companyMessage", "Cadastre uma empresa antes de gerar o diagnóstico.", "error");
      return;
    }
    participants = readPeople();
    const config = collectValidation();
    if (config.errors.length && participants.length) {
      $("#results").innerHTML = renderEmployeeDiagnostic();
      $("#results").hidden = false;
      $("#resultEmpty").hidden = true;
      $("#staleMessage").hidden = true;
      $("#resultMessage").hidden = true;
      resultExists = true;
      renderPayrollCalculations();
      renderDimensioningSummary();
      renderChecklist();
      say("Diagnóstico preliminar gerado com os dados dos empregados.");
      return;
    }
    if (config.errors.length) {
      const visibleErrors = config.errors.slice(0, 12);
      const hiddenErrors = config.errors.length - visibleErrors.length;
      $("#results").innerHTML = '<div class="validation-panel"><h3>Faltam dados para gerar o diagnóstico</h3>' +
        '<p>Revise os itens abaixo. A lista mostra até 12 pendências por vez.</p><ul>' +
        visibleErrors.map((message) => "<li>" + escapeHtml(message) + "</li>").join("") + "</ul>" +
        (hiddenErrors ? '<p class="validation-overflow">E mais ' + hiddenErrors + ' pendência(s). Abra as abas indicadas para revisar os dados.</p>' : "") +
        '<div class="validation-actions"><button type="button" class="button button-outline-dark" data-open-tab="empregados">Revisar empregados</button>' +
        '<button type="button" class="button button-yellow" data-open-tab="escala">Abrir operação e escala</button></div></div>';
      $("#results").hidden = false;
      $("#resultEmpty").hidden = true;
      $("#staleMessage").hidden = true;
      resultExists = true;
      $("#resultMessage").textContent = "Ainda faltam dados obrigatórios. Corrija os itens listados e calcule novamente.";
      $("#resultMessage").hidden = false;
      renderPayrollCalculations();
      renderDimensioningSummary();
      renderChecklist();
      say("Faltam dados para calcular a simulação.");
      return;
    }
    $("#results").innerHTML = renderEmployeeDiagnostic() + renderResults(config);
    renderPayrollCalculations();
    renderDimensioningSummary();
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
    editingPersonId = "";
    editingPersonOriginal = null;
    nextPerson = 1;
    resultExists = false;
    const workspace = $("#simulador");
    $$("input", workspace).forEach((input) => {
      if (input.type === "checkbox") input.checked = false;
      else input.value = "";
    });
    $$("select", workspace).forEach((select) => { select.selectedIndex = 0; });
    $("#results").innerHTML = "";
    $("#results").hidden = true;
    $("#resultEmpty").hidden = false;
    $("#staleMessage").hidden = true;
    $("#resultMessage").hidden = true;
    const currentDate = new Date();
    $("#calculationMonth").value = String(currentDate.getMonth() + 1);
    addCalculationYearOption(currentDate.getFullYear());
    $("#calculationYear").value = String(currentDate.getFullYear());
    $("#calculationLocalHolidays").value = "[]";
    $("#scaleMonth").value = String(currentDate.getMonth() + 1);
    addScaleYearOption(currentDate.getFullYear());
    $("#scaleYear").value = String(currentDate.getFullYear());
    const dimensioningDefaults = emptyWorkspace().fields;
    ["dimensioningDays", "dimensioningHours", "dimensioningPosts", "dimensioningAbsences", "dimensioningCurrentTeam",
      "dimensioningShiftHours", "dimensioningSalary", "dimensioningTaxRegime", "dimensioningCharges", "dimensioningProvisions"]
      .forEach((id) => { $("#" + id).value = dimensioningDefaults[id]; });
    renderDimensioningSummary();
    updateRegisteredDimensionTeamCount();
    setMessage("participantMessage", "", "");
    setMessage("modelMessage", "", "");
    renderParticipants();
    renderPayrollCalculations();
    const company = currentCompany();
    if (company) company.workspace = captureWorkspace();
    if (showStatus) say("Simulação limpa. Os campos estão vazios.");
  }

  function resetSession() {
    companies = [];
    activeCompanyId = "";
    editingCompanyId = "";
    pendingCompanyRemovalId = "";
    editingPersonId = "";
    editingPersonOriginal = null;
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
    const headers = ["Empresa", "CNPJ", "Atividade", "Data da virada", "Prevê 12x36", "Compensa repousos", "Divisor", "Compensa jornada até 10h", "Adicional extra (%)", "Matrícula", "Empregado", "Cargo ou equipe", "Forma de pagamento", "Salário mensal (R$)", "Jornada semanal contratual (h)", "Dias trabalhados por semana", "Horas por dia", "Minutos por dia", "Escala atual", "Turno ininterrupto de revezamento", "Intervalo (min)", "Revezamento quinzenal de domingo", "Diploma de nível superior", "Remuneração mensal total (R$)", "Média mensal de HE e variáveis (R$)", "Contrato com o poder público", "Semana atual (minutos JSON)", "Horários atuais por dia (JSON)", "Admissão", "Dias atuais", "Entrada atual", "Saída atual", "Intervalo atual (min)", "Início intervalo atual", "Dias propostos por semana", "Horários propostos por semana (JSON)", "Entrada proposta", "Saída proposta", "Intervalo proposto (min)", "Início intervalo proposto", "Ciclo (semanas)", "Modelo", "Abertura operação", "Fechamento operação", "Dias de operação", "Horas de operação por dia (JSON)", "Meta geral", "Jornada semanal referência", "Fase da escala", "Regra da sugestão"];
    const rows = [headers];
    const dayNames = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
    companies.forEach((company) => {
      const workspace = company.id === activeCompanyId ? captureWorkspace() : (company.workspace || emptyWorkspace());
      const fields = workspace.fields || {};
      const people = workspace.participants || [];
      const common = [company.name, company.cnpj, company.activity, company.changeDate, company.has12x36,
        company.restCompensation, company.divisor, company.extendedDays, company.overtimePremium];
      const operation = [fields.openingTime, fields.closingTime,
        (workspace.operatingDays || []).map((day) => dayNames[day]).join(", "), JSON.stringify(DAYS.map((_, day) => fields["operatingHours" + day] || "")),
        fields.minimumCoverage, fields.referenceHours, fields.scalePhase, fields.scalePolicy];
      const addPersonRow = (person) => rows.push(common.concat([
        person.code, person.name, person.role || person.team, person.payBasis, person.salary, person.contractualWeeklyHours,
        person.workDaysPerWeek, person.hoursPerDay, person.minutesPerDay, person.currentScale, person.rotatingShift, person.breakMinutes,
        person.sundayRotation, person.higherEducation, person.monthlyCompensation, person.averageOvertime, person.publicContract,
        JSON.stringify(person.currentWeekMinutes || []), JSON.stringify(person.currentShifts || []), person.admissionDate,
        (person.currentDays || []).map((day) => dayNames[day]).join(", "), person.currentStart, person.currentEnd,
        person.currentBreakMinutes, person.currentBreakStart,
        (person.proposedWeeks || []).map((week) => week.map((day) => dayNames[day]).join(",")).join(" | "),
        JSON.stringify(person.proposedWeekShifts || []),
        person.proposedStart, person.proposedEnd, person.proposedBreakMinutes, person.proposedBreakStart,
        fields.cycleWeeks, fields.scaleTemplate].concat(operation)));
      if (people.length) people.forEach(addPersonRow);
      else rows.push(common.concat(Array(headers.length - common.length - operation.length - 2).fill(""), [fields.cycleWeeks, fields.scaleTemplate], operation));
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

  function downloadEmployeeTemplate() {
    if (!window.XLSX) {
      setMessage("employeeImportMessage", "A biblioteca de planilhas não foi carregada. Atualize a página e tente novamente.", "error");
      return;
    }
    const headers = ["Nome", "Matrícula", "Cargo ou equipe", "Forma de pagamento", "Salário mensal (R$)",
      "Jornada semanal contratual (h)", "Dias trabalhados por semana", "Horas por dia", "Minutos por dia", "Escala atual", "Turno ininterrupto de revezamento",
      "Intervalo (min)", "Revezamento quinzenal de domingo", "Diploma de nível superior", "Remuneração mensal total (R$)",
      "Média mensal de HE e outras variáveis (R$)", "Contrato com o poder público"].concat(DAYS.flatMap((day) => [day + " (h)", day + " (min)"]));
    const sheet = window.XLSX.utils.aoa_to_sheet([headers, Array(headers.length).fill("")]);
    sheet["!cols"] = headers.map((header) => ({ wch: Math.max(14, Math.min(30, header.length + 4)) }));
    const workbook = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(workbook, sheet, "Empregados");
    window.XLSX.writeFile(workbook, "gcont-modelo-empregados.xlsx", { compression: true });
    setMessage("employeeImportMessage", "Modelo gerado. Preencha o nome; os demais dados podem ser completados depois na ficha do empregado.", "success");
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
      const operationHeaders = ["Empresa", "CNPJ", "Dias de funcionamento", "Horas de funcionamento por dia (JSON)", "Abertura", "Fechamento", "Meta padrão", "Jornada semanal referência", "Ciclo da escala (semanas)", "Fase da escala", "Regra da sugestão", "Modelo de escala", "Entrada padrão", "Saída padrão", "Intervalo padrão (min)", "Início padrão do intervalo", "Defasagem inicial (dias)", "Deslocamento semanal (dias)", "Mês dos cálculos", "Ano dos cálculos", "Feriados locais (JSON)", "Mês da visão mensal", "Ano da visão mensal", "Dias para dimensionamento", "Horas de funcionamento por dia para dimensionamento", "Postos simultâneos", "Ausências (%)", "Equipe atual para dimensionamento", "Duração do turno (h)", "Salário médio dimensionamento (R$)", "Regime tributário dimensionamento", "Encargos patronais dimensionamento (%)", "Provisões dimensionamento (%)"];
      const employeeHeaders = ["Empresa", "CNPJ", "Matrícula", "Nome", "Cargo ou equipe", "Forma de pagamento", "Salário mensal (R$)", "Jornada semanal contratual (h)", "Dias trabalhados por semana", "Horas por dia", "Minutos por dia", "Escala atual", "Turno ininterrupto de revezamento", "Intervalo (min)", "Revezamento quinzenal de domingo", "Diploma de nível superior", "Remuneração mensal total (R$)", "Média mensal de HE e outras variáveis (R$)", "Contrato com o poder público", "Semana atual (minutos JSON)", "Horários atuais por dia (JSON)", "Semanas propostas (JSON)", "Horários propostos por semana (JSON)", "Data de admissão", "Código", "Equipe / turno", "Salário base", "Dias atuais", "Entrada atual", "Saída atual", "Intervalo atual (min)", "Início intervalo atual", "Entrada proposta", "Saída proposta", "Intervalo proposto (min)", "Início intervalo proposto"];
      const companyRows = [];
      const operationRows = [];
      const employeeRows = [];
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
          "Horas de funcionamento por dia (JSON)": JSON.stringify(DAYS.map((_, day) => fields["operatingHours" + day] || "")),
          "Abertura": fields.openingTime || "", "Fechamento": fields.closingTime || "", "Meta padrão": fields.minimumCoverage || "",
          "Jornada semanal referência": fields.referenceHours || "", "Ciclo da escala (semanas)": fields.cycleWeeks || "",
          "Fase da escala": fields.scalePhase || "42", "Regra da sugestão": fields.scalePolicy || "hours",
          "Modelo de escala": fields.scaleTemplate || "", "Entrada padrão": fields.proposalStart || "", "Saída padrão": fields.proposalEnd || "",
          "Intervalo padrão (min)": fields.proposalBreakMinutes || "", "Início padrão do intervalo": fields.proposalBreakStart || "",
          "Defasagem inicial (dias)": fields.participantOffset || "", "Deslocamento semanal (dias)": fields.weeklyRotation || "",
          "Mês dos cálculos": fields.calculationMonth || "", "Ano dos cálculos": fields.calculationYear || "",
          "Feriados locais (JSON)": fields.calculationLocalHolidays || "[]",
          "Mês da visão mensal": fields.scaleMonth || "", "Ano da visão mensal": fields.scaleYear || "",
          "Dias para dimensionamento": fields.dimensioningDays || "", "Horas de funcionamento por dia para dimensionamento": fields.dimensioningHours || "",
          "Postos simultâneos": fields.dimensioningPosts || "", "Ausências (%)": fields.dimensioningAbsences || "",
          "Equipe atual para dimensionamento": fields.dimensioningCurrentTeam || "", "Duração do turno (h)": fields.dimensioningShiftHours || "",
          "Salário médio dimensionamento (R$)": fields.dimensioningSalary || "", "Regime tributário dimensionamento": fields.dimensioningTaxRegime || "Simples",
          "Encargos patronais dimensionamento (%)": fields.dimensioningCharges || "", "Provisões dimensionamento (%)": fields.dimensioningProvisions || ""
        });
        (workspace.participants || []).forEach((person) => employeeRows.push({
          "Proposta inicializada": person.proposalInitialized ? "Sim" : "Não",
          "Modo da proposta": person.proposalMode || "current",
          "Empresa": company.name, "CNPJ": cnpj, "Matrícula": person.code || "", "Nome": person.name || "",
          "Cargo ou equipe": person.role || person.team || "", "Forma de pagamento": person.payBasis || "Mensalista",
          "Salário mensal (R$)": person.salary || "", "Jornada semanal contratual (h)": person.contractualWeeklyHours || "44",
          "Dias trabalhados por semana": person.workDaysPerWeek || "6", "Horas por dia": person.hoursPerDay || "7", "Minutos por dia": person.minutesPerDay || "20",
          "Escala atual": person.currentScale || "6x1", "Turno ininterrupto de revezamento": person.rotatingShift || "Não", "Intervalo (min)": person.breakMinutes || "",
          "Revezamento quinzenal de domingo": person.sundayRotation || "Não", "Diploma de nível superior": person.higherEducation || "Não",
          "Remuneração mensal total (R$)": person.monthlyCompensation || "", "Média mensal de HE e outras variáveis (R$)": person.averageOvertime || "",
          "Contrato com o poder público": person.publicContract || "Não", "Semana atual (minutos JSON)": JSON.stringify(person.currentWeekMinutes || []),
          "Horários atuais por dia (JSON)": JSON.stringify(person.currentShifts || []), "Semanas propostas (JSON)": JSON.stringify(person.proposedWeeks || []),
          "Horários propostos por semana (JSON)": JSON.stringify(person.proposedWeekShifts || []),
          "Data de admissão": person.admissionDate || "", "Código": person.code || "", "Equipe / turno": person.team || "",
          "Salário base": person.salary || "", "Dias atuais": JSON.stringify(person.currentDays || []), "Entrada atual": person.currentStart || "",
          "Saída atual": person.currentEnd || "", "Intervalo atual (min)": person.currentBreakMinutes || "", "Início intervalo atual": person.currentBreakStart || "",
          "Entrada proposta": person.proposedStart || "", "Saída proposta": person.proposedEnd || "",
          "Intervalo proposto (min)": person.proposedBreakMinutes || "", "Início intervalo proposto": person.proposedBreakStart || ""
        }));
      });
      const book = window.XLSX.utils.book_new();
      addWorkbookSheet(book, "Empresas", companyRows, companyHeaders);
      addWorkbookSheet(book, "Operação", operationRows, operationHeaders);
      employeeHeaders.push("Proposta inicializada");
      employeeHeaders.push("Modo da proposta");
      addWorkbookSheet(book, "Empregados", employeeRows, employeeHeaders);
      window.XLSX.writeFile(book, "gcont-empresas-empregados-escalas.xlsx", { compression: true });
      setMessage("documentMessage", "Arquivo Excel gerado com empresas, operação e empregados.", "success");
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
    if (text.includes(",") && text.includes(".")) {
      text = text.lastIndexOf(",") > text.lastIndexOf(".")
        ? text.replace(/\./g, "").replace(",", ".")
        : text.replace(/,/g, "");
    } else if (/^-?\d{1,3}(?:,\d{3})+$/.test(text)) text = text.replace(/,/g, "");
    else if (text.includes(",")) text = text.replace(",", ".");
    else if (/^-?\d{1,3}(?:\.\d{3})+$/.test(text)) text = text.replace(/\./g, "");
    const numeric = Number(text);
    return Number.isFinite(numeric) ? String(numeric) : "";
  }

  function workbookMinutes(value) {
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    const text = workbookText(value);
    const clock = /^(\d{1,3}):(\d{1,2})$/.exec(text);
    if (clock) return String(Number(clock[1]) * 60 + Number(clock[2]));
    const duration = /^(\d{1,3})\s*h(?:\s*(\d{1,2})\s*m?)?$/i.exec(text);
    if (duration) return String(Number(duration[1]) * 60 + Number(duration[2] || 0));
    return workbookNumber(value);
  }

  function workbookHours(value) {
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    const text = workbookText(value);
    const duration = /^(\d{1,3})\s*h\s*(\d{2})$/i.exec(text);
    if (duration) return String(Number(duration[1]) + Number(duration[2]) / 60);
    return /h/i.test(text) ? "" : workbookNumber(value);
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
    const dayTokens = Array.from(text.matchAll(/segunda|seg|terça|terca|ter|quarta|qua|quinta|qui|sexta|sex|sábado|sabado|sáb|sab|domingo|dom/gi));
    if (dayTokens.length === 2 && /\b(?:a|até|ate)\b|[-–]/i.test(text)) {
      const indexes = dayTokens.map((match) => DAYS.findIndex((day, index) =>
        normalizedHeader(day).slice(0, 3) === normalizedHeader(match[0]).slice(0, 3) ||
        normalizedHeader(DAY_FULL[index]).slice(0, 3) === normalizedHeader(match[0]).slice(0, 3)));
      if (indexes.every((day) => day >= 0)) {
        const start = Math.min(indexes[0], indexes[1]);
        const end = Math.max(indexes[0], indexes[1]);
        return Array.from({ length: end - start + 1 }, (_, offset) => start + offset);
      }
    }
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

  function workbookArray(value) {
    if (Array.isArray(value)) return value;
    const text = workbookText(value);
    if (!text) return [];
    try {
      const parsed = JSON.parse(text);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) { return []; }
  }

  function workbookSummaryWeek(value) {
    const text = workbookText(value);
    const marker = /semana atual\s*[:\-]\s*/i.exec(text);
    if (!marker) return null;
    const summary = text.slice(marker.index + marker[0].length);
    const minutesByDay = DAYS.map(() => null);
    summary.split(/[,;|]+/).forEach((part) => {
      const duration = /(\d{1,2})\s*h(?:\s*(\d{1,2}))?/i.exec(part);
      if (!duration) return;
      const days = workbookDays(part.slice(0, duration.index));
      const minutes = Number(duration[1]) * 60 + Number(duration[2] || 0);
      days.forEach((day) => { minutesByDay[day] = minutes; });
    });
    return minutesByDay.some((minutes) => minutes != null) ? minutesByDay : null;
  }

  function workbookEmployee(row, id, weeks) {
    const currentScaleText = workbookText(workbookValue(row, ["Escala atual", "Escala"]));
    const currentScale = ["5x2", "6x1", "12x36", "Personalizada"].includes(currentScaleText) ? currentScaleText : "6x1";
    const jornadaText = workbookText(workbookValue(row, ["Jornada"]));
    const jornadaDaysMatch = /(\d{1,2})\s*d\b/i.exec(jornadaText);
    const jornadaDailyMatch = /[×x]\s*(\d{1,2})\s*h(?:\s*(\d{1,2}))?/i.exec(jornadaText);
    const jornadaTotalMatch = /^(\d{1,3})\s*h\s*(\d{2})$/i.exec(jornadaText);
    const rawMinutes = workbookArray(workbookValue(row, ["Semana atual (minutos JSON)"]));
    const rawProposalShifts = workbookArray(workbookValue(row, ["Horários propostos por semana (JSON)"]));
    let currentWeekMinutes = DAYS.map((_, day) => {
      if (rawMinutes[day] != null && rawMinutes[day] !== "") {
        const value = Number(rawMinutes[day]);
        return Number.isFinite(value) && value >= 0 ? value : null;
      }
      const hours = workbookNumber(workbookValue(row, [DAYS[day] + " (h)", DAYS[day] + " h", DAYS[day] + " horas"]));
      const minutes = workbookNumber(workbookValue(row, [DAYS[day] + " (min)", DAYS[day] + " min", DAYS[day] + " minutos"]));
      if (hours === "" && minutes === "") return null;
      return Math.max(0, Number(hours || 0) * 60 + Number(minutes || 0));
    });
    if (!currentWeekMinutes.some((minutes) => minutes != null)) {
      currentWeekMinutes = workbookSummaryWeek(jornadaText) || currentWeekMinutes;
    }
    const oldDays = workbookDays(workbookValue(row, ["Dias atuais", "Dias da escala atual", "Dias de trabalho atuais", "Dias da semana", "Dias de trabalho"]));
    const rawShifts = workbookArray(workbookValue(row, ["Horários atuais por dia (JSON)"]));
    let currentShifts = DAYS.map((_, day) => {
      const shift = rawShifts[day] && typeof rawShifts[day] === "object" ? rawShifts[day] : null;
      return shift ? {
        start: workbookTime(shift.start), end: workbookTime(shift.end),
        breakMinutes: workbookMinutes(shift.breakMinutes), breakStart: workbookTime(shift.breakStart)
      } : { start: "", end: "", breakMinutes: "", breakStart: "" };
    });
    const legacyStart = workbookTime(workbookValue(row, ["Entrada atual", "Entrada", "Horário de entrada", "Hora de entrada"]));
    const legacyEnd = workbookTime(workbookValue(row, ["Saída atual", "Saída", "Horário de saída", "Hora de saída"]));
    const intervalValue = workbookValue(row, ["Intervalo"]);
    const intervalText = workbookText(intervalValue);
    const intervalClock = /^(\d{1,2}):(\d{2})$/.exec(intervalText);
    const intervalIsStart = intervalClock && Number(intervalClock[1]) >= 5;
    const explicitBreak = workbookValue(row, ["Intervalo atual (min)", "Intervalo atual (minutos)", "Intervalo (min)", "Duração do intervalo", "Intervalo em minutos"]);
    const legacyBreak = workbookMinutes(explicitBreak !== "" ? explicitBreak : intervalIsStart ? "" : intervalValue);
    const legacyBreakStart = workbookTime(workbookValue(row, ["Início intervalo atual", "Início do intervalo atual", "Início do intervalo"])) ||
      (intervalIsStart ? workbookTime(intervalValue) : "");
    let currentDays = oldDays;
    if (!currentDays.length && currentWeekMinutes.some((minutes) => minutes != null)) {
      currentDays = currentWeekMinutes.map((minutes, day) => minutes > 0 ? day : -1).filter((day) => day >= 0);
    }
    if (!currentDays.length) currentDays = currentShifts.map((shift, day) => shift.start && shift.end ? day : -1).filter((day) => day >= 0);
    const explicitWeek = currentWeekMinutes.some((minutes) => minutes != null);
    const explicitDays = currentWeekMinutes.filter((minutes) => Number(minutes) > 0).length;
    const weekCount = Number(workbookNumber(workbookValue(row, ["Dias trabalhados por semana"]))) ||
      (jornadaDaysMatch ? Number(jornadaDaysMatch[1]) : 0) ||
      (explicitWeek ? explicitDays : currentScale === "5x2" ? 5 : currentScale === "12x36" ? 4 : 6);
    if (!currentDays.length) currentDays = currentScale === "12x36" ? [0, 2, 4, 6]
      : Array.from({ length: currentScale === "5x2" ? 5 : weekCount }, (_, day) => day);
    if (!rawShifts.length && legacyStart && legacyEnd) {
      currentDays.forEach((day) => { currentShifts[day] = { start: legacyStart, end: legacyEnd, breakMinutes: legacyBreak, breakStart: legacyBreakStart }; });
    }
    const paymentText = workbookText(workbookValue(row, ["Forma de pagamento", "Forma pagamento", "Pagamento"]));
    const payBasis = normalizedHeader(paymentText);
    const hoursPerDay = workbookHours(workbookValue(row, ["Horas por dia"])) ||
      (jornadaDailyMatch ? jornadaDailyMatch[1] : jornadaTotalMatch && weekCount
        ? String(Math.floor((Number(jornadaTotalMatch[1]) * 60 + Number(jornadaTotalMatch[2])) / weekCount / 60)) : "");
    const minutesPerDay = workbookNumber(workbookValue(row, ["Minutos por dia"]));
    const inferredMinutes = jornadaDailyMatch ? jornadaDailyMatch[2] || "0" : jornadaTotalMatch && weekCount
      ? String(Math.round((Number(jornadaTotalMatch[1]) * 60 + Number(jornadaTotalMatch[2])) / weekCount) % 60) : "";
    const salaryValue = workbookValue(row, ["Salário mensal (R$)", "Salário base", "Salário", "Salario base", "Salario", "Valor hora"]);
    return {
      id, code: workbookText(workbookValue(row, ["Matrícula", "Matr.", "Código", "Codigo temporário", "Matricula"])),
      name: workbookText(workbookValue(row, ["Nome", "Nome completo", "Empregado"])),
      admissionDate: workbookDate(workbookValue(row, ["Data de admissão", "Admissão", "Data de admissao"])),
      role: workbookText(workbookValue(row, ["Cargo ou equipe", "Cargo", "Função", "Funcao"])),
      team: workbookText(workbookValue(row, ["Equipe / turno", "Equipe", "Turno", "Equipe/turno"])),
      salary: workbookNumber(salaryValue === "" ? paymentText : salaryValue),
      payBasis: payBasis.includes("horista") || payBasis.includes("por hora") ? "Horista" : "Mensalista",
      contractualWeeklyHours: workbookHours(workbookValue(row, ["Jornada semanal contratual (h)", "Jornada semanal", "Jornada"])) || "44",
      workDaysPerWeek: String(weekCount), hoursPerDay: hoursPerDay !== "" ? hoursPerDay : (currentScale === "12x36" ? "12" : "7"),
      minutesPerDay: minutesPerDay !== "" ? minutesPerDay : inferredMinutes !== "" ? inferredMinutes : "20", currentScale,
      breakMinutes: legacyBreak || "",
      sundayRotation: normalizedHeader(workbookValue(row, ["Revezamento quinzenal de domingo"])) === "sim" ? "Sim" : "Não",
      higherEducation: normalizedHeader(workbookValue(row, ["Diploma de nível superior"])) === "sim" ? "Sim" : "Não",
      monthlyCompensation: workbookNumber(workbookValue(row, ["Remuneração mensal total (R$)"])),
      averageOvertime: workbookNumber(workbookValue(row, ["Média mensal de HE e outras variáveis (R$)"])),
      publicContract: normalizedHeader(workbookValue(row, ["Contrato com o poder público"])) === "sim" ? "Sim" : "Não",
      rotatingShift: normalizedHeader(workbookValue(row, ["Turno ininterrupto de revezamento", "Turno de revezamento", "Revezamento de turnos"])) === "sim" ? "Sim" : "Não",
      currentDays, currentWeekMinutes, currentShifts,
      currentStart: legacyStart, currentEnd: legacyEnd, currentBreakMinutes: legacyBreak || "0", currentBreakStart: legacyBreakStart,
      proposedWeeks: workbookWeeks(workbookValue(row, ["Semanas propostas (JSON)", "Dias propostos por semana", "Dias propostos"]), weeks),
      proposalInitialized: normalizedHeader(workbookValue(row, ["Proposta inicializada"])) === "sim",
      proposalMode: ["current", "suggested", "custom"].includes(normalizedHeader(workbookValue(row, ["Modo da proposta"])))
        ? normalizedHeader(workbookValue(row, ["Modo da proposta"])) : "",
      proposedWeekShifts: Array.from({ length: weeks }, (_, week) => DAYS.map((_, day) => {
        const shift = rawProposalShifts[week] && rawProposalShifts[week][day] && typeof rawProposalShifts[week][day] === "object"
          ? rawProposalShifts[week][day] : {};
        return { hours: shift.hours == null ? "" : String(shift.hours), start: workbookTime(shift.start), end: workbookTime(shift.end),
          breakMinutes: shift.breakMinutes == null ? "90" : String(workbookMinutes(shift.breakMinutes)), breakStart: workbookTime(shift.breakStart) };
      })),
      proposedStart: workbookTime(workbookValue(row, ["Entrada proposta"])), proposedEnd: workbookTime(workbookValue(row, ["Saída proposta"])),
      proposedBreakMinutes: workbookNumber(workbookValue(row, ["Intervalo proposto (min)", "Intervalo proposto (minutos)"])),
      proposedBreakStart: workbookTime(workbookValue(row, ["Início intervalo proposto", "Início do intervalo proposto"]))
    };
  }

  function parsePdfDays(text) {
    const pattern = /seg(?:unda)?(?:-feira)?|ter(?:ça|ca)?(?:-feira)?|qua(?:rta)?(?:-feira)?|qui(?:nta)?(?:-feira)?|sex(?:ta)?(?:-feira)?|s[áa]b(?:ado)?|dom(?:ingo)?/gi;
    const matches = Array.from(String(text || "").matchAll(pattern));
    const indexes = matches.map((match) => {
      const token = normalizedHeader(match[0]).slice(0, 3);
      return DAYS.findIndex((day) => normalizedHeader(day).slice(0, 3) === token);
    }).filter((day) => day >= 0);
    if (indexes.length === 2 && /\b(?:a|ate)\b|[-–]/i.test(text)) {
      const start = Math.min(indexes[0], indexes[1]);
      const end = Math.max(indexes[0], indexes[1]);
      return Array.from({ length: end - start + 1 }, (_, offset) => start + offset);
    }
    return Array.from(new Set(indexes));
  }

  function parseSchedulePdfLine(line) {
    const dateMatch = /\b\d{1,2}[/.\-]\d{1,2}[/.\-]\d{4}\b/.exec(line);
    const times = Array.from(line.matchAll(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g));
    if (!dateMatch || times.length < 2) return null;
    const prefix = line.slice(0, dateMatch.index).trim();
    const firstSpace = prefix.search(/\s/);
    if (firstSpace < 1) return null;
    const code = prefix.slice(0, firstSpace).trim();
    const name = prefix.slice(firstSpace).trim();
    const firstTime = times[0];
    const middle = line.slice(dateMatch.index + dateMatch[0].length, firstTime.index).trim();
    const dayMatch = /seg(?:unda)?(?:-feira)?|ter(?:ça|ca)?(?:-feira)?|qua(?:rta)?(?:-feira)?|qui(?:nta)?(?:-feira)?|sex(?:ta)?(?:-feira)?|s[áa]b(?:ado)?|dom(?:ingo)?/i.exec(middle);
    const days = parsePdfDays(dayMatch ? middle.slice(dayMatch.index) : "");
    if (!days.length) return null;
    const role = dayMatch ? middle.slice(0, dayMatch.index).replace(/[|:;,\-]+\s*$/, "").trim() : "";
    let start = times[0][0];
    let end = times[times.length - 1][0];
    let breakStart = "";
    let breakMinutes = "";
    if (times.length >= 4) {
      start = times[0][0];
      breakStart = times[1][0];
      const breakEnd = times[2][0];
      let breakSpan = shiftMinutes(breakStart, breakEnd);
      breakMinutes = breakSpan == null ? "" : String(breakSpan);
      end = times[3][0];
    } else if (times.length === 3) {
      breakStart = times[1][0];
    }
    return {
      code, name, admissionDate: workbookDate(dateMatch[0]), role, days,
      start: workbookTime(start), end: workbookTime(end), breakStart, breakMinutes,
      payBasis: "Mensalista", salary: ""
    };
  }

  function pdfTextLines(items) {
    const groups = [];
    items.forEach((item) => {
      if (!item || typeof item.str !== "string" || !item.str.trim()) return;
      const transform = item.transform || [];
      const x = Number(transform[4]) || 0;
      const y = Number(transform[5]) || 0;
      let group = groups.find((candidate) => Math.abs(candidate.y - y) <= 2.5);
      if (!group) { group = { y, items: [] }; groups.push(group); }
      group.items.push({ x, text: item.str.trim() });
    });
    return groups.sort((a, b) => b.y - a.y).map((group) => group.items.sort((a, b) => a.x - b.x)
      .map((item) => item.text).join(" ").replace(/\s+/g, " ").trim()).filter(Boolean);
  }

  async function importSchedulePdf(file) {
    setImportMessage("", "");
    if (!currentCompany()) {
      setImportMessage("Cadastre e selecione uma empresa antes de importar um quadro de horário.", "error");
      return;
    }
    if (!file || file.size > 25 * 1024 * 1024) {
      setImportMessage("Selecione um PDF de até 25 MB.", "error");
      return;
    }
    try {
      if (!pdfJsPromise) {
        pdfJsPromise = import("./assets/vendor/pdfjs/package/build/pdf.min.mjs").then((pdfjs) => {
          pdfjs.GlobalWorkerOptions.workerSrc = new URL("./assets/vendor/pdfjs/package/build/pdf.worker.min.mjs", document.baseURI).href;
          return pdfjs;
        });
      }
      const pdfjs = await pdfJsPromise;
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
      if (pdf.numPages > 100) throw new Error("O PDF tem mais de 100 páginas. Divida o arquivo e tente novamente.");
      const lines = [];
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent({ disableCombineTextItems: true });
        lines.push(...pdfTextLines(content.items));
      }
      const seen = new Set();
      pdfImportRows = lines.map(parseSchedulePdfLine).filter(Boolean).filter((row) => {
        const key = normalizedHeader(row.code) + "|" + normalizedHeader(row.name);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      $("#pdfPreviewSummary").textContent = pdfImportRows.length
        ? file.name + " · " + pdfImportRows.length + " empregado(s) reconhecido(s). Confira os dados antes de adicionar."
        : file.name + " · Nenhum empregado foi reconhecido com segurança. Tente outra versão do relatório ou cadastre manualmente.";
      $("#pdfPreviewRows").innerHTML = pdfImportRows.length
        ? '<table class="team-table"><thead><tr><th>Matrícula</th><th>Nome</th><th>Data admissão</th><th>Cargo</th><th>Dias</th><th>Entrada</th><th>Intervalo</th><th>Saída</th><th>Forma de pagamento</th><th>Salário mensal (R$)</th></tr></thead><tbody>' +
          pdfImportRows.map((row, index) => '<tr><td>' + escapeHtml(row.code) + '</td><td>' + escapeHtml(row.name) + '</td><td>' + escapeHtml(row.admissionDate ? row.admissionDate.split("-").reverse().join("/") : "—") +
            '</td><td>' + escapeHtml(row.role || "—") + '</td><td>' + escapeHtml(row.days.map((day) => DAYS[day]).join(", ")) + '</td><td>' + escapeHtml(row.start) +
            '</td><td>' + escapeHtml(row.breakMinutes ? row.breakMinutes + " min" : row.breakStart || "—") + '</td><td>' + escapeHtml(row.end) +
            '</td><td><select aria-label="Forma de pagamento de ' + escapeHtml(row.name || row.code || "empregado") + '" data-pdf-payment="' + index + '"><option value="Mensalista"' + (row.payBasis !== "Horista" ? " selected" : "") + '>Mensalista</option><option value="Horista"' + (row.payBasis === "Horista" ? " selected" : "") + '>Horista</option></select></td>' +
            '<td><input type="number" min="0" max="999999999" step="0.01" inputmode="decimal" placeholder="Informe" aria-label="Salário mensal de ' + escapeHtml(row.name || row.code || "empregado") + '" value="' + escapeHtml(row.salary || "") + '" data-pdf-salary="' + index + '"></td></tr>').join("") + '</tbody></table>'
        : '<p class="calendar-empty">O relatório não apresentou linhas que pudessem ser associadas com segurança às colunas esperadas.</p>';
      $("[data-action=apply-pdf-import]").disabled = pdfImportRows.length === 0;
      $("#pdfPreview").hidden = false;
      showTab("empregados");
      setImportMessage(pdfImportRows.length ? "Prévia pronta. Confirme os registros antes de adicionar à empresa." : "Não encontrei linhas reconhecíveis neste PDF.", pdfImportRows.length ? "success" : "error");
    } catch (error) {
      pdfImportRows = [];
      $("#pdfPreview").hidden = true;
      setImportMessage("Não foi possível ler o PDF: " + (error.message || "arquivo inválido ou sem texto selecionável."), "error");
    }
  }

  function exportPdfPreview() {
    const company = currentCompany();
    if (!company || !pdfImportRows.length) return;
    if (!window.XLSX) {
      setImportMessage("A biblioteca de planilhas não foi carregada. Atualize a página e tente novamente.", "error");
      return;
    }
    try {
      const headers = ["Empresa", "CNPJ", "Matrícula", "Nome", "Data de admissão", "Cargo ou equipe", "Forma de pagamento", "Salário mensal (R$)", "Jornada semanal contratual (h)", "Dias trabalhados por semana", "Horas por dia", "Minutos por dia", "Escala atual", "Intervalo (min)", "Dias atuais", "Entrada atual", "Saída atual", "Intervalo atual (min)", "Início intervalo atual"];
      const rows = pdfImportRows.map((row) => {
        const span = shiftMinutes(row.start, row.end);
        const breakMinutes = Number(workbookNumber(row.breakMinutes)) || 0;
        const dailyMinutes = span == null ? "" : Math.max(0, span - breakMinutes);
        return {
          "Empresa": company.name, "CNPJ": company.cnpj || "", "Matrícula": row.code || "", "Nome": row.name || "",
          "Data de admissão": row.admissionDate || "", "Cargo ou equipe": row.role || "", "Forma de pagamento": row.payBasis || "Mensalista",
          "Salário mensal (R$)": row.salary || "", "Jornada semanal contratual (h)": "44", "Dias trabalhados por semana": String(row.days.length),
          "Horas por dia": dailyMinutes === "" ? "" : String(Math.floor(dailyMinutes / 60)), "Minutos por dia": dailyMinutes === "" ? "" : String(dailyMinutes % 60),
          "Escala atual": row.days.length === 5 ? "5x2" : row.days.length === 6 ? "6x1" : "Personalizada", "Intervalo (min)": row.breakMinutes || "",
          "Dias atuais": row.days.map((day) => DAYS[day]).join(", "), "Entrada atual": row.start || "", "Saída atual": row.end || "",
          "Intervalo atual (min)": row.breakMinutes || "", "Início intervalo atual": row.breakStart || ""
        };
      });
      const workbook = window.XLSX.utils.book_new();
      addWorkbookSheet(workbook, "Empregados", rows, headers);
      window.XLSX.writeFile(workbook, "gcont-quadro-horario-preenchido.xlsx", { compression: true });
      setImportMessage("Planilha preenchida gerada. Importe-a depois na empresa ativa para continuar.", "success");
    } catch (error) {
      setImportMessage("Não foi possível gerar a planilha: " + (error.message || "erro inesperado"), "error");
    }
  }

  function applyPdfImport() {
    const company = currentCompany();
    if (!company || !pdfImportRows.length) return;
    participants = readPeople();
    const weeks = cycleCount() || 6;
    const existingCodes = new Set(participants.map((person) => normalizedHeader(person.code)));
    let added = 0;
    pdfImportRows.forEach((row) => {
      if (!row.code && !row.name) return;
      let code = row.code;
      if (!code || existingCodes.has(normalizedHeader(code))) {
        const base = code || "P" + String(nextPerson).padStart(2, "0");
        code = base + "-" + String(nextPerson).padStart(2, "0");
      }
      existingCodes.add(normalizedHeader(code));
      const currentShifts = DAYS.map((_, day) => row.days.includes(day)
        ? { start: row.start, end: row.end, breakMinutes: row.breakMinutes || "", breakStart: row.breakStart || "" }
        : { start: "", end: "", breakMinutes: "", breakStart: "" });
      const span = shiftMinutes(row.start, row.end);
      const dailyMinutes = span == null ? 0 : Math.max(0, span - (Number(row.breakMinutes) || 0));
      participants.push({
        id: "person-" + nextPerson++, code, name: row.name, admissionDate: row.admissionDate, role: row.role, team: row.role,
        salary: row.salary || "", payBasis: row.payBasis || "Mensalista", contractualWeeklyHours: "44", workDaysPerWeek: String(row.days.length),
        hoursPerDay: String(Math.floor(dailyMinutes / 60)), minutesPerDay: String(dailyMinutes % 60), currentScale: row.days.length === 5 ? "5x2" : row.days.length === 6 ? "6x1" : "Personalizada",
        breakMinutes: row.breakMinutes || "", rotatingShift: "Não", sundayRotation: "Não", higherEducation: "Não", monthlyCompensation: "", averageOvertime: "", publicContract: "Não",
        currentDays: row.days.slice(), currentWeekMinutes: DAYS.map((_, day) => row.days.includes(day) && span != null ? dailyMinutes : null), currentShifts,
        currentStart: row.start, currentEnd: row.end, currentBreakMinutes: row.breakMinutes || "0", currentBreakStart: row.breakStart || "",
        proposedWeeks: Array.from({ length: weeks }, () => []),
        proposedWeekShifts: Array.from({ length: weeks }, () => DAYS.map(() => ({ hours: "", start: "", end: "", breakMinutes: "90", breakStart: "" }))),
        proposedStart: "", proposedEnd: "", proposedBreakMinutes: "", proposedBreakStart: ""
      });
      added += 1;
    });
    if (!added) return setImportMessage("Nenhuma linha válida foi adicionada.", "error");
    nextPerson = Math.max(nextPerson, participants.length + 1);
    renderParticipants();
    company.workspace = captureWorkspace();
    markStale();
    pdfImportRows = [];
    $("#pdfPreview").hidden = true;
    setImportMessage(added + " empregado(s) importado(s). Complete salários, forma de pagamento e confira os horários.", "success");
    setMessage("participantMessage", added + " empregado(s) importado(s). Complete salários, forma de pagamento e confira os horários.", "success");
    showTab("empregados");
  }

  async function importWorkbookFile(file) {
    setImportMessage("", "");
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
          fields.cycleWeeks = workbookNumber(workbookValue(row, ["Ciclo da escala (semanas)", "Ciclo (semanas)"])) || "6";
          fields.scalePhase = workbookNumber(workbookValue(row, ["Fase da escala"])) || "42";
          fields.scalePolicy = workbookText(workbookValue(row, ["Regra da sugestão"])) || "hours";
          fields.scaleTemplate = workbookText(workbookValue(row, ["Modelo de escala", "Modelo"]));
          fields.proposalStart = workbookTime(workbookValue(row, ["Entrada padrão"]));
          fields.proposalEnd = workbookTime(workbookValue(row, ["Saída padrão"]));
          fields.proposalBreakMinutes = workbookNumber(workbookValue(row, ["Intervalo padrão (min)", "Intervalo padrão (minutos)"]));
          fields.proposalBreakStart = workbookTime(workbookValue(row, ["Início padrão do intervalo"]));
          fields.participantOffset = workbookNumber(workbookValue(row, ["Defasagem inicial (dias)"]));
          fields.weeklyRotation = workbookNumber(workbookValue(row, ["Deslocamento semanal (dias)"])) || "1";
          fields.calculationMonth = workbookNumber(workbookValue(row, ["Mês dos cálculos", "Mês da competência"])) || fields.calculationMonth;
          fields.calculationYear = workbookNumber(workbookValue(row, ["Ano dos cálculos", "Ano da competência"])) || fields.calculationYear;
          fields.scaleMonth = workbookNumber(workbookValue(row, ["Mês da visão mensal"])) || fields.scaleMonth;
          fields.scaleYear = workbookNumber(workbookValue(row, ["Ano da visão mensal"])) || fields.scaleYear;
          [
            ["dimensioningDays", "Dias para dimensionamento"],
            ["dimensioningHours", "Horas de funcionamento por dia para dimensionamento"],
            ["dimensioningPosts", "Postos simultâneos"], ["dimensioningAbsences", "Ausências (%)"],
            ["dimensioningCurrentTeam", "Equipe atual para dimensionamento"], ["dimensioningShiftHours", "Duração do turno (h)"],
            ["dimensioningSalary", "Salário médio dimensionamento (R$)"], ["dimensioningCharges", "Encargos patronais dimensionamento (%)"],
            ["dimensioningProvisions", "Provisões dimensionamento (%)"]
          ].forEach(([field, header]) => {
            const value = workbookNumber(workbookValue(row, [header]));
            if (value !== "") fields[field] = value;
          });
          fields.dimensioningTaxRegime = workbookText(workbookValue(row, ["Regime tributário dimensionamento"])) || fields.dimensioningTaxRegime;
          const localHolidays = workbookText(workbookValue(row, ["Feriados locais (JSON)"]));
          if (localHolidays) fields.calculationLocalHolidays = localHolidays;
          company.workspace.operatingDays = workbookDays(workbookValue(row, ["Dias de funcionamento", "Dias da operação"]));
          const operatingHours = workbookArray(workbookValue(row, ["Horas de funcionamento por dia (JSON)"]));
          DAYS.forEach((_, day) => { fields["operatingHours" + day] = operatingHours[day] == null ? "" : String(operatingHours[day]); });
        });
        const employeeSheet = findSheet("Empregados");
        (employeeSheet ? employeeSheet.rows : []).forEach((row, index) => {
          const company = matchCompany(row);
          if (!company) return;
          const weeks = Number(company.workspace.fields.cycleWeeks) || 6;
          company.workspace.participants.push(workbookEmployee(row,
            "imported-person-" + (company.workspace.participants.length + 1) + "-" + index, weeks));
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
        setImportMessage("Sessão Excel importada: " + companies.length + " empresa(s). Confira os campos e gere novamente o diagnóstico.", "success");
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
      const weeks = cycleCount() || 6;
      let importedCount = 0;
      employeeSheet.rows.forEach((row) => {
        const name = workbookText(workbookValue(row, ["Nome", "Nome completo", "Empregado"]));
        const code = workbookText(workbookValue(row, ["Código", "Codigo", "Código temporário", "Matrícula", "Matricula"]));
        if (!name && !code) return;
        const imported = workbookEmployee(row, "person-" + nextPerson++, weeks);
        imported.code = imported.code || code || "P" + String(nextPerson - 1).padStart(2, "0");
        imported.name = imported.name || name;
        participants.push(imported);
        importedCount += 1;
      });
      if (!importedCount) throw new Error("Não encontrei empregados com nome ou código preenchido.");
      renderParticipants();
      company.workspace = captureWorkspace();
      markStale();
      setImportMessage(importedCount + " empregado(s) importado(s) para " + company.name + ". Confira salários e jornadas; complete operação, horários ou proposta ausentes na aba Escala.", "success");
      say(importedCount + " empregados importados para a empresa ativa.");
    } catch (error) {
      setImportMessage(error.message || "Não foi possível importar a planilha.", "error");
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
        "  |  Meta geral: " + (fields.minimumCoverage || "não informada") + "  |  Ciclo: " + cycleLabel + "  |  Modelo: " + (fields.scaleTemplate || "não definido"), 14, 71, { maxWidth: pageWidth - 28 });
      const employeeRows = participants.map((person) => {
        const currentDays = (person.currentDays || []).map((day) => DAYS[day]).join(", ") || "—";
        const proposalWeeks = (person.proposedWeeks || []).map((week, index) => "S" + (index + 1) + ": " + week.map((day) => DAYS[day]).join(", ")).join("\n") || "—";
        return [person.name || "—", person.code || "—", person.role || "—", person.team || "—", currentDays,
          (person.currentStart || "—") + "–" + (person.currentEnd || "—"), (person.proposedStart || fields.proposalStart || "—") + "–" + (person.proposedEnd || fields.proposalEnd || "—"),
          proposalWeeks, person.salary ? formatCurrency(Number(person.salary)) + (person.payBasis === "Horista" || person.payBasis === "Por hora" ? "/h" : "/mês") : "—"];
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
      const diagnosticRows = participants.map((person) => {
        const record = employeeDiagnosticRecord(person);
        const group = { 1: "Grupo 1 · Nada muda", 2: "Grupo 2 · Muda a escala", 3: "Grupo 3 · Horas e escala" }[record.group];
        const weeklyText = person.currentScale === "12x36"
          ? formatNumber(record.weeklyHours) + "h/semana em média"
          : formatNumber(record.weeklyHours) + "h/semana · " + record.currentDaysLabel + " × " + record.averageText;
        const specialText = record.special.length ? " Atenção especial: " + record.special.join(", ") + "." : "";
        return [(person.name || "Empregado") + " #" + (person.code || "—"), group,
          weeklyText + " · " + (person.currentScale || "6x1"), record.recommendations.join(" ") + specialText];
      });
      doc.addPage();
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.text("Diagnóstico preliminar por empregado", 14, 18);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.text("Marcos de implementação: 42h e dois repousos em 16/12/2026; 40h em 16/12/2027.", 14, 25, { maxWidth: pageWidth - 28 });
      doc.autoTable({
        startY: 31,
        head: [["Empregado", "Grupo", "Jornada atual", "Ajustes indicados"]],
        body: diagnosticRows.length ? diagnosticRows : [["Nenhum empregado cadastrado", "—", "—", "—"]],
        theme: "grid", margin: { left: 14, right: 14 },
        styles: { font: "helvetica", fontSize: 8, cellPadding: 2.5, overflow: "linebreak" },
        headStyles: { fillColor: [17, 17, 16], textColor: [250, 211, 43], fontStyle: "bold" },
        alternateRowStyles: { fillColor: [248, 248, 244] },
        columnStyles: { 0: { cellWidth: 48 }, 1: { cellWidth: 39 }, 2: { cellWidth: 48 }, 3: { cellWidth: 128 } }
      });
      let preliminaryNoteY = doc.lastAutoTable.finalY + 7;
      if (preliminaryNoteY > 185) { doc.addPage(); preliminaryNoteY = 20; }
      doc.setFontSize(8);
      doc.text("Leitura preliminar com base nos dados informados. A distribuição 42h em cinco dias de até 8h24 depende da condição prevista na cautelar do STF. Regimes especiais e instrumentos coletivos devem ser conferidos.", 14, preliminaryNoteY, { maxWidth: pageWidth - 28 });
      const config = collectValidation();
      if (!config.errors.length) {
        const currentCoverage = config.coverageEnabled
          ? buildCoverage("current", config.operatingDays, config.weeks, config.slots, config.currentSchedules, config.targets)
          : emptyCoverage();
        const proposedCoverage = config.coverageEnabled
          ? buildCoverage("proposed", config.operatingDays, config.weeks, config.slots, config.proposedSchedules, config.targets)
          : emptyCoverage();
        const demand = demandHoursFor(config);
        const reference = number(fields.referenceHours);
        const equivalent = demand != null && reference && reference > 0 ? formatNumber(demand / reference, 1) : "não informadas";
        doc.addPage();
        doc.setFont("helvetica", "bold");
        doc.setFontSize(13);
        doc.text("Diagnóstico e dimensionamento descritivo", 14, 18);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.text("Demanda: " + (demand == null ? "meta geral não informada" : formatNumber(demand) + " h-pessoa/semana") + "  |  Jornadas equivalentes pela referência: " + equivalent +
          "  |  Lacunas propostas: " + (config.coverageEnabled ? proposedCoverage.gaps : "—") + "  |  Lacunas atuais: " + (config.coverageEnabled ? currentCoverage.gaps : "—"), 14, 25, { maxWidth: pageWidth - 28 });
        const coverageRows = currentCoverage.rows.map((row, index) => {
          const next = proposedCoverage.rows[index];
          return [DAY_FULL[row.day], row.slot.label, row.target, row.minimum, next.minimum, Math.max(0, row.target - next.minimum)];
        });
        doc.autoTable({
          startY: 32,
          head: [["Dia", "Faixa", "Meta simultânea", "Atual · mínimo", "Proposta · mínimo", "Falta na proposta"]],
          body: coverageRows.length ? coverageRows : [["—", "Informe a meta geral de cobertura", "—", "—", "—", "—"]],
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
        doc.text("A análise operacional de cobertura não foi gerada: complete operação, horários e proposta na aba Escala.", 14, doc.lastAutoTable.finalY + 8, { maxWidth: pageWidth - 28 });
      }
      const slug = normalizedHeader(company.name).replace(/\s+/g, "-").slice(0, 40) || "empresa";
      doc.save("gcont-relatorio-" + slug + ".pdf");
      setMessage("documentMessage", "Relatório PDF gerado para " + company.name + ".", "success");
    } catch (error) {
      setMessage("documentMessage", "Não foi possível gerar o PDF: " + (error.message || "erro inesperado"), "error");
    }
  }

  function exportScaleXlsx() {
    if (!window.XLSX) {
      setMessage("documentMessage", "A biblioteca de planilhas não foi carregada. Atualize a página e tente novamente.", "error");
      return;
    }
    const company = currentCompany();
    if (!company) return setMessage("documentMessage", "Cadastre e ative uma empresa antes de exportar a escala.", "error");
    participants = readPeople();
    const weeks = cycleCount() || 6;
    const headers = ["Empresa", "CNPJ", "Semana", "Matrícula", "Empregado", "Equipe", ...DAYS.flatMap((day) =>
      [day + " · situação", day + " · horas", day + " · entrada", day + " · saída", day + " · intervalo (min)"]), "Total semanal (h)"];
    const rows = participants.flatMap((person) => Array.from({ length: weeks }, (_, week) => {
      const days = person.proposedWeeks[week] || [];
      const cells = DAYS.flatMap((_, day) => {
        if (!days.includes(day)) return ["Folga", "", "", "", ""];
        const cell = proposalShiftCell(person, week, day);
        return ["Trabalho", proposedCellHours(person, week, day), cell.start, cell.end, cell.breakMinutes];
      });
      const total = days.reduce((sum, day) => sum + proposedCellHours(person, week, day), 0);
      return [company.name, company.cnpj || "", "Semana " + (week + 1), person.code || "", person.name || "", person.team || person.role || "", ...cells, total];
    }));
    const book = window.XLSX.utils.book_new();
    const sheet = window.XLSX.utils.aoa_to_sheet([headers, ...rows]);
    sheet["!cols"] = headers.map((header) => ({ wch: Math.max(12, Math.min(25, header.length + 2)) }));
    window.XLSX.utils.book_append_sheet(book, sheet, "Escala");
    window.XLSX.writeFile(book, "gcont-escala-sugerida.xlsx", { compression: true });
    setMessage("documentMessage", "Escala exportada para Excel.", "success");
  }

  function exportScalePdf() {
    const company = currentCompany();
    if (!company) return setMessage("documentMessage", "Cadastre e ative uma empresa antes de exportar a escala.", "error");
    if (!window.jspdf || !window.jspdf.jsPDF) {
      setMessage("documentMessage", "A biblioteca de PDF não foi carregada. Atualize a página e tente novamente.", "error");
      return;
    }
    try {
      participants = readPeople();
      const weeks = cycleCount() || 6;
      const doc = new window.jspdf.jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      if (typeof doc.autoTable !== "function") throw new Error("O gerador das tabelas do PDF não foi carregado.");
      const width = doc.internal.pageSize.getWidth();
      doc.setFillColor(17, 17, 16);
      doc.rect(0, 0, width, 23, "F");
      doc.setTextColor(250, 211, 43);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(15);
      doc.text("GCONT | ESCALA SUGERIDA", 14, 11);
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text(company.name + " · " + (company.cnpj || "CNPJ não informado") + " · Fase " + ($( "#scalePhase").value === "40" ? "2 (40h)" : "1 (42h)"), 14, 18);
      const rows = participants.flatMap((person) => Array.from({ length: weeks }, (_, week) => {
        const days = person.proposedWeeks[week] || [];
        const cells = DAYS.map((_, day) => {
          if (!days.includes(day)) return "Folga";
          const cell = proposalShiftCell(person, week, day);
          const interval = Number(cell.breakMinutes) > 0 ? "Int. " + durationLabel(Number(cell.breakMinutes)) : "Sem intervalo";
          return "Trabalho · " + formatNumber(proposedCellHours(person, week, day)) + "h\n" +
            (cell.start || "—") + "–" + (cell.end || "—") + "\n" + interval;
        });
        const total = days.reduce((sum, day) => sum + proposedCellHours(person, week, day), 0);
        return [(person.name || person.code || "Empregado") + "\n" + (person.code || ""), "S" + (week + 1), ...cells, formatNumber(total) + "h"];
      }));
      doc.autoTable({
        startY: 28,
        head: [["Empregado", "Semana", ...DAYS, "Total"]],
        body: rows.length ? rows : [["Nenhum empregado", "—", ...DAYS.map(() => "—"), "—"]],
        theme: "grid", margin: { left: 12, right: 12 },
        styles: { font: "helvetica", fontSize: 6, cellPadding: 1.7, overflow: "linebreak", valign: "middle" },
        headStyles: { fillColor: [17, 17, 16], textColor: [250, 211, 43], fontStyle: "bold" },
        alternateRowStyles: { fillColor: [248, 248, 244] },
        columnStyles: { 0: { cellWidth: 35 }, 1: { cellWidth: 10 }, 2: { cellWidth: 30 }, 3: { cellWidth: 30 }, 4: { cellWidth: 30 }, 5: { cellWidth: 30 }, 6: { cellWidth: 30 }, 7: { cellWidth: 30 }, 8: { cellWidth: 30 }, 9: { cellWidth: 13 } }
      });
      const slug = normalizedHeader(company.name).replace(/\s+/g, "-").slice(0, 40) || "empresa";
      doc.save("gcont-escala-" + slug + ".pdf");
      setMessage("documentMessage", "Escala exportada para PDF.", "success");
    } catch (error) {
      setMessage("documentMessage", "Não foi possível exportar a escala: " + (error.message || "erro inesperado"), "error");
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
    const allowedFields = ["openingTime", "closingTime", "minimumCoverage", "referenceHours", "cycleWeeks", "scaleTeamFilter", "scalePolicy", "scalePhase",
      "scaleTemplate", "proposalStart", "proposalEnd", "proposalBreakMinutes", "proposalBreakStart", "participantOffset", "weeklyRotation",
      "calculationMonth", "calculationYear", "calculationLocalHolidays", "scaleMonth", "scaleYear",
      "dimensioningDays", "dimensioningHours", "dimensioningPosts", "dimensioningAbsences", "dimensioningCurrentTeam",
      "dimensioningShiftHours", "dimensioningSalary", "dimensioningTaxRegime", "dimensioningCharges", "dimensioningProvisions"]
      .concat(DAYS.map((_, day) => "operatingHours" + day));
    const defaults = emptyWorkspace().fields;
    const fields = {};
    allowedFields.forEach((id) => { fields[id] = String((data.fields || {})[id] == null ? defaults[id] || "" : data.fields[id]); });
    const participantsData = Array.isArray(data.participants) ? data.participants : [];
    return {
      fields,
      operatingDays: Array.isArray(data.operatingDays) ? data.operatingDays.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6) : [],
      targets: [],
      participants: participantsData.map((person, index) => {
        const currentDays = Array.isArray(person.currentDays) ? person.currentDays.map(Number).filter((day) => day >= 0 && day <= 6) : [];
        const currentShifts = Array.isArray(person.currentShifts) && person.currentShifts.length
          ? DAYS.map((_, day) => {
            const shift = person.currentShifts[day] || {};
            return { start: String(shift.start || ""), end: String(shift.end || ""), breakMinutes: String(shift.breakMinutes || ""), breakStart: String(shift.breakStart || "") };
          })
          : DAYS.map((_, day) => currentDays.includes(day) ? {
            start: String(person.currentStart || ""), end: String(person.currentEnd || ""),
            breakMinutes: String(person.currentBreakMinutes || ""), breakStart: String(person.currentBreakStart || "")
          } : { start: "", end: "", breakMinutes: "", breakStart: "" });
        return {
          id: "person-" + (index + 1), code: String(person.code || ""), name: String(person.name || ""),
          admissionDate: String(person.admissionDate || ""), role: String(person.role || ""), team: String(person.team || ""),
          salary: String(person.salary || ""), payBasis: person.payBasis === "Por hora" || person.payBasis === "Horista" ? "Horista" : "Mensalista",
          contractualWeeklyHours: String(person.contractualWeeklyHours || "44"), workDaysPerWeek: String(person.workDaysPerWeek || currentDays.length || "6"),
          hoursPerDay: String(person.hoursPerDay || "7"), minutesPerDay: String(person.minutesPerDay || "20"),
          currentScale: String(person.currentScale || "6x1"), breakMinutes: String(person.breakMinutes || ""),
          rotatingShift: person.rotatingShift === "Sim" ? "Sim" : "Não",
          sundayRotation: person.sundayRotation === "Sim" ? "Sim" : "Não", higherEducation: person.higherEducation === "Sim" ? "Sim" : "Não",
          monthlyCompensation: String(person.monthlyCompensation || ""), averageOvertime: String(person.averageOvertime || ""),
          publicContract: person.publicContract === "Sim" ? "Sim" : "Não", currentDays,
          currentWeekMinutes: Array.isArray(person.currentWeekMinutes) ? DAYS.map((_, day) => person.currentWeekMinutes[day] == null ? null : Number(person.currentWeekMinutes[day])) : DAYS.map(() => null),
          currentShifts, currentStart: String(person.currentStart || ""), currentEnd: String(person.currentEnd || ""),
          currentBreakMinutes: String(person.currentBreakMinutes || "0"), currentBreakStart: String(person.currentBreakStart || ""),
          proposedWeeks: Array.isArray(person.proposedWeeks) ? person.proposedWeeks.map((week) => Array.isArray(week) ? week.map(Number).filter((day) => day >= 0 && day <= 6) : []) : [],
          proposalInitialized: person.proposalInitialized === true,
          proposalMode: ["current", "suggested", "custom"].includes(person.proposalMode) ? person.proposalMode : "",
          proposedWeekShifts: Array.isArray(person.proposedWeekShifts) ? person.proposedWeekShifts.slice(0, 6).map((week) => DAYS.map((_, day) => {
            const shift = Array.isArray(week) ? week[day] || {} : {};
            return { hours: String(shift.hours == null ? "" : shift.hours), start: String(shift.start || ""), end: String(shift.end || ""),
              breakMinutes: String(shift.breakMinutes == null ? "90" : shift.breakMinutes), breakStart: String(shift.breakStart || "") };
          })) : [],
          proposedStart: String(person.proposedStart || ""), proposedEnd: String(person.proposedEnd || ""),
          proposedBreakMinutes: String(person.proposedBreakMinutes || ""), proposedBreakStart: String(person.proposedBreakStart || "")
        };
      }),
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

  function showTab(tab) {
    const validTabs = ["inicio", "empresas", "empregados", "diagnostico", "calculos", "escala", "dimensionamento", "checklist", "documentos"];
    activeTab = validTabs.includes(tab) ? tab : "inicio";
    const hasCompany = Boolean(currentCompany());
    $$("[role=tab][data-tab]").forEach((button) => {
      const selected = button.dataset.tab === activeTab;
      button.setAttribute("aria-selected", selected ? "true" : "false");
      button.tabIndex = selected ? 0 : -1;
    });
    $$("[data-screen-panel]").forEach((panel) => {
      const tabs = panel.dataset.screenPanel.split(/\s+/);
      panel.hidden = !tabs.includes(activeTab) || (panel.hasAttribute("data-company-only") && !hasCompany);
    });
    const needsCompany = !hasCompany && !["inicio", "empresas"].includes(activeTab);
    $("#companyGate").hidden = !needsCompany;
    if (activeTab === "diagnostico" && hasCompany) {
      participants = readPeople();
      if (participants.length && (!resultExists || !$("#staleMessage").hidden)) calculate();
    }
    if (activeTab === "calculos" && hasCompany) renderPayrollCalculations();
    if (activeTab === "escala" && hasCompany) renderScaleSupplementalViews();
    if (activeTab === "dimensionamento" && hasCompany) {
      participants = readPeople();
      updateRegisteredDimensionTeamCount();
      renderDimensioningSummary();
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  document.addEventListener("click", (event) => {
    const removeHoliday = event.target.closest("[data-remove-holiday]");
    if (removeHoliday) { removeLocalHoliday(removeHoliday.dataset.removeHoliday); return; }
    const scaleWeek = event.target.closest("[data-scale-week]");
    if (scaleWeek) {
      participants = readPeople();
      activeScaleWeek = Number(scaleWeek.dataset.scaleWeek) || 0;
      renderProposalEditor();
      return;
    }
    const tabButton = event.target.closest("[role=tab][data-tab]");
    if (tabButton) { showTab(tabButton.dataset.tab); return; }
    const openTab = event.target.closest("[data-open-tab]");
    if (openTab) {
      event.preventDefault();
      showTab(openTab.dataset.openTab);
      return;
    }
    const control = event.target.closest("[data-action]");
    if (!control) return;
    if (control.dataset.action === "suggest-scale") { suggestScale(); return; }
    if (control.dataset.action === "export-scale-xlsx") { exportScaleXlsx(); return; }
    if (control.dataset.action === "export-scale-pdf") { exportScalePdf(); return; }
    if (control.dataset.action === "export-calculations-xlsx") { exportPayrollXlsx(); return; }
    if (control.dataset.action === "export-calculations-pdf") { exportPayrollPdf(); return; }
    if (control.dataset.action === "export-dimensioning-xlsx") { exportDimensioningXlsx(); return; }
    if (control.dataset.action === "export-dimensioning-pdf") { exportDimensioningPdf(); return; }
    if (control.dataset.action === "use-registered-dimension-team") { useRegisteredDimensionTeam(); return; }
    if (control.dataset.action === "reset-dimensioning-provisions") {
      $("#dimensioningProvisions").value = "19.44";
      renderDimensioningSummary();
      if (currentCompany()) currentCompany().workspace = captureWorkspace();
      return;
    }
    if (control.dataset.action === "add-local-holiday") { addLocalHoliday(); return; }
    if (control.dataset.action === "clear") { clearSimulation(true); return; }
    if (control.dataset.action === "start-5x2") {
      if (!currentCompany()) {
        showTab("empresas");
        openCompanyForm();
        return;
      }
      $("#cycleWeeks").value = "6";
      $("#scaleTemplate").value = "5x2";
      $("#participantOffset").value = "0";
      $("#weeklyRotation").value = "0";
      resizeCycle();
      showTab("escala");
      say("Modelo 5x2 selecionado. Informe a operação e a escala atual, adicione códigos e aplique o modelo à grade.");
      return;
    }
    if (control.dataset.action === "go-companies") { showTab("empresas"); return; }
    if (control.dataset.action === "new-company") { openCompanyForm(); return; }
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
    if (control.dataset.action === "import-pdf") {
      if (!currentCompany()) {
        showTab("empresas");
        setImportMessage("Cadastre e selecione uma empresa antes de importar um quadro de horário.", "error");
        return;
      }
      showTab("empregados");
      $("#schedulePdfFile").click();
      return;
    }
    if (control.dataset.action === "download-employee-template") { downloadEmployeeTemplate(); return; }
    if (control.dataset.action === "apply-pdf-import") { applyPdfImport(); return; }
    if (control.dataset.action === "export-pdf-preview") { exportPdfPreview(); return; }
    if (control.dataset.action === "cancel-pdf-import") { pdfImportRows = []; $("#pdfPreview").hidden = true; return; }
    if (control.dataset.action === "export-pdf") { exportPdf(); return; }
    if (control.dataset.action === "export-json") { exportJson(); return; }
    if (control.dataset.action === "import-json") { $("#restoreFile").click(); return; }
    if (control.dataset.action === "print-report") { window.print(); return; }
    if (control.dataset.action === "add-person") { addPerson(); return; }
    if (control.dataset.action === "edit-person") { openPersonEditor(control.dataset.id); return; }
    if (control.dataset.action === "duplicate-person") { duplicatePerson(control.dataset.id); return; }
    if (control.dataset.action === "save-person") { savePerson(); return; }
    if (control.dataset.action === "cancel-person") { cancelPersonEdit(); return; }
    if (control.dataset.action === "remove-person") {
      const removedId = control.dataset.id;
      participants = readPeople().filter((person) => person.id !== removedId);
      if (editingPersonId === removedId) { editingPersonId = ""; editingPersonOriginal = null; }
      renderParticipants();
      const company = currentCompany();
      if (company) company.workspace = captureWorkspace();
      markStale();
      say("Empregado excluído da sessão atual.");
      return;
    }
    if (control.dataset.action === "apply-model") { applyModel(); return; }
    if (control.dataset.action === "calculate") calculate();
  });

  document.addEventListener("change", (event) => {
    const target = event.target;
    if (target.closest("#dimensioningInputs")) {
      renderDimensioningSummary();
      if (currentCompany()) currentCompany().workspace = captureWorkspace();
      return;
    }
    if (target.id === "scaleMonth" || target.id === "scaleYear") {
      if (currentCompany()) currentCompany().workspace = captureWorkspace();
      renderScaleSupplementalViews();
      return;
    }
    if (target.id === "calculationMonth" || target.id === "calculationYear") {
      $("#localHolidayDate").value = "";
      if (currentCompany()) currentCompany().workspace = captureWorkspace();
      setMessage("calculationMessage", "", "");
      renderPayrollCalculations();
      return;
    }
    if (target.id === "scaleTeamFilter") {
      participants = readPeople();
      renderProposalEditor();
      renderScaleSupplementalViews();
      return;
    }
    if (target.matches("[data-proposed-schedule-field]")) {
      participants = readPeople();
      markProposalCustom(target.dataset.personId);
      syncScaleCellTime(target);
      renderScaleSupplementalViews();
      markStale();
      return;
    }
    if (target.matches("[data-pdf-payment]")) {
      const row = pdfImportRows[Number(target.dataset.pdfPayment)];
      if (row) row.payBasis = target.value === "Horista" ? "Horista" : "Mensalista";
      return;
    }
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
    if (target.id === "schedulePdfFile" && target.files && target.files[0]) {
      importSchedulePdf(target.files[0]);
      target.value = "";
      return;
    }
    if (target.id === "cycleWeeks") { resizeCycle(); return; }
    if (target.matches('[data-field="currentScale"]')) {
      const card = target.closest(".participant-card");
      const days = $('[data-field="workDaysPerWeek"]', card);
      const hours = $('[data-field="hoursPerDay"]', card);
      const minutes = $('[data-field="minutesPerDay"]', card);
      if (target.value === "5x2") { days.value = "5"; hours.value = "7"; minutes.value = "20"; }
      if (target.value === "6x1") { days.value = "6"; hours.value = "7"; minutes.value = "20"; }
      if (target.value === "12x36") { days.value = "4"; hours.value = "12"; minutes.value = "0"; }
      updateWeekConference(card);
      participants = readPeople();
      ensureProposalBaseline();
      renderEmployeeRoster();
      renderCalendar();
      renderProposalEditor();
      renderScaleSupplementalViews();
      markStale();
      return;
    }
    if (target.matches("[data-current-day], [data-proposed-week], [data-operating-day], #scaleTemplate, #scalePhase")) {
      participants = readPeople();
      if (target.matches("[data-proposed-week]")) markProposalCustom(target.dataset.personId);
      renderEmployeeRoster();
      renderCalendar();
      if (target.matches("[data-proposed-week], [data-operating-day]")) renderProposalEditor();
      renderScaleSupplementalViews();
      markStale();
    }
  });

  document.addEventListener("input", (event) => {
    const target = event.target;
    if (target.id === "localHolidayDate") {
      $('[data-action="add-local-holiday"]').disabled = !target.value;
      return;
    }
    if (target.matches("[data-pdf-salary]")) {
      const row = pdfImportRows[Number(target.dataset.pdfSalary)];
      if (row) row.salary = target.value;
      return;
    }
    if (target.id === "companyCnpj") { target.value = formatCnpj(target.value); return; }
    if (!target.matches("input, select") || !target.closest("#simulador")) return;
    if (target.closest("#dimensioningInputs")) {
      renderDimensioningSummary();
      return;
    }
    if (target.closest(".participant-card")) {
      participants = readPeople();
      updateRegisteredDimensionTeamCount();
      ensureProposalBaseline();
      renderEmployeeRoster();
      renderCalendar();
      renderProposalEditor();
      updateWeekConference(target.closest(".participant-card"));
    } else if (target.closest(".current-schedule-row") || target.closest("#proposalEditor")) {
      participants = readPeople();
      if (target.closest("#proposalEditor")) markProposalCustom(target.dataset.personId);
      else ensureProposalBaseline();
      renderEmployeeRoster();
      renderCalendar();
      if (target.closest("#proposalEditor")) refreshScaleSummaries();
      else renderProposalEditor();
    }
    if (target.matches("[data-operating-hours]")) renderProposalEditor();
    renderScaleSupplementalViews();
    markStale();
  });

  window.addEventListener("pagehide", resetSession);
  window.addEventListener("pageshow", (event) => { if (event.persisted) resetSession(); });
  initializeCalculationYears();
  initializeScaleYears();
  initializeBrandImages();
  fillCompanyForm(null);
  renderParticipants();
  renderCompanies();
  showTab("inicio");
})(); 
