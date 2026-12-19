import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  ChevronDown,
  MapPin,
  Maximize2,
  Navigation,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  HOSPITAL_SIMULATED_MAP,
  type MapFloor,
  type MapNode,
  type RoomVisualGroup,
} from '../data/hospitalMap';
import { vi } from '../i18n/vi';
import {
  buildFloorOrthogonalPolyline,
  findNodeByServicePointCode,
  findShortestMapRoute,
  searchMapNodes,
  type MapPoint,
} from '../utils/mapRouting';
import { PageTitle } from './ProfilePage';

interface RoomBounds {
  x: number;
  y: number;
  w: number;
  h: number;
  rx?: number;
}

const NODE_BOUNDS: Record<string, RoomBounds> = {
  // Tầng trệt
  'NODE-SUPPORT-G': { x: 60, y: 46, w: 157, h: 124 },
  'NODE-BILLING-G': { x: 217, y: 46, w: 157, h: 124 },
  'NODE-LIFT-G': { x: 374, y: 46, w: 66, h: 124 },
  'NODE-STAIR-G': { x: 440, y: 46, w: 66, h: 124 },
  'NODE-FIRSTAID-G': { x: 506, y: 46, w: 314, h: 124 },
  'NODE-WC-G': { x: 12, y: 158, w: 48, h: 74, rx: 10 },
  'NODE-WC-G2': { x: 820, y: 158, w: 48, h: 74, rx: 10 },
  'NODE-PHARMACY-G': { x: 60, y: 220, w: 210, h: 124 },
  'NODE-SP-REC': { x: 350, y: 288, w: 180, h: 56, rx: 14 },
  'NODE-ENTRANCE-G': { x: 378, y: 352, w: 124, h: 30, rx: 9 },
  'NODE-CAFETERIA-G': { x: 610, y: 220, w: 210, h: 124 },

  // Tầng 1
  'NODE-WC-1A': { x: 12, y: 158, w: 48, h: 74, rx: 10 },
  'NODE-WC-1B': { x: 820, y: 158, w: 48, h: 74, rx: 10 },
  'NODE-SP-INT': { x: 60, y: 46, w: 78.5, h: 124 },
  'NODE-SP-EYE': { x: 138.5, y: 46, w: 78.5, h: 124 },
  'NODE-SP-ENT': { x: 217, y: 46, w: 78.5, h: 124 },
  'NODE-SP-DENT': { x: 295.5, y: 46, w: 78.5, h: 124 },
  'NODE-LIFT-1': { x: 374, y: 46, w: 66, h: 124 },
  'NODE-STAIR-1': { x: 440, y: 46, w: 66, h: 124 },
  'NODE-SP-XRAY': { x: 506, y: 46, w: 157, h: 124 },
  'NODE-SP-LAB': { x: 663, y: 46, w: 157, h: 124 },
  'NODE-SP-DERM': { x: 60, y: 220, w: 88, h: 124 },
  'NODE-SP-MSK': { x: 148, y: 220, w: 88, h: 124 },
  'NODE-SP-GYN': { x: 236, y: 220, w: 88, h: 124 },
  'NODE-SP-US': { x: 556, y: 220, w: 132, h: 124 },
  'NODE-SP-ECG': { x: 688, y: 220, w: 132, h: 124 },

  // Tầng 2
  'NODE-WC-2L': { x: 12, y: 158, w: 48, h: 74, rx: 10 },
  'NODE-WC-2': { x: 820, y: 158, w: 48, h: 74, rx: 10 },
  'NODE-SP-CARD': { x: 60, y: 46, w: 157, h: 124 },
  'NODE-SP-RESP': { x: 217, y: 46, w: 157, h: 124 },
  'NODE-LIFT-2': { x: 374, y: 46, w: 66, h: 124 },
  'NODE-STAIR-2': { x: 440, y: 46, w: 66, h: 124 },
  'NODE-SP-NUTR': { x: 506, y: 46, w: 157, h: 124 },
  'NODE-NEURO-2': { x: 663, y: 46, w: 157, h: 124 },
  'NODE-MRI-CT-2': { x: 60, y: 220, w: 132, h: 124 },
  'NODE-ENDOSCOPY-2': { x: 192, y: 220, w: 132, h: 124 },
  'NODE-REHAB-2': { x: 556, y: 220, w: 132, h: 124 },
  'NODE-AFTERCARE-2': { x: 688, y: 220, w: 132, h: 124 },

  // Tầng 3
  'NODE-WC-3L': { x: 12, y: 158, w: 48, h: 74, rx: 10 },
  'NODE-WC-3': { x: 820, y: 158, w: 48, h: 74, rx: 10 },
  'NODE-SURGERY-3': { x: 60, y: 46, w: 157, h: 124 },
  'NODE-ICU-3': { x: 217, y: 46, w: 157, h: 124 },
  'NODE-LIFT-3': { x: 374, y: 46, w: 66, h: 124 },
  'NODE-STAIR-3': { x: 440, y: 46, w: 66, h: 124 },
  'NODE-OBGYN-PED-3': { x: 506, y: 46, w: 157, h: 124 },
  'NODE-INPATIENT-3': { x: 663, y: 46, w: 157, h: 124 },
  'NODE-WARD-A-3': { x: 60, y: 220, w: 132, h: 124 },
  'NODE-WARD-B-3': { x: 192, y: 220, w: 132, h: 124 },
  'NODE-NURSING-3': { x: 556, y: 220, w: 132, h: 124 },
  'NODE-CSSD-3': { x: 688, y: 220, w: 132, h: 124 },
};

