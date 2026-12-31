// Runs the Blood of every edit on one page. Many sites forbid WebAssembly inside their own pages, so it
// runs here, in a hidden frame that belongs to the extension. An edit gets text and gives back text: it
// has no imports, so it can't reach the page, the internet or this frame.
const INIT = 0, READ = 10; // blood-web's own codes for `bw_call`.
const loaded = new Map();

class Edit {
  constructor(exports) {
    this.blood = exports;
    this.rooms = { in: [0, 0], out: [0, 0] };
    exports.__wasm_call_ctors?.();
  }

  /** Where `size` bytes fit. Kept between calls. */
  room(side, size) {
    const [at, had] = this.rooms[side];
    if (had >= size) return at;
    if (had) this.blood.blood_free(at, had);
    const now = Math.max(size * 2, 1 << 16);
    return (this.rooms[side] = [this.blood.blood_alloc(now, 16) >>> 0, now])[0];
  }

  /** `step(at, length, out, room)` says how much it wrote, or how much it would have. `again` asks once more. */
  exchange(input, step, again = step) {
    const at = this.room("in", input.length);
    new Uint8Array(this.blood.memory.buffer).set(input, at);
    let size = Number(step(at, input.length, this.room("out", 1), this.rooms.out[1]));
    if (size > this.rooms.out[1]) {
      this.room("out", size);
      size = Number(again(at, input.length, ...this.rooms.out));
    }
    return new Uint8Array(this.blood.memory.buffer, this.rooms.out[0], size).slice();
  }

  call(input) {
    return this.exchange(input, (at, length, out, room) => this.blood.edit_call(at, length, out, room) >>> 0);
  }

  bw(op, arg, input) {
    this.app ??= this.blood.bw_call(INIT, 0n, 0, 0, 0, 0, 0);
    const ask = (code) => (at, length, out, room) => this.blood.bw_call(code, this.app, arg, at, code === READ ? 0 : length, out, room);
    return this.exchange(input, ask(op), ask(READ));
  }
}

const load = async (file) => {
  const { instance } = await WebAssembly.instantiateStreaming(fetch(file, { cache: "no-store" }), {});
  return new Edit(instance.exports);
};

addEventListener("message", async ({ data, ports: [port] }) => {
  // Any page can put this frame in itself. Only page.js knows the word, and it only ever asks for edits.
  const { secret } = await chrome.storage.local.get("secret");
  if (!secret || data !== secret) return;
  port.onmessage = async ({ data: [id, file, what, ...args] }) => {
    try {
      if (!/^edits\/[a-z][a-z0-9_]*\.wasm\?\d+$/.test(file)) throw new Error("That isn't an edit.");
      if (what === "drop") return loaded.delete(file);
      if (!loaded.has(file)) loaded.set(file, load(file));
      port.postMessage([id, true, (await loaded.get(file))[what](...args)]);
    } catch (error) {
      loaded.delete(file); // A crash leaves its memory in any state, so the next call starts clean.
      port.postMessage([id, false, String(error?.message ?? error)]);
    }
  };
}, { once: true });
