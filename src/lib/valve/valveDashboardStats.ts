import {
  VALVE_ASSEMBLY_COMPLETIONS_COLLECTION,
  assemblyScheduleRemainingQuantity,
} from '@/lib/valve/valveAssemblyCompletion';
import { parseValveAssemblyScheduleDoc } from '@/lib/valve/valveAssemblyScheduleClient';
import {
  VALVE_ASSEMBLY_SCHEDULES_COLLECTION,
  VALVE_ASSEMBLY_STATUS_CANCELLED,
  type ValveAssemblySchedule,
} from '@/lib/valve/valveAssemblySchedule';
import { VALVE_MATERIAL_STOCK_BALANCES_COLLECTION } from '@/lib/valve/valveMaterialCategory';
import { isValveMaterialStockShortage } from '@/lib/valve/valveMaterialStock';

export type ValveDashboardStats = {
  stockItems: number;
  stockShortage: number;
  assemblyPlans: number;
  assemblyWithRemaining: number;
  completionRecords: number;
};

export const VALVE_DASHBOARD_EMPTY: ValveDashboardStats = {
  stockItems: 0,
  stockShortage: 0,
  assemblyPlans: 0,
  assemblyWithRemaining: 0,
  completionRecords: 0,
};

export function summarizeValveDashboardStats(
  balanceDocs: Array<Record<string, unknown>>,
  schedules: ValveAssemblySchedule[],
  completionRecords: number
): ValveDashboardStats {
  let stockItems = 0;
  let stockShortage = 0;
  for (const data of balanceDocs) {
    const balance =
      typeof data.balance === 'number' && Number.isFinite(data.balance)
        ? Math.trunc(data.balance)
        : null;
    if (balance === null) continue;
    stockItems += 1;
    if (isValveMaterialStockShortage({ balance })) {
      stockShortage += 1;
    }
  }

  const activePlans = schedules.filter(
    (s) => s.active !== false && s.status !== VALVE_ASSEMBLY_STATUS_CANCELLED
  );
  const assemblyWithRemaining = activePlans.filter(
    (s) => assemblyScheduleRemainingQuantity(s) > 0
  ).length;

  return {
    stockItems,
    stockShortage,
    assemblyPlans: activePlans.length,
    assemblyWithRemaining,
    completionRecords,
  };
}

export function parseValveDashboardSchedulesFromSnapshot(
  docs: Array<{ id: string; data: () => Record<string, unknown> }>
): ValveAssemblySchedule[] {
  return docs.map((d) => parseValveAssemblyScheduleDoc(d.id, d.data()));
}

export {
  VALVE_MATERIAL_STOCK_BALANCES_COLLECTION,
  VALVE_ASSEMBLY_SCHEDULES_COLLECTION,
  VALVE_ASSEMBLY_COMPLETIONS_COLLECTION,
};