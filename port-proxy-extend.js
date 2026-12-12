/**
 * 端口代理拓展配置（Clash Verge Rev 全局扩展脚本 / Mihomo 内核）
 *
 * 功能：为多个本地端口自动创建独立的 select 策略组与 listeners，
 *      每个端口可在代理面板中独立选择节点，不影响已开启的 TUN 模式。
 *
 * 使用方式：
 *   1. 将本脚本内容粘贴到 Clash Verge Rev 的「全局扩展脚本」中；
 *   2. 按需修改下方 DEFAULT_PORT_LISTENER_OPTIONS 中的 ports 等配置；
 *   3. 在 main(config) 中调用 addPortListeners(config) 即可。
 */

const DEFAULT_PORT_LISTENER_OPTIONS = {
  // 支持直接写端口号，也支持对象形式按端口单独定制：
  // { port: 10001, groupName: "端口-10001", type: "mixed", listen: "127.0.0.1", filter: "(?i)美国|US" }
  ports: [10001, 10002, 10003],
  listen: "127.0.0.1", // 仅本机使用；若供局域网 / Docker / 模拟器使用可改为 "0.0.0.0"
  type: "mixed", // 可选: "mixed" | "http" | "socks"
  udp: true,
  groupPrefix: "🔌 端口-",
  listenerPrefix: "listener-",
  includeAll: true, // 自动引入订阅内全部 proxies 与 proxy-providers
  extraProxies: ["DIRECT"], // 附加到每个端口策略组里的固定选项
  // filter: "",        // 可选：全局节点筛选正则
  // excludeFilter: "", // 可选：全局节点排除正则
  // users: [],         // 可选：认证信息，如 [{ username: "user", password: "pwd" }]
  prependGroups: false, // true: 插入到 proxy-groups 顶部；false: 追加到末尾
};

/**
 * 为 Mihomo 配置批量注入多端口独立代理组与 listeners
 *
 * @param {object} config - Clash Verge Rev 传入的原始配置对象
 * @param {object} [options] - 可选配置，未传字段将使用 DEFAULT_PORT_LISTENER_OPTIONS
 * @returns {object} 处理后的配置对象
 */
function addPortListeners(config, options = {}) {
  if (!config || typeof config !== "object") {
    return config;
  }

  const opts = { ...DEFAULT_PORT_LISTENER_OPTIONS, ...options };
  const entries = Array.isArray(opts.ports) ? opts.ports : [];
  if (entries.length === 0) {
    return config;
  }

  if (!Array.isArray(config["proxy-groups"])) {
    config["proxy-groups"] = [];
  }
  if (!Array.isArray(config.listeners)) {
    config.listeners = [];
  }

  const existingGroupNames = new Set(
    config["proxy-groups"].map((group) => group && group.name).filter(Boolean)
  );
  const existingListenerNames = new Set(
    config.listeners.map((item) => item && item.name).filter(Boolean)
  );
  const existingListenerPorts = new Set(
    config.listeners.map((item) => item && item.port).filter((port) => Number.isInteger(port))
  );

  const newGroups = [];

  for (const rawEntry of entries) {
    const entry =
      typeof rawEntry === "number"
        ? { port: rawEntry }
        : rawEntry && typeof rawEntry === "object"
          ? rawEntry
          : null;

    if (!entry || !Number.isInteger(entry.port) || entry.port < 1 || entry.port > 65535) {
      continue;
    }

    const port = entry.port;
    const groupName = entry.groupName || `${opts.groupPrefix}${port}`;
    const listenerName = entry.listenerName || `${opts.listenerPrefix}${port}`;
    const listen = entry.listen || opts.listen;
    const type = entry.type || opts.type;
    const udp = entry.udp !== undefined ? entry.udp : opts.udp;
    const includeAll = entry.includeAll !== undefined ? entry.includeAll : opts.includeAll;
    const filter = entry.filter !== undefined ? entry.filter : opts.filter;
    const excludeFilter =
      entry.excludeFilter !== undefined ? entry.excludeFilter : opts.excludeFilter;
    const users = entry.users !== undefined ? entry.users : opts.users;
    const extraProxies = Array.isArray(entry.proxies)
      ? entry.proxies
      : Array.isArray(opts.extraProxies)
        ? opts.extraProxies
        : [];

    // 1. 构建并去重策略组
    if (!existingGroupNames.has(groupName)) {
      const group = {
        name: groupName,
        type: "select",
      };

      if (extraProxies.length > 0) {
        group.proxies = [...extraProxies];
      }
      if (includeAll) {
        group["include-all"] = true;
      }
      if (filter) {
        group.filter = filter;
      }
      if (excludeFilter) {
        group["exclude-filter"] = excludeFilter;
      }

      newGroups.push(group);
      existingGroupNames.add(groupName);
    }

    // 2. 构建并去重 listener
    if (!existingListenerNames.has(listenerName) && !existingListenerPorts.has(port)) {
      const listener = {
        name: listenerName,
        type,
        port,
        listen,
        proxy: groupName,
      };

      if (type === "mixed" || type === "socks") {
        listener.udp = udp;
      }
      if (Array.isArray(users) && users.length > 0) {
        listener.users = users;
      }

      config.listeners.push(listener);
      existingListenerNames.add(listenerName);
      existingListenerPorts.add(port);
    }
  }

  if (newGroups.length > 0) {
    if (opts.prependGroups) {
      config["proxy-groups"].unshift(...newGroups);
    } else {
      config["proxy-groups"].push(...newGroups);
    }
  }

  return config;
}

/**
 * Clash Verge Rev 入口函数
 *
 * @param {object} config - 原始配置对象
 * @param {string} [_profileName] - 当前订阅名称
 * @returns {object}
 */
function main(config, _profileName) {
  addPortListeners(config);
  return config;
}
