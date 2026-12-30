/* ============================================================
   Scroll Reveal runtime
   Reveals logical case-body content groups once on vertical
   scroll with IntersectionObserver, accounting for the sticky
   CaseTabs menu.

   The animation is a global design-system behavior: every
   .case-body (or each .case-tabs__panel for tabbed cases) is
   initialized automatically, and semantic groups are discovered
   from the shared case hierarchy. No per-case script is needed.

   Visual animation parameters live in scroll-reveal.css tokens.
   This file owns behavior configuration only.
   ============================================================ */

(() => {
  "use strict";

  const CONFIG = {
    rootSelector: "[data-scroll-reveal-root]",
    rootAttribute: "data-scroll-reveal-root",
    groupSelector: "[data-scroll-reveal-group]",
    groupAttribute: "data-scroll-reveal-group",
    caseBodySelector: ".case-body",
    tabPanelSelector: ".case-tabs__panel",
    /* Semantic groups discovered automatically inside a case root. */
    groupCandidateSelectors: [
      ".case-section__header",
      "h2.case-heading",
      ".case-section__label",
      "h3.case-subsection-heading",
      ".case-group",
      ".semantic-block",
      ".case-block--prototype-showcase"
    ],
    /* A .case-block without nested structural sections is one atomic
       logical group (used by the legacy/editorial case layouts). */
    atomicBlockSelector: ".case-block",
    atomicBlockBoundarySelector:
      ".case-subsection, .content-group, .case-block, .semantic-block, .case-section__header",
    stickyNavSelector: ".case-tabs__nav",
    threshold: 0.1,
    navUpdateDelay: 120
  };

  const instances = new WeakMap();
  const allInstances = [];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function isElement(node) {
    return Boolean(node && node.nodeType === 1);
  }

  function collectAutoRoots(scope) {
    const roots = new Set();
    const bodies = [];

    if (isElement(scope) && scope.matches(CONFIG.caseBodySelector)) bodies.push(scope);
    if (isElement(scope) && scope.matches(CONFIG.tabPanelSelector)) roots.add(scope);
    if (scope && typeof scope.querySelectorAll === "function") {
      scope.querySelectorAll(CONFIG.rootSelector).forEach((root) => roots.add(root));
      scope.querySelectorAll(CONFIG.caseBodySelector).forEach((body) => {
        roots.add(body);
        bodies.push(body);
      });
    } else if (isElement(scope) && scope.matches(CONFIG.rootSelector)) {
      roots.add(scope);
    }

    bodies.forEach((body) => {
      const panels = [...body.querySelectorAll(CONFIG.tabPanelSelector)];
      if (panels.length) {
        panels.forEach((panel) => roots.add(panel));
      } else {
        roots.add(body);
      }
    });

    /* Never initialize nested roots (for example a tab panel inside its
       own case body); the innermost explicit panel wins. */
    return [...roots].filter((root) => {
      return ![...roots].some((other) => other !== root && root.contains(other));
    });
  }

  function getRoots(scope = document) {
    const roots = new Set();
    if (isElement(scope) && scope.matches(CONFIG.rootSelector)) roots.add(scope);
    if (scope && typeof scope.querySelectorAll === "function") {
      scope.querySelectorAll(CONFIG.rootSelector).forEach((root) => roots.add(root));
    }
    collectAutoRoots(scope).forEach((root) => roots.add(root));
    const list = [...roots];
    return list.filter((root) => {
      return !list.some((other) => other !== root && root.contains(other));
    });
  }

  function collectGroups(root) {
    /* Explicit groups are an optional override; automatic discovery is
       the default for every case body. */
    const explicit = [...root.querySelectorAll(CONFIG.groupSelector)].filter(
      (group) => group !== root
    );
    const candidates = explicit.length
      ? explicit
      : (() => {
          const found = new Set();
          CONFIG.groupCandidateSelectors.forEach((selector) => {
            root.querySelectorAll(selector).forEach((element) => {
              if (element !== root) found.add(element);
            });
          });
          root.querySelectorAll(CONFIG.atomicBlockSelector).forEach((block) => {
            if (!block.querySelector(CONFIG.atomicBlockBoundarySelector)) {
              found.add(block);
            }
          });
          return [...found];
        })();

    /* Reveal only one level: a group nested inside another selected
       group is skipped so effects never stack or compound translation. */
    return candidates
      .filter((group) => {
        return !candidates.some(
          (other) => other !== group && other.contains(group)
        );
      })
      .sort((a, b) => {
        if (a === b) return 0;
        return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
          ? -1
          : 1;
      });
  }

  function findStickyNav(root) {
    const tabs = root.closest("[data-case-tabs]");
    if (tabs) return tabs.querySelector(CONFIG.stickyNavSelector);
    return document.querySelector(CONFIG.stickyNavSelector);
  }

  function getStickyOffset(root) {
    const nav = findStickyNav(root);
    if (!nav) return 0;
    const rect = nav.getBoundingClientRect();
    if (!rect.height) return 0;
    return Math.ceil(rect.height);
  }

  function isRootVisible(root) {
    return !root.hidden && root.getClientRects().length > 0;
  }

  function initRoot(root) {
    if (instances.has(root)) return instances.get(root);

    root.setAttribute(CONFIG.rootAttribute, "");
    const groups = collectGroups(root);
    groups.forEach((group) => group.setAttribute(CONFIG.groupAttribute, ""));

    const state = {
      root,
      groups,
      observer: null,
      navObserver: null,
      panelObserver: null,
      marginTop: 0,
      navTimer: 0,
      scrollFrame: 0
    };
    instances.set(root, state);
    allInstances.push(state);

    if (!groups.length) return state;

    if (reducedMotion.matches || !("IntersectionObserver" in window)) {
      groups.forEach((group) => group.classList.add("is-revealed"));
      return state;
    }

    root.setAttribute("data-scroll-reveal-ready", "");

    const reveal = (group) => {
      if (group.classList.contains("is-revealed")) return;
      group.classList.add("is-revealed");
      if (state.observer) state.observer.unobserve(group);
    };
    state.reveal = reveal;

    const connectObserver = (marginTop) => {
      if (state.observer) state.observer.disconnect();
      state.marginTop = marginTop;
      state.observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) reveal(entry.target);
          });
        },
        {
          root: null,
          rootMargin: `-${marginTop}px 0px 0px 0px`,
          threshold: CONFIG.threshold
        }
      );
      groups.forEach((group) => {
        if (!group.classList.contains("is-revealed")) state.observer.observe(group);
      });
    };

    const sweep = () => {
      if (!isRootVisible(root)) return;
      const navOffset = getStickyOffset(root);
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
      const availableHeight = Math.max(1, viewportHeight - navOffset);
      groups.forEach((group) => {
        if (group.classList.contains("is-revealed")) return;
        const rect = group.getBoundingClientRect();
        if (!rect.width && !rect.height) return;
        // Already scrolled past: reveal once so fast scrolling never leaves
        // previously passed content hidden when scrolling back.
        if (rect.bottom <= navOffset) {
          reveal(group);
          return;
        }
        const visibleHeight = Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, navOffset);
        if (visibleHeight <= 0) return;
        const requiredHeight = Math.min(rect.height, availableHeight) * CONFIG.threshold;
        if (visibleHeight >= Math.max(1, requiredHeight)) reveal(group);
      });
    };
    state.sweep = sweep;

    const scheduleSweep = () => {
      if (state.scrollFrame) return;
      state.scrollFrame = window.requestAnimationFrame(() => {
        state.scrollFrame = 0;
        sweep();
      });
    };

    const updateMargin = () => {
      if (!isRootVisible(root)) return;
      const nextMargin = getStickyOffset(root);
      if (nextMargin === state.marginTop) return;
      connectObserver(nextMargin);
    };

    const initialMargin = getStickyOffset(root);
    connectObserver(initialMargin);

    if ("MutationObserver" in window) {
      const panelObserver = new MutationObserver(() => {
        if (!isRootVisible(root)) return;
        updateMargin();
        // Let the tab paint its initial hidden state first so already-visible
        // groups still play their entrance instead of flashing in.
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(sweep);
        });
      });
      panelObserver.observe(root, { attributes: true, attributeFilter: ["hidden"] });
      state.panelObserver = panelObserver;
    }

    const nav = findStickyNav(root);
    if (nav && "ResizeObserver" in window) {
      const navObserver = new ResizeObserver(() => {
        window.clearTimeout(state.navTimer);
        state.navTimer = window.setTimeout(() => {
          updateMargin();
          scheduleSweep();
        }, CONFIG.navUpdateDelay);
      });
      navObserver.observe(nav);
      state.navObserver = navObserver;
    }

    window.addEventListener("scroll", scheduleSweep, { passive: true });
    window.addEventListener("resize", scheduleSweep, { passive: true });

    if (isRootVisible(root)) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(sweep);
      });
    }

    return state;
  }

  function init(scope = document) {
    getRoots(scope).forEach(initRoot);
  }

  if (reducedMotion.addEventListener) {
    reducedMotion.addEventListener("change", (event) => {
      if (!event.matches) return;
      allInstances.forEach((state) => {
        if (!state.root) return;
        if (state.observer) state.observer.disconnect();
        if (state.navObserver) state.navObserver.disconnect();
        if (state.panelObserver) state.panelObserver.disconnect();
        window.clearTimeout(state.navTimer);
        state.root.removeAttribute("data-scroll-reveal-ready");
        state.groups.forEach((group) => group.classList.add("is-revealed"));
      });
    });
  }

  window.ScrollReveal = { init };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => init(), { once: true });
  } else {
    init();
  }
})();