function getGroupColors(
  group: RoomVisualGroup | undefined,
  isStart: boolean,
  isTarget: boolean,
  isOnRoute: boolean,
) {
  if (isTarget) {
    return {
      fill: '#d1fae5',
      stroke: '#059669',
      text: '#064e3b',
      subText: '#047857',
      iconColor: '#059669',
    };
  }
  if (isStart) {
    return {
      fill: '#dbeafe',
      stroke: '#2563eb',
      text: '#1e3a8a',
      subText: '#1d4ed8',
      iconColor: '#2563eb',
    };
  }

  let fill = '#f8fafc';
  let iconColor = '#0f5257';

  switch (group) {
    case 'CLINICAL':
    case 'PARACLINICAL':
    case 'SUPPORT':
      fill = isOnRoute ? '#dbeafe' : '#eef6ff';
      iconColor = '#0369a1';
      break;
    case 'EMERGENCY':
      fill = isOnRoute ? '#ffe4e6' : '#fff1f2';
      iconColor = '#e11d48';
      break;
    case 'AMENITY_PHARMACY':
      fill = isOnRoute ? '#d1fae5' : '#ecfdf5';
      iconColor = '#059669';
      break;
    case 'AMENITY_FOOD':
      fill = isOnRoute ? '#fef3c7' : '#fff9eb';
      iconColor = '#d97706';
      break;
    case 'ENTRANCE':
      fill = '#0f5257';
      iconColor = '#ffffff';
      return {
        fill,
        stroke: '#0f5257',
        text: '#ffffff',
        subText: '#ccfbf1',
        iconColor,
      };
    case 'CONNECTOR':
    case 'WC':
      fill = isOnRoute ? '#e0f2fe' : '#ffffff';
      iconColor = '#0f5257';
      break;
    default:
      fill = '#ffffff';
  }

  return {
    fill,
    stroke: isOnRoute ? '#2563eb' : '#47787c',
    text: '#0f172a',
    subText: '#475569',
    iconColor,
  };
}

function hasSpecialRoomIcon(node: MapNode): boolean {
  const id = node.id;
  return (
    id.includes('LIFT') ||
    id.includes('STAIR') ||
    node.visualGroup === 'WC' ||
    id === 'NODE-FIRSTAID-G' ||
    id === 'NODE-ICU-3' ||
    id === 'NODE-PHARMACY-G' ||
    id === 'NODE-CAFETERIA-G'
  );
}

function renderRoomIcon(node: MapNode, cx: number, cy: number, color: string) {
  const id = node.id;

  if (id.includes('LIFT')) {
    return (
      <g transform={`translate(${cx}, ${cy})`} stroke={color} fill="none" strokeWidth="1.6">
        <rect x="-14" y="-13" width="28" height="24" rx="3" fill="#ffffff" fillOpacity="0.6" />
        <line x1="0" y1="-13" x2="0" y2="11" strokeDasharray="2 2" />
        <path d="M-7 -3 L-7 6 M-9 0 L-7 -3 L-5 0" strokeWidth="1.5" />
        <path d="M7 6 L7 -3 M5 3 L7 6 L9 3" strokeWidth="1.5" />
      </g>
    );
  }

  if (id.includes('STAIR')) {
    return (
      <g transform={`translate(${cx}, ${cy})`} stroke={color} fill="none" strokeWidth="1.8" strokeLinecap="round">
        <polyline points="-13,9 -6,9 -6,3 1,3 1,-3 8,-3 8,-9 14,-9" />
        <path d="M-12,-4 L-2,-12 M-6,-12 L-2,-12 L-2,-8" strokeWidth="1.4" />
      </g>
    );
  }

  if (node.visualGroup === 'WC') {
    return (
      <g transform={`translate(${cx}, ${cy - 4})`} fill={color}>
        <circle cx="-6" cy="-5" r="2.8" />
        <rect x="-9" y="-1" width="6" height="9" rx="2" />
        <circle cx="6" cy="-5" r="2.8" />
        <polygon points="3,-1 9,-1 11,8 1,8" />
      </g>
    );
  }

  if (id === 'NODE-FIRSTAID-G' || id === 'NODE-ICU-3') {
    return (
      <g transform={`translate(${cx}, ${cy})`}>
        <circle cx="0" cy="0" r="13" fill="#ef4444" />
        <rect x="-7" y="-2.5" width="14" height="5" rx="1" fill="#ffffff" />
        <rect x="-2.5" y="-7" width="5" height="14" rx="1" fill="#ffffff" />
      </g>
    );
  }

  if (id === 'NODE-PHARMACY-G') {
    return (
      <g transform={`translate(${cx}, ${cy})`} stroke={color} fill="none" strokeWidth="1.8" strokeLinecap="round">
        <rect x="-11" y="-10" width="22" height="20" rx="4" fill="#ffffff" fillOpacity="0.65" />
        <line x1="0" y1="-5" x2="0" y2="5" strokeWidth="2.4" />
        <line x1="-5" y1="0" x2="5" y2="0" strokeWidth="2.4" />
      </g>
    );
  }

  if (id === 'NODE-CAFETERIA-G') {
    return (
      <g transform={`translate(${cx}, ${cy})`} stroke={color} fill="none" strokeWidth="1.8" strokeLinecap="round">
        <line x1="-6" y1="-10" x2="-6" y2="10" />
        <path d="M-9,-10 L-9,-3 Q-6,-1 -3,-3 L-3,-10" />
        <ellipse cx="6" cy="-6" rx="4" ry="5.5" fill={color} fillOpacity="0.2" />
        <line x1="6" y1="-0.5" x2="6" y2="10" />
      </g>
    );
  }

  return null;
}

