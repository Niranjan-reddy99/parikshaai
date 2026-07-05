import { useState, type CSSProperties } from 'react';
import { Check, ChevronDown, ChevronRight, FileText, Filter, SearchX } from 'lucide-react';
import {
  CATEGORY_MAP,
  CATEGORY_TABS,
  COMMISSION_COLORS,
  COMMISSION_INFO,
  getCommissionPaperCount,
  getCommissionQuestionCount,
  type BrowseCategoryTab,
} from './browseConfig';
import { type CommissionMap } from '../../types';
import { getCommissionEmblemSrc, getCommissionMark } from '../../lib/displayMeta';

interface BrowseExamPickerProps {
  categoryTab: BrowseCategoryTab;
  commissionMap: CommissionMap;
  commissions: string[];
  searchQuery: string;
  setCategoryTab: (value: BrowseCategoryTab) => void;
  onPickCommission: (commission: string) => void;
}

const PRIORITY = ['APPSC', 'TSPSC', 'UPSC', 'TSLPRB', 'APSLPRB', 'SSC', 'IBPS', 'RRB'];

function CommissionRow({
  commission,
  commissionMap,
  onPick,
}: {
  commission: string;
  commissionMap: CommissionMap;
  onPick: () => void;
}) {
  const info = COMMISSION_INFO[commission] || { name: commission, desc: '', category: 'Exam' };
  const questionCount = getCommissionQuestionCount(commissionMap, commission);
  const paperCount = getCommissionPaperCount(commissionMap, commission);
  const emblemSrc = getCommissionEmblemSrc(commission);
  const mark = getCommissionMark(commission);
  const accent = COMMISSION_COLORS[commission] || '#0f766e';

  return (
    <button type="button" className="bank-commission-row" onClick={onPick} style={{ '--bank-accent': accent } as CSSProperties}>
      <span className="bank-commission-logo">
        {emblemSrc ? <img src={emblemSrc} alt="" loading="lazy" /> : mark}
      </span>
      <span className="bank-commission-copy">
        <span className="bank-commission-titleline">
          <strong>{commission}</strong>
          <small>{info.name !== commission ? info.name : info.category}</small>
        </span>
        <span className="bank-commission-counts">
          <span><FileText size={13} /> {paperCount} {paperCount === 1 ? 'paper' : 'papers'}</span>
          <i />
          <span>{questionCount.toLocaleString('en-IN')} questions</span>
        </span>
      </span>
      <span className="bank-row-action">
        <span>View papers</span>
        <ChevronRight size={18} />
      </span>
    </button>
  );
}

export function BrowseExamPicker({
  categoryTab,
  commissionMap,
  commissions,
  searchQuery,
  setCategoryTab,
  onPickCommission,
}: BrowseExamPickerProps) {
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const visibleCommissions = commissions
    .filter((commission) => {
      const matchesCategory = categoryTab === 'all' || (CATEGORY_MAP[commission] || 'other') === categoryTab;
      if (!matchesCategory) return false;
      if (!normalizedSearch) return true;

      const info = COMMISSION_INFO[commission] || { name: commission, desc: commission, category: 'Exam' };
      const examTexts = Object.entries(commissionMap[commission] || {}).flatMap(([examType, examInfo]) => [
        examType,
        examInfo.fullName,
        ...(examInfo.years || []).map(String),
      ]);
      return [commission, info.name, info.desc, info.category, ...examTexts]
        .join(' ')
        .toLowerCase()
        .includes(normalizedSearch);
    })
    .sort((a, b) => {
      const ai = PRIORITY.indexOf(a);
      const bi = PRIORITY.indexOf(b);
      if (ai === -1 && bi === -1) return a.localeCompare(b);
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    });

  const totalPapers = commissions.reduce((sum, commission) => sum + getCommissionPaperCount(commissionMap, commission), 0);
  const totalQuestions = commissions.reduce((sum, commission) => sum + getCommissionQuestionCount(commissionMap, commission), 0);

  return (
    <main className="bank-picker-shell">
      <header className="bank-picker-header">
        <span>OFFICIAL PYQs</span>
        <h1>Previous-year papers</h1>
        <p>Choose your exam and start practising verified questions.</p>
        <div className="bank-library-summary">
          <span>{totalPapers} papers</span>
          <i />
          <span>{totalQuestions.toLocaleString('en-IN')} verified questions</span>
        </div>
      </header>

      <section className="bank-commission-section">
        <div className="bank-section-heading">
          <div>
            <h2>Choose an exam</h2>
            <p>{visibleCommissions.length} exam {visibleCommissions.length === 1 ? 'board' : 'boards'}</p>
          </div>
          <div className="bank-category-menu">
            <button type="button" className="bank-category-trigger" aria-expanded={categoryMenuOpen} onClick={() => setCategoryMenuOpen(open => !open)}>
              <Filter size={13} />
              {CATEGORY_TABS.find(tab => tab.id === categoryTab)?.label || 'All exams'}
              <ChevronDown size={13} />
            </button>
            {categoryMenuOpen && (
              <div className="bank-category-popover">
                {CATEGORY_TABS.map(tab => (
                  <button type="button" key={tab.id} onClick={() => { setCategoryTab(tab.id); setCategoryMenuOpen(false); }}>
                    <span>{tab.label}</span>{categoryTab === tab.id && <Check size={14} />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {visibleCommissions.length ? (
          <div className="bank-commission-list">
            {visibleCommissions.map(commission => (
              <CommissionRow
                key={commission}
                commission={commission}
                commissionMap={commissionMap}
                onPick={() => onPickCommission(commission)}
              />
            ))}
          </div>
        ) : (
          <div className="bank-empty-state">
            <SearchX size={24} />
            <strong>No exams found</strong>
            <p>{normalizedSearch ? `Nothing matches “${searchQuery}”. Try another search.` : 'No exams are available in this category yet.'}</p>
          </div>
        )}
      </section>
    </main>
  );
}
