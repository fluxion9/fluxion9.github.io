/* Portfolio — site script (home page, résumé/CV pages and 404). No dependencies. */
(() => {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const storage = (key, value) => {
    try {
      if (value === undefined) return localStorage.getItem(key);
      if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
    } catch (error) { return undefined; }
    return value;
  };

  /* ---------- Light / dark theme ---------- */
  // The page follows the device setting until the visitor picks a theme with the button.
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
  const theme = () => root.dataset.theme || (systemDark.matches ? "dark" : "light");
  const labelThemeButtons = () => $$("[data-theme-toggle]").forEach((button) => {
    button.setAttribute("aria-label", `Switch to ${theme() === "dark" ? "light" : "dark"} mode`);
    button.title = button.getAttribute("aria-label");
  });
  $$("[data-theme-toggle]").forEach((button) => button.addEventListener("click", () => {
    root.dataset.theme = theme() === "dark" ? "light" : "dark";
    storage("theme", root.dataset.theme);
    labelThemeButtons();
  }));
  systemDark.addEventListener?.("change", labelThemeButtons);
  labelThemeButtons();

  /* ---------- Header: background once scrolled, phone menu ---------- */
  const header = $("[data-header]");
  const progressBar = $("[data-scroll-progress]");
  const onScroll = () => {
    header?.classList.toggle("is-scrolled", window.scrollY > 8);
    if (progressBar) {
      const room = document.documentElement.scrollHeight - window.innerHeight;
      progressBar.style.setProperty("--progress", room > 0 ? Math.min(1, window.scrollY / room).toFixed(4) : "0");
    }
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const menuButton = $("[data-menu-toggle]");
  const setMenu = (open) => {
    document.body.classList.toggle("menu-open", open);
    menuButton?.setAttribute("aria-expanded", String(open));
    menuButton?.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  };
  menuButton?.addEventListener("click", () => setMenu(!document.body.classList.contains("menu-open")));
  $("[data-menu]")?.addEventListener("click", (event) => { if (event.target.closest("a")) setMenu(false); });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && document.body.classList.contains("menu-open")) { setMenu(false); menuButton?.focus(); } });
  window.matchMedia("(min-width: 961px)").addEventListener?.("change", (event) => { if (event.matches) setMenu(false); });

  // Highlight the menu link of the section being read.
  const navLinks = $$('.site-nav a[href^="#"]');
  if (navLinks.length && "IntersectionObserver" in window) {
    const byId = new Map(navLinks.map((link) => [link.getAttribute("href").slice(1), link]));
    const spy = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      navLinks.forEach((link) => link.classList.remove("is-active"));
      byId.get(entry.target.id)?.classList.add("is-active");
    }), { rootMargin: "-45% 0px -50% 0px" });
    byId.forEach((_, id) => { const section = document.getElementById(id); if (section) spy.observe(section); });
  }

  /* ---------- Hero: rotating roles ---------- */
  const roles = $("[data-roles]");
  const roleList = (roles?.dataset.roles || "").split("|").filter(Boolean);
  if (roles && roleList.length > 1 && !reduceMotion) {
    let index = 0;
    setInterval(() => {
      roles.classList.add("is-swapping");
      setTimeout(() => {
        index = (index + 1) % roleList.length;
        roles.textContent = roleList[index];
        roles.classList.remove("is-swapping");
      }, 250);
    }, 2800);
  }

  /* ---------- Reveal on scroll ---------- */
  const revealed = $$(".reveal");
  if ("IntersectionObserver" in window && !reduceMotion) {
    const reveal = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const element = entry.target;
      setTimeout(() => element.classList.add("is-visible"), Number(element.dataset.delay || 0));
      reveal.unobserve(element);
    }), { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });
    revealed.forEach((element) => reveal.observe(element));
  } else {
    revealed.forEach((element) => element.classList.add("is-visible"));
  }

  /* ---------- Project filters ---------- */
  const filterButtons = $$("[data-filter]");
  const projectCards = $$("[data-projects] [data-project]");
  filterButtons.forEach((button) => button.addEventListener("click", () => {
    const key = button.dataset.filter;
    filterButtons.forEach((other) => {
      other.classList.toggle("is-active", other === button);
      other.setAttribute("aria-pressed", String(other === button));
    });
    let shown = 0;
    projectCards.forEach((card) => {
      const match = key === "all" || card.dataset.categories.split(" ").includes(key);
      card.hidden = !match;
      if (match) shown++;
    });
    const empty = $("[data-projects-empty]");
    if (empty) empty.hidden = shown > 0;
  }));

  /* ---------- Résumé / CV: print ---------- */
  $$("[data-print]").forEach((button) => button.addEventListener("click", () => window.print()));

  /* ---------- Visit statistics (anonymous, no cookies) ---------- */
  // Sent to the portfolio admin when its address is set (Admin → Analytics → Connect the website):
  // page views, time on page, scroll depth and key actions (résumé downloads, messages, email and
  // social clicks, project interest). Nothing personal is sent. Open any page with ?analytics=off
  // to stop counting your own visits in this browser (?analytics=on to undo).
  const track = (() => {
    const meta = document.querySelector('meta[name="portfolio-analytics"]');
    const endpoint = (meta?.content || "").replace(/\/+$/, "");
    const setting = new URLSearchParams(location.search).get("analytics");
    if (setting === "off") storage("pf-analytics-off", "1");
    if (setting === "on") storage("pf-analytics-off", null);
    // Not when printing the PDFs (opened from disk), when switched off, or in automated browsers.
    if (!endpoint || location.protocol === "file:" || storage("pf-analytics-off") === "1" || navigator.webdriver) return () => {};

    const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    const send = (data) => {
      const body = JSON.stringify(data);
      try { if (navigator.sendBeacon && navigator.sendBeacon(`${endpoint}/e`, new Blob([body], { type: "text/plain" }))) return; } catch (error) { /* use fetch */ }
      fetch(`${endpoint}/e`, { method: "POST", body, keepalive: true, credentials: "omit", headers: { "Content-Type": "text/plain" } }).catch(() => {});
    };

    // A visit ends after 30 minutes without activity.
    let visit = null;
    try { visit = JSON.parse(storage("pf-visit") || "null"); } catch (error) { visit = null; }
    const firstPage = !visit || !visit.id || Date.now() - visit.last > 30 * 60 * 1000;
    if (firstPage) visit = { id: newId(), last: Date.now() };
    const keepVisit = () => { visit.last = Date.now(); storage("pf-visit", JSON.stringify(visit)); };
    keepVisit();
    const seenBefore = storage("pf-seen");
    storage("pf-seen", "1");

    // The page's route ("/resume/") comes from the page itself, so it reports correctly from any
    // host, including a sub-folder (sent as the base).
    const route = meta?.dataset.path || "";
    const here = location.pathname.replace(/\/index\.html$/, "/").replace(/([^/])$/, "$1/");
    const base = route && here.endsWith(route) ? here.slice(0, here.length - route.length) : "";
    const view = newId();
    const query = new URLSearchParams(location.search);
    send({
      t: "v", id: view, s: visit.id, en: firstPage ? 1 : 0,
      n: seenBefore === "1" ? 0 : seenBefore === null ? 1 : -1,
      p: route || location.pathname, b: base, ti: document.title, r: document.referrer,
      u: { source: query.get("utm_source") || "", medium: query.get("utm_medium") || "", campaign: query.get("utm_campaign") || "" },
      w: window.screen?.width || 0, tc: navigator.maxTouchPoints > 0 ? 1 : 0, l: navigator.language || "",
      z: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (error) { return ""; } })(),
      nf: document.getElementById("page-404") ? 1 : 0
    });

    // Time actually spent looking at the page, and how far down it was read.
    let visibleSince = document.visibilityState === "visible" ? Date.now() : 0;
    let visibleMs = 0;
    let deepest = 0;
    let lastSent = "";
    const seconds = () => Math.round((visibleMs + (visibleSince ? Date.now() - visibleSince : 0)) / 1000);
    const measureScroll = () => {
      const room = document.documentElement.scrollHeight - window.innerHeight;
      deepest = Math.max(deepest, room > 0 ? Math.min(100, Math.round((window.scrollY / room) * 100)) : 100);
    };
    window.addEventListener("scroll", measureScroll, { passive: true });
    measureScroll();
    const report = () => {
      const state = `${seconds()}:${deepest}`;
      if (state === lastSent) return;
      lastSent = state;
      send({ t: "p", id: view, d: seconds(), sc: deepest });
      keepVisit();
    };
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        if (visibleSince) visibleMs += Date.now() - visibleSince;
        visibleSince = 0;
        report();
      } else visibleSince = Date.now();
    });
    window.addEventListener("pagehide", report);
    const heartbeat = setInterval(() => {
      if (document.visibilityState === "visible") report();
      if (seconds() > 1800) clearInterval(heartbeat);
    }, 45000);

    const action = (name, label = "", target = "") => send({ t: "e", id: view, n: name, l: String(label).trim().slice(0, 120), x: String(target).slice(0, 200) });
    const label = (element) => (element.getAttribute("aria-label") || element.textContent || "").replace(/\s+/g, " ").trim();

    document.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const download = target.closest("[data-download]");
      if (download) return action("download", download.dataset.download);
      const link = target.closest("a[href]");
      if (!link) {
        const filter = target.closest("[data-filter]");
        if (filter) action("project_filter", filter.textContent);
        return;
      }
      if (link.dataset.social) return action("social", link.dataset.social);
      const project = link.closest("[data-project]");
      if (project && link.dataset.attachment) return action("attachment", project.dataset.project, link.dataset.attachment);
      if (project) return action("project_click", project.dataset.project, link.href);
      let url;
      try { url = new URL(link.href, location.href); } catch (error) { return; }
      if (/(^|\.)wa\.me$|whatsapp\.com$/.test(url.hostname)) action("whatsapp", label(link));
      else if (url.protocol === "tel:") action("call", label(link));
      else if (url.protocol === "mailto:") action("email", label(link));
      else if (/^https?:$/.test(url.protocol) && url.origin !== location.origin) action("outbound", url.hostname.replace(/^www\./, ""), url.href);
      else if (url.hash === "#contact") action("contact_click", label(link));
    }, true);

    // Project cards and page sections count as "seen" after a second at least half in view.
    if ("IntersectionObserver" in window) {
      const timers = new Map();
      const watcher = new IntersectionObserver((entries) => entries.forEach((entry) => {
        const element = entry.target;
        const inView = entry.intersectionRatio >= 0.5 || entry.intersectionRect.height >= window.innerHeight * 0.5;
        clearTimeout(timers.get(element));
        if (!inView) return;
        timers.set(element, setTimeout(() => {
          watcher.unobserve(element);
          if (element.dataset.project) action("project_view", element.dataset.project);
          else action("section_view", element.dataset.section);
        }, 1000));
      }), { threshold: [0, 0.25, 0.5, 0.75, 1] });
      $$("[data-project], [data-section]").forEach((element) => watcher.observe(element));
    }
    return action;
  })();

  /* ---------- Project gallery viewer ---------- */
  // Each project card with a gallery carries its photos and videos as JSON ([data-gallery]);
  // the card's image button opens them in the <dialog data-lightbox>.
  const lightbox = $("[data-lightbox]");
  if (lightbox) {
    const stage = $("[data-lightbox-stage]", lightbox);
    const caption = $("[data-lightbox-caption]", lightbox);
    const count = $("[data-lightbox-count]", lightbox);
    const title = $("[data-lightbox-project]", lightbox);
    const prev = $("[data-lightbox-prev]", lightbox);
    const next = $("[data-lightbox-next]", lightbox);
    let items = [];
    let index = 0;
    let project = "";
    let opener = null;

    const show = (to) => {
      index = (to + items.length) % items.length;
      const item = items[index];
      let media;
      if (item.type === "video") {
        media = document.createElement("video");
        media.controls = true;
        media.playsInline = true;
        media.preload = "metadata";
        if (item.poster) media.poster = item.poster;
        media.src = item.src;
        media.addEventListener("play", () => track("video_play", project, item.caption || `Video ${index + 1}`), { once: true });
      } else {
        media = new Image();
        media.decoding = "async";
        media.alt = item.alt || "";
        media.src = item.src;
      }
      stage.replaceChildren(media);
      caption.textContent = item.caption || "";
      caption.hidden = !item.caption;
      count.textContent = items.length > 1 ? `${index + 1} / ${items.length}` : "";
      prev.hidden = next.hidden = items.length < 2;
    };
    const close = () => { if (lightbox.open) lightbox.close(); };

    document.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest("[data-gallery-open]") : null;
      if (!button) return;
      const group = button.closest("[data-gallery-group], [data-project]");
      const json = group && [...group.querySelectorAll("[data-gallery]")].find((script) => script.closest("[data-gallery-group], [data-project]") === group);
      try { items = JSON.parse(json.textContent); } catch (error) { items = []; }
      if (!items.length) return;
      project = group.dataset.galleryGroup || group.dataset.project || "";
      opener = button;
      title.textContent = project;
      const start = Math.min(items.length - 1, Number(button.dataset.index) || 0);
      show(start);
      if (lightbox.showModal) lightbox.showModal(); else lightbox.setAttribute("open", "");
      track("media_open", project, items[start].caption || "Gallery");
    });
    prev.addEventListener("click", () => show(index - 1));
    next.addEventListener("click", () => show(index + 1));
    $("[data-lightbox-close]", lightbox).addEventListener("click", close);
    // A click on the dark area around the photo closes the viewer.
    lightbox.addEventListener("click", (event) => { if (event.target === lightbox || event.target === stage) close(); });
    lightbox.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft" && items.length > 1) show(index - 1);
      if (event.key === "ArrowRight" && items.length > 1) show(index + 1);
    });
    let touchX = 0;
    stage.addEventListener("touchstart", (event) => { touchX = event.changedTouches[0].screenX; }, { passive: true });
    stage.addEventListener("touchend", (event) => {
      const moved = event.changedTouches[0].screenX - touchX;
      if (Math.abs(moved) > 50 && items.length > 1) show(index + (moved > 0 ? -1 : 1));
    }, { passive: true });
    // Stop any video and return focus to the card when the viewer closes.
    lightbox.addEventListener("close", () => { stage.replaceChildren(); opener?.focus(); });
  }

  /* ---------- Contact form ---------- */
  // Posts to the admin's API (data-endpoint): the message lands in Admin → Messages and is emailed
  // to me. If the API can't be reached, a backup form service (data-fallback) is tried, and as a
  // last resort the visitor's email app opens with the message ready to send (data-mailto).
  const form = $("[data-contact-form]");
  const formStatus = $("[data-form-status]");
  const openedAt = Date.now();
  const setStatus = (message, state) => {
    if (!formStatus) return;
    formStatus.textContent = message;
    formStatus.classList.toggle("is-error", state === "error");
    formStatus.classList.toggle("is-success", state === "success");
    formStatus.classList.toggle("is-pending", state === "pending");
  };
  const postJson = async (url, data) => {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(data), signal: AbortSignal.timeout ? AbortSignal.timeout(75000) : undefined });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error || `HTTP ${response.status}`), { status: response.status, field: body.field });
    return body;
  };
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    form.classList.add("was-validated");
    if (!form.checkValidity()) {
      setStatus("Please add your name, a valid email address and a message.", "error");
      form.querySelector(":invalid")?.focus();
      return;
    }
    const data = Object.fromEntries(new FormData(form));
    if (data._gotcha) return;
    const endpoint = (form.dataset.endpoint || "").trim();
    const fallback = (form.dataset.fallback || "").trim();
    const mailto = (form.dataset.mailto || "").trim();
    const reason = data.reason || "Message";
    const button = form.querySelector("[type=submit]");
    const done = () => {
      track("enquiry", reason);
      form.reset();
      form.classList.remove("was-validated");
      setStatus("Thanks — your message is on its way. I’ll get back to you soon.", "success");
    };
    button.disabled = true;
    setStatus("Sending…", "pending");
    // A sleeping server takes a while to wake: say so instead of looking stuck.
    const slow = setTimeout(() => setStatus("Still sending — waking up the server, this can take up to a minute…", "pending"), 5000);
    try {
      if (endpoint) {
        try {
          await postJson(endpoint, { ...data, elapsed: Date.now() - openedAt, page: location.pathname });
          return done();
        } catch (error) {
          // The visitor's input was rejected: say why and stop.
          if (error.status && error.status < 500 && error.status !== 404) {
            setStatus(error.message, "error");
            if (error.field) form.querySelector(`[name="${error.field}"]`)?.focus();
            return;
          }
          if (!fallback && !mailto) throw error;
        }
      }
      if (fallback) {
        const response = await fetch(fallback, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } });
        if (response.ok) return done();
      }
      if (!mailto) throw new Error("no way to send");
      track("enquiry", reason);
      const subject = `${reason} — ${data.name}`;
      const body = `${data.message}\n\n${data.name}\n${data.email}`;
      window.location.href = `mailto:${mailto}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      setStatus("Your email app should open with your message ready to send.", "success");
    } catch (error) {
      setStatus(`Something went wrong. Please try again${mailto ? ` or email ${mailto}` : ""}.`, "error");
    } finally {
      clearTimeout(slow);
      button.disabled = false;
    }
  });

  /* ---------- Copy a page link ---------- */
  $$("[data-copy-link]").forEach((button) => button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href.split("#")[0]);
      button.classList.add("is-done");
      button.setAttribute("title", "Link copied");
      setTimeout(() => { button.classList.remove("is-done"); button.setAttribute("title", "Copy link"); }, 2000);
      track("copy_link", document.title);
    } catch (error) { /* clipboard not available */ }
  }));

  /* ---------- Journey: an accessible tab list with previous / next and deep links ---------- */
  const timeline = $("[data-timeline]");
  if (timeline) {
    const tabs = $$("[data-tl-tab]", timeline);
    const panels = $$("[data-tl-panel]", timeline);
    const progress = $("[data-tl-progress]", timeline);
    const scroller = $("[data-tl-scroller]", timeline);
    const prev = $("[data-tl-prev]", timeline);
    const next = $("[data-tl-next]", timeline);
    const status = $("[data-tl-status]", timeline);
    let current = 0;
    const yearOf = (index) => tabs[index]?.dataset.year || "";
    const select = (index, { focus = false, scroll = false, source = "" } = {}) => {
      index = Math.max(0, Math.min(tabs.length - 1, index));
      const changed = index !== current;
      current = index;
      tabs.forEach((tab, i) => { tab.setAttribute("aria-selected", String(i === index)); tab.tabIndex = i === index ? 0 : -1; });
      panels.forEach((panel, i) => {
        panel.hidden = i !== index;
        if (i === index && changed) { panel.classList.remove("is-entering"); void panel.offsetWidth; panel.classList.add("is-entering"); }
      });
      if (progress) {
        const tab = tabs[index];
        progress.style.width = `${tab.offsetLeft + tab.offsetWidth / 2}px`;
      }
      if (prev) { prev.disabled = index === 0; $("[data-tl-prev-label]", timeline).textContent = index > 0 ? yearOf(index - 1) : ""; }
      if (next) { next.disabled = index === tabs.length - 1; $("[data-tl-next-label]", timeline).textContent = index < tabs.length - 1 ? yearOf(index + 1) : ""; }
      if (status) status.textContent = `${index + 1} / ${tabs.length}`;
      if (scroller) scroller.scrollTo({ left: tabs[index].offsetLeft - (scroller.clientWidth - tabs[index].offsetWidth) / 2, behavior: reduceMotion ? "auto" : "smooth" });
      if (focus) tabs[index].focus();
      if (scroll) {
        const top = panels[index].getBoundingClientRect().top;
        if (top < 0) window.scrollTo({ top: window.scrollY + top - 200, behavior: reduceMotion ? "auto" : "smooth" });
      }
      if (changed && source) {
        track("timeline_select", yearOf(index), source);
        history.replaceState(null, "", `#${panels[index].id}`);
      }
    };
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => select(i, { source: "rail" }));
      tab.addEventListener("keydown", (event) => {
        const keys = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: tabs.length - 1 };
        if (event.key in keys) { event.preventDefault(); select(keys[event.key], { focus: true, source: "keyboard" }); }
      });
    });
    prev?.addEventListener("click", () => select(current - 1, { scroll: true, source: "previous" }));
    next?.addEventListener("click", () => select(current + 1, { scroll: true, source: "next" }));
    // Deep links: /#journey-2021 opens that year.
    const fromHash = () => {
      const index = panels.findIndex((panel) => `#${panel.id}` === location.hash);
      if (index < 0) return false;
      select(index);
      timeline.scrollIntoView();
      return true;
    };
    if (!fromHash()) select(0);
    window.addEventListener("hashchange", fromHash);
    window.addEventListener("resize", () => select(current), { passive: true });
  }

  /* ---------- Count numbers up when they come into view ---------- */
  const counters = $$("[data-count]").filter((element) => element.dataset.count !== "");
  if (counters.length && "IntersectionObserver" in window && !reduceMotion) {
    const format = new Intl.NumberFormat("en-US");
    const counterObserver = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      counterObserver.unobserve(entry.target);
      const element = entry.target;
      const target = Number(element.dataset.count) || 0;
      const duration = 1400 + Math.min(900, target * 4);
      const start = performance.now();
      const tick = (now) => {
        const t = Math.min(1, (now - start) / duration);
        element.textContent = format.format(Math.round(target * (1 - Math.pow(1 - t, 4))));
        if (t < 1) requestAnimationFrame(tick);
      };
      element.textContent = "0";
      requestAnimationFrame(tick);
    }), { threshold: 0.6 });
    counters.forEach((element) => counterObserver.observe(element));
  }
})();
