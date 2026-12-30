/**
 * A tiny stand-in for the few DOM members the pin code uses, so pin tests run in Vitest's node
 * environment. Test support only: nothing in the app imports it.
 */
export class FakeElement {
  className = "";
  innerHTML = "";
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  readonly style: Record<string, string> & { setProperty(name: string, value: string): void };
  parent: FakeElement | null = null;
  private readonly listeners = new Map<string, Set<() => void>>();

  constructor(readonly tag: string) {
    const props: Record<string, string> = {};
    this.style = Object.assign(props, {
      setProperty(name: string, value: string) {
        props[name] = value;
      },
    });
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  appendChild(child: FakeElement): FakeElement {
    child.parent = this;
    this.children.push(child);
    return child;
  }

  remove(): void {
    const siblings = this.parent?.children;
    if (siblings) siblings.splice(siblings.indexOf(this), 1);
    this.parent = null;
  }

  addEventListener(type: string, handler: () => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(handler);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, handler: () => void): void {
    this.listeners.get(type)?.delete(handler);
  }

  dispatch(type: string): void {
    for (const handler of [...(this.listeners.get(type) ?? [])]) handler();
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

export function fakeDocument(): Document {
  return { createElement: (tag: string) => new FakeElement(tag) } as unknown as Document;
}

export function asFake(element: unknown): FakeElement {
  return element as FakeElement;
}
