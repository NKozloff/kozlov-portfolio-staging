/* ============================================================
   CaseTabs runtime
   ARIA tabs with one visible article and keyboard navigation.
   Switching tabs swaps the case body content in place without
   changing the page scroll position. No dependencies.
   ============================================================ */

(() => {
  "use strict";

  const ROOT_SELECTOR = "[data-case-tabs]";
  const initialized = new WeakSet();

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