function renderWaitingBenchGroup(cx: number, cy: number, title: string, withPlants = true) {
  return (
    <g>
      <text x={cx} y={cy - 22} textAnchor="middle" fontSize="11.5" fontWeight="800" fill="#0f172a">
        {title}
      </text>
      {withPlants && (
        <>
          <g transform={`translate(${cx - 98}, ${cy + 6})`}>
            <rect x="-5" y="4" width="10" height="9" rx="2" fill="#94a3b8" />
            <circle cx="0" cy="-2" r="7" fill="#22c55e" fillOpacity="0.85" />
          </g>
          <g transform={`translate(${cx + 98}, ${cy + 6})`}>
            <rect x="-5" y="4" width="10" height="9" rx="2" fill="#94a3b8" />
            <circle cx="0" cy="-2" r="7" fill="#22c55e" fillOpacity="0.85" />
          </g>
        </>
      )}
      {[-42, 42].map((dx) => (
        <g key={dx} transform={`translate(${cx + dx}, ${cy + 4})`}>
          <rect x="-34" y="-10" width="68" height="22" rx="5" fill="#e2e8f0" stroke="#64748b" strokeWidth="1.3" />
          <line x1="-17" y1="-10" x2="-17" y2="12" stroke="#94a3b8" strokeWidth="1" />
          <line x1="0" y1="-10" x2="0" y2="12" stroke="#94a3b8" strokeWidth="1" />
          <line x1="17" y1="-10" x2="17" y2="12" stroke="#94a3b8" strokeWidth="1" />
        </g>
      ))}
    </g>
  );
}

function getNodeDoorAnchor(node: MapNode): MapPoint {
  const bounds = NODE_BOUNDS[node.id];
  if (!bounds) return { x: node.x, y: node.y };
  if (node.visualGroup === 'WC') {
    return bounds.x < 60
      ? { x: bounds.x + bounds.w, y: bounds.y + bounds.h / 2 }
      : { x: bounds.x, y: bounds.y + bounds.h / 2 };
  }
  if (node.id === 'NODE-ENTRANCE-G') return { x: 440, y: 352 };
  if (node.id === 'NODE-SP-REC') return { x: 440, y: 288 };
  if (bounds.y + bounds.h <= 170) {
    return { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h };
  }
  if (bounds.y >= 220) {
    return { x: bounds.x + bounds.w / 2, y: bounds.y };
  }
  return { x: node.x, y: node.y };
}

interface FloorSvgCardProps {
  floor: MapFloor;
  fromNodeId: string;
  toNodeId: string;
  selectedRoomNode: MapNode | null;
  routePathNodeIds: string[];
  nodeById: Map<string, MapNode>;
  hasRouteOnFloor: boolean;
  isFullscreenCell?: boolean;
  onSelectRoom: (node: MapNode) => void;
}

