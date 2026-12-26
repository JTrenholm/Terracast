import { BookOpen, Compass, FlaskConical, Sprout } from 'lucide-react';
import type { TabId } from '../types/models';

interface BottomNavProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
}

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof Sprout }> = [
  { id: 'today', label: 'Today', icon: Sprout },
  { id: 'journal', label: 'Journal', icon: BookOpen },
  { id: 'compass', label: 'Compass', icon: Compass },
  { id: 'lab', label: 'Lab', icon: FlaskConical },
];

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  const isLab = activeTab === 'lab';

  return (
    <nav
      aria-label="Primary navigation"
      data-testid="bottom-nav"
      className={`shrink-0 z-30 w-full border-t transition-colors duration-200 pb-[env(safe-area-inset-bottom)] ${
        isLab
          ? 'bg-[#0C0E12] border-white/[0.07]'
          : 'bg-[#0E1110] border-white/[0.06]'
      }`}
    >
      <div className="grid grid-cols-4 h-16 px-2">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;

          const activeColor = isLab
            ? 'text-[#F8FAFC] font-semibold'
            : 'text-[#EFECE4] font-semibold';
          const inactiveColor = isLab
            ? 'text-[#64748B] hover:text-[#94A3B8]'
            : 'text-[#737E75] hover:text-[#B8C0B6]';

          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl transition-colors whitespace-nowrap ${
                isActive ? activeColor : inactiveColor
              }`}
            >
              <Icon
                className="w-5 h-5"
                strokeWidth={isActive ? 2.4 : 1.7}
                aria-hidden="true"
              />
              <span className="text-[11px] tracking-tight leading-none">
                {label}
              </span>
              {isActive && (
                <span
                  aria-hidden="true"
                  className={`absolute top-0 left-1/2 -translate-x-1/2 h-[3px] w-9 rounded-full ${
                    isLab ? 'bg-[#F1F5F9]' : 'bg-[#EFECE4]'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
