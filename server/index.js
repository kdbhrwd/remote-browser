const express = require('express');
const { WebSocketServer } = require('ws');
const Docker = require('dockerode');
const cors = require('cors');
const http = require('http');
const url = require('url');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
const docker = new Docker();

app.use(cors());
app.use(express.json());

let container = null;

// Helper to cleanup any leftover or zombie containers on port 3001
async function cleanupExistingContainers() {
  try {
    const containers = await docker.listContainers({ all: true });
    for (const info of containers) {
      const hasPort3001 = info.Ports && info.Ports.some(p => p.PublicPort === 3001);
      const isController = info.Image === 'remote-browser-controller' || info.Image.includes('remote-browser-controller');
      if (hasPort3001 || isController) {
        console.log(`Cleaning up existing container: ${info.Id} (${info.Names.join(', ')})`);
        const c = docker.getContainer(info.Id);
        if (info.State === 'running') {
          try {
            await c.stop();
          } catch (e) { /* already stopped */ }
        }
        try {
          await c.remove();
        } catch (e) { /* already removed */ }
      }
    }
  } catch (err) {
    console.error('Error cleaning up existing containers:', err.message);
  }
}

//Start a container
app.post('/api/start', async (req, res) => {
  try {
    console.log('Starting container request. Cleaning up old containers...');
    await cleanupExistingContainers();
    
    container = await docker.createContainer({
      Image: 'remote-browser-controller',
      ExposedPorts: { '3001/tcp': {} },
      HostConfig: {
        PortBindings: { '3001/tcp': [{ HostPort: '3001' }] }
      }
    });
    await container.start();
    // Give Puppeteer a moment to init
    await new Promise(r => setTimeout(r, 2000));
    res.json({ ok: true });
  } catch (e) {
    console.error('Failed to start container:', e.message);
    res.status(500).json({ error: e.message });
  }
});

//Stop the container
app.post('/api/stop', async (req, res) => {
  if (container) {
    try {
      await container.stop();
      await container.remove();
    } catch (e) { /* already stopped */ }
    container = null;
  }
  // Safe fallback to clean up any other orphan containers on port 3001
  await cleanupExistingContainers();
  res.json({ ok: true });
});

//Forward input events to container (with pageId support)
app.post('/api/input', async (req, res) => {
  try {
    const { type, pageId, ...payload } = req.body;
    const qs = pageId ? `?pageId=${encodeURIComponent(pageId)}` : '';
    await fetch(`http://127.0.0.1:3001/${type}${qs}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, pageId })
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Proxy page management endpoints
app.post('/api/page/create', async (req, res) => {
  try {
    const resp = await fetch('http://127.0.0.1:3001/page/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body)
    });
    const data = await resp.json();
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/page/close', async (req, res) => {
  try {
    const resp = await fetch('http://127.0.0.1:3001/page/close', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body)
    });
    const data = await resp.json();
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Helper for fetching with a timeout
async function fetchWithTimeout(url, options = {}, timeout = 1500) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    clearTimeout(id);
    return response;
  } catch (error) {
    clearTimeout(id);
    throw error;
  }
}

//WebSocket: push frames (with pageId from query string)
wss.on('connection', (ws, req) => {
  const parsed = url.parse(req.url, true);
  let activePageId = parsed.query.pageId || '1';
  let running = true;
  console.log(`Client connected, pageId=${activePageId}`);

  // Listen for pageId switch messages from client
  ws.on('message', (msg) => {
    try {
      const data = JSON.parse(msg.toString());
      if (data.type === 'switchTab' && data.pageId) {
        activePageId = data.pageId;
        console.log(`Switched to pageId=${activePageId}`);
      }
    } catch (e) { /* binary frame, ignore */ }
  });

  // Non-overlapping frame loop — waits for each screenshot before requesting next
  // This prevents frame stacking when screenshots are slow
  async function streamLoop() {
    while (running && ws.readyState === 1) {
      if (!container) {
        await new Promise(r => setTimeout(r, 200));
        continue;
      }
      try {
        // Skip if WebSocket send buffer is backing up (> 64KB queued)
        if (ws.bufferedAmount > 65536) {
          await new Promise(r => setTimeout(r, 16));
          continue;
        }
        const resp = await fetchWithTimeout(`http://127.0.0.1:3001/screenshot?pageId=${encodeURIComponent(activePageId)}`, {}, 1500);
        if (resp.ok) {
          const buf = await resp.arrayBuffer();
          if (ws.readyState === 1) ws.send(Buffer.from(buf));
        } else {
          console.warn(`Screenshot request returned status ${resp.status}`);
          await new Promise(r => setTimeout(r, 200));
        }
      } catch (e) {
        console.error('Screenshot stream error:', e.message);
        await new Promise(r => setTimeout(r, 500));
      }
      // ~30 FPS target gap between frames
      await new Promise(r => setTimeout(r, 33));
    }
  }
  streamLoop();

  ws.on('close', () => {
    running = false;
    console.log('Client disconnected');
  });
});

server.listen(4000, () => console.log('Server on :4000'));