import React, { useState, useEffect } from 'react';
import {
  PackageCheck,
  AlertCircle,
  CheckCircle,
  Send,
  Plus,
  RefreshCw,
  Archive,
  Pill
} from 'lucide-react';
import { fetchInventoryStock, submitStockIndent } from '../../services/workflowService';

export default function ANMMedicineStockView() {
  const [toastMessage, setToastMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [inventory, setInventory] = useState([]);
  const [indents, setIndents] = useState([]);

  const showNotification = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  const loadStock = async () => {
    try {
      const data = await fetchInventoryStock();
      const mapped = (data?.stock || []).map((s) => {
        const currentStock = Number(s.quantity) || 0;
        const reorderLevel = Number(s.minThreshold) || 10;
        const optimalStock = Math.max(reorderLevel * 3, currentStock, 50);
        return {
          id: s.id,
          name: s.itemName,
          category: s.category,
          facility: s.facility,
          currentStock,
          optimalStock,
          unit: s.unit || 'Units',
          status: currentStock <= reorderLevel ? 'LOW' : 'ADEQUATE',
          reorderLevel,
          expiryDate: s.expiryDate,
        };
      });
      setInventory(mapped);
      setIndents(data?.indents || []);
    } catch (e) {
      console.error('Failed to load sub-centre medicine stock:', e);
    }
  };

  useEffect(() => {
    loadStock();
  }, []);

  const handleReorderIndent = async () => {
    const lowItems = inventory.filter((i) => i.status === 'LOW');
    const targetItems = lowItems.length ? lowItems : inventory.slice(0, 2);
    if (targetItems.length === 0) return;

    setIsSubmitting(true);
    const res = await submitStockIndent({
      facility: targetItems[0]?.facility || 'G. Madugula Sub-Centre',
      items: targetItems.map((i) => ({ id: i.id, name: i.name, qty: 25 })),
    });
    setIsSubmitting(false);

    if (res?.success) {
      showNotification(`Indent ${res.id} approved & replenished ${targetItems.length} stock items in SQLite.`);
      await loadStock();
    } else {
      showNotification('Could not submit stock indent.');
    }
  };

  return (
    <div style={{ padding: '24px', background: '#f8fafc' }}>
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            top: '24px',
            right: '24px',
            background: '#0d9488',
            color: '#ffffff',
            padding: '12px 22px',
            borderRadius: '30px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
            zIndex: 9999,
            fontWeight: 700,
            fontSize: '0.9rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <CheckCircle size={18} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* HEADER & REORDER BUTTON */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>
            ANM Field Medicine Kit &amp; Diagnostic Strip Inventory
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
            Sub-Centre Paderu Field Kit Status • Synced with e-Aushadhi Drug Supply System
          </p>
        </div>

        <button
          onClick={handleReorderIndent}
          disabled={isSubmitting}
          style={{
            background: 'linear-gradient(100deg, #ea580c, #c2410c)',
            color: '#ffffff',
            border: 'none',
            padding: '10px 22px',
            borderRadius: '30px',
            fontWeight: 800,
            fontSize: '0.88rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(234, 88, 12, 0.25)'
          }}
        >
          <Send size={16} />
          <span>{isSubmitting ? 'Sending Indent...' : 'Submit Restock Indent to PHC'}</span>
        </button>
      </div>

      {/* INVENTORY TABLE */}
      <div style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #f1f5f9' }}>
          <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: '#0f172a' }}>
            Field Consumables &amp; Medicine Stock Register
          </h4>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.78rem', textTransform: 'uppercase' }}>
                <th style={{ padding: '12px 18px' }}>Item Name</th>
                <th style={{ padding: '12px 18px' }}>Category</th>
                <th style={{ padding: '12px 18px' }}>Current Quantity</th>
                <th style={{ padding: '12px 18px' }}>Optimal Buffer</th>
                <th style={{ padding: '12px 18px' }}>Stock Level</th>
                <th style={{ padding: '12px 18px', textAlign: 'right' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {inventory.map((item) => {
                const percent = Math.min(100, Math.round((item.currentStock / item.optimalStock) * 100));
                return (
                  <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 18px', fontWeight: 800, color: '#0f172a' }}>
                      {item.name}
                    </td>
                    <td style={{ padding: '12px 18px', color: '#64748b' }}>
                      {item.category}
                    </td>
                    <td style={{ padding: '12px 18px', fontWeight: 700, color: item.status === 'LOW' ? '#dc2626' : '#0f172a' }}>
                      {item.currentStock} {item.unit}
                    </td>
                    <td style={{ padding: '12px 18px', color: '#475569' }}>
                      {item.optimalStock} {item.unit}
                    </td>
                    <td style={{ padding: '12px 18px', width: '180px' }}>
                      <div style={{ background: '#f1f5f9', borderRadius: '10px', height: '8px', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${percent}%`,
                            background: item.status === 'LOW' ? '#dc2626' : '#16a34a',
                            height: '100%',
                            borderRadius: '10px'
                          }}
                        />
                      </div>
                      <span style={{ fontSize: '0.7rem', color: '#64748b' }}>{percent}% of quota</span>
                    </td>
                    <td style={{ padding: '12px 18px', textAlign: 'right' }}>
                      {item.status === 'LOW' ? (
                        <span style={{ background: '#fee2e2', color: '#dc2626', padding: '4px 10px', borderRadius: '14px', fontSize: '0.72rem', fontWeight: 800 }}>
                          ⚠️ Low Stock
                        </span>
                      ) : (
                        <span style={{ background: '#f0fdf4', color: '#16a34a', padding: '4px 10px', borderRadius: '14px', fontSize: '0.72rem', fontWeight: 700 }}>
                          ✓ Sufficient
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {indents.length > 0 && (
        <div style={{ marginTop: '20px', background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', padding: '18px' }}>
          <h4 style={{ margin: '0 0 12px', fontSize: '0.94rem', fontWeight: 800, color: '#0f172a' }}>
            Recent PHC Store Indents &amp; Replenishment History
          </h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {indents.slice(0, 5).map((ind) => (
              <div key={ind.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', padding: '8px 12px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #f1f5f9' }}>
                <div>
                  <strong>{ind.id}</strong> • {ind.facility} ({ind.items?.length || 0} line items)
                </div>
                <span style={{ color: '#16a34a', fontWeight: 700 }}>{ind.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

