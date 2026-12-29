/* ============================================================
   Core Tracker microcase "−43% кликов при создании задач"
   Enriches the Scheme 01 group node with the nested task tree
   and refreshes User Flow geometry when the tab becomes visible.
   User Flow implementation itself is not modified.
   ============================================================ */

(() => {
  "use strict";

  const enhanceScheme01 = () => {
    const figure = document.querySelector('[data-clicks-diagram="scheme01"]');
    if (!figure) return;
    const groupNode = figure.querySelector('[data-uf-node="scenario-group"]');
    const label = groupNode && groupNode.querySelector(".uf-node__label");
    if (!groupNode || !label || groupNode.dataset.enhanced === "true") return;

    label.innerHTML = `
      <span class="clicks-group-node__title">Создание связки из задач</span>
      <span class="clicks-group-node__subtitle">Task Tracker</span>
      <ul class="clicks-tree">
        <li class="clicks-tree__item">
          <span class="clicks-tree__label">Задача</span>
          <ul class="clicks-tree__children">
            <li class="clicks-tree__item"><span class="clicks-tree__label">Связанная задача</span></li>
            <li class="clicks-tree__item"><span class="clicks-tree__label">Связанная задача</span></li>
            <li class="clicks-tree__item"><span class="clicks-tree__label">Связанная задача</span></li>
          </ul>
        </li>
      </ul>
    `;
    groupNode.classList.add("clicks-flow__group-node");
    groupNode.dataset.enhanced = "true";
  };

  const refreshFlows = () => {
    if (window.UserFlow) window.UserFlow.refresh();
  };

  const init = () => {
    if (window.UserFlow) window.UserFlow.init();
    enhanceScheme01();
    refreshFlows();

    const panel = document.getElementById("case-panel-clicks");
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
