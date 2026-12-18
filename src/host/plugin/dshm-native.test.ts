/**
 * DSHM 原生适配的单元测试：helper 页面改写、匿名资源路由与原生启动令牌。
 */
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createDshmNativeHost, isDshmHost, petNativeLaunchToken, rewriteDshmHelperHtml } from './dshm-native.ts';

interface CapturedResponse {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}

type RouteHandler = (req: IncomingMessage, res: ServerResponse) => unknown;

function fakeResponse(): { res: ServerResponse; captured: CapturedResponse } {
  const captured: CapturedResponse = { status: 0, headers: {}, body: Buffer.alloc(0) };
  const res = {
    writeHead(status: number, headers?: Record<string, string>) {
      captured.status = status;
      captured.headers = headers ?? {};
      return res;
    },
    end(body?: string | Buffer) {
      captured.body = Buffer.isBuffer(body) ? body : Buffer.from(body ?? '');
      return res;
    },
    on() {
      return res;
    },
    write() {
      return true;
    },
  };
  return { res: res as unknown as ServerResponse, captured };
}

function fakeContext(): {
  ctx: Record<string, unknown>;
  register: { path: string; auth: unknown; handler: RouteHandler };
} {
  const register: { path: string; auth: unknown; handler: RouteHandler } = {
    path: '',
    auth: undefined,
    handler: () => {},
  };
  const ctx = {
    effect(fn: () => void) {
      return fn();
    },
    webServer: {
      register(spec: { path: string; auth: unknown; handler: RouteHandler }) {
        register.path = spec.path;
        register.auth = spec.auth;
        register.handler = spec.handler;
        return () => {};
      },
    },
  };
  return { ctx, register };
}

const savedPlatform = process.env.DSHM_PLATFORM;
const savedHome = process.env.DSH_HOME;

afterEach(() => {
  if (savedPlatform === undefined) delete process.env.DSHM_PLATFORM;
  else process.env.DSHM_PLATFORM = savedPlatform;
  if (savedHome === undefined) delete process.env.DSH_HOME;
  else process.env.DSH_HOME = savedHome;
});

describe('rewriteDshmHelperHtml —— ArkWeb 登录与脚本顺序', () => {
  test('把同步脚本改为按序加载，并注入 shim 与 Cookie 引导', () => {
    const input = '<body><script src="./a.js"></script><script defer src=\'./b.js\'></script></body>';
    const out = rewriteDshmHelperHtml(input);
    assert.ok(out.includes('<script type="text/plain" data-dshm-src="./a.js"></script>'));
    assert.ok(out.includes('<script type="text/plain" data-dshm-src="./b.js"></script>'));
    assert.ok(out.includes('/dsh-pet-native/pet-bridge-shim.js'));
    assert.ok(out.includes('/dsh-pet-native/pet-auth-bootstrap.js'));
  });
});

describe('createDshmNativeHost —— 原生资源路由', () => {
  test('DSHM 宿主注册匿名前缀路由，响应 helper、shim 与引导脚本', () => {
    process.env.DSHM_PLATFORM = 'ohos';
    const { ctx, register } = fakeContext();
    const helperDir = fileURLToPath(new URL('../../../runtime/electron-helper', import.meta.url));
    const host = createDshmNativeHost(ctx, {}, { helperDir });
    assert.equal(host.enabled, true);
    assert.equal(register.path, '/dsh-pet-native');
    assert.equal(register.auth, 'anonymous');

    const call = (path: string): CapturedResponse => {
      const { res, captured } = fakeResponse();
      register.handler({ url: path } as IncomingMessage, res);
      return captured;
    };
    const page = call('/dsh-pet-native/probe.html?token=t');
    assert.equal(page.status, 200);
    assert.match(page.headers['content-type'], /text\/html/);
    assert.ok(page.body.toString().includes('data-dshm-src='));
    const shim = call('/dsh-pet-native/pet-bridge-shim.js');
    assert.equal(shim.status, 200);
    assert.ok(shim.body.toString().includes('__dshmNative'));
    const bootstrap = call('/dsh-pet-native/pet-auth-bootstrap.js');
    assert.equal(bootstrap.status, 200);
    assert.ok(bootstrap.body.toString().includes('token'));
  });

  test('非 DSHM 宿主不注册匿名原生路由', () => {
    delete process.env.DSHM_PLATFORM;
    delete process.env.DSHM_HOME;
    if (String(process.platform) === 'openharmony') return;
    const { ctx, register } = fakeContext();
    const host = createDshmNativeHost(ctx, {});
    assert.equal(host.enabled, false);
    assert.equal(register.path, '');
    assert.equal(isDshmHost(), false);
  });
});

describe('petNativeLaunchToken —— 读取宿主启动令牌', () => {
  test('优先使用 DSH_HOME 下的 host-ready.json', () => {
    const home = mkdtempSync(join(tmpdir(), 'dshm-pet-token-'));
    try {
      process.env.DSH_HOME = home;
      writeFileSync(join(home, 'host-ready.json'), JSON.stringify({ token: 'native-token' }), 'utf8');
      assert.equal(petNativeLaunchToken({}), 'native-token');
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
