/**
 * DSHM 原生桌宠的宿主侧适配：提供原生页/资源路由、登录令牌校验与配置变更通知。
 *
 * 原生 PetAbility 只认识 `/dsh-pet-native` 静态页和 `/dsh-pet-7340` 接口；
 * 本模块让 `dshm-pet` 脱离公开 DSHM 宿主里写死的 `dsh-pet` 包名，安装后即可自行提供这两层。
 * @module dshm-pet/src/host/plugin/dshm-native
 */
import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, resolve, sep } from 'node:path';
import { dshHomeDir } from '../dsh-home.ts';
import { PACKAGE_ROOT } from '../paths.ts';
import type { HostContext } from './context.ts';

/** DSHM 原生页前缀。 */
const NATIVE_PREFIX = '/dsh-pet-native';

/** DSHM 原生页资源类型。 */
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/** 原生页脚本改写：先换 Cookie 再按序加载，避免 ArkWeb 首次请求碰 401。 */
const HELPER_SCRIPT_RE = /<script\b[^>]*\bsrc=(["'])([^"']+)\1[^>]*><\/script>/g;

const AUTH_BOOTSTRAP_JS = `(function () {
  var token = '';
  try { token = new URLSearchParams(location.search).get('token') || ''; } catch (e) {}
  function start() {
    var tags = Array.prototype.slice.call(document.querySelectorAll('script[data-dshm-src]'));
    var i = 0;
    function next() {
      if (i >= tags.length) { return; }
      var el = document.createElement('script');
      el.src = tags[i++].getAttribute('data-dshm-src');
      el.onload = next;
      el.onerror = next;
      document.body.appendChild(el);
    }
    next();
  }
  function load() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
      start();
    }
  }
  if (token) {
    fetch('/?token=' + encodeURIComponent(token), {
      credentials: 'include', redirect: 'manual', cache: 'no-store'
    }).then(load, load);
  } else {
    load();
  }
})();`;

/**
 * 读 DSHM 宿主登录令牌；优先 host-ready.json，其次 DSH 连接服务的已鉴权地址。
 * @param ctx - 宿主上下文。
 * @returns 令牌；读不到时返回空串。
 */
export function petNativeLaunchToken(ctx: HostContext): string {
  for (const file of [
    join(dshHomeDir(), 'host-ready.json'),
    join(process.env.HOME || '', 'dsh', 'home', 'host-ready.json'),
  ]) {
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8')) as { token?: unknown };
      if (typeof raw?.token === 'string' && raw.token !== '') return raw.token;
    } catch {
      /* 换下一个来源 */
    }
  }
  try {
    const url = ctx.connection?.authenticatedUrl?.(ctx.webServer.getOrigin());
    const token = url ? new URL(url).searchParams.get('token') : null;
    if (token) return token;
  } catch {
    /* 宿主连接服务不可用时只依赖 host-ready.json */
  }
  return '';
}

/** 是否存在原生 DSHM 宿主。 */
export function isDshmHost(): boolean {
  return (
    process.env.DSHM_PLATFORM === 'ohos' || String(process.platform) === 'openharmony' || Boolean(process.env.DSHM_HOME)
  );
}

/** 原生页资源响应。 */
function send(res: ServerResponse, status: number, type: string, body: string | Buffer): void {
  res.writeHead(status, {
    'content-type': type,
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

/**
 * 把 helper 的同步经典脚本改成按序加载，并注入 DSHM 兼容 shim 与 Cookie 引导脚本。
 * @param html - 原始 helper index.html。
 * @returns 可在 ArkWeb 中直接加载的页面。
 */
export function rewriteDshmHelperHtml(html: string): string {
  const deferred = html.replace(
    HELPER_SCRIPT_RE,
    (_match: string, _quote: string, src: string) => `<script type="text/plain" data-dshm-src="${src}"></script>`,
  );
  const inject =
    '<script src="/dsh-pet-native/pet-bridge-shim.js"></script>\n' +
    '<script src="/dsh-pet-native/pet-auth-bootstrap.js"></script>\n';
  return deferred.includes('</body>') ? deferred.replace('</body>', inject + '</body>') : inject + deferred;
}

/** 原生适配实例：负责注册静态路由并广播配置变化。 */
export interface DshmNativeHost {
  /** 当前是否是 DSHM 宿主（决定是否启用同进程模式与原生通知）。 */
  enabled: boolean;
  /** 通知原生页配置变化。 */
  notify: (desktopPets: Array<{ id: string; size: number }>) => void;
}

/**
 * 创建 DSHM 原生适配：只在 DSHM 宿主里注册 `/dsh-pet-native` 匿名资源路由并启用同进程模式。
 * @param ctx - 宿主上下文。
 * @param log - 插件日志。
 * @param options - 测试可覆盖 helper 目录。
 * @returns 适配实例；非 DSHM 宿主不注册资源路由。
 */
export function createDshmNativeHost(
  ctx: HostContext,
  log: { info?: (message: string) => void; warn?: (message: string) => void },
  options: { helperDir?: string } = {},
): DshmNativeHost {
  const enabled = isDshmHost();
  if (enabled) {
    process.env.DSH_PET_IN_PROCESS = '1';
    process.env.DSH_PET_OPEN_TARGET = process.env.DSH_PET_OPEN_TARGET || 'web';
  }

  const helperDir = options.helperDir ?? join(PACKAGE_ROOT, 'runtime', 'electron-helper');
  const shimPath = join(helperDir, 'dshm-pet-shim.js');
  const clients = new Set<ServerResponse>();

  const notify = (desktopPets: Array<{ id: string; size: number }>): void => {
    if (clients.size === 0) return;
    const payload = JSON.stringify({ pets: desktopPets, at: Date.now() });
    for (const response of clients) {
      try {
        response.write(`event: config\ndata: ${payload}\n\n`);
      } catch {
        clients.delete(response);
      }
    }
  };

  const handler = (req: IncomingMessage, res: ServerResponse): void => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    let name = url.pathname.slice(NATIVE_PREFIX.length).replace(/^\/+/, '');
    try {
      name = decodeURIComponent(name);
    } catch {
      send(res, 400, 'text/plain; charset=utf-8', 'bad path');
      return;
    }
    if (name === 'events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
      });
      res.write(': connected\n\n');
      clients.add(res);
      const ping = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          /* 连接已断，close 事件会清理 */
        }
      }, 25000);
      const cleanup = (): void => {
        clearInterval(ping);
        clients.delete(res);
      };
      res.on('close', cleanup);
      res.on('error', cleanup);
      return;
    }
    if (name === '' || name === 'index.html' || name === 'probe.html') {
      try {
        const html = readFileSync(join(helperDir, 'index.html'), 'utf8');
        send(res, 200, MIME['.html'], rewriteDshmHelperHtml(html));
      } catch {
        send(res, 500, 'text/plain; charset=utf-8', 'helper index.html unreadable');
      }
      return;
    }
    if (name === 'pet-bridge-shim.js' || name === 'dshm-pet-shim.js') {
      try {
        send(res, 200, MIME['.js'], readFileSync(shimPath));
      } catch {
        send(res, 500, 'text/plain; charset=utf-8', 'helper shim unreadable');
      }
      return;
    }
    if (name === 'pet-auth-bootstrap.js') {
      send(res, 200, MIME['.js'], AUTH_BOOTSTRAP_JS);
      return;
    }
    const base = resolve(helperDir);
    const file = resolve(base, name);
    if (!file.startsWith(base + sep)) {
      send(res, 403, 'text/plain; charset=utf-8', 'forbidden');
      return;
    }
    try {
      const body = readFileSync(file);
      send(res, 200, MIME[file.slice(file.lastIndexOf('.')).toLowerCase()] || 'application/octet-stream', body);
    } catch {
      send(res, 404, 'text/plain; charset=utf-8', 'not found');
    }
  };

  if (enabled && ctx?.webServer && typeof ctx.webServer.register === 'function' && typeof ctx.effect === 'function') {
    ctx.effect(() => {
      const dispose = ctx.webServer.register({
        kind: 'prefix',
        path: NATIVE_PREFIX,
        auth: 'anonymous',
        handler,
      });
      return () => {
        for (const response of clients) {
          try {
            response.end();
          } catch {
            /* 关闭阶段忽略 */
          }
        }
        clients.clear();
        if (typeof dispose === 'function') dispose();
      };
    }, 'dshm-pet: native pet asset route');
  } else if (enabled) {
    log.warn?.('[dshm-pet] webServer 不可用，跳过原生资源路由');
  }

  if (enabled) {
    log.info?.(`[dshm-pet] 原生适配已启用，helperDir=${helperDir}，shim=${existsSync(shimPath) ? 'ok' : 'missing'}`);
  }

  return { enabled, notify };
}
