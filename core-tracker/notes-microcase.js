/* ============================================================
   Core Tracker microcase "Прикрепление заметок к задачам"
   Refreshes User Flow geometry when the case tab becomes visible.
   User Flow implementation itself is not modified.
   ============================================================ */

(() => {
  "use strict";

  const refreshFlows = () => {
    if (window.UserFlow) window.UserFlow.refresh();
  };

  const init = () => {
    if (window.UserFlow) window.UserFlow.init();
    refreshFlows();

    const panel = document.getElementById("case-panel-notes");
    if (panel && "MutationObserver" in window) {
      const observer = new MutationObserver(() => {
        window.requestAnimationFrame(refreshFlows);
      });
      observer.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    }
    window.addEventListener("load", () => window.requestAnimationFrame(refreshFlows));
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
