import {
  HOSPITAL_SIMULATED_MAP,
  type FloorId,
  type HospitalMapGraph,
  type MapEdge,
  type MapNode,
} from '../data/hospitalMap';

export interface MapRouteStep {
  node: MapNode;
  distanceFromPrevMeters: number;
  instruction: string;
}

export interface MapRouteResult {
  found: boolean;
  totalDistanceMeters: number;
  pathNodeIds: string[];
  involvedFloorIds: FloorId[];
  steps: MapRouteStep[];
}

interface AdjacencyItem {
  neighborId: string;
  edge: MapEdge;
}

function buildAdjacency(graph: HospitalMapGraph): Map<string, AdjacencyItem[]> {
  const adjacency = new Map<string, AdjacencyItem[]>();
  for (const node of graph.nodes) {
    adjacency.set(node.id, []);
  }
  for (const edge of graph.edges) {
    adjacency.get(edge.from)?.push({ neighborId: edge.to, edge });
    adjacency.get(edge.to)?.push({ neighborId: edge.from, edge });
  }
  return adjacency;
}

function getFloorShortLabel(floorId: FloorId): string {
  return HOSPITAL_SIMULATED_MAP.floors.find((f) => f.id === floorId)?.shortLabel ?? floorId;
}

function describeStep(
  prevPrevNode: MapNode | null,
  prevNode: MapNode | null,
  currentNode: MapNode,
  edge: MapEdge | null,
): string {
  if (!prevNode || !edge) {
    return `Xuất phát tại ${currentNode.label} (${currentNode.zone}).`;
  }
  if (prevNode.floorId !== currentNode.floorId) {
    const targetFloor = getFloorShortLabel(currentNode.floorId);
    const viaLabel = currentNode.id.includes('STAIR') ? 'cầu thang bộ' : 'thang máy';
    return `Đi ${viaLabel} lên/xuống ${targetFloor}.`;
  }
  if (currentNode.kind === 'SERVICE_POINT' || currentNode.kind === 'FACILITY') {
    const roomSuffix = currentNode.roomNumber ? ` (${currentNode.roomNumber})` : '';
    if (prevNode.id === 'NODE-ENTRANCE-G') {
      return `Đi thẳng từ Cổng chính Sảnh A vào ${currentNode.label}${roomSuffix}.`;
    }
    if (currentNode.visualGroup === 'WC') {
      return `Đi hết hành lang vào ${currentNode.label}${roomSuffix}.`;
    }
    const sideHint =
      prevPrevNode && prevPrevNode.x < prevNode.x
        ? currentNode.y < prevNode.y
          ? 'rẽ trái vào'
          : 'rẽ phải vào'
        : prevPrevNode && prevPrevNode.x > prevNode.x
        ? currentNode.y < prevNode.y
          ? 'rẽ phải vào'
          : 'rẽ trái vào'
        : 'vào';
    return `Từ hành lang ${sideHint} ${currentNode.label}${roomSuffix}.`;
  }
  if (currentNode.kind === 'CONNECTOR') {
    return `Đi vào ${currentNode.label} (${edge.distanceMeters}m).`;
  }
  // Hướng đi trên hành lang (rẽ trái/phải khi rời sảnh thang máy hoặc tiếp tục đi thẳng)
  if (prevNode.kind === 'CONNECTOR') {
    return `Ra khỏi ${prevNode.shortLabel ?? prevNode.label} tới ${currentNode.label}.`;
  }
  if (prevNode.id.includes('HALL') && prevNode.id.endsWith('C') && currentNode.x < prevNode.x) {
    return `Rẽ trái vào ${currentNode.zone} (${edge.distanceMeters}m).`;
  }
  if (prevNode.id.includes('HALL') && prevNode.id.endsWith('C') && currentNode.x > prevNode.x) {
    return `Rẽ phải vào ${currentNode.zone} (${edge.distanceMeters}m).`;
  }
  return `Đi thẳng dọc ${currentNode.label} (${edge.distanceMeters}m).`;
}

/**
 * Tìm đường đi ngắn nhất (Dijkstra) giữa 2 nút trên đồ thị bản đồ mô phỏng.
 */
