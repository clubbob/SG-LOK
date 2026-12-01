"use client";

import type { ReactNode } from 'react';
import Link from 'next/link';

type ValveHubCard = {
  href: string;
  title: string;
  description: string;
  accent: 'amber' | 'blue' | 'emerald' | 'indigo' | 'violet';
  icon: ReactNode;
};

const accentStyles: Record<ValveHubCard['accent'], { border: string; iconBg: string; iconText: string }> = {
  amber: { border: 'hover:border-amber-500', iconBg: 'bg-amber-100', iconText: 'text-amber-700' },
  blue: { border: 'hover:border-blue-500', iconBg: 'bg-blue-100', iconText: 'text-blue-600' },
  emerald: { border: 'hover:border-emerald-500', iconBg: 'bg-emerald-100', iconText: 'text-emerald-700' },
  indigo: { border: 'hover:border-indigo-500', iconBg: 'bg-indigo-100', iconText: 'text-indigo-600' },
  violet: { border: 'hover:border-violet-500', iconBg: 'bg-violet-100', iconText: 'text-violet-600' },
};

const registrationCards: ValveHubCard[] = [
  {
    href: '/admin/valve/materials',
    title: '자재 입출고 등록',
    description: '입고·출고·조정 전표를 등록하고 재고 잔액을 반영합니다.',
    accent: 'amber',
    icon: (
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
    ),
  },
  {
    href: '/admin/valve/categories',
    title: '자재 카테고리 관리',
    description: '제품·부품 카테고리와 사양 항목을 관리합니다.',
    accent: 'emerald',
    icon: (
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
    ),
  },
  {
    href: '/admin/valve/assembly-schedule',
    title: '조립 계획 등록',
    description: '목적·고객사·수량·기간을 포함한 조립 계획을 등록·수정합니다.',
    accent: 'indigo',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
      />
    ),
  },
];

const statusCards: ValveHubCard[] = [
  {
    href: '/admin/valve/stock',
    title: '자재 재고 현황',
    description: '제품·부품별 잔량, 부족 품목, 입·출·조정 이력을 조회합니다.',
    accent: 'blue',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M20 7l-8-4-8 4m16 0v10l-8 4m8-14l-8 4m0 10L4 17V7m8 4L4 7m8 4l8-4"
      />
    ),
  },
  {
    href: '/admin/valve/assembly-schedule-status',
    title: '조립 계획 현황',
    description: '계획·완료·잔여 수량, 조립 완료 등록 및 라인별 현황을 봅니다.',
    accent: 'violet',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"
      />
    ),
  },
];

function HubCard({ card }: { card: ValveHubCard }) {
  const style = accentStyles[card.accent];
  return (
    <Link href={card.href} className="block h-full">
      <div
        className={`bg-white rounded-lg shadow-sm p-5 sm:p-6 border-2 border-transparent ${style.border} hover:shadow-md transition-all h-full`}
      >
        <div className="flex items-start gap-4">
          <div className={`rounded-lg p-3 shrink-0 ${style.iconBg}`}>
            <svg
              className={`w-7 h-7 ${style.iconText}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden
            >
              {card.icon}
            </svg>
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-semibold text-gray-900">{card.title}</h2>
            <p className="text-sm text-gray-600 mt-1 leading-relaxed">{card.description}</p>
          </div>
        </div>
      </div>
    </Link>
  );
}

export default function AdminValvePage() {
  return (
    <div className="p-4 sm:p-8 max-w-5xl">
      <div className="mb-6 sm:mb-8">
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900">밸브관리</h1>
        <p className="text-sm sm:text-base text-gray-600 mt-2">
          자재 입출고·재고와 조립 계획·완료를 등록하고 현황을 조회합니다.{' '}
          <Link href="/admin/dashboard" className="text-blue-600 hover:underline whitespace-nowrap">
            관리자 대시보드
          </Link>
          에서 요약 지표도 확인할 수 있습니다.
        </p>
      </div>

      <section className="mb-8">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">등록·설정</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {registrationCards.map((card) => (
            <HubCard key={card.href} card={card} />
          ))}
        </div>
      </section>

      <section className="mb-8">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">현황·조회</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {statusCards.map((card) => (
            <HubCard key={card.href} card={card} />
          ))}
        </div>
      </section>

      <section className="bg-gradient-to-br from-slate-50 to-violet-50 rounded-xl border border-slate-200 p-5 sm:p-6">
        <h2 className="text-lg font-bold text-gray-900 mb-3">업무 흐름</h2>
        <ol className="space-y-3 text-sm text-gray-700">
          <li>
            <span className="font-semibold text-gray-900">1. 카테고리</span> — 제품·부품 사양을 정리한 뒤 입출고에
            사용합니다.
          </li>
          <li>
            <span className="font-semibold text-gray-900">2. 입출고</span> — 전표 등록으로 재고 잔액이 갱신됩니다.
          </li>
          <li>
            <span className="font-semibold text-gray-900">3. 조립</span> — 계획 등록 후 현황 화면에서 완료 수량·비고를
            관리합니다.
          </li>
        </ol>
        <p className="mt-4 text-xs text-gray-500">
          이용자 화면에서는 재고·조립 현황 조회와 엑셀 다운로드만 제공됩니다.
        </p>
      </section>
    </div>
  );
}