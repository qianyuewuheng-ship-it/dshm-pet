/**
 * 包内路径常量：包根与素材根的唯一来源，宿主装配与路由层共用。
 *
 * 必须始终成立：所有素材路径都从 {@link PACKAGE_ROOT_ASSETS} 派生，不得在别处另算一份
 * `new URL('..', import.meta.url)`。
 * @module dsh-pet/src/host/paths
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 本包目录：宿主构建产物位于 lib/，其上一级即包根。 */
export const PACKAGE_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/**
 * 运行素材所在 npm 包的别名（package.json dependencies 里 `npm:dsh-pet@<版本>`）。
 *
 * 桌宠的动画 / 字体 / 表情包 / 音效接近 70MB。如果随本包放进 GitHub 源码归档，
 * DSHM 市场安装一次要从 codeload 拉整仓，慢到动不动就超时。所以大素材由上游
 * 的 npm 包供应，本包只在 GitHub 归档里保留运行代码；DSHM 安装器会按依赖把该
 * 别名包从 npm 镜像下载并落到 profile 的 node_modules 下。
 */
const PET_ASSET_DEPENDENCY = 'dshm-pet-assets';

/**
 * 找出运行素材根：优先解析别名依赖包里的 assets；本机开发尚未装依赖时回退到
 * 本包 assets（仓库里保留完整素材，便于开发与 Electron 形态）。
 * @returns assets 目录的绝对路径。
 */
function resolveBundledAssetRoot(): string {
  try {
    const requireFromHere = createRequire(import.meta.url);
    const manifest = requireFromHere.resolve(`${PET_ASSET_DEPENDENCY}/package.json`);
    const root = join(dirname(manifest), 'assets');
    if (existsSync(root)) return root;
  } catch {
    /* 依赖缺失（源码 checkout / 未装依赖）：回退到本包 assets */
  }
  return join(PACKAGE_ROOT, 'assets');
}

/** 运行素材根（上游素材包优先，失败时回退本包 assets） */
export const PACKAGE_ROOT_ASSETS = resolveBundledAssetRoot();

/** 运行素材里的表情包目录（表情包池的最后一环：assets/memes/<名称>.png） */
export const PACKAGE_MEMES_DIR = join(PACKAGE_ROOT_ASSETS, 'memes');
