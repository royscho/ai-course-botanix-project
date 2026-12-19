import vm from "node:vm";

/**
 * Just enough of a browser to run the report pages in Node: elements, text, tables and select boxes. It draws nothing.
 * It finds script errors, wrong numbers and links without a target. How a page looks has to be checked in a real browser.
 */
class Element {
  tag: string;
  children: (Element | string)[] = [];
  attributes: Record<string, string> = {};
  style: Record<string, string> = {};
  listeners: Record<string, unknown> = {};
  classes = new Set<string>();
  value = "";
  hidden = false;
  disabled = false;
  checked = false;
  scrollTop = 0;
  offsetWidth = 0;
  offsetHeight = 0;
  [key: string]: unknown;
  constructor(tag: string) { this.tag = tag.toLowerCase(); }
  get id() { return this.attributes.id ?? ""; }
  set id(value: string) { this.attributes.id = value; }
  get href() { return this.attributes.href ?? ""; }
  set href(value: string) { this.attributes.href = value; }
  get className() { return [...this.classes].join(" "); }
  set className(value: string) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
  classList = { add: (name: string) => this.classes.add(name), remove: (name: string) => this.classes.delete(name) };
  get textContent(): string { return this.children.map((c) => (typeof c === "string" ? c : c.textContent)).join(""); }
  set textContent(value: unknown) { this.children = value === null || value === "" ? [] : [String(value)]; }
  append(...items: (Element | string)[]) { this.children.push(...items.map((item) => (item instanceof Element ? item : String(item)))); }
  prepend(...items: (Element | string)[]) { this.children.unshift(...items); }
  replaceChildren(...items: (Element | string)[]) { this.children = [...items]; }
  remove() {}
  focus() {}
  scrollIntoView() {}
  add(option: Element) { this.children.push(option); if (this.options.length === 1) this.value = option.value; }
  get options() { return this.all().filter(({ tag }) => tag === "option"); }
  setAttribute(name: string, value: unknown) { this.attributes[name] = String(value); if (name === "class") this.className = String(value); }
  addEventListener(name: string, action: unknown) { this.listeners[name] = action; }
  insertRow() { return this.#child("tr"); }
  insertCell() { return this.#child("td"); }
  createTHead() { return this.#child("thead"); }
  createTBody() { return this.#child("tbody"); }
  get rows() { return this.all().filter(({ tag }) => tag === "tr"); }
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0 }; }
  all(): Element[] { return this.children.flatMap((c) => (c instanceof Element ? [c, ...c.all()] : [])); }
  querySelectorAll(selector: string) { const tags = selector.split(",").map((s) => s.trim().split(/\s+/).at(-1)!); return this.all().filter(({ tag }) => tags.includes(tag)); }
  #child(tag: string) { const child = new Element(tag); this.children.push(child); return child; }
}

export class Page {
  scripts: string[];
  inline: string;
  #byId = new Map<string, Element>();
  #body = new Element("body");
  #context: vm.Context;

  constructor(html: string, name: string) {
    this.scripts = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, src]) => src!);
    this.inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => code!).join("\n");
    for (const [, tag, attributes] of html.replace(/<script>[\s\S]*?<\/script>/g, "").matchAll(/<([a-z0-9]+)([^>]*)>/gi)) {
      const id = /\sid="([^"]+)"/.exec(attributes!)?.[1];
      if (!id) continue;
      const element = new Element(tag!);
      element.id = id;
      element.value = "";
      this.#byId.set(id, element);
      this.#body.append(element);
    }
    const document = {
      getElementById: (id: string) => this.#byId.get(id) ?? this.#body.all().find((e) => e.id === id) ?? null,
      createElement: (tag: string) => new Element(tag), createElementNS: (_: string, tag: string) => new Element(tag),
      querySelectorAll: (selector: string) => this.#body.querySelectorAll(selector), addEventListener() {}, body: this.#body,
    };
    function Option(this: Element, text: string, value: string) { const option = new Element("option"); option.textContent = text; option.value = value; return option; }
    this.#context = vm.createContext({ document, Option, location: { hash: "", pathname: `/reports/${name}` }, history: { replaceState() {} }, addEventListener() {}, innerWidth: 1200, innerHeight: 800, DOMPoint: class {}, URLSearchParams, console });
    // In a browser a script cannot declare these names again. Without this, "const top" would only fail there.
    vm.runInContext('for (const name of ["top", "window", "document", "location"]) Object.defineProperty(globalThis, name, { value: globalThis[name], configurable: false });', this.#context);
  }
  run(code: string) { vm.runInContext(code, this.#context); }
  text = (id?: string) => (id ? this.#byId.get(id)!.textContent : this.#body.textContent);
  links = () => [...new Set(this.#body.all().filter(({ tag, href }) => tag === "a" && href).map(({ href }) => href))];
  has = (id: string) => this.#byId.has(id) || this.#body.all().some((e) => e.id === id);
}
