// The products after VestaNabu take turns. Each visit moves them round by one,
// so every brand has its turn first, and the two cards of a pair swap sides
// as the turns go round. A pair stays together: its cards were matched to
// stand the same height. A first visit starts at a random turn, so first
// impressions are shared too. Runs first, before reveals measure the page,
// and never throws: without it the products stay in their written order.
(function takeTurns() {
  try {
    const grid = document.querySelector(".product-grid[data-turns]");
    if (!grid) return;

    // A wide card on its own, or a pair together, in written order.
    const units = new Map();
    grid.querySelectorAll(":scope > [data-turn]").forEach((card) => {
      const key = card.dataset.turn;
      units.set(key, [...(units.get(key) || []), card]);
    });
    const groups = [...units.values()];
    const pairs = groups.filter((cards) => cards.length === 2).length;
    const turns = groups.length * 2 ** pairs;
    if (turns < 2) return;

    const KEY = "vn-products-turn";
    let turn;
    try {
      const last = Number.parseInt(localStorage.getItem(KEY), 10);
      turn = Number.isInteger(last) ? (last + 1) % turns : Math.floor(Math.random() * turns);
      localStorage.setItem(KEY, String(turn));
    } catch {
      turn = Math.floor(Math.random() * turns);
    }

    // The low part of the turn picks who goes first; the rest says which
    // pairs have swapped sides, one bit per pair.
    const first = turn % groups.length;
    let swaps = Math.floor(turn / groups.length);
    const order = [...groups.slice(first), ...groups.slice(0, first)].map((cards) => {
      if (cards.length !== 2) return cards;
      const swapped = swaps % 2 === 1;
      swaps = Math.floor(swaps / 2);
      return swapped ? [...cards].reverse() : cards;
    });

    grid.append(...order.flat());
  } catch {
    // Leave the written order.
  }
})();

// Entrance reveals and header state. Kept in its own block so a failure here
// can never stop the contact form from working, or the reverse.
(function motion() {
  // Signals the head failsafe that motion is in control.
  window.__vnMotion = true;

  const reveals = document.querySelectorAll(".reveal");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const show = (el) => el.classList.add("is-visible");

  // Reveals still waiting for the observer. The scroll handler sweeps this as
  // a backstop, so content can never be stranded invisible if the observer
  // fails to deliver.
  let pending = [];
  let sweepReveals = () => {};

  // No observer support, or the visitor asked for less motion: show everything.
  if (!("IntersectionObserver" in window) || reduceMotion) {
    reveals.forEach(show);
  } else {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          show(entry.target);
          observer.unobserve(entry.target);
          pending = pending.filter((el) => el !== entry.target);
        });
      },
      { threshold: 0, rootMargin: "0px 0px -10% 0px" },
    );

    // Anything already within the first screen is revealed immediately. The
    // observer's bottom margin would otherwise leave content near the fold
    // waiting for a scroll that may never come - which once hid the hero CTA.
    reveals.forEach((el) => {
      if (el.getBoundingClientRect().top < window.innerHeight) {
        show(el);
      } else {
        pending.push(el);
        observer.observe(el);
      }
    });

    sweepReveals = () => {
      if (!pending.length) return;
      pending = pending.filter((el) => {
        if (el.getBoundingClientRect().top >= window.innerHeight) return true;
        show(el);
        observer.unobserve(el);
        return false;
      });
    };
  }

  // One rAF-throttled scroll handler drives the header state and the progress
  // hairline, so scrolling never does layout work twice.
  const header = document.querySelector("[data-header]");
  const progress = document.querySelector("[data-progress]");
  let ticking = false;

  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = window.scrollY;
      if (header) header.classList.toggle("is-stuck", y > 8);
      if (progress) {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        progress.style.setProperty("--p", max > 0 ? Math.min(y / max, 1).toFixed(4) : "0");
      }
      sweepReveals();
      ticking = false;
    });
  };

  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });

  // Navigation reflects the section currently being read. A narrow band across
  // the middle of the viewport decides which section is current.
  const sections = document.querySelectorAll("[data-section]");
  const navLinks = document.querySelectorAll(".site-nav a[data-spy]");

  if (sections.length && navLinks.length && "IntersectionObserver" in window) {
    const spy = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const current = entry.target.getAttribute("data-section");
          navLinks.forEach((link) => {
            link.classList.toggle("is-current", link.getAttribute("data-spy") === current);
          });
        });
      },
      { threshold: 0, rootMargin: "-45% 0px -50% 0px" },
    );
    sections.forEach((section) => spy.observe(section));
  }
})();

