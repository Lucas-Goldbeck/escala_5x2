(() => {
  'use strict';

  const STORAGE_KEY = 'gcont-jornadas-demo-v1';
  const DAY_NAMES = [
    { short: 'Dom', full: 'domingo', day: 0 }, { short: 'Seg', full: 'segunda-feira', day: 1 },
    { short: 'Ter', full: 'terça-feira', day: 2 }, { short: 'Qua', full: 'quarta-feira', day: 3 },
    { short: 'Qui', full: 'quinta-feira', day: 4 }, { short: 'Sex', full: 'sexta-feira', day: 5 },
    { short: 'Sáb', full: 'sábado', day: 6 },
  ];
  const MONDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
  const PAGE_TITLES = {
    dashboard: 'Painel inicial', companies: 'Empresas', employees: 'Empregados', scenarios: 'Cenários',
    schedule: 'Editor de escala', analysis: 'Diagnóstico', sizing: 'Dimensionamento',
    checklist: 'Checklist de implantação', documents: 'Documentos e relatórios', settings: 'Parâmetros e auditoria',
  };
  const ROLE_LABELS = { viewer: 'Consulta', editor: 'Edição', approver: 'Aprovação', admin: 'Administração' };
  const TASK_STATUS = { pending: 'Pendente', progress: 'Em andamento', done: 'Concluído', na: 'Não aplicável' };
  const DEFAULT_DOCUMENT_TEMPLATES = {
    report: `RELATÓRIO DE ANÁLISE DE JORNADA E ESCALA\n\nEmpresa: {{empresa}}\nEquipe: {{equipe}}\nEmpregados incluídos: {{quantidade_empregados}}\nCenário: {{cenario}} · versão {{versao}}\nData de geração: {{data_geracao}}\nPeríodo do relatório: {{periodo}}\nData de referência: {{referencia}}\nVigência planejada: {{vigencia}}\n\nJornada atual total cadastrada: {{jornada_atual}}\nJornada proposta total: {{jornada_proposta}}\nHorário do cenário: {{entrada}}–{{saida}} · intervalo de {{intervalo_minutos}} minutos\nDias de trabalho na primeira semana: {{dias_trabalho}}\nDias de descanso na primeira semana: {{dias_folga}}\n\nEste relatório é apoio à análise e depende de revisão humana. Não altera contratos, folha ou ponto.`,
    communication: `COMUNICADO SOBRE PLANEJAMENTO DE JORNADA\n\nÀ(ao) empregado(a) {{empregado}}, cargo {{cargo}}, da empresa {{empresa}}.\n\nJornada atualmente cadastrada: {{jornada_atual}}.\nJornada média da proposta “{{cenario}}”: {{jornada_proposta}}.\nHorário de referência: {{entrada}}–{{saida}}, com {{intervalo_minutos}} minutos de intervalo a partir de {{inicio_intervalo}}.\nVigência planejada: {{vigencia}}.\n\nEsta é uma proposta em avaliação. Não altera contrato, folha ou registro de ponto. Está sujeita à revisão da equipe responsável e dos instrumentos aplicáveis.\n\nEmitido em {{data_geracao}} · cenário versão {{versao}}.`,
    addendum: `MINUTA PARA REVISÃO DE JORNADA · RASCUNHO\n\nEmpresa: {{empresa}}\nEmpregado(a): {{empregado}}\nCargo: {{cargo}}\n\nJornada atual cadastrada para análise: {{jornada_atual}}.\nAlternativa proposta: {{jornada_proposta}}, no cenário “{{cenario}}”.\nHorário de referência: {{entrada}}–{{saida}}; intervalo cadastrado de {{intervalo_minutos}} minutos a partir de {{inicio_intervalo}}.\nVigência planejada: {{vigencia}}.\n\nTexto de trabalho sem efeito até revisão e aprovação por pessoa autorizada. Validar os instrumentos aplicáveis antes de qualquer uso.\n\nGerado em {{data_geracao}} · cenário versão {{versao}}.`,
  };

  let state = readState();
  let currentPage = 'dashboard';
  let employeeSearch = '';
  let scheduleDraft = null;
  let pendingImport = null;
  let selectedDocType = 'report';
  let selectedDocEmployee = '';
  let selectedDocScenario = '';
  let selectedDocTeam = '';
  let selectedDocFrom = '';
  let selectedDocTo = '';
  let sizingDraft = null;
  let sizingDraftId = '';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const uid = (prefix = 'id') => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const todayISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  const nowISO = () => new Date().toISOString();
  const formatDate = (value) => {
    if (!value) return 'Não definida';
    const date = new Date(`${value}T12:00:00`);
    return Number.isNaN(date.getTime()) ? 'Não definida' : new Intl.DateTimeFormat('pt-BR').format(date);
  };
  const formatDateTime = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(date);
  };
  const validISODate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  const formatCurrency = (value) => Number.isFinite(Number(value))
    ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value)) : '—';
  const formatNumber = (value, maximumFractionDigits = 1) => Number.isFinite(Number(value))
    ? new Intl.NumberFormat('pt-BR', { maximumFractionDigits }).format(Number(value)) : '—';
  const timeMinutes = (value) => {
    if (!/^\d{2}:\d{2}$/.test(String(value ?? ''))) return null;
    const [hours, minutes] = value.split(':').map(Number);
    if (hours > 23 || minutes > 59) return null;
    return hours * 60 + minutes;
  };
  const minutesToTime = (minutes) => `${String(Math.floor((minutes % 1440) / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  const workedMinutes = (start, end, breakMinutes = 0) => {
    const from = timeMinutes(start);
    let to = timeMinutes(end);
    if (from === null || to === null) return null;
    if (to <= from) to += 1440;
    return Math.max(0, to - from - Math.max(0, Number(breakMinutes) || 0));
  };
  const dayNames = (days) => (days || []).map((day) => DAY_NAMES.find((item) => item.day === Number(day))?.short || '').filter(Boolean).join(', ') || '—';
  const sortEmployees = (employees) => [...employees].sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'));

  function seedState() {
    const companyId = 'demo-empresa-gcont-01';
    const createdAt = '2026-11-20T13:00:00.000Z';
    const company = {
      id: companyId, name: 'Varejo Horizonte — fictícia', cnpj: '00.000.000/0000-00', business: 'Comércio varejista (exemplo)',
      location: 'Campinas, SP', units: ['Matriz'], teams: ['Loja A', 'Loja B'], operatingDays: [0, 1, 2, 3, 4, 5, 6],
      openTime: '08:00', closeTime: '17:00', simultaneousPosts: 2, convention: '', conventionStart: '', conventionEnd: '',
      conventionSource: '', conventionReviewer: '', conventionReviewedAt: '', conventionStatus: 'pending',
      costRules: { monthlyHoursDivisor: '', overtimeMultiplier: '', weeksPerMonth: '', source: '', reviewer: '', reviewedAt: '' }, holidayTreatment: 'normal', holidayDates: [],
    };
    const sampleNames = ['Empregado fictício 01', 'Empregado fictício 02', 'Empregado fictício 03', 'Empregado fictício 04', 'Empregado fictício 05', 'Empregado fictício 06', 'Empregado fictício 07', 'Empregado fictício 08'];
    const employees = sampleNames.map((name, index) => ({
      id: `demo-emp-${index + 1}`, companyId, registration: `DEMO-${String(index + 1).padStart(3, '0')}`, name,
      title: ['Atendimento', 'Operação', 'Caixa', 'Estoque'][index % 4], team: index < 4 ? 'Loja A' : 'Loja B', unit: 'Matriz',
      payType: 'Mensal', monthlySalary: 2800 + index * 120, weeklyHours: 44, currentWorkDays: [1, 2, 3, 4, 5, 6],
      currentStart: '08:00', currentEnd: '16:20', currentBreak: 60, currentBreakStart: '12:00', variableAverage: '', additions: '', active: true,
    }));
    const draftScenario = {
      id: 'demo-cenario-5x2', companyId, name: '5x2 · folgas distribuídas', template: '5x2', status: 'draft', version: 1,
      referenceDate: '2026-11-20', effectiveDate: '', start: '08:00', end: '17:00', breakMinutes: 60, breakStart: '12:00', requiredCoverage: 2,
      cycleWeeks: 1, assignments: {}, history: [{ version: 1, at: createdAt, by: 'Equipe GCONT (demonstração)', summary: 'Rascunho inicial criado para demonstração.' }],
      approvals: [], sizing: { availabilityPercent: 100, weeklyHours: 44 }, createdAt,
      rulesSnapshot: { version: 0, convention: { id: '', start: '', end: '', source: '', reviewer: '', reviewedAt: '', status: 'pending' }, costRules: clone(company.costRules), holidays: { treatment: company.holidayTreatment, dates: clone(company.holidayDates) } },
    };
    employees.forEach((employee, index) => {
      draftScenario.assignments[employee.id] = { weeks: [Array.from({ length: 5 }, (_, offset) => MONDAY_ORDER[(index + offset) % 7])], breakStart: '12:00' };
    });
    const approvedScenario = {
      id: 'demo-cenario-6x1', companyId, name: '6x1 · base de comparação', template: '6x1', status: 'approved', version: 2,
      referenceDate: '2026-11-20', effectiveDate: '', start: '08:00', end: '16:20', breakMinutes: 60, breakStart: '12:00', requiredCoverage: 2,
      cycleWeeks: 1, assignments: {}, history: [
        { version: 1, at: createdAt, by: 'Equipe GCONT (demonstração)', summary: 'Rascunho inicial criado para demonstração.' },
        { version: 2, at: '2026-11-20T15:00:00.000Z', by: 'Perfil de aprovação (demonstração)', summary: 'Versão aprovada em ambiente fictício.' },
      ], approvals: [{ version: 2, at: '2026-11-20T15:00:00.000Z', by: 'Perfil de aprovação (demonstração)' }],
      sizing: { availabilityPercent: 100, weeklyHours: 44 }, createdAt,
      rulesSnapshot: { version: 0, convention: { id: '', start: '', end: '', source: '', reviewer: '', reviewedAt: '', status: 'pending' }, costRules: clone(company.costRules), holidays: { treatment: company.holidayTreatment, dates: clone(company.holidayDates) } },
    };
    employees.forEach((employee) => { approvedScenario.assignments[employee.id] = { weeks: [MONDAY_ORDER.slice(0, 6)], breakStart: '12:00' }; });
    const tasks = [
      ['Preparação', 'Confirmar dados da empresa e das unidades', 'Equipe GCONT', 'pending'],
      ['Diagnóstico', 'Revisar jornadas cadastradas com a empresa', 'Consultoria', 'progress'],
      ['Validação', 'Validar instrumento coletivo e regras aplicáveis', 'Responsável autorizado', 'pending'],
      ['Comunicação', 'Revisar prévia de comunicação aos empregados', 'Equipe GCONT', 'pending'],
      ['Acompanhamento', 'Registrar a data de revisão pós-implantação', 'Consultoria', 'na'],
    ].map(([phase, title, owner, status], index) => ({ id: `demo-task-${index + 1}`, companyId, scenarioId: draftScenario.id, phase, title, owner, due: '', status, updatedAt: createdAt, updatedBy: 'Equipe GCONT (demonstração)', source: '' }));
    return {
      version: 1, demo: true, selectedCompanyId: companyId, role: 'editor',
      companies: [company], employees, scenarios: [draftScenario, approvedScenario], tasks, audit: [
        { id: uid('audit'), companyId, at: '2026-11-20T15:00:00.000Z', by: 'Perfil de aprovação (demonstração)', scope: 'Cenários', detail: 'Versão 2 de “6x1 · base de comparação” aprovada (registro fictício).' },
        { id: uid('audit'), companyId, at: createdAt, by: 'Equipe GCONT (demonstração)', scope: 'Cenários', detail: 'Cenário “5x2 · folgas distribuídas” criado como rascunho.' },
        { id: uid('audit'), companyId, at: createdAt, by: 'Equipe GCONT (demonstração)', scope: 'Checklist', detail: 'Checklist de exemplo preparado para a empresa fictícia.' },
      ],
    };
  }

  function readState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return seedState();
      const parsed = JSON.parse(raw);
      if (parsed?.version !== 1 || !Array.isArray(parsed.companies)) return seedState();
      parsed.employees ||= [];
      parsed.scenarios ||= [];
      parsed.tasks ||= [];
      parsed.audit ||= [];
      parsed.role ||= 'editor';
      if (!parsed.companies.some((company) => company.id === parsed.selectedCompanyId)) parsed.selectedCompanyId = parsed.companies[0]?.id || '';
      return parsed;
    } catch {
      return seedState();
    }
  }

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch { toast('Não foi possível salvar neste navegador. Exporte os dados fictícios e tente novamente.', 'error'); }
  }

  function selectedCompany() { return state.companies.find((company) => company.id === state.selectedCompanyId) || null; }
  function companyEmployees(companyId = state.selectedCompanyId) { return sortEmployees(state.employees.filter((employee) => employee.companyId === companyId)); }
  function companyScenarios(companyId = state.selectedCompanyId) { return state.scenarios.filter((scenario) => scenario.companyId === companyId); }
  function selectedScenario(scenarioId = '') {
    const scenarios = companyScenarios();
    return scenarios.find((scenario) => scenario.id === (scenarioId || state.selectedScenarioId)) || scenarios[0] || null;
  }
  function getScenarioEmployee(scenario, employeeId) { return scenario?.assignments?.[employeeId] || null; }
  function assignmentDays(assignment, weekIndex = 0) {
    if (!assignment) return [];
    const weeks = assignment.weeks || [];
    return weeks.length ? (weeks[weekIndex % weeks.length] || []) : (assignment.workDays || []);
  }
  function ensureAssignment(scenario, employeeId) {
    if (!scenario.assignments) scenario.assignments = {};
    if (!scenario.assignments[employeeId]) {
      const employee = state.employees.find((item) => item.id === employeeId);
      scenario.assignments[employeeId] = { weeks: [clone(employee?.currentWorkDays || [1, 2, 3, 4, 5])], breakStart: scenario.breakStart || '' };
    }
    const assignment = scenario.assignments[employeeId];
    if (!assignment.weeks?.length) assignment.weeks = [assignment.workDays || [1, 2, 3, 4, 5]];
    return assignment;
  }

  function scenarioRuleSnapshot(company, scenario) {
    if (scenario?.rulesSnapshot) return scenario.rulesSnapshot;
    return {
      version: Number(company?.ruleVersion) || 0,
      convention: {
        id: company?.convention || '', start: company?.conventionStart || '', end: company?.conventionEnd || '',
        source: company?.conventionSource || '', reviewer: company?.conventionReviewer || '',
        reviewedAt: company?.conventionReviewedAt || '', status: company?.conventionStatus || 'pending',
      },
      costRules: clone(company?.costRules || {}),
      holidays: { treatment: company?.holidayTreatment || 'normal', dates: clone(company?.holidayDates || []) },
    };
  }
  function canEdit() { return ['editor', 'admin'].includes(state.role); }
  function canApprove() { return ['approver', 'admin'].includes(state.role); }
  function canAdmin() { return state.role === 'admin'; }
  function actorName() { return `${ROLE_LABELS[state.role] || 'Consulta'} (perfil de demonstração)`; }
  function requireEdit() { if (canEdit()) return true; toast('Este perfil de demonstração permite somente consulta.', 'error'); return false; }
  function requireAdmin() { if (canAdmin()) return true; toast('Troque para o perfil de administração de demonstração para ajustar esta configuração.', 'error'); return false; }

  function addAudit(scope, detail, companyId = state.selectedCompanyId) {
    state.audit.unshift({ id: uid('audit'), companyId, at: nowISO(), by: actorName(), scope, detail });
    state.audit = state.audit.slice(0, 180);
  }

  function addScenarioHistory(scenario, summary) {
    scenario.version = Number(scenario.version || 0) + 1;
    scenario.history ||= [];
    scenario.history.push({ version: scenario.version, at: nowISO(), by: actorName(), summary });
  }

  function toast(message, kind = '') {
    const region = $('#toastRegion');
    if (!region) return;
    const item = document.createElement('div');
    item.className = `toast ${kind}`;
    item.textContent = message;
    region.append(item);
    window.setTimeout(() => item.remove(), 4200);
  }

  function badge(status) {
    const labels = { draft: 'Em elaboração', approved: 'Aprovado', archived: 'Arquivado' };
    return `<span class="badge badge-${esc(status)}">${esc(labels[status] || 'Em elaboração')}</span>`;
  }

  function render() {
    const company = selectedCompany();
    const companySelect = $('#companySelect');
    companySelect.innerHTML = state.companies.length
      ? state.companies.map((item) => `<option value="${esc(item.id)}" ${item.id === state.selectedCompanyId ? 'selected' : ''}>${esc(item.name)}</option>`).join('')
      : '<option value="">Nenhuma empresa</option>';
    $('#topbarTitle').textContent = PAGE_TITLES[currentPage] || PAGE_TITLES.dashboard;
    $('#roleLabel').textContent = `${ROLE_LABELS[state.role] || 'Consulta'} · demonstração`;
    $('#navEmployeeCount').textContent = companyEmployees().length;
    $('#navPendingCount').textContent = companyTasks().filter((task) => !['done', 'na'].includes(task.status)).length;
    $$('.nav-item[data-page]').forEach((item) => item.classList.toggle('active', item.dataset.page === currentPage));
    $('#pageContent').innerHTML = renderPage(company);
  }

  function renderPage(company) {
    if (!company && !['companies', 'settings'].includes(currentPage)) return renderNoCompany();
    const pages = {
      dashboard: renderDashboard, companies: renderCompanies, employees: renderEmployees, scenarios: renderScenarios,
      schedule: renderSchedule, analysis: renderAnalysis, sizing: renderSizing, checklist: renderChecklist,
      documents: renderDocuments, settings: renderSettings,
    };
    return (pages[currentPage] || renderDashboard)(company);
  }

  function pageHeading(eyebrow, title, subtitle, actions = '') {
    return `<div class="page-heading"><div><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1><p class="page-subtitle">${esc(subtitle)}</p></div>${actions ? `<div class="heading-actions">${actions}</div>` : ''}</div>`;
  }

  function renderNoCompany() {
    return `${pageHeading('COMECE POR AQUI', 'Cadastre uma empresa', 'Os dados de cada empresa ficam identificados separadamente neste protótipo local.', `<button class="btn btn-primary" data-action="new-company" ${canEdit() ? '' : 'disabled'}>＋ Nova empresa</button>`)}
      <div class="card"><div class="empty-state"><div class="empty-icon">▤</div><strong>Nenhuma empresa selecionada</strong><p>Crie um cadastro fictício para começar a montar empregados e cenários. Este ambiente não deve receber dados reais.</p><button class="btn btn-primary" data-action="new-company" ${canEdit() ? '' : 'disabled'}>Criar empresa de demonstração</button></div></div>`;
  }

  function companyTasks(companyId = state.selectedCompanyId) { return state.tasks.filter((task) => task.companyId === companyId); }
  function currentScenarioForCompany(companyId = state.selectedCompanyId) { return companyScenarios(companyId).find((scenario) => scenario.status === 'draft') || companyScenarios(companyId)[0] || null; }

  function currentHours(employee) {
    const daily = workedMinutes(employee.currentStart, employee.currentEnd, employee.currentBreak);
    return daily === null ? null : (daily * (employee.currentWorkDays || []).length) / 60;
  }

  function scenarioHours(employee, scenario) {
    const assignment = getScenarioEmployee(scenario, employee.id);
    if (!assignment) return null;
    const daily = workedMinutes(scenario.start, scenario.end, scenario.breakMinutes);
    if (daily === null) return null;
    const cycleWeeks = Math.max(1, Number(scenario.cycleWeeks || 1));
    const days = Array.from({ length: cycleWeeks }, (_, index) => assignmentDays(assignment, index).length).reduce((sum, value) => sum + value, 0);
    return (daily * days) / cycleWeeks / 60;
  }

  function hoursText(hours) { return hours === null ? 'Incompleta' : `${formatNumber(hours, 2)} h/sem.`; }

  function renderDashboard(company) {
    if (!company) return renderNoCompany();
    const employees = companyEmployees();
    const scenarios = companyScenarios();
    const tasks = companyTasks();
    const pending = tasks.filter((task) => !['done', 'na'].includes(task.status)).length;
    const scenario = currentScenarioForCompany();
    const alerts = scenario ? getScenarioAlerts(company, scenario) : [];
    const coverageAlerts = alerts.filter((alert) => alert.type === 'coverage').length;
    const draftCount = scenarios.filter((item) => item.status === 'draft').length;
    const approvedCount = scenarios.filter((item) => item.status === 'approved').length;
    const archivedCount = scenarios.filter((item) => item.status === 'archived').length;
    const doneTasks = tasks.filter((task) => ['done', 'na'].includes(task.status)).length;
    const progress = tasks.length ? Math.round((doneTasks / tasks.length) * 100) : 0;
    const alertsHtml = alerts.length ? alerts.slice(0, 3).map((alert) => `<div class="alert-card ${alert.level === 'info' ? 'info' : ''}"><span class="alert-symbol">${alert.level === 'info' ? 'i' : '!'}</span><div><div class="alert-title">${esc(alert.title)}</div><div class="alert-detail">${esc(alert.detail)}</div></div></div>`).join('') : `<div class="alert-card info"><span class="alert-symbol">✓</span><div><div class="alert-title">Sem alertas de cobertura calculados</div><div class="alert-detail">Revise os parâmetros da empresa e os dias de operação antes de usar esta leitura.</div></div></div>`;
    return `${pageHeading('VISÃO GERAL', 'Painel inicial', `Resumo de ${company.name} e do planejamento em andamento.`, `<button class="btn btn-secondary" data-action="new-employee" ${canEdit() ? '' : 'disabled'}>＋ Empregado</button><button class="btn btn-primary" data-action="new-scenario" ${canEdit() ? '' : 'disabled'}>＋ Criar cenário</button>`)}
      <div class="company-overview"><div class="company-monogram">${esc(company.name.slice(0, 2).toUpperCase())}</div><div class="company-overview-copy"><strong>${esc(company.name)}</strong><span>${esc(company.business || 'Atividade não informada')} · ${esc(company.location || 'Localidade não informada')} · ${employees.length} empregados cadastrados</span></div><span class="overview-pill">Empresa selecionada</span></div>
      <div class="grid stats-grid">
        <div class="card stat-card"><div class="stat-top"><span class="stat-label">Empregados cadastrados</span><span class="stat-icon">♧</span></div><div class="stat-value">${employees.length}</div><div class="stat-note">Cadastro fictício desta empresa</div></div>
        <div class="card stat-card"><div class="stat-top"><span class="stat-label">Cenários em andamento</span><span class="stat-icon">▦</span></div><div class="stat-value">${draftCount}</div><div class="stat-note">${approvedCount} aprovados · ${archivedCount} arquivados</div></div>
        <div class="card stat-card"><div class="stat-top"><span class="stat-label">Pendências do checklist</span><span class="stat-icon">☷</span></div><div class="stat-value">${pending}</div><div class="stat-note ${pending === 0 ? 'positive' : ''}">${doneTasks} de ${tasks.length} concluídos ou não aplicáveis</div></div>
        <div class="card stat-card"><div class="stat-top"><span class="stat-label">Alertas de cobertura</span><span class="stat-icon">⌁</span></div><div class="stat-value">${coverageAlerts}</div><div class="stat-note">${scenario ? `Cenário: ${esc(scenario.name)}` : 'Crie um cenário para analisar'}</div></div>
      </div>
      <div class="grid dashboard-grid">
        <section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Cenários desta empresa</h2><span class="section-caption">Cada versão proposta permanece em rascunho até aprovação autorizada.</span></div><button class="btn btn-secondary btn-small" data-page="scenarios">Ver cenários →</button></div>
          ${scenarios.length ? `<div class="scenario-list">${scenarios.map((item) => `<div class="scenario-row"><div><div class="scenario-name">${esc(item.name)}</div><div class="scenario-sub">${esc(templateLabel(item.template))} · v${esc(item.version)}</div></div><div><span class="row-label">Vigência planejada</span><div class="row-value">${formatDate(item.effectiveDate)}</div></div><div class="scenario-hours"><span class="row-label">Funcionamento</span><div class="row-value">${esc(item.start)}–${esc(item.end)}</div></div><div>${badge(item.status)}</div><button class="icon-action" data-action="scenario-history" data-id="${esc(item.id)}" aria-label="Ver histórico">↗</button></div>`).join('')}</div>` : `<div class="inline-empty">Ainda não há cenários para esta empresa.</div>`}
          <div class="divider"></div><div class="progress-row"><span>Checklist de implantação</span><strong>${progress}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>
        </section>
        <section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Pontos para revisar</h2><span class="section-caption">Alertas baseados nos parâmetros visíveis.</span></div><button class="btn btn-quiet btn-small" data-page="analysis">Abrir diagnóstico →</button></div>
          <div class="alert-list">${alertsHtml}</div>
          ${!company.conventionStatus || company.conventionStatus === 'pending' ? `<div class="alert-card" style="margin-top:9px"><span class="alert-symbol">!</span><div><div class="alert-title">Regra coletiva pendente de revisão</div><div class="alert-detail">Nenhuma convenção ou acordo foi confirmado para esta demonstração. Resultados legais e de folha não estão validados.</div></div></div>` : ''}
          <div class="quick-actions"><button class="quick-action" data-action="new-employee" ${canEdit() ? '' : 'disabled'}><span>＋</span>Cadastrar empregado</button><button class="quick-action" data-action="new-scenario" ${canEdit() ? '' : 'disabled'}><span>▦</span>Montar cenário</button></div>
        </section>
      </div>
      <div class="grid two-column" style="margin-top:14px"><section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Próximas etapas</h2><span class="section-caption">Itens pendentes ou em andamento.</span></div><button class="btn btn-secondary btn-small" data-page="checklist">Abrir checklist →</button></div>
        ${tasks.filter((task) => !['done', 'na'].includes(task.status)).slice(0, 4).map((task) => `<div class="timeline-item"><span class="timeline-dot"></span><div class="timeline-copy"><strong>${esc(task.title)}</strong><span>${esc(task.phase)} · ${esc(task.owner || 'Sem responsável')}${task.due ? ` · Prazo ${formatDate(task.due)}` : ''}</span></div></div>`).join('') || '<div class="inline-empty">Sem pendências registradas.</div>'}</section>
        <section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Configuração da empresa</h2><span class="section-caption">Parâmetros usados na leitura de cobertura.</span></div><button class="btn btn-secondary btn-small" data-page="settings">Revisar →</button></div>
          <div class="form-grid"><div><div class="row-label">Dias de operação</div><div class="row-value" style="margin-top:4px">${esc(dayNames(company.operatingDays))}</div></div><div><div class="row-label">Horário de operação</div><div class="row-value" style="margin-top:4px">${esc(company.openTime)}–${esc(company.closeTime)}</div></div><div><div class="row-label">Postos simultâneos</div><div class="row-value" style="margin-top:4px">${esc(company.simultaneousPosts || 0)}</div></div><div><div class="row-label">Instrumento coletivo</div><div class="row-value" style="margin-top:4px">${esc(company.convention || 'Não configurado')}</div></div></div>
        </section></div>`;
  }

  function templateLabel(template) { return ({ '5x2': '5x2', '6x1': '6x1', '12x36': '12x36', custom: 'Personalizada' })[template] || template || 'Personalizada'; }

  function renderCompanies() {
    const rows = state.companies.map((company) => `<tr><td><div class="td-primary">${esc(company.name)}</div><div class="td-secondary">${esc(company.business || 'Atividade não informada')}</div></td><td>${esc(company.cnpj || '—')}</td><td>${esc(company.location || '—')}</td><td>${companyEmployees(company.id).length}</td><td>${companyScenarios(company.id).length}</td><td>${company.id === state.selectedCompanyId ? '<span class="badge badge-approved">Selecionada</span>' : '<button class="btn btn-secondary btn-small" data-action="select-company" data-id="' + esc(company.id) + '">Selecionar</button>'}</td><td><button class="icon-action" data-action="edit-company" data-id="${esc(company.id)}" aria-label="Editar parâmetros">✎</button></td></tr>`).join('');
    return `${pageHeading('CADASTROS', 'Empresas e unidades', 'Organize empresas, localidades e equipes para separar os dados no protótipo.', `<button class="btn btn-primary" data-action="new-company" ${canEdit() ? '' : 'disabled'}>＋ Nova empresa</button>`)}
      <div class="callout warning" style="margin-bottom:13px">Os registros são filtrados por empresa no navegador. Este protótipo não oferece isolamento de locatários no servidor, login real ou controle de acesso seguro.</div>
      <section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Empresas cadastradas</h2><span class="section-caption">Selecione uma empresa para abrir seu painel, equipe e cenários.</span></div><span class="badge badge-info">${state.companies.length} ${state.companies.length === 1 ? 'empresa' : 'empresas'}</span></div>
        ${rows ? `<div class="table-wrap"><table><thead><tr><th>Empresa / atividade</th><th>CNPJ (demonstração)</th><th>Localidade</th><th>Empregados</th><th>Cenários</th><th>Contexto</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="inline-empty">Nenhuma empresa cadastrada.</div>'}
      </section>
      ${selectedCompany() ? `<section class="card card-pad" style="margin-top:14px"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Equipes e unidades de ${esc(selectedCompany().name)}</h2><span class="section-caption">Cadastre a estrutura atualizada em Parâmetros da empresa.</span></div><button class="btn btn-secondary btn-small" data-page="settings">Abrir parâmetros →</button></div><div class="form-grid"><div><div class="row-label">Unidades cadastradas</div><div class="row-value" style="margin-top:5px">${esc((selectedCompany().units || []).join(' · ') || 'Nenhuma')}</div></div><div><div class="row-label">Equipes cadastradas</div><div class="row-value" style="margin-top:5px">${esc((selectedCompany().teams || []).join(' · ') || 'Nenhuma')}</div></div></div></section>` : ''}`;
  }

  function renderEmployees() {
    const employees = companyEmployees().filter((employee) => {
      const query = employeeSearch.toLocaleLowerCase('pt-BR');
      return !query || [employee.name, employee.registration, employee.title, employee.team, employee.unit].some((value) => String(value || '').toLocaleLowerCase('pt-BR').includes(query));
    });
    const rows = employees.map((employee) => `<tr><td><div class="td-primary">${esc(employee.name)}</div><div class="td-secondary">${esc(employee.registration || 'Sem matrícula')}</div></td><td>${esc(employee.title || '—')}</td><td>${esc(employee.team || '—')}</td><td>${esc(employee.unit || '—')}</td><td>${esc(employee.payType || '—')}</td><td class="numeric">${employee.monthlySalary ? formatCurrency(employee.monthlySalary) : '—'}</td><td class="numeric"><div>${hoursText(currentHours(employee))}</div><div class="td-secondary">${formatNumber((workedMinutes(employee.currentStart, employee.currentEnd, employee.currentBreak) || 0) / 60, 2)} h/dia</div></td><td>${dayNames(employee.currentWorkDays)}</td><td><div class="table-actions"><button class="icon-action" data-action="edit-employee" data-id="${esc(employee.id)}" aria-label="Editar ${esc(employee.name)}" ${canEdit() ? '' : 'disabled'}>✎</button></div></td></tr>`).join('');
    return `${pageHeading('CADASTROS', 'Empregados', 'Registre a jornada atual e os dados operacionais mínimos para comparar cenários.', `<button class="btn btn-primary" data-action="new-employee" ${canEdit() ? '' : 'disabled'}>＋ Novo empregado</button>`)}
      <div class="callout warning" style="margin-bottom:13px">Use apenas dados fictícios neste protótipo. Matrícula, salário e jornada ficam no armazenamento local do navegador.</div>
      <section class="card card-pad"><div class="toolbar"><div class="search-wrap"><input class="input search-input" id="employeeSearch" value="${esc(employeeSearch)}" placeholder="Buscar por nome, matrícula, cargo ou equipe" aria-label="Buscar empregados" /></div><div class="toolbar-spacer"></div><button class="btn btn-secondary" data-action="employee-template">↓ Modelo CSV</button><button class="btn btn-secondary" data-action="employee-export" ${companyEmployees().length ? '' : 'disabled'}>Exportar CSV</button><label class="btn btn-secondary" for="employeeImport">Importar CSV</label><input id="employeeImport" type="file" accept=".csv,text/csv" hidden ${canEdit() ? '' : 'disabled'} /></div>
      <div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Cadastro atual</h2><span class="section-caption">${employees.length} de ${companyEmployees().length} empregados exibidos · jornada atual sem presunções legais</span></div></div>
      ${rows ? `<div class="table-wrap"><table><thead><tr><th>Empregado</th><th>Cargo</th><th>Equipe</th><th>Unidade</th><th>Remuneração</th><th>Valor-base mensal</th><th>Jornada atual</th><th>Dias cadastrados</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty-state"><div class="empty-icon">♧</div><strong>${companyEmployees().length ? 'Nenhum resultado para esta busca' : 'Nenhum empregado cadastrado'}</strong><p>Cadastre manualmente ou importe um CSV para ver uma prévia e validar cada linha antes de confirmar.</p>${companyEmployees().length ? '' : `<button class="btn btn-primary" data-action="new-employee" ${canEdit() ? '' : 'disabled'}>＋ Cadastrar empregado</button>`}</div>`}
      </section>`;
  }

  function renderScenarios() {
    const scenarios = companyScenarios();
    const cards = scenarios.map((scenario) => {
      const approvals = scenario.approvals || [];
      const latestApproval = approvals[approvals.length - 1];
      const snapshotVersion = Number(scenario.rulesSnapshot?.version) || 0;
      const rulesOutdated = (Number(selectedCompany()?.ruleVersion) || 0) > snapshotVersion;
      const employees = companyEmployees();
      const avg = employees.length ? employees.map((employee) => scenarioHours(employee, scenario)).filter(Number.isFinite).reduce((sum, value, _, list) => sum + value / list.length, 0) : null;
      return `<article class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">${esc(scenario.name)}</h2><span class="section-caption">${esc(templateLabel(scenario.template))} · criado ${formatDate(scenario.createdAt?.slice(0, 10) || scenario.referenceDate)}</span></div>${badge(scenario.status)}</div>
        <div class="form-grid three"><div><div class="row-label">Vigência planejada</div><div class="row-value" style="margin-top:4px">${formatDate(scenario.effectiveDate)}</div></div><div><div class="row-label">Horas propostas (média)</div><div class="row-value" style="margin-top:4px">${avg === null ? '—' : `${formatNumber(avg, 2)} h/sem.`}</div></div><div><div class="row-label">Versão</div><div class="row-value" style="margin-top:4px">v${esc(scenario.version)}</div></div></div>
        ${latestApproval ? `<div class="callout" style="margin-top:12px">Aprovado por ${esc(latestApproval.by)} em ${formatDateTime(latestApproval.at)} · registro de demonstração</div>` : `<div class="callout warning" style="margin-top:12px">Rascunho para análise. A aprovação fica registrada com usuário, data e versão.</div>`}
        <div class="divider"></div><div class="heading-actions"><button class="btn btn-secondary btn-small" data-action="open-schedule" data-id="${esc(scenario.id)}">▦ Abrir editor</button><button class="btn btn-secondary btn-small" data-action="open-analysis" data-id="${esc(scenario.id)}">Comparar</button><button class="btn btn-secondary btn-small" data-action="scenario-history" data-id="${esc(scenario.id)}">Histórico</button>${scenario.status === 'draft' && rulesOutdated ? `<button class="btn btn-secondary btn-small" data-action="refresh-scenario-rules" data-id="${esc(scenario.id)}" ${canAdmin() ? '' : 'disabled'}>Atualizar premissas</button>` : ''}${scenario.status === 'draft' ? `<button class="btn btn-primary btn-small" data-action="approve-scenario" data-id="${esc(scenario.id)}" ${canApprove() ? '' : 'disabled'}>Aprovar</button>` : scenario.status === 'approved' ? `<button class="btn btn-secondary btn-small" data-action="archive-scenario" data-id="${esc(scenario.id)}" ${canAdmin() ? '' : 'disabled'}>Arquivar</button>` : ''}</div>
      </article>`;
    }).join('');
    return `${pageHeading('ANÁLISE DE ALTERNATIVAS', 'Cenários de escala', 'Crie versões isoladas dos dados atuais e compare antes de encaminhar uma aprovação.', `<button class="btn btn-primary" data-action="new-scenario" ${canEdit() ? '' : 'disabled'}>＋ Novo cenário</button>`)}
      <div class="callout" style="margin-bottom:14px">Um cenário aprovado registra o perfil, a data e a versão autorizada. A aprovação aqui é somente demonstrativa e não altera contratos, folha ou ponto.</div>
      ${cards ? `<div class="grid two-column">${cards}</div>` : `<div class="card"><div class="empty-state"><div class="empty-icon">▦</div><strong>Comece por um cenário</strong><p>Escolha 5x2, 6x1, 12x36 ou uma escala personalizada. O modelo serve como ponto de partida editável.</p><button class="btn btn-primary" data-action="new-scenario" ${canEdit() ? '' : 'disabled'}>＋ Criar cenário</button></div></div>`}`;
  }

  function renderSchedule() {
    const scenarios = companyScenarios();
    if (!scenarios.length) return `${pageHeading('ESCALAS', 'Editor de escala', 'Configure dias de trabalho, folgas, horários e intervalos.', '')}<div class="card"><div class="empty-state"><div class="empty-icon">▦</div><strong>Crie um cenário para editar a escala</strong><p>A configuração ficará separada do cadastro original de empregados.</p><button class="btn btn-primary" data-action="new-scenario" ${canEdit() ? '' : 'disabled'}>＋ Criar cenário</button></div></div>`;
    const selectedId = selectedScenario()?.id;
    if (!scheduleDraft || scheduleDraft.id !== selectedId) scheduleDraft = clone(selectedScenario());
    const scenario = scheduleDraft;
    const appliedScenario = selectedScenario();
    const scheduleRules = scenarioRuleSnapshot(selectedCompany(), scenario);
    const locked = !canEdit() || scenario.status !== 'draft';
    const employees = companyEmployees();
    const weekOptions = [1, 2, 4].map((count) => `<option value="${count}" ${Number(scenario.cycleWeeks) === count ? 'selected' : ''}>${count === 1 ? 'Semana' : count === 4 ? 'Mês / ciclo de 4 semanas' : 'Ciclo de 2 semanas'}</option>`).join('');
    const dayHeader = DAY_NAMES.filter((day) => MONDAY_ORDER.includes(day.day)).map((day) => `<th class="day-head">${day.short}</th>`).join('');
    const bodyRows = employees.map((employee) => {
      ensureAssignment(scenario, employee.id);
      const rows = Array.from({ length: Number(scenario.cycleWeeks || 1) }, (_, weekIndex) => {
        const assignment = ensureAssignment(scenario, employee.id);
        const workDays = assignmentDays(assignment, weekIndex);
        const dayCells = MONDAY_ORDER.map((day) => {
          const isWorking = workDays.includes(day);
          return `<td class="schedule-cell"><label class="day-cell ${isWorking ? 'work' : 'rest'}" title="${esc(employee.name)} · ${DAY_NAMES.find((item) => item.day === day)?.full} · ${isWorking ? 'trabalho' : 'descanso'}"><input type="checkbox" data-assignment-day data-employee="${esc(employee.id)}" data-week="${weekIndex}" data-day="${day}" ${isWorking ? 'checked' : ''} ${locked ? 'disabled' : ''} aria-label="${esc(employee.name)} · ${DAY_NAMES.find((item) => item.day === day)?.full}" /><span class="day-state">${isWorking ? 'Trabalho' : 'Folga'}</span>${isWorking ? `<span class="day-time">${esc(scenario.start)}–${esc(scenario.end)}</span>` : ''}</label></td>`;
        }).join('');
        const weekHeader = scenario.cycleWeeks > 1 ? `<tr class="cycle-week-header"><td colspan="8">Semana ${weekIndex + 1} do ciclo</td></tr>` : '';
        return `${weekHeader}<tr><td><div class="td-primary">${esc(employee.name)}</div><div class="td-secondary">${esc(employee.team || 'Sem equipe')} · ${hoursText(scenarioHours(employee, scenario))}</div><label class="break-time-label">Intervalo <input class="break-time-input" type="time" data-assignment-break="${esc(employee.id)}" value="${esc(assignment.breakStart || scenario.breakStart || '')}" ${locked ? 'disabled' : ''} aria-label="Início do intervalo para ${esc(employee.name)} na semana ${weekIndex + 1}" /></label></td>${dayCells}</tr>`;
      }).join('');
      return rows;
    }).join('');
    const dirty = scheduleDraftDirty(scenario);
    const configFields = `
      <div class="field"><label for="scenarioStart">Entrada</label><input class="input" id="scenarioStart" type="time" data-schedule-field="start" value="${esc(scenario.start)}" ${locked ? 'disabled' : ''} /></div>
      <div class="field"><label for="scenarioEnd">Saída</label><input class="input" id="scenarioEnd" type="time" data-schedule-field="end" value="${esc(scenario.end)}" ${locked ? 'disabled' : ''} /></div>
      <div class="field"><label for="scenarioBreak">Intervalo (minutos)</label><input class="input" id="scenarioBreak" type="number" min="0" max="720" step="5" data-schedule-field="breakMinutes" value="${esc(scenario.breakMinutes)}" ${locked ? 'disabled' : ''} /></div>
      <div class="field"><label for="scenarioCoverage">Postos simultâneos necessários</label><input class="input" id="scenarioCoverage" type="number" min="0" max="500" step="1" data-schedule-field="requiredCoverage" value="${esc(scenario.requiredCoverage)}" ${locked ? 'disabled' : ''} /></div>`;
    return `${pageHeading('EDITOR DE ESCALAS', 'Grade de trabalho e descanso', 'Ajuste cada empregado e semana do ciclo. O intervalo é exibido separadamente das horas trabalhadas.', `<button class="btn btn-secondary" data-action="reset-schedule-draft" ${locked ? 'disabled' : ''}>Descartar ajustes</button><button class="btn btn-primary" data-action="save-schedule" ${locked || !dirty ? 'disabled' : ''}>Salvar ajustes</button>`)}
      <div class="scenario-toolbar"><span class="scenario-label">CENÁRIO</span><select class="select" id="scheduleScenarioSelect" aria-label="Selecionar cenário">${scenarios.map((item) => `<option value="${esc(item.id)}" ${item.id === selectedId ? 'selected' : ''}>${esc(item.name)} · ${item.status === 'draft' ? 'rascunho' : item.status === 'approved' ? 'aprovado' : 'arquivado'}</option>`).join('')}</select><span class="scenario-label">CICLO</span><select class="select" id="cycleWeeks" data-schedule-cycle ${locked ? 'disabled' : ''}>${weekOptions}</select><span class="toolbar-spacer"></span><div class="schedule-legend"><span><i class="legend-dot"></i>Trabalho</span><span><i class="legend-dot rest"></i>Descanso</span></div></div>
      <div class="grid two-column" style="margin-bottom:14px"><section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Parâmetros do turno</h2><span class="section-caption">Tempo líquido = saída − entrada − intervalo.</span></div>${badge(scenario.status)}</div><div class="form-grid">${configFields}</div><div class="schedule-meta" style="margin-top:12px"><span>Horas líquidas por dia <strong>${formatNumber((workedMinutes(scenario.start, scenario.end, scenario.breakMinutes) || 0) / 60, 2)} h</strong></span><span>Dias por empregado são editáveis na grade</span></div>${scenario.status !== 'draft' ? `<div class="callout warning" style="margin-top:9px">Versões aprovadas ou arquivadas são somente para consulta. Crie outro cenário para propor alterações.</div>` : ''}</section>
        <section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Premissas da grade</h2><span class="section-caption">A grade considera dias e horários de funcionamento da empresa.</span></div></div><div class="form-grid"><div><div class="row-label">Funcionamento</div><div class="row-value" style="margin-top:4px">${esc(dayNames(selectedCompany().operatingDays))}<br />${esc(selectedCompany().openTime)}–${esc(selectedCompany().closeTime)}</div></div><div><div class="row-label">Cobertura mínima por hora</div><div class="row-value" style="margin-top:4px">${esc(scenario.requiredCoverage)} posto(s)</div></div><div><div class="row-label">Ciclo</div><div class="row-value" style="margin-top:4px">${scenario.cycleWeeks === 4 ? 'Mês / 4 semanas' : `${scenario.cycleWeeks} ${scenario.cycleWeeks === 1 ? 'semana' : 'semanas'}`}</div></div><div><div class="row-label">Regra coletiva no cenário</div><div class="row-value" style="margin-top:4px">${scheduleRules.convention.status === 'confirmed' ? esc(scheduleRules.convention.id || 'Revisada') : 'Pendente de revisão'} · v${scheduleRules.version}</div></div><div><div class="row-label">Feriados</div><div class="row-value" style="margin-top:4px">${scheduleRules.holidays?.dates?.length ? esc(scheduleRules.holidays.dates.join(', ')) : 'Sem datas cadastradas'} · ${scheduleRules.holidays?.treatment === 'normal' ? 'padrão semanal' : esc(scheduleRules.holidays?.treatment || 'revisão pendente')}</div></div></div></section></div>
      <div class="callout warning" id="scheduleDirtyWarning" style="margin-bottom:12px" ${dirty ? '' : 'hidden'}>Há ajustes sem salvar. A cobertura e o diagnóstico continuam calculados sobre a versão aplicada.</div>
      <section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Grade por empregado</h2><span class="section-caption">${employees.length} empregados · ${scenario.cycleWeeks}-semana(s) · equipe mostrada em cada linha</span></div><button class="btn btn-secondary btn-small" data-action="open-analysis">Ver cobertura →</button></div>
        ${employees.length ? `<div class="table-wrap"><table class="schedule-table"><thead><tr><th>Empregado / equipe</th>${dayHeader}</tr></thead><tbody>${bodyRows}</tbody></table></div>` : '<div class="inline-empty">Cadastre empregados para editar uma grade.</div>'}
        <div class="schedule-note"><strong>Interpretação:</strong><span>“Trabalho” indica o dia atribuído no ciclo; “Folga” indica descanso planejado. A duração do intervalo não compõe horas trabalhadas. O editor não valida obrigações legais ou acordos coletivos.</span></div>
      </section>`;
  }

  function scheduleDraftDirty(draft) {
    if (!draft || draft.id !== selectedScenario()?.id) return false;
    return JSON.stringify(draft) !== JSON.stringify(selectedScenario());
  }

  function coverageForDay(company, scenario, day, weekIndex = 0) {
    const open = timeMinutes(company.openTime);
    let close = timeMinutes(company.closeTime);
    if (open === null || close === null) return [];
    if (close <= open) close += 1440;
    const values = [];
    const start = Math.floor(open / 60) * 60;
    for (let minute = start; minute < close; minute += 60) {
      const slotEnd = Math.min(minute + 60, close);
      let coverage = 0;
      for (const employee of companyEmployees(company.id)) {
        const assignment = getScenarioEmployee(scenario, employee.id);
        if (!assignment || !assignmentDays(assignment, weekIndex).includes(day)) continue;
        const shiftStart = timeMinutes(scenario.start);
        let shiftEnd = timeMinutes(scenario.end);
        if (shiftStart === null || shiftEnd === null) continue;
        if (shiftEnd <= shiftStart) shiftEnd += 1440;
        const breakDuration = Math.max(0, Number(scenario.breakMinutes) || 0);
        let breakStart = timeMinutes(assignment.breakStart || scenario.breakStart);
        if (breakDuration && breakStart !== null) {
          if (breakStart < shiftStart && shiftEnd > 1440) breakStart += 1440;
          const breakEnd = breakStart + breakDuration;
          if (breakStart < slotEnd && breakEnd > minute) continue;
        }
        if (shiftStart < slotEnd && shiftEnd > minute) coverage += 1;
      }
      values.push({ minute, label: minutesToTime(minute), coverage, required: Math.max(0, Number(scenario.requiredCoverage) || 0) });
    }
    return values;
  }

  function getScenarioAlerts(company, scenario) {
    const alerts = [];
    const rules = scenarioRuleSnapshot(company, scenario);
    const collective = rules.convention || {};
    const start = timeMinutes(scenario.start);
    const end = timeMinutes(scenario.end);
    if (start === null || end === null || start === end) {
      alerts.push({ type: 'hours', level: 'warning', title: 'Horários incompletos ou incompatíveis', detail: `Entrada ${scenario.start || 'vazia'} e saída ${scenario.end || 'vazia'} não formam um turno calculável.` });
      return alerts;
    }
    const breakMinutes = Number(scenario.breakMinutes);
    if (!Number.isFinite(breakMinutes) || breakMinutes < 0) alerts.push({ type: 'hours', level: 'warning', title: 'Intervalo precisa de revisão', detail: `Valor cadastrado: ${scenario.breakMinutes}. Informe minutos válidos para calcular horas líquidas.` });
    else if (breakMinutes === 0) alerts.push({ type: 'hours', level: 'warning', title: 'Intervalo não configurado', detail: 'O cenário está com intervalo de 0 minuto. Confirme o parâmetro aplicável antes de usar a simulação.' });
    if (breakMinutes > 0) {
      const shiftStart = timeMinutes(scenario.start); let shiftEnd = timeMinutes(scenario.end); const missingBreakStart = []; const invalidBreakStart = [];
      if (shiftStart !== null && shiftEnd !== null && shiftEnd <= shiftStart) shiftEnd += 1440;
      companyEmployees(company.id).forEach((employee) => {
        const assignment = getScenarioEmployee(scenario, employee.id);
        const intervalStart = timeMinutes(assignment?.breakStart || scenario.breakStart);
        if (intervalStart === null) missingBreakStart.push(employee);
        else {
          let alignedStart = intervalStart;
          if (shiftStart !== null && alignedStart < shiftStart && shiftEnd > 1440) alignedStart += 1440;
          if (shiftStart !== null && shiftEnd !== null && (alignedStart < shiftStart || alignedStart + breakMinutes > shiftEnd)) invalidBreakStart.push(employee);
        }
      });
      if (missingBreakStart.length) alerts.push({ type: 'hours', level: 'warning', title: `Início de intervalo não definido para ${missingBreakStart.length} empregado(s)`, detail: `${missingBreakStart.slice(0, 4).map((employee) => employee.name).join(', ')}${missingBreakStart.length > 4 ? ', …' : ''}. A cobertura pode não descontar corretamente esses intervalos.` });
      if (invalidBreakStart.length) alerts.push({ type: 'hours', level: 'warning', title: `Intervalo fora do turno para ${invalidBreakStart.length} empregado(s)`, detail: `${invalidBreakStart.slice(0, 4).map((employee) => employee.name).join(', ')}${invalidBreakStart.length > 4 ? ', …' : ''}. Turno ${scenario.start}–${scenario.end}; reposicione os inícios para que o intervalo caiba no turno.` });
    }
    if (!(company.operatingDays || []).length) alerts.push({ type: 'coverage', level: 'warning', title: 'Dias de funcionamento não configurados', detail: 'Selecione os dias de operação da empresa para calcular cobertura e dimensionamento.' });
    if (Number(scenario.requiredCoverage) <= 0) alerts.push({ type: 'coverage', level: 'warning', title: 'Cobertura mínima zerada', detail: 'Nenhum posto simultâneo foi exigido; configure a necessidade por horário antes de interpretar a grade.' });
    const operatingDays = (company.operatingDays || []).map(Number);
    const missing = [];
    for (const day of operatingDays) for (let weekIndex = 0; weekIndex < Math.max(1, Number(scenario.cycleWeeks) || 1); weekIndex += 1) {
      const slots = coverageForDay(company, scenario, day, weekIndex);
      for (const slot of slots) if (slot.coverage < slot.required) missing.push({ day, weekIndex, ...slot });
    }
    if (missing.length) {
      const dayTotals = new Map();
      missing.forEach((slot) => { const key = `${slot.day}-${slot.weekIndex}`; dayTotals.set(key, (dayTotals.get(key) || 0) + 1); });
      const summary = [...dayTotals.entries()].map(([key, count]) => { const [day, week] = key.split('-').map(Number); return `${DAY_NAMES.find((item) => item.day === day)?.short} sem. ${week + 1}: ${count} intervalo(s)`; }).join('; ');
      const worst = Math.min(...missing.map((slot) => slot.coverage));
      alerts.push({ type: 'coverage', level: 'warning', title: `Cobertura abaixo do mínimo em ${missing.length} intervalo(s)`, detail: `${summary}. Menor cobertura: ${worst} para ${scenario.requiredCoverage} posto(s) simultâneo(s). Confira dias e horário de cada empregado.` });
    }
    const employees = companyEmployees(company.id);
    const aboveContract = employees.filter((employee) => {
      const proposed = scenarioHours(employee, scenario);
      return proposed !== null && Number(employee.weeklyHours) > 0 && proposed > Number(employee.weeklyHours) + .01;
    });
    if (aboveContract.length) {
      const first = aboveContract.slice(0, 3).map((employee) => `${employee.name}: ${formatNumber(scenarioHours(employee, scenario), 2)} h propostas / ${formatNumber(employee.weeklyHours, 2)} h cadastradas`).join('; ');
      alerts.push({ type: 'hours', level: 'warning', title: `Jornada proposta excede o parâmetro cadastrado para ${aboveContract.length} empregado(s)`, detail: `${first}${aboveContract.length > 3 ? '; …' : ''}. A comparação é descritiva e não conclui conformidade legal.` });
    }
    if (collective.status !== 'confirmed') alerts.push({ type: 'rules', level: 'info', title: 'Regras aplicáveis ainda não revisadas', detail: `Regra da versão ${rules.version || 0} sem confirmação, fonte ou responsável. Não há cálculo legal, de DSR ou de reflexos neste cenário.` });
    else {
      const plannedDate = scenario.effectiveDate || scenario.referenceDate || todayISO();
      if (collective.start && plannedDate < collective.start) alerts.push({ type: 'rules', level: 'warning', title: 'Regra revisada ainda não está vigente na data planejada', detail: `Vigência cadastrada a partir de ${formatDate(collective.start)}; cenário previsto para ${formatDate(plannedDate)}. Confirme a abrangência antes de usar.` });
      if (collective.end && plannedDate > collective.end) alerts.push({ type: 'rules', level: 'warning', title: 'Regra cadastrada expira antes da data planejada', detail: `Vigência informada até ${formatDate(collective.end)}; cenário previsto para ${formatDate(plannedDate)}. Atualize a fonte e a revisão.` });
      if (!collective.source || !collective.reviewer || !collective.reviewedAt) alerts.push({ type: 'rules', level: 'warning', title: 'Revisão sem fonte ou responsável completo', detail: 'O registro exige identificação da fonte, responsável e data da última revisão.' });
    }
    if (Number(company.ruleVersion || 0) > Number(rules.version || 0)) alerts.push({ type: 'rules', level: 'info', title: 'A empresa tem parâmetros mais recentes que este cenário', detail: `O cenário usa a versão ${rules.version || 0}; a empresa está na versão ${company.ruleVersion}. Atualize conscientemente as premissas do rascunho.` });
    const holidays = rules.holidays || {};
    if (holidays.treatment && holidays.treatment !== 'normal' || (holidays.dates || []).length) alerts.push({ type: 'rules', level: 'info', title: 'Feriados requerem análise por data', detail: `Tratamento configurado: ${holidays.treatment || 'não definido'}${(holidays.dates || []).length ? ` · ${holidays.dates.join(', ')}` : ''}. A grade recorrente não aplica exceções de calendário automaticamente.` });
    const unassigned = companyEmployees(company.id).filter((employee) => !getScenarioEmployee(scenario, employee.id));
    if (unassigned.length) alerts.push({ type: 'hours', level: 'warning', title: `${unassigned.length} empregado(s) sem escala neste cenário`, detail: `${unassigned.slice(0, 4).map((employee) => employee.name).join(', ')}${unassigned.length > 4 ? ', …' : ''}. Abra o editor para definir os dias do ciclo.` });
    return alerts;
  }

  function coverageAggregate(company, scenario) {
    let openSlots = 0; let missingSlots = 0; let totalCoverage = 0; let minimum = Infinity;
    for (const day of company.operatingDays || []) {
      for (let weekIndex = 0; weekIndex < Math.max(1, Number(scenario.cycleWeeks) || 1); weekIndex += 1) for (const slot of coverageForDay(company, scenario, Number(day), weekIndex)) {
        openSlots += 1; totalCoverage += slot.coverage; minimum = Math.min(minimum, slot.coverage);
        if (slot.coverage < slot.required) missingSlots += 1;
      }
    }
    return { openSlots, missingSlots, average: openSlots ? totalCoverage / openSlots : 0, minimum: Number.isFinite(minimum) ? minimum : 0 };
  }

  function renderAnalysis() {
    const company = selectedCompany();
    const scenario = selectedScenario();
    if (!scenario) return `${pageHeading('ANÁLISE', 'Diagnóstico comparativo', 'Compare jornada cadastrada e proposta com as premissas visíveis.', '')}<div class="inline-empty">Crie um cenário para começar a comparação.</div>`;
    const scenarioRules = scenarioRuleSnapshot(company, scenario);
    const costRules = scenarioRules.costRules || {};
    const employees = companyEmployees();
    const alerts = getScenarioAlerts(company, scenario);
    const coverage = coverageAggregate(company, scenario);
    const totalCurrent = employees.map(currentHours).filter(Number.isFinite).reduce((sum, value) => sum + value, 0);
    const totalProposed = employees.map((employee) => scenarioHours(employee, scenario)).filter(Number.isFinite).reduce((sum, value) => sum + value, 0);
    const scheduleRows = employees.map((employee) => {
      const current = currentHours(employee); const proposed = scenarioHours(employee, scenario);
      const assignment = getScenarioEmployee(scenario, employee.id);
      const rests = MONDAY_ORDER.filter((day) => !assignmentDays(assignment, 0).includes(day));
      const diff = current === null || proposed === null ? null : proposed - current;
      return `<tr><td><div class="td-primary">${esc(employee.name)}</div><div class="td-secondary">${esc(employee.team || 'Sem equipe')}</div></td><td>${esc(templateLabel(scenario.template))}</td><td class="numeric">${hoursText(current)}</td><td class="numeric">${hoursText(proposed)}</td><td class="numeric">${diff === null ? '—' : `${diff > 0 ? '+' : ''}${formatNumber(diff, 2)} h`}</td><td>${dayNames(employee.currentWorkDays)}</td><td>${dayNames(rests)}</td></tr>`;
    }).join('');
    const teams = [...new Set(employees.map((employee) => employee.team || 'Sem equipe'))];
    const teamRows = teams.map((team) => {
      const people = employees.filter((employee) => (employee.team || 'Sem equipe') === team);
      const current = people.map(currentHours).filter(Number.isFinite).reduce((sum, value) => sum + value, 0);
      const proposalValues = people.map((employee) => scenarioHours(employee, scenario)).filter(Number.isFinite);
      const proposed = proposalValues.reduce((sum, value) => sum + value, 0);
      return `<tr><td class="td-primary">${esc(team)}</td><td>${people.length}</td><td class="numeric">${formatNumber(current, 2)} h</td><td class="numeric">${proposalValues.length ? `${formatNumber(proposed, 2)} h` : 'Pendente'}</td><td class="numeric">${proposalValues.length ? `${proposed - current > 0 ? '+' : ''}${formatNumber(proposed - current, 2)} h` : '—'}</td></tr>`;
    }).join('');
    const maxHours = Math.max(1, ...employees.flatMap((employee) => [currentHours(employee) || 0, scenarioHours(employee, scenario) || 0]));
    const bars = employees.map((employee) => {
      const current = currentHours(employee) || 0; const proposed = scenarioHours(employee, scenario) || 0;
      return `<div><div class="chart-row"><span class="chart-label" title="${esc(employee.name)}">${esc(employee.registration || employee.name.replace('Empregado fictício ', 'Emp. '))}</span><div class="bar-track"><div class="bar current" style="width:${Math.min(100, current / maxHours * 100)}%"></div></div><span class="bar-value">${formatNumber(current, 1)} h</span></div><div class="chart-row" style="margin-top:4px"><span class="chart-label">Proposta</span><div class="bar-track"><div class="bar proposed" style="width:${Math.min(100, proposed / maxHours * 100)}%"></div></div><span class="bar-value">${formatNumber(proposed, 1)} h</span></div></div>`;
    }).join('');
    const dayHead = coverageForDay(company, scenario, (company.operatingDays || [1])[0] ?? 1);
    const heatHead = dayHead.map((slot) => `<div class="heat-head">${esc(slot.label)}</div>`).join('');
    const cycleCount = Math.max(1, Number(scenario.cycleWeeks) || 1);
    const heatRows = MONDAY_ORDER.filter((day) => (company.operatingDays || []).includes(day)).map((day) => {
      const weeks = Array.from({ length: cycleCount }, (_, weekIndex) => coverageForDay(company, scenario, day, weekIndex));
      const slots = (weeks[0] || []).map((slot, index) => ({ ...slot, coverage: Math.min(...weeks.map((week) => week[index]?.coverage ?? 0)) }));
      return `<div class="heatmap-row"><div class="heatmap-label">${DAY_NAMES.find((item) => item.day === day)?.short}</div>${slots.map((slot) => `<div class="heat-cell ${slot.coverage < slot.required ? 'low' : slot.coverage === slot.required ? 'mid' : ''}" title="${DAY_NAMES.find((item) => item.day === day)?.full} ${slot.label}: menor cobertura no ciclo ${slot.coverage} para ${slot.required} posto(s)">${slot.coverage}/${slot.required}</div>`).join('')}</div>`;
    }).join('');
    const cost = calculateCost(company, employees, scenario);
    const alertHtml = alerts.length ? alerts.map((alert) => `<div class="alert-card ${alert.level === 'info' ? 'info' : ''}"><span class="alert-symbol">${alert.level === 'info' ? 'i' : '!'}</span><div><div class="alert-title">${esc(alert.title)}</div><div class="alert-detail">${esc(alert.detail)}</div></div></div>`).join('') : `<div class="alert-card info"><span class="alert-symbol">✓</span><div><div class="alert-title">Nenhuma lacuna encontrada nos intervalos avaliados</div><div class="alert-detail">Leitura baseada nos dias e horários informados e na cobertura mínima configurada.</div></div></div>`;
    return `${pageHeading('COMPARAÇÃO', 'Diagnóstico atual × proposta', `Leitura de ${scenario.name}. Valores operacionais; valide regras e instrumentos aplicáveis.`, `<select class="select" id="analysisScenarioSelect" aria-label="Selecionar cenário">${companyScenarios().map((item) => `<option value="${esc(item.id)}" ${item.id === scenario.id ? 'selected' : ''}>${esc(item.name)} · v${item.version}</option>`).join('')}</select><button class="btn btn-secondary" data-action="export-scenario">↓ Exportar CSV</button>`)}
      <div class="grid stats-grid"><div class="card stat-card"><div class="stat-top"><span class="stat-label">Horas atuais somadas</span><span class="stat-icon">◷</span></div><div class="stat-value">${formatNumber(totalCurrent, 1)} h</div><div class="stat-note">${employees.length} empregado(s) · soma semanal cadastrada</div></div><div class="card stat-card"><div class="stat-top"><span class="stat-label">Horas propostas somadas</span><span class="stat-icon">⌁</span></div><div class="stat-value">${formatNumber(totalProposed, 1)} h</div><div class="stat-note">${employees.length} empregado(s) · média semanal no ciclo</div></div><div class="card stat-card"><div class="stat-top"><span class="stat-label">Intervalos com cobertura insuficiente</span><span class="stat-icon">!</span></div><div class="stat-value">${coverage.missingSlots}</div><div class="stat-note">De ${coverage.openSlots} períodos horários avaliados</div></div><div class="card stat-card"><div class="stat-top"><span class="stat-label">Menor cobertura encontrada</span><span class="stat-icon">♧</span></div><div class="stat-value">${coverage.minimum}</div><div class="stat-note">Mínimo configurado: ${scenario.requiredCoverage} posto(s)</div></div></div>
      <div class="grid two-column"><section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Cobertura por dia e horário</h2><span class="section-caption">Mostra a menor cobertura entre as ${cycleCount} semana(s) do ciclo.</span></div></div>
        ${coverage.openSlots ? `<div class="coverage-heatmap"><div class="heatmap-row"><div></div>${heatHead}</div>${heatRows}</div><div class="coverage-legend"><span><i class="swatch"></i>Acima do mínimo</span><span><i class="swatch" style="background:#fff7e7"></i>No mínimo</span><span><i class="swatch low"></i>Abaixo do mínimo</span></div>` : '<div class="inline-empty">Informe dias e horários de operação para calcular a cobertura.</div>'}
        <div class="divider"></div><div class="section-title" style="margin-bottom:10px">Horas por empregado</div><div class="chart-bars">${bars || '<div class="inline-empty">Cadastre empregados para comparar horas.</div>'}</div><div class="chart-key"><span><i></i>Jornada cadastrada</span><span><i class="proposed-key"></i>Proposta</span></div></section>
        <section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Alertas e premissas</h2><span class="section-caption">Dados que precisam de revisão nesta versão.</span></div></div><div class="alert-list">${alertHtml}</div><div class="divider"></div><div class="formula-box"><div class="formula-title">Horas líquidas por turno</div><div class="formula">(${esc(scenario.end)} − ${esc(scenario.start)}) − ${esc(scenario.breakMinutes)} min de intervalo</div><div class="formula-detail">= ${formatNumber((workedMinutes(scenario.start, scenario.end, scenario.breakMinutes) || 0) / 60, 2)} h por dia. Horas semanais são a média do número de dias no ciclo.</div></div><div class="callout warning" style="margin-top:10px">Premissas legais não configuradas: sem validação de limites, feriados, DSR, adicionais ou reflexos. A comparação não toma decisões de emprego.</div></section></div>
      <div class="grid two-column" style="margin-top:14px"><section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Comparação por empregado</h2><span class="section-caption">Dias de folga apresentados para a primeira semana do ciclo.</span></div></div>${scheduleRows ? `<div class="table-wrap"><table><thead><tr><th>Empregado / equipe</th><th>Cenário</th><th>Atual</th><th>Proposta</th><th>Variação</th><th>Dias atuais</th><th>Folgas propostas</th></tr></thead><tbody>${scheduleRows}</tbody></table></div>` : '<div class="inline-empty">Cadastre empregados para comparar.</div>'}</section>
        <section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Custos estimados</h2><span class="section-caption">Somente horas semanais acima do parâmetro cadastrado.</span></div></div>${cost.available ? `<div class="metric-large">${cost.partial ? 'Parcial · ' : ''}${formatCurrency(cost.amount)}</div><div class="metric-caption">Estimativa mensal adicional de horas · ${formatNumber(cost.hours, 2)} h/semana excedentes${cost.omitted ? ` · ${cost.omitted} empregado(s) sem dados suficientes` : ''}</div><div class="formula-box" style="margin-top:13px"><div class="formula-title">Método aplicado · premissas do cenário v${scenarioRules.version || 0}</div><div class="formula">Excedente semanal × ${formatNumber(Number(costRules.weeksPerMonth), 2)} semanas × valor-hora × fator ${formatNumber(Number(costRules.overtimeMultiplier), 2)}</div><div class="formula-detail">Valor-hora = salário-base mensal ÷ ${formatNumber(Number(costRules.monthlyHoursDivisor), 2)}. Não inclui DSR, reflexos, adicionais variáveis ou encargos.</div></div><div class="callout warning" style="margin-top:10px">${cost.reviewed ? `Parâmetros revistos por ${esc(costRules.reviewer)} em ${formatDate(costRules.reviewedAt)} · fonte: ${esc(costRules.source)}.` : 'Parâmetros preenchidos, mas ainda sem revisão identificada. Use somente como estimativa parcial.'}${cost.partial ? ` ${cost.omitted} empregado(s) não entram no total porque falta salário-base ou escala.` : ''}</div></section></div>` : `<div class="metric-large">Parcial</div><div class="metric-caption">Estimativa de folha indisponível até preencher os parâmetros explícitos do cenário.</div><div class="callout warning" style="margin-top:13px">Faltam divisor mensal de horas, fator de horas adicionais, semanas médias por mês, fonte e responsável pela revisão. Configure os parâmetros e crie um novo cenário ou atualize a versão deste rascunho.</div><button class="btn btn-secondary btn-small" style="margin-top:12px" data-page="settings">Configurar custos →</button>`}</section></div>
      <section class="card card-pad" style="margin-top:14px"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Resumo por equipe</h2><span class="section-caption">Horas semanais agregadas e número de empregados com dados.</span></div></div>${teamRows ? `<div class="table-wrap"><table><thead><tr><th>Equipe</th><th>Empregados</th><th>Horas atuais somadas</th><th>Horas propostas</th><th>Variação</th></tr></thead><tbody>${teamRows}</tbody></table></div>` : '<div class="inline-empty">Sem empregados agrupados por equipe.</div>'}</section>`;
  }

  function calculateCost(company, employees, scenario) {
    const rules = scenarioRuleSnapshot(company, scenario).costRules || {};
    const values = [rules.monthlyHoursDivisor, rules.overtimeMultiplier, rules.weeksPerMonth].map(Number);
    const inputsValid = values.every((value) => Number.isFinite(value) && value > 0) && rules.source && rules.reviewer && rules.reviewedAt;
    if (!inputsValid) return { available: false, amount: 0, hours: 0 };
    let amount = 0; let hours = 0; let omitted = 0;
    employees.forEach((employee) => {
      const proposed = scenarioHours(employee, scenario);
      const contracted = Number(employee.weeklyHours);
      const salary = Number(employee.monthlySalary);
      if (!Number.isFinite(proposed) || !Number.isFinite(contracted) || contracted <= 0 || !Number.isFinite(salary) || salary <= 0) { omitted += 1; return; }
      const weeklyExtra = Math.max(0, proposed - contracted);
      hours += weeklyExtra;
      amount += weeklyExtra * values[2] * (salary / values[0]) * values[1];
    });
    return { available: true, amount, hours, omitted, partial: omitted > 0, reviewed: Boolean(rules.reviewedAt) };
  }

  function renderSizing() {
    const company = selectedCompany(); const scenario = selectedScenario();
    if (!scenario) return `${pageHeading('DIMENSIONAMENTO', 'Estimativa de equipe', 'Dimensione os postos com premissas de operação configuráveis.', '')}<div class="inline-empty">Crie um cenário para estimar a necessidade de equipe.</div>`;
    if (sizingDraftId !== scenario.id || !sizingDraft) { sizingDraftId = scenario.id; sizingDraft = clone(scenario.sizing || {}); }
    const employees = companyEmployees();
    const contractedAverage = employees.length ? employees.map((employee) => Number(employee.weeklyHours) || 0).reduce((sum, value) => sum + value, 0) / employees.length : 0;
    const weeklyHours = Number(sizingDraft.weeklyHours) || contractedAverage;
    const availability = Number(sizingDraft.availabilityPercent);
    const openStart = timeMinutes(company.openTime); let openEnd = timeMinutes(company.closeTime);
    if (openStart !== null && openEnd !== null && openEnd <= openStart) openEnd += 1440;
    const dailyOpenHours = openStart !== null && openEnd !== null ? (openEnd - openStart) / 60 : 0;
    const weeklyDemand = dailyOpenHours * (company.operatingDays || []).length * Math.max(0, Number(company.simultaneousPosts) || 0);
    const denominator = weeklyHours * availability / 100;
    const required = denominator > 0 ? Math.ceil(weeklyDemand / denominator) : null;
    const deficit = required === null ? null : Math.max(0, required - employees.length);
    const dirty = JSON.stringify(sizingDraft) !== JSON.stringify(scenario.sizing || {});
    const rows = MONDAY_ORDER.filter((day) => (company.operatingDays || []).includes(day)).map((day) => {
      const cycleSlots = Array.from({ length: Math.max(1, Number(scenario.cycleWeeks) || 1) }, (_, weekIndex) => coverageForDay(company, scenario, day, weekIndex));
      const slots = (cycleSlots[0] || []).map((slot, index) => ({ ...slot, coverage: Math.min(...cycleSlots.map((week) => week[index]?.coverage ?? 0)) }));
      const low = slots.filter((slot) => slot.coverage < slot.required).length;
      return `<tr><td>${DAY_NAMES.find((item) => item.day === day)?.full}</td><td>${esc(company.openTime)}–${esc(company.closeTime)}</td><td>${company.simultaneousPosts}</td><td>${slots.length ? Math.min(...slots.map((slot) => slot.coverage)) : 0}</td><td>${low ? `<span class="badge badge-danger">${low} lacuna(s)</span>` : '<span class="badge badge-approved">Sem lacuna</span>'}</td></tr>`;
    }).join('');
    return `${pageHeading('DIMENSIONAMENTO', 'Estimativa de equipe', 'Estime horas de cobertura e quadro equivalente sem recomendar uma solução única.', `<select class="select" id="sizingScenarioSelect" aria-label="Selecionar cenário">${companyScenarios().map((item) => `<option value="${esc(item.id)}" ${item.id === scenario.id ? 'selected' : ''}>${esc(item.name)}</option>`).join('')}</select><button class="btn btn-primary" data-action="save-sizing" ${!canEdit() || !dirty ? 'disabled' : ''}>Salvar premissas</button>`)}
      <div class="grid stats-grid"><div class="card stat-card"><div class="stat-top"><span class="stat-label">Horas de cobertura por semana</span><span class="stat-icon">◷</span></div><div class="stat-value">${formatNumber(weeklyDemand, 1)} h</div><div class="stat-note">${formatNumber(dailyOpenHours, 1)} h/dia × ${company.operatingDays.length} dias × ${company.simultaneousPosts} posto(s)</div></div><div class="card stat-card"><div class="stat-top"><span class="stat-label">Quadro equivalente estimado</span><span class="stat-icon">♧</span></div><div class="stat-value">${required === null ? '—' : required}</div><div class="stat-note">Arredondado para cima pelo método de horas</div></div><div class="card stat-card"><div class="stat-top"><span class="stat-label">Empregados cadastrados</span><span class="stat-icon">▤</span></div><div class="stat-value">${employees.length}</div><div class="stat-note">${deficit ? `${deficit} abaixo da estimativa agregada` : 'Quadro igual ou acima da estimativa agregada'}</div></div><div class="card stat-card"><div class="stat-top"><span class="stat-label">Lacunas horárias neste cenário</span><span class="stat-icon">!</span></div><div class="stat-value">${coverageAggregate(company, scenario).missingSlots}</div><div class="stat-note">Verifique distribuição por dia e turno</div></div></div>
      <div class="grid two-column"><section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Premissas editáveis</h2><span class="section-caption">Mudanças ficam no cenário selecionado depois de salvar.</span></div>${badge(scenario.status)}</div>
        <div class="form-grid"><div class="field"><label for="sizingWeeklyHours">Jornada semanal de referência por pessoa</label><input id="sizingWeeklyHours" class="input" type="number" min="1" max="168" step="0.5" data-sizing-field="weeklyHours" value="${esc(weeklyHours || '')}" ${canEdit() && scenario.status === 'draft' ? '' : 'disabled'} /><span class="field-hint">Padrão inicial derivado da média de jornada cadastrada (${formatNumber(contractedAverage, 2)} h). Pode ser editado.</span></div><div class="field"><label for="sizingAvailability">Disponibilidade estimada (%)</label><input id="sizingAvailability" class="input" type="number" min="1" max="100" step="1" data-sizing-field="availabilityPercent" value="${esc(sizingDraft.availabilityPercent ?? 100)}" ${canEdit() && scenario.status === 'draft' ? '' : 'disabled'} /><span class="field-hint">100% não reserva horas para ausências; ajuste a premissa se aplicável.</span></div></div>
        <div class="divider"></div><div class="form-grid three"><div><div class="row-label">Dias de operação</div><div class="row-value" style="margin-top:4px">${esc(dayNames(company.operatingDays))}</div></div><div><div class="row-label">Horário diário</div><div class="row-value" style="margin-top:4px">${esc(company.openTime)}–${esc(company.closeTime)}</div></div><div><div class="row-label">Postos simultâneos</div><div class="row-value" style="margin-top:4px">${company.simultaneousPosts}</div></div></div>
      </section><section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Fórmula e leitura</h2><span class="section-caption">Cálculo agregado de horas, sem distribuição automática de pessoas.</span></div></div>
        <div class="formula-box"><div class="formula-title">Quadro equivalente</div><div class="formula">arredondar para cima [ horas semanais de cobertura ÷ (${formatNumber(weeklyHours, 2)} h × ${formatNumber(availability, 1)}%) ]</div><div class="formula-detail">${formatNumber(weeklyDemand, 2)} h de demanda ÷ ${formatNumber(denominator, 2)} h disponíveis por pessoa = ${required === null ? 'indisponível' : `${formatNumber(weeklyDemand / denominator, 2)} → ${required} pessoa(s)`}.</div></div>
        <div class="callout" style="margin-top:11px">A estimativa assume que as horas individuais podem cobrir a demanda total. Ela não substitui análise por função, turno, intervalo, folgas, simultaneidade ou ausências específicas.</div><div class="callout warning" style="margin-top:9px">Compare quadro, horas extras e cobertura como alternativas com premissas próprias. O resultado não afirma que contratação ou hora extra seja a solução correta.</div>
      </section></div>
      <section class="card card-pad" style="margin-top:14px"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Déficit de cobertura por dia</h2><span class="section-caption">A grade horária detalhada usa a escala proposta aplicada.</span></div><button class="btn btn-secondary btn-small" data-action="open-schedule" data-id="${esc(scenario.id)}">Ajustar escala →</button></div>${rows ? `<div class="table-wrap"><table><thead><tr><th>Dia</th><th>Funcionamento</th><th>Postos requeridos</th><th>Menor cobertura</th><th>Intervalos</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="inline-empty">Configure os horários de operação da empresa.</div>'}</section>`;
  }

  function renderChecklist() {
    const tasks = companyTasks();
    const phaseFilter = $('#pageContent')?.dataset.phaseFilter || '';
    const filtered = tasks.filter((task) => !phaseFilter || task.phase === phaseFilter);
    const phases = [...new Set(tasks.map((task) => task.phase).filter(Boolean))];
    const rows = filtered.map((task) => {
      const scenario = state.scenarios.find((item) => item.id === task.scenarioId);
      return `<tr><td><div class="td-primary">${esc(task.title)}</div><div class="td-secondary">${esc(task.phase || 'Sem fase')}${scenario ? ` · ${esc(scenario.name)}` : ''}</div></td><td><span class="owner-pill">${esc(task.owner || 'Sem responsável')}</span></td><td>${task.due ? formatDate(task.due) : '—'}</td><td><select class="status-select" data-task-status="${esc(task.id)}" ${canEdit() ? '' : 'disabled'} aria-label="Estado de ${esc(task.title)}">${Object.entries(TASK_STATUS).map(([key, label]) => `<option value="${key}" ${task.status === key ? 'selected' : ''}>${label}</option>`).join('')}</select></td><td><span class="small-text muted">${esc(task.updatedBy || '—')}<br />${formatDateTime(task.updatedAt)}</span></td></tr>`;
    }).join('');
    const pending = tasks.filter((task) => !['done', 'na'].includes(task.status)).length;
    return `${pageHeading('IMPLANTAÇÃO', 'Checklist de implantação', 'Acompanhe tarefas por fase, cenário, responsável e prazo. Configure os itens conforme o projeto.', `<button class="btn btn-primary" data-action="new-task" ${canEdit() ? '' : 'disabled'}>＋ Nova tarefa</button>`)}
      <div class="grid stats-grid"><div class="card stat-card"><div class="stat-top"><span class="stat-label">Itens cadastrados</span><span class="stat-icon">☷</span></div><div class="stat-value">${tasks.length}</div><div class="stat-note">Configurados para esta empresa</div></div><div class="card stat-card"><div class="stat-top"><span class="stat-label">Pendentes</span><span class="stat-icon">◷</span></div><div class="stat-value">${pending}</div><div class="stat-note">Pendente ou em andamento</div></div><div class="card stat-card"><div class="stat-top"><span class="stat-label">Concluídos</span><span class="stat-icon">✓</span></div><div class="stat-value">${tasks.filter((task) => task.status === 'done').length}</div><div class="stat-note">Com registro de alteração</div></div><div class="card stat-card"><div class="stat-top"><span class="stat-label">Não aplicáveis</span><span class="stat-icon">—</span></div><div class="stat-value">${tasks.filter((task) => task.status === 'na').length}</div><div class="stat-note">Classificação feita pela equipe</div></div></div>
      <section class="card card-pad"><div class="toolbar"><span class="section-caption">Filtrar por fase</span><select class="select" id="taskPhaseFilter" aria-label="Filtrar por fase"><option value="">Todas as fases</option>${phases.map((phase) => `<option value="${esc(phase)}" ${phaseFilter === phase ? 'selected' : ''}>${esc(phase)}</option>`).join('')}</select><div class="toolbar-spacer"></div><span class="section-caption">Última atualização registrada por tarefa</span></div>
      ${rows ? `<div class="table-wrap"><table><thead><tr><th>Tarefa / fase / cenário</th><th>Responsável</th><th>Prazo</th><th>Estado</th><th>Atualizado por / quando</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty-state"><div class="empty-icon">☷</div><strong>${tasks.length ? 'Nenhum item nesta fase' : 'Checklist ainda vazio'}</strong><p>Inclua tarefas próprias para a empresa ou para o tipo de projeto. Itens não são apresentados como obrigações legais por padrão.</p><button class="btn btn-primary" data-action="new-task" ${canEdit() ? '' : 'disabled'}>＋ Adicionar tarefa</button></div>`}</section>
      <div class="callout warning" style="margin-top:13px">Tarefas são itens de acompanhamento configurados pela equipe. Nenhum item representa obrigação legal sem regra e fonte revisadas.</div>`;
  }

  function documentScenario() {
    const wanted = selectedDocScenario || selectedScenario()?.id || '';
    return companyScenarios().find((scenario) => scenario.id === wanted) || selectedScenario();
  }

  function documentEmployee() {
    return companyEmployees().find((employee) => employee.id === selectedDocEmployee) || null;
  }

  function documentEmployees() {
    return companyEmployees().filter((employee) => (!selectedDocTeam || employee.team === selectedDocTeam) && (!selectedDocEmployee || employee.id === selectedDocEmployee));
  }

  function documentTemplateText(company, type) {
    const configured = company?.documentTemplates?.[type];
    return String(configured || '').trim();
  }

  function applyDocumentTemplate(source, company, employee, scenario, generated) {
    const people = documentEmployees();
    const totalCurrent = people.map(currentHours).filter(Number.isFinite).reduce((sum, value) => sum + value, 0);
    const totalProposed = people.map((item) => scenarioHours(item, scenario)).filter(Number.isFinite).reduce((sum, value) => sum + value, 0);
    const assignment = employee ? getScenarioEmployee(scenario, employee.id) : null;
    const firstDays = assignmentDays(assignment || (people[0] ? getScenarioEmployee(scenario, people[0].id) : null), 0);
    const values = {
      empresa: company?.name || '[empresa ausente]', equipe: selectedDocTeam || 'Todas', quantidade_empregados: String(people.length),
      cenario: scenario?.name || '[cenário ausente]', versao: String(scenario?.version || '—'), data_geracao: generated,
      periodo: selectedDocFrom || selectedDocTo ? `${formatDate(selectedDocFrom)} a ${formatDate(selectedDocTo)} (padrão recorrente, não registro de ponto)` : 'Padrão recorrente do cenário',
      referencia: formatDate(scenario?.referenceDate), vigencia: formatDate(scenario?.effectiveDate),
      empregado: employee?.name || (selectedDocType === 'report' ? 'Todos os empregados selecionados' : '[empregado ausente]'),
      cargo: employee?.title || (selectedDocType === 'report' ? '—' : '[cargo ausente]'),
      jornada_atual: employee ? hoursText(currentHours(employee)) : `${formatNumber(totalCurrent, 2)} h/semana no grupo selecionado`,
      jornada_proposta: employee ? hoursText(scenarioHours(employee, scenario)) : `${formatNumber(totalProposed, 2)} h/semana no grupo selecionado`,
      entrada: scenario?.start || '—', saida: scenario?.end || '—', intervalo_minutos: String(scenario?.breakMinutes ?? '—'), inicio_intervalo: employee ? (getScenarioEmployee(scenario, employee.id)?.breakStart || scenario?.breakStart || '—') : (scenario?.breakStart || '—'),
      dias_trabalho: employee ? dayNames(firstDays) : (people.length ? 'conforme escala individual' : '—'),
      dias_folga: employee ? dayNames(MONDAY_ORDER.filter((day) => !firstDays.includes(day))) : (people.length ? 'conforme escala individual' : '—'),
    };
    return String(source || '').replace(/\{\{([a-z_]+)\}\}/gi, (match, key) => Object.prototype.hasOwnProperty.call(values, key.toLowerCase()) ? esc(values[key.toLowerCase()]) : esc(match));
  }

  function documentFieldsMissing(type, employee, scenario, company) {
    const missing = [];
    if (!scenario) missing.push('cenário');
    if (type !== 'report' && !employee) missing.push('empregado');
    if (type !== 'report' && employee && !employee.title) missing.push('cargo');
    if (type !== 'report' && !scenario?.effectiveDate) missing.push('data de vigência planejada');
    if (selectedDocFrom && selectedDocTo && selectedDocFrom > selectedDocTo) missing.push('período (início posterior ao fim)');
    const template = documentTemplateText(company, type);
    if (template.includes('{{empregado}}') && !employee && type === 'report') missing.push('empregado para o campo {{empregado}}');
    if (template.includes('{{cargo}}') && !employee?.title) missing.push('cargo para o modelo');
    if (template.includes('{{vigencia}}') && !scenario?.effectiveDate) missing.push('data de vigência planejada');
    if (template.includes('{{jornada_proposta}}') && scenario && employee && !Number.isFinite(scenarioHours(employee, scenario))) missing.push('escala proposta do empregado');
    const unsupported = [...template.matchAll(/\{\{([^}]+)\}\}/g)].map((match) => match[1]).filter((token) => !['empresa', 'empregado', 'cargo', 'jornada_atual', 'jornada_proposta', 'cenario', 'entrada', 'saida', 'intervalo_minutos', 'inicio_intervalo', 'vigencia', 'data_geracao', 'equipe', 'quantidade_empregados', 'periodo', 'referencia', 'versao', 'dias_trabalho', 'dias_folga'].includes(token));
    if (unsupported.length) missing.push(`campos do modelo sem correspondência: ${[...new Set(unsupported)].join(', ')}`);
    if (!company?.name) missing.push('empresa');
    return [...new Set(missing)];
  }

  function documentBody(type, company, employee, scenario) {
    if (!scenario) return '<p>Selecione ou crie um cenário para preencher a prévia.</p>';
    const generated = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' }).format(new Date());
    const template = documentTemplateText(company, type);
    if (template) {
      const titles = { report: 'Relatório de análise', communication: 'Comunicado', addendum: 'Minuta de aditivo' };
      return `<div class="doc-kicker">${esc(titles[type] || 'Documento')} · rascunho para revisão</div><h2>${esc(titles[type] || 'Documento')}</h2><div class="template-content">${applyDocumentTemplate(template, company, employee, scenario, generated).replace(/\r?\n/g, '<br />')}</div><div class="doc-signature">Responsável autorizado — revisão pendente</div>`;
    }
    const employeeName = employee?.name || '[selecione um empregado]';
    const role = employee?.title || '[cargo não cadastrado]';
    const current = employee ? hoursText(currentHours(employee)) : '[jornada atual não selecionada]';
    const proposed = employee ? hoursText(scenarioHours(employee, scenario)) : '[jornada proposta não selecionada]';
    if (type === 'communication') return `<div class="doc-kicker">Rascunho para revisão · ${esc(company.name)}</div><h2>Comunicado sobre planejamento de jornada</h2><p>À(ao) empregado(a) <strong>${esc(employeeName)}</strong>, ocupante do cargo de <strong>${esc(role)}</strong>.</p><p>A GCONT está apoiando a análise de alternativas de jornada e escala. Este documento apresenta uma <strong>proposta em avaliação</strong> e não altera contrato, folha de pagamento ou registro de ponto.</p><p>Jornada atualmente cadastrada: <strong>${esc(current)}</strong>. Jornada média da proposta “${esc(scenario.name)}”: <strong>${esc(proposed)}</strong>. Horário de referência: <strong>${esc(scenario.start)} às ${esc(scenario.end)}</strong>, com <strong>${esc(scenario.breakMinutes)} minutos</strong> de intervalo.</p><p>Data de vigência planejada: <strong>${formatDate(scenario.effectiveDate)}</strong>. A proposta permanece sujeita à revisão e aprovação da equipe responsável e dos instrumentos coletivos aplicáveis.</p><p>Emitido em ${esc(generated)} · Versão de cenário ${esc(scenario.version)}.</p><div class="doc-signature">Responsável autorizado — assinatura após revisão</div>`;
    if (type === 'addendum') return `<div class="doc-kicker">Minuta em rascunho · não produz efeitos</div><h2>Minuta para revisão de jornada</h2><p><strong>Empresa:</strong> ${esc(company.name)}<br /><strong>Empregado(a):</strong> ${esc(employeeName)}<br /><strong>Cargo:</strong> ${esc(role)}</p><p>Jornada atual cadastrada para análise: <strong>${esc(current)}</strong>. Alternativa proposta: <strong>${esc(proposed)}</strong>, no cenário “${esc(scenario.name)}”.</p><p>Horário de referência: <strong>${esc(scenario.start)}–${esc(scenario.end)}</strong>, intervalo cadastrado de <strong>${esc(scenario.breakMinutes)} minutos</strong>. Vigência planejada: <strong>${formatDate(scenario.effectiveDate)}</strong>.</p><p>Este texto é apenas uma prévia de trabalho. Os termos finais, a validade, as aprovações e a aplicação dependem da revisão da pessoa responsável e dos instrumentos aplicáveis.</p><p>Gerado em ${esc(generated)} · Cenário v${esc(scenario.version)}.</p><div class="doc-signature">Revisão e aprovação autorizada</div>`;
    const alerts = getScenarioAlerts(company, scenario);
    const coverage = coverageAggregate(company, scenario);
    const people = documentEmployees();
    const rules = scenarioRuleSnapshot(company, scenario);
    const currentHoursTotal = people.map(currentHours).filter(Number.isFinite).reduce((sum, value) => sum + value, 0);
    const proposedHoursTotal = people.map((item) => scenarioHours(item, scenario)).filter(Number.isFinite).reduce((sum, value) => sum + value, 0);
    const periodText = selectedDocFrom || selectedDocTo ? `Período do relatório: ${formatDate(selectedDocFrom)} a ${formatDate(selectedDocTo)}. O cenário é um padrão recorrente, não um registro diário de ponto.` : 'Período: padrão recorrente do cenário.';
    return `<div class="doc-kicker">Relatório estimado · rascunho para revisão</div><h2>Relatório de análise de jornada e escala</h2><p><strong>Empresa:</strong> ${esc(company.name)}<br /><strong>Localidade:</strong> ${esc(company.location || 'Não informada')}<br /><strong>Equipe:</strong> ${esc(selectedDocTeam || 'Todas')} · <strong>Empregados incluídos:</strong> ${people.length}<br /><strong>Cenário:</strong> ${esc(scenario.name)} · ${esc(templateLabel(scenario.template))} · versão ${esc(scenario.version)}<br /><strong>Gerado em:</strong> ${esc(generated)}<br /><strong>Referência:</strong> ${formatDate(scenario.referenceDate)} · <strong>Vigência planejada:</strong> ${formatDate(scenario.effectiveDate)}<br /><strong>${esc(periodText)}</strong></p><p><strong>Jornada atual total cadastrada:</strong> ${formatNumber(currentHoursTotal, 2)} h/semana. <strong>Jornada proposta total:</strong> ${formatNumber(proposedHoursTotal, 2)} h/semana.</p><p><strong>Parâmetros de operação:</strong> ${esc(dayNames(company.operatingDays))}, ${esc(company.openTime)}–${esc(company.closeTime)}, ${esc(company.simultaneousPosts)} posto(s) simultâneo(s). <strong>Cobertura insuficiente:</strong> ${coverage.missingSlots} de ${coverage.openSlots} intervalos horários avaliados.</p><p><strong>Alertas e premissas:</strong> ${alerts.length ? alerts.map((alert) => esc(alert.title)).join('; ') : 'Nenhuma lacuna operacional encontrada nos dados informados.'} ${rules.convention.status !== 'confirmed' ? 'Instrumento coletivo e regras legais permanecem pendentes de revisão.' : ''}</p><p>Horas de turno calculadas por saída menos entrada e intervalo. Dimensionamento e custos dependem dos parâmetros explícitos exibidos no sistema. Este documento apoia a análise e não aplica mudanças a contratos, folha ou ponto.</p><div class="doc-signature">Responsável autorizado — revisão pendente</div>`;
  }

  function renderDocuments() {
    const company = selectedCompany(); const scenario = documentScenario(); const employee = documentEmployee();
    const missing = documentFieldsMissing(selectedDocType, employee, scenario, company);
    const typeLabels = { report: 'Relatório de análise', communication: 'Comunicado', addendum: 'Minuta de aditivo' };
    const savedDocuments = (state.documents || []).filter((item) => item.companyId === company.id).slice(0, 10);
    const savedRows = savedDocuments.map((item) => {
      const baseScenario = state.scenarios.find((entry) => entry.id === item.scenarioId);
      const baseEmployee = state.employees.find((entry) => entry.id === item.employeeId);
      return `<tr><td><div class="td-primary">${esc(item.title)}</div><div class="td-secondary">${esc(baseEmployee?.name || 'Relatório da empresa')}</div></td><td>${esc(baseScenario?.name || 'Cenário arquivado')}</td><td>v${esc(item.scenarioVersion)}</td><td>${formatDateTime(item.generatedAt)}</td><td>${item.status === 'approved' ? '<span class="badge badge-approved">Aprovado</span>' : '<span class="badge badge-draft">Rascunho</span>'}</td><td><div class="table-actions"><button class="btn btn-secondary btn-small" data-action="view-document" data-id="${esc(item.id)}">Ver</button>${item.status === 'draft' ? `<button class="btn btn-primary btn-small" data-action="approve-document" data-id="${esc(item.id)}" ${canApprove() ? '' : 'disabled'}>Aprovar</button>` : ''}</div></td></tr>`;
    }).join('');
    return `${pageHeading('DOCUMENTOS', 'Prévia e exportação', 'Gere textos preenchidos para revisão e exporte relatórios CSV do cenário escolhido.', '')}
      <div class="grid two-column"><section class="card card-pad document-controls"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Configurar prévia</h2><span class="section-caption">Modelos de demonstração; revise o texto e os dados antes de usar.</span></div><span class="badge badge-draft">Rascunho</span></div>
        <div class="form-grid"><div class="field"><label for="documentType">Tipo de documento</label><select class="select" id="documentType">${Object.entries(typeLabels).map(([key, label]) => `<option value="${key}" ${selectedDocType === key ? 'selected' : ''}>${label}</option>`).join('')}</select></div><div class="field"><label for="documentScenario">Cenário base</label><select class="select" id="documentScenario">${companyScenarios().map((item) => `<option value="${esc(item.id)}" ${scenario?.id === item.id ? 'selected' : ''}>${esc(item.name)} · v${esc(item.version)}</option>`).join('') || '<option value="">Nenhum cenário</option>'}</select></div>
        <div class="field"><label for="documentTeam">Equipe</label><select class="select" id="documentTeam"><option value="">Todas as equipes</option>${[...new Set(companyEmployees().map((item) => item.team).filter(Boolean))].map((team) => `<option value="${esc(team)}" ${selectedDocTeam === team ? 'selected' : ''}>${esc(team)}</option>`).join('')}</select></div><div class="field"><label for="documentEmployee">Empregado (opcional em relatório)</label><select class="select" id="documentEmployee"><option value="">Todos da equipe</option>${companyEmployees().filter((item) => !selectedDocTeam || item.team === selectedDocTeam).map((item) => `<option value="${esc(item.id)}" ${item.id === selectedDocEmployee ? 'selected' : ''}>${esc(item.name)} · ${esc(item.title || 'cargo não informado')}</option>`).join('')}</select></div>
        <div class="field"><label for="documentFrom">Início do período do relatório</label><input class="input" id="documentFrom" type="date" value="${esc(selectedDocFrom)}" /></div><div class="field"><label for="documentTo">Fim do período do relatório</label><input class="input" id="documentTo" type="date" value="${esc(selectedDocTo)}" /></div></div>
        <div class="field" style="margin-top:13px"><label for="documentTemplateText">Modelo de texto desta empresa</label><textarea class="textarea template-editor" id="documentTemplateText" rows="8" ${canEdit() ? '' : 'disabled'}>${esc(documentTemplateText(company, selectedDocType) || DEFAULT_DOCUMENT_TEMPLATES[selectedDocType])}</textarea><span class="field-hint">Campos: {{empresa}}, {{empregado}}, {{cargo}}, {{jornada_atual}}, {{jornada_proposta}}, {{cenario}}, {{entrada}}, {{saida}}, {{intervalo_minutos}}, {{inicio_intervalo}}, {{vigencia}}, {{data_geracao}}, {{equipe}}, {{quantidade_empregados}}, {{periodo}}, {{referencia}}, {{versao}}, {{dias_trabalho}}, {{dias_folga}}.</span><button class="btn btn-secondary btn-small" style="margin-top:8px" data-action="save-doc-template" ${canEdit() ? '' : 'disabled'}>Salvar modelo para esta empresa</button></div>
        <div class="divider"></div><div class="${missing.length ? 'missing-fields' : 'missing-fields ok'}"><span>${missing.length ? '!' : '✓'}</span><span>${missing.length ? `Campos pendentes: ${missing.map(esc).join(', ')}. Complete os cadastros e revise a prévia.` : 'Campos básicos preenchidos. A revisão e aprovação ainda são necessárias.'}</span></div>
        <div class="heading-actions" style="margin-top:13px"><button class="btn btn-secondary" data-action="save-doc-draft" ${scenario ? '' : 'disabled'}>Registrar prévia no histórico</button><button class="btn btn-primary" data-action="print-document" ${scenario ? '' : 'disabled'}>Imprimir / salvar PDF</button></div>
        <div class="divider"></div><h3 class="section-title">Exportação de dados</h3><p class="section-caption" style="margin:5px 0 10px">O arquivo CSV inclui data de geração, empresa, cenário e versão de base.</p><button class="btn btn-secondary" data-action="export-scenario" ${scenario ? '' : 'disabled'}>↓ Exportar cenário em CSV</button></section>
        <section class="card document-preview" id="printableDocument"><div class="document-page">${documentBody(selectedDocType, company, employee, scenario)}</div></section></div>
      <section class="card card-pad" style="margin-top:14px"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Histórico de documentos</h2><span class="section-caption">Pré-vias permanecem como rascunho até aprovação por perfil autorizado.</span></div><span class="badge badge-info">${savedDocuments.length} registros</span></div>${savedRows ? `<div class="table-wrap"><table><thead><tr><th>Documento / empregado</th><th>Cenário-base</th><th>Versão</th><th>Gerado em</th><th>Estado</th><th>Ações</th></tr></thead><tbody>${savedRows}</tbody></table></div>` : '<div class="inline-empty">Nenhuma prévia registrada. Gere uma prévia para incluir no histórico desta empresa.</div>'}</section>
      <div class="callout warning" style="margin-top:13px">Os modelos não são aconselhamento ou documento jurídico final. Nenhum arquivo é enviado automaticamente a empregados, órgãos ou terceiros.</div>`;
  }

  function renderSettings() {
    const company = selectedCompany();
    if (!company) return `${pageHeading('CONFIGURAÇÃO', 'Parâmetros e auditoria', 'Configure as premissas usadas nas simulações e consulte alterações registradas.', '')}<div class="inline-empty">Selecione ou crie uma empresa para configurar parâmetros.</div>`;
    const collective = company.conventionStatus === 'confirmed';
    const rules = company.costRules || {};
    const days = DAY_NAMES.map((day) => `<label class="day-option"><input type="checkbox" name="operatingDays" value="${day.day}" ${(company.operatingDays || []).includes(day.day) ? 'checked' : ''} ${canAdmin() ? '' : 'disabled'} />${day.short}</label>`).join('');
    const audits = state.audit.filter((entry) => entry.companyId === company.id).slice(0, 15);
    const ruleHistory = company.ruleHistory || [];
    const auditRows = audits.map((entry) => `<div class="audit-row"><div class="audit-time">${formatDateTime(entry.at)}</div><div class="audit-event"><strong>${esc(entry.scope)}:</strong> ${esc(entry.detail)}</div><div class="audit-actor">${esc(entry.by)}</div></div>`).join('');
    return `${pageHeading('CONFIGURAÇÃO', 'Parâmetros e auditoria', `Premissas de ${company.name}. Regras são versionadas e exigem fonte e revisão identificadas.`, `<button class="btn btn-primary" data-action="save-company-settings" ${canAdmin() ? '' : 'disabled'}>Salvar parâmetros</button>`)}
      <div class="callout warning" style="margin-bottom:13px">O perfil selecionado é apenas uma simulação de interface. Permissões e dados não são protegidos por autenticação ou servidor neste protótipo.</div>
      <form id="companySettingsForm" class="grid two-column"><section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Empresa e operação</h2><span class="section-caption">Entradas usadas na análise de cobertura e no dimensionamento.</span></div></div><div class="form-grid"><div class="field"><label for="settingCompanyName">Nome</label><input class="input" id="settingCompanyName" name="name" value="${esc(company.name)}" ${canAdmin() ? '' : 'disabled'} required /></div><div class="field"><label for="settingCnpj">CNPJ</label><input class="input" id="settingCnpj" name="cnpj" value="${esc(company.cnpj)}" placeholder="00.000.000/0000-00" ${canAdmin() ? '' : 'disabled'} /></div><div class="field"><label for="settingBusiness">Atividade</label><input class="input" id="settingBusiness" name="business" value="${esc(company.business)}" ${canAdmin() ? '' : 'disabled'} /></div><div class="field"><label for="settingLocation">Localidade</label><input class="input" id="settingLocation" name="location" value="${esc(company.location)}" ${canAdmin() ? '' : 'disabled'} /></div><div class="field full"><label for="settingUnits">Unidades</label><input class="input" id="settingUnits" name="units" value="${esc((company.units || []).join(', '))}" ${canAdmin() ? '' : 'disabled'} /><span class="field-hint">Separe unidades por vírgula.</span></div><div class="field full"><label for="settingTeams">Equipes</label><input class="input" id="settingTeams" name="teams" value="${esc((company.teams || []).join(', '))}" ${canAdmin() ? '' : 'disabled'} /><span class="field-hint">Separe equipes por vírgula; empregados mantêm sua equipe atual até edição individual.</span></div><div class="field full"><span class="field-label">Dias de funcionamento</span><div class="check-row">${days}</div></div><div class="field"><label for="settingOpen">Abertura</label><input class="input" type="time" id="settingOpen" name="openTime" value="${esc(company.openTime)}" ${canAdmin() ? '' : 'disabled'} /></div><div class="field"><label for="settingClose">Fechamento</label><input class="input" type="time" id="settingClose" name="closeTime" value="${esc(company.closeTime)}" ${canAdmin() ? '' : 'disabled'} /></div><div class="field"><label for="settingPosts">Postos simultâneos</label><input class="input" type="number" min="0" step="1" id="settingPosts" name="simultaneousPosts" value="${esc(company.simultaneousPosts)}" ${canAdmin() ? '' : 'disabled'} /></div><div class="field"><label for="settingHolidayTreatment">Operação em feriados</label><select class="select" id="settingHolidayTreatment" name="holidayTreatment" ${canAdmin() ? '' : 'disabled'}><option value="normal" ${(company.holidayTreatment || 'normal') === 'normal' ? 'selected' : ''}>Segue o padrão semanal</option><option value="closed" ${company.holidayTreatment === 'closed' ? 'selected' : ''}>Fechado nas datas cadastradas</option><option value="manual" ${company.holidayTreatment === 'manual' ? 'selected' : ''}>Revisão específica por data</option></select></div><div class="field full"><label for="settingHolidayDates">Datas especiais / feriados (AAAA-MM-DD)</label><input class="input" id="settingHolidayDates" name="holidayDates" value="${esc((company.holidayDates || []).join(', '))}" placeholder="2026-12-25, 2027-01-01" ${canAdmin() ? '' : 'disabled'} /><span class="field-hint">Separe datas por vírgula. Nenhum calendário legal ou feriado é presumido; a grade semanal ainda não aplica exceções por data.</span></div></div></section>
      <div class="grid"><section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Instrumento coletivo e regras</h2><span class="section-caption">Não há aplicação automática de regra por categoria ou empresa.</span></div><span class="rule-status ${collective ? 'confirmed' : ''}">${collective ? 'Revisada' : 'Pendente de revisão'}</span></div><div class="form-grid"><div class="field full"><label for="settingConvention">Convenção ou acordo aplicável</label><input class="input" id="settingConvention" name="convention" value="${esc(company.convention)}" placeholder="Identificação do instrumento" ${canAdmin() ? '' : 'disabled'} /></div><div class="field"><label for="settingConventionStart">Início de vigência</label><input class="input" type="date" id="settingConventionStart" name="conventionStart" value="${esc(company.conventionStart)}" ${canAdmin() ? '' : 'disabled'} /></div><div class="field"><label for="settingConventionEnd">Fim de vigência</label><input class="input" type="date" id="settingConventionEnd" name="conventionEnd" value="${esc(company.conventionEnd)}" ${canAdmin() ? '' : 'disabled'} /></div><div class="field full"><label for="settingConventionSource">Fonte revisada / referência interna</label><input class="input" id="settingConventionSource" name="conventionSource" value="${esc(company.conventionSource)}" placeholder="Link, documento ou referência verificável" ${canAdmin() ? '' : 'disabled'} /></div><div class="field"><label for="settingConventionReviewer">Responsável pela revisão</label><input class="input" id="settingConventionReviewer" name="conventionReviewer" value="${esc(company.conventionReviewer)}" ${canAdmin() ? '' : 'disabled'} /></div><div class="field"><label for="collectiveReviewAction">Ação de revisão</label><select class="select" id="collectiveReviewAction" name="collectiveReviewAction" ${canAdmin() ? '' : 'disabled'}><option value="keep" selected>Manter estado atual</option><option value="confirm">Registrar revisão agora</option><option value="pending">Marcar como pendente</option></select></div></div><p class="field-hint" style="margin:10px 0 0">Alterações na identificação, vigência ou fonte tornam a regra pendente, a menos que uma nova revisão seja registrada.</p></section>
      <section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Parâmetros para estimativa de horas adicionais</h2><span class="section-caption">Necessários antes de exibir valor. Não inclui DSR, reflexos ou encargos.</span></div></div><div class="form-grid"><div class="field"><label for="costDivisor">Divisor mensal de horas</label><input class="input" type="number" min="1" step="0.01" id="costDivisor" name="monthlyHoursDivisor" value="${esc(rules.monthlyHoursDivisor)}" placeholder="A configurar" ${canAdmin() ? '' : 'disabled'} /></div><div class="field"><label for="costMultiplier">Fator de horas adicionais</label><input class="input" type="number" min="0.01" step="0.01" id="costMultiplier" name="overtimeMultiplier" value="${esc(rules.overtimeMultiplier)}" placeholder="A configurar" ${canAdmin() ? '' : 'disabled'} /></div><div class="field"><label for="costWeeks">Semanas médias por mês</label><input class="input" type="number" min="0.1" step="0.01" id="costWeeks" name="weeksPerMonth" value="${esc(rules.weeksPerMonth)}" placeholder="A configurar" ${canAdmin() ? '' : 'disabled'} /></div><div class="field full"><label for="costSource">Fonte / método validado</label><input class="input" id="costSource" name="costSource" value="${esc(rules.source)}" placeholder="Referência ou procedimento interno aprovado" ${canAdmin() ? '' : 'disabled'} /></div><div class="field"><label for="costReviewer">Responsável pela revisão</label><input class="input" id="costReviewer" name="costReviewer" value="${esc(rules.reviewer)}" ${canAdmin() ? '' : 'disabled'} /></div><div class="field"><label for="costReviewAction">Ação de revisão</label><select class="select" id="costReviewAction" name="costReviewAction" ${canAdmin() ? '' : 'disabled'}><option value="keep" selected>Manter estado atual</option><option value="confirm">Registrar revisão agora</option><option value="pending">Marcar como pendente</option></select></div></div><p class="field-hint" style="margin:10px 0 0">Alterações nos valores, fonte ou responsável limpam a revisão, a menos que uma nova revisão seja registrada. Cálculo: excedente semanal × semanas médias × (salário mensal ÷ divisor) × fator.</p></section></div></form>
      <div class="callout" style="margin-top:12px">Instrumento da empresa: ${esc(company.convention || 'não configurado')} · estado ${collective ? 'revisado' : 'pendente'} · fonte ${esc(company.conventionSource || 'não informada')} · última revisão ${formatDate(company.conventionReviewedAt)} · versão ${Number(company.ruleVersion) || 0}. Cenários guardam a versão própria dessas premissas.</div>
      <div class="grid two-column" style="margin-top:14px"><section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Histórico de regras da empresa</h2><span class="section-caption">Versões locais dos parâmetros confirmados.</span></div></div>${ruleHistory.length ? `<div class="audit-list">${[...ruleHistory].reverse().slice(0,8).map((entry) => `<div class="audit-row"><div class="audit-time">v${esc(entry.version)} · ${formatDateTime(entry.at)}</div><div class="audit-event">${esc(entry.summary)}<div class="td-secondary">${esc(entry.source || 'Sem fonte informada')} · ${esc(entry.by)}</div></div></div>`).join('')}</div>` : '<div class="inline-empty">Nenhuma revisão registrada. Regras não foram presumidas.</div>'}</section>
        <section class="card card-pad"><div class="card-heading"><div class="card-heading-copy"><h2 class="section-title">Trilha de auditoria</h2><span class="section-caption">Últimas alterações relevantes nesta empresa.</span></div><span class="badge badge-info">${audits.length} eventos</span></div>${auditRows ? `<div class="audit-list">${auditRows}</div>` : '<div class="inline-empty">Nenhuma alteração registrada.</div>'}<div class="callout warning" style="margin-top:10px">A auditoria é gravada no armazenamento local e pode ser editada pelo usuário do navegador. Não é uma trilha de auditoria de produção.</div></section></div>`;
  }

  function openModal(title, subtitle, body, footer = '', wide = false) {
    $('#modalRoot').innerHTML = `<div class="modal-backdrop" data-action="backdrop-close"><section class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><header class="modal-header"><div><h2 id="modalTitle">${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div><button class="modal-close" type="button" data-action="close-modal" aria-label="Fechar">×</button></header><div class="modal-body">${body}</div>${footer ? `<footer class="modal-footer">${footer}</footer>` : ''}</section></div>`;
    const first = $('input:not([type="hidden"]), select, button', $('#modalRoot'));
    first?.focus();
  }

  function closeModal() { $('#modalRoot').innerHTML = ''; pendingImport = null; }

  function dayCheckboxes(name, selected = [], disabled = false) {
    return DAY_NAMES.filter((day) => MONDAY_ORDER.includes(day.day)).map((day) => `<label class="day-option"><input type="checkbox" name="${esc(name)}" value="${day.day}" ${selected.includes(day.day) ? 'checked' : ''} ${disabled ? 'disabled' : ''} />${day.short}</label>`).join('');
  }

  function openCompanyModal(companyId = '') {
    const company = state.companies.find((item) => item.id === companyId);
    const body = `<form id="appModalForm" data-form="company"><input type="hidden" name="id" value="${esc(company?.id || '')}" /><div class="form-grid"><div class="field full"><label for="companyName">Nome da empresa</label><input class="input" id="companyName" name="name" value="${esc(company?.name || '')}" required maxlength="120" placeholder="Ex.: Empresa fictícia de demonstração" /></div><div class="field"><label for="companyCnpj">CNPJ</label><input class="input" id="companyCnpj" name="cnpj" value="${esc(company?.cnpj || '')}" placeholder="Opcional neste protótipo" /></div><div class="field"><label for="companyBusiness">Atividade</label><input class="input" id="companyBusiness" name="business" value="${esc(company?.business || '')}" /></div><div class="field full"><label for="companyLocation">Localidade</label><input class="input" id="companyLocation" name="location" value="${esc(company?.location || '')}" placeholder="Município, UF" /></div><div class="field full"><span class="field-hint">Depois de criar, ajuste horários, equipes, instrumento coletivo e cobertura em Parâmetros e auditoria. Não insira dados reais.</span></div></div></form>`;
    const footer = `<span class="footer-hint">Cadastro local, sem login real</span><button class="btn btn-secondary" type="button" data-action="close-modal">Cancelar</button><button class="btn btn-primary" type="submit" form="appModalForm">${company ? 'Salvar cadastro' : 'Criar empresa'}</button>`;
    openModal(company ? 'Editar empresa' : 'Nova empresa fictícia', 'Os dados ficam neste navegador e são separados pelo identificador da empresa.', body, footer);
  }

  function openEmployeeModal(employeeId = '') {
    const company = selectedCompany();
    const employee = state.employees.find((item) => item.id === employeeId);
    const body = `<form id="appModalForm" data-form="employee"><input type="hidden" name="id" value="${esc(employee?.id || '')}" />
      <div class="form-grid three"><div class="field"><label for="employeeRegistration">Matrícula</label><input class="input" id="employeeRegistration" name="registration" value="${esc(employee?.registration || '')}" maxlength="40" placeholder="Opcional" /></div><div class="field full" style="grid-column:span 2"><label for="employeeName">Nome de demonstração</label><input class="input" id="employeeName" name="name" value="${esc(employee?.name || '')}" required maxlength="100" placeholder="Colaborador fictício" /></div><div class="field"><label for="employeeTitle">Cargo</label><input class="input" id="employeeTitle" name="title" value="${esc(employee?.title || '')}" maxlength="80" /></div><div class="field"><label for="employeeTeam">Equipe</label><input class="input" id="employeeTeam" name="team" list="employeeTeams" value="${esc(employee?.team || '')}" /><datalist id="employeeTeams">${(company?.teams || []).map((team) => `<option value="${esc(team)}"></option>`).join('')}</datalist></div><div class="field"><label for="employeeUnit">Unidade</label><input class="input" id="employeeUnit" name="unit" list="employeeUnits" value="${esc(employee?.unit || '')}" /><datalist id="employeeUnits">${(company?.units || []).map((unit) => `<option value="${esc(unit)}"></option>`).join('')}</datalist></div><div class="field"><label for="employeePayType">Tipo de remuneração</label><select class="select" id="employeePayType" name="payType"><option ${!employee?.payType || employee.payType === 'Mensal' ? 'selected' : ''}>Mensal</option><option ${employee?.payType === 'Horista' ? 'selected' : ''}>Horista</option><option ${employee?.payType === 'Outro' ? 'selected' : ''}>Outro</option></select></div><div class="field"><label for="employeeSalary">Valor-base mensal (R$)</label><input class="input" id="employeeSalary" name="monthlySalary" type="number" min="0" step="0.01" value="${esc(employee?.monthlySalary ?? '')}" /></div><div class="field"><label for="employeeWeekly">Jornada semanal cadastrada (h)</label><input class="input" id="employeeWeekly" name="weeklyHours" type="number" min="0.5" max="168" step="0.5" value="${esc(employee?.weeklyHours ?? 44)}" required /></div><div class="field"><label for="employeeVariable">Média variável mensal (R$)</label><input class="input" id="employeeVariable" name="variableAverage" type="number" min="0" step="0.01" value="${esc(employee?.variableAverage ?? '')}" /><span class="field-hint">Dado informativo; não compõe cálculo automático.</span></div><div class="field"><label for="employeeAdditions">Adicionais / observação</label><input class="input" id="employeeAdditions" name="additions" value="${esc(employee?.additions || '')}" maxlength="160" placeholder="Descrição para revisão" /><span class="field-hint">Sem cálculo automático; configure premissas revisadas.</span></div><div class="field full"><span class="field-label">Dias trabalhados na jornada atual</span><div class="check-row">${dayCheckboxes('currentDays', employee?.currentWorkDays || [1, 2, 3, 4, 5, 6])}</div></div><div class="field"><label for="currentStart">Entrada atual</label><input class="input" id="currentStart" name="currentStart" type="time" value="${esc(employee?.currentStart || '08:00')}" required /></div><div class="field"><label for="currentEnd">Saída atual</label><input class="input" id="currentEnd" name="currentEnd" type="time" value="${esc(employee?.currentEnd || '16:20')}" required /></div><div class="field"><label for="currentBreak">Intervalo atual (minutos)</label><input class="input" id="currentBreak" name="currentBreak" type="number" min="0" max="720" step="5" value="${esc(employee?.currentBreak ?? 60)}" /></div><div class="field"><label for="currentBreakStart">Início do intervalo atual</label><input class="input" id="currentBreakStart" name="currentBreakStart" type="time" value="${esc(employee?.currentBreakStart || '12:00')}" /><span class="field-hint">Use o horário por empregado.</span></div></div><p class="field-hint" style="margin:12px 0 0">A jornada líquida é calculada como saída − entrada − intervalo. Campos variáveis não estão conectados à folha.</p></form>`;
    const footer = `<span class="footer-hint">Dados fictícios apenas</span><button class="btn btn-secondary" type="button" data-action="close-modal">Cancelar</button><button class="btn btn-primary" type="submit" form="appModalForm">${employee ? 'Salvar empregado' : 'Cadastrar empregado'}</button>`;
    openModal(employee ? 'Editar empregado' : 'Novo empregado', `Empresa: ${company?.name || '—'} · campos de demonstração`, body, footer, true);
  }

  function openScenarioModal() {
    const company = selectedCompany();
    const body = `<form id="appModalForm" data-form="scenario"><div class="form-grid"><div class="field full"><label for="scenarioName">Nome do cenário</label><input class="input" id="scenarioName" name="name" required maxlength="100" placeholder="Ex.: 5x2 · turnos alternados" /></div><div class="field"><label for="scenarioTemplate">Modelo inicial</label><select class="select" id="scenarioTemplate" name="template"><option value="5x2">5x2</option><option value="6x1">6x1</option><option value="12x36">12x36</option><option value="custom">Personalizada</option></select><span class="field-hint">Modelo editável, não uma regra aplicada.</span></div><div class="field"><label for="scenarioCycle">Ciclo de visualização</label><select class="select" id="scenarioCycle" name="cycleWeeks"><option value="1">1 semana</option><option value="2">2 semanas</option><option value="4">4 semanas</option></select></div><div class="field"><label for="scenarioRef">Data de referência</label><input class="input" id="scenarioRef" name="referenceDate" type="date" value="${todayISO()}" required /></div><div class="field"><label for="scenarioEffective">Vigência planejada</label><input class="input" id="scenarioEffective" name="effectiveDate" type="date" /></div><div class="field"><label for="scenarioStart">Entrada</label><input class="input" id="scenarioStart" name="start" type="time" value="${esc(company?.openTime || '08:00')}" required /></div><div class="field"><label for="scenarioEnd">Saída</label><input class="input" id="scenarioEnd" name="end" type="time" value="${esc(company?.closeTime || '17:00')}" required /></div><div class="field"><label for="scenarioBreak">Intervalo (minutos)</label><input class="input" id="scenarioBreak" name="breakMinutes" type="number" min="0" max="720" step="5" value="60" required /></div><div class="field"><label for="scenarioBreakStart">Início padrão do intervalo</label><input class="input" id="scenarioBreakStart" name="breakStart" type="time" value="12:00" required /><span class="field-hint">O editor permite ajustar por empregado.</span></div><div class="field"><label for="scenarioPosts">Postos simultâneos</label><input class="input" id="scenarioPosts" name="requiredCoverage" type="number" min="0" max="500" value="${esc(company?.simultaneousPosts ?? 1)}" required /></div><div class="field full"><div class="callout warning">O cenário será salvo como rascunho. Regras legais e instrumentos coletivos ficam pendentes até validação por pessoa autorizada.</div></div></div></form>`;
    const footer = `<span class="footer-hint">Não altera a jornada cadastrada</span><button class="btn btn-secondary" type="button" data-action="close-modal">Cancelar</button><button class="btn btn-primary" type="submit" form="appModalForm">Criar rascunho</button>`;
    openModal('Criar cenário de escala', 'Cada cenário guarda seus próprios parâmetros e resultados.', body, footer);
  }

  function openTaskModal() {
    const scenarios = companyScenarios();
    const body = `<form id="appModalForm" data-form="task"><div class="form-grid"><div class="field full"><label for="taskTitle">Tarefa</label><input class="input" id="taskTitle" name="title" required maxlength="160" placeholder="Descreva uma atividade de implantação" /></div><div class="field"><label for="taskPhase">Fase</label><input class="input" id="taskPhase" name="phase" required maxlength="80" list="taskPhases" placeholder="Ex.: Validação" /><datalist id="taskPhases">${[...new Set(companyTasks().map((task) => task.phase))].map((phase) => `<option value="${esc(phase)}"></option>`).join('')}</datalist></div><div class="field"><label for="taskScenario">Cenário relacionado</label><select class="select" id="taskScenario" name="scenarioId"><option value="">Sem cenário</option>${scenarios.map((scenario) => `<option value="${esc(scenario.id)}">${esc(scenario.name)}</option>`).join('')}</select></div><div class="field"><label for="taskOwner">Responsável</label><input class="input" id="taskOwner" name="owner" maxlength="100" /></div><div class="field"><label for="taskDue">Prazo</label><input class="input" id="taskDue" name="due" type="date" /></div><div class="field full"><label for="taskSource">Fonte / observação (opcional)</label><input class="input" id="taskSource" name="source" maxlength="200" /></div></div><p class="field-hint" style="margin:11px 0 0">A tarefa é configurável e não indica obrigação legal por si só.</p></form>`;
    const footer = `<span class="footer-hint">Registro local com responsável e prazo</span><button class="btn btn-secondary" type="button" data-action="close-modal">Cancelar</button><button class="btn btn-primary" type="submit" form="appModalForm">Adicionar tarefa</button>`;
    openModal('Nova tarefa de implantação', 'Defina fase, cenário, responsável e prazo.', body, footer);
  }

  function openRoleModal() {
    const descriptions = {
      viewer: 'Consulta painéis, cadastros e relatórios. Sem edição.', editor: 'Cria e altera cadastros, cenários e checklist. Não aprova cenários nem revisa parâmetros legais.',
      approver: 'Pode aprovar um rascunho e registrar versão, perfil e data. Não pode editar cadastros.', admin: 'Pode editar, aprovar e simular a revisão de parâmetros.',
    };
    const body = Object.entries(ROLE_LABELS).map(([key, label]) => `<label class="role-choice"><input type="radio" name="demoRole" value="${key}" ${state.role === key ? 'checked' : ''} /><span><strong>${label}</strong><span>${descriptions[key]}</span></span></label>`).join('') + `<div class="callout warning" style="margin-top:12px">Esta seleção só controla quais botões aparecem no protótipo. Ela não protege dados nem verifica a identidade de um usuário.</div>`;
    openModal('Perfil de demonstração', 'Use para explorar permissões de interface.', body, `<button class="btn btn-secondary" data-action="close-modal">Cancelar</button><button class="btn btn-primary" data-action="save-role">Aplicar perfil</button>`);
  }

  function openInfoModal() {
    const body = `<div class="callout warning">Este repositório não contém aplicação anterior, backend, identidade visual, autenticação ou ativos oficiais da GCONT. Esta entrega é um protótipo autônomo, sem proteção para dados reais.</div><div class="divider"></div><div class="form-grid"><div><div class="row-label">Persistência</div><div class="row-value" style="margin-top:4px">Armazenamento local deste navegador</div></div><div><div class="row-label">Identidade visual</div><div class="row-value" style="margin-top:4px">Cores provisórias · ativo oficial pendente</div></div><div><div class="row-label">Acesso</div><div class="row-value" style="margin-top:4px">Perfis simulados na interface</div></div><div><div class="row-label">Exportação</div><div class="row-value" style="margin-top:4px">CSV e impressão do navegador para PDF</div></div></div><div class="callout" style="margin-top:13px">Para implantação real, a GCONT precisa integrar o logo/paleta oficiais, autenticação, autorização no servidor, segregação por cliente, banco criptografado, retenção, auditoria imutável e processamento seguro de arquivos.</div>`;
    openModal('Sobre este protótipo', 'Jornadas e escalas · ambiente local de demonstração', body, `<button class="btn btn-danger btn-small" data-action="reset-demo">Restaurar dados fictícios</button><span class="footer-hint"></span><button class="btn btn-primary" data-action="close-modal">Entendi</button>`, true);
  }

  function openScenarioHistory(scenarioId) {
    const scenario = state.scenarios.find((item) => item.id === scenarioId);
    if (!scenario) return;
    const history = scenario.history || [];
    const approvals = scenario.approvals || [];
    const rows = history.slice().reverse().map((item) => `<div class="audit-row"><div class="audit-time">v${esc(item.version)}<br />${formatDateTime(item.at)}</div><div class="audit-event">${esc(item.summary)}</div><div class="audit-actor">${esc(item.by)}</div></div>`).join('');
    const approvalRows = approvals.slice().reverse().map((item) => `<div class="audit-row"><div class="audit-time">Aprovado<br />${formatDateTime(item.at)}</div><div class="audit-event">Versão ${esc(item.version)} aprovada para revisão do cenário.</div><div class="audit-actor">${esc(item.by)}</div></div>`).join('');
    openModal(`Histórico · ${scenario.name}`, 'Versões e registros de aprovação deste cenário.', `<div class="section-title" style="margin-bottom:9px">Histórico de versões</div><div class="audit-list">${rows || '<div class="inline-empty">Sem versões registradas.</div>'}</div><div class="divider"></div><div class="section-title" style="margin-bottom:9px">Aprovações</div><div class="audit-list">${approvalRows || '<div class="inline-empty">Este cenário ainda não foi aprovado.</div>'}</div><div class="callout warning" style="margin-top:12px">Histórico local de demonstração. Não substitui um registro transacional protegido.</div>`, `<button class="btn btn-primary" data-action="close-modal">Fechar</button>`, true);
  }

  function openSavedDocument(documentId) {
    const item = (state.documents || []).find((document) => document.id === documentId && document.companyId === state.selectedCompanyId);
    if (!item) return;
    const footer = `${item.status === 'draft' ? `<button class="btn btn-primary" data-action="approve-document" data-id="${esc(item.id)}" ${canApprove() ? '' : 'disabled'}>Aprovar documento</button>` : '<span class="badge badge-approved">Aprovado</span>'}<button class="btn btn-secondary" data-action="close-modal">Fechar</button>`;
    openModal(item.title, `Documento ${item.status === 'approved' ? 'aprovado' : 'em rascunho'} · gerado ${formatDateTime(item.generatedAt)} · cenário v${item.scenarioVersion}`, `<section class="document-preview"><div class="document-page">${item.content}</div></section>${item.status === 'approved' ? `<div class="callout" style="margin-top:10px">Aprovado por ${esc(item.approvedBy)} em ${formatDateTime(item.approvedAt)}.</div>` : '<div class="callout warning" style="margin-top:10px">Este documento continua como rascunho até revisão e aprovação.</div>'}`, footer, true);
  }

  function createScenario(values) {
    const company = selectedCompany();
    const employees = companyEmployees();
    const template = values.template || '5x2';
    const cycleWeeks = template === '12x36' ? Math.max(2, Number(values.cycleWeeks) || 2) : Math.max(1, Number(values.cycleWeeks) || 1);
    const start = values.start || company.openTime || '08:00';
    let end = values.end || company.closeTime || '17:00';
    if (template === '12x36' && start === (company.openTime || '08:00')) {
      end = minutesToTime(((timeMinutes(start) ?? 420) + 720) % 1440);
    }
    const grossSpan = (timeMinutes(end) ?? 0) <= (timeMinutes(start) ?? 0) ? (timeMinutes(end) ?? 0) + 1440 - (timeMinutes(start) ?? 0) : (timeMinutes(end) ?? 0) - (timeMinutes(start) ?? 0);
    const breakMinutes = Number(values.breakMinutes) || 0;
    const breakStart = values.breakStart || minutesToTime(((timeMinutes(start) ?? 0) + Math.max(0, Math.floor((grossSpan - breakMinutes) / 2))) % 1440);
    const scenario = {
      id: uid('scenario'), companyId: company.id, name: values.name.trim(), template,
      status: 'draft', version: 1, referenceDate: values.referenceDate || todayISO(), effectiveDate: values.effectiveDate || '',
      start, end, breakMinutes, breakStart, requiredCoverage: Number(values.requiredCoverage) || 0,
      cycleWeeks, assignments: {}, history: [], approvals: [],
      sizing: { availabilityPercent: 100, weeklyHours: employees.length ? employees.reduce((sum, employee) => sum + (Number(employee.weeklyHours) || 0), 0) / employees.length : 0 },
      rulesSnapshot: { version: Number(company.ruleVersion) || 0, convention: { id: company.convention || '', start: company.conventionStart || '', end: company.conventionEnd || '', source: company.conventionSource || '', reviewer: company.conventionReviewer || '', reviewedAt: company.conventionReviewedAt || '', status: company.conventionStatus || 'pending' }, costRules: clone(company.costRules || {}), holidays: { treatment: company.holidayTreatment || 'normal', dates: clone(company.holidayDates || []) } },
      createdAt: nowISO(),
    };
    employees.forEach((employee, index) => {
      let weeks;
      if (template === '6x1') {
        weeks = Array.from({ length: cycleWeeks }, () => MONDAY_ORDER.slice(0, 6));
      } else if (template === '12x36') {
        const offset = index % 2;
        weeks = Array.from({ length: cycleWeeks }, (_, weekIndex) => MONDAY_ORDER.filter((_, dayIndex) => (dayIndex + weekIndex * 7 + offset) % 2 === 0));
      } else {
        weeks = Array.from({ length: cycleWeeks }, (_, weekIndex) => Array.from({ length: 5 }, (_, offset) => MONDAY_ORDER[(index + weekIndex + offset) % 7]));
      }
      scenario.assignments[employee.id] = { weeks, breakStart };
    });
    scenario.history.push({ version: 1, at: scenario.createdAt, by: actorName(), summary: 'Rascunho inicial criado.' });
    state.scenarios.unshift(scenario);
    state.selectedScenarioId = scenario.id;
    scheduleDraft = null;
    sizingDraft = null;
    addAudit('Cenários', `Cenário “${scenario.name}” criado como rascunho.`);
    return scenario;
  }

  function csvEscape(value) {
    const string = String(value ?? '');
    return `"${string.replace(/"/g, '""')}"`;
  }

  function downloadCSV(filename, rows) {
    const content = `\uFEFF${rows.map((row) => row.map(csvEscape).join(';')).join('\r\n')}`;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function safeFilename(value) { return String(value || 'gcont').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'gcont'; }

  function downloadEmployeeTemplate() {
    const header = ['matricula', 'nome', 'cargo', 'equipe', 'unidade', 'tipo_remuneracao', 'salario_mensal', 'jornada_semanal', 'dias_trabalho', 'entrada', 'saida', 'intervalo_minutos', 'inicio_intervalo', 'media_variavel_mensal', 'adicionais'];
    const sample = ['FICTICIO-001', 'COLABORADOR FICTÍCIO', 'Atendimento', 'Equipe A', 'Matriz', 'Mensal', '3000,00', '44', 'seg|ter|qua|qui|sex|sab', '08:00', '16:20', '60', '12:00', '0,00', ''];
    downloadCSV('modelo-importacao-empregados-gcont.csv', [header, sample]);
  }

  function exportEmployees() {
    const company = selectedCompany();
    const rows = [['empresa', 'matricula', 'nome', 'cargo', 'equipe', 'unidade', 'tipo_remuneracao', 'salario_mensal', 'jornada_semanal', 'dias_trabalho', 'entrada', 'saida', 'intervalo_minutos', 'inicio_intervalo', 'media_variavel_mensal', 'adicionais']];
    companyEmployees().forEach((employee) => rows.push([company.name, employee.registration, employee.name, employee.title, employee.team, employee.unit, employee.payType, employee.monthlySalary, employee.weeklyHours, dayNames(employee.currentWorkDays), employee.currentStart, employee.currentEnd, employee.currentBreak, employee.currentBreakStart, employee.variableAverage, employee.additions]));
    downloadCSV(`${safeFilename(company.name)}-empregados-${todayISO()}.csv`, rows);
    toast('Arquivo CSV de empregados preparado para download.');
  }

  function exportScenario() {
    const company = selectedCompany(); const scenario = currentPage === 'documents' ? documentScenario() : selectedScenario();
    if (!company || !scenario) return;
    const generated = nowISO();
    const people = currentPage === 'documents' ? documentEmployees() : companyEmployees();
    const rows = [
      ['data_geracao', 'empresa', 'cenario', 'versao', 'status', 'referencia', 'vigencia_planejada', 'equipe_filtro', 'periodo_relatorio_inicio', 'periodo_relatorio_fim', 'matricula', 'empregado', 'cargo', 'equipe', 'unidade', 'dias_atuais', 'horas_atuais_semana', 'dias_propostos_semana_1', 'horas_propostas_media_semana', 'entrada', 'saida', 'intervalo_minutos', 'inicio_intervalo_atual', 'inicio_intervalo_proposto'],
    ];
    people.forEach((employee) => {
      const assignment = getScenarioEmployee(scenario, employee.id);
      rows.push([generated, company.name, scenario.name, scenario.version, scenario.status, scenario.referenceDate, scenario.effectiveDate, currentPage === 'documents' ? selectedDocTeam || 'Todas' : 'Todas', currentPage === 'documents' ? selectedDocFrom : '', currentPage === 'documents' ? selectedDocTo : '', employee.registration, employee.name, employee.title, employee.team, employee.unit, dayNames(employee.currentWorkDays), currentHours(employee), dayNames(assignmentDays(assignment, 0)), scenarioHours(employee, scenario), scenario.start, scenario.end, scenario.breakMinutes, employee.currentBreakStart, assignment?.breakStart || scenario.breakStart]);
    });
    downloadCSV(`${safeFilename(company.name)}-${safeFilename(scenario.name)}-v${scenario.version}-${todayISO()}.csv`, rows);
    addAudit('Documentos', `Relatório CSV do cenário “${scenario.name}”, versão ${scenario.version}, exportado.`);
    persist();
    toast('Relatório do cenário preparado para download.');
  }

  function normalizeHeader(value) { return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

  function parseDelimited(text, delimiter) {
    const rows = []; let row = []; let field = ''; let quoted = false;
    const source = String(text).replace(/^\uFEFF/, '');
    for (let index = 0; index < source.length; index += 1) {
      const char = source[index];
      if (char === '"') {
        if (quoted && source[index + 1] === '"') { field += '"'; index += 1; }
        else quoted = !quoted;
      } else if (char === delimiter && !quoted) { row.push(field); field = ''; }
      else if ((char === '\n' || char === '\r') && !quoted) {
        if (char === '\r' && source[index + 1] === '\n') index += 1;
        row.push(field); field = '';
        if (row.some((value) => String(value).trim() !== '')) rows.push(row);
        row = [];
      } else field += char;
    }
    if (field || row.length) { row.push(field); if (row.some((value) => String(value).trim() !== '')) rows.push(row); }
    return rows;
  }

  function chooseDelimiter(firstLine) {
    let commas = 0; let semicolons = 0; let quoted = false;
    for (let index = 0; index < firstLine.length; index += 1) {
      if (firstLine[index] === '"') quoted = !quoted;
      else if (!quoted && firstLine[index] === ',') commas += 1;
      else if (!quoted && firstLine[index] === ';') semicolons += 1;
    }
    return semicolons >= commas ? ';' : ',';
  }

  function parseDays(value) {
    if (Array.isArray(value)) return value.map(Number).filter((day) => day >= 0 && day <= 6);
    const tokens = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[|;,\s]+/).filter(Boolean);
    const aliases = {
      dom: 0, domingo: 0, seg: 1, segunda: 1, segundafeira: 1, ter: 2, terca: 2, tercafeira: 2,
      qua: 3, quarta: 3, quartafeira: 3, qui: 4, quinta: 4, quintafeira: 4, sex: 5, sexta: 5, sextafeira: 5, sab: 6, sabado: 6,
    };
    return [...new Set(tokens.map((token) => aliases[token.replace(/-/g, '')]).filter((day) => day !== undefined))];
  }

  function parseLocaleNumber(value) {
    if (value === '' || value === null || value === undefined) return '';
    if (typeof value === 'number') return value;
    let normalized = String(value).trim().replace(/\s/g, '');
    if (normalized.includes(',')) normalized = normalized.replace(/\./g, '').replace(',', '.');
    const number = Number(normalized);
    return Number.isFinite(number) ? number : NaN;
  }

  function importRowValue(row, headerMap, key) {
    const aliases = {
      registration: ['matricula', 'registro'], name: ['nome', 'empregado'], title: ['cargo', 'funcao'], team: ['equipe', 'time'], unit: ['unidade'],
      payType: ['tipoderemuneracao', 'tiporemuneracao', 'remuneracao', 'tipopagamento'], salary: ['salario', 'salariobase', 'salariomensal'],
      variableAverage: ['mediavariavelmensal', 'mediavariavel'], additions: ['adicionais', 'mediaadicionais'],
      weeklyHours: ['jornadasemanal', 'horassemanais', 'horassemanais'], days: ['diastrabalho', 'diastrabalhados', 'diastrabalhosegundaadomingo'],
      start: ['entrada', 'inicio'], end: ['saida', 'fim'], breakMinutes: ['intervalominutos', 'intervalo', 'minutosintervalo'], breakStart: ['iniciointervalo', 'intervaloinicio'],
    };
    for (const alias of aliases[key] || []) if (headerMap.has(alias)) return row[headerMap.get(alias)] ?? '';
    return '';
  }

  function parseEmployeeImport(text) {
    const firstLine = String(text).split(/\r?\n/).find((line) => line.trim()) || '';
    const rows = parseDelimited(text, chooseDelimiter(firstLine));
    if (rows.length < 2) return { headerErrors: ['O arquivo precisa conter cabeçalho e pelo menos uma linha de dados.'], validRows: [], invalidRows: [] };
    const headers = rows[0].map(normalizeHeader);
    const headerMap = new Map(headers.map((header, index) => [header, index]));
    const requiredHeaderSets = [['nome', 'empregado'], ['jornadasemanal', 'horassemanais'], ['entrada', 'inicio'], ['saida', 'fim'], ['diastrabalho', 'diastrabalhados'], ['intervalominutos', 'intervalo', 'minutosintervalo'], ['iniciointervalo', 'intervaloinicio']];
    const headerErrors = requiredHeaderSets.filter((set) => !set.some((name) => headerMap.has(name))).map((set) => `Coluna obrigatória ausente: ${set[0]}.`);
    if (headerErrors.length) return { headerErrors, validRows: [], invalidRows: [] };
    const validRows = []; const invalidRows = [];
    rows.slice(1).forEach((row, index) => {
      const lineNumber = index + 2; const errors = [];
      const item = {
        registration: String(importRowValue(row, headerMap, 'registration')).trim(),
        name: String(importRowValue(row, headerMap, 'name')).trim(), title: String(importRowValue(row, headerMap, 'title')).trim(),
        team: String(importRowValue(row, headerMap, 'team')).trim(), unit: String(importRowValue(row, headerMap, 'unit')).trim(),
        payType: String(importRowValue(row, headerMap, 'payType') || 'Mensal').trim(),
        monthlySalary: parseLocaleNumber(importRowValue(row, headerMap, 'salary')),
        variableAverage: parseLocaleNumber(importRowValue(row, headerMap, 'variableAverage')),
        additions: String(importRowValue(row, headerMap, 'additions')).trim(),
        weeklyHours: parseLocaleNumber(importRowValue(row, headerMap, 'weeklyHours')),
        currentWorkDays: parseDays(importRowValue(row, headerMap, 'days')),
        currentStart: String(importRowValue(row, headerMap, 'start')).trim(), currentEnd: String(importRowValue(row, headerMap, 'end')).trim(),
        currentBreak: parseLocaleNumber(importRowValue(row, headerMap, 'breakMinutes')), currentBreakStart: String(importRowValue(row, headerMap, 'breakStart')).trim(),
      };
      if (!item.name) errors.push('Nome obrigatório.');
      if (!Number.isFinite(Number(item.weeklyHours)) || Number(item.weeklyHours) <= 0 || Number(item.weeklyHours) > 168) errors.push('Jornada semanal inválida.');
      if (!item.currentWorkDays.length) errors.push('Informe ao menos um dia de trabalho válido.');
      if (timeMinutes(item.currentStart) === null || timeMinutes(item.currentEnd) === null || timeMinutes(item.currentStart) === timeMinutes(item.currentEnd)) errors.push('Horário de entrada ou saída inválido.');
      if (Number.isNaN(item.monthlySalary) || (item.monthlySalary !== '' && Number(item.monthlySalary) < 0)) errors.push('Salário-base precisa ser número igual ou maior que zero.');
      if (Number.isNaN(item.variableAverage) || (item.variableAverage !== '' && Number(item.variableAverage) < 0)) errors.push('Média variável precisa ser número igual ou maior que zero.');
      if (Number.isNaN(item.currentBreak) || (item.currentBreak !== '' && Number(item.currentBreak) < 0)) errors.push('Intervalo precisa ser um número igual ou maior que zero.');
      if (Number(item.currentBreak) > 0 && item.currentBreakStart && timeMinutes(item.currentBreakStart) === null) errors.push('Início do intervalo inválido.');
      if (Number(item.currentBreak) > 0 && !item.currentBreakStart) errors.push('Informe o início do intervalo.');
      if (item.currentBreak === '') item.currentBreak = 0;
      if (item.monthlySalary === '') item.monthlySalary = '';
      if (item.variableAverage === '') item.variableAverage = '';
      if (errors.length) invalidRows.push({ lineNumber, item, errors });
      else validRows.push({ lineNumber, item });
    });
    return { headerErrors, validRows, invalidRows };
  }

  async function handleImportFile(file) {
    if (!file) return;
    if (!requireEdit()) { render(); return; }
    if (file.size > 5 * 1024 * 1024) { toast('O arquivo ultrapassa o limite de 5 MB deste protótipo.', 'error'); return; }
    try {
      const result = parseEmployeeImport(await file.text());
      pendingImport = { ...result, companyId: state.selectedCompanyId, fileName: file.name };
      const headerErrors = result.headerErrors || [];
      const errorHtml = headerErrors.length ? `<div class="import-errors">${headerErrors.map(esc).join('<br />')}</div>` : '';
      const invalidHtml = result.invalidRows.length ? `<div class="import-errors"><strong>${result.invalidRows.length} linha(s) não importáveis:</strong><br />${result.invalidRows.slice(0, 30).map((entry) => `Linha ${entry.lineNumber}: ${entry.errors.map(esc).join(' ')}`).join('<br />')}${result.invalidRows.length > 30 ? '<br />…' : ''}</div>` : '';
      const previewRows = result.validRows.slice(0, 6).map(({ lineNumber, item }) => `<tr><td>${lineNumber}</td><td>${esc(item.name)}</td><td>${esc(item.title || '—')}</td><td>${esc(item.team || '—')}</td><td>${formatNumber(Number(item.weeklyHours), 2)} h</td><td>${esc(dayNames(item.currentWorkDays))}</td></tr>`).join('');
      const body = `<div class="form-grid three"><div><div class="row-label">Arquivo</div><div class="row-value" style="margin-top:4px">${esc(file.name)}</div></div><div><div class="row-label">Linhas válidas</div><div class="row-value" style="margin-top:4px">${result.validRows.length}</div></div><div><div class="row-label">Linhas com erro</div><div class="row-value" style="margin-top:4px">${result.invalidRows.length}</div></div></div>${errorHtml}${invalidHtml}<div class="divider"></div><div class="section-title" style="margin-bottom:8px">Prévia das linhas válidas${result.validRows.length > 6 ? ' · primeiras 6' : ''}</div>${previewRows ? `<div class="table-wrap"><table><thead><tr><th>Linha</th><th>Nome</th><th>Cargo</th><th>Equipe</th><th>Jornada</th><th>Dias atuais</th></tr></thead><tbody>${previewRows}</tbody></table></div>` : '<div class="inline-empty">Nenhuma linha pronta para importar.</div>'}<div class="callout warning" style="margin-top:11px">Linhas com erro permanecem nesta lista e não serão descartadas silenciosamente. Corrija o CSV e importe novamente. A confirmação adiciona as linhas válidas sem alterar empregados existentes.</div>`;
      const footer = `<span class="footer-hint">${result.validRows.length} linha(s) serão adicionadas</span><button class="btn btn-secondary" data-action="close-modal">Cancelar</button><button class="btn btn-primary" data-action="confirm-import" ${result.validRows.length && !headerErrors.length ? '' : 'disabled'}>Confirmar importação</button>`;
      openModal('Validar importação de empregados', 'Revise os valores e erros por linha antes de confirmar.', body, footer, true);
    } catch (error) {
      toast(`Não foi possível ler o arquivo: ${error?.message || 'formato inválido'}.`, 'error');
    }
  }

  function submitCompanySettings() {
    const form = $('#companySettingsForm'); const company = selectedCompany();
    if (!form || !company || !requireAdmin()) return;
    if (!form.reportValidity()) return;
    if (!window.confirm('Salvar os parâmetros desta empresa? Regras e custos serão registrados no histórico local.')) return;
    const data = new FormData(form);
    const collectiveReviewAction = String(data.get('collectiveReviewAction') || 'keep');
    const costReviewAction = String(data.get('costReviewAction') || 'keep');
    const convention = String(data.get('convention') || '').trim();
    const conventionSource = String(data.get('conventionSource') || '').trim();
    const conventionReviewer = String(data.get('conventionReviewer') || '').trim();
    if (collectiveReviewAction === 'confirm' && (!convention || !conventionSource || !conventionReviewer)) {
      toast('Para marcar o instrumento como revisado, informe identificação, fonte e responsável.', 'error'); return;
    }
    const costRules = {
      monthlyHoursDivisor: data.get('monthlyHoursDivisor') || '', overtimeMultiplier: data.get('overtimeMultiplier') || '',
      weeksPerMonth: data.get('weeksPerMonth') || '', source: String(data.get('costSource') || '').trim(), reviewer: String(data.get('costReviewer') || '').trim(),
      reviewedAt: '',
    };
    if (costReviewAction === 'confirm' && (![costRules.monthlyHoursDivisor, costRules.overtimeMultiplier, costRules.weeksPerMonth].every((value) => Number(value) > 0) || !costRules.source || !costRules.reviewer)) {
      toast('Para marcar parâmetros de custo como revisados, preencha os três valores, a fonte e o responsável.', 'error'); return;
    }
    const selectedDays = data.getAll('operatingDays').map(Number);
    const holidayTreatment = String(data.get('holidayTreatment') || 'normal');
    const holidayDates = [...new Set(String(data.get('holidayDates') || '').split(/[,;|\s]+/).filter(Boolean))];
    const conventionStart = String(data.get('conventionStart') || ''); const conventionEnd = String(data.get('conventionEnd') || '');
    if (!selectedDays.length) { toast('Selecione ao menos um dia de funcionamento.', 'error'); return; }
    if (holidayDates.some((date) => !validISODate(date))) { toast('Revise as datas especiais. Use o formato AAAA-MM-DD.', 'error'); return; }
    if ((conventionStart && !validISODate(conventionStart)) || (conventionEnd && !validISODate(conventionEnd)) || (conventionStart && conventionEnd && conventionStart > conventionEnd)) { toast('Revise o intervalo de vigência do instrumento coletivo.', 'error'); return; }
    const beforeCollective = JSON.stringify([company.convention, company.conventionStart, company.conventionEnd, company.conventionSource, company.conventionReviewer, company.conventionReviewedAt, company.conventionStatus]);
    const beforeCost = JSON.stringify(company.costRules || {});
    const beforeHolidays = JSON.stringify([company.holidayTreatment || 'normal', company.holidayDates || []]);
    const collectiveDetailsChanged = JSON.stringify([company.convention || '', company.conventionStart || '', company.conventionEnd || '', company.conventionSource || '', company.conventionReviewer || '']) !== JSON.stringify([convention, conventionStart, conventionEnd, conventionSource, conventionReviewer]);
    const oldCostRules = company.costRules || {};
    const costDetailsChanged = JSON.stringify([oldCostRules.monthlyHoursDivisor, oldCostRules.overtimeMultiplier, oldCostRules.weeksPerMonth, oldCostRules.source, oldCostRules.reviewer].map((value) => String(value ?? ''))) !== JSON.stringify([costRules.monthlyHoursDivisor, costRules.overtimeMultiplier, costRules.weeksPerMonth, costRules.source, costRules.reviewer].map((value) => String(value ?? '')));
    company.name = String(data.get('name') || '').trim();
    company.cnpj = String(data.get('cnpj') || '').trim();
    company.business = String(data.get('business') || '').trim();
    company.location = String(data.get('location') || '').trim();
    company.units = String(data.get('units') || '').split(',').map((item) => item.trim()).filter(Boolean);
    company.teams = String(data.get('teams') || '').split(',').map((item) => item.trim()).filter(Boolean);
    company.operatingDays = selectedDays.sort((a, b) => MONDAY_ORDER.indexOf(a) - MONDAY_ORDER.indexOf(b));
    company.openTime = String(data.get('openTime') || ''); company.closeTime = String(data.get('closeTime') || '');
    company.simultaneousPosts = Number(data.get('simultaneousPosts')) || 0;
    company.convention = convention;
    company.conventionStart = conventionStart; company.conventionEnd = conventionEnd;
    company.conventionSource = conventionSource; company.conventionReviewer = conventionReviewer;
    company.conventionStatus = collectiveReviewAction === 'confirm'
      ? 'confirmed'
      : collectiveReviewAction === 'pending' || collectiveDetailsChanged
        ? 'pending'
        : company.conventionStatus || 'pending';
    company.conventionReviewedAt = company.conventionStatus === 'confirmed'
      ? (collectiveReviewAction === 'confirm' ? todayISO() : company.conventionReviewedAt || '')
      : '';
    costRules.reviewedAt = costReviewAction === 'confirm'
      ? todayISO()
      : costReviewAction === 'pending' || costDetailsChanged
        ? ''
        : oldCostRules.reviewedAt || '';
    company.costRules = costRules;
    company.holidayTreatment = holidayTreatment; company.holidayDates = holidayDates;
    const afterCollective = JSON.stringify([company.convention, company.conventionStart, company.conventionEnd, company.conventionSource, company.conventionReviewer, company.conventionReviewedAt, company.conventionStatus]);
    const collectiveChanged = beforeCollective !== afterCollective;
    const costChanged = beforeCost !== JSON.stringify(company.costRules);
    const holidayChanged = beforeHolidays !== JSON.stringify([company.holidayTreatment, company.holidayDates]);
    if (collectiveChanged || costChanged || holidayChanged || collectiveReviewAction === 'confirm' || costReviewAction === 'confirm') {
      company.ruleHistory ||= [];
      company.ruleVersion = (Number(company.ruleVersion) || 0) + 1;
      const summary = [collectiveChanged ? `Instrumento coletivo ${company.conventionStatus === 'confirmed' ? 'revisado' : 'marcado como pendente'}` : collectiveReviewAction === 'confirm' ? 'Instrumento coletivo revisado' : '', costChanged ? `parâmetros de custo ${costRules.reviewedAt ? 'revisados' : 'atualizados sem revisão'}` : costReviewAction === 'confirm' ? 'parâmetros de custo revisados' : '', holidayChanged ? 'parâmetros de feriados atualizados' : ''].filter(Boolean).join(' · ');
      company.ruleHistory.push({ version: company.ruleVersion, at: nowISO(), by: actorName(), summary, source: [company.conventionSource, company.costRules.source].filter(Boolean).join(' · ') || 'Sem fonte informada' });
      addAudit('Regras e parâmetros', `Versão ${company.ruleVersion}: ${summary}.`);
    } else addAudit('Empresa', 'Parâmetros operacionais atualizados.');
    persist(); render(); toast('Parâmetros salvos e registrados no histórico local.');
  }

  function handleModalSubmit(event) {
    const form = event.target.closest('form[data-form]');
    if (!form) return false;
    event.preventDefault();
    const data = new FormData(form);
    const formType = form.dataset.form;
    if (formType === 'company') {
      if (!requireEdit()) return true;
      const id = String(data.get('id') || '');
      const name = String(data.get('name') || '').trim();
      if (!name) { toast('Informe o nome da empresa.', 'error'); return true; }
      const existing = state.companies.find((item) => item.id === id);
      if (existing && !window.confirm(`Salvar alterações no cadastro “${existing.name}”?`)) return true;
      if (existing) {
        existing.name = name; existing.cnpj = String(data.get('cnpj') || '').trim(); existing.business = String(data.get('business') || '').trim(); existing.location = String(data.get('location') || '').trim();
        addAudit('Empresa', `Cadastro da empresa “${existing.name}” atualizado.`, existing.id);
      } else {
        const company = {
          id: uid('company'), name, cnpj: String(data.get('cnpj') || '').trim(), business: String(data.get('business') || '').trim(), location: String(data.get('location') || '').trim(),
          units: ['Matriz'], teams: [], operatingDays: [1, 2, 3, 4, 5], openTime: '08:00', closeTime: '17:00', simultaneousPosts: 1,
          convention: '', conventionStart: '', conventionEnd: '', conventionSource: '', conventionReviewer: '', conventionReviewedAt: '', conventionStatus: 'pending', costRules: { monthlyHoursDivisor: '', overtimeMultiplier: '', weeksPerMonth: '', source: '', reviewer: '', reviewedAt: '' }, holidayTreatment: 'normal', holidayDates: [], ruleHistory: [], ruleVersion: 0,
        };
        state.companies.push(company); state.selectedCompanyId = company.id; currentPage = 'dashboard';
        addAudit('Empresa', `Cadastro da empresa “${company.name}” criado.`, company.id);
      }
      persist(); closeModal(); render(); toast(existing ? 'Cadastro da empresa atualizado.' : 'Empresa fictícia criada. Configure a operação antes de simular.'); return true;
    }
    if (formType === 'employee') {
      if (!requireEdit()) return true;
      const id = String(data.get('id') || '');
      const existing = state.employees.find((item) => item.id === id);
      const days = data.getAll('currentDays').map(Number);
      const start = String(data.get('currentStart') || ''); const end = String(data.get('currentEnd') || '');
      const weeklyHours = Number(data.get('weeklyHours'));
      const salary = data.get('monthlySalary') === '' ? '' : Number(data.get('monthlySalary'));
      const breakMinutes = data.get('currentBreak') === '' ? 0 : Number(data.get('currentBreak'));
      const currentBreakStart = String(data.get('currentBreakStart') || '');
      if (!String(data.get('name') || '').trim()) { toast('Informe o nome fictício do empregado.', 'error'); return true; }
      if (!days.length) { toast('Selecione ao menos um dia na jornada atual.', 'error'); return true; }
      if (timeMinutes(start) === null || timeMinutes(end) === null || timeMinutes(start) === timeMinutes(end)) { toast('Informe horários de entrada e saída válidos.', 'error'); return true; }
      if (!Number.isFinite(weeklyHours) || weeklyHours <= 0 || weeklyHours > 168) { toast('Informe uma jornada semanal válida entre 0 e 168 horas.', 'error'); return true; }
      if (salary !== '' && (!Number.isFinite(salary) || salary < 0)) { toast('Informe um valor-base igual ou maior que zero.', 'error'); return true; }
      if (!Number.isFinite(breakMinutes) || breakMinutes < 0 || breakMinutes > 720) { toast('Informe o intervalo em minutos.', 'error'); return true; }
      if (breakMinutes > 0 && currentBreakStart && timeMinutes(currentBreakStart) === null) { toast('Informe um início de intervalo válido.', 'error'); return true; }
      if (existing && !window.confirm(`Salvar alterações do empregado fictício “${existing.name}”?`)) return true;
      const values = {
        companyId: state.selectedCompanyId, registration: String(data.get('registration') || '').trim(), name: String(data.get('name') || '').trim(),
        title: String(data.get('title') || '').trim(), team: String(data.get('team') || '').trim(), unit: String(data.get('unit') || '').trim(),
        payType: String(data.get('payType') || 'Mensal'), monthlySalary: salary, weeklyHours, currentWorkDays: days,
        currentStart: start, currentEnd: end, currentBreak: breakMinutes, currentBreakStart,
        variableAverage: data.get('variableAverage') === '' ? '' : Number(data.get('variableAverage')), additions: existing?.additions || '', active: true,
      };
      if (existing) Object.assign(existing, values);
      else state.employees.push({ id: uid('employee'), ...values });
      addAudit('Empregados', `${existing ? 'Cadastro atualizado' : 'Empregado fictício cadastrado'}: ${values.registration || 'sem matrícula'}.`);
      persist(); closeModal(); render(); toast(existing ? 'Cadastro atualizado.' : 'Empregado fictício cadastrado.'); return true;
    }
    if (formType === 'scenario') {
      if (!requireEdit()) return true;
      const name = String(data.get('name') || '').trim();
      const start = String(data.get('start') || ''); const end = String(data.get('end') || '');
      if (!name) { toast('Informe o nome do cenário.', 'error'); return true; }
      if (timeMinutes(start) === null || timeMinutes(end) === null || timeMinutes(start) === timeMinutes(end)) { toast('Informe entrada e saída válidas.', 'error'); return true; }
      const scenario = createScenario({
        name, template: data.get('template'), referenceDate: data.get('referenceDate'), effectiveDate: data.get('effectiveDate'),
        start, end, breakMinutes: data.get('breakMinutes'), breakStart: data.get('breakStart'), requiredCoverage: data.get('requiredCoverage'), cycleWeeks: data.get('cycleWeeks'),
      });
      persist(); closeModal(); currentPage = 'schedule'; scheduleDraft = clone(scenario); render(); toast('Cenário criado como rascunho. Ajuste a grade e os alertas.'); return true;
    }
    if (formType === 'task') {
      if (!requireEdit()) return true;
      const task = {
        id: uid('task'), companyId: state.selectedCompanyId, scenarioId: String(data.get('scenarioId') || ''), phase: String(data.get('phase') || '').trim(),
        title: String(data.get('title') || '').trim(), owner: String(data.get('owner') || '').trim(), due: String(data.get('due') || ''),
        source: String(data.get('source') || '').trim(), status: 'pending', updatedBy: actorName(), updatedAt: nowISO(),
      };
      if (!task.title || !task.phase) { toast('Informe a tarefa e a fase.', 'error'); return true; }
      state.tasks.push(task); addAudit('Checklist', `Tarefa adicionada na fase “${task.phase}”.`);
      persist(); closeModal(); render(); toast('Tarefa adicionada ao checklist.'); return true;
    }
    return false;
  }

  function saveSchedule() {
    if (!requireEdit()) return;
    const actual = selectedScenario(); const draft = scheduleDraft;
    if (!actual || !draft || actual.status !== 'draft') { toast('Somente rascunhos podem ser ajustados.', 'error'); return; }
    if (timeMinutes(draft.start) === null || timeMinutes(draft.end) === null || timeMinutes(draft.start) === timeMinutes(draft.end)) { toast('Ajuste entrada e saída antes de salvar.', 'error'); return; }
    if (!window.confirm(`Aplicar os ajustes no cenário “${actual.name}”? A versão será registrada no histórico.`)) return;
    actual.start = draft.start; actual.end = draft.end; actual.breakMinutes = Number(draft.breakMinutes); actual.requiredCoverage = Number(draft.requiredCoverage);
    actual.cycleWeeks = Number(draft.cycleWeeks) || 1; actual.assignments = clone(draft.assignments);
    addScenarioHistory(actual, 'Parâmetros de turno ou grade de folgas alterados.');
    addAudit('Cenários', `Grade do cenário “${actual.name}” salva como versão ${actual.version}.`);
    scheduleDraft = clone(actual); persist(); render(); toast(`Ajustes salvos na versão ${actual.version}.`);
  }

  function saveSizing() {
    if (!requireEdit()) return;
    const scenario = selectedScenario();
    if (!scenario || scenario.status !== 'draft') { toast('Somente rascunhos podem receber novas premissas de dimensionamento.', 'error'); return; }
    const weeklyHours = Number(sizingDraft?.weeklyHours);
    const availabilityPercent = Number(sizingDraft?.availabilityPercent);
    if (!Number.isFinite(weeklyHours) || weeklyHours <= 0 || weeklyHours > 168 || !Number.isFinite(availabilityPercent) || availabilityPercent <= 0 || availabilityPercent > 100) {
      toast('Informe jornada entre 0 e 168 horas e disponibilidade entre 1% e 100%.', 'error'); return;
    }
    if (!window.confirm(`Salvar as premissas de dimensionamento para “${scenario.name}”?`)) return;
    scenario.sizing = { weeklyHours, availabilityPercent };
    addScenarioHistory(scenario, 'Premissas de dimensionamento atualizadas.');
    addAudit('Dimensionamento', `Premissas do cenário “${scenario.name}” atualizadas.`);
    persist(); render(); toast('Premissas atualizadas e registradas na versão do cenário.');
  }

  function recordDocumentDraft() {
    const company = selectedCompany(); const scenario = documentScenario(); const employee = documentEmployee();
    if (!scenario) { toast('Selecione um cenário.', 'error'); return; }
    const missing = documentFieldsMissing(selectedDocType, employee, scenario, company);
    if (missing.length) { toast(`Complete os campos ausentes antes de registrar a prévia: ${missing.join(', ')}.`, 'error'); return; }
    const labels = { report: 'Relatório de análise', communication: 'Comunicado', addendum: 'Minuta de aditivo' };
    const document = { id: uid('document'), companyId: company.id, scenarioId: scenario.id, scenarioVersion: scenario.version, employeeId: employee?.id || '', type: selectedDocType, title: labels[selectedDocType], status: 'draft', generatedAt: nowISO(), content: documentBody(selectedDocType, company, employee, scenario) };
    state.documents ||= []; state.documents.unshift(document);
    addAudit('Documentos', `Prévia de “${document.title}” registrada como rascunho para o cenário “${scenario.name}”.`);
    persist(); toast('Prévia registrada como rascunho no histórico local.');
  }

  function markScheduleDirty() {
    const dirty = scheduleDraftDirty(scheduleDraft);
    const saveButton = $('[data-action="save-schedule"]');
    const warning = $('#scheduleDirtyWarning');
    if (saveButton) saveButton.disabled = !canEdit() || scheduleDraft?.status !== 'draft' || !dirty;
    if (warning) warning.hidden = !dirty;
  }

  function rerenderAndFocus(elementId) {
    render();
    if (!elementId) return;
    const next = document.getElementById(elementId);
    if (next) { next.focus(); if (typeof next.select === 'function' && next.tagName === 'INPUT') next.select(); }
  }

  function handleClick(event) {
    const pageControl = event.target.closest('[data-page]');
    if (pageControl) {
      currentPage = pageControl.dataset.page;
      render();
      return;
    }
    const control = event.target.closest('[data-action]');
    if (!control) return;
    const action = control.dataset.action;
    if (action === 'backdrop-close') { if (event.target === control) closeModal(); return; }
    if (action === 'close-modal') { closeModal(); return; }
    if (action === 'new-company') { if (requireEdit()) openCompanyModal(); return; }
    if (action === 'edit-company') { if (requireEdit()) openCompanyModal(control.dataset.id); return; }
    if (action === 'new-employee') { if (requireEdit()) openEmployeeModal(); return; }
    if (action === 'edit-employee') { if (requireEdit()) openEmployeeModal(control.dataset.id); return; }
    if (action === 'new-scenario') { if (requireEdit()) openScenarioModal(); return; }
    if (action === 'new-task') { if (requireEdit()) openTaskModal(); return; }
    if (action === 'open-role') { openRoleModal(); return; }
    if (action === 'save-role') {
      const choice = $('input[name="demoRole"]:checked', $('#modalRoot'))?.value;
      if (choice && ROLE_LABELS[choice]) { state.role = choice; persist(); closeModal(); render(); toast(`Perfil de demonstração alterado para ${ROLE_LABELS[choice]}.`); }
      return;
    }
    if (action === 'open-info') { openInfoModal(); return; }
    if (action === 'reset-demo') {
      if (!window.confirm('Restaurar todos os dados fictícios iniciais? As alterações salvas neste navegador serão apagadas.')) return;
      state = seedState(); currentPage = 'dashboard'; employeeSearch = ''; scheduleDraft = null; sizingDraft = null; selectedDocEmployee = ''; selectedDocScenario = ''; selectedDocType = 'report';
      persist(); closeModal(); render(); toast('Dados fictícios iniciais restaurados.'); return;
    }
    if (action === 'select-company') {
      state.selectedCompanyId = control.dataset.id; state.selectedScenarioId = ''; scheduleDraft = null; sizingDraft = null;
      persist(); render(); return;
    }
    if (action === 'employee-template') { downloadEmployeeTemplate(); return; }
    if (action === 'employee-export') { exportEmployees(); return; }
    if (action === 'export-scenario') { exportScenario(); return; }
    if (action === 'scenario-history') { openScenarioHistory(control.dataset.id); return; }
    if (action === 'open-schedule' || action === 'open-analysis') {
      if (control.dataset.id) state.selectedScenarioId = control.dataset.id;
      currentPage = action === 'open-schedule' ? 'schedule' : 'analysis'; scheduleDraft = null; sizingDraft = null; render(); return;
    }
    if (action === 'approve-scenario') {
      const scenario = state.scenarios.find((item) => item.id === control.dataset.id);
      if (!canApprove()) { toast('Este perfil não pode aprovar cenários.', 'error'); return; }
      if (!scenario || scenario.status !== 'draft') { toast('Somente cenários em rascunho podem ser aprovados.', 'error'); return; }
      if (!window.confirm(`Aprovar a versão ${scenario.version} do cenário “${scenario.name}”? O registro não aplica mudanças à folha, contratos ou ponto.`)) return;
      scenario.version = Number(scenario.version || 0) + 1; scenario.status = 'approved';
      const approval = { version: scenario.version, at: nowISO(), by: actorName() };
      scenario.approvals ||= []; scenario.approvals.push(approval);
      scenario.history ||= []; scenario.history.push({ version: scenario.version, at: approval.at, by: approval.by, summary: 'Aprovação registrada para revisão da equipe responsável.' });
      addAudit('Aprovação', `Versão ${scenario.version} do cenário “${scenario.name}” aprovada.`);
      scheduleDraft = null; persist(); render(); toast('Aprovação registrada com perfil, data e versão.'); return;
    }
    if (action === 'archive-scenario') {
      const scenario = state.scenarios.find((item) => item.id === control.dataset.id);
      if (!canAdmin()) { toast('Somente o perfil de administração pode arquivar nesta demonstração.', 'error'); return; }
      if (!scenario || scenario.status !== 'approved') { toast('Somente cenários aprovados podem ser arquivados.', 'error'); return; }
      if (!window.confirm(`Arquivar o cenário “${scenario.name}”? O histórico continuará disponível.`)) return;
      scenario.status = 'archived'; addScenarioHistory(scenario, 'Cenário arquivado.');
      addAudit('Cenários', `Cenário “${scenario.name}” arquivado na versão ${scenario.version}.`);
      scheduleDraft = null; persist(); render(); toast('Cenário arquivado.'); return;
    }
    if (action === 'refresh-scenario-rules') {
      const scenario = state.scenarios.find((item) => item.id === control.dataset.id);
      if (!canAdmin()) { toast('Somente o perfil de administração pode atualizar as premissas deste cenário.', 'error'); return; }
      if (!scenario || scenario.status !== 'draft') { toast('Somente um rascunho pode receber novas premissas.', 'error'); return; }
      if (!window.confirm(`Substituir as premissas versionadas deste cenário pelas versões atuais da empresa? Uma nova versão será registrada.`)) return;
      scenario.rulesSnapshot = clone(scenarioRuleSnapshot(selectedCompany(), null));
      addScenarioHistory(scenario, `Premissas da empresa atualizadas para a versão ${scenario.rulesSnapshot.version}.`);
      addAudit('Regras e parâmetros', `Premissas do cenário “${scenario.name}” atualizadas para a versão ${scenario.rulesSnapshot.version}.`);
      persist(); render(); toast('Premissas do cenário atualizadas com histórico.'); return;
    }
    if (action === 'save-schedule') { saveSchedule(); return; }
    if (action === 'reset-schedule-draft') {
      const scenario = selectedScenario();
      if (scenario && scheduleDraftDirty(scheduleDraft) && window.confirm('Descartar os ajustes ainda não salvos?')) { scheduleDraft = clone(scenario); render(); }
      else if (scenario && !scheduleDraftDirty(scheduleDraft)) toast('Não há ajustes pendentes.');
      return;
    }
    if (action === 'save-sizing') { saveSizing(); return; }
    if (action === 'save-company-settings') { submitCompanySettings(); return; }
    if (action === 'save-doc-template') {
      if (!requireEdit()) return;
      const company = selectedCompany(); const input = $('#documentTemplateText');
      if (!company || !input) return;
      if (!window.confirm(`Salvar o modelo de ${selectedDocType === 'report' ? 'relatório' : selectedDocType === 'communication' ? 'comunicado' : 'minuta'} para “${company.name}”?`)) return;
      company.documentTemplates ||= {};
      if (input.value.trim()) company.documentTemplates[selectedDocType] = input.value;
      else delete company.documentTemplates[selectedDocType];
      addAudit('Documentos', `Modelo de ${selectedDocType} atualizado para a empresa.`);
      persist(); render(); toast('Modelo atualizado. Confira a prévia preenchida.'); return;
    }
    if (action === 'view-document') { openSavedDocument(control.dataset.id); return; }
    if (action === 'approve-document') {
      const item = (state.documents || []).find((document) => document.id === control.dataset.id && document.companyId === state.selectedCompanyId);
      if (!canApprove()) { toast('Este perfil não pode aprovar documentos.', 'error'); return; }
      if (!item || item.status !== 'draft') { toast('Somente documentos em rascunho podem ser aprovados.', 'error'); return; }
      if (!window.confirm(`Aprovar “${item.title}” da versão ${item.scenarioVersion}? A aprovação não envia o documento a terceiros.`)) return;
      item.status = 'approved'; item.approvedBy = actorName(); item.approvedAt = nowISO();
      addAudit('Documentos', `Documento “${item.title}” aprovado para o cenário v${item.scenarioVersion}.`);
      closeModal(); persist(); render(); toast('Aprovação do documento registrada com perfil e data.'); return;
    }
    if (action === 'save-doc-draft') { recordDocumentDraft(); return; }
    if (action === 'print-document') {
      const missing = documentFieldsMissing(selectedDocType, documentEmployee(), documentScenario(), selectedCompany());
      if (missing.length) { toast(`Complete os campos antes da impressão: ${missing.join(', ')}.`, 'error'); return; }
      recordDocumentDraft(); window.print(); return;
    }
    if (action === 'confirm-import') {
      const batch = pendingImport;
      if (!batch || batch.companyId !== state.selectedCompanyId || !requireEdit()) return;
      if (!window.confirm(`Adicionar ${batch.validRows.length} empregado(s) fictício(s) válidos? Nenhum cadastro existente será sobrescrito.`)) return;
      batch.validRows.forEach(({ item }) => state.employees.push({ id: uid('employee'), companyId: batch.companyId, ...item, variableAverage: '', additions: '', active: true }));
      addAudit('Empregados', `${batch.validRows.length} empregado(s) fictício(s) importado(s); ${batch.invalidRows.length} linha(s) inválida(s) não importada(s).`);
      persist(); closeModal(); render(); toast(`${batch.validRows.length} linha(s) importada(s); ${batch.invalidRows.length} com erro ficaram de fora.`); return;
    }
  }

  function handleChange(event) {
    const target = event.target;
    if (target.id === 'companySelect') {
      state.selectedCompanyId = target.value; state.selectedScenarioId = ''; scheduleDraft = null; sizingDraft = null;
      persist(); render(); return;
    }
    if (target.id === 'employeeImport') {
      const file = target.files?.[0]; target.value = ''; handleImportFile(file); return;
    }
    if (target.id === 'scheduleScenarioSelect' || target.id === 'analysisScenarioSelect' || target.id === 'sizingScenarioSelect') {
      state.selectedScenarioId = target.value; scheduleDraft = null; sizingDraft = null; render(); return;
    }
    if (target.id === 'taskPhaseFilter') {
      $('#pageContent').dataset.phaseFilter = target.value; render(); return;
    }
    if (target.id === 'documentType') { selectedDocType = target.value; selectedDocEmployee = ''; render(); return; }
    if (target.id === 'documentScenario') { selectedDocScenario = target.value; render(); return; }
    if (target.id === 'documentTeam') { selectedDocTeam = target.value; selectedDocEmployee = ''; render(); return; }
    if (target.id === 'documentEmployee') { selectedDocEmployee = target.value; render(); return; }
    if (target.id === 'documentFrom') { selectedDocFrom = target.value; render(); return; }
    if (target.id === 'documentTo') { selectedDocTo = target.value; render(); return; }
    if (target.matches('[data-task-status]')) {
      if (!requireEdit()) { render(); return; }
      const task = state.tasks.find((item) => item.id === target.dataset.taskStatus);
      if (!task) return;
      const status = target.value;
      if (!window.confirm(`Alterar o estado da tarefa “${task.title}” para “${TASK_STATUS[status]}”?`)) { render(); return; }
      task.status = status; task.updatedAt = nowISO(); task.updatedBy = actorName();
      addAudit('Checklist', `Estado de tarefa alterado para “${TASK_STATUS[status]}”.`);
      persist(); render(); toast('Estado atualizado com perfil e data.'); return;
    }
    if (target.matches('[data-schedule-field]')) {
      if (!scheduleDraft || scheduleDraft.status !== 'draft' || !requireEdit()) { render(); return; }
      const key = target.dataset.scheduleField;
      scheduleDraft[key] = ['breakMinutes', 'requiredCoverage'].includes(key) ? Number(target.value) : target.value;
      rerenderAndFocus(target.id); return;
    }
    if (target.matches('[data-schedule-cycle]')) {
      if (!scheduleDraft || !requireEdit()) { render(); return; }
      const oldWeeks = Math.max(1, Number(scheduleDraft.cycleWeeks) || 1); const newWeeks = Number(target.value) || 1;
      Object.values(scheduleDraft.assignments || {}).forEach((assignment) => {
        assignment.weeks ||= [assignment.workDays || [1, 2, 3, 4, 5]];
        while (assignment.weeks.length < newWeeks) assignment.weeks.push(clone(assignment.weeks[assignment.weeks.length % oldWeeks] || assignment.weeks[0]));
        assignment.weeks = assignment.weeks.slice(0, newWeeks);
      });
      scheduleDraft.cycleWeeks = newWeeks; rerenderAndFocus('cycleWeeks'); return;
    }
    if (target.matches('[data-assignment-day]')) {
      if (!scheduleDraft || !requireEdit()) { render(); return; }
      const employeeId = target.dataset.employee; const weekIndex = Number(target.dataset.week); const day = Number(target.dataset.day);
      const assignment = ensureAssignment(scheduleDraft, employeeId); const days = new Set(assignmentDays(assignment, weekIndex));
      if (target.checked) days.add(day); else days.delete(day);
      assignment.weeks[weekIndex] = MONDAY_ORDER.filter((item) => days.has(item));
      const cell = target.closest('.day-cell');
      cell.classList.toggle('work', target.checked); cell.classList.toggle('rest', !target.checked);
      const label = $('.day-state', cell); if (label) label.textContent = target.checked ? 'Trabalho' : 'Folga';
      const time = $('.day-time', cell);
      if (target.checked && !time) cell.insertAdjacentHTML('beforeend', `<span class="day-time">${esc(scheduleDraft.start)}–${esc(scheduleDraft.end)}</span>`);
      if (!target.checked && time) time.remove();
      markScheduleDirty(); return;
    }
    if (target.matches('[data-assignment-break]')) {
      if (!scheduleDraft || !requireEdit()) { render(); return; }
      const assignment = ensureAssignment(scheduleDraft, target.dataset.assignmentBreak);
      assignment.breakStart = target.value;
      $$('[data-assignment-break]').filter((input) => input.dataset.assignmentBreak === target.dataset.assignmentBreak).forEach((input) => { input.value = target.value; });
      markScheduleDirty(); return;
    }
    if (target.matches('[data-sizing-field]')) {
      if (!sizingDraft || !requireEdit()) { render(); return; }
      sizingDraft[target.dataset.sizingField] = Number(target.value);
      rerenderAndFocus(target.id); return;
    }
  }

  function handleInput(event) {
    const target = event.target;
    if (target.id === 'employeeSearch') {
      employeeSearch = target.value;
      const cursor = target.selectionStart;
      render();
      const search = $('#employeeSearch');
      if (search) { search.focus(); search.setSelectionRange(cursor, cursor); }
    }
  }

  document.addEventListener('click', handleClick);
  document.addEventListener('change', handleChange);
  document.addEventListener('input', handleInput);
  document.addEventListener('submit', (event) => {
    if (handleModalSubmit(event)) return;
    if (event.target.id === 'companySettingsForm') { event.preventDefault(); submitCompanySettings(); }
  });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && $('#modalRoot').firstElementChild) closeModal(); });

  state.documents ||= [];
  if (!state.companies.length) currentPage = 'companies';
  persist();
  render();
})();
