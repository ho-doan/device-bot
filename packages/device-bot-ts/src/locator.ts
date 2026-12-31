import { setTimeout as delay } from 'node:timers/promises';

import type { Device } from './index.js';
import { DeviceBotError, DeviceBotRequestTimeoutError, DeviceBotToolError } from './transport.js';
import type {
  Bounds, ClickOptions, ElementSource, ElementType, FillOptions, Gesture, Role, Selector, TimeoutOptions, UIElement,
} from './types.js';

const roleTypes: Partial<Record<Role, ElementType>> = {
  textbox: 'textField',
  button: 'button',
  link: 'link',
  text: 'staticText',
  checkbox: 'checkBox',
  switch: 'switch',
  img: 'image',
  radio: 'radio',
  slider: 'slider',
};

const snapshotLimit = 100;
type LocatorState = 'attached' | 'detached' | 'visible' | 'hidden';

export class LocatorTimeoutError extends DeviceBotError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'LocatorTimeoutError';
  }
}

export function hasVisibleBounds(element: UIElement): boolean {
  const { left, top, right, bottom } = element.bounds;
  return right > left && bottom > top;
}

function matches(actual: string | null | undefined, expected: string | RegExp, exact = false): boolean {
  if (actual == null) return false;
  if (expected instanceof RegExp) return new RegExp(expected).test(actual);
  return exact ? actual === expected : actual.toLowerCase().includes(expected.toLowerCase());
}

function matchesRole(element: UIElement, role: Role): boolean {
  const type = roleTypes[role];
  if (type) return element.elementType === type;
  if (role === 'heading') return /^(h[1-6]|(?:ax)?heading)$/i.test(element.className);
  return /^(?:ax)?(?:alert)?dialog$/i.test(element.className);
}

function deadlineFor(timeout: number): number {
  if (!Number.isFinite(timeout) || timeout < 0) throw new RangeError('timeout must be non-negative and finite');
  return timeout === 0 ? Infinity : performance.now() + timeout;
}

function remaining(deadline: number): number | undefined {
  if (deadline === Infinity) return undefined;
  const budget = Math.ceil(deadline - performance.now());
  if (budget <= 0) throw new LocatorTimeoutError('Locator deadline expired');
  return budget;
}

export class Locator {
  readonly #selector: Readonly<Selector>;

  constructor(private readonly device: Device, selector: Selector, private readonly position?: number) {
    this.#selector = Object.freeze({ ...selector });
  }

  toString(): string {
    const fields = JSON.stringify(this.#selector, (_, value: unknown) =>
      value instanceof RegExp ? value.toString() : value);
    return `device ${this.device.id} locator(${fields})${this.position === undefined ? '' : `.nth(${this.position})`}`;
  }

  /** Select a zero-based match in the current tree. Negative indexes count from the end. */
  nth(index: number): Locator {
    if (!Number.isSafeInteger(index)) throw new RangeError('Locator index must be an integer');
    return new Locator(this.device, this.#selector, index);
  }

  first(): Locator {
    return this.nth(0);
  }

  last(): Locator {
    return this.nth(-1);
  }

  async #query(source: Exclude<ElementSource, 'auto'>, deadline: number): Promise<UIElement[]> {
    const { testId, text, role, name, exact, focused } = this.#selector;
    const hint = testId ?? text ?? name;
    const filter = typeof hint === 'string' && hint.trim() ? hint : undefined;
    const elements = await this.device.elements({
      source,
      maxResults: snapshotLimit,
      ...(filter ? { filter } : {}),
      ...(role && roleTypes[role] ? { elementType: roleTypes[role] } : {}),
    }, remaining(deadline));
    if (elements.length >= snapshotLimit) {
      throw new DeviceBotError(`${this} reached the ${snapshotLimit}-element query limit. Narrow the locator.`);
    }
    return elements.filter(element =>
      (testId === undefined || element.resourceId === testId) &&
      (role === undefined || matchesRole(element, role)) &&
      (text === undefined || [element.text, element.contentDescription].some(label => matches(label, text, exact))) &&
      (name === undefined || matches(element.contentDescription || element.text, name, exact)) &&
      (focused === undefined || element.focused === focused),
    );
  }

