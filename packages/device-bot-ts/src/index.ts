import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { DeviceBotError, HttpSession } from './transport.js';
import { Locator } from './locator.js';
import { saveScreenRecording } from './recording.js';
import type {
  AppTarget, AppWindow, Bounds, CapabilityReport, ConnectOptions, DeviceInfo, DeviceOptions,
  ElementQuery, Gesture, ImeAction, MatchOptions, Point, Role, RoleOptions, RunningApp,
  ScreenRecording, ScreenshotOptions, Selector, TimeoutOptions, UIElement, WebContext, WebViewport, WindowQuery,
} from './types.js';

export { DeviceBotError, DeviceBotToolError } from './transport.js';
export type { ToolResult } from './transport.js';
export { Locator, LocatorTimeoutError } from './locator.js';
export type * from './types.js';

export class DeviceBot {
  private constructor(private readonly session: HttpSession) {}

  static async connect(options: ConnectOptions = {}): Promise<DeviceBot> {
    return new DeviceBot(await HttpSession.connect(options));
  }

  close(): Promise<void> {
    return this.session.close();
  }

  callTool<T = unknown>(name: string, args: Record<string, unknown> = {}, timeout?: number) {
    return this.session.tool<T>(name, args, timeout);
  }

  /** Save a video finalized in this MCP session to a local MP4 file. */
  downloadScreenRecording(recordingId: string, path: string): Promise<void> {
    return saveScreenRecording(this.session, recordingId, path);
  }

  async devices(): Promise<DeviceInfo[]> {
    const result = await this.callTool<{ devices: DeviceInfo[] }>('mobile_list_available_devices');
    if (!Array.isArray(result.structuredContent?.devices)) {
      throw new DeviceBotError('mobile_list_available_devices: missing devices');
    }
    return result.structuredContent.devices;
  }

  device(deviceId: string, options: DeviceOptions = {}): Device {
    return new Device(this, deviceId, options);
  }

  async bootDevice(deviceId: string): Promise<void> {
    await this.callTool('mobile_boot_device', { deviceId });
  }

  /** Boot Chrome for this MCP session and select its page. */
  async openChrome(url?: string, options?: DeviceOptions): Promise<Device> {
    await this.bootDevice('chrome:browser');
    const pages = (await this.devices()).filter(
      device => device.platform === 'chrome' && device.state === 'available' && device.id !== 'chrome:browser',
    );
    const page = pages[0];
    if (pages.length !== 1 || !page) {
      throw new DeviceBotError(`Expected one Chrome page, found ${pages.length}. Use devices() to select a page by ID.`);
    }
    const device = this.device(page.id, options);
    if (url) await device.goto(url);
    return device;
  }
}

export class Device {
  readonly source: NonNullable<DeviceOptions['source']>;
  readonly actionTimeout: number;

  constructor(private readonly bot: DeviceBot, readonly id: string, options: DeviceOptions = {}) {
    if (!id.trim()) throw new TypeError('A device ID is required');
    this.source = options.source ?? 'auto';
    this.actionTimeout = options.actionTimeout ?? 10_000;
  }

  callTool<T = unknown>(name: string, args: Record<string, unknown> = {}, timeout?: number) {
    return this.bot.callTool<T>(name, { ...args, deviceId: this.id }, timeout);
  }

  locator(selector: Selector): Locator {
    return new Locator(this, selector);
  }

  getByTestId(testId: string): Locator {
    return this.locator({ testId });
  }

  getByText(text: string | RegExp, options?: MatchOptions): Locator {
    return this.locator({ text, ...options });
  }

  getByRole(role: Role, options?: RoleOptions): Locator {
    return this.locator({ role, ...options });
  }

  async capabilities(): Promise<CapabilityReport> {
    const { structuredContent: report } = await this.callTool<CapabilityReport>('mobile_get_capabilities');
    if (!report?.capabilities || report.deviceId !== this.id) {
      throw new DeviceBotError('mobile_get_capabilities: missing readiness for the selected device');
    }
    return report;
  }

  async launchApp(appId: string): Promise<void> {
    await this.callTool('mobile_launch_app', { appId });
  }

  async terminateApp(appId: string): Promise<void> {
    await this.callTool('mobile_terminate_app', { appId });
  }

  async listRunningApps(): Promise<RunningApp[]> {
    const { structuredContent } = await this.callTool<{ apps: RunningApp[] }>('mobile_list_running_apps');
    if (!Array.isArray(structuredContent?.apps)) {
      throw new DeviceBotError('mobile_list_running_apps: missing apps');
    }
    return structuredContent.apps;
  }

  async listWindows(processId?: number, timeout?: number): Promise<AppWindow[]> {
    const { structuredContent } = await this.callTool<{ windows: AppWindow[] }>('mobile_list_windows', { processId }, timeout);
    if (!Array.isArray(structuredContent?.windows)) {
      throw new DeviceBotError('mobile_list_windows: missing windows');
    }
    return structuredContent.windows;
  }

