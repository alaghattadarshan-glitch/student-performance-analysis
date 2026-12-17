// 1. Two-state Theme Toggle (System default vs Override)
(() => {
  const meta = document.querySelector('meta[name="color-scheme"]');
  const toggleBtn = document.getElementById('theme-toggle');
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

  function getRenderedScheme() {
    if (meta.content === 'light' || meta.content === 'dark') {
      return meta.content;
    }
    return systemDark.matches ? 'dark' : 'light';
  }

  toggleBtn?.addEventListener('click', () => {
    const target = getRenderedScheme() === 'dark' ? 'light' : 'dark';
    const systemScheme = systemDark.matches ? 'dark' : 'light';

    try {
      if (target === systemScheme) {
        localStorage.removeItem('color-scheme');
        meta.content = 'light dark';
      } else {
        localStorage.setItem('color-scheme', target);
        meta.content = target;
      }
    } catch {
      meta.content = target === systemScheme ? 'light dark' : target;
    }
  });

  window.addEventListener('storage', (e) => {
    if (e.key === 'color-scheme') {
      meta.content = e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'light dark';
    }
  });
})();

// 2. Accessible Tabs with hidden="until-found" & beforematch sync
(() => {
  const tabsRoot = document.getElementById('eda-tabs');
  if (!tabsRoot) return;

  const tabs = [...tabsRoot.querySelectorAll('[role="tablist"] button, .tablist button')];
  const panels = [...tabsRoot.querySelectorAll('[role="tabpanel"]')];

  function selectTab(selectedTab, shouldFocus = false) {
    for (const tab of tabs) {
      const isSelected = tab === selectedTab;
      tab.setAttribute('aria-selected', String(isSelected));
      tab.toggleAttribute('focusgroupstart', isSelected);
      tab.tabIndex = isSelected ? 0 : -1;
    }

    for (const panel of panels) {
      const matches = panel.getAttribute('aria-labelledby') === selectedTab.id;
      if (matches) {
        panel.removeAttribute('hidden');
        panel.tabIndex = 0;
      } else {
        panel.setAttribute('hidden', 'until-found');
        panel.removeAttribute('tabindex');
      }
    }

    selectedTab.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
    if (shouldFocus) selectedTab.focus();
  }

  tabs.forEach((tab, idx) => {
    tab.tabIndex = tab.getAttribute('aria-selected') === 'true' ? 0 : -1;

    tab.addEventListener('click', () => selectTab(tab));

    tab.addEventListener('keydown', (e) => {
      let nextIdx = null;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;

      if (nextIdx !== null) {
        e.preventDefault();
        selectTab(tabs[nextIdx], true);
      }
    });
  });

  panels.forEach((panel) => {
    panel.addEventListener('beforematch', () => {
      const tab = tabs.find((t) => t.id === panel.getAttribute('aria-labelledby'));
      if (tab) selectTab(tab);
    });
  });
})();

// 3. Sortable Table with Invoker Commands + Fallbacks
(() => {
  const table = document.getElementById('model-table');
  const status = document.getElementById('table-sort-status');
  if (!table || !table.tBodies.length) return;

  const tbody = table.tBodies[0];
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  function sortRows(rows, index, type, direction) {
    const factor = direction === 'ascending' ? 1 : -1;
    const value = (row) => row.cells[index].dataset.value ?? row.cells[index].textContent.trim();

    return rows.sort((a, b) =>
      factor * (type === 'number' ? Number(value(a)) - Number(value(b)) : collator.compare(value(a), value(b)))
    );
  }

  function reorder(container, orderedRows) {
    const move = typeof container.moveBefore === 'function'
      ? (row) => container.moveBefore(row, null)
      : (row) => container.appendChild(row);
    for (const row of orderedRows) move(row);
  }

  function reorderWithTransition(rows) {
    if (typeof table.startViewTransition === 'function') {
      table.startViewTransition(() => reorder(tbody, rows));
    } else {
      reorder(tbody, rows);
    }
  }

  function sortBy(button) {
    const th = button.closest('th');
    const direction = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';

    for (const header of table.tHead.rows[0].cells) {
      header.removeAttribute('aria-sort');
    }
    th.setAttribute('aria-sort', direction);

    const rows = sortRows([...tbody.rows], th.cellIndex, th.dataset.type, direction);
    reorderWithTransition(rows);

    if (status) {
      status.textContent = `Sorted by ${button.textContent.trim()}, ${direction}, ${rows.length} rows`;
    }
  }

  table.addEventListener('command', (event) => {
    if (event.command === '--sort') sortBy(event.source);
  });

  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    for (const button of table.tHead.querySelectorAll('button[command="--sort"]')) {
      button.addEventListener('click', () => sortBy(button));
    }
  }
})();