  async #resolve(deadline: number): Promise<UIElement[]> {
    const source = this.device.source;
    let found = await this.#query(source === 'auto' ? 'native' : source, deadline);
    if (source === 'auto' && found.length === 0) {
      found = await this.#query('flutter', deadline);
    }
    if (this.position === undefined) return found;
    const element = found.at(this.position);
    return element ? [element] : [];
  }

  async count(): Promise<number> {
    return (await this.#resolve(Infinity)).length;
  }

  #single(elements: UIElement[]): UIElement | undefined {
    if (elements.length > 1) {
      throw new DeviceBotError(`${this} matched ${elements.length} elements. Narrow the locator or use nth().`);
    }
    return elements[0];
  }

  async isVisible(): Promise<boolean> {
    const element = this.#single(await this.#resolve(Infinity));
    return element !== undefined && hasVisibleBounds(element);
  }

  async boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null> {
    const element = this.#single(await this.#resolve(Infinity));
    if (!element || !hasVisibleBounds(element)) return null;
    const { left, top, right, bottom } = element.bounds;
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  /** Wait for the value of a single editor. An empty string is observable. */
  async inputValue({ timeout = this.device.actionTimeout }: TimeoutOptions = {}): Promise<string> {
    return this.#until(elements => {
      const value = this.#single(elements)?.value;
      return typeof value === 'string' ? value : undefined;
    }, 'to expose its editor value', deadlineFor(timeout));
  }

  /** Poll fresh snapshots until the condition holds. */
  async waitForMatch(
    condition: (elements: UIElement[]) => boolean,
    description: string,
    timeout = this.device.actionTimeout,
  ): Promise<void> {
    await this.#until(elements => condition(elements) ? true : undefined, description, deadlineFor(timeout));
  }

  async waitFor({ state = 'visible', timeout }: TimeoutOptions & { state?: LocatorState } = {}): Promise<void> {
    await this.waitForMatch(elements => {
      const element = this.#single(elements);
      if (state === 'attached') return element !== undefined;
      if (state === 'detached') return element === undefined;
      const visible = element !== undefined && hasVisibleBounds(element);
      return state === 'visible' ? visible : !visible;
    }, `to be ${state}`, timeout);
  }

  async #until<T>(
    check: (elements: UIElement[]) => T | undefined,
    description: string,
    deadline: number,
  ): Promise<T> {
    let observation = 'no snapshot received';
    let lastError: DeviceBotError | undefined;
    do {
      try {
        const elements = await this.#resolve(deadline);
        lastError = undefined;
        observation = `last match count: ${elements.length}`;
        const result = check(elements);
        if (result !== undefined) return result;
      } catch (error) {
        if (error instanceof LocatorTimeoutError) break;
        if (error instanceof DeviceBotRequestTimeoutError && performance.now() >= deadline - 1) {
          lastError = error;
          break;
        }
        // The Chrome driver can time out while Flutter starts publishing its semantic tree.
        if (!(error instanceof DeviceBotToolError) || error.tool !== 'mobile_list_elements_on_screen' ||
            !error.detail.includes('Flutter Web accessibility did not become ready within ')) throw error;
        lastError = error;
        observation = 'waiting for Flutter Web accessibility';
      }
      const wait = Math.min(200, deadline - performance.now());
      if (wait <= 0) break;
      await delay(wait);
    } while (performance.now() < deadline);
    throw new LocatorTimeoutError(
      `Timed out waiting for ${this} ${description} (${observation})`,
      { cause: lastError },
    );
  }

  async #actionable(deadline: number, within?: Bounds): Promise<UIElement> {
    return this.#until(elements => {
      const element = this.#single(elements);
      if (!element?.enabled) return undefined;
      if (!within) return hasVisibleBounds(element) ? element : undefined;
      if (element.webContext) throw new DeviceBotError('Click bounds require native screen coordinates');
      const clipped = { ...element, bounds: {
        left: Math.max(element.bounds.left, within.left),
        top: Math.max(element.bounds.top, within.top),
        right: Math.min(element.bounds.right, within.right),
        bottom: Math.min(element.bounds.bottom, within.bottom),
      } };
      return hasVisibleBounds(clipped) ? clipped : undefined;
    }, within ? 'to be visible and enabled within the click bounds' : 'to be visible and enabled', deadline);
  }

  async #tap(element: UIElement, options: Gesture, deadline: number): Promise<void> {
    const { left, top, right, bottom } = element.bounds;
    await this.device.tap(
      { x: (left + right) / 2, y: (top + bottom) / 2 },
      { ...options, webContext: element.webContext },
      remaining(deadline),
    );
  }

  async click({ timeout, within }: ClickOptions = {}): Promise<void> {
    if (within && (![within.left, within.top, within.right, within.bottom].every(Number.isFinite) ||
        within.right <= within.left || within.bottom <= within.top)) {
      throw new RangeError('Click bounds must contain a finite screen area');
    }
    const deadline = deadlineFor(timeout ?? this.device.actionTimeout);
    await this.#tap(await this.#actionable(deadline, within), {}, deadline);
  }

  async dblclick({ timeout }: TimeoutOptions = {}): Promise<void> {
    const deadline = deadlineFor(timeout ?? this.device.actionTimeout);
    await this.#tap(await this.#actionable(deadline), { gesture: 'double_tap' }, deadline);
  }

  async longPress({ timeout, durationMs }: TimeoutOptions & { durationMs?: number } = {}): Promise<void> {
    const deadline = deadlineFor(timeout ?? this.device.actionTimeout);
    await this.#tap(await this.#actionable(deadline), { gesture: 'long_press', durationMs }, deadline);
  }

  async #focusEditor(element: UIElement, deadline: number, retap = false): Promise<UIElement> {
    if (element.focused && !retap) return element;
    await this.#tap(element, {}, deadline);
    if (element.focused === undefined) return element;
    return this.#until(elements => {
      const current = this.#single(elements);
      return current?.focused && current.enabled ? current : undefined;
    }, 'to receive editor focus', deadline);
  }

  async fill(text: string, { timeout, verify = false }: FillOptions = {}): Promise<void> {
    const deadline = deadlineFor(timeout ?? this.device.actionTimeout);
    const element = await this.#actionable(deadline);
    if (element.elementType !== 'textField') {
      throw new DeviceBotError(`${this} must match a text field to use fill().`);
    }
    let focused = await this.#focusEditor(element, deadline);
    try {
      await this.device.clearText(focused.webContext, remaining(deadline));
    } catch (error) {
      if (!(error instanceof DeviceBotToolError) || error.tool !== 'mobile_type_keys' ||
          error.detail !== 'invalid input: Focus an editable field before clearing text') throw error;
      // Chrome rejects this before editing if focus changed since the snapshot.
      focused = await this.#focusEditor(await this.#actionable(deadline), deadline, true);
      await this.device.clearText(focused.webContext, remaining(deadline));
    }
    if (text !== '') {
      // Clearing can rebuild an editor and invalidate its accessibility handle.
      const target = focused.focused === undefined
        ? focused
        : await this.#focusEditor(await this.#actionable(deadline), deadline);
      await this.device.typeText(text, target.webContext, remaining(deadline));
    }
    if (verify) {
      await this.#until(elements => this.#single(elements)?.value === text ? true : undefined,
        'to report the exact editor value after fill', deadline);
    }
  }
}