  /** Wait for one matching desktop window. Ambiguous matches fail before activation. */
  async waitForWindow({ processId, title }: WindowQuery, { timeout = this.actionTimeout }: TimeoutOptions = {}): Promise<AppWindow> {
    if (!Number.isFinite(timeout) || timeout < 0) throw new RangeError('timeout must be non-negative and finite');
    const deadline = timeout === 0 ? Infinity : performance.now() + timeout;
    const description = title === undefined ? `PID ${processId}` : `PID ${processId} and title ${JSON.stringify(title)}`;
    while (true) {
      const remaining = Math.ceil(deadline - performance.now());
      if (remaining <= 0) break;
      const windows = await this.listWindows(processId, remaining === Infinity ? undefined : remaining);
      const matches = windows.filter(window =>
        window.processId === processId && (title === undefined || window.title === title));
      if (matches.length === 1) return matches[0];
      if (matches.length > 1) throw new DeviceBotError(`Multiple windows match ${description}. Select a unique window.`);
      const wait = Math.min(200, deadline - performance.now());
      if (wait > 0) await delay(wait);
    }
    throw new DeviceBotError(`Timed out waiting for a window with ${description}`);
  }

  async activateApp({ processId, windowId }: AppTarget): Promise<void> {
    await this.callTool('mobile_activate_app', { processId, windowId });
  }

  async goto(url: string): Promise<void> {
    await this.callTool('mobile_open_url', { url });
  }

  async viewport(): Promise<WebViewport> {
    const { structuredContent: viewport } = await this.callTool<WebViewport>('mobile_get_viewport');
    if (!viewport || !Number.isFinite(viewport.width) || !Number.isFinite(viewport.height)) {
      throw new DeviceBotError('mobile_get_viewport: missing viewport dimensions');
    }
    return viewport;
  }

  async elements(query: ElementQuery = {}, timeout?: number): Promise<UIElement[]> {
    const result = await this.callTool<{ elements: UIElement[] }>('mobile_list_elements_on_screen', {
      source: this.source,
      ...query,
      ...(timeout === undefined ? {} : { timeoutMs: Math.min(timeout, 60_000) }),
    }, timeout);
    const elements = result.structuredContent?.elements;
    if (!Array.isArray(elements)) {
      throw new DeviceBotError('mobile_list_elements_on_screen: missing elements');
    }
    return elements;
  }

  async tap(point: Point, options: Gesture & { webContext?: WebContext } = {}, timeout?: number): Promise<void> {
    await this.callTool('mobile_click_on_screen_at_coordinates', { ...point, ...options }, timeout);
  }

  async typeText(text: string, webContext?: WebContext, timeout?: number): Promise<void> {
    await this.callTool('mobile_type_keys', { text, webContext }, timeout);
  }

  async clearText(webContext?: WebContext, timeout?: number): Promise<void> {
    await this.callTool('mobile_type_keys', { text: '', clear: true, webContext }, timeout);
  }

  async pressImeAction(action: ImeAction): Promise<void> {
    await this.callTool('mobile_press_ime_action', { action });
  }

  async scroll(point: Point, delta: Point): Promise<void> {
    await this.callTool('mobile_scroll', { ...point, deltaX: delta.x, deltaY: delta.y });
  }

  /** Scroll inside a region, keeping both ends of a touch gesture inside its bounds. */
  async scrollWithin({ left, top, right, bottom }: Bounds, delta: Point): Promise<void> {
    if (![left, top, right, bottom, delta.x, delta.y].every(Number.isFinite) ||
        Math.abs(delta.x) >= right - left || Math.abs(delta.y) >= bottom - top) {
      throw new RangeError('Scroll displacement must fit inside the bounds');
    }
    await this.scroll({ x: (left + right + delta.x) / 2, y: (top + bottom + delta.y) / 2 }, delta);
  }

  async swipe(from: Point, to: Point, options: { durationMs?: number; mode?: 'drag' } = {}): Promise<void> {
    await this.callTool('mobile_swipe_on_screen', {
      startX: from.x, startY: from.y, endX: to.x, endY: to.y, ...options,
    });
  }

  async screenshot({ path, ...options }: ScreenshotOptions = {}): Promise<Buffer> {
    const result = await this.callTool('mobile_take_screenshot', options);
    const image = result.content.find(item => item.type === 'image' && item.mimeType === 'image/png');
    if (image?.type !== 'image' || !image.data) {
      throw new DeviceBotError('mobile_take_screenshot: missing PNG image');
    }
    const bytes = Buffer.from(image.data, 'base64');
    if (path) {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, bytes);
    }
    return bytes;
  }

  async startScreenRecording(): Promise<void> {
    await this.callTool('mobile_start_screen_recording');
  }

  async stopScreenRecording(): Promise<ScreenRecording> {
    const tool = 'mobile_stop_screen_recording';
    const { structuredContent } = await this.callTool<ScreenRecording>(tool);
    const recordingId = structuredContent?.recordingId;
    if (typeof recordingId !== 'string' || !recordingId.trim()) {
      throw new DeviceBotError(`${tool}: missing recording ID`);
    }
    return { recordingId };
  }
}
