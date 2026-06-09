const express = require('express');
const puppeteer = require('puppeteer-core');
const app = express();
app.use(express.json());

let browser;
// Map of pageId -> Puppeteer Page
const pages = new Map();
let defaultPageId = '1';

async function startBrowser() {
  browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-blink-features=AutomationControlled',
      '--disable-infobars',
      '--window-size=1280,800'
    ]
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  
  // Stealth: remove webdriver flag
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    // Chrome runtime
    window.chrome = { runtime: {} };
    // Override languages
    Object.defineProperty(navigator, 'languages', {
      get: () => ['en-US', 'en']
    });
  });
  
  await page.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  );
  
  try {
    await page.goto('https://google.com', { waitUntil: 'domcontentloaded', timeout: 8000 });
  } catch (e) {
    console.warn('Initial navigation to google.com failed/timed out, falling back to about:blank:', e.message);
    try {
      await page.goto('about:blank');
    } catch (err) {}
  }
  pages.set(defaultPageId, page);
  console.log('Browser ready');
}

function getPage(req) {
  const id = req.query.pageId || req.body.pageId || defaultPageId;
  return pages.get(id);
}

// Create a new page/tab
app.post('/page/create', async (req, res) => {
  try {
    const { pageId } = req.body;
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false });
      window.chrome = { runtime: {} };
      Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
    });
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );
    try {
      await page.goto('https://google.com', { waitUntil: 'domcontentloaded', timeout: 8000 });
    } catch (e) {
      console.warn(`Tab creation navigation failed for pageId ${pageId}, falling back to about:blank:`, e.message);
      try {
        await page.goto('about:blank');
      } catch (err) {}
    }
    pages.set(pageId, page);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Close a page/tab
app.post('/page/close', async (req, res) => {
  try {
    const { pageId } = req.body;
    const page = pages.get(pageId);
    if (page) {
      await page.close();
      pages.delete(pageId);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// List all page IDs
app.get('/page/list', (req, res) => {
  res.json({ pages: Array.from(pages.keys()) });
});

app.get('/screenshot', async (req, res) => {
  try {
    const page = getPage(req);
    if (!page) return res.status(404).send('Page not found');
    const buf = await page.screenshot({ type: 'jpeg', quality: 50, optimizeForSpeed: true, timeout: 1200 });
    res.set('Content-Type', 'image/jpeg');
    res.send(buf);
  } catch (e) {
    res.status(500).send('Not ready');
  }
});

app.post('/click', async (req, res) => {
  try {
    const page = getPage(req);
    if (!page) return res.status(404).json({ error: 'Page not found' });
    await page.mouse.click(req.body.x, req.body.y);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/type', async (req, res) => {
  try {
    const page = getPage(req);
    if (!page) return res.status(404).json({ error: 'Page not found' });
    if (req.body.text) await page.keyboard.type(req.body.text);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/scroll', async (req, res) => {
  try {
    const page = getPage(req);
    if (!page) return res.status(404).json({ error: 'Page not found' });
    await page.mouse.wheel({
      deltaX: req.body.deltaX || 0,
      deltaY: req.body.deltaY || 0
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/navigate', async (req, res) => {
  try {
    const page = getPage(req);
    if (!page) return res.status(404).json({ error: 'Page not found' });
    let url = req.body.url;
    if (!url.startsWith('http')) url = 'https://' + url;
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
    } catch (e) { /* timeout ok */ }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/key', async (req, res) => {
  try {
    const page = getPage(req);
    if (!page) return res.status(404).json({ error: 'Page not found' });
    const keyStr = req.body.key || '';
    const parts = keyStr.split('+');
    const keyName = parts[parts.length - 1];
    const mods = parts.slice(0, -1).map(m => m.toLowerCase());

    const keyMap = {
      'backspace': 'Backspace', 'delete': 'Delete', 'return': 'Return',
      'enter': 'Return', 'tab': 'Tab', 'escape': 'Escape', 'esc': 'Escape',
      'up': 'ArrowUp', 'arrowup': 'ArrowUp', 'down': 'ArrowDown', 'arrowdown': 'ArrowDown',
      'left': 'ArrowLeft', 'arrowleft': 'ArrowLeft', 'right': 'ArrowRight', 'arrowright': 'ArrowRight',
      'home': 'Home', 'end': 'End', 'prior': 'PageUp', 'pageup': 'PageUp',
      'next': 'PageDown', 'pagedown': 'PageDown', 'space': 'Space',
      'f1': 'F1', 'f2': 'F2', 'f3': 'F3', 'f4': 'F4',
      'f5': 'F5', 'f6': 'F6', 'f7': 'F7', 'f8': 'F8',
      'f9': 'F9', 'f10': 'F10', 'f11': 'F11', 'f12': 'F12',
    };

    const mappedKey = keyMap[keyName.toLowerCase()] || keyName;

    if (mods.includes('ctrl') || mods.includes('control')) await page.keyboard.down('Control');
    if (mods.includes('alt')) await page.keyboard.down('Alt');
    if (mods.includes('shift')) await page.keyboard.down('Shift');
    if (mods.includes('meta')) await page.keyboard.down('Meta');

    await page.keyboard.press(mappedKey);

    if (mods.includes('ctrl') || mods.includes('control')) await page.keyboard.up('Control');
    if (mods.includes('alt')) await page.keyboard.up('Alt');
    if (mods.includes('shift')) await page.keyboard.up('Shift');
    if (mods.includes('meta')) await page.keyboard.up('Meta');

    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/back', async (req, res) => {
  try {
    const page = getPage(req);
    if (!page) return res.status(404).json({ error: 'Page not found' });
    await page.goBack({ timeout: 5000 });
  } catch (e) { /* ok */ }
  res.json({ ok: true });
});

app.post('/forward', async (req, res) => {
  try {
    const page = getPage(req);
    if (!page) return res.status(404).json({ error: 'Page not found' });
    await page.goForward({ timeout: 5000 });
  } catch (e) { /* ok */ }
  res.json({ ok: true });
});

startBrowser().then(() => {
  app.listen(3001, () => console.log('Controller on :3001'));
});