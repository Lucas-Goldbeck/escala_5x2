(() => {
  "use strict";

  const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const DAY_FULL = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"];
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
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

  function say(message) {
    $("#liveStatus").textContent = message;
  }

  function markStale() {
    if (resultExists) $("#staleMessage").hidden = false;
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
        team: value("team").trim(),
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
      escapeHtml(person.code) + '</span><span class="participant-subtitle">Código temporário</span></div>' +
      '<button type="button" class="remove-person" data-action="remove-person" data-id="' +
      escapeHtml(person.id) + '">Remover linha</button></header>' +
      '<div class="person-meta-grid">' +
      textField("Código temporário", "code", person.code, "text",
        'maxlength="20" spellcheck="false" aria-label="Código temporário, não informe nome" required', "Ex.: P01") +
      textField("Equipe ou turno (código)", "team", person.team, "text",
        'maxlength="24" spellcheck="false"', "Opcional. Ex.: A ou T2") +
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
      : '<div class="empty-state"><span class="empty-state-icon" aria-hidden="true">+</span><div><strong>Nenhum código nesta simulação</strong><span>Adicione uma linha por pessoa para comparar horários e cobertura.</span></div></div>';
    renderCalendar();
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
      id: "person-" + nextPerson, code, team: "", currentDays: [],
      currentStart: "", currentEnd: "", currentBreakMinutes: "", currentBreakStart: "",
      proposedWeeks: Array.from({ length: cycleCount() || 1 }, () => []),
      proposedStart: "", proposedEnd: "", proposedBreakMinutes: "", proposedBreakStart: ""
    });
    nextPerson += 1;
    renderParticipants();
    setMessage("participantMessage", "Código temporário criado. Preencha a escala atual e ajuste a proposta.", "success");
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
      return "<tr><th scope=\"row\"><strong>" + escapeHtml(person.code) + "</strong><span>" +
        escapeHtml(person.team || "Sem equipe/turno") + "</span></th><td>" + person.currentDays.length +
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
      "<p>Os rótulos são códigos genéricos informados nesta sessão.</p></div>" +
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
      '<article class="unavailable-card"><span class="unavailable-tag">Aguardando metodologia GCONT</span>' +
      "<h3>Quadro e custos</h3><p>Não há fórmula de dimensionamento de equipe ou custos revisada e versionada disponível nesta página. Nenhum valor é presumido ou calculado.</p></article></div>" +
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
      say("Faltam dados para calcular a simulação.");
      return;
    }
    $("#results").innerHTML = renderResults(config);
    $("#results").hidden = false;
    $("#resultEmpty").hidden = true;
    $("#staleMessage").hidden = true;
    $("#resultMessage").hidden = true;
    resultExists = true;
    say("Comparação calculada somente nesta sessão.");
  }

  function clearSimulation(showStatus) {
    participants = [];
    nextPerson = 1;
    resultExists = false;
    coverageTargetValues.clear();
    $$("input").forEach((input) => {
      if (input.type === "checkbox") input.checked = false;
      else input.value = "";
    });
    $$("select").forEach((select) => { select.selectedIndex = 0; });
    renderCoverageTargets();
    coverageTargetValues.clear();
    $("#results").innerHTML = "";
    $("#results").hidden = true;
    $("#resultEmpty").hidden = false;
    $("#staleMessage").hidden = true;
    $("#resultMessage").hidden = true;
    setMessage("participantMessage", "", "");
    setMessage("modelMessage", "", "");
    renderParticipants();
    if (showStatus) say("Simulação limpa. Os campos estão vazios.");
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
    const control = event.target.closest("[data-action]");
    if (!control) return;
    if (control.dataset.action === "clear") { clearSimulation(true); return; }
    if (control.dataset.action === "start-5x2") {
      $("#cycleWeeks").value = "1";
      $("#scaleTemplate").value = "5x2";
      $("#participantOffset").value = "0";
      $("#weeklyRotation").value = "0";
      resizeCycle();
      window.location.hash = "operacao";
      say("Modelo 5x2 selecionado. Informe a operação e a escala atual, adicione códigos e aplique o modelo à grade.");
      return;
    }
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
    if (target.id === "cycleWeeks") { resizeCycle(); return; }
    if (target.matches("#openingTime, #closingTime, [data-operating-day]")) renderCoverageTargets();
    if (target.matches("[data-current-day], [data-proposed-week], [data-operating-day], #scaleTemplate")) {
      participants = readPeople();
      renderCalendar();
      markStale();
    }
  });

  document.addEventListener("input", (event) => {
    if (!event.target.matches("input, select")) return;
    if (event.target.matches("#openingTime, #closingTime")) renderCoverageTargets();
    if (event.target.id === "minimumCoverage") updateCoverageTargetPlaceholders();
    if (event.target.matches("[data-coverage-target]")) {
      coverageTargetValues.set(
        coverageTargetKey(Number(event.target.dataset.targetDay), Number(event.target.dataset.targetStart)),
        event.target.value
      );
    }
    if (event.target.closest(".participant-card")) {
      participants = readPeople();
      renderCalendar();
    }
    markStale();
  });

  window.addEventListener("pagehide", () => clearSimulation(false));
  window.addEventListener("pageshow", () => clearSimulation(false));
  window.addEventListener("hashchange", () => {
    updateFlowNav();
    syncFlowNavToScroll();
  });
  initializeBrandImages();
  renderCoverageTargets();
  renderParticipants();
  syncFlowNavToScroll();
})(); 
