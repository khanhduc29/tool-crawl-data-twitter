/**
 * Twitter/X Scraper Tool — Frontend Application
 */

// ============================================================
// State
// ============================================================
const state = {
  currentSection: 'search',
  currentTaskId: null,
  isLoading: false,
};

// ============================================================
// DOM Elements
// ============================================================
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// ============================================================
// Navigation
// ============================================================
$$('.nav-item').forEach(item => {
  item.addEventListener('click', (e) => {
    e.preventDefault();
    const section = item.dataset.section;
    switchSection(section);
  });
});

function switchSection(section) {
  state.currentSection = section;

  // Update nav
  $$('.nav-item').forEach(n => n.classList.remove('active'));
  $(`[data-section="${section}"]`).classList.add('active');

  // Update sections
  $$('.content-section').forEach(s => s.classList.remove('active'));
  $(`#section-${section}`).classList.add('active');

  // Close mobile sidebar
  $('#sidebar').classList.remove('open');

  // Auto-load data for specific sections
  if (section === 'history') loadHistory();
}

// Mobile sidebar toggle
$('#sidebarToggle')?.addEventListener('click', () => {
  $('#sidebar').classList.toggle('open');
});

// ============================================================
// API Helpers
// ============================================================
async function apiCall(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `HTTP ${response.status}`);
  }
  return data;
}