// 4. Simplified 5-Factor Grade & Score Predictor
(() => {
  const form = document.getElementById('predictor-form');
  if (!form) return;

  const attendanceEl = document.getElementById('attendance');
  const hoursEl = document.getElementById('hours-studied');
  const previousEl = document.getElementById('previous-scores');
  const tutoringEl = document.getElementById('tutoring');
  const resourceRadios = [...form.querySelectorAll('input[name="resources"]')];

  const gradeBadge = document.getElementById('predicted-grade');
  const scoreReadout = document.getElementById('predicted-score');
  const riskStatus = document.getElementById('risk-status');
  const factorList = document.getElementById('factor-list');
  const resetBtn = document.getElementById('reset-predictor');

  const sliderOutputs = [
    [attendanceEl, 'attendance-out', (v) => `${v}%`],
    [hoursEl, 'hours-studied-out', (v) => `${v} hrs`],
    [previousEl, 'previous-scores-out', (v) => `${v}`],
    [tutoringEl, 'tutoring-out', (v) => `${v}`],
  ];

  function updateOutputs() {
    for (const [input, outId, fmt] of sliderOutputs) {
      const out = document.getElementById(outId);
      if (input && out) out.textContent = fmt(input.value);
    }
  }

  function getGradeInfo(score) {
    if (score >= 80) return { grade: 'A', status: 'High Distinction — Top Tier', color: 'var(--good)' };
    if (score >= 70) return { grade: 'B', status: 'On Track — Good Standing', color: 'var(--accent)' };
    if (score >= 60) return { grade: 'C', status: 'Average — Moderate Risk', color: '#6366f1' };
    if (score >= 50) return { grade: 'D', status: 'At Risk — Support Recommended', color: 'var(--warn)' };
    return { grade: 'F', status: 'High Risk — Immediate Intervention', color: 'var(--danger)' };
  }

  function computePrediction() {
    updateOutputs();

    const attendance = Number(attendanceEl?.value ?? 85);
    const hours = Number(hoursEl?.value ?? 20);
    const previous = Number(previousEl?.value ?? 75);
    const tutoring = Number(tutoringEl?.value ?? 1);
    const resourcesChecked = resourceRadios.find((r) => r.checked);
    const resources = Number(resourcesChecked?.value ?? 1);

    // Weighted scoring aligned with Random Forest top drivers (0-100 scale)
    const attPts = (attendance / 100) * 32;
    const hrsPts = (Math.min(hours, 40) / 40) * 24;
    const prevPts = (previous / 100) * 30;
    const tutPts = (Math.min(tutoring, 8) / 8) * 8;
    const resPts = (resources / 2) * 6;

    const score = Math.max(0, Math.min(100, attPts + hrsPts + prevPts + tutPts + resPts));

    const { grade, status, color } = getGradeInfo(score);
    if (gradeBadge) {
      gradeBadge.textContent = grade;
      gradeBadge.style.background = color;
    }
    if (scoreReadout) scoreReadout.textContent = score.toFixed(1);
    if (riskStatus) riskStatus.textContent = status;

    const contributions = [
      ['Attendance (32%)', attPts],
      ['Previous Score (30%)', prevPts],
      ['Hours Studied (24%)', hrsPts],
      ['Tutoring Sessions (8%)', tutPts],
      ['Access to Resources (6%)', resPts],
    ];

    if (factorList) {
      factorList.innerHTML = contributions
        .map(([label, pts]) => `<li><span>${label}</span><strong>+${pts.toFixed(1)} pts</strong></li>`)
        .join('');
    }
  }

  [attendanceEl, hoursEl, previousEl, tutoringEl].forEach((el) => {
    el?.addEventListener('input', computePrediction);
    el?.addEventListener('change', computePrediction);
  });

  resourceRadios.forEach((radio) => {
    radio.addEventListener('change', computePrediction);
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    computePrediction();
  });

  resetBtn?.addEventListener('click', () => {
    form.reset();
    requestAnimationFrame(computePrediction);
  });

  computePrediction();
})();

