export interface ConnectOptions {
  /** Server base URL or full MCP endpoint. Defaults to DEVICE_BOT_URL or localhost:3337. */
  url?: string | URL;
  /** Defaults to DEVICE_BOT_AUTH. */
  token?: string;
  /** Time limit per request in milliseconds. Defaults to 60 seconds. */
  requestTimeout?: number;
}

export interface DeviceInfo {
  id: string;
  name: string;
  platform: 'android' | 'ios' | 'macos' | 'windows' | 'chrome';
  state: 'available' | 'offline' | 'unauthorized' | 'unknown';
}

export interface RunningApp {
  processId: number;
  name: string;
  bundleId?: string;
}

export interface AppTarget {
  processId: number;
  windowId?: string;
}

export interface AppWindow extends AppTarget {
  windowId: string;
  title: string;
  focused: boolean;
}

export interface WindowQuery {
  processId: number;
  /** Exact title. Omit it when the process should have a single window. */
  title?: string;
}

export type CapabilityStatus = 'available' | 'blocked' | 'unsupported' | 'unknown';

export interface Capability {
  status: CapabilityStatus;
  reason: string;
}

export interface CapabilityReport {
  hostOs: string;
  deviceId: string;
  capabilities: Record<
    'discovery' | 'launch' | 'input' | 'screenshot' | 'elements' | 'screenRecording' | 'observation',
    Capability
  >;
}

export type ElementSource = 'auto' | 'native' | 'flutter';

export type ElementType =
  | 'textField' | 'button' | 'link' | 'staticText' | 'checkBox'
  | 'switch' | 'image' | 'radio' | 'slider';

export type Role =
  | 'textbox' | 'button' | 'link' | 'text' | 'checkbox'
  | 'switch' | 'img' | 'radio' | 'slider' | 'heading' | 'dialog';

export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface WebContext {
  elementRef?: string;
  appId?: string;
  page?: { url?: string; title?: string };
  framePath?: Array<{ css?: string; name?: string; url?: string; position?: number }>;
}

export interface UIElement {
  index: number;
  className: string;
  resourceId: string | null;
  text: string | null;
  contentDescription: string | null;
  bounds: Bounds;
  clickable: boolean;
  enabled: boolean;
  focused?: boolean;
  checked?: boolean;
  selected?: boolean;
  value?: string;
  elementType?: ElementType;
  webContext?: WebContext;
}

export interface MatchOptions {
  /** String matching is case-insensitive substring matching unless exact is true. */
  exact?: boolean;
}

export interface RoleOptions extends MatchOptions {
  name?: string | RegExp;
}

export interface Selector extends RoleOptions {
  /** Exact Device Bot resourceId, such as an Android resource ID or a Flutter Semantics identifier. */
  testId?: string;
  text?: string | RegExp;
  role?: Role;
  focused?: boolean;
}

export interface TimeoutOptions {
  /** Milliseconds. Use 0 to disable the overall wait deadline. */
  timeout?: number;
}

export interface ClickOptions extends TimeoutOptions {
  /** Clip pointer targeting to these native screen bounds. */
  within?: Bounds;
}

export interface FillOptions extends TimeoutOptions {
  /** Wait for the driver to report the exact editor value. Use for readable editors. */
  verify?: boolean;
}

export interface DeviceOptions {
  source?: ElementSource;
  /** Default timeout for locator actions and waitFor, in milliseconds. */
  actionTimeout?: number;
}

export interface ElementQuery {
  filter?: string;
  elementType?: ElementType;
  source?: ElementSource;
  maxResults?: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface WebViewport {
  width: number;
  height: number;
  contentWidth: number;
  contentHeight: number;
}

export type Gesture =
  | { gesture?: 'tap' | 'double_tap' }
  | { gesture: 'long_press'; durationMs?: number };

export interface ScreenshotOptions {
  path?: string;
  annotateElements?: boolean;
  appId?: string;
  displayId?: string;
}

export interface ScreenRecording {
  /** Opaque identifier for use with the DeviceBot session that finalized this recording. */
  recordingId: string;
}

export type ImeAction = 'next' | 'done' | 'go' | 'search' | 'send';
