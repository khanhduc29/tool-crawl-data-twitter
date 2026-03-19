import { Router } from 'express';
import twitterScraper from '../twitter/scraper.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = Router();

// In-memory task storage
const tasks = [];

function createTask(type, query) {
  const task = {
    id: `task_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    type,
    query,
    status: 'running',
    createdAt: new Date().toISOString(),
    completedAt: null,
    resultCount: 0,
    result: null,
    error: null,
  };
  tasks.unshift(task);
  // Keep only last 100 tasks
  if (tasks.length > 100) tasks.pop();
  return task;
}

/**
 * POST /api/search — Search tweets
 */
router.post('/search', async (req, res) => {
  const { query, maxTweets = 20, searchMode = 'Latest' } = req.body;

  if (!query) {
    return res.status(400).json({ error: 'Query is required' });
  }

  const task = createTask('search', query);

  try {
    const tweets = await twitterScraper.searchTweets(query, parseInt(maxTweets), searchMode);
    task.status = 'success';
    task.completedAt = new Date().toISOString();
    task.resultCount = tweets.length;
    task.result = tweets;

    res.json({
      success: true,
      taskId: task.id,
      count: tweets.length,
      data: tweets,
    });
  } catch (err) {
    task.status = 'error';
    task.completedAt = new Date().toISOString();
    task.error = err.message;

    res.status(500).json({
      success: false,
      taskId: task.id,
      error: err.message,
    });
  }
});

/**
 * GET /api/user/:username — Get user profile
 */
router.get('/user/:username', async (req, res) => {
  const { username } = req.params;
  const task = createTask('profile', username);

  try {
    const profile = await twitterScraper.getUserProfile(username);
    task.status = 'success';
    task.completedAt = new Date().toISOString();
    task.resultCount = 1;
    task.result = profile;

    res.json({
      success: true,
      taskId: task.id,
      data: profile,
    });
  } catch (err) {
    task.status = 'error';
    task.completedAt = new Date().toISOString();
    task.error = err.message;

    res.status(500).json({
      success: false,
      taskId: task.id,
      error: err.message,
    });
  }
});

/**
 * POST /api/user/:username/tweets — Get user tweets
 */
router.post('/user/:username/tweets', async (req, res) => {
  const { username } = req.params;
  const { maxTweets = 20 } = req.body;
  const task = createTask('user_tweets', username);

  try {
    const tweets = await twitterScraper.getUserTweets(username, parseInt(maxTweets));
    task.status = 'success';
    task.completedAt = new Date().toISOString();
    task.resultCount = tweets.length;
    task.result = tweets;

    res.json({
      success: true,
      taskId: task.id,
      count: tweets.length,
      data: tweets,
    });
  } catch (err) {
    task.status = 'error';
    task.completedAt = new Date().toISOString();
    task.error = err.message;

    res.status(500).json({
      success: false,
      taskId: task.id,
      error: err.message,
    });
  }
});

/**
 * GET /api/trends — Get trending topics
 */
router.get('/trends', async (req, res) => {
  const task = createTask('trends', 'global');

  try {
    const trends = await twitterScraper.getTrends();
    task.status = 'success';
    task.completedAt = new Date().toISOString();
    task.resultCount = trends.length;
    task.result = trends;

    res.json({
      success: true,
      taskId: task.id,
      count: trends.length,
      data: trends,
    });
  } catch (err) {
    task.status = 'error';
    task.completedAt = new Date().toISOString();
    task.error = err.message;

    res.status(500).json({
      success: false,
      taskId: task.id,
      error: err.message,
    });
  }
});

/**
 * GET /api/tweet/:id — Get single tweet
 */
router.get('/tweet/:id', async (req, res) => {
  const { id } = req.params;
  const task = createTask('tweet', id);

  try {
    const tweet = await twitterScraper.getTweet(id);
    task.status = 'success';
    task.completedAt = new Date().toISOString();
    task.resultCount = 1;
    task.result = tweet;

    res.json({
      success: true,
      taskId: task.id,
      data: tweet,
    });
  } catch (err) {
    task.status = 'error';
    task.completedAt = new Date().toISOString();
    task.error = err.message;

    res.status(500).json({
      success: false,
      taskId: task.id,
      error: err.message,
    });
  }
});

/**
 * GET /api/tasks — Get task history
 */
router.get('/tasks', (req, res) => {
  const taskList = tasks.map(t => ({
    id: t.id,
    type: t.type,
    query: t.query,
    status: t.status,
    createdAt: t.createdAt,
    completedAt: t.completedAt,
    resultCount: t.resultCount,
    error: t.error,
  }));

  res.json({ success: true, data: taskList });
});

/**
 * GET /api/tasks/:id — Get task detail with result
 */
router.get('/tasks/:id', (req, res) => {
  const task = tasks.find(t => t.id === req.params.id);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }
  res.json({ success: true, data: task });
});

/**
 * GET /api/export/:taskId — Export task data as JSON or CSV
 */
router.get('/export/:taskId', (req, res) => {
  const { taskId } = req.params;
  const format = req.query.format || 'json';

  const task = tasks.find(t => t.id === taskId);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }

  if (!task.result) {
    return res.status(400).json({ error: 'Task has no results to export' });
  }

  const data = Array.isArray(task.result) ? task.result : [task.result];

  if (format === 'csv') {
    try {
      // Flatten for CSV
      const flatData = data.map(item => {
        const flat = {};
        for (const [key, value] of Object.entries(item)) {
          if (Array.isArray(value)) {
            flat[key] = value.join('; ');
          } else if (typeof value === 'object' && value !== null) {
            flat[key] = JSON.stringify(value);
          } else {
            flat[key] = value;
          }
        }
        return flat;
      });

      // Manual CSV generation
      const headers = Object.keys(flatData[0] || {});
      const csvRows = [headers.join(',')];
      for (const row of flatData) {
        csvRows.push(headers.map(h => {
          const val = String(row[h] ?? '').replace(/"/g, '""');
          return `"${val}"`;
        }).join(','));
      }
      const csv = csvRows.join('\n');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${task.type}_${task.query}_${Date.now()}.csv"`);
      // Add BOM for Excel UTF-8 support
      res.send('\ufeff' + csv);
    } catch (err) {
      res.status(500).json({ error: 'Failed to generate CSV: ' + err.message });
    }
  } else {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${task.type}_${task.query}_${Date.now()}.json"`);
    res.send(JSON.stringify(data, null, 2));
  }
});

/**
 * GET /api/status — Health check
 */
router.get('/status', (req, res) => {
  res.json({
    success: true,
    scraper: twitterScraper.browser ? 'initialized' : 'not initialized',
    isLoggedIn: twitterScraper.isLoggedIn,
    taskCount: tasks.length,
  });
});

/**
 * POST /api/manual-login — Open browser for manual login
 */
router.post('/manual-login', async (req, res) => {
  try {
    res.json({ success: true, message: 'Đang mở browser... Hãy login thủ công trong cửa sổ Chromium.' });
    // Run async - don't block the response
    twitterScraper.manualLogin().then(ok => {
      if (ok) console.log('✅ Manual login completed, scraper re-initialized');
      else console.warn('⚠️ Manual login was not completed');
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
