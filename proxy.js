/**
 * 网易云视频解析 - API 代理服务器
 * ================================
 * 
 * 用法:
 *   1. 安装 Node.js (https://nodejs.org)
 *   2. 打开终端/命令提示符，进入此目录
 *   3. 运行: node proxy.js
 *   4. 在浏览器中打开 index.html，点击右上角"API 代理"
 *   5. 填入 http://localhost:3001/api/proxy
 *   6. 保存即可
 *
 * 本代理用于解决浏览器的 CORS 跨域限制，
 * 使前端页面能正常调用网易云音乐的 API。
 */

const http = require('http');
const https = require('https');
const url = require('url');

const PORT = 3001;
const TIMEOUT = 15000; // 15 秒超时

// 允许的来源域名（CORS）
const ALLOWED_ORIGINS = [
  'http://localhost',
  'http://127.0.0.1',
  'null',
  'file://',
];

/**
 * 发送 HTTP/HTTPS 请求
 */
function makeRequest(targetUrl, method = 'GET', headers = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const isHttps = parsed.protocol === 'https:';
    const lib = isHttps ? https : http;

    const options = {
      hostname: parsed.hostname,
      port: parsed.port || (isHttps ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: method,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://music.163.com/',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        ...headers,
      },
      timeout: TIMEOUT,
    };

    const req = lib.request(options, (res) => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: buffer,
        });
      });
    });

    req.on('error', (e) => {
      reject(new Error(`请求失败: ${e.message}`));
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('请求超时'));
    });

    req.end();
  });
}

/**
 * 创建代理服务器
 */
