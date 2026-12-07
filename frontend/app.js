/**
 * Meghanadh Bodapati Portfolio — Frontend Controller
 * Handles theme persistence, live chatbot performance metrics (/api/metrics),
 * and the floating RAG chat widget (/api/chat).
 */

const THEME_KEY = 'meghanadh_portfolio_theme';

const themeToggle = document.getElementById('themeToggle');
const themeIcon = document.getElementById('themeIcon');

const chatPanel = document.getElementById('chatPanel');
const chatToggleBtn = document.getElementById('chatToggleBtn');
const openChatNavBtn = document.getElementById('openChatNavBtn');
const closeChatBtn = document.getElementById('closeChatBtn');
const chatMessages = document.getElementById('chatMessages');
const chatForm = document.getElementById('chatForm');
const chatInput = document.getElementById('chatInput');
const chatSendBtn = document.getElementById('chatSendBtn');
const starterChips = document.getElementById('starterChips');

const refreshMetricsBtn = document.getElementById('refreshMetricsBtn');
const metricsUpdatedAt = document.getElementById('metricsUpdatedAt');
const metricsStatus = document.getElementById('metricsStatus');
const intentChart = document.getElementById('intentChart');

const kpiTotalQueries = document.getElementById('kpiTotalQueries');
const kpiAvgLatency = document.getElementById('kpiAvgLatency');
const kpiP95Latency = document.getElementById('kpiP95Latency');
const kpiFallbackRate = document.getElementById('kpiFallbackRate');
const kpiFallbackSub = document.getElementById('kpiFallbackSub');
const kpiAvgSimilarity = document.getElementById('kpiAvgSimilarity');

/* ---------------- Theme Management ---------------- */

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(THEME_KEY, theme);
  themeIcon.innerHTML = theme === 'dark' ? '&#9788;' : '&#9790;';
}

const savedTheme = localStorage.getItem(THEME_KEY) || 'dark';
applyTheme(savedTheme);

themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

/* ---------------- Chat Widget Controls ---------------- */

function setChatOpen(isOpen) {
  chatPanel.classList.toggle('hidden', !isOpen);
  chatToggleBtn.setAttribute('aria-expanded', String(isOpen));
  if (isOpen) {
    chatInput.focus();
  }
}

chatToggleBtn.addEventListener('click', () => {
  const isCurrentlyHidden = chatPanel.classList.contains('hidden');
  setChatOpen(isCurrentlyHidden);
});

openChatNavBtn.addEventListener('click', () => setChatOpen(true));
closeChatBtn.addEventListener('click', () => setChatOpen(false));

function appendMessage(role, text, meta = null) {
  const wrapper = document.createElement('div');
  wrapper.className = `msg ${role === 'user' ? 'msg-user' : 'msg-bot'}`;

  const body = document.createElement('p');
  body.textContent = text;
  wrapper.appendChild(body);

  if (meta) {
    const metaRow = document.createElement('div');
    metaRow.className = 'msg-meta';

    if (typeof meta.latency_ms === 'number') {
      const lat = document.createElement('span');
      lat.className = 'meta-badge';
      lat.textContent = `${meta.latency_ms} ms`;
      metaRow.appendChild(lat);
    }

    if (typeof meta.top_similarity_score === 'number') {
      const sim = document.createElement('span');
      sim.className = 'meta-badge';
      sim.textContent = `sim: ${meta.top_similarity_score.toFixed(3)}`;
      metaRow.appendChild(sim);
    }

    if (meta.detected_intent) {
      const intent = document.createElement('span');
      intent.className = 'meta-badge';
      intent.textContent = meta.detected_intent;
      metaRow.appendChild(intent);
    }

    if (meta.is_fallback) {
      const fb = document.createElement('span');
      fb.className = 'meta-badge fallback';
      fb.textContent = 'fallback';
      metaRow.appendChild(fb);
    }

    wrapper.appendChild(metaRow);
  }

  chatMessages.appendChild(wrapper);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return wrapper;
}

async function sendChatQuery(query) {
  const trimmed = query.trim();
  if (!trimmed) return;

  appendMessage('user', trimmed);
  chatInput.value = '';
  chatInput.disabled = true;
  chatSendBtn.disabled = true;

  const thinkingNode = appendMessage('bot', 'Searching resume knowledge base...');

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: trimmed }),
    });

    const data = await res.json();
    thinkingNode.remove();

    if (!res.ok) {
      appendMessage(
        'bot',
        data.error || 'Unable to reach the RAG chatbot backend.'
      );
      return;
    }

    appendMessage('bot', data.response, {
      latency_ms: data.latency_ms,
      top_similarity_score: data.top_similarity_score,
      detected_intent: data.detected_intent,
      is_fallback: data.is_fallback,
    });
  } catch (err) {
    thinkingNode.remove();
    appendMessage(
      'bot',
      'Network error while contacting /api/chat. Ensure the Node.js server is running.'
    );
  } finally {
    chatInput.disabled = false;
    chatSendBtn.disabled = false;
    chatInput.focus();
  }
}

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  sendChatQuery(chatInput.value);
});

