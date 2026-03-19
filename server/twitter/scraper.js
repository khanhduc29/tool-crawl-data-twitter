import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const STATE_FILE = path.join(DATA_DIR, 'browser-state', 'state.json');

class TwitterScraper {
  constructor() {
    this.browser = null;
    this.context = null;
    this.page = null;
    this.isLoggedIn = false;
    this.initPromise = null;
  }

  async init() {
    if (this.browser) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        // Ensure data directory exists
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

        const hasState = fs.existsSync(STATE_FILE);
        const needsLogin = !hasState && process.env.TWITTER_USERNAME && process.env.TWITTER_PASSWORD;

        // First login: use VISIBLE browser so user can handle 2FA/CAPTCHA
        // Subsequent runs: use headless with saved state
        this.browser = await chromium.launch({
          headless: needsLogin ? false : true,
          args: [
            '--disable-blink-features=AutomationControlled',
            '--no-sandbox',
          ],
        });

        const contextOptions = {
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          viewport: { width: 1280, height: 800 },
          locale: 'en-US',
        };

        // Load saved state if available
        if (hasState) {
          try {
            contextOptions.storageState = STATE_FILE;
            console.log('🍪 Loading saved browser state...');
          } catch (e) {
            console.warn('⚠️ Failed to load state, starting fresh');
          }
        }

        this.context = await this.browser.newContext(contextOptions);
        this.page = await this.context.newPage();

        // If we loaded state, verify it's still valid
        if (hasState) {
          try {
            await this.page.goto('https://x.com/home', { waitUntil: 'domcontentloaded', timeout: 15000 });
            await this.page.waitForTimeout(3000);
            const url = this.page.url();
            if (!url.includes('/login') && !url.includes('/i/flow')) {
              this.isLoggedIn = true;
              console.log('✅ Session restored from saved state');
              return;
            }
            console.log('⚠️ Saved session expired, need to re-login');
          } catch (e) {
            console.log('⚠️ Could not verify session:', e.message);
          }
        }

        // Try login
        const username = process.env.TWITTER_USERNAME;
        const password = process.env.TWITTER_PASSWORD;
        const email = process.env.TWITTER_EMAIL;

        if (username && password) {
          await this.login(username, password, email);
        } else {
          console.log('ℹ️  No credentials provided. Set TWITTER_USERNAME, TWITTER_PASSWORD, TWITTER_EMAIL in .env');
          await this.page.goto('https://x.com', { waitUntil: 'domcontentloaded', timeout: 15000 });
          await this.page.waitForTimeout(2000);
        }

        console.log('✅ Twitter Scraper initialized (Playwright)');
      } catch (err) {
        console.error('❌ Failed to initialize scraper:', err.message);
        throw err;
      }
    })();

    return this.initPromise;
  }

  async login(username, password, email) {
    try {
      console.log('🔐 Logging in to Twitter via browser...');
      if (!this.browser.contexts()[0]?.browser()?.isConnected()) return;

      await this.page.goto('https://x.com/i/flow/login', { waitUntil: 'domcontentloaded', timeout: 20000 });
      await this.page.waitForTimeout(3000);

      // Step 1: Enter username
      console.log('   Step 1: Entering username...');
      const usernameInput = await this.page.waitForSelector('input[autocomplete="username"], input[name="text"]', { timeout: 15000 });
      await usernameInput.fill(username);
      await this.page.waitForTimeout(800);

      // Click Next button
      await this.page.keyboard.press('Enter');
      await this.page.waitForTimeout(3000);

      // Step 1.5: Check if email/phone verification is needed
      // Twitter sometimes asks "Enter your phone number or email" before password
      try {
        const verifyInput = await this.page.$('input[data-testid="ocfEnterTextTextInput"]');
        if (verifyInput) {
          if (email) {
            console.log('   📧 Email/phone verification required, entering...');
            await verifyInput.fill(email);
            await this.page.waitForTimeout(500);
            // Click Next
            const nextBtn = await this.page.$('button[data-testid="ocfEnterTextNextButton"]');
            if (nextBtn) {
              await nextBtn.click();
            } else {
              await this.page.keyboard.press('Enter');
            }
            await this.page.waitForTimeout(3000);
          } else {
            console.warn('   ⚠️ Email/phone verification required but TWITTER_EMAIL not set!');
          }
        }
      } catch (e) {
        // No verification needed, continue
      }

      // Step 2: Enter password
      console.log('   Step 2: Entering password...');
      try {
        const passwordInput = await this.page.waitForSelector('input[name="password"], input[type="password"]', { timeout: 15000 });
        await passwordInput.fill(password);
        await this.page.waitForTimeout(500);

        // Click Log In
        const loginBtn = await this.page.$('button[data-testid="LoginForm_Login_Button"]');
        if (loginBtn) {
          await loginBtn.click();
        } else {
          await this.page.keyboard.press('Enter');
        }

        console.log('   Step 3: Waiting for login result...');
        await this.page.waitForTimeout(5000);
      } catch (e) {
        console.log('   ⚠️ Password input not found. Current page may need manual interaction.');
        console.log('   📸 Current URL:', this.page.url());
        // If browser is visible (first login), wait longer for user to handle manually
        console.log('   ⏳ Waiting 30s for manual login (if browser is visible)...');
        await this.page.waitForTimeout(30000);
      }

      // Check login success
      const afterUrl = this.page.url();
      console.log('   Final URL:', afterUrl);

      if (afterUrl.includes('/home') || (!afterUrl.includes('/login') && !afterUrl.includes('/i/flow'))) {
        this.isLoggedIn = true;
        console.log('✅ Logged in to Twitter as:', username);
        await this.saveState();

        // If this was first login (visible browser), restart with headless
        if (!this.browser.contexts()[0]?.browser()?.isConnected()) return;

      } else {
        console.warn('⚠️ Login may have failed. Current URL:', afterUrl);
        console.warn('   If browser is visible, please complete login manually.');
        console.warn('   Then press Ctrl+C and restart the server.');
      }
    } catch (err) {
      console.error('⚠️ Login error:', err.message);
    }
  }

  async saveState() {
    try {
      const dir = path.dirname(STATE_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      await this.context.storageState({ path: STATE_FILE });
      console.log('💾 Browser state saved to', STATE_FILE);
    } catch (err) {
      console.warn('⚠️ Failed to save state:', err.message);
    }
  }

  /**
   * Manual login: open visible browser for user to login manually
   */
  async manualLogin() {
    console.log('🖥️  Opening visible browser for manual login...');

    // Close existing browser if any
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.context = null;
      this.page = null;
      this.isLoggedIn = false;
      this.initPromise = null;
    }

    // Launch VISIBLE browser
    const browser = await chromium.launch({
      headless: false,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-sandbox',
      ],
    });

    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 800 },
      locale: 'en-US',
    });

    const page = await context.newPage();
    await page.goto('https://x.com/i/flow/login', { waitUntil: 'domcontentloaded', timeout: 20000 });

    console.log('⏳ Waiting for you to login manually in the browser...');
    console.log('   You have 120 seconds. Complete the login normally.');

    // Wait for login to complete (URL changes to /home)
    let loggedIn = false;
    for (let i = 0; i < 60; i++) {
      await page.waitForTimeout(2000);
      const url = page.url();
      if (url.includes('/home') || (url.includes('x.com') && !url.includes('/login') && !url.includes('/i/flow'))) {
        loggedIn = true;
        break;
      }
    }

    if (loggedIn) {
      // Save cookies/state
      const dir = path.dirname(STATE_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      await context.storageState({ path: STATE_FILE });
      console.log('✅ Manual login successful! Session saved.');
      console.log('💾 State saved to', STATE_FILE);
    } else {
      console.warn('⚠️ Login timed out (120s). Please try again.');
    }

    await browser.close();

    // Reinitialize with saved state
    if (loggedIn) {
      this.initPromise = null;
      await this.init();
    }

    return loggedIn;
  }

  async ensureInit() {
    if (!this.browser) {
      this.initPromise = null;
      await this.init();
    }
  }

  /**
   * Navigate to a page and wait for it to load
   */
  async navigateAndWait(url, waitMs = 3000) {
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await this.page.waitForTimeout(waitMs);
  }

  /**
   * Search tweets by query
   */
  async searchTweets(query, maxTweets = 20, searchMode = 'Latest') {
    await this.ensureInit();

    const modeTab = {
      'Top': 'Top',
      'Latest': 'Latest',
      'Photos': 'Media',
      'Videos': 'Media',
    }[searchMode] || 'Latest';

    const searchUrl = `https://x.com/search?q=${encodeURIComponent(query)}&src=typed_query&f=${modeTab.toLowerCase() === 'latest' ? 'live' : modeTab.toLowerCase() === 'media' ? 'media' : 'top'}`;

    await this.navigateAndWait(searchUrl, 4000);

    // Scroll to load more tweets
    const tweets = [];
    let scrollAttempts = 0;
    const maxScrolls = Math.ceil(maxTweets / 5);

    while (tweets.length < maxTweets && scrollAttempts < maxScrolls) {
      // Extract tweets from page
      const newTweets = await this.page.evaluate(() => {
        const articles = document.querySelectorAll('article[data-testid="tweet"]');
        const results = [];

        articles.forEach(article => {
          try {
            // Username & name
            const userLink = article.querySelector('a[href^="/"][role="link"] span');
            const usernameLink = article.querySelector('a[href^="/"][tabindex="-1"]');
            const nameEl = article.querySelector('[data-testid="User-Name"]');

            let username = '';
            let name = '';

            if (usernameLink) {
              const href = usernameLink.getAttribute('href');
              username = href ? href.replace('/', '').split('/')[0] : '';
            }

            if (nameEl) {
              const spans = nameEl.querySelectorAll('span');
              if (spans.length > 0) name = spans[0].textContent || '';
              // Find @username in name element
              const handleSpan = Array.from(spans).find(s => s.textContent?.startsWith('@'));
              if (handleSpan && !username) username = handleSpan.textContent.replace('@', '');
            }

            // Tweet text
            const textEl = article.querySelector('[data-testid="tweetText"]');
            const text = textEl ? textEl.textContent : '';

            // Time
            const timeEl = article.querySelector('time');
            const timeParsed = timeEl ? timeEl.getAttribute('datetime') : null;

            // Stats
            const replyBtn = article.querySelector('[data-testid="reply"]');
            const retweetBtn = article.querySelector('[data-testid="retweet"]');
            const likeBtn = article.querySelector('[data-testid="like"], [data-testid="unlike"]');
            const viewsEl = article.querySelector('a[href*="/analytics"]');

            const parseCount = (el) => {
              if (!el) return 0;
              const text = el.getAttribute('aria-label') || el.textContent || '';
              const match = text.match(/([\d,.]+[KMB]?)/);
              if (!match) return 0;
              let num = match[1].replace(/,/g, '');
              if (num.endsWith('K')) return parseFloat(num) * 1000;
              if (num.endsWith('M')) return parseFloat(num) * 1000000;
              if (num.endsWith('B')) return parseFloat(num) * 1000000000;
              return parseInt(num) || 0;
            };

            // Photos
            const photos = [];
            const imgs = article.querySelectorAll('[data-testid="tweetPhoto"] img');
            imgs.forEach(img => {
              const src = img.getAttribute('src');
              if (src && !src.includes('emoji')) photos.push({ url: src, id: '', alt_text: img.getAttribute('alt') });
            });

            // Permanent URL
            const timeLink = timeEl?.closest('a');
            const permanentUrl = timeLink ? 'https://x.com' + timeLink.getAttribute('href') : '';

            // Tweet ID from URL
            const idMatch = permanentUrl.match(/status\/(\d+)/);
            const id = idMatch ? idMatch[1] : '';

            results.push({
              id,
              text,
              username,
              name,
              timeParsed,
              likes: parseCount(likeBtn),
              retweets: parseCount(retweetBtn),
              replies: parseCount(replyBtn),
              views: 0,
              photos,
              videos: [],
              hashtags: (text.match(/#\w+/g) || []),
              mentions: (text.match(/@\w+/g) || []),
              urls: [],
              permanentUrl,
              isRetweet: !!article.querySelector('[data-testid="socialContext"]'),
              isReply: false,
              isQuoted: !!article.querySelector('[data-testid="quotedTweet"]'),
              sensitiveContent: false,
            });
          } catch (e) {
            // Skip malformed tweets
          }
        });

        return results;
      });

      // Add unique tweets
      for (const tweet of newTweets) {
        if (tweet.id && !tweets.find(t => t.id === tweet.id)) {
          tweets.push(tweet);
        } else if (!tweet.id && tweet.text && !tweets.find(t => t.text === tweet.text)) {
          tweets.push(tweet);
        }
      }

      if (tweets.length >= maxTweets) break;

      // Scroll down
      await this.page.evaluate(() => window.scrollBy(0, 800));
      await this.page.waitForTimeout(1500);
      scrollAttempts++;
    }

    return tweets.slice(0, maxTweets);
  }

  /**
   * Get user profile info
   */
  async getUserProfile(username) {
    await this.ensureInit();

    await this.navigateAndWait(`https://x.com/${username}`, 4000);

    const profile = await this.page.evaluate((uname) => {
      try {
        // Name
        const headerEl = document.querySelector('[data-testid="UserName"]');
        let name = '';
        let displayUsername = uname;

        if (headerEl) {
          const spans = headerEl.querySelectorAll('span');
          if (spans.length > 0) name = spans[0].textContent || '';
          const handleSpan = Array.from(spans).find(s => s.textContent?.startsWith('@'));
          if (handleSpan) displayUsername = handleSpan.textContent.replace('@', '');
        }

        // Bio
        const bioEl = document.querySelector('[data-testid="UserDescription"]');
        const biography = bioEl ? bioEl.textContent : '';

        // Avatar
        const avatarEl = document.querySelector(`a[href="/${uname}/photo"] img, [data-testid="UserAvatar-Container-${uname}"] img`);
        const avatar = avatarEl ? avatarEl.getAttribute('src') : '';

        // Banner
        const bannerEl = document.querySelector('a[href$="/header_photo"] img');
        const banner = bannerEl ? bannerEl.getAttribute('src') : '';

        // Location, website, joined
        let location = '', website = '', joined = '';
        const metaItems = document.querySelectorAll('[data-testid="UserProfileHeader_Items"] span');
        metaItems.forEach(span => {
          const text = span.textContent || '';
          if (text.includes('Joined')) joined = text.replace('Joined ', '');
        });

        const locationEl = document.querySelector('[data-testid="UserLocation"]');
        if (locationEl) location = locationEl.textContent || '';

        const urlEl = document.querySelector('[data-testid="UserUrl"] a');
        if (urlEl) website = urlEl.getAttribute('href') || urlEl.textContent || '';

        // Parse a count string like "181.6K", "1.2M", "8", "12,345"
        const parseCountStr = (str) => {
          if (!str) return 0;
          const cleaned = str.trim().replace(/,/g, '');
          if (cleaned.endsWith('K')) return Math.round(parseFloat(cleaned) * 1000);
          if (cleaned.endsWith('M')) return Math.round(parseFloat(cleaned) * 1000000);
          if (cleaned.endsWith('B')) return Math.round(parseFloat(cleaned) * 1000000000);
          return parseInt(cleaned) || 0;
        };

        // Find followers/following by looking for links with matching text
        let followersCount = 0, followingCount = 0;

        // Get all links in the profile header area
        const allLinks = document.querySelectorAll('a[role="link"]');
        for (const a of allLinks) {
          const href = a.getAttribute('href') || '';
          const fullText = a.textContent || '';

          // Check if this link is a Followers link
          if (href.includes('/followers') || href.includes('/verified_followers')) {
            // Extract the number — it's in the first span>span
            const spans = a.querySelectorAll('span');
            for (const span of spans) {
              const t = span.textContent.trim();
              // Match number patterns like "181.6K", "8", "1,234"
              if (t && /^[\d,.]+[KMBkmb]?$/.test(t)) {
                followersCount = parseCountStr(t);
                break;
              }
            }
          }

          // Check if this link is a Following link (but NOT followers/verified_followers)
          if (href.endsWith('/following')) {
            const spans = a.querySelectorAll('span');
            for (const span of spans) {
              const t = span.textContent.trim();
              if (t && /^[\d,.]+[KMBkmb]?$/.test(t)) {
                followingCount = parseCountStr(t);
                break;
              }
            }
          }
        }

        // Verified
        const isVerified = !!document.querySelector('[data-testid="icon-verified"]');
        const isBlueVerified = !!document.querySelector('svg[data-testid="icon-verified"]');

        return {
          username: displayUsername || uname,
          name,
          biography,
          avatar,
          banner,
          location,
          website,
          joined,
          followersCount,
          followingCount,
          tweetsCount: 0,
          likesCount: 0,
          isVerified,
          isBlueVerified,
          isPrivate: false,
          userId: '',
          url: `https://x.com/${uname}`,
        };
      } catch (e) {
        return null;
      }
    }, username);

    if (!profile) throw new Error('Could not parse profile for @' + username);
    return profile;
  }

  /**
   * Get user's recent tweets
   */
  async getUserTweets(username, maxTweets = 20) {
    await this.ensureInit();

    await this.navigateAndWait(`https://x.com/${username}`, 4000);

    // Reuse search tweet extraction logic
    const tweets = [];
    let scrollAttempts = 0;
    const maxScrolls = Math.ceil(maxTweets / 5);

    while (tweets.length < maxTweets && scrollAttempts < maxScrolls) {
      const newTweets = await this.page.evaluate((uname) => {
        const articles = document.querySelectorAll('article[data-testid="tweet"]');
        const results = [];

        articles.forEach(article => {
          try {
            const textEl = article.querySelector('[data-testid="tweetText"]');
            const text = textEl ? textEl.textContent : '';

            const timeEl = article.querySelector('time');
            const timeParsed = timeEl ? timeEl.getAttribute('datetime') : null;

            const timeLink = timeEl?.closest('a');
            const permanentUrl = timeLink ? 'https://x.com' + timeLink.getAttribute('href') : '';
            const idMatch = permanentUrl.match(/status\/(\d+)/);
            const id = idMatch ? idMatch[1] : '';

            // Stats
            const parseCount = (el) => {
              if (!el) return 0;
              const t = el.getAttribute('aria-label') || el.textContent || '';
              const m = t.match(/([\d,.]+[KMB]?)/);
              if (!m) return 0;
              let n = m[1].replace(/,/g, '');
              if (n.endsWith('K')) return parseFloat(n) * 1000;
              if (n.endsWith('M')) return parseFloat(n) * 1000000;
              return parseInt(n) || 0;
            };

            const likeBtn = article.querySelector('[data-testid="like"], [data-testid="unlike"]');
            const retweetBtn = article.querySelector('[data-testid="retweet"]');
            const replyBtn = article.querySelector('[data-testid="reply"]');

            const photos = [];
            const imgs = article.querySelectorAll('[data-testid="tweetPhoto"] img');
            imgs.forEach(img => {
              const src = img.getAttribute('src');
              if (src && !src.includes('emoji')) photos.push({ url: src, id: '', alt_text: '' });
            });

            // Get name from UserName element
            const nameEl = article.querySelector('[data-testid="User-Name"]');
            let name = '';
            if (nameEl) {
              const spans = nameEl.querySelectorAll('span');
              if (spans.length > 0) name = spans[0].textContent || '';
            }

            results.push({
              id, text, username: uname, name, timeParsed,
              likes: parseCount(likeBtn),
              retweets: parseCount(retweetBtn),
              replies: parseCount(replyBtn),
              views: 0, photos, videos: [],
              hashtags: (text.match(/#\w+/g) || []),
              mentions: (text.match(/@\w+/g) || []),
              urls: [], permanentUrl,
              isRetweet: !!article.querySelector('[data-testid="socialContext"]'),
              isReply: false,
              isQuoted: !!article.querySelector('[data-testid="quotedTweet"]'),
              sensitiveContent: false,
            });
          } catch (e) {}
        });
        return results;
      }, username);

      for (const tweet of newTweets) {
        if (tweet.id && !tweets.find(t => t.id === tweet.id)) {
          tweets.push(tweet);
        } else if (!tweet.id && tweet.text && !tweets.find(t => t.text === tweet.text)) {
          tweets.push(tweet);
        }
      }

      if (tweets.length >= maxTweets) break;
      await this.page.evaluate(() => window.scrollBy(0, 800));
      await this.page.waitForTimeout(1500);
      scrollAttempts++;
    }

    return tweets.slice(0, maxTweets);
  }

  /**
   * Get trending topics — uses NETWORK INTERCEPTION
   * Intercepts Twitter's internal API responses instead of parsing DOM
   * This is the approach used by major scraping platforms (Apify, snscrape, etc.)
   */
  async getTrends() {
    await this.ensureInit();

    console.log('📈 Getting trends via network interception...');

    const trendUrls = [
      'https://x.com/explore/tabs/trending',
      'https://x.com/explore',
      'https://x.com/home',
    ];

    for (const targetUrl of trendUrls) {
      try {
        const capturedTrends = [];

        // Set up network interception BEFORE navigating
        const responseHandler = async (response) => {
          try {
            const url = response.url();
            const status = response.status();
            // Capture ALL x.com API calls (broad match)
            if ((url.includes('x.com/i/api') || url.includes('api.x.com') || url.includes('twitter.com/i/api')) && status === 200) {
              const contentType = response.headers()['content-type'] || '';
              if (contentType.includes('json')) {
                // Log the URL for debugging
                const shortUrl = url.split('?')[0].replace('https://x.com/i/api/graphql/', 'GQL:').replace('https://x.com/i/api/', 'API:');
                console.log(`   📡 API: ${shortUrl}`);

                const json = await response.json().catch(() => null);
                if (json) {
                  // DEBUG: dump key API responses to see structure
                  if (shortUrl.includes('ExplorePage') || shortUrl.includes('GenericTimelineById') || shortUrl.includes('ExploreSidebar')) {
                    const dumpPath = path.join(DATA_DIR, `debug_${shortUrl.replace(/[^a-zA-Z]/g, '_')}.json`);
                    fs.writeFileSync(dumpPath, JSON.stringify(json, null, 2).slice(0, 50000));
                    console.log(`   💾 Dumped to ${dumpPath}`);
                  }
                  this._extractTrendsFromApiResponse(json, capturedTrends);
                }
              }
            }
          } catch (e) {
            // Silently skip failed responses
          }
        };

        this.page.on('response', responseHandler);

        try {
          console.log(`   Navigating to ${targetUrl}...`);
          await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
          // Wait for API calls to complete
          await this.page.waitForTimeout(6000);

          // Check redirect
          const currentUrl = this.page.url();
          if (currentUrl.includes('/login') || currentUrl.includes('/i/flow')) {
            console.log('   ❌ Redirected to login');
            continue;
          }

          console.log(`   ✅ Intercepted ${capturedTrends.length} trends`);

          if (capturedTrends.length > 0) {
            // Deduplicate and rank
            const seen = new Set();
            const uniqueTrends = [];
            for (const t of capturedTrends) {
              if (!seen.has(t.name)) {
                seen.add(t.name);
                uniqueTrends.push({
                  rank: t.rank || uniqueTrends.length + 1,
                  name: t.name,
                  category: t.category || '',
                  tweetVolume: t.tweetVolume || null,
                  url: t.url || `https://x.com/search?q=${encodeURIComponent(t.name)}`,
                });
              }
            }
            // Sort by rank
            uniqueTrends.sort((a, b) => (a.rank || 999) - (b.rank || 999));
            // Re-number
            uniqueTrends.forEach((t, i) => t.rank = i + 1);
            return uniqueTrends;
          }
        } finally {
          this.page.removeListener('response', responseHandler);
        }
      } catch (e) {
        console.warn(`   ⚠️ Failed on ${targetUrl}:`, e.message);
      }
    }

    throw new Error(
      this.isLoggedIn
        ? 'Không thể lấy trending topics. Thử refresh lại.'
        : 'Trending topics cần đăng nhập. Click "Đăng nhập thủ công" ở sidebar.'
    );
  }

  /**
   * Extract trends from Twitter's internal API JSON response
   * Actual format: itemContent.__typename === "TimelineTrend", name, rank, trend_metadata
   */
  _extractTrendsFromApiResponse(json, results) {
    try {
      // Deep-scan for TimelineTrend objects
      this._deepScanForTrends(json, results);
    } catch (e) {
      // Silently handle parse errors
    }
  }

  _deepScanForTrends(obj, results, depth = 0) {
    if (depth > 20 || !obj || typeof obj !== 'object') return;

    // Check if this is a TimelineTrend item
    if (obj.__typename === 'TimelineTrend' && obj.name) {
      const name = obj.name;
      if (name.length > 1 && name.length < 150 && !results.find(r => r.name === name)) {
        // Extract search query from trend_url
        let searchUrl = null;
        if (obj.trend_url?.url) {
          const match = obj.trend_url.url.match(/query=([^&]+)/);
          if (match) {
            searchUrl = `https://x.com/search?q=${match[1]}&src=trend_click`;
          }
        }

        // Extract category from domain_context
        const category = obj.trend_metadata?.domain_context || '';

        // Extract post count from social_context text (e.g. "Trending now · Other · 9.1K posts")
        let tweetVolume = null;
        if (obj.social_context?.text) {
          const volMatch = obj.social_context.text.match(/([\d.]+[KMB]?)\s*posts?/i);
          if (volMatch) {
            tweetVolume = volMatch[1];
          }
        }

        results.push({
          name,
          rank: obj.rank ? parseInt(obj.rank) : null,
          category,
          tweetVolume,
          url: searchUrl || `https://x.com/search?q=${encodeURIComponent(name)}`,
        });
      }
      return;
    }

    // Recurse into arrays and objects
    if (Array.isArray(obj)) {
      for (const item of obj) {
        this._deepScanForTrends(item, results, depth + 1);
      }
    } else {
      for (const key of Object.keys(obj)) {
        this._deepScanForTrends(obj[key], results, depth + 1);
      }
    }
  }

  /**
   * Get a single tweet by ID
   */
  async getTweet(tweetId) {
    await this.ensureInit();

    // We need to find a user for the URL, use "i" as placeholder
    await this.navigateAndWait(`https://x.com/i/status/${tweetId}`, 4000);

    const tweet = await this.page.evaluate((id) => {
      const article = document.querySelector('article[data-testid="tweet"]');
      if (!article) return null;

      try {
        const textEl = article.querySelector('[data-testid="tweetText"]');
        const text = textEl ? textEl.textContent : '';

        const timeEl = article.querySelector('time');
        const timeParsed = timeEl ? timeEl.getAttribute('datetime') : null;

        const nameEl = article.querySelector('[data-testid="User-Name"]');
        let name = '', username = '';
        if (nameEl) {
          const spans = nameEl.querySelectorAll('span');
          if (spans.length > 0) name = spans[0].textContent || '';
          const handleSpan = Array.from(spans).find(s => s.textContent?.startsWith('@'));
          if (handleSpan) username = handleSpan.textContent.replace('@', '');
        }

        const parseCount = (el) => {
          if (!el) return 0;
          const t = el.getAttribute('aria-label') || el.textContent || '';
          const m = t.match(/([\d,.]+[KMB]?)/);
          if (!m) return 0;
          let n = m[1].replace(/,/g, '');
          if (n.endsWith('K')) return parseFloat(n) * 1000;
          if (n.endsWith('M')) return parseFloat(n) * 1000000;
          return parseInt(n) || 0;
        };

        const likeBtn = article.querySelector('[data-testid="like"], [data-testid="unlike"]');
        const retweetBtn = article.querySelector('[data-testid="retweet"]');
        const replyBtn = article.querySelector('[data-testid="reply"]');

        const photos = [];
        const imgs = article.querySelectorAll('[data-testid="tweetPhoto"] img');
        imgs.forEach(img => {
          const src = img.getAttribute('src');
          if (src) photos.push({ url: src, id: '', alt_text: '' });
        });

        return {
          id, text, username, name, timeParsed,
          likes: parseCount(likeBtn),
          retweets: parseCount(retweetBtn),
          replies: parseCount(replyBtn),
          views: 0, photos, videos: [],
          hashtags: (text.match(/#\w+/g) || []),
          mentions: (text.match(/@\w+/g) || []),
          urls: [],
          permanentUrl: `https://x.com/${username}/status/${id}`,
          isRetweet: false, isReply: false, isQuoted: false,
          sensitiveContent: false,
        };
      } catch (e) {
        return null;
      }
    }, tweetId);

    if (!tweet) throw new Error('Could not parse tweet #' + tweetId);
    return tweet;
  }

  /**
   * Cleanup
   */
  async close() {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.context = null;
      this.page = null;
    }
  }
}

// Singleton export
const twitterScraper = new TwitterScraper();

// Graceful shutdown
process.on('SIGINT', async () => {
  await twitterScraper.close();
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await twitterScraper.close();
  process.exit(0);
});

export default twitterScraper;