// ============================================================
// Toast Notifications
// ============================================================
function showToast(message, type = 'info') {
  const container = $('#toastContainer');
  const icons = { success: '✅', error: '❌', info: 'ℹ️', warning: '⚠️' };

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <span class="toast-icon">${icons[type]}</span>
    <span class="toast-message">${message}</span>
  `;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'toastOut 0.35s ease forwards';
    setTimeout(() => toast.remove(), 350);
  }, 4000);
}

// ============================================================
// Modal
// ============================================================
function showModal(title, content) {
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = content;
  $('#modalOverlay').classList.add('active');
}

function closeModal() {
  $('#modalOverlay').classList.remove('active');
}

$('#modalClose').addEventListener('click', closeModal);
$('#modalOverlay').addEventListener('click', (e) => {
  if (e.target === $('#modalOverlay')) closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

// ============================================================
// Loading / Empty / Error States
// ============================================================
function showLoading(container, message = 'Đang cào dữ liệu...') {
  container.innerHTML = `
    <div class="loading-state">
      <div class="spinner"></div>
      <p>${message}</p>
    </div>
  `;
}

function showEmpty(container, message = 'Chưa có dữ liệu. Hãy bắt đầu cào!') {
  container.innerHTML = `
    <div class="empty-state">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
      </svg>
      <p>${message}</p>
    </div>
  `;
}

function showError(container, error, hint = '') {
  container.innerHTML = `
    <div class="error-state">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="40" height="40">
        <circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>
      </svg>
      <p>${escapeHtml(error)}</p>
      ${hint ? `<p class="error-hint">${hint}</p>` : ''}
    </div>
  `;
}

// ============================================================
// Formatting Helpers
// ============================================================
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

function formatNumber(num) {
  if (num === undefined || num === null) return '0';
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
  return num.toString();
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  const now = new Date();
  const diff = now - date;
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (mins < 1) return 'vừa xong';
  if (mins < 60) return `${mins} phút trước`;
  if (hours < 24) return `${hours} giờ trước`;
  if (days < 7) return `${days} ngày trước`;
  return date.toLocaleDateString('vi-VN', { year: 'numeric', month: 'short', day: 'numeric' });
}

function getInitials(name) {
  if (!name) return '?';
  return name.charAt(0).toUpperCase();
}

function linkifyText(text) {
  if (!text) return '';
  let result = escapeHtml(text);
  // Links
  result = result.replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  // Hashtags
  result = result.replace(/#(\w+)/g, '<a href="https://x.com/search?q=%23$1" target="_blank" rel="noopener">#$1</a>');
  // Mentions
  result = result.replace(/@(\w+)/g, '<a href="https://x.com/$1" target="_blank" rel="noopener">@$1</a>');
  return result;
}

// ============================================================
// Render Helpers
// ============================================================
function renderTweetCard(tweet) {
  const photoCount = (tweet.photos && tweet.photos.length) || 0;
  const visiblePhotos = tweet.photos ? tweet.photos.slice(0, 4) : [];
  const mediaClass = photoCount > 0 ? `media-${Math.min(photoCount, 4)}` : '';
  const photos = photoCount > 0
    ? `<div class="tweet-media ${mediaClass}">${visiblePhotos.map(p => `<img src="${escapeHtml(p.url || p)}" alt="Tweet media" loading="lazy" onerror="this.style.display='none'">`).join('')}</div>`
    : '';

  return `
    <div class="tweet-card">
      <div class="tweet-header">
        <div class="tweet-avatar">${getInitials(tweet.name)}</div>
        <div class="tweet-user-info">
          <div class="tweet-name">${escapeHtml(tweet.name)}</div>
          <div class="tweet-username">@${escapeHtml(tweet.username)}</div>
        </div>
        <div class="tweet-time">${formatDate(tweet.timeParsed)}</div>
      </div>
      <div class="tweet-text">${linkifyText(tweet.text)}</div>
      ${photos}
      <div class="tweet-stats">
        <div class="tweet-stat">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
          ${formatNumber(tweet.likes)}
        </div>
        <div class="tweet-stat">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
          ${formatNumber(tweet.retweets)}
        </div>
        <div class="tweet-stat">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          ${formatNumber(tweet.replies)}
        </div>
        <div class="tweet-stat">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
          ${formatNumber(tweet.views)}
        </div>
        ${tweet.permanentUrl ? `
          <div class="tweet-link">
            <a href="${escapeHtml(tweet.permanentUrl)}" target="_blank" rel="noopener">
              Xem trên X →
            </a>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

function renderResultsHeader(count, taskId) {
  return `
    <div class="results-header">
      <span class="results-count">Tìm thấy ${count} kết quả</span>
      <div class="results-actions">
        <button class="btn btn-secondary btn-sm" onclick="exportData('${taskId}', 'json')">
          📥 JSON
        </button>
        <button class="btn btn-secondary btn-sm" onclick="exportData('${taskId}', 'csv')">
          📊 CSV
        </button>
        <button class="btn btn-secondary btn-sm" onclick="viewRawData('${taskId}')">
          👁 Raw Data
        </button>
      </div>
    </div>
  `;
}

function renderProfileCard(profile) {
  const bannerImg = profile.banner
    ? `<img src="${escapeHtml(profile.banner)}" alt="Banner" onerror="this.style.display='none'">`
    : '';

  const avatarContent = profile.avatar
    ? `<img src="${escapeHtml(profile.avatar)}" alt="Avatar" onerror="this.parentElement.textContent='${getInitials(profile.name)}'">`
    : getInitials(profile.name);

  const verifiedBadge = (profile.isVerified || profile.isBlueVerified)
    ? '<span class="verified-badge">✓ Verified</span>'
    : '';

  return `
    <div class="profile-card">
      <div class="profile-banner">${bannerImg}</div>
      <div class="profile-info">
        <div class="profile-avatar-wrapper">
          <div class="profile-avatar">${avatarContent}</div>
        </div>
        <div class="profile-name-row">
          <div>
            <div class="profile-name">${escapeHtml(profile.name)} ${verifiedBadge}</div>
            <div class="profile-handle">@${escapeHtml(profile.username)}</div>
          </div>
          <a href="${escapeHtml(profile.url)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">
            Xem trên X →
          </a>
        </div>
        <div class="profile-bio">${linkifyText(profile.biography)}</div>
        <div class="profile-meta">
          ${profile.location ? `
            <div class="profile-meta-item">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
              ${escapeHtml(profile.location)}
            </div>
          ` : ''}
          ${profile.website ? `
            <div class="profile-meta-item">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
              <a href="${escapeHtml(profile.website)}" target="_blank" rel="noopener" style="color: var(--accent-primary)">${escapeHtml(profile.website)}</a>
            </div>
          ` : ''}
          ${profile.joined ? `
            <div class="profile-meta-item">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              Tham gia ${formatDate(profile.joined)}
            </div>
          ` : ''}
        </div>
        <div class="profile-stats-grid">
          <div class="profile-stat-card">
            <div class="profile-stat-value">${formatNumber(profile.followersCount)}</div>
            <div class="profile-stat-label">Followers</div>
          </div>
          <div class="profile-stat-card">
            <div class="profile-stat-value">${formatNumber(profile.followingCount)}</div>
            <div class="profile-stat-label">Following</div>
          </div>
          <div class="profile-stat-card">
            <div class="profile-stat-value">${formatNumber(profile.tweetsCount)}</div>
            <div class="profile-stat-label">Tweets</div>
          </div>
          <div class="profile-stat-card">
            <div class="profile-stat-value">${formatNumber(profile.likesCount)}</div>
            <div class="profile-stat-label">Likes</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderTrendCard(trend) {
  const volume = trend.tweetVolume
    ? `<span class="trend-volume">${escapeHtml(trend.tweetVolume)} posts</span>`
    : '';
  const category = trend.category
    ? `<span class="trend-category">${escapeHtml(trend.category)}</span>`
    : '';

  const safeName = trend.name.replace(/'/g, "\\'").replace(/"/g, '&quot;');
  return `
    <div class="trend-card clickable" onclick="viewTrendDetail('${safeName}')">
      <div class="trend-rank">#${trend.rank}</div>
      <div class="trend-info">
        <div class="trend-name">${escapeHtml(trend.name)}</div>
        ${category}
        ${volume}
      </div>
      <div class="trend-link">
        <a href="${escapeHtml(trend.url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Xem trên X →</a>
      </div>
    </div>
  `;
}

function renderTaskCard(task) {
  return `
    <div class="task-card" onclick="viewTaskDetail('${task.id}')">
      <span class="task-type-badge ${task.type}">${task.type.replace('_', ' ')}</span>
      <div class="task-info">
        <div class="task-query">${escapeHtml(task.query)}</div>
        <div class="task-time">${formatDate(task.createdAt)}</div>
      </div>
      <span class="task-count">${task.resultCount} kết quả</span>
      <span class="task-status ${task.status}">${task.status === 'success' ? '✅' : task.status === 'error' ? '❌' : '⏳'} ${task.status}</span>
    </div>
  `;
}

// ============================================================
// Search
// ============================================================
$('#btnSearch').addEventListener('click', doSearch);
$('#searchQuery').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') doSearch();
});

