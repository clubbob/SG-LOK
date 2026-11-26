'use client';

import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { CSSProperties, ReactNode } from 'react';

type Props = {
  id: string;
  children: (dragHandle: ReactNode) => ReactNode;
};

export function ValveMaterialCategorySortableRow({ id, children }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const dragHandle = (
    <span
      className="touch-none inline-flex shrink-0 cursor-grab rounded border border-gray-200 bg-gray-50 p-1 text-gray-500 hover:bg-gray-100 active:cursor-grabbing"
      aria-label="드래그하여 순서 변경"
      title="드래그하여 순서 변경"
      {...attributes}
      {...listeners}
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <circle cx="9" cy="6" r="1.5" />
        <circle cx="15" cy="6" r="1.5" />
        <circle cx="9" cy="12" r="1.5" />
        <circle cx="15" cy="12" r="1.5" />
        <circle cx="9" cy="18" r="1.5" />
        <circle cx="15" cy="18" r="1.5" />
      </svg>
    </span>
  );

  return (
    <tr
      ref={setNodeRef}
      style={style}
      className={isDragging ? 'bg-blue-50 relative z-10 shadow-md' : 'hover:bg-gray-50'}
    >
      {children(dragHandle)}
    </tr>
  );
}