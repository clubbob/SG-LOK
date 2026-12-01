'use client';

import { ValveMaterialCategoryAdminPanel } from '@/components/valve/ValveMaterialCategoryAdminPanel';
import { VALVE_MATERIAL_CATEGORY_ADMIN_HELP } from '@/lib/valve/valveMaterialUi';

export default function AdminValveCategoriesPage() {
  return <ValveMaterialCategoryAdminPanel helpText={VALVE_MATERIAL_CATEGORY_ADMIN_HELP} />;
}