export function findShortestMapRoute(
  fromNodeId: string,
  toNodeId: string,
  graph: HospitalMapGraph = HOSPITAL_SIMULATED_MAP,
): MapRouteResult {
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const startNode = nodeById.get(fromNodeId);
  const endNode = nodeById.get(toNodeId);

  if (!startNode || !endNode) {
    return {
      found: false,
      totalDistanceMeters: 0,
      pathNodeIds: [],
      involvedFloorIds: [],
      steps: [],
    };
  }

  if (fromNodeId === toNodeId) {
    return {
      found: true,
      totalDistanceMeters: 0,
      pathNodeIds: [fromNodeId],
      involvedFloorIds: [startNode.floorId],
      steps: [{ node: startNode, distanceFromPrevMeters: 0, instruction: `Bạn đang ở tại ${startNode.label}.` }],
    };
  }

  const adjacency = buildAdjacency(graph);
  const dist = new Map<string, number>();
  const prev = new Map<string, { nodeId: string; edge: MapEdge }>();
  const unvisited = new Set<string>(graph.nodes.map((n) => n.id));

  for (const node of graph.nodes) {
    dist.set(node.id, Infinity);
  }
  dist.set(fromNodeId, 0);

  while (unvisited.size > 0) {
    let currentId: string | null = null;
    let smallest = Infinity;
    for (const id of unvisited) {
      const d = dist.get(id) ?? Infinity;
      if (d < smallest) {
        smallest = d;
        currentId = id;
      }
    }

    if (currentId === null || smallest === Infinity || currentId === toNodeId) {
      break;
    }

    unvisited.delete(currentId);
    for (const item of adjacency.get(currentId) ?? []) {
      if (!unvisited.has(item.neighborId)) continue;
      const alt = smallest + item.edge.distanceMeters;
      if (alt < (dist.get(item.neighborId) ?? Infinity)) {
        dist.set(item.neighborId, alt);
        prev.set(item.neighborId, { nodeId: currentId, edge: item.edge });
      }
    }
  }

  const totalDistance = dist.get(toNodeId) ?? Infinity;
  if (!Number.isFinite(totalDistance)) {
    return {
      found: false,
      totalDistanceMeters: 0,
      pathNodeIds: [],
      involvedFloorIds: [],
      steps: [],
    };
  }

  const pathIds: string[] = [];
  const edgesUsed: Array<MapEdge | null> = [];
  let cursor: string | undefined = toNodeId;
  while (cursor) {
    pathIds.unshift(cursor);
    const parent = prev.get(cursor);
    edgesUsed.unshift(parent ? parent.edge : null);
    cursor = parent?.nodeId;
  }

  const steps: MapRouteStep[] = pathIds.map((id, idx) => {
    const node = nodeById.get(id)!;
    const prevNode = idx > 0 ? nodeById.get(pathIds[idx - 1]) ?? null : null;
    const prevPrevNode = idx > 1 ? nodeById.get(pathIds[idx - 2]) ?? null : null;
    const edge = edgesUsed[idx];
    return {
      node,
      distanceFromPrevMeters: edge?.distanceMeters ?? 0,
      instruction: describeStep(prevPrevNode, prevNode, node, edge),
    };
  });

  const involvedFloorIds: FloorId[] = [];
  for (const step of steps) {
    if (!involvedFloorIds.includes(step.node.floorId)) {
      involvedFloorIds.push(step.node.floorId);
    }
  }

  return {
    found: true,
    totalDistanceMeters: totalDistance,
    pathNodeIds: pathIds,
    involvedFloorIds,
    steps,
  };
}

/**
 * Tìm node trên bản đồ ứng với mã điểm dịch vụ SP-*.
 */
export function findNodeByServicePointCode(
  servicePointCode: string | null | undefined,
  graph: HospitalMapGraph = HOSPITAL_SIMULATED_MAP,
): MapNode | undefined {
  if (!servicePointCode) return undefined;
  return graph.nodes.find((n) => n.servicePointCode === servicePointCode);
}

/**
 * Tra cứu mã điểm SP-* từ tên điểm dịch vụ hoặc số phòng trả về từ backend.
 */
