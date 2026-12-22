import { deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { sanitizeForFirestore } from '@/lib/firestoreSanitize';
import { buildProductionRequestPatchAfterProductsChange } from '@/lib/products/requestProductLines';
import type { ProductionRequestListRow } from '@/lib/production/productionRequestDisplay';

/** 다중 제품이면 해당 줄만 제거, 마지막 1개면 요청 전체 삭제 */
export async function removeProductionRequestProductLine(
  listRow: ProductionRequestListRow
): Promise<'line_removed' | 'request_deleted'> {
  const result = await removeProductionRequestProductLines([listRow]);
  return result.requestsDeleted > 0 ? 'request_deleted' : 'line_removed';
}

export type RemoveProductionRequestProductLinesResult = {
  requestsDeleted: number;
  linesRemoved: number;
};

/**
 * 선택한 목록 행을 한 번에 삭제합니다.
 * 같은 요청의 여러 제품 줄은 인덱스 이동 없이 한 번의 갱신으로 처리합니다.
 */
export async function removeProductionRequestProductLines(
  listRows: ProductionRequestListRow[]
): Promise<RemoveProductionRequestProductLinesResult> {
  if (listRows.length === 0) {
    return { requestsDeleted: 0, linesRemoved: 0 };
  }

  const byRequest = new Map<string, { request: ProductionRequestListRow['request']; indices: Set<number> }>();
  for (const row of listRows) {
    const existing = byRequest.get(row.request.id);
    if (existing) {
      existing.indices.add(row.productIndex);
    } else {
      byRequest.set(row.request.id, {
        request: row.request,
        indices: new Set([row.productIndex]),
      });
    }
  }

  let requestsDeleted = 0;
  let linesRemoved = 0;

  for (const { request, indices } of byRequest.values()) {
    const products = request.products ?? [];
    const lineCount = Math.max(products.length, 1);
    const removeAllLines = indices.size >= lineCount;

    if (removeAllLines) {
      await deleteDoc(doc(db, 'productionRequests', request.id));
      requestsDeleted += 1;
      linesRemoved += lineCount;
      continue;
    }

    if (products.length > 1) {
      const remaining = products.filter((_, index) => !indices.has(index));
      await updateDoc(
        doc(db, 'productionRequests', request.id),
        sanitizeForFirestore(buildProductionRequestPatchAfterProductsChange(request, remaining))
      );
      linesRemoved += indices.size;
    } else {
      await deleteDoc(doc(db, 'productionRequests', request.id));
      requestsDeleted += 1;
      linesRemoved += 1;
    }
  }

  return { requestsDeleted, linesRemoved };
}
