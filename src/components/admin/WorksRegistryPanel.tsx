import { useEffect, useState } from 'react';
import { BookOpen, Feather, UserRound } from 'lucide-react';
import { fetchStaffPoets } from '../../services/poetsService';
import { fetchStaffFigures } from '../../services/encyclopediaService';
import { WorksManagerPanel } from './WorksManagerPanel';
import { AdminNotice, AdminPageHeader, AdminSegmentedControl } from './ui/AdminUI';

interface OwnerLite {
  id: string;
  full_name: string;
  english_name?: string;
}

/**
 * Unified «الدواوين والأعمال الأدبية» admin view.
 * Keeps poet diwans/works strictly separated from figure books/studies/achievements.
 */
export function WorksRegistryPanel() {
  const [ownerType, setOwnerType] = useState<'poet' | 'figure'>('poet');
  const [poets, setPoets] = useState<OwnerLite[]>([]);
  const [figures, setFigures] = useState<OwnerLite[]>([]);
  const [loadNotice, setLoadNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.allSettled([fetchStaffPoets(), fetchStaffFigures()]).then(([pRes, fRes]) => {
      if (!active) return;
      if (pRes.status === 'fulfilled' && !pRes.value.migrationRequired) {
        setPoets(
          (pRes.value.poets || []).map((p) => ({
            id: p.id,
            full_name: p.full_name,
            english_name: p.english_name || undefined,
          }))
        );
      }
      if (fRes.status === 'fulfilled' && fRes.value.ok) {
        setFigures(
          (fRes.value.figures || []).map((f) => ({
            id: f.id,
            full_name: f.full_name,
            english_name: f.english_name || undefined,
          }))
        );
      }
      if (
        (pRes.status === 'rejected' || pRes.value.migrationRequired) &&
        (fRes.status === 'rejected' || !fRes.value.ok)
      ) {
        setLoadNotice('تعذّر تحميل قوائم الشعراء والشخصيات حالياً. تأكد من اتصال Supabase وتطبيق ترحيلات الموسوعة.');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-5" dir="rtl">
      <AdminPageHeader
        title="الدواوين والأعمال الأدبية"
        description="إدارة موحّدة لدواوين الشعراء ومؤلفات وإنجازات الشخصيات مع فصل كامل في الملكية والربط."
        icon={<BookOpen className="w-5 h-5" />}
      />

      {loadNotice && <AdminNotice tone="warning" description={loadNotice} />}

      <AdminSegmentedControl<'poet' | 'figure'>
        size="sm"
        ariaLabel="نطاق الأعمال"
        value={ownerType}
        onChange={setOwnerType}
        options={[
          { id: 'poet', label: 'دواوين وأعمال الشعراء', count: poets.length, icon: <Feather className="w-3.5 h-3.5" /> },
          { id: 'figure', label: 'مؤلفات وأعمال الشخصيات', count: figures.length, icon: <UserRound className="w-3.5 h-3.5" /> },
        ]}
      />

      <WorksManagerPanel
        ownerType={ownerType}
        owners={ownerType === 'poet' ? poets : figures}
      />
    </div>
  );
}