starterChips.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const question = chip.getAttribute('data-question');
  if (question) {
    sendChatQuery(question);
  }
});

/* ---------------- Live Performance Metrics Dashboard ---------------- */

function formatIntentLabel(intent) {
  return intent.replace(/_/g, ' ');
}

function renderIntentChart(topIntents, totalQueries) {
  intentChart.innerHTML = '';

  if (!Array.isArray(topIntents) || topIntents.length === 0) {
    const emptyMsg = document.createElement('p');
    emptyMsg.className = 'muted-text mono';
    emptyMsg.textContent = 'No intent records available yet.';
    intentChart.appendChild(emptyMsg);
    return;
  }

  const maxCount = Math.max(...topIntents.map((item) => item.count), 1);

  topIntents.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'intent-row';

    const label = document.createElement('span');
    label.className = 'intent-name mono';
    label.textContent = formatIntentLabel(item.intent);
    label.title = item.intent;

    const track = document.createElement('div');
    track.className = 'intent-bar-track';

    const fill = document.createElement('div');
    fill.className = `intent-bar-fill ${
      item.intent === 'out_of_scope' ? 'is-fallback-bar' : ''
    }`;
    const widthPct = Math.max((item.count / maxCount) * 100, 4);
    fill.style.width = `${widthPct}%`;

    track.appendChild(fill);

    const pct =
      typeof item.percentage === 'number'
        ? item.percentage
        : ((item.count / Math.max(totalQueries, 1)) * 100).toFixed(1);

    const countEl = document.createElement('span');
    countEl.className = 'intent-count mono';
    countEl.textContent = `${item.count} (${pct}%)`;

    row.appendChild(label);
    row.appendChild(track);
    row.appendChild(countEl);
    intentChart.appendChild(row);
  });
}

function showMetricsBanner(message) {
  metricsStatus.textContent = message;
  metricsStatus.classList.remove('hidden');
}

function hideMetricsBanner() {
  metricsStatus.classList.add('hidden');
  metricsStatus.textContent = '';
}

async function fetchMetrics() {
  refreshMetricsBtn.disabled = true;
  refreshMetricsBtn.textContent = 'Loading...';

  try {
    const res = await fetch('/api/metrics');
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();

    if (data.empty) {
      kpiTotalQueries.textContent = '0';
      kpiAvgLatency.textContent = '--';
      kpiP95Latency.textContent = '--';
      kpiFallbackRate.textContent = '--';
      kpiAvgSimilarity.textContent = '--';
      metricsUpdatedAt.textContent = 'Awaiting analytics run';
      renderIntentChart([], 0);
      showMetricsBanner(
        data.message ||
          'No metrics found yet. Run `python analytics/analyze_metrics.py` to generate metrics_summary.'
      );
      return;
    }

    hideMetricsBanner();

    kpiTotalQueries.textContent = String(data.total_queries ?? 0);
    kpiAvgLatency.textContent = `${data.avg_latency_ms ?? 0} ms`;
    kpiP95Latency.textContent = `${data.p95_latency_ms ?? 0} ms`;
    kpiFallbackRate.textContent = `${data.fallback_rate_pct ?? 0}%`;
    kpiFallbackSub.textContent = `${data.fallback_count ?? 0} of ${
      data.total_queries ?? 0
    } queries`;
    kpiAvgSimilarity.textContent = Number(
      data.avg_similarity_score ?? 0
    ).toFixed(3);

    if (data.generated_at) {
      const parsedDate = new Date(data.generated_at);
      metricsUpdatedAt.textContent = Number.isNaN(parsedDate.getTime())
        ? ''
        : `Updated ${parsedDate.toLocaleString()}`;
    }

    renderIntentChart(data.top_intents, data.total_queries);
  } catch (err) {
    showMetricsBanner(
      'Unable to fetch /api/metrics. Start the Node.js backend server and ensure MongoDB is running.'
    );
    intentChart.innerHTML =
      '<p class="muted-text mono">Connect backend + MongoDB to load intent metrics.</p>';
  } finally {
    refreshMetricsBtn.disabled = false;
    refreshMetricsBtn.textContent = 'Refresh Metrics';
  }
}

refreshMetricsBtn.addEventListener('click', fetchMetrics);
fetchMetrics();