async function doSearch() {
  const query = $('#searchQuery').value.trim();
  if (!query) {
    showToast('Vui lòng nhập từ khóa tìm kiếm', 'warning');
    return;
  }

  const maxTweets = parseInt($('#searchMax').value) || 20;
  const searchMode = $('#searchMode').value;
  const container = $('#searchResults');

  showLoading(container, `Đang tìm kiếm "${query}"...`);
  disableBtn('#btnSearch');

  try {
    const result = await apiCall('/api/search', {
      method: 'POST',
      body: JSON.stringify({ query, maxTweets, searchMode }),
    });

    state.currentTaskId = result.taskId;

    if (result.data.length === 0) {
      showEmpty(container, `Không tìm thấy kết quả cho "${query}"`);
    } else {
      container.innerHTML = renderResultsHeader(result.count, result.taskId)
        + result.data.map(renderTweetCard).join('');
    }

    showToast(`Tìm thấy ${result.count} tweets`, 'success');
  } catch (err) {
    showError(container, err.message, 'Twitter có thể đang chặn request. Thử lại sau hoặc dùng credentials.');
    showToast('Lỗi tìm kiếm: ' + err.message, 'error');
  } finally {
    enableBtn('#btnSearch');
  }
}

// ============================================================
// Profile
// ============================================================
$('#btnProfile').addEventListener('click', doProfile);
$('#profileUsername').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') doProfile();
});

async function doProfile() {
  const username = $('#profileUsername').value.trim().replace('@', '');
  if (!username) {
    showToast('Vui lòng nhập username', 'warning');
    return;
  }

  const container = $('#profileResults');
  showLoading(container, `Đang cào profile @${username}...`);
  disableBtn('#btnProfile');

  try {
    const result = await apiCall(`/api/user/${encodeURIComponent(username)}`);
    state.currentTaskId = result.taskId;

    container.innerHTML = renderResultsHeader(1, result.taskId)
      + renderProfileCard(result.data);

    showToast(`Đã lấy profile @${username}`, 'success');
  } catch (err) {
    showError(container, err.message, 'Kiểm tra username có đúng không.');
    showToast('Lỗi lấy profile: ' + err.message, 'error');
  } finally {
    enableBtn('#btnProfile');
  }
}

// ============================================================
// User Timeline
// ============================================================
$('#btnTimeline').addEventListener('click', doTimeline);
$('#timelineUsername').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') doTimeline();
});