const server = http.createServer(async (req, res) => {
  // --- CORS 头 ---
  const origin = req.headers.origin || '';
  const corsOrigin = ALLOWED_ORIGINS.some(o => origin.startsWith(o)) ? origin : '*';

  res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');

  // --- 预检请求 ---
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // --- 解析路径 ---
  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;

  // --- 静态页面说明 ---
  if (pathname === '/' || pathname === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`
      <!DOCTYPE html>
      <html lang="zh-CN">
      <head><meta charset="UTF-8"><title>网易云视频解析 - 代理服务器</title>
      <style>
        body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#0a0a1a;color:#f0f0f5;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px}
        .card{background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.08);border-radius:16px;padding:40px;max-width:520px;text-align:center}
        h1{font-size:24px;margin-bottom:8px;background:linear-gradient(135deg,#e74c3c,#ff6b6b);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text}
        p{color:rgba(255,255,255,0.65);font-size:15px;line-height:1.7;margin:12px 0}
        .status{display:inline-flex;align-items:center;gap:8px;padding:8px 20px;background:rgba(46,204,113,0.1);border:1px solid rgba(46,204,113,0.2);border-radius:20px;color:#2ecc71;font-size:14px;margin:16px 0}
        .status .dot{width:8px;height:8px;border-radius:50%;background:#2ecc71;animation:pulse 2s infinite}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:0.3}}
        code{background:rgba(255,255,255,0.08);padding:2px 8px;border-radius:4px;font-size:13px;color:rgba(255,255,255,0.8)}
        .footer{font-size:13px;color:rgba(255,255,255,0.4);margin-top:24px}
      </style>
      </head>
      <body>
        <div class="card">
          <h1>&#9835; 网易云视频解析</h1>
          <p>API 代理服务器正在运行</p>
          <div class="status"><span class="dot"></span> 服务正常</div>
          <p>在前端页面 <code>index.html</code> 的代理设置中填入：<br>
          <code style="font-size:16px">http://localhost:${PORT}/api/proxy</code></p>
          <div class="footer">代理服务器 v1.0 | 端口 ${PORT}</div>
        </div>
      </body>
      </html>
    `);
    return;
  }

  // --- 调试端点 ---
  if (pathname === '/api/debug') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      pathname: pathname,
      query: parsedUrl.query,
      search: parsedUrl.search,
      fullUrl: req.url,
    }, null, 2));
    return;
  }

  console.log(`[请求] ${req.method} ${req.url} -> pathname: ${pathname}`);

  // --- API 代理端点 ---
  if (pathname === '/api/proxy') {
    // 获取目标 URL：从查询参数或请求体中获取
    let targetUrl = '';

    if (req.method === 'GET') {
      // GET: /api/proxy?url=encodeURIComponent(targetUrl)
      targetUrl = parsedUrl.query.url || parsedUrl.query.target || '';
    } else if (req.method === 'POST') {
      // POST: body 中携带 { url: targetUrl }
      targetUrl = parsedUrl.query.url || '';
      if (!targetUrl) {
        try {
          const body = await new Promise((resolve, reject) => {
            let data = '';
            req.on('data', chunk => data += chunk);
            req.on('end', () => resolve(data));
            req.on('error', reject);
          });
          const parsed = JSON.parse(body);
          targetUrl = parsed.url || parsed.target || '';
        } catch (e) {
          // ignore parse error, try query params
        }
      }
    }

    // 如果 URL 是直接跟在路径后面的（如 /api/proxy/https://...）
    if (!targetUrl && pathname.length > '/api/proxy/'.length) {
      targetUrl = pathname.substring('/api/proxy/'.length);
    }

    if (!targetUrl) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ code: 400, msg: '缺少目标 URL 参数' }));
      return;
    }

    // 解码 URL
    try {
      targetUrl = decodeURIComponent(targetUrl);
    } catch (e) {
      // already decoded
    }

    console.log(`[代理] 目标URL: ${targetUrl}`);

    // 验证 URL 格式
    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ code: 400, msg: '无效的 URL 格式' }));
      return;
    }

    // 只允许代理到 music.163.com 相关域名（安全限制）
    const allowedHosts = [
      'music.163.com',
      'vodkgeyttp9.vod.126.net',
      'vodkgeyttp8.vod.126.net',
      'vodkgeyttp7.vod.126.net',
      'vodkgeyttp6.vod.126.net',
      'vodkgeyttp5.vod.126.net',
      'vodkgeyttp4.vod.126.net',
      'vodkgeyttp3.vod.126.net',
      'vodkgeyttp2.vod.126.net',
      'vodkgeyttp1.vod.126.net',
      'vodkgeyttp.vod.126.net',
      'p1.music.126.net',
      'p2.music.126.net',
      'p3.music.126.net',
      'p4.music.126.net',
      'p5.music.126.net',
      'p6.music.126.net',
      'p7.music.126.net',
      'p8.music.126.net',
      's1.music.126.net',
      's2.music.126.net',
      's3.music.126.net',
      's4.music.126.net',
      's5.music.126.net',
      's6.music.126.net',
      'm10.music.126.net',
      'm9.music.126.net',
      'm8.music.126.net',
      'm7.music.126.net',
      'm6.music.126.net',
      'm5.music.126.net',
      'm4.music.126.net',
      'm3.music.126.net',
      'm2.music.126.net',
      'm1.music.126.net',
      '126.net',
      '126.net',
    ];

    const targetHost = new URL(targetUrl).hostname;
    const isAllowed = allowedHosts.some(h => targetHost === h || targetHost.endsWith('.' + h))
      || targetHost.endsWith('.music.126.net')
      || targetHost.endsWith('.126.net')
      || targetHost.endsWith('.vod.126.net');

    if (!isAllowed) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        code: 403,
        msg: `不允许代理到 ${targetHost}，仅支持网易云音乐相关域名`,
      }));
      return;
    }

    // 发起代理请求
    try {
      console.log(`[代理] ${req.method} ${targetUrl}`);
      const response = await makeRequest(targetUrl, req.method, {
        'X-Real-IP': '118.89.204.198',
      });

      // 转发响应头（过滤掉 hop-by-hop 头）
      const filteredHeaders = { ...response.headers };
      const hopByHop = [
        'connection', 'keep-alive', 'transfer-encoding',
        'upgrade', 'proxy-authorization', 'proxy-authenticate',
      ];
      hopByHop.forEach(h => delete filteredHeaders[h]);

      // 对于视频流，设置正确的 Content-Type
      if (!filteredHeaders['content-type']) {
        if (targetUrl.includes('.mp4')) filteredHeaders['content-type'] = 'video/mp4';
        else if (targetUrl.includes('.flv')) filteredHeaders['content-type'] = 'video/x-flv';
        else if (targetUrl.includes('.m3u8')) filteredHeaders['content-type'] = 'application/vnd.apple.mpegurl';
        else filteredHeaders['content-type'] = 'application/json; charset=utf-8';
      }

      res.writeHead(response.statusCode, filteredHeaders);
      res.end(response.body);
      console.log(`[代理] 完成 ${targetUrl} -> ${response.statusCode}`);
    } catch (err) {
      console.error(`[代理] 错误: ${err.message}`);
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        code: 502,
        msg: '代理请求失败: ' + err.message,
      }));
    }
    return;
  }

  // --- 404 ---
  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ code: 404, msg: 'Not Found - 请使用 /api/proxy 端点' }));
});

// --- 启动服务器 ---
server.listen(PORT, () => {
  console.log('');
  console.log('  ╔═══════════════════════════════════════════╗');
  console.log('  ║   网易云视频解析 - API 代理服务器         ║');
  console.log('  ╠═══════════════════════════════════════════╣');
  console.log(`  ║  运行在: http://localhost:${PORT}             ║`);
  console.log(`  ║  代理端点: http://localhost:${PORT}/api/proxy ║`);
  console.log('  ╚═══════════════════════════════════════════╝');
  console.log('');
  console.log('  在 index.html 中设置代理地址为:');
  console.log(`  http://localhost:${PORT}/api/proxy`);
  console.log('');
  console.log('  按 Ctrl+C 停止服务器');
  console.log('');
});