// Monaidea's shops, kept current from the same feed its own home page reads.
// The shops written in index.html keep their words; a shop opened since is
// added, one taken down leaves, and each shows how many tools it has. Without
// the feed the list stays as written. Its own block, like the others.
(function monaideaShops() {
  const list = document.querySelector(".lineup[data-live]");
  if (!list || !window.fetch) return;

  // Tiles the card shows before the rest fold into one "more" tile.
  const LIMIT = 6;
  const ALL_SHOPS = "https://shops.monaidea.com/";

  // Only Monaidea's own https addresses, so a bad entry in the feed can never
  // send a visitor anywhere else.
  const isMonaidea = (address) => {
    try {
      const url = new URL(address);
      return url.protocol === "https:" && (url.hostname === "monaidea.com" || url.hostname.endsWith(".monaidea.com"));
    } catch {
      return false;
    }
  };

  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const toolsIn = (shop) => (Number.isInteger(shop.products) && shop.products > 0 ? shop.products : 0);

  // A tile shaped like the ones written in index.html. Text only ever goes in
  // through textContent.
  const tile = (name, address) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = address;
    link.rel = "noopener";
    const text = document.createElement("span");
    text.className = "lineup-text";
    const label = document.createElement("span");
    label.className = "lineup-name";
    label.textContent = name;
    const meta = document.createElement("span");
    meta.className = "lineup-meta";
    text.append(label, meta);
    link.append(text);
    item.append(link);
    return item;
  };

  fetch(list.dataset.live, { credentials: "omit" })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (!data || !Array.isArray(data.shops)) return;

      const seen = new Set();
      const shops = data.shops.filter((shop) => {
        if (!shop || typeof shop.name !== "string" || !shop.name.trim() || shop.name.length > 60) return false;
        if (typeof shop.address !== "string" || !isMonaidea(shop.address)) return false;
        const address = new URL(shop.address).href;
        if (seen.has(address)) return false;
        seen.add(address);
        return true;
      });
      // An empty or broken feed never empties the card.
      if (!shops.length) return;

      const written = new Map([...list.querySelectorAll("a")].map((a) => [a.href, a.closest("li")]));
      const items = shops.map((shop) => {
        const item = written.get(new URL(shop.address).href) || tile(shop.name.trim(), shop.address);
        const tools = toolsIn(shop);
        item.querySelector(".lineup-meta").textContent = tools ? count(tools, "tool", "tools") : "";
        return item;
      });

      // In the feed's order, which is Monaidea's own. Past the limit, the last
      // tile stands for the rest.
      const shown = items.length > LIMIT ? items.slice(0, LIMIT - 1) : items;
      const rest = items.length - shown.length;
      if (rest) {
        const more = tile(count(rest, "more shop", "more shops"), ALL_SHOPS);
        more.querySelector(".lineup-meta").textContent = "Every shop and what it sells";
        shown.push(more);
      }
      list.replaceChildren(...shown);

      const total = shops.reduce((sum, shop) => sum + toolsIn(shop), 0);
      const tally = document.querySelector("[data-shop-tally]");
      if (tally && total) {
        tally.textContent = `${count(total, "tool", "tools")} in ${count(shops.length, "shop", "shops")} so far.`;
      }
    })
    .catch(() => {});
})();

// Contact form: sends the form to the Worker and shows the result.
const WORKER_URL = "https://vestanabu-contact.sebastiancanevari.workers.dev";

const form = document.getElementById("inquiry");
const status = form.querySelector(".form-status");
const submitButton = form.querySelector("button[type='submit']");

function setStatus(message, state) {
  status.textContent = message;
  status.dataset.state = state;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const data = new FormData(form);
  const payload = {
    name: data.get("name"),
    email: data.get("email"),
    interest: data.get("interest"),
    message: data.get("message"),
    website: data.get("website"),
    turnstileToken: data.get("cf-turnstile-response"),
  };

  if (!payload.name || !payload.email || !payload.message) {
    setStatus("Please fill in your name, email and a message.", "error");
    return;
  }

  submitButton.disabled = true;
  setStatus("Sending...", "pending");

  try {
    const response = await fetch(WORKER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();

    if (response.ok && result.ok) {
      form.reset();
      window.turnstile?.reset();
      setStatus("Thanks! We'll be in touch soon.", "success");
    } else {
      setStatus(result.error || "Something went wrong. Please try again.", "error");
    }
  } catch {
    setStatus("Couldn't reach the server. Please email info@vestanabullc.com.", "error");
  } finally {
    submitButton.disabled = false;
  }
});
