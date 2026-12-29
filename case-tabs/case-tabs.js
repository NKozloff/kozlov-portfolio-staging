/* ============================================================
   CaseTabs runtime
   ARIA tabs with one visible article and keyboard navigation.
   Switching tabs swaps the case body content in place without
   changing the page scroll position.

   Sticky state drives two visual states:
   - Expanded: before the menu pins to the top of the viewport;
   - Collapsed: while pinned, unless the menu is hovered, focused
     from the keyboard, or tapped on a touch device.
   ============================================================ */

(() => {
  "use strict";

  const ROOT_SELECTOR = "[data-case-tabs]";
  const STICKY_EPSILON = 0.05;
  const initialized = new WeakSet();

  function initCaseTabs(root) {
    if (initialized.has(root)) return;
    const tablist = root.querySelector('[role="tablist"]');
    const nav = root.querySelector(".case-tabs__nav");
    const list = root.querySelector(".case-tabs__list");
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    if (!tablist || !nav || !list || !tabs.length) return;

    const panels = tabs.map((tab) => {
      const controls = tab.getAttribute("aria-controls");
      return controls ? document.getElementById(controls) : null;
    });
    if (panels.some((panel) => !panel)) return;

    initialized.add(root);
    const hoverCapable = window.matchMedia("(hover: hover) and (pointer: fine)");

    let activeIndex = Math.max(
      0,
      tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true")
    );

    const activate = (index, { focus = false } = {}) => {
      activeIndex = index;
      tabs.forEach((tab, tabIndex) => {
        const selected = tabIndex === activeIndex;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
        panels[tabIndex].hidden = !selected;
      });

      if (focus) tabs[activeIndex].focus();
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => {
        activate(index);
      });
    });

    tablist.addEventListener("keydown", (event) => {
      const currentIndex = tabs.indexOf(document.activeElement);
      if (currentIndex === -1) return;

      let nextIndex = null;
      switch (event.key) {
        case "ArrowRight":
          nextIndex = (currentIndex + 1) % tabs.length;
          break;
        case "ArrowLeft":
          nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
          break;
        case "Home":
          nextIndex = 0;
          break;
        case "End":
          nextIndex = tabs.length - 1;
          break;
        default:
          return;
      }

      event.preventDefault();
      activate(nextIndex, { focus: true });
    });

    /* Deep links: open the panel that contains the requested section. */
    const hash = window.location.hash ? decodeURIComponent(window.location.hash.slice(1)) : "";
    let initialIndex = activeIndex;
    if (hash) {
      const target = document.getElementById(hash);
      if (target) {
        const panelIndex = panels.findIndex(
          (panel) => panel === target || panel.contains(target)
        );
        if (panelIndex !== -1) initialIndex = panelIndex;
      }
    }

    activate(initialIndex);

    /* ------------------------------------------------------------
       Expanded / Collapsed state
       ------------------------------------------------------------ */
    let sticky = false;
    let pointerInside = false;
    let keyboardActive = false;
    let touchExpanded = false;
    let currentState = "expanded";
    let lastWidth = 0;
    let measureFrame = 0;
    let scrollFrame = 0;

    const measure = () => {
      const width = list.getBoundingClientRect().width;
      if (!width) return;

      /* Measure natural Expanded height off-layout with a cloned list. */
      const probe = list.cloneNode(true);
      probe.classList.add("case-tabs__list--measure");
      probe.setAttribute("aria-hidden", "true");
      probe.removeAttribute("role");
      probe.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
      probe.querySelectorAll("[role]").forEach((node) => node.removeAttribute("role"));
      probe.querySelectorAll("button").forEach((node) => {
        node.tabIndex = -1;
      });
      probe.style.width = `${width}px`;
      nav.appendChild(probe);
      const expandedHeight = probe.getBoundingClientRect().height;
      probe.remove();

      const tabStyle = getComputedStyle(tabs[0]);
      const label = tabs[0].querySelector(".case-tabs__label");
      const labelStyle = label ? getComputedStyle(label) : tabStyle;
      let lineHeight = parseFloat(labelStyle.lineHeight);
      if (!Number.isFinite(lineHeight)) {
        lineHeight = parseFloat(tabStyle.fontSize) * 1.4;
      }
      const collapsedHeight =
        lineHeight +
        parseFloat(tabStyle.paddingTop) +
        parseFloat(tabStyle.paddingBottom) +
        parseFloat(tabStyle.borderTopWidth) +
        parseFloat(tabStyle.borderBottomWidth);

      if (Number.isFinite(expandedHeight) && expandedHeight > 0) {
        root.style.setProperty("--ct-tab-height-expanded", `${expandedHeight.toFixed(3)}px`);
        root.style.setProperty("--ct-tab-height-collapsed", `${collapsedHeight.toFixed(3)}px`);
        lastWidth = width;
      }
    };

    const desiredState = () => {
      if (!sticky) return "expanded";
      const hovered = pointerInside || (hoverCapable.matches && nav.matches(":hover"));
      return hovered || keyboardActive || touchExpanded ? "expanded" : "collapsed";
    };

    const applyState = () => {
      const next = desiredState();
      if (next === currentState && root.hasAttribute("data-ct-state")) return;
      currentState = next;
      root.setAttribute("data-ct-state", next);
    };

    const updateSticky = () => {
      const nextSticky = nav.getBoundingClientRect().top <= STICKY_EPSILON;
      if (nextSticky !== sticky) {
        sticky = nextSticky;
        root.setAttribute("data-ct-sticky", String(sticky));
        if (!sticky) touchExpanded = false;
      }
      applyState();
    };

    const scheduleUpdate = () => {
      if (scrollFrame) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = 0;
        updateSticky();
      });
    };

    const scheduleMeasure = () => {
      if (measureFrame) return;
      measureFrame = window.requestAnimationFrame(() => {
        measureFrame = 0;
        measure();
        scheduleUpdate();
      });
    };

    nav.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch") return;
      pointerInside = true;
      applyState();
    });

    nav.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "touch") return;
      pointerInside = false;
      applyState();
    });

    root.addEventListener("focusin", (event) => {
      keyboardActive =
        nav.contains(event.target) && event.target.matches(":focus-visible");
      applyState();
    });

    root.addEventListener("focusout", (event) => {
      keyboardActive =
        nav.contains(event.relatedTarget) &&
        Boolean(event.relatedTarget) &&
        event.relatedTarget.matches(":focus-visible");
      applyState();
    });

    root.addEventListener("keydown", (event) => {
      if (!nav.contains(event.target)) return;
      keyboardActive = true;
      applyState();
    });

    /* Touch has no hover: tapping the menu expands the full titles;
       tapping outside collapses it again if the menu is sticky. */
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (event.pointerType === "touch") {
          touchExpanded = nav.contains(event.target);
          keyboardActive = false;
          applyState();
          return;
        }
        if (nav.contains(event.target)) {
          keyboardActive = false;
          applyState();
        }
      },
      { passive: true }
    );

    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });
    window.addEventListener("pageshow", scheduleUpdate);
    window.addEventListener("load", scheduleMeasure);

    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(() => {
        const width = list.getBoundingClientRect().width;
        if (!width || Math.abs(width - lastWidth) < 0.01) return;
        scheduleMeasure();
      });
      observer.observe(list);
    } else {
      window.addEventListener("resize", scheduleMeasure, { passive: true });
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => scheduleMeasure());
    }

    /* First paint: measure before enabling transitions, then pick the state
       that matches the current scroll position (e.g. after a reload). */
    root.setAttribute("data-ct-initializing", "");
    measure();
    if (!lastWidth) lastWidth = list.getBoundingClientRect().width;
    sticky = nav.getBoundingClientRect().top <= STICKY_EPSILON;
    root.setAttribute("data-ct-sticky", String(sticky));
    currentState = desiredState();
    root.setAttribute("data-ct-state", currentState);
    root.setAttribute("data-ct-ready", "");
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        root.removeAttribute("data-ct-initializing");
      });
    });
  }

  function initAll(scope = document) {
    scope.querySelectorAll(ROOT_SELECTOR).forEach(initCaseTabs);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initAll(), { once: true });
  } else {
    initAll();
  }

  window.CaseTabs = { init: initAll };
})();
