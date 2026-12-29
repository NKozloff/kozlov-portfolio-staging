/* ============================================================
   Core Tracker microcase "Прикрепление заметок к задачам"
   Places node captions under the problem cards inside the
   User Flow stage and refreshes geometry when the tab is shown.
   ============================================================ */

(() => {
  "use strict";

  const refreshFlows = () => {
    if (window.UserFlow) window.UserFlow.refresh();
  };

  const positionCaptions = () => {
    const panel = document.getElementById("case-panel-notes");
    if (!panel) return;

    panel.querySelectorAll("[data-notes-flow]").forEach((flow) => {
      const stage = flow.querySelector(".uf-flow__stage");
      if (!stage) return;
      const flowStyles = window.getComputedStyle(flow);
      const gap = parseFloat(flowStyles.getPropertyValue("--uf-label-gap")) || 8;
      const captions = [...flow.querySelectorAll("[data-notes-caption-for]")];

      captions.forEach((caption) => {
        if (caption.parentElement !== stage) stage.appendChild(caption);
      });

      const captionData = captions.map((caption) => {
        const nodeId = caption.dataset.notesCaptionFor;
        const node = stage.querySelector(`.uf-node[data-uf-node="${nodeId}"]`);
        if (!node) return null;
        const nodeRect = node.getBoundingClientRect();
        const captionRect = caption.getBoundingClientRect();
        return { caption, nodeRect, captionRect };
      }).filter(Boolean);

      if (captionData.length) {
        const stageRect = stage.getBoundingClientRect();
        const currentPadding = parseFloat(window.getComputedStyle(stage).paddingBottom) || 0;
        const contentBottom = stageRect.bottom - currentPadding;
        const captionBottom = Math.max(...captionData.map(({ nodeRect, captionRect }) => (
          nodeRect.bottom + gap + captionRect.height
        )));
        const requiredPadding = Math.max(0, captionBottom - contentBottom);
        if (requiredPadding > 0) {
          stage.style.setProperty("--notes-caption-space", `${requiredPadding}px`);
        }
      }

      const stageRect = stage.getBoundingClientRect();
      captionData.forEach(({ caption, nodeRect, captionRect }) => {
        const nodeLeft = nodeRect.left - stageRect.left;
        let left = nodeLeft + (nodeRect.width - captionRect.width) / 2;
        if (Number.isFinite(stageRect.width) && stageRect.width > 0) {
          left = Math.max(0, Math.min(stageRect.width - captionRect.width, left));
        }
        const top = (nodeRect.bottom - stageRect.top) + gap;
        caption.style.left = `${Math.round(left * 1000) / 1000}px`;
        caption.style.top = `${Math.round(top * 1000) / 1000}px`;
      });
    });
  };

  const scheduleCaptionUpdate = () => {
    window.requestAnimationFrame(() => {
      positionCaptions();
    });
  };

  const refreshNotes = () => {
    refreshFlows();
    scheduleCaptionUpdate();
    window.requestAnimationFrame(scheduleCaptionUpdate);
  };

  const init = () => {
    if (window.UserFlow) window.UserFlow.init();
    const panel = document.getElementById("case-panel-notes");
    if (!panel) return;

    positionCaptions();

    if ("MutationObserver" in window) {
      const panelObserver = new MutationObserver(() => {
        if (!panel.hidden) refreshNotes();
      });
      panelObserver.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    }

    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(scheduleCaptionUpdate);
      panel.querySelectorAll(".notes-flow, .notes-flow .uf-flow__stage, .notes-flow .uf-node").forEach((element) => {
        observer.observe(element);
      });
    }

    window.addEventListener("resize", scheduleCaptionUpdate, { passive: true });
    window.addEventListener("load", refreshNotes);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(refreshNotes);
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