// 5. Dynamic Interactive Charts (Chart.js)
(() => {
  if (typeof Chart === 'undefined') return;

  const factorSelect = document.getElementById('factor-select');
  const factorCanvas = document.getElementById('chart-factor-trends');
  const gradeCanvas = document.getElementById('chart-grade-dist');
  const featureCanvas = document.getElementById('chart-feature-importance');
  const modelCanvas = document.getElementById('chart-model-comparison');

  const FACTOR_DATASETS = {
    attendance: {
      label: 'Mean Exam Score (DS2)',
      labels: ['60–69%', '70–79%', '80–89%', '90–99%', '100%'],
      data: [64.21, 66.28, 68.04, 70.11, 70.77],
      counts: [1573, 1681, 1607, 1665, 81],
      type: 'line',
    },
    hours: {
      label: 'Mean Exam Score (DS2)',
      labels: ['0–9 hrs', '10–19 hrs', '20–29 hrs', '30–39 hrs', '40–49 hrs'],
      data: [63.82, 65.99, 68.20, 70.86, 74.50],
      counts: [271, 2808, 3152, 374, 2],
      type: 'line',
    },
    parental: {
      label: 'Mean Exam Score (DS2)',
      labels: ['High School', 'College', 'Postgraduate'],
      data: [66.89, 67.32, 67.97],
      counts: [3223, 1989, 1305],
      type: 'bar',
    },
    prep: {
      label: 'Mean Exam Score (DS1)',
      labels: ['No Test Prep', 'Completed Test Prep'],
      data: [65.04, 72.67],
      counts: [642, 358],
      type: 'bar',
    },
  };

  function getThemeColors() {
    const styles = getComputedStyle(document.documentElement);
    return {
      text: styles.getPropertyValue('--text').trim() || '#0f172a',
      muted: styles.getPropertyValue('--text-muted').trim() || '#475569',
      border: styles.getPropertyValue('--border').trim() || '#cbd5e1',
      accent: styles.getPropertyValue('--accent').trim() || '#2563eb',
    };
  }

  let factorChart = null;
  const otherCharts = [];

  function renderFactorChart(key) {
    if (!factorCanvas) return;
    const ds = FACTOR_DATASETS[key] || FACTOR_DATASETS.attendance;
    const c = getThemeColors();

    if (factorChart) factorChart.destroy();
    factorChart = new Chart(factorCanvas, {
      type: ds.type,
      data: {
        labels: ds.labels,
        datasets: [{
          label: ds.label,
          data: ds.data,
          borderColor: '#c2410c',
          backgroundColor: ds.type === 'line'
            ? 'rgba(194, 65, 12, 0.14)'
            : ['#c2410c', '#0f766e', '#b45309', '#4338ca', '#be185d'],
          pointBackgroundColor: '#c2410c',
          pointBorderColor: '#fffdf9',
          pointBorderWidth: 2,
          fill: ds.type === 'line',
          tension: 0.3,
          pointRadius: 5,
          borderRadius: 4,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: c.text } },
          tooltip: {
            callbacks: {
              afterLabel: (ctx) => `Students: ${ds.counts[ctx.dataIndex].toLocaleString()}`,
            },
          },
        },
        scales: {
          x: { ticks: { color: c.muted }, grid: { color: c.border } },
          y: { ticks: { color: c.muted }, grid: { color: c.border }, suggestedMin: 60, suggestedMax: 76 },
        },
      },
    });
  }

  function renderStaticDataCharts() {
    otherCharts.forEach((ch) => ch.destroy());
    otherCharts.length = 0;
    const c = getThemeColors();

    if (gradeCanvas) {
      otherCharts.push(new Chart(gradeCanvas, {
        type: 'doughnut',
        data: {
          labels: ['Grade A (≥80)', 'Grade B (70–79)', 'Grade C (60–69)', 'Grade D (50–59)', 'Grade F (<50)'],
          datasets: [{
            data: [246, 1838, 5170, 250, 103],
            backgroundColor: ['#15803d', '#0f766e', '#c2410c', '#b45309', '#991b1b'],
            borderColor: 'transparent',
            hoverOffset: 8,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: window.innerWidth < 520 ? 'bottom' : 'right', labels: { color: c.text } },
            tooltip: {
              callbacks: {
                label: (ctx) => {
                  const pct = ((ctx.parsed / 7607) * 100).toFixed(1);
                  return ` ${ctx.label}: ${ctx.parsed.toLocaleString()} (${pct}%)`;
                },
              },
            },
          },
        },
      }));
    }

    if (featureCanvas) {
      otherCharts.push(new Chart(featureCanvas, {
        type: 'bar',
        data: {
          labels: [
            'Attendance', 'Hours Studied', 'Previous Scores', 'Tutoring Sessions', 'Sleep Hours',
            'Physical Activity', 'Peer Influence (+)', 'Resources (Low)', 'Family Income (Low)', 'Resources (Med)',
          ],
          datasets: [{
            label: 'Importance',
            data: [0.3020, 0.1967, 0.0977, 0.0431, 0.0369, 0.0322, 0.0212, 0.0202, 0.0180, 0.0173],
            backgroundColor: [
              '#9a3412', '#c2410c', '#d97706', '#0f766e', '#0d9488',
              '#4338ca', '#6d28d9', '#78716c', '#a8a29e', '#d6d3d1',
            ],
            borderRadius: 3,
          }],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: c.muted }, grid: { color: c.border } },
            y: { ticks: { color: c.text, font: { size: 11 } }, grid: { display: false } },
          },
        },
      }));
    }

    if (modelCanvas) {
      otherCharts.push(new Chart(modelCanvas, {
        type: 'bar',
        data: {
          labels: ['MLP (NN)', 'Logistic Reg', 'Random Forest', 'Decision Tree', 'KNN'],
          datasets: [
            { label: 'Accuracy', data: [86.47, 83.44, 81.14, 77.00, 73.78], backgroundColor: '#c2410c', borderRadius: 3 },
            { label: 'F1-Score', data: [84.20, 80.15, 78.12, 75.06, 70.00], backgroundColor: '#0f766e', borderRadius: 3 },
            { label: '5-Fold CV', data: [86.10, 84.91, 81.30, 76.19, 73.92], backgroundColor: '#b45309', borderRadius: 3 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: c.text } } },
          scales: {
            x: { ticks: { color: c.muted }, grid: { display: false } },
            y: { ticks: { color: c.muted }, grid: { color: c.border }, suggestedMin: 60, suggestedMax: 95 },
          },
        },
      }));
    }
  }

  factorSelect?.addEventListener('change', (e) => renderFactorChart(e.target.value));
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    requestAnimationFrame(() => {
      renderFactorChart(factorSelect?.value || 'attendance');
      renderStaticDataCharts();
    });
  });

  renderFactorChart(factorSelect?.value || 'attendance');
  renderStaticDataCharts();
})();