function FloorSvgCard({
  floor,
  fromNodeId,
  toNodeId,
  selectedRoomNode,
  routePathNodeIds,
  nodeById,
  hasRouteOnFloor,
  isFullscreenCell = false,
  onSelectRoom,
}: FloorSvgCardProps) {
  const routeNodeSet = useMemo(() => new Set(routePathNodeIds), [routePathNodeIds]);

  const floorNodes = useMemo(
    () =>
      HOSPITAL_SIMULATED_MAP.nodes.filter(
        (n) => n.floorId === floor.id && n.kind !== 'ISOLATED',
      ),
    [floor.id],
  );

  // Chia routePathNodeIds thành các đoạn liên tiếp thuộc tầng này và rút gọn thành 1 polyline sạch không thừa
  const floorPolylines = useMemo(() => {
    const segments: MapNode[][] = [];
    let current: MapNode[] = [];
    for (const id of routePathNodeIds) {
      const node = nodeById.get(id);
      if (node && node.floorId === floor.id && node.kind !== 'ISOLATED') {
        current.push(node);
      } else if (current.length > 0) {
        segments.push(current);
        current = [];
      }
    }
    if (current.length > 0) segments.push(current);

    return segments
      .map((seg) => buildFloorOrthogonalPolyline(seg, 182, getNodeDoorAnchor))
      .filter((pts) => pts.length >= 2);
  }, [floor.id, nodeById, routePathNodeIds]);

  return (
    <div
      className={`relative rounded-2xl border bg-white shadow-sm transition ${
        isFullscreenCell ? 'flex h-full min-h-0 flex-col justify-center p-1.5' : 'p-2'
      } ${
        hasRouteOnFloor ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-300'
      }`}
    >
      <div className={isFullscreenCell ? 'h-full w-full min-h-0' : ''}>
        <svg
          viewBox="6 38 868 348"
          preserveAspectRatio="xMidYMid meet"
          className={`mx-auto block ${isFullscreenCell ? 'h-full w-full' : 'h-auto w-full'}`}
          role="img"
          aria-label={floor.label}
        >
          {/* Khung mặt bằng bên trong */}
          <rect x="60" y="46" width="760" height="298" fill="#ffffff" stroke="#336d72" strokeWidth="2.4" />

          {/* Dải hành lang trục ngang sạch sẽ ở giữa */}
          <rect x="60" y="170" width="760" height="50" fill="#f8fafc" stroke="#47787c" strokeWidth="1.2" />

          {/* Khối Khu chờ & trang trí giữa hàng dưới */}
          {floor.id === 'GROUND' && (
            <>
              <rect x="270" y="220" width="340" height="124" fill="#f8fafc" stroke="#47787c" strokeWidth="1.4" />
              {renderWaitingBenchGroup(440, 256, 'KHU CHỜ BỆNH NHÂN', true)}
            </>
          )}

          {floor.id === 'FLOOR_1' && (
            <>
              <rect x="324" y="220" width="232" height="124" fill="#f8fafc" stroke="#47787c" strokeWidth="1.4" />
              {renderWaitingBenchGroup(440, 286, 'KHU CHỜ', true)}
            </>
          )}

          {floor.id === 'FLOOR_2' && (
            <>
              <rect x="324" y="220" width="232" height="124" fill="#f8fafc" stroke="#47787c" strokeWidth="1.4" />
              {renderWaitingBenchGroup(440, 286, 'KHU CHỜ', true)}
            </>
          )}

          {floor.id === 'FLOOR_3' && (
            <>
              <rect x="324" y="220" width="232" height="124" fill="#f8fafc" stroke="#47787c" strokeWidth="1.4" />
              {renderWaitingBenchGroup(440, 286, 'SẢNH CHỜ THÂN NHÂN', true)}
            </>
          )}

          {/* Các phòng & tiện ích liền vách */}
          {floorNodes
            .filter((n) => n.kind !== 'CORRIDOR')
            .map((node) => {
              const bounds = NODE_BOUNDS[node.id];
              if (!bounds) return null;

              const isStart = node.id === fromNodeId;
              const isTarget = node.id === toNodeId;
              const isOnRoute = routeNodeSet.has(node.id);
              const isSelected = selectedRoomNode?.id === node.id;
              const colors = getGroupColors(node.visualGroup, isStart, isTarget, isOnRoute);
              const cx = bounds.x + bounds.w / 2;
              const cy = bounds.y + bounds.h / 2;
              const isCompact = bounds.w <= 92;

              const topBadge = node.servicePointCode
                ? `${node.roomNumber?.split('·')[0].trim()} · ${node.servicePointCode}`
                : '';

              return (
                <g
                  key={node.id}
                  onClick={() => onSelectRoom(node)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={bounds.x}
                    y={bounds.y}
                    width={bounds.w}
                    height={bounds.h}
                    rx={bounds.rx ?? 0}
                    fill={colors.fill}
                    stroke={colors.stroke}
                    strokeWidth={isStart || isTarget || isSelected ? 2.8 : 1.8}
                  />

                  {/* Nét cánh cửa kiến trúc mở ra hành lang */}
                  {bounds.y < 170 && node.kind !== 'CONNECTOR' && (
                    <g>
                      <line
                        x1={cx - 10}
                        y1={bounds.y + bounds.h}
                        x2={cx + 10}
                        y2={bounds.y + bounds.h}
                        stroke="#ffffff"
                        strokeWidth="3.2"
                      />
                      <path
                        d={`M ${cx - 10} ${bounds.y + bounds.h} Q ${cx - 10} ${bounds.y + bounds.h - 11} ${cx} ${bounds.y + bounds.h}`}
                        fill="none"
                        stroke={colors.stroke}
                        strokeWidth="1.2"
                      />
                    </g>
                  )}
                  {bounds.y >= 220 && node.id !== 'NODE-ENTRANCE-G' && node.id !== 'NODE-SP-REC' && (
                    <g>
                      <line
                        x1={cx - 10}
                        y1={bounds.y}
                        x2={cx + 10}
                        y2={bounds.y}
                        stroke="#ffffff"
                        strokeWidth="3.2"
                      />
                      <path
                        d={`M ${cx - 10} ${bounds.y} Q ${cx - 10} ${bounds.y + 11} ${cx} ${bounds.y}`}
                        fill="none"
                        stroke={colors.stroke}
                        strokeWidth="1.2"
                      />
                    </g>
                  )}

                  {/* Chi tiết bàn ăn tròn trong Khu đồ ăn */}
                  {node.id === 'NODE-CAFETERIA-G' && (
                    <g opacity="0.9">
                      {[cx - 42, cx + 42].map((tx) => (
                        <g key={tx}>
                          <circle cx={tx} cy={bounds.y + 98} r="11" fill="#ffffff" stroke="#d97706" strokeWidth="1.4" />
                          <circle cx={tx - 16} cy={bounds.y + 98} r="4" fill="#fdba74" stroke="#d97706" />
                          <circle cx={tx + 16} cy={bounds.y + 98} r="4" fill="#fdba74" stroke="#d97706" />
                        </g>
                      ))}
                    </g>
                  )}

                  {/* Mũi tên ở Lối vào chính */}
                  {node.id === 'NODE-ENTRANCE-G' && (
                    <text x={cx} y={bounds.y - 3} textAnchor="middle" fontSize="11" fontWeight="900" fill="#0f5257">
                      ↑
                    </text>
                  )}

                  {/* Icon + chữ theo hình dáng phòng */}
                  {node.visualGroup === 'WC' ? (
                    <>
                      {renderRoomIcon(node, cx, cy - 2, colors.iconColor)}
                      <text x={cx} y={cy + 22} textAnchor="middle" fontSize="12" fontWeight="900" fill={colors.text}>
                        WC
                      </text>
                    </>
                  ) : node.id === 'NODE-ENTRANCE-G' ? (
                    <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="900" fill={colors.text}>
                      LỐI VÀO CHÍNH
                    </text>
                  ) : node.id === 'NODE-SP-REC' ? (
                    <>
                      <text x={cx} y={cy - 4} textAnchor="middle" fontSize="12" fontWeight="900" fill={colors.text}>
                        LỄ TÂN · SP-REC
                      </text>
                      <text x={cx} y={cy + 13} textAnchor="middle" fontSize="10" fontWeight="700" fill={colors.subText}>
                        Quầy tiếp nhận &amp; QR
                      </text>
                    </>
                  ) : (
                    (() => {
                      const hasIcon = hasSpecialRoomIcon(node);
                      const isCafeteria = node.id === 'NODE-CAFETERIA-G';
                      return (
                        <>
                          {hasIcon &&
                            renderRoomIcon(
                              node,
                              cx,
                              isCafeteria ? bounds.y + 34 : cy - 19,
                              colors.iconColor,
                            )}
                          {topBadge && (
                            <text
                              x={cx}
                              y={isCafeteria ? bounds.y + 58 : hasIcon ? cy + 6 : cy - 5}
                              textAnchor="middle"
                              fontSize={isCompact ? '8.4' : '9.8'}
                              fontWeight="800"
                              fill={colors.subText}
                            >
                              {topBadge}
                            </text>
                          )}
                          <text
                            x={cx}
                            y={
                              isCafeteria
                                ? bounds.y + 73
                                : hasIcon
                                ? topBadge
                                  ? cy + 22
                                  : cy + 16
                                : topBadge
                                ? cy + 13
                                : cy + 4
                            }
                            textAnchor="middle"
                            fontSize={isCompact ? '9.2' : '11.5'}
                            fontWeight="800"
                            fill={colors.text}
                          >
                            {(node.shortLabel ?? node.label).toUpperCase()}
                          </text>
                        </>
                      );
                    })()
                  )}

                  {/* Viền focus khi bấm chọn xem phòng */}
                  {isSelected && (
                    <rect
                      x={bounds.x + 2}
                      y={bounds.y + 2}
                      width={bounds.w - 4}
                      height={bounds.h - 4}
                      rx={Math.max(0, (bounds.rx ?? 0) - 2)}
                      fill="none"
                      stroke="#0ea5e9"
                      strokeWidth="2.5"
                      strokeDasharray="5 3"
                    />
                  )}

                </g>
              );
            })}

          {/* Đường đi liền mạch vuông góc 90 độ ở làn trên hành lang (y=182) tránh đè chữ tên tầng */}
          {floorPolylines.map((points, idx) => {
            const pointsAttr = points.map((pt) => `${pt.x},${pt.y}`).join(' ');
            return (
              <g key={`poly-${floor.id}-${idx}`} pointerEvents="none">
                <polyline
                  points={pointsAttr}
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.14"
                />
                <polyline
                  points={pointsAttr}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="3.2"
                  strokeDasharray="10 10"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.88"
                />
              </g>
            );
          })}

          {/* Đánh dấu điểm bắt đầu (chấm tròn đỏ) và điểm kết thúc (nhãn ĐÍCH trắng-đỏ) ở đầu/cuối hướng dẫn đường đi */}
          {(() => {
            if (routePathNodeIds.length === 0) return null;
            const startNode =
              routePathNodeIds[0] === fromNodeId ? nodeById.get(fromNodeId) : undefined;
            const endNode =
              routePathNodeIds[routePathNodeIds.length - 1] === toNodeId
                ? nodeById.get(toNodeId)
                : undefined;
            const showStart = startNode?.floorId === floor.id;
            const showEnd = endNode?.floorId === floor.id;
            if (!showStart && !showEnd) return null;

            const startAnchor = startNode ? getNodeDoorAnchor(startNode) : null;
            const endAnchor = endNode ? getNodeDoorAnchor(endNode) : null;
            const sameNode = Boolean(startNode && endNode && startNode.id === endNode.id);

            return (
              <g pointerEvents="none">
                {showStart && startAnchor && (
                  <circle
                    cx={sameNode ? startAnchor.x - 24 : startAnchor.x}
                    cy={startAnchor.y}
                    r="5.5"
                    fill="#dc2626"
                    stroke="#ffffff"
                    strokeWidth="1.8"
                  />
                )}
                {showEnd && endAnchor && (
                  <g transform={`translate(${endAnchor.x}, ${endAnchor.y})`}>
                    <rect
                      x="-17"
                      y="-8"
                      width="34"
                      height="16"
                      rx="4"
                      fill="#ffffff"
                      stroke="#dc2626"
                      strokeWidth="1.6"
                    />
                    <text
                      x="0"
                      y="3"
                      textAnchor="middle"
                      fontSize="8.5"
                      fontWeight="900"
                      fill="#dc2626"
                    >
                      ĐÍCH
                    </text>
                  </g>
                )}
              </g>
            );
          })()}

          {/* Tên tầng nằm ở nửa dưới hành lang (y=211) với viền halo trắng để luôn đọc rõ */}
          <text
            x="440"
            y="211"
            textAnchor="middle"
            fontSize="14"
            fontWeight="900"
            letterSpacing="3.5"
            fill="#64748b"
            stroke="#f8fafc"
            strokeWidth="5"
            style={{ paintOrder: 'stroke' }}
            opacity="0.85"
            pointerEvents="none"
          >
            {floor.shortLabel.toUpperCase()}
          </text>
        </svg>
      </div>
    </div>
  );
}

interface MapNodeComboboxProps {
  label: string;
  nodes: MapNode[];
  selectedId: string;
  onSelect: (nodeId: string) => void;
}

function formatNodeDisplay(node: MapNode | undefined, allNodes: MapNode[]): string {
  if (!node) return '';
  const prefix = node.servicePointCode ? `${node.servicePointCode} · ` : '';
  const duplicateCount = allNodes.filter((n) => n.label === node.label).length;
  const suffix = duplicateCount > 1 ? ` · ${node.roomNumber ?? node.zone}` : '';
  return `${prefix}${node.label}${suffix}`;
}

function MapNodeCombobox({ label, nodes, selectedId, onSelect }: MapNodeComboboxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedId),
    [nodes, selectedId],
  );

  const filteredNodes = useMemo(() => searchMapNodes(nodes, query), [nodes, query]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setQuery('');
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function chooseNode(nodeId: string) {
    onSelect(nodeId);
    setIsOpen(false);
    setQuery('');
  }

  return (
    <div ref={containerRef} className="relative text-sm">
      <span className="block text-sm font-bold text-slate-800 mb-1.5">{label}</span>
      <div
        className={`flex items-center gap-2 rounded-xl border bg-white px-3 py-2.5 transition ${
          isOpen
            ? 'border-teal-700 ring-2 ring-teal-100'
            : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        <Search size={15} className="shrink-0 text-slate-400" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-label={label}
          value={isOpen ? query : formatNodeDisplay(selectedNode, nodes)}
          placeholder={vi.hospitalMapSearchPlaceholder}
          onFocus={() => {
            setIsOpen(true);
            setQuery('');
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setIsOpen(false);
              setQuery('');
              inputRef.current?.blur();
            } else if (event.key === 'Enter' && filteredNodes.length > 0) {
              event.preventDefault();
              chooseNode(filteredNodes[0].id);
              inputRef.current?.blur();
            }
          }}
          className="w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none"
        />
        {isOpen && query ? (
          <button
            type="button"
            aria-label={vi.hospitalMapClearSearch}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={13} />
          </button>
        ) : (
          <button
            type="button"
            tabIndex={-1}
            aria-label={label}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (isOpen) {
                setIsOpen(false);
                setQuery('');
              } else {
                setIsOpen(true);
                inputRef.current?.focus();
              }
            }}
            className="rounded p-0.5 text-slate-400 hover:text-slate-700"
          >
            <ChevronDown size={14} className={`transition ${isOpen ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>

      {isOpen && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 z-40 mt-1 max-h-64 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl"
        >
          {filteredNodes.length === 0 ? (
            <li className="px-3 py-3 text-center text-xs text-slate-500">
              {vi.hospitalMapSearchEmpty}
            </li>
          ) : (
            filteredNodes.map((node) => {
              const isActive = node.id === selectedId;
              return (
                <li key={node.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => chooseNode(node.id)}
                    className={`w-full rounded-xl px-2.5 py-2 text-left transition ${
                      isActive
                        ? 'bg-teal-50 text-teal-950 ring-1 ring-teal-200'
                        : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs">
                      {node.servicePointCode && (
                        <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-extrabold text-blue-800">
                          {node.servicePointCode}
                        </span>
                      )}
                      <span className="truncate">{node.label}</span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-500">
                      {node.roomNumber ?? node.zone}
                      {node.services.length > 0 ? ` · ${node.services.join(', ')}` : ''}
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}

export function HospitalMapFullscreenModal({
  isOpen,
  fromNodeId,
  toNodeId,
  onClose,
  onSelectRoom,
}: {
  isOpen: boolean;
  fromNodeId: string;
  toNodeId: string;
  onClose: () => void;
  onSelectRoom?: (node: MapNode) => void;
}) {
  const route = useMemo(
    () => findShortestMapRoute(fromNodeId, toNodeId),
    [fromNodeId, toNodeId],
  );

  const nodeById = useMemo(
    () => new Map(HOSPITAL_SIMULATED_MAP.nodes.map((n) => [n.id, n])),
    [],
  );

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={vi.hospitalMapTitle}
      className="fixed inset-0 z-[9999] bg-[#f6f9f9] p-2 overflow-y-auto md:overflow-hidden"
    >
      <div className="relative grid h-full w-full gap-2 md:grid-cols-2 md:grid-rows-2">
        {HOSPITAL_SIMULATED_MAP.floors.map((floor) => (
          <FloorSvgCard
            key={`fs-${floor.id}`}
            floor={floor}
            fromNodeId={fromNodeId}
            toNodeId={toNodeId}
            selectedRoomNode={null}
            routePathNodeIds={route.pathNodeIds}
            nodeById={nodeById}
            hasRouteOnFloor={route.involvedFloorIds.includes(floor.id)}
            isFullscreenCell
            onSelectRoom={(node) => {
              onSelectRoom?.(node);
            }}
          />
        ))}

        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng cửa sổ phóng to"
          title="Đóng (Esc)"
          className="fixed right-4 top-4 z-[10000] flex h-8 w-8 items-center justify-center rounded-lg border border-rose-700 bg-rose-600 text-white shadow-sm transition hover:bg-rose-700 hover:scale-105 md:absolute md:right-2.5 md:top-2.5"
        >
          <X size={16} strokeWidth={2.6} />
        </button>
      </div>
    </div>,
    document.body,
  );
}

export function HospitalMapPage({
  initialTargetCode,
}: {
  initialTargetCode?: string | null;
}) {
  const destinationNodes = useMemo(
    () =>
      HOSPITAL_SIMULATED_MAP.nodes.filter(
        (n) => n.kind === 'SERVICE_POINT' || n.kind === 'FACILITY',
      ),
    [],
  );

  const startCandidateNodes = useMemo(
    () =>
      HOSPITAL_SIMULATED_MAP.nodes.filter(
        (n) =>
          n.kind === 'SERVICE_POINT' ||
          n.kind === 'CONNECTOR' ||
          n.kind === 'FACILITY' ||
          n.kind === 'ISOLATED',
      ),
    [],
  );

  const defaultTargetId = useMemo(() => {
    const matched = findNodeByServicePointCode(initialTargetCode);
    return matched?.id ?? 'NODE-SP-INT';
  }, [initialTargetCode]);

  const [fromNodeId, setFromNodeId] = useState<string>('NODE-ENTRANCE-G');
  const [toNodeId, setToNodeId] = useState<string>(defaultTargetId);
  const [isFullscreenAll, setIsFullscreenAll] = useState(false);
  const [selectedRoomNode, setSelectedRoomNode] = useState<MapNode | null>(() => {
    return HOSPITAL_SIMULATED_MAP.nodes.find((n) => n.id === defaultTargetId) ?? null;
  });

  useEffect(() => {
    if (!initialTargetCode) return;
    const matched = findNodeByServicePointCode(initialTargetCode);
    if (matched) {
      setToNodeId(matched.id);
      setSelectedRoomNode(matched);
    }
  }, [initialTargetCode]);

  const route = useMemo(
    () => findShortestMapRoute(fromNodeId, toNodeId),
    [fromNodeId, toNodeId],
  );

  const nodeById = useMemo(
    () => new Map(HOSPITAL_SIMULATED_MAP.nodes.map((n) => [n.id, n])),
    [],
  );

  function jumpToTarget(nodeId: string) {
    const node = nodeById.get(nodeId);
    if (!node) return;
    setToNodeId(node.id);
    setSelectedRoomNode(node);
  }

  function swapStartAndTarget() {
    const canSwapTarget = destinationNodes.some((n) => n.id === fromNodeId);
    const canSwapStart = startCandidateNodes.some((n) => n.id === toNodeId);
    if (!canSwapTarget || !canSwapStart) return;
    setFromNodeId(toNodeId);
    setToNodeId(fromNodeId);
  }

  function resetSelection() {
    setFromNodeId('');
    setToNodeId('');
    setSelectedRoomNode(null);
  }

  const hasAnySelection = Boolean(fromNodeId || toNodeId || selectedRoomNode);

  const renderDetailsAndRoutePanel = () => (
    <div className="space-y-4">
      {selectedRoomNode && (
        <div className="rounded-2xl border-2 border-teal-700/30 bg-white p-4 text-xs shadow-sm space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-sm text-slate-900 flex items-center gap-1.5">
              <MapPin size={15} className="text-teal-700" />
              {selectedRoomNode.label}
            </strong>
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedRoomNode.servicePointCode && (
                <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-blue-800">
                  {vi.hospitalMapRoomCodePrefix}: {selectedRoomNode.servicePointCode}
                </span>
              )}
              {startCandidateNodes.some((n) => n.id === selectedRoomNode.id) && (
                <button
                  type="button"
                  onClick={() => setFromNodeId(selectedRoomNode.id)}
                  className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-50"
                >
                  {vi.hospitalMapSetStartBtn}
                </button>
              )}
              {destinationNodes.some((n) => n.id === selectedRoomNode.id) && (
                <button
                  type="button"
                  onClick={() => jumpToTarget(selectedRoomNode.id)}
                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                >
                  {vi.hospitalMapSetTargetBtn}
                </button>
              )}
              <button
                type="button"
                onClick={resetSelection}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw size={12} />
                {vi.hospitalMapResetBtn}
              </button>
            </div>
          </div>
          <p className="text-slate-600">
            {selectedRoomNode.roomNumber ?? selectedRoomNode.zone} · {selectedRoomNode.zone}
          </p>
          {selectedRoomNode.services.length > 0 && (
            <p className="text-slate-700">
              <strong>{vi.hospitalMapRoomServicesLabel}:</strong>{' '}
              {selectedRoomNode.services.join(', ')}
            </p>
          )}
        </div>
      )}

      {route.found && (
        <section className="rounded-2xl border-2 border-teal-700/30 bg-white p-4 shadow-sm space-y-2.5">
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Navigation size={16} className="text-teal-700" />
            {vi.hospitalMapRouteStepsTitle(route.totalDistanceMeters)}
          </h3>
          <ol className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
            {route.steps.map((step, index) => (
              <li
                key={`${step.node.id}-${index}`}
                className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-2.5 text-xs"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-100 text-[11px] font-black text-teal-900">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900">{step.instruction}</p>
                  <p className="text-[11px] text-slate-500">{step.node.zone}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );

  return (
    <section className="space-y-4">
      <PageTitle title={vi.hospitalMapTitle} />

      {/* Bộ chọn tuyến đi */}
      <div className="surface-card p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr_auto] md:items-end">
          <MapNodeCombobox
            label={vi.hospitalMapFromLabel}
            nodes={startCandidateNodes}
            selectedId={fromNodeId}
            onSelect={(nextId) => setFromNodeId(nextId)}
          />

          <button
            type="button"
            onClick={swapStartAndTarget}
            disabled={!destinationNodes.some((n) => n.id === fromNodeId) || !toNodeId}
            className="secondary-button h-10 px-3 text-xs disabled:opacity-40"
            title={vi.hospitalMapSwapBtn}
          >
            <ArrowLeftRight size={15} />
            <span className="md:hidden">{vi.hospitalMapSwapBtn}</span>
          </button>

          <MapNodeCombobox
            label={vi.hospitalMapToLabel}
            nodes={destinationNodes}
            selectedId={toNodeId}
            onSelect={(nextId) => jumpToTarget(nextId)}
          />

          <button
            type="button"
            onClick={resetSelection}
            disabled={!hasAnySelection}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
            title={vi.hospitalMapResetBtn}
          >
            <RotateCcw size={14} />
            <span>{vi.hospitalMapResetBtn}</span>
          </button>
        </div>
      </div>

      {fromNodeId !== '' && toNodeId !== '' && !route.found && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-bold">{vi.hospitalMapNoRouteTitle}</p>
            <p className="mt-0.5 text-xs leading-relaxed">{vi.hospitalMapNoRouteMessage}</p>
          </div>
        </div>
      )}

      {/* Khung SƠ ĐỒ BỆNH VIỆN 2x2 tối ưu 1 khung hình */}
      <div className="w-full rounded-3xl border border-slate-200 bg-[#f6f9f9] p-3 space-y-3">
        <div className="flex items-center justify-center gap-3">
          <div className="h-[2px] flex-1 bg-teal-700/40" />
          <div className="flex items-center gap-2 text-[#0f5257]">
            <Building2 size={20} />
            <h2 className="text-base sm:text-lg font-black tracking-wide uppercase">
              {vi.hospitalMapTitle}
            </h2>
          </div>
          <div className="h-[2px] flex-1 bg-teal-700/40" />
        </div>

        <div className="space-y-3">
          <div className="relative grid gap-3 md:grid-cols-2">
            {HOSPITAL_SIMULATED_MAP.floors.map((floor) => (
              <FloorSvgCard
                key={floor.id}
                floor={floor}
                fromNodeId={fromNodeId}
                toNodeId={toNodeId}
                selectedRoomNode={selectedRoomNode}
                routePathNodeIds={route.pathNodeIds}
                nodeById={nodeById}
                hasRouteOnFloor={route.involvedFloorIds.includes(floor.id)}
                onSelectRoom={setSelectedRoomNode}
              />
            ))}
            <button
              type="button"
              onClick={() => setIsFullscreenAll(true)}
              aria-label="Phóng to toàn màn hình 4 sơ đồ"
              title="Phóng to toàn màn hình 4 sơ đồ"
              className="absolute bottom-2.5 right-2.5 z-20 flex h-8 w-8 items-center justify-center rounded-lg border border-teal-700/40 bg-white/95 text-[#0f5257] shadow-sm transition hover:bg-teal-50 hover:scale-105"
            >
              <Maximize2 size={15} />
            </button>
          </div>
          {renderDetailsAndRoutePanel()}
        </div>
      </div>

      <HospitalMapFullscreenModal
        isOpen={isFullscreenAll}
        fromNodeId={fromNodeId}
        toNodeId={toNodeId}
        onClose={() => setIsFullscreenAll(false)}
        onSelectRoom={setSelectedRoomNode}
      />
    </section>
  );
}