export function resolveServicePointCode(
  servicePointName?: string | null,
  roomNumber?: string | null,
  graph: HospitalMapGraph = HOSPITAL_SIMULATED_MAP,
): string | undefined {
  const norm = (value: string | null | undefined) =>
    (value ?? '').trim().toLocaleLowerCase('vi');
  const targetName = norm(servicePointName);
  const targetRoom = norm(roomNumber);
  const match = graph.nodes.find((n) => {
    if (n.kind !== 'SERVICE_POINT') return false;
    if (targetName && norm(n.label) === targetName) return true;
    if (targetRoom && norm(n.roomNumber) === targetRoom) return true;
    return false;
  });
  return match?.servicePointCode;
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function tokenizeWords(value: string): string[] {
  return normalizeSearchText(value)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Lọc và xếp hạng điểm bản đồ theo đầu từ (prefix), ưu tiên tên phòng bắt đầu bằng từ khóa trước,
 * rồi tới từ bên trong tên/mã điểm, sau cùng mới tới danh sách dịch vụ và số phòng.
 */
export function searchMapNodes(nodes: MapNode[], query: string): MapNode[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return nodes;

  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  const scored: Array<{ node: MapNode; score: number }> = [];

  for (const node of nodes) {
    const normLabel = normalizeSearchText(node.label);
    const normShort = normalizeSearchText(node.shortLabel ?? '');
    const labelWords = [...tokenizeWords(node.label), ...tokenizeWords(node.shortLabel ?? '')];
    const codeWords = tokenizeWords(node.servicePointCode ?? '');
    const serviceWords = tokenizeWords(node.services.join(' '));
    const roomWords = tokenizeWords(node.roomNumber ?? '');

    const allWords = [...labelWords, ...codeWords, ...serviceWords, ...roomWords];
    const allTokensMatchPrefix = tokens.every((token) =>
      allWords.some((word) => word.startsWith(token)),
    );
    if (!allTokensMatchPrefix) continue;

    let score = 0;
    if (normLabel.startsWith(normalizedQuery) || normShort.startsWith(normalizedQuery)) {
      score += 1000;
    } else if (
      tokens.every(
        (token) =>
          labelWords.some((word) => word.startsWith(token)) ||
          codeWords.some((word) => word.startsWith(token)),
      )
    ) {
      score += 400;
    } else if (tokens.every((token) => serviceWords.some((word) => word.startsWith(token)))) {
      score += 150;
    } else {
      score += 40;
    }

    scored.push({ node, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.node.label.localeCompare(b.node.label, 'vi');
  });

  return scored.map((item) => item.node);
}

/**
 * Tạo chuỗi tọa độ SVG vuông góc (chỉ đi ngang hoặc dọc, không đi xéo) cho một cạnh nối 2 nút cùng tầng.
 */
export function getOrthogonalEdgePoints(fromNode: MapNode, toNode: MapNode): Array<{ x: number; y: number }> {
  if (fromNode.x === toNode.x || fromNode.y === toNode.y) {
    return [
      { x: fromNode.x, y: fromNode.y },
      { x: toNode.x, y: toNode.y },
    ];
  }

  // Ưu tiên đi ngang trên trục hành lang trước rồi rẽ vuông góc 90 độ vào cửa phòng/thang máy
  if (fromNode.kind === 'CORRIDOR' && toNode.kind !== 'CORRIDOR') {
    return [
      { x: fromNode.x, y: fromNode.y },
      { x: toNode.x, y: fromNode.y },
      { x: toNode.x, y: toNode.y },
    ];
  }

  if (fromNode.kind !== 'CORRIDOR' && toNode.kind === 'CORRIDOR') {
    return [
      { x: fromNode.x, y: fromNode.y },
      { x: fromNode.x, y: toNode.y },
      { x: toNode.x, y: toNode.y },
    ];
  }

  return [
    { x: fromNode.x, y: fromNode.y },
    { x: toNode.x, y: fromNode.y },
    { x: toNode.x, y: toNode.y },
  ];
}

export interface MapPoint {
  x: number;
  y: number;
}

/**
 * Rút gọn danh sách nút tuyến đi trên cùng 1 tầng thành một đường gấp khúc vuông góc duy nhất,
 * đi thẳng dọc trục hành lang giữa 2 điểm vào/ra để không bị thò thừa đoạn nối ở các nút trung gian.
 */
export function buildFloorOrthogonalPolyline(
  segmentNodes: MapNode[],
  corridorY: number,
  getAnchor: (node: MapNode) => MapPoint,
): MapPoint[] {
  if (segmentNodes.length < 2) return [];

  const startNode = segmentNodes[0];
  const endNode = segmentNodes[segmentNodes.length - 1];
  const pStart = getAnchor(startNode);
  const pEnd = getAnchor(endNode);

  const usesCorridor =
    segmentNodes.some((n) => n.kind === 'CORRIDOR') ||
    (pStart.x !== pEnd.x && pStart.y !== pEnd.y);

  const rawPoints: MapPoint[] = [pStart];

  if (!usesCorridor) {
    if (pStart.x !== pEnd.x && pStart.y !== pEnd.y) {
      rawPoints.push({ x: pEnd.x, y: pStart.y });
    }
    rawPoints.push(pEnd);
  } else {
    if (pStart.y !== corridorY) {
      rawPoints.push({ x: pStart.x, y: corridorY });
    }
    if (pEnd.x !== pStart.x && pEnd.y !== corridorY) {
      rawPoints.push({ x: pEnd.x, y: corridorY });
    }
    rawPoints.push(pEnd);
  }

  // Loại bỏ điểm trùng liên tiếp và điểm nằm giữa 2 điểm cùng hàng/cùng cột
  const deduped: MapPoint[] = [];
  for (const pt of rawPoints) {
    const prev = deduped[deduped.length - 1];
    if (!prev || prev.x !== pt.x || prev.y !== pt.y) {
      deduped.push(pt);
    }
  }

  const simplified: MapPoint[] = [];
  for (const pt of deduped) {
    while (simplified.length >= 2) {
      const a = simplified[simplified.length - 2];
      const b = simplified[simplified.length - 1];
      const sameX = a.x === b.x && b.x === pt.x;
      const sameY = a.y === b.y && b.y === pt.y;
      if (sameX || sameY) {
        simplified.pop();
      } else {
        break;
      }
    }
    simplified.push(pt);
  }

  return simplified;
}
