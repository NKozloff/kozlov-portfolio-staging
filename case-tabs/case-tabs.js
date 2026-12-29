/* ============================================================
   CaseTabs runtime
   ARIA tabs with one visible article, keyboard navigation and
   scroll-to-article positioning below the sticky navigation bar.
   No dependencies.
   ============================================================ */

(() => {
  "use strict";

  const ROOT_SELECTOR = "[data-case-tabs]";
  const initialized = new WeakSet();
  const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  function initCaseTabs(root) {
    if (initialized.has(root)) return;
    const tablist = root.querySelector('[role="tablist"]');
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    if (!tablist || !tabs.length) return;

    const panels = tabs.map((tab) => {
      const controls = tab.getAttribute("aria-controls");
      return controls ? document.getElementById(controls) : null;
    });
    if (panels.some((panel) => !panel)) return;

    initialized.add(root);
    const nav = root.querySelector(".case-tabs__nav");
    const navHeight = () => (nav ? nav.getBoundingClientRect().height : 0);
    const articleStart = (panel) => panel.querySelector(".case-section") || panel;

    let activeIndex = Math.max(
      0,
      tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true")
    );

    const scrollToPanel = (panel, behavior = reduceMotionQuery.matches ? "auto" : "smooth") => {
      const targetTop =
        articleStart(panel).getBoundingClientRect().top + window.scrollY - navHeight();
      window.scrollTo({ top: Math.max(0, targetTop), behavior });
    };

    const activate = (index, { focus = false, scroll = false } = {}) => {
      activeIndex = index;
      tabs.forEach((tab, tabIndex) => {
        const selected = tabIndex === activeIndex;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
        panels[tabIndex].hidden = !selected;
      });

      if (focus) tabs[activeIndex].focus();
      if (scroll) scrollToPanel(panels[activeIndex]);
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => {
        activate(index, { scroll: true });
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
      activate(nextIndex, { focus: true, scroll: true });
    });

    /* Deep links: open the panel that contains the requested section. */
    const hash = window.location.hash ? decodeURIComponent(window.location.hash.slice(1)) : "";
    let initialIndex = activeIndex;
    let initialTarget = null;
    if (hash) {
      const target = document.getElementById(hash);
      if (target) {
        const panelIndex = panels.findIndex(
          (panel) => panel === target || panel.contains(target)
        );
        if (panelIndex !== -1) {
          initialIndex = panelIndex;
          initialTarget = target;
        }
      }
    }

    activate(initialIndex);

    if (initialTarget) {
      window.requestAnimationFrame(() => {
        const targetTop =
          initialTarget.getBoundingClientRect().top + window.scrollY - navHeight();
        window.scrollTo({ top: Math.max(0, targetTop), behavior: "auto" });
      });
    }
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