// 6. Custom Manual Data Entry & Analyzer (5-8 values, independent of datasets)
(() => {
  const openBtn = document.getElementById('open-manual-btn');
  const section = document.getElementById('manual-analyzer');
  const form = document.getElementById('manual-data-form');
  const rowsContainer = document.getElementById('manual-rows');
  const addRowBtn = document.getElementById('manual-add-row');
  const sampleBtn = document.getElementById('manual-sample');
  const clearBtn = document.getElementById('manual-clear');
  const errorEl = document.getElementById('manual-error');
  const chartTypeSelect = document.getElementById('manual-chart-type');
  const canvas = document.getElementById('chart-manual-data');

  if (!form || !rowsContainer || !canvas) return;

  const MIN_ROWS = 5;
  const MAX_ROWS = 8;
  let manualChart = null;
  let lastEntries = [
    { label: 'Item 1', value: 72 },
    { label: 'Item 2', value: 85 },
    { label: 'Item 3', value: 64 },
    { label: 'Item 4', value: 91 },
    { label: 'Item 5', value: 78 },
  ];

  function createRow(index, label = `Item ${index + 1}`, value = '') {
    const row = document.createElement('div');
    row.className = 'manual-row';
    row.innerHTML = `
      <input type="text" class="manual-label" aria-label="Label ${index + 1}" value="${label}" placeholder="Label">
      <input type="number" step="any" class="manual-value" aria-label="Value ${index + 1}" value="${value}" placeholder="Enter value">
      <button type="button" class="manual-remove" aria-label="Remove row ${index + 1}" title="Remove row">&times;</button>
    `;
    row.querySelector('.manual-remove').addEventListener('click', () => {
      if (rowsContainer.children.length > MIN_ROWS) {
        row.remove();
        syncRowControls();
      }
    });
    return row;
  }

  function syncRowControls() {
    const count = rowsContainer.children.length;
    if (addRowBtn) addRowBtn.disabled = count >= MAX_ROWS;
    rowsContainer.querySelectorAll('.manual-remove').forEach((btn) => {
      btn.disabled = count <= MIN_ROWS;
    });
  }

  function initRows(entries) {
    rowsContainer.innerHTML = '';
    entries.forEach((entry, i) => {
      rowsContainer.appendChild(createRow(i, entry.label, entry.value));
    });
    syncRowControls();
  }

  function computeStats(values) {
    const n = values.length;
    const mean = values.reduce((a, b) => a + b, 0) / n;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(n / 2);
    const median = n % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    const min = sorted[0];
    const max = sorted[n - 1];
    const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
    const std = Math.sqrt(variance);
    return { n, mean, median, min, max, std };
  }

  function renderManualChart(entries) {
    if (typeof Chart === 'undefined') return;
    const styles = getComputedStyle(document.documentElement);
    const text = styles.getPropertyValue('--text').trim() || '#18181b';
    const muted = styles.getPropertyValue('--text-muted').trim() || '#52525b';
    const border = styles.getPropertyValue('--border').trim() || '#e4e4e7';
    const type = chartTypeSelect?.value || 'bar';
    const palette = ['#c2410c', '#0f766e', '#b45309', '#15803d', '#4338ca', '#9a3412', '#0d9488', '#be185d'];

    if (manualChart) manualChart.destroy();
    manualChart = new Chart(canvas, {
      type,
      data: {
        labels: entries.map((e) => e.label),
        datasets: [{
          label: 'Entered Value',
          data: entries.map((e) => e.value),
          backgroundColor: type === 'line' ? 'rgba(194, 65, 12, 0.15)' : palette.slice(0, entries.length),
          borderColor: type === 'doughnut' ? 'transparent' : '#c2410c',
          borderWidth: type === 'line' ? 2.5 : 0,
          tension: 0.3,
          fill: type === 'line',
          pointRadius: 5,
          borderRadius: 4,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: type === 'doughnut', labels: { color: text } },
        },
        scales: type === 'doughnut' ? {} : {
          x: { ticks: { color: muted }, grid: { display: false } },
          y: { ticks: { color: muted }, grid: { color: border } },
        },
      },
    });
  }

  function analyzeManualData() {
    const rows = [...rowsContainer.querySelectorAll('.manual-row')];
    const entries = [];
    for (let i = 0; i < rows.length; i++) {
      const labelInput = rows[i].querySelector('.manual-label');
      const valInput = rows[i].querySelector('.manual-value');
      const raw = valInput?.value.trim();
      if (raw !== '') {
        const num = Number(raw);
        if (Number.isNaN(num)) {
          errorEl.textContent = `Row ${i + 1} must be a valid number.`;
          errorEl.hidden = false;
          return;
        }
        entries.push({ label: labelInput?.value.trim() || `Item ${i + 1}`, value: num });
      }
    }

    if (entries.length < MIN_ROWS || entries.length > MAX_ROWS) {
      errorEl.textContent = `Please enter between ${MIN_ROWS} and ${MAX_ROWS} numeric values (currently ${entries.length}).`;
      errorEl.hidden = false;
      return;
    }

    errorEl.hidden = true;
    lastEntries = entries;
    const stats = computeStats(entries.map((e) => e.value));

    document.getElementById('m-count').textContent = String(stats.n);
    document.getElementById('m-mean').textContent = stats.mean.toFixed(2);
    document.getElementById('m-median').textContent = stats.median.toFixed(2);
    document.getElementById('m-minmax').textContent = `${stats.min} / ${stats.max}`;
    document.getElementById('m-std').textContent = stats.std.toFixed(2);

    renderManualChart(entries);
  }

  openBtn?.addEventListener('click', () => {
    section?.scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => rowsContainer.querySelector('.manual-value')?.focus(), 250);
  });

  addRowBtn?.addEventListener('click', () => {
    const count = rowsContainer.children.length;
    if (count < MAX_ROWS) {
      rowsContainer.appendChild(createRow(count));
      syncRowControls();
    }
  });

  sampleBtn?.addEventListener('click', () => {
    initRows([
      { label: 'Quiz 1', value: 72 },
      { label: 'Quiz 2', value: 85 },
      { label: 'Midterm', value: 68 },
      { label: 'Project', value: 92 },
      { label: 'Lab', value: 81 },
      { label: 'Final', value: 88 },
    ]);
    analyzeManualData();
  });

  clearBtn?.addEventListener('click', () => {
    initRows([
      { label: 'Item 1', value: '' },
      { label: 'Item 2', value: '' },
      { label: 'Item 3', value: '' },
      { label: 'Item 4', value: '' },
      { label: 'Item 5', value: '' },
    ]);
    errorEl.hidden = true;
    ['m-count', 'm-mean', 'm-median', 'm-minmax', 'm-std'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = '—';
    });
    if (manualChart) {
      manualChart.destroy();
      manualChart = null;
    }
    rowsContainer.querySelector('.manual-value')?.focus();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    analyzeManualData();
  });

  chartTypeSelect?.addEventListener('change', () => {
    if (lastEntries.length >= MIN_ROWS) renderManualChart(lastEntries);
  });

  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    requestAnimationFrame(() => {
      if (lastEntries.length >= MIN_ROWS && manualChart) renderManualChart(lastEntries);
    });
  });

  initRows(lastEntries);
  analyzeManualData();
})();

// 7. Reference CSV Datasets Dialog
(() => {
  const openBtn = document.getElementById('open-datasets-btn');
  const closeBtn = document.getElementById('close-datasets-btn');
  const dialog = document.getElementById('datasets-dialog');
  if (!openBtn || !dialog) return;

  openBtn.addEventListener('click', () => dialog.showModal());
  closeBtn?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
})();