async function doTimeline() {
  const username = $('#timelineUsername').value.trim().replace('@', '');
  if (!username) {
    showToast('Vui lòng nhập username', 'warning');
    return;
  }

  const maxTweets = parseInt($('#timelineMax').value) || 20;
  const container = $('#timelineResults');

  showLoading(container, `Đang cào tweets của @${username}...`);
  disableBtn('#btnTimeline');

  try {
    const result = await apiCall(`/api/user/${encodeURIComponent(username)}/tweets`, {
      method: 'POST',
      body: JSON.stringify({ maxTweets }),
    });

    state.currentTaskId = result.taskId;

    if (result.data.length === 0) {
      showEmpty(container, `Không tìm thấy tweets cho @${username}`);
    } else {
      container.innerHTML = renderResultsHeader(result.count, result.taskId)
        + result.data.map(renderTweetCard).join('');
    }

    showToast(`Đã cào ${result.count} tweets từ @${username}`, 'success');
  } catch (err) {
    showError(container, err.message, 'User có thể private hoặc Twitter đang giới hạn.');
    showToast('Lỗi cào timeline: ' + err.message, 'error');
  } finally {
    enableBtn('#btnTimeline');
  }
}

// ============================================================
// Trends
// ============================================================
$('#btnTrends').addEventListener('click', doTrends);

async function doTrends() {
  const container = $('#trendsResults');
  showLoading(container, 'Đang lấy trending topics...');
  disableBtn('#btnTrends');

  // Reset detail panel to empty state
  const panel = $('#trendDetailPanel');
  if (panel) {
    panel.innerHTML = `
      <div class="trends-detail-empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="48" height="48">
          <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>
        </svg>
        <p>Click vào một trend để xem tweets liên quan</p>
      </div>
    `;
  }

  try {
    const result = await apiCall('/api/trends');
    state.currentTaskId = result.taskId;

    if (result.data.length === 0) {
      showEmpty(container, 'Không có trending topics');
    } else {
      container.innerHTML = renderResultsHeader(result.count, result.taskId)
        + result.data.map(renderTrendCard).join('');
    }

    showToast(`Đã lấy ${result.count} trending topics`, 'success');
  } catch (err) {
    showError(container, err.message, 'Twitter có thể đang chặn guest access cho trends.');
    showToast('Lỗi lấy trends: ' + err.message, 'error');
  } finally {
    enableBtn('#btnTrends');
  }
}

// ============================================================
// View Trend Detail — Search tweets related to a trend (right panel)
// ============================================================
window.viewTrendDetail = async function(trendName) {
  const panel = $('#trendDetailPanel');
  if (!panel) return;

  // Highlight active trend card
  document.querySelectorAll('.trend-card').forEach(c => c.classList.remove('active'));
  // Find the clicked card by matching trend name text
  document.querySelectorAll('.trend-card').forEach(c => {
    const nameEl = c.querySelector('.trend-name');
    if (nameEl && nameEl.textContent === trendName) {
      c.classList.add('active');
    }
  });

  const headerHtml = `
    <div class="trend-detail-header">
      <h3>🔍 Tweets về "${escapeHtml(trendName)}"</h3>
    </div>
  `;

  panel.innerHTML = headerHtml + '<div class="loading-state"><span class="spinner"></span> Đang tìm tweets liên quan...</div>';

  try {
    const result = await apiCall('/api/search', {
      method: 'POST',
      body: JSON.stringify({ query: trendName, mode: 'Top', maxTweets: 10 }),
    });

    if (result.data.length === 0) {
      panel.innerHTML = headerHtml + '<div class="empty-state">Không tìm thấy tweets cho trend này</div>';
    } else {
      panel.innerHTML = headerHtml.replace('</h3>', ` (${result.count} kết quả)</h3>`) + result.data.map(renderTweetCard).join('');
    }
  } catch (err) {
    panel.innerHTML = headerHtml + `<div class="error-state">Lỗi: ${escapeHtml(err.message)}</div>`;
  }
};

// ============================================================
// History
// ============================================================
$('#btnRefreshHistory').addEventListener('click', loadHistory);

