/* ============================================================
   User Flow runtime
   Renders declarative flow specs into HTML nodes and SVG connectors.
   No dependencies; connectors are recomputed from live DOM geometry.
   ============================================================ */

(() => {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const FLOW_SELECTOR = "[data-uf-flow]";
  const instances = new WeakMap();
  const ROUTES = new Set(["straight", "curved", "branch", "loop", "vertical"]);
  const SIDES = new Set(["left", "right", "top", "bottom"]);

  const round = (value) => Math.round(value * 1000) / 1000;
  const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

  function normalizeVector(x, y) {
    const length = Math.hypot(x, y);
    if (!Number.isFinite(length) || length < 1e-6) return null;
    return { x: x / length, y: y / length };
  }

  function createSvg(tag, attributes = {}) {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) {
      element.setAttribute(name, String(value));
    }
    return element;
  }

  function toNumber(value, fallback) {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function readToken(styles, name, fallback) {
    return toNumber(styles.getPropertyValue(name), fallback);
  }

  function relativeRect(element, origin) {
    const rect = element.getBoundingClientRect();
    const left = rect.left - origin.left;
    const top = rect.top - origin.top;
    return {
      x: left,
      y: top,
      left,
      top,
      right: left + rect.width,
      bottom: top + rect.height,
      width: rect.width,
      height: rect.height,
      cx: left + rect.width / 2,
      cy: top + rect.height / 2
    };
  }

  /* ------------------------------------------------------------
     Declarative spec normalization
     ------------------------------------------------------------ */
  function normalizeSpec(raw) {
    if (!raw || !Array.isArray(raw.nodes) || raw.nodes.length === 0) {
      throw new Error("User Flow: spec.nodes must be a non-empty array");
    }

    const seenNodeIds = new Set();
    const nodes = raw.nodes.map((node, index) => {
      if (!node || typeof node.id !== "string" || !node.id) {
        throw new Error(`User Flow: node at index ${index} must have a string id`);
      }
      if (seenNodeIds.has(node.id)) {
        throw new Error(`User Flow: duplicate node id "${node.id}"`);
      }
      seenNodeIds.add(node.id);
      const row = Number.isInteger(node.row) ? Math.max(0, node.row) : 0;
      const column = Number.isInteger(node.column) ? Math.max(0, node.column) : index;
      return {
        id: node.id,
        label: String(node.label ?? node.id),
        icon: typeof node.icon === "string" ? node.icon : "",
        row,
        column,
        state: node.state === "error" ? "error" : "",
        error: typeof node.error === "string" ? node.error : ""
      };
    });

    const columns = Math.max(...nodes.map((node) => node.column)) + 1;

    const usedConnectorIds = new Set();
    const connectors = [];
    const rawConnectors = Array.isArray(raw.connectors) ? raw.connectors : [];
    rawConnectors.forEach((rawConnector, index) => {
      if (!rawConnector || !seenNodeIds.has(rawConnector.from) || !seenNodeIds.has(rawConnector.to)) {
        console.warn("User Flow: skipped connector with unknown node", rawConnector);
        return;
      }
      let id = rawConnector.id ? String(rawConnector.id) : `${rawConnector.from}-${rawConnector.to}-${index + 1}`;
      while (usedConnectorIds.has(id)) id += `-${index + 1}`;
      usedConnectorIds.add(id);

      const route = ROUTES.has(rawConnector.route) ? rawConnector.route : "straight";
      const markers = rawConnector.markers === "undirected" ? "undirected" : "directed";
      const variant = rawConnector.variant === "secondary" ? "secondary" : "primary";
      const labelValue = rawConnector.label && typeof rawConnector.label === "object"
        ? rawConnector.label.text
        : rawConnector.label;

      connectors.push({
        id,
        from: rawConnector.from,
        to: rawConnector.to,
        route,
        markers,
        variant,
        side: rawConnector.side === "top" ? "top" : "bottom",
        fromSide: SIDES.has(rawConnector.fromSide) ? rawConnector.fromSide : null,
        toSide: SIDES.has(rawConnector.toSide) ? rawConnector.toSide : null,
        label: typeof labelValue === "string" ? labelValue : ""
      });
    });

    /* Separate labels are optional; connector.label remains the shorthand. */
    if (Array.isArray(raw.labels)) {
      raw.labels.forEach((labelDefinition) => {
        if (!labelDefinition) return;
        const connectorId = labelDefinition.connector ?? labelDefinition.connectorId ?? labelDefinition.for;
        const connector = connectors.find((item) => item.id === connectorId);
        if (connector && typeof labelDefinition.text === "string") {
          connector.label = labelDefinition.text;
        }
      });
    }

    return {
      ariaLabel: typeof raw.ariaLabel === "string" ? raw.ariaLabel : "",
      nodes,
      connectors,
      columns
    };
  }

  /* ------------------------------------------------------------
     DOM construction
     ------------------------------------------------------------ */
  function buildFlow(flow, instance) {
    const { spec } = instance;
    if (instance.observer) {
      instance.observer.disconnect();
      instance.observer = null;
    }

    flow.querySelectorAll(":scope > .uf-flow__stage, :scope > .uf-flow__edges, :scope > .uf-label")
      .forEach((element) => element.remove());

    if (spec.ariaLabel && !flow.hasAttribute("aria-label")) {
      flow.setAttribute("aria-label", spec.ariaLabel);
    }

    const stage = document.createElement("div");
    stage.className = "uf-flow__stage";
    stage.style.setProperty("--uf-flow-columns", String(spec.columns));

    const nodeElements = new Map();
    const nodeItems = new Map();
    for (const node of spec.nodes) {
      const nodeElement = document.createElement("div");
      nodeElement.className = "uf-node";
      nodeElement.dataset.ufNode = node.id;

      if (node.icon) {
        const iconElement = document.createElement("span");
        iconElement.className = "uf-node__icon";
        iconElement.setAttribute("aria-hidden", "true");
        iconElement.innerHTML = node.icon;
        nodeElement.appendChild(iconElement);
      }

      const labelElement = document.createElement("span");
      labelElement.className = "uf-node__label";
      const labelLines = node.label.split("\n");
      labelElement.textContent = labelLines.shift() ?? "";
      if (labelLines.length) {
        labelElement.appendChild(document.createTextNode("\n"));
        const secondaryElement = document.createElement("span");
        secondaryElement.className = "uf-node__label-secondary";
        secondaryElement.textContent = labelLines.join("\n");
        labelElement.appendChild(secondaryElement);
      }
      nodeElement.appendChild(labelElement);

      const isError = node.state === "error";
      const gridItem = isError ? document.createElement("div") : nodeElement;
      gridItem.style.setProperty("--uf-node-column", String(node.column + 1));
      if (isError) {
        gridItem.className = "uf-node-group";
        gridItem.dataset.ufNodeGroup = node.id;
        nodeElement.dataset.state = "error";
        gridItem.appendChild(nodeElement);
        if (node.error) {
          const errorElement = document.createElement("span");
          errorElement.className = "uf-node-error";
          errorElement.textContent = node.error;
          gridItem.appendChild(errorElement);
        }
      }

      stage.appendChild(gridItem);
      nodeElements.set(node.id, nodeElement);
      nodeItems.set(node.id, { card: nodeElement, gridItem });
    }

    const svg = createSvg("svg", {
      class: "uf-flow__edges",
      "aria-hidden": "true",
      focusable: "false"
    });
    flow.append(stage, svg);

    const labelElements = new Map();
    for (const connector of spec.connectors) {
      if (!connector.label) continue;
      const labelElement = document.createElement("span");
      labelElement.className = "uf-label";
      labelElement.dataset.ufLabel = connector.id;
      if (connector.variant === "secondary") {
        labelElement.dataset.variant = "secondary";
      }
      labelElement.textContent = connector.label;
      flow.appendChild(labelElement);
      labelElements.set(connector.id, labelElement);
    }

    instance.stage = stage;
    instance.svg = svg;
    instance.nodeElements = nodeElements;
    instance.nodeItems = nodeItems;
    instance.labelElements = labelElements;

    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(() => scheduleRender(flow));
      observer.observe(flow);
      observer.observe(stage);
      nodeElements.forEach((element) => observer.observe(element));
      instance.observer = observer;
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => scheduleRender(flow));
    }
  }

  /* ------------------------------------------------------------
     Geometry helpers
     ------------------------------------------------------------ */
  function portPoint(rect, side) {
    switch (side) {
      case "left":
        return { x: rect.left, y: rect.cy, nx: -1, ny: 0, side };
      case "top":
        return { x: rect.cx, y: rect.top, nx: 0, ny: -1, side };
      case "bottom":
        return { x: rect.cx, y: rect.bottom, nx: 0, ny: 1, side };
      case "right":
      default:
        return { x: rect.right, y: rect.cy, nx: 1, ny: 0, side: "right" };
    }
  }

  function sampleLine(start, end, step = 6) {
    const length = distance(start, end);
    const count = Math.max(1, Math.ceil(length / step));
    const points = [];
    for (let index = 0; index <= count; index += 1) {
      const t = index / count;
      points.push({
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t
      });
    }
    return points;
  }

  function cubicPoint(start, control1, control2, end, t) {
    const inverse = 1 - t;
    const a = inverse * inverse * inverse;
    const b = 3 * inverse * inverse * t;
    const c = 3 * inverse * t * t;
    const d = t * t * t;
    return {
      x: a * start.x + b * control1.x + c * control2.x + d * end.x,
      y: a * start.y + b * control1.y + c * control2.y + d * end.y
    };
  }

  function dedupePoints(points) {
    return points.filter((point, index) => index === 0 || distance(point, points[index - 1]) > 0.01);
  }

  function roundedPolyline(originalPoints, radius) {
    const points = dedupePoints(originalPoints);
    if (points.length === 0) return null;
    if (points.length === 1) {
      return {
        d: `M ${round(points[0].x)} ${round(points[0].y)}`,
        samples: [points[0]],
        startDir: { x: 1, y: 0 },
        endDir: { x: 1, y: 0 }
      };
    }

    let d = `M ${round(points[0].x)} ${round(points[0].y)}`;
    const samples = [{ x: points[0].x, y: points[0].y }];
    let cursor = points[0];

    for (let index = 1; index < points.length - 1; index += 1) {
      const previous = points[index - 1];
      const corner = points[index];
      const next = points[index + 1];
      const inVector = { x: previous.x - corner.x, y: previous.y - corner.y };
      const outVector = { x: next.x - corner.x, y: next.y - corner.y };
      const inLength = Math.hypot(inVector.x, inVector.y);
      const outLength = Math.hypot(outVector.x, outVector.y);

      if (inLength < 0.01 || outLength < 0.01) continue;

      const cornerRadius = Math.min(radius, inLength / 2, outLength / 2);
      if (cornerRadius < 0.5) {
        d += ` L ${round(corner.x)} ${round(corner.y)}`;
        samples.push(...sampleLine(cursor, corner).slice(1));
        cursor = corner;
        continue;
      }

      const inUnit = { x: inVector.x / inLength, y: inVector.y / inLength };
      const outUnit = { x: outVector.x / outLength, y: outVector.y / outLength };
      const cutIn = {
        x: corner.x + inUnit.x * cornerRadius,
        y: corner.y + inUnit.y * cornerRadius
      };
      const cutOut = {
        x: corner.x + outUnit.x * cornerRadius,
        y: corner.y + outUnit.y * cornerRadius
      };

      d += ` L ${round(cutIn.x)} ${round(cutIn.y)}`;
      samples.push(...sampleLine(cursor, cutIn).slice(1));
      d += ` Q ${round(corner.x)} ${round(corner.y)} ${round(cutOut.x)} ${round(cutOut.y)}`;
      for (let step = 1; step <= 8; step += 1) {
        const t = step / 8;
        const inverse = 1 - t;
        samples.push({
          x: inverse * inverse * cutIn.x + 2 * inverse * t * corner.x + t * t * cutOut.x,
          y: inverse * inverse * cutIn.y + 2 * inverse * t * corner.y + t * t * cutOut.y
        });
      }
      cursor = cutOut;
    }

    const last = points[points.length - 1];
    d += ` L ${round(last.x)} ${round(last.y)}`;
    samples.push(...sampleLine(cursor, last).slice(1));

    const startDir = normalizeVector(points[1].x - points[0].x, points[1].y - points[0].y)
      || { x: 1, y: 0 };
    const penultimate = points[points.length - 2];
    const endDir = normalizeVector(last.x - penultimate.x, last.y - penultimate.y)
      || startDir;

    return { d, samples, startDir, endDir };
  }

  /* ------------------------------------------------------------
     Connector routing configurations
     ------------------------------------------------------------ */
  function routeStraight(start, end) {
    const direction = normalizeVector(end.x - start.x, end.y - start.y) || { x: start.nx, y: start.ny };
    return {
      d: `M ${round(start.x)} ${round(start.y)} L ${round(end.x)} ${round(end.y)}`,
      start,
      end,
      startDir: direction,
      endDir: direction,
      samples: sampleLine(start, end),
      labelAnchor: midpoint(start, end)
    };
  }

  function routeCurved(start, end, metrics) {
    const span = Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y));
    const controlDistance = Math.max(metrics.curveMin, span * 0.5);
    const control1 = {
      x: start.x + start.nx * controlDistance,
      y: start.y + start.ny * controlDistance
    };
    const control2 = {
      x: end.x + end.nx * controlDistance,
      y: end.y + end.ny * controlDistance
    };

    const samples = [];
    for (let step = 0; step <= 36; step += 1) {
      samples.push(cubicPoint(start, control1, control2, end, step / 36));
    }

    const startDir = normalizeVector(control1.x - start.x, control1.y - start.y)
      || { x: start.nx, y: start.ny };
    const endDir = normalizeVector(end.x - control2.x, end.y - control2.y)
      || { x: -end.nx, y: -end.ny };

    return {
      d: `M ${round(start.x)} ${round(start.y)} C ${round(control1.x)} ${round(control1.y)}, ${round(control2.x)} ${round(control2.y)}, ${round(end.x)} ${round(end.y)}`,
      start,
      end,
      startDir,
      endDir,
      samples,
      labelAnchor: cubicPoint(start, control1, control2, end, 0.5)
    };
  }

  function routeBranch(start, end, metrics) {
    const midX = (start.x + end.x) / 2;
    let points;
    if (Math.abs(start.y - end.y) < 0.5) {
      points = [start, end];
    } else if (start.x === end.x) {
      points = [start, end];
    } else {
      points = [
        start,
        { x: midX, y: start.y },
        { x: midX, y: end.y },
        end
      ];
    }

    const rounded = roundedPolyline(points, metrics.cornerRadius);
    const lastSegment = points.length > 2
      ? midpoint(points[points.length - 2], points[points.length - 1])
      : midpoint(start, end);

    return {
      d: rounded.d,
      start,
      end,
      startDir: rounded.startDir,
      endDir: rounded.endDir,
      samples: rounded.samples,
      labelAnchor: lastSegment
    };
  }

  function routeVertical(fromRect, toRect) {
    const overlapLeft = Math.max(fromRect.left, toRect.left);
    const overlapRight = Math.min(fromRect.right, toRect.right);
    const x = overlapRight >= overlapLeft
      ? (overlapLeft + overlapRight) / 2
      : (fromRect.cx + toRect.cx) / 2;
    const start = { x, y: fromRect.bottom, nx: 0, ny: 1, side: "bottom" };
    const end = { x, y: toRect.top, nx: 0, ny: -1, side: "top" };
    return routeStraight(start, end);
  }

  function routeLoop(connector, fromRect, toRect, stageBox, metrics) {
    const side = connector.side === "top" ? "top" : "bottom";
    const fromSide = connector.fromSide || side;
    const toSide = connector.toSide || side;
    const start = portPoint(fromRect, fromSide);
    const end = portPoint(toRect, toSide);
    const railY = side === "bottom"
      ? stageBox.bottom + metrics.loopRail
      : stageBox.top - metrics.loopRail;

    const points = [
      start,
      { x: start.x, y: railY },
      { x: end.x, y: railY },
      end
    ];
    const rounded = roundedPolyline(points, metrics.cornerRadius);

    return {
      d: rounded.d,
      start,
      end,
      startDir: rounded.startDir,
      endDir: rounded.endDir,
      samples: rounded.samples,
      labelAnchor: {
        x: (start.x + end.x) / 2,
        y: railY
      }
    };
  }

  function computeGeometry(connector, nodeRects, stageBox, metrics) {
    const fromRect = nodeRects.get(connector.from);
    const toRect = nodeRects.get(connector.to);
    if (!fromRect || !toRect) return null;

    if (connector.route === "loop") {
      return routeLoop(connector, fromRect, toRect, stageBox, metrics);
    }

    if (connector.route === "vertical") {
      return routeVertical(fromRect, toRect);
    }

    const fromSide = connector.fromSide || "right";
    const toSide = connector.toSide || "left";
    const start = portPoint(fromRect, fromSide);
    const end = portPoint(toRect, toSide);

    switch (connector.route) {
      case "curved":
        return routeCurved(start, end, metrics);
      case "branch":
        return routeBranch(start, end, metrics);
      case "straight":
      default:
        return routeStraight(start, end);
    }
  }

  /* ------------------------------------------------------------
     SVG rendering
     ------------------------------------------------------------ */
  function buildArrowPath(end, direction, metrics) {
    const unit = normalizeVector(direction.x, direction.y) || { x: 1, y: 0 };
    const base = {
      x: end.x - unit.x * metrics.arrowLength,
      y: end.y - unit.y * metrics.arrowLength
    };
    const perpendicular = { x: -unit.y, y: unit.x };
    const halfWidth = metrics.arrowWidth / 2;
    const pointA = {
      x: base.x + perpendicular.x * halfWidth,
      y: base.y + perpendicular.y * halfWidth
    };
    const pointB = {
      x: base.x - perpendicular.x * halfWidth,
      y: base.y - perpendicular.y * halfWidth
    };

    return createSvg("path", {
      class: "uf-connector__arrow",
      d: `M ${round(end.x)} ${round(end.y)} L ${round(pointA.x)} ${round(pointA.y)} L ${round(pointB.x)} ${round(pointB.y)} Z`
    });
  }

  function renderConnector(svg, connector, geometry, metrics) {
    const group = createSvg("g", {
      class: "uf-connector",
      "data-uf-connector": connector.id,
      "data-route": connector.route,
      "data-markers": connector.markers,
      "data-variant": connector.variant
    });

    group.appendChild(createSvg("path", {
      class: "uf-connector__line",
      d: geometry.d
    }));

    group.appendChild(createSvg("circle", {
      class: "uf-port",
      "data-uf-port": "start",
      cx: round(geometry.start.x),
      cy: round(geometry.start.y),
      r: round(metrics.portRadius)
    }));

    if (connector.markers === "undirected") {
      group.appendChild(createSvg("circle", {
        class: "uf-port",
        "data-uf-port": "end",
        cx: round(geometry.end.x),
        cy: round(geometry.end.y),
        r: round(metrics.portRadius)
      }));
    } else {
      group.appendChild(buildArrowPath(geometry.end, geometry.endDir, metrics));
    }

    svg.appendChild(group);
  }

  /* ------------------------------------------------------------
     FlowLabel placement — avoids nodes, connector lines and labels
     ------------------------------------------------------------ */
  function rectsOverlap(a, b, padding = 0) {
    return (
      a.x < b.x + b.width + padding
      && a.x + a.width + padding > b.x
      && a.y < b.y + b.height + padding
      && a.y + a.height + padding > b.y
    );
  }

  function pointInRect(point, rect) {
    return (
      point.x >= rect.x
      && point.x <= rect.x + rect.width
      && point.y >= rect.y
      && point.y <= rect.y + rect.height
    );
  }

  function placeLabel(labelElement, anchor, nodeRects, placedLabels, connectorSamples, metrics, stageBox, flowWidth, stageOffsetX) {
    const width = labelElement.offsetWidth;
    const height = labelElement.offsetHeight;
    const gap = metrics.labelGap;
    const nodes = [...nodeRects.values()];
    const centerX = anchor.x - width / 2;
    const verticalCandidates = [
      anchor.y - gap - height,
      anchor.y + gap,
      stageBox.top - gap - height,
      stageBox.bottom + gap
    ];
    const horizontalCandidates = [
      centerX,
      centerX - width / 2,
      centerX + width / 2
    ];
    const minX = 4 - stageOffsetX;
    const maxX = flowWidth - width - 4 - stageOffsetX;

    const fits = (rect) => (
      !nodes.some((node) => rectsOverlap(rect, node, 3))
      && !placedLabels.some((placed) => rectsOverlap(rect, placed, 4))
      && !connectorSamples.some((point) => pointInRect(point, {
        x: rect.x - 3,
        y: rect.y - 3,
        width: rect.width + 6,
        height: rect.height + 6
      }))
    );

    let choice = null;
    for (const yValue of verticalCandidates) {
      for (const xValue of horizontalCandidates) {
        const candidate = {
          x: Math.max(minX, Math.min(maxX, xValue)),
          y: yValue,
          width,
          height
        };
        if (fits(candidate)) {
          choice = candidate;
          break;
        }
      }
      if (choice) break;
    }

    if (!choice) {
      choice = {
        x: Math.max(minX, Math.min(maxX, centerX)),
        y: verticalCandidates[0],
        width,
        height
      };
    }

    return choice;
  }

  function connectorBounds(geometry, connector, metrics) {
    const halfStroke = metrics.strokeWidth / 2;
    let minY = Infinity;
    let maxY = -Infinity;
    const includeY = (value) => {
      minY = Math.min(minY, value);
      maxY = Math.max(maxY, value);
    };

    geometry.samples.forEach((point) => {
      includeY(point.y - halfStroke);
      includeY(point.y + halfStroke);
    });

    const portOuter = metrics.portRadius + halfStroke;
    includeY(geometry.start.y - portOuter);
    includeY(geometry.start.y + portOuter);

    if (connector.markers === "undirected") {
      includeY(geometry.end.y - portOuter);
      includeY(geometry.end.y + portOuter);
    } else {
      const end = geometry.end;
      const unit = normalizeVector(geometry.endDir.x, geometry.endDir.y) || { x: 1, y: 0 };
      const baseX = end.x - unit.x * metrics.arrowLength;
      const baseY = end.y - unit.y * metrics.arrowLength;
      const perpendicular = { x: -unit.y, y: unit.x };
      const halfWidth = metrics.arrowWidth / 2;
      includeY(end.y);
      includeY(baseY + perpendicular.y * halfWidth);
      includeY(baseY - perpendicular.y * halfWidth);
    }

    return { minY, maxY };
  }

  /* ------------------------------------------------------------
     Vertical composition
     Sibling nodes (non-loop children of one parent) are left-aligned
     in their shared column and separated by the mandatory vertical
     gap measured between card bounds. The parent is vertically
     centered against the full sibling group. Single-child chains
     inherit the same center line. Loop connectors are feedback edges
     and do not participate in parent/child composition.
     ------------------------------------------------------------ */
  function applyVerticalLayout(instance, styles) {
    const { spec, stage, nodeItems } = instance;
    if (!stage || !nodeItems) return;

    const siblingGap = readToken(styles, "--uf-sibling-gap", 32);
    const nodeById = new Map(spec.nodes.map((node) => [node.id, node]));
    const order = new Map(spec.nodes.map((node, index) => [node.id, index]));
    const childrenByParent = new Map(spec.nodes.map((node) => [node.id, []]));
    const parentByChild = new Map();
    const verticalEdges = spec.connectors.filter((connector) => (
      connector.route === "vertical" && connector.from !== connector.to
    ));

    spec.connectors.forEach((connector) => {
      if (connector.route === "loop" || connector.route === "vertical") return;
      if (connector.from === connector.to) return;
      if (!childrenByParent.has(connector.from) || !childrenByParent.has(connector.to)) return;
      if (parentByChild.has(connector.to)) return;
      parentByChild.set(connector.to, connector.from);
      childrenByParent.get(connector.from).push(connector.to);
    });

    childrenByParent.forEach((children) => {
      children.sort((a, b) => {
        const rowDelta = nodeById.get(a).row - nodeById.get(b).row;
        return rowDelta || order.get(a) - order.get(b);
      });
    });

    const metrics = new Map();
    nodeItems.forEach((item, id) => {
      const cardHeight = item.card.getBoundingClientRect().height;
      const groupHeight = item.gridItem.getBoundingClientRect().height;
      metrics.set(id, {
        cardHeight,
        groupHeight,
        extraTop: Math.max(0, (groupHeight - cardHeight) / 2)
      });
    });

    const centers = new Map();

    if (verticalEdges.length) {
      /* Vertical chains: nodes stack top-down in their column with the
         mandatory sibling gap; cards stay left-aligned via the stage grid. */
      const verticalChildren = new Map(spec.nodes.map((node) => [node.id, []]));
      const verticalParent = new Map();

      verticalEdges.forEach((connector) => {
        if (!verticalChildren.has(connector.from) || !verticalChildren.has(connector.to)) return;
        if (verticalParent.has(connector.to)) return;
        verticalParent.set(connector.to, connector.from);
        verticalChildren.get(connector.from).push(connector.to);
      });

      verticalChildren.forEach((children) => {
        children.sort((a, b) => {
          const rowDelta = nodeById.get(a).row - nodeById.get(b).row;
          return rowDelta || order.get(a) - order.get(b);
        });
      });

      const tops = new Map();
      let cursorTop = 0;

      const placeVertical = (id, top, component) => {
        if (tops.has(id)) return;
        tops.set(id, top);
        component.push(id);
        let childTop = top + metrics.get(id).cardHeight + siblingGap;
        (verticalChildren.get(id) || []).forEach((childId) => {
          placeVertical(childId, childTop, component);
          childTop = tops.get(childId) + metrics.get(childId).cardHeight + siblingGap;
        });
      };

      const placeVerticalComponent = (id) => {
        if (tops.has(id)) return;
        const component = [];
        placeVertical(id, cursorTop, component);
        let minTop = Infinity;
        let maxBottom = -Infinity;
        component.forEach((nodeId) => {
          const metric = metrics.get(nodeId);
          const cardTop = tops.get(nodeId);
          const groupTop = cardTop - metric.extraTop;
          minTop = Math.min(minTop, groupTop);
          maxBottom = Math.max(maxBottom, groupTop + metric.groupHeight, cardTop + metric.cardHeight);
        });
        const shift = cursorTop - minTop;
        component.forEach((nodeId) => tops.set(nodeId, tops.get(nodeId) + shift));
        cursorTop += (maxBottom - minTop) + siblingGap;
      };

      spec.nodes
        .filter((node) => !verticalParent.has(node.id))
        .sort((a, b) => (a.column - b.column) || (a.row - b.row) || (order.get(a.id) - order.get(b.id)))
        .forEach((root) => placeVerticalComponent(root.id));
      spec.nodes.forEach((node) => placeVerticalComponent(node.id));
      spec.nodes.forEach((node) => {
        centers.set(node.id, tops.get(node.id) + metrics.get(node.id).cardHeight / 2);
      });
    } else {
      const place = (id, centerY, component) => {
        if (centers.has(id)) return;
        centers.set(id, centerY);
        component.push(id);

        const children = childrenByParent.get(id) || [];
        if (!children.length) return;

        const totalHeight = children.reduce((sum, childId) => sum + metrics.get(childId).cardHeight, 0)
          + siblingGap * (children.length - 1);
        let cursor = centerY - totalHeight / 2;
        children.forEach((childId) => {
          const childHeight = metrics.get(childId).cardHeight;
          place(childId, cursor + childHeight / 2, component);
          cursor += childHeight + siblingGap;
        });
      };

      const componentBounds = (component) => {
        let minTop = Infinity;
        let maxBottom = -Infinity;
        component.forEach((id) => {
          const metric = metrics.get(id);
          const cardTop = centers.get(id) - metric.cardHeight / 2;
          const groupTop = cardTop - metric.extraTop;
          minTop = Math.min(minTop, groupTop);
          maxBottom = Math.max(maxBottom, groupTop + metric.groupHeight, cardTop + metric.cardHeight);
        });
        return { minTop, maxBottom };
      };

      let cursorTop = 0;
      const roots = spec.nodes
        .filter((node) => !parentByChild.has(node.id))
        .sort((a, b) => (a.row - b.row) || (order.get(a.id) - order.get(b.id)));

      const placeComponent = (id) => {
        if (centers.has(id)) return;
        const component = [];
        place(id, 0, component);
        const bounds = componentBounds(component);
        const shift = cursorTop - bounds.minTop;
        component.forEach((nodeId) => centers.set(nodeId, centers.get(nodeId) + shift));
        cursorTop += (bounds.maxBottom - bounds.minTop) + siblingGap;
      };

      roots.forEach((root) => placeComponent(root.id));
      spec.nodes.forEach((node) => placeComponent(node.id));
    }

    let minTop = Infinity;
    let maxBottom = -Infinity;
    const positions = new Map();
    spec.nodes.forEach((node) => {
      const metric = metrics.get(node.id);
      const cardTop = centers.get(node.id) - metric.cardHeight / 2;
      const groupTop = cardTop - metric.extraTop;
      positions.set(node.id, { cardTop, groupTop });
      minTop = Math.min(minTop, groupTop);
      maxBottom = Math.max(maxBottom, groupTop + metric.groupHeight, cardTop + metric.cardHeight);
    });

    spec.nodes.forEach((node) => {
      const item = nodeItems.get(node.id);
      const position = positions.get(node.id);
      item.gridItem.style.setProperty("--uf-node-offset-y", `${round(position.groupTop - minTop)}px`);
    });
    stage.style.setProperty("--uf-layout-height", `${round(maxBottom - minTop)}px`);
  }

  /* ------------------------------------------------------------
     Render loop
     ------------------------------------------------------------ */
  function render(flow) {
    const instance = instances.get(flow);
    if (!instance || !instance.stage || !instance.svg) return;

    const stage = instance.stage;
    const stageRectBefore = stage.getBoundingClientRect();
    if (stageRectBefore.width < 1) return;

    const styles = getComputedStyle(flow);
    applyVerticalLayout(instance, styles);

    const stageRect = stage.getBoundingClientRect();
    if (stageRect.width < 1 || stageRect.height < 1) return;

    const metrics = {
      strokeWidth: readToken(styles, "--uf-connector-stroke-width", 2),
      portRadius: readToken(styles, "--uf-connector-port-radius", 4),
      arrowLength: readToken(styles, "--uf-connector-arrow-length", 10),
      arrowWidth: readToken(styles, "--uf-connector-arrow-width", 8),
      cornerRadius: readToken(styles, "--uf-connector-corner-radius", 12),
      curveMin: readToken(styles, "--uf-connector-curve-min", 48),
      loopRail: readToken(styles, "--uf-loop-rail-offset", 16),
      labelGap: readToken(styles, "--uf-label-gap", 8)
    };

    const stageOffsetX = parseFloat(styles.paddingLeft) || 0;
    const flowRectBefore = flow.getBoundingClientRect();
    const horizontalFlowWidth = flowRectBefore.width || (stageRect.width + stageOffsetX + (parseFloat(styles.paddingRight) || 0));

    /* Stage-relative coordinates are independent of the container padding.
       Build the full composition (nodes, connectors, loops and labels) here,
       then expand the flow content box so every element lives inside it. */
    const stageBox = {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: stageRect.width,
      bottom: stageRect.height,
      width: stageRect.width,
      height: stageRect.height,
      cx: stageRect.width / 2,
      cy: stageRect.height / 2
    };
    const stageNodeRects = new Map();
    instance.nodeElements.forEach((element, id) => {
      stageNodeRects.set(id, relativeRect(element, stageRect));
    });

    const stageRoutes = [];
    const connectorSamples = [];
    for (const connector of instance.spec.connectors) {
      const geometry = computeGeometry(connector, stageNodeRects, stageBox, metrics);
      if (!geometry) continue;
      stageRoutes.push({ connector, geometry });
      connectorSamples.push(...geometry.samples);
    }

    const renderedConnectorIds = new Set(stageRoutes.map((route) => route.connector.id));
    instance.labelElements.forEach((labelElement, connectorId) => {
      labelElement.style.display = renderedConnectorIds.has(connectorId) ? "" : "none";
    });

    const placedLabels = [];
    const placedEntries = [];
    for (const { connector, geometry } of stageRoutes) {
      const labelElement = instance.labelElements.get(connector.id);
      if (!labelElement) continue;
      const placed = placeLabel(
        labelElement,
        geometry.labelAnchor,
        stageNodeRects,
        placedLabels,
        connectorSamples,
        metrics,
        stageBox,
        horizontalFlowWidth,
        stageOffsetX
      );
      placedLabels.push(placed);
      const renderedHeight = labelElement.getBoundingClientRect().height || placed.height;
      placedEntries.push({ labelElement, placed, renderedHeight });
    }

    let minY = 0;
    let maxY = stageRect.height;
    stageRoutes.forEach(({ connector, geometry }) => {
      const bounds = connectorBounds(geometry, connector, metrics);
      minY = Math.min(minY, bounds.minY);
      maxY = Math.max(maxY, bounds.maxY);
    });
    placedEntries.forEach(({ placed, renderedHeight }) => {
      minY = Math.min(minY, placed.y);
      maxY = Math.max(maxY, placed.y + renderedHeight);
    });

    const extendTop = Math.max(0, -minY);
    const extendBottom = Math.max(0, maxY - stageRect.height);
    flow.style.setProperty("--uf-flow-extend-top", `${round(extendTop)}px`);
    flow.style.setProperty("--uf-flow-extend-bottom", `${round(extendBottom)}px`);

    const flowRect = flow.getBoundingClientRect();
    const flowWidth = flowRect.width;
    const flowHeight = flowRect.height;
    const stageBoxFinal = relativeRect(stage, flowRect);

    instance.svg.setAttribute("viewBox", `0 0 ${round(flowWidth)} ${round(flowHeight)}`);
    instance.svg.setAttribute("width", String(round(flowWidth)));
    instance.svg.setAttribute("height", String(round(flowHeight)));
    while (instance.svg.firstChild) {
      instance.svg.removeChild(instance.svg.firstChild);
    }

    const nodeRects = new Map();
    instance.nodeElements.forEach((element, id) => {
      nodeRects.set(id, relativeRect(element, flowRect));
    });

    for (const connector of instance.spec.connectors) {
      const geometry = computeGeometry(connector, nodeRects, stageBoxFinal, metrics);
      if (geometry) renderConnector(instance.svg, connector, geometry, metrics);
    }

    placedEntries.forEach(({ labelElement, placed }) => {
      labelElement.style.transform = `translate3d(${round(placed.x + stageBoxFinal.left)}px, ${round(placed.y + stageBoxFinal.top)}px, 0)`;
    });
  }

  function scheduleRender(flow) {
    const instance = instances.get(flow);
    if (!instance || instance.frame) return;
    instance.frame = window.requestAnimationFrame(() => {
      instance.frame = 0;
      render(flow);
    });
  }

  /* ------------------------------------------------------------
     Public API + auto initialization
     ------------------------------------------------------------ */
  function initFlow(flow) {
    if (!flow || instances.has(flow)) return instances.get(flow) || null;
    const script = flow.querySelector(":scope > script[data-uf-spec]");
    if (!script) return null;

    let rawSpec;
    try {
      rawSpec = JSON.parse(script.textContent.trim());
    } catch (error) {
      console.error("User Flow: invalid JSON spec", flow, error);
      return null;
    }

    let spec;
    try {
      spec = normalizeSpec(rawSpec);
    } catch (error) {
      console.error("User Flow:", error);
      return null;
    }

    const instance = { spec, frame: 0, observer: null };
    instances.set(flow, instance);
    buildFlow(flow, instance);
    render(flow);
    return instance;
  }

  function mount(flow, rawSpec) {
    if (!flow) return null;
    const previous = instances.get(flow);
    if (previous && previous.observer) previous.observer.disconnect();
    const spec = normalizeSpec(rawSpec);
    const instance = { spec, frame: 0, observer: null };
    instances.set(flow, instance);
    buildFlow(flow, instance);
    render(flow);
    return instance;
  }

  function initAll() {
    document.querySelectorAll(FLOW_SELECTOR).forEach((flow) => initFlow(flow));
  }

  function refresh(root = document) {
    const targets = [];
    if (root && root.nodeType === 1 && root.matches(FLOW_SELECTOR)) targets.push(root);
    if (root && typeof root.querySelectorAll === "function") {
      targets.push(...root.querySelectorAll(FLOW_SELECTOR));
    }
    targets.forEach((flow) => {
      if (instances.has(flow)) scheduleRender(flow);
      else initFlow(flow);
    });
  }

  let resizeFrame = 0;
  window.addEventListener("resize", () => {
    if (resizeFrame) cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      document.querySelectorAll(FLOW_SELECTOR).forEach((flow) => {
        if (instances.has(flow)) scheduleRender(flow);
      });
    });
  }, { passive: true });

  window.UserFlow = { init: initAll, mount, refresh };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAll, { once: true });
  } else {
    initAll();
  }
})();
