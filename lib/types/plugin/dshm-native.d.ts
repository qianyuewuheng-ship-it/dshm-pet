import type { HostContext } from './context.ts';
/**
 * 读 DSHM 宿主登录令牌；优先 host-ready.json，其次 DSH 连接服务的已鉴权地址。
 * @param ctx - 宿主上下文。
 * @returns 令牌；读不到时返回空串。
 */
export declare function petNativeLaunchToken(ctx: HostContext): string;
/** 是否存在原生 DSHM 宿主。 */
export declare function isDshmHost(): boolean;
/**
 * 把 helper 的同步经典脚本改成按序加载，并注入 DSHM 兼容 shim 与 Cookie 引导脚本。
 * @param html - 原始 helper index.html。
 * @returns 可在 ArkWeb 中直接加载的页面。
 */
export declare function rewriteDshmHelperHtml(html: string): string;
/** 原生适配实例：负责注册静态路由并广播配置变化。 */
export interface DshmNativeHost {
    /** 当前是否是 DSHM 宿主（决定是否启用同进程模式与原生通知）。 */
    enabled: boolean;
    /** 通知原生页配置变化。 */
    notify: (desktopPets: Array<{
        id: string;
        size: number;
    }>) => void;
}
/**
 * 创建 DSHM 原生适配：只在 DSHM 宿主里注册 `/dsh-pet-native` 匿名资源路由并启用同进程模式。
 * @param ctx - 宿主上下文。
 * @param log - 插件日志。
 * @param options - 测试可覆盖 helper 目录。
 * @returns 适配实例；非 DSHM 宿主不注册资源路由。
 */
export declare function createDshmNativeHost(ctx: HostContext, log: {
    info?: (message: string) => void;
    warn?: (message: string) => void;
}, options?: {
    helperDir?: string;
}): DshmNativeHost;