async function loadHistory() {
  const container = $('#historyResults');
  showLoading(container, 'Đang tải lịch sử...');

  try {
    const result = await apiCall('/api/tasks');

    if (result.data.length === 0) {
      showEmpty(container, 'Chưa có task nào. Hãy bắt đầu cào dữ liệu!');
    } else {
      container.innerHTML = result.data.map(renderTaskCard).join('');
    }
  } catch (err) {
    showError(container, err.message);
  }
}

// ============================================================
// Export / View Raw
// ============================================================
window.exportData = function(taskId, format) {
  window.open(`/api/export/${taskId}?format=${format}`, '_blank');
  showToast(`Đang export ${format.toUpperCase()}...`, 'info');
};

window.viewRawData = async function(taskId) {
  try {
    const result = await apiCall(`/api/tasks/${taskId}`);
    const data = result.data?.result || result.data;
    showModal('Raw Data (JSON)', `<pre>${escapeHtml(JSON.stringify(data, null, 2))}</pre>`);
  } catch (err) {
    showToast('Lỗi xem raw data: ' + err.message, 'error');
  }
};

window.viewTaskDetail = async function(taskId) {
  try {
    const result = await apiCall(`/api/tasks/${taskId}`);
    const task = result.data;

    let bodyHtml = `
      <p><strong>Type:</strong> ${task.type}</p>
      <p><strong>Query:</strong> ${escapeHtml(task.query)}</p>
      <p><strong>Status:</strong> ${task.status}</p>
      <p><strong>Results:</strong> ${task.resultCount}</p>
      <p><strong>Created:</strong> ${formatDate(task.createdAt)}</p>
      ${task.error ? `<p style="color: var(--error)"><strong>Error:</strong> ${escapeHtml(task.error)}</p>` : ''}
      <hr style="border-color: var(--border-color); margin: 16px 0">
      <pre>${escapeHtml(JSON.stringify(task.result, null, 2))}</pre>
    `;

    showModal(`Task: ${task.query}`, bodyHtml);
  } catch (err) {
    showToast('Lỗi xem task: ' + err.message, 'error');
  }
};

// ============================================================
// Button Helpers
// ============================================================
function disableBtn(selector) {
  const btn = $(selector);
  if (!btn) return;
  btn.disabled = true;
  btn._origHtml = btn.innerHTML;
  btn.innerHTML = '<span class="spinner"></span> Đang chạy...';
}

function enableBtn(selector) {
  const btn = $(selector);
  if (!btn) return;
  btn.disabled = false;
  if (btn._origHtml) btn.innerHTML = btn._origHtml;
}

// ============================================================
// Status Check
// ============================================================
async function checkStatus() {
  try {
    const result = await apiCall('/api/status');
    const dot = $('.status-dot');
    const text = $('.status-text');

    if (result.scraper === 'initialized') {
      dot.classList.add('online');
      dot.classList.remove('error');
      text.textContent = result.isLoggedIn ? 'Đã đăng nhập' : 'Guest Mode';
    } else {
      dot.classList.remove('online');
      dot.classList.add('error');
      text.textContent = 'Không kết nối';
    }
  } catch {
    const dot = $('.status-dot');
    const text = $('.status-text');
    dot.classList.remove('online');
    dot.classList.add('error');
    text.textContent = 'Server offline';
  }
}

// ============================================================
// Manual Login
// ============================================================
$('#btnManualLogin').addEventListener('click', async () => {
  try {
    showToast('Đang mở cửa sổ Chromium... Hãy đăng nhập thủ công!', 'info');
    await apiCall('/api/manual-login', { method: 'POST' });
    showToast('Cửa sổ browser đã mở. Bạn có 120 giây để login.', 'info');
    // Re-check status after some time
    setTimeout(checkStatus, 10000);
    setTimeout(checkStatus, 60000);
    setTimeout(checkStatus, 130000);
  } catch (err) {
    showToast('Lỗi: ' + err.message, 'error');
  }
});

// ============================================================
// Init
// ============================================================
(function init() {
  // Check status periodically
  checkStatus();
  setInterval(checkStatus, 30000);

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey) {
      switch (e.key) {
        case '1': e.preventDefault(); switchSection('search'); break;
        case '2': e.preventDefault(); switchSection('profile'); break;
        case '3': e.preventDefault(); switchSection('timeline'); break;
        case '4': e.preventDefault(); switchSection('trends'); break;
        case '5': e.preventDefault(); switchSection('history'); break;
      }
    }
  });
})();